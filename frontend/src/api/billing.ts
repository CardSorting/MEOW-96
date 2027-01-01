// [LAYER: UI]
import type {
  BillingInterval,
  BillingInvoiceRecord,
  BillingPlansResponse,
  BillingPortalFlow,
  BillingSessionUrlResponse,
  BillingWebhookEventRecord,
  ConnectEligibilityAssessment,
  ConnectOnboardingResponse,
  ConnectStatusResponse,
  LinkNowPaymentsWalletRequest,
  ListingFeeSettlementReceipt,
  NowPaymentsStatusResponse,
  RequestNowPaymentsPayoutResponse,
  StripePlatformStatusResponse,
  SubscribeTierRequest,
  SubscribeTierResponse,
  TenantBillingSummary,
} from "@/types/galx";
import { loadSettings } from "../lib/storage.ts";
import { fetchSwr, invalidateSwrPrefix, peekSwr, tenantSwrKey } from "../lib/swr-cache.ts";
import { apiFetch, apiPostJson } from "./http";

const BILLING_FRESH_MS = 180_000;
const BILLING_STALE_MS = 10 * 60 * 1000;

function billingSummaryKey(): string {
  return tenantSwrKey(loadSettings().tenantId, "billing:summary");
}

function billingConnectKey(): string {
  return tenantSwrKey(loadSettings().tenantId, "billing:connect_status");
}

function billingNowPaymentsKey(): string {
  return tenantSwrKey(loadSettings().tenantId, "billing:nowpayments_status");
}

export function invalidateBillingCache(): void {
  const tidPrefix = tenantSwrKey(loadSettings().tenantId, "billing:");
  invalidateSwrPrefix(tidPrefix);
  invalidateSwrPrefix("billing:");
}

export function peekBillingSummary(): TenantBillingSummary | null {
  if (typeof window === "undefined") return null;
  return peekSwr<TenantBillingSummary>(billingSummaryKey(), true);
}

export function peekStripeConnectStatus(): ConnectStatusResponse | null {
  if (typeof window === "undefined") return null;
  return peekSwr<ConnectStatusResponse>(billingConnectKey(), true);
}

export function peekNowPaymentsStatus(): NowPaymentsStatusResponse | null {
  if (typeof window === "undefined") return null;
  return peekSwr<NowPaymentsStatusResponse>(billingNowPaymentsKey(), true);
}

export function getBillingPlans(): Promise<BillingPlansResponse> {
  if (typeof window === "undefined") {
    return apiFetch<BillingPlansResponse>("/v1/billing/plans", { requireAuth: false });
  }
  return fetchSwr<BillingPlansResponse>(
    "billing:plans",
    () => apiFetch<BillingPlansResponse>("/v1/billing/plans", { requireAuth: false }),
    { freshTtlMs: 5 * 60 * 1000, staleTtlMs: 30 * 60 * 1000, persistSession: true },
  );
}

export function getBillingSummary(forceRefresh = false): Promise<TenantBillingSummary> {
  if (typeof window === "undefined") {
    return apiFetch<TenantBillingSummary>("/v1/billing/summary");
  }
  return fetchSwr<TenantBillingSummary>(
    billingSummaryKey(),
    () => apiFetch<TenantBillingSummary>("/v1/billing/summary"),
    {
      freshTtlMs: BILLING_FRESH_MS,
      staleTtlMs: BILLING_STALE_MS,
      forceRefresh,
      persistSession: true,
    },
  );
}

export async function listBillingInvoices(): Promise<BillingInvoiceRecord[]> {
  const res = await apiFetch<{ invoices?: BillingInvoiceRecord[] }>("/v1/billing/invoices");
  return res.invoices ?? [];
}

export async function settleListingFees(): Promise<ListingFeeSettlementReceipt> {
  const res = await apiFetch<{ settlement: ListingFeeSettlementReceipt }>(
    "/v1/billing/listing-fees/settle",
    {
      method: "POST",
      body: JSON.stringify({}),
    },
  );
  invalidateBillingCache();
  return res.settlement;
}

export function createBillingCheckoutSession(req: {
  plan: string;
  interval?: BillingInterval;
  success_url?: string;
  cancel_url?: string;
}): Promise<BillingSessionUrlResponse> {
  return apiPostJson<BillingSessionUrlResponse>("/v1/billing/checkout-session", req);
}

export async function subscribeToTier(
  req: SubscribeTierRequest,
): Promise<SubscribeTierResponse> {
  const res = await apiFetch<SubscribeTierResponse>("/v1/billing/subscribe", {
    method: "POST",
    body: JSON.stringify(req),
  });
  invalidateBillingCache();
  return res;
}

export async function syncBillingCheckoutSession(session_id: string): Promise<TenantBillingSummary> {
  const res = await apiFetch<TenantBillingSummary>("/v1/billing/checkout-session/sync", {
    method: "POST",
    body: JSON.stringify({ session_id }),
  });
  invalidateBillingCache();
  return res;
}

export async function changeBillingSubscriptionPlan(
  plan: string,
  interval: BillingInterval = "monthly",
): Promise<TenantBillingSummary> {
  const res = await apiFetch<TenantBillingSummary>("/v1/billing/subscription/change", {
    method: "POST",
    body: JSON.stringify({ plan, interval }),
  });
  invalidateBillingCache();
  return res;
}

