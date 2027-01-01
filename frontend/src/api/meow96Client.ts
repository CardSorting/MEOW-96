// [LAYER: UI]
// Typed MEOW96 Multi-Tenant Storefront & SRE API Client.

import type {
  BuyShippingLabelOutcome,
  ByocShippingSummary,
  Cart,
  CartRevalidationReport,
  CommerceEventRecord,
  ContainmentPolicySnapshot,
  CustomerLtvSummary,
  DeliveryRouteRecord,
  DeploymentInstallationState,
  InitializeDeploymentInput,
  InitializeDeploymentOutcome,
  KernelDiagnosticsSnapshot,
  LocalCommerceOptionsSnapshot,
  MerchantAnalyticsSnapshot,
  MerchantBalanceSummary,
  MerchantPayoutRecord,
  MerchantRiskAssessment,
  OrderNoteRecord,
  OrderReceipt,
  OrderTrackingSnapshot,
  Product,
  ProductBundle,
  PromoPreview,
  SavedAddressRecord,
  SavedForLaterItem,
  SetupStatusResponse,
  ShippingRateQuote,
  TaxPreviewReport,
  TenantBillingProfile,
  UpdateContainmentRequest,
  UpdateDeploymentModeInput,
  WebhookEndpointSummary,
} from "../types/meow96.ts";
import type { CartTransport } from "../lib/cartKernel.ts";

const DEFAULT_API_TIMEOUT_MS = 15_000;

export async function fetchBoundedJson<T>(
  url: string,
  opName: string,
  init: RequestInit = {},
  timeoutMs = DEFAULT_API_TIMEOUT_MS,
): Promise<T> {
  const signal =
    init.signal ??
    (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
      ? AbortSignal.timeout(timeoutMs)
      : undefined);
  const res = await fetch(url, { ...init, signal });
  if (!res.ok) {
    let errMsg = `${opName} failed (${res.status})`;
    try {
      const data = (await res.json()) as { error?: { message?: string } };
      if (data?.error?.message) errMsg = data.error.message;
    } catch {
      // Non-JSON error body (e.g. 502 HTML gateway error); keep clean HTTP error message.
    }
    throw new Error(errMsg);
  }
  return (await res.json()) as T;
}

export class Meow96ApiClient {
  private readonly baseUrl: string;
  private readonly storeSlug: string;
  private readonly guestToken: string;
  private readonly bearerToken?: string;

  constructor(storeSlug: string, guestToken: string, baseUrl = "", bearerToken?: string) {
    this.storeSlug = encodeURIComponent(storeSlug);
    this.guestToken = guestToken;
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.bearerToken = bearerToken?.trim() || undefined;
  }

  private headers(extra?: Record<string, string>): HeadersInit {
    const base: Record<string, string> = {
      "content-type": "application/json",
      "x-guest-token": this.guestToken,
    };
    if (this.bearerToken) {
      base.authorization = `Bearer ${this.bearerToken}`;
    }
    return {
      ...base,
      ...extra,
    };
  }

  public async listProducts(): Promise<Product[]> {
    return fetchBoundedJson<Product[]>(
      `${this.baseUrl}/api/v1/stores/${this.storeSlug}/products`,
      "listProducts",
    );
  }

  public async getLocalCommerceOptions(): Promise<LocalCommerceOptionsSnapshot> {
    return fetchBoundedJson<LocalCommerceOptionsSnapshot>(
      `${this.baseUrl}/api/v1/stores/${this.storeSlug}/local-commerce/options`,
      "getLocalCommerceOptions",
    );
  }

  public async getMerchantAnalytics(staffBearerToken: string): Promise<MerchantAnalyticsSnapshot> {
    return fetchBoundedJson<MerchantAnalyticsSnapshot>(
      `${this.baseUrl}/api/v1/stores/${this.storeSlug}/analytics`,
      "getMerchantAnalytics",
      { headers: { authorization: `Bearer ${staffBearerToken}` } },
    );
  }

  public async getDiagnostics(): Promise<KernelDiagnosticsSnapshot> {
    return fetchBoundedJson<KernelDiagnosticsSnapshot>(
      `${this.baseUrl}/api/v1/sre/diagnostics`,
      "getDiagnostics",
    );
  }

  public async getContainmentPolicy(): Promise<ContainmentPolicySnapshot> {
    return fetchBoundedJson<ContainmentPolicySnapshot>(
      `${this.baseUrl}/api/v1/sre/containment`,
      "getContainmentPolicy",
    );
  }