export async function syncLiveBillingSubscription(): Promise<TenantBillingSummary> {
  const res = await apiFetch<TenantBillingSummary>("/v1/billing/sync", {
    method: "POST",
    body: JSON.stringify({}),
  });
  invalidateBillingCache();
  return res;
}

export function createBillingPortalSession(
  return_url?: string,
  flow?: BillingPortalFlow,
): Promise<BillingSessionUrlResponse> {
  return apiFetch<BillingSessionUrlResponse>("/v1/billing/portal-session", {
    method: "POST",
    body: JSON.stringify({
      ...(return_url ? { return_url } : {}),
      ...(flow ? { flow } : {}),
    }),
  });
}

export function getStripeConnectEligibility(params?: {
  country?: string;
  business_type?: string;
  email?: string;
  business_name?: string;
  store_url?: string;
  product_description?: string;
}): Promise<ConnectEligibilityAssessment> {
  const qs = new URLSearchParams();
  if (params?.country) qs.set("country", params.country);
  if (params?.business_type) qs.set("business_type", params.business_type);
  if (params?.email) qs.set("email", params.email);
  if (params?.business_name) qs.set("business_name", params.business_name);
  if (params?.store_url) qs.set("store_url", params.store_url);
  if (params?.product_description) qs.set("product_description", params.product_description);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<ConnectEligibilityAssessment>(`/v1/billing/connect/eligibility${suffix}`);
}

export function scanStripeConnectEligibility(
  req: {
    country?: string;
    email?: string;
    business_type?: string;
    business_name?: string;
    store_url?: string;
    product_description?: string;
  } = {},
): Promise<ConnectEligibilityAssessment> {
  return apiPostJson<ConnectEligibilityAssessment>("/v1/billing/connect/eligibility/scan", req);
}

export function startStripeConnectOnboarding(
  req: {
    country?: string;
    email?: string;
    business_type?: string;
    business_name?: string;
    store_url?: string;
    product_description?: string;
    return_url?: string;
    refresh_url?: string;
  } = {},
): Promise<ConnectOnboardingResponse> {
  return apiFetch<ConnectOnboardingResponse>("/v1/billing/connect/onboard", {
    method: "POST",
    body: JSON.stringify(req),
  });
}

export function getStripeConnectStatus(forceRefresh = false): Promise<ConnectStatusResponse> {
  if (typeof window === "undefined") {
    return apiFetch<ConnectStatusResponse>("/v1/billing/connect/status");
  }
  return fetchSwr<ConnectStatusResponse>(
    billingConnectKey(),
    () => apiFetch<ConnectStatusResponse>("/v1/billing/connect/status"),
    {
      freshTtlMs: BILLING_FRESH_MS,
      staleTtlMs: BILLING_STALE_MS,
      forceRefresh,
      persistSession: true,
    },
  );
}

export async function resetStripeConnectOnboarding(): Promise<ConnectStatusResponse> {
  const res = await apiFetch<ConnectStatusResponse>("/v1/billing/connect/reset", {
    method: "POST",
    body: JSON.stringify({}),
  });
  invalidateBillingCache();
  return res;
}

export function createStripeConnectLoginLink(): Promise<BillingSessionUrlResponse> {
  return apiFetch<BillingSessionUrlResponse>("/v1/billing/connect/login-link", {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function getStripeLiveStatus(probe = false): Promise<StripePlatformStatusResponse> {
  const suffix = probe ? "?probe=1" : "";
  return apiFetch<StripePlatformStatusResponse>(`/v1/billing/stripe/status${suffix}`);
}

export async function listBillingWebhookEvents(): Promise<BillingWebhookEventRecord[]> {
  const res = await apiFetch<{ events?: BillingWebhookEventRecord[] }>(
    "/v1/billing/webhooks/events",
  );
  return res.events ?? [];
}

export function getNowPaymentsStatus(forceRefresh = false): Promise<NowPaymentsStatusResponse> {
  if (typeof window === "undefined") {
    return apiFetch<NowPaymentsStatusResponse>("/v1/billing/nowpayments/status");
  }
  return fetchSwr<NowPaymentsStatusResponse>(
    billingNowPaymentsKey(),
    () => apiFetch<NowPaymentsStatusResponse>("/v1/billing/nowpayments/status"),
    {
      freshTtlMs: BILLING_FRESH_MS,
      staleTtlMs: BILLING_STALE_MS,
      forceRefresh,
      persistSession: true,
    },
  );
}

export async function linkNowPaymentsWallet(
  req: LinkNowPaymentsWalletRequest,
): Promise<NowPaymentsStatusResponse> {
  const res = await apiFetch<NowPaymentsStatusResponse>("/v1/billing/nowpayments/wallet", {
    method: "POST",
    body: JSON.stringify(req),
  });
  invalidateBillingCache();
  return res;
}

export async function unlinkNowPaymentsWallet(): Promise<NowPaymentsStatusResponse> {
  const res = await apiFetch<NowPaymentsStatusResponse>("/v1/billing/nowpayments/wallet", {
    method: "DELETE",
  });
  invalidateBillingCache();
  return res;
}

export async function requestNowPaymentsPayout(
  amount_cents?: number,
): Promise<RequestNowPaymentsPayoutResponse> {
  const res = await apiFetch<RequestNowPaymentsPayoutResponse>("/v1/billing/nowpayments/payout", {
    method: "POST",
    body: JSON.stringify(amount_cents !== undefined ? { amount_cents } : {}),
  });
  invalidateBillingCache();
  return res;
}