  public async updateContainmentPolicy(
    adminBearerToken: string,
    update: UpdateContainmentRequest
  ): Promise<ContainmentPolicySnapshot> {
    return fetchBoundedJson<ContainmentPolicySnapshot>(
      `${this.baseUrl}/api/v1/sre/containment`,
      "updateContainmentPolicy",
      {
        method: "PUT",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${adminBearerToken}`,
        },
        body: JSON.stringify(update),
      },
    );
  }

  public async updateCartItem(
    productId: string,
    variantId: string | null,
    quantity: number,
    expectedVersion: number
  ): Promise<Cart> {
    return fetchBoundedJson<Cart>(
      `${this.baseUrl}/api/v1/stores/${this.storeSlug}/cart/items/${encodeURIComponent(productId)}`,
      "updateCartItem",
      {
        method: "PUT",
        headers: this.headers({ "if-match": `"v${expectedVersion}"` }),
        body: JSON.stringify({ variant_id: variantId, quantity, expected_version: expectedVersion }),
      },
    );
  }

  public async removeCartItem(
    productId: string,
    variantId: string | null,
    expectedVersion: number
  ): Promise<Cart> {
    const qs = variantId ? `?variant_id=${encodeURIComponent(variantId)}` : "";
    return fetchBoundedJson<Cart>(
      `${this.baseUrl}/api/v1/stores/${this.storeSlug}/cart/items/${encodeURIComponent(productId)}${qs}`,
      "removeCartItem",
      {
        method: "DELETE",
        headers: this.headers({ "if-match": `"v${expectedVersion}"` }),
      },
    );
  }

  public async validatePromos(codes: string[], customerEmail: string): Promise<PromoPreview> {
    return fetchBoundedJson<PromoPreview>(
      `${this.baseUrl}/api/v1/stores/${this.storeSlug}/promotions/validate`,
      "validatePromos",
      {
        method: "POST",
        headers: this.headers(),
        body: JSON.stringify({ codes, customer_email: customerEmail }),
      },
    );
  }

  public async trackOrder(orderId: string, orderToken: string): Promise<OrderTrackingSnapshot> {
    return fetchBoundedJson<OrderTrackingSnapshot>(
      `${this.baseUrl}/api/v1/stores/${this.storeSlug}/orders/${encodeURIComponent(orderId)}/tracking?order_token=${encodeURIComponent(orderToken)}`,
      "trackOrder",
      { headers: this.headers() },
    );
  }

  public async reorderOrder(orderId: string, orderToken: string): Promise<Cart> {
    return fetchBoundedJson<Cart>(
      `${this.baseUrl}/api/v1/stores/${this.storeSlug}/orders/${encodeURIComponent(orderId)}/reorder`,
      "reorderOrder",
      {
        method: "POST",
        headers: this.headers(),
        body: JSON.stringify({ order_token: orderToken }),
      },
    );
  }

  public async cancelOrder(orderId: string, orderToken: string): Promise<void> {
    const signal =
      typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
        ? AbortSignal.timeout(DEFAULT_API_TIMEOUT_MS)
        : undefined;
    const res = await fetch(
      `${this.baseUrl}/api/v1/stores/${this.storeSlug}/orders/${encodeURIComponent(orderId)}/customer-cancel`,
      {
        method: "POST",
        headers: this.headers(),
        body: JSON.stringify({ order_token: orderToken, reason: "buyer_storefront_cancel" }),
        signal,
      }
    );
    if (!res.ok) throw new Error(`cancelOrder failed (${res.status})`);
  }

  public async checkout(input: {
    idempotency_key: string;
    customer_email: string;
    promo_codes: string[];
    payment_rail: "stripe" | "crypto" | "store_credit";
    apply_store_credit?: boolean;
    max_store_credit_minor?: number;
  }): Promise<unknown> {
    return fetchBoundedJson<unknown>(
      `${this.baseUrl}/api/v1/stores/${this.storeSlug}/checkout`,
      "checkout",
      {
        method: "POST",
        headers: this.headers({ "idempotency-key": input.idempotency_key }),
        body: JSON.stringify(input),
      },
      30_000,
    );
  }

  public async getMerchantBalance(currency = "USD"): Promise<MerchantBalanceSummary> {
    return fetchBoundedJson<MerchantBalanceSummary>(
      `${this.baseUrl}/api/v1/stores/${this.storeSlug}/payouts/balance?currency=${encodeURIComponent(currency)}`,
      "getMerchantBalance",
      { headers: this.headers() },
    );
  }

  public async createMerchantPayout(input: {
    idempotency_key: string;
    amount_minor: number;
    currency?: string;
    destination_label: string;
    memo?: string;
  }): Promise<{ payout: MerchantPayoutRecord; replayed: boolean }> {
    return fetchBoundedJson<{ payout: MerchantPayoutRecord; replayed: boolean }>(
      `${this.baseUrl}/api/v1/stores/${this.storeSlug}/payouts`,
      "createMerchantPayout",
      {
        method: "POST",
        headers: this.headers(),
        body: JSON.stringify(input),
      },
    );
  }

  public async previewTax(input: {
    country: string;
    region?: string;
    shipping_minor?: number;
    promo_codes?: string[];
  }): Promise<TaxPreviewReport> {
    return fetchBoundedJson<TaxPreviewReport>(
      `${this.baseUrl}/api/v1/stores/${this.storeSlug}/tax/preview`,
      "previewTax",
      {
        method: "POST",
        headers: this.headers(),
        body: JSON.stringify(input),
      },
    );
  }

  public async listMyAddresses(): Promise<SavedAddressRecord[]> {
    return fetchBoundedJson<SavedAddressRecord[]>(
      `${this.baseUrl}/api/v1/stores/${this.storeSlug}/customers/me/addresses`,
      "listMyAddresses",
      { headers: this.headers() },
    );
  }

  public async getOrderReceipt(orderId: string): Promise<OrderReceipt> {
    return fetchBoundedJson<OrderReceipt>(
      `${this.baseUrl}/api/v1/stores/${this.storeSlug}/orders/${encodeURIComponent(orderId)}/receipt`,
      "getOrderReceipt",
      { headers: this.headers() },
    );
  }

  public async nackOutboxEvent(
    eventId: string,
    errorMessage: string,
  ): Promise<CommerceEventRecord> {
    return fetchBoundedJson<CommerceEventRecord>(
      `${this.baseUrl}/api/v1/stores/${this.storeSlug}/events/${encodeURIComponent(eventId)}/nack`,
      "nackOutboxEvent",
      {
        method: "POST",
        headers: this.headers(),
        body: JSON.stringify({ error_message: errorMessage }),
      },
    );
  }

  public async replayOutboxEvent(eventId: string): Promise<CommerceEventRecord> {
    return fetchBoundedJson<CommerceEventRecord>(
      `${this.baseUrl}/api/v1/stores/${this.storeSlug}/events/${encodeURIComponent(eventId)}/replay`,
      "replayOutboxEvent",
      { method: "POST", headers: this.headers() },
    );
  }

  public async getShippingCredentials(): Promise<ByocShippingSummary> {
    return fetchBoundedJson<ByocShippingSummary>(
      `${this.baseUrl}/api/v1/stores/${this.storeSlug}/shipping/credentials`,
      "getShippingCredentials",
      { headers: this.headers() },
    );
  }

  public async fetchShippingRates(
    orderId: string,
    weightGrams = 500,
    destCountry?: string,
  ): Promise<ShippingRateQuote[]> {
    return fetchBoundedJson<ShippingRateQuote[]>(
      `${this.baseUrl}/api/v1/stores/${this.storeSlug}/orders/${encodeURIComponent(orderId)}/shipping/rates`,
      "fetchShippingRates",
      {
        method: "POST",
        headers: this.headers(),
        body: JSON.stringify({ weight_grams: weightGrams, dest_country: destCountry }),
      },
    );
  }

  public async buyShippingLabel(
    orderId: string,
    input: { idempotency_key: string; carrier: string; service_level: string; rate_minor: number },
  ): Promise<BuyShippingLabelOutcome> {
    return fetchBoundedJson<BuyShippingLabelOutcome>(
      `${this.baseUrl}/api/v1/stores/${this.storeSlug}/orders/${encodeURIComponent(orderId)}/shipping/buy-label`,
      "buyShippingLabel",
      {
        method: "POST",
        headers: this.headers(),
        body: JSON.stringify(input),
      },
    );
  }

  public async listDeliveryRoutes(): Promise<DeliveryRouteRecord[]> {
    return fetchBoundedJson<DeliveryRouteRecord[]>(
      `${this.baseUrl}/api/v1/stores/${this.storeSlug}/local-commerce/routes`,
      "listDeliveryRoutes",
      { headers: this.headers() },
    );
  }

  public async getBillingProfile(): Promise<TenantBillingProfile> {
    return fetchBoundedJson<TenantBillingProfile>(
      `${this.baseUrl}/api/v1/stores/${this.storeSlug}/billing/profile`,
      "getBillingProfile",
      { headers: this.headers() },
    );
  }

  public async getMerchantRiskAssessment(): Promise<MerchantRiskAssessment> {
    return fetchBoundedJson<MerchantRiskAssessment>(
      `${this.baseUrl}/api/v1/stores/${this.storeSlug}/risk/assessment`,
      "getMerchantRiskAssessment",
      { headers: this.headers() },
    );
  }

  public async listWebhookEndpoints(): Promise<WebhookEndpointSummary[]> {
    return fetchBoundedJson<WebhookEndpointSummary[]>(
      `${this.baseUrl}/api/v1/stores/${this.storeSlug}/webhooks/endpoints`,
      "listWebhookEndpoints",
      { headers: this.headers() },
    );
  }

  public async listSavedForLater(): Promise<SavedForLaterItem[]> {
    return fetchBoundedJson<SavedForLaterItem[]>(
      `${this.baseUrl}/api/v1/stores/${this.storeSlug}/cart/saved-for-later`,
      "listSavedForLater",
      { headers: this.headers() },
    );
  }

  public async listCustomersLtv(limit = 100): Promise<CustomerLtvSummary[]> {
    return fetchBoundedJson<CustomerLtvSummary[]>(
      `${this.baseUrl}/api/v1/stores/${this.storeSlug}/customers?limit=${limit}`,
      "listCustomersLtv",
      { headers: this.headers() },
    );
  }

  public async listBundles(): Promise<ProductBundle[]> {
    return fetchBoundedJson<ProductBundle[]>(
      `${this.baseUrl}/api/v1/stores/${this.storeSlug}/bundles`,
      "listBundles",
      { headers: this.headers() },
    );
  }

  public async listOrderNotes(orderId: string): Promise<OrderNoteRecord[]> {
    return fetchBoundedJson<OrderNoteRecord[]>(
      `${this.baseUrl}/api/v1/stores/${this.storeSlug}/orders/${encodeURIComponent(orderId)}/notes`,
      "listOrderNotes",
      { headers: this.headers() },
    );
  }

  public cartTransport(): CartTransport {
    return {
      fetchCart: async (): Promise<Cart> =>
        fetchBoundedJson<Cart>(
          `${this.baseUrl}/api/v1/stores/${this.storeSlug}/cart`,
          "fetchCart",
          { headers: this.headers() },
        ),
      mutateAddItem: async (input) => {
        const signal =
          typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
            ? AbortSignal.timeout(DEFAULT_API_TIMEOUT_MS)
            : undefined;
        const res = await fetch(`${this.baseUrl}/api/v1/stores/${this.storeSlug}/cart/items`, {
          method: "POST",
          headers: this.headers({ "if-match": `"v${input.expected_version}"` }),
          body: JSON.stringify(input),
          signal,
        });
        if (res.status === 409) return { status: 409, conflict: true };
        const cart = res.ok ? ((await res.json()) as Cart) : undefined;
        return { status: res.status, cart };
      },
      revalidate: async (): Promise<CartRevalidationReport> =>
        fetchBoundedJson<CartRevalidationReport>(
          `${this.baseUrl}/api/v1/stores/${this.storeSlug}/cart/revalidate`,
          "revalidate",
          { method: "POST", headers: this.headers() },
        ),
    };
  }

  public async getSetupStatus(): Promise<SetupStatusResponse> {
    return fetchSetupStatus(this.baseUrl);
  }

  public async initializeDeployment(
    input: InitializeDeploymentInput,
  ): Promise<InitializeDeploymentOutcome> {
    return initializeDeploymentApi(input, this.baseUrl);
  }

  public async updateDeploymentMode(
    adminBearerToken: string,
    input: UpdateDeploymentModeInput,
  ): Promise<DeploymentInstallationState> {
    return updateDeploymentModeApi(adminBearerToken, input, this.baseUrl);
  }
}

export function fetchBoundedGet<T>(baseUrl: string, path: string, opName: string): Promise<T> {
  return fetchBoundedJson<T>(`${baseUrl.replace(/\/+$/, "")}${path}`, opName);
}

function fetchBoundedBearerJson<T>(
  baseUrl: string,
  path: string,
  opName: string,
  method: "POST" | "PUT",
  adminBearerToken: string,
  body: unknown,
): Promise<T> {
  return fetchBoundedJson<T>(`${baseUrl.replace(/\/+$/, "")}${path}`, opName, {
    method,
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${adminBearerToken}`,
    },
    body: JSON.stringify(body),
  });
}

export async function fetchSetupStatus(baseUrl = ""): Promise<SetupStatusResponse> {
  return fetchBoundedGet<SetupStatusResponse>(baseUrl, "/api/v1/setup/status", "getSetupStatus");
}

export async function initializeDeploymentApi(
  input: InitializeDeploymentInput,
  baseUrl = "",
): Promise<InitializeDeploymentOutcome> {
  const clean = baseUrl.replace(/\/+$/, "");
  return fetchBoundedJson<InitializeDeploymentOutcome>(
    `${clean}/api/v1/setup/initialize`,
    "initializeDeployment",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    },
  );
}

export async function updateDeploymentModeApi(
  adminBearerToken: string,
  input: UpdateDeploymentModeInput,
  baseUrl = "",
): Promise<DeploymentInstallationState> {
  return fetchBoundedBearerJson<DeploymentInstallationState>(
    baseUrl,
    "/api/v1/setup/mode",
    "updateDeploymentMode",
    "PUT",
    adminBearerToken,
    input,
  );
}
