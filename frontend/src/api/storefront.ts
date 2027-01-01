// [LAYER: UI]
import { BoundedTtlCache } from "../lib/bounded-cache.ts";
import { loadStorefrontCartId } from "../lib/storage.ts";
import type {
  CartStateRecord,
  CmsAppRecord,
  CmsProductRecord,
  CmsReturnRecord,
  CustomerOrderSummaryRecord,
  PortalAuthSession,
  PublicOrderStatusRecord,
} from "../types/galx.ts";
import { emitCacheInvalidation, onCacheInvalidation } from "./cache-bus.ts";
import { apiFetch } from "./http.ts";
import { normalizeCmsProduct } from "./product-normalizer.ts";
import { generateIdempotencyKey } from "./work-coordination.ts";
import { customerAuth, ensureGuestCartToken } from "./storefront-auth.ts";
import {
  clearStoreCartCache,
  normalizeCartState,
  setStoreCartCache,
  type RawCartResponse,
} from "./storefront-cart.ts";

export {
  addToStoreCart,
  clearStoreCartCache,
  getStoreCart,
  normalizeCartState,
  removeFromStoreCart,
  revalidateStoreCart,
  subscribeCrossTabCartUpdates,
  syncStoreCart,
  updateStoreCartItemQuantity,
} from "./storefront-cart.ts";

export {
  confirmCustomerPasswordReset,
  createStoreTicket,
  getCustomerMe,
  listCustomerTickets,
  replyStoreTicket,
  requestCustomerPasswordReset,
} from "./storefront-auth.ts";

interface StripePublicConfig {
  configured: boolean;
  publishable_key?: string | null;
  mode: string;
  connect_account_id?: string | null;
  platform_fee_bps?: number | null;
  webhook_configured?: boolean;
}

export interface NowPaymentsPublicConfig {
  enabled: boolean;
  configured: boolean;
  sandbox: boolean;
  payout_currency?: string | null;
  platform_fee_bps: number;
}

interface CreateNowPaymentsInvoiceResponse {
  invoice_id: string;
  invoice_url: string;
  order_id: string;
  order_number: string;
  amount_cents: number;
  currency: string;
  platform_fee_cents: number;
  net_payout_cents: number;
  status: string;
}

const STOREFRONT_CACHE_TTL_MS = 15_000;
const STRIPE_CONFIG_TTL_MS = 60_000;
const STOREFRONT_PRODUCT_CACHE_MAX = 48;
const MAX_STOREFRONT_INFLIGHT = 128;
const MAX_STOREFRONT_CACHE_ENTRIES = 128;
const STOREFRONT_INFLIGHT_DEADLINE_MS = 15_000;

const storeSiteCache = new BoundedTtlCache<CmsAppRecord>({
  maxEntries: MAX_STOREFRONT_CACHE_ENTRIES,
  ttlMs: STOREFRONT_CACHE_TTL_MS,
  maxInflight: MAX_STOREFRONT_INFLIGHT,
  deadlineMs: STOREFRONT_INFLIGHT_DEADLINE_MS,
  browserOnly: true,
});
const storeCatalogCache = new BoundedTtlCache<CmsProductRecord[]>({
  maxEntries: MAX_STOREFRONT_CACHE_ENTRIES,
  ttlMs: STOREFRONT_CACHE_TTL_MS,
  maxInflight: MAX_STOREFRONT_INFLIGHT,
  deadlineMs: STOREFRONT_INFLIGHT_DEADLINE_MS,
  browserOnly: true,
});
const storeProductCache = new BoundedTtlCache<CmsProductRecord>({
  maxEntries: STOREFRONT_PRODUCT_CACHE_MAX,
  ttlMs: STOREFRONT_CACHE_TTL_MS,
  maxInflight: MAX_STOREFRONT_INFLIGHT,
  deadlineMs: STOREFRONT_INFLIGHT_DEADLINE_MS,
  browserOnly: true,
});
const storeRecommendationsCache = new BoundedTtlCache<CmsProductRecord[]>({
  maxEntries: STOREFRONT_PRODUCT_CACHE_MAX,
  ttlMs: STOREFRONT_CACHE_TTL_MS,
  maxInflight: MAX_STOREFRONT_INFLIGHT,
  deadlineMs: STOREFRONT_INFLIGHT_DEADLINE_MS,
  browserOnly: true,
});
const stripePublicConfigCache = new BoundedTtlCache<StripePublicConfig>({
  maxEntries: 24,
  ttlMs: STRIPE_CONFIG_TTL_MS,
  maxInflight: MAX_STOREFRONT_INFLIGHT,
  deadlineMs: STOREFRONT_INFLIGHT_DEADLINE_MS,
  browserOnly: true,
});
const nowPaymentsConfigCache = new BoundedTtlCache<NowPaymentsPublicConfig>({
  maxEntries: 24,
  ttlMs: STRIPE_CONFIG_TTL_MS,
  maxInflight: MAX_STOREFRONT_INFLIGHT,
  deadlineMs: STOREFRONT_INFLIGHT_DEADLINE_MS,
  browserOnly: true,
});

function invalidateStorefrontClientCache(slug?: string): void {
  if (!slug) {
    storeSiteCache.clear();
    storeCatalogCache.clear();
    storeProductCache.clear();
    storeRecommendationsCache.clear();
    stripePublicConfigCache.clear();
    nowPaymentsConfigCache.clear();
    clearStoreCartCache();
    return;
  }
  const prefix = `${slug}::`;
  storeSiteCache.delete(slug);
  storeCatalogCache.delete(slug);
  stripePublicConfigCache.delete(slug);
  nowPaymentsConfigCache.delete(slug);
  clearStoreCartCache(slug);
  storeProductCache.deletePrefix(prefix);
  storeRecommendationsCache.deletePrefix(prefix);
}

onCacheInvalidation("storefront", (slug) => invalidateStorefrontClientCache(slug));
onCacheInvalidation("session", () => invalidateStorefrontClientCache());

export async function getPublishedStore(slug: string): Promise<CmsAppRecord> {
  return storeSiteCache.getOrLoad(slug, "getPublishedStore", () =>
    apiFetch<CmsAppRecord>(`/v1/cms/sites/${encodeURIComponent(slug)}`, {
      method: "GET",
      requireAuth: false,
    }),
  );
}

export async function getStoreCatalog(slug: string): Promise<CmsProductRecord[]> {
  return storeCatalogCache.getOrLoad(slug, "getStoreCatalog", async () => {
    const raw = await apiFetch<unknown[]>(
      `/v1/cms/sites/${encodeURIComponent(slug)}/ops/catalog`,
      { method: "GET", requireAuth: false },
    );
    return (Array.isArray(raw) ? raw : []).map((item) =>
      normalizeCmsProduct(item, slug, true),
    );
  });
}

function normalizeProductListResponse(
  res: unknown,
  slug: string,
): CmsProductRecord[] {
  const rawList = Array.isArray(res)
    ? res
    : res && typeof res === "object" && "items" in res && Array.isArray((res as { items: unknown }).items)
      ? (res as { items: unknown[] }).items
      : [];
  return rawList.map((raw) => normalizeCmsProduct(raw, slug, true));
}

interface StoreCatalogQueryOptions {
  q?: string;
  category?: string;
  tag?: string;
  sort?: string;
  minPriceCents?: number;
  maxPriceCents?: number;
  inStock?: boolean;
  page?: number;
  pageSize?: number;
}

interface StoreCatalogQueryResult {
  items: CmsProductRecord[];
  total: number;
  page: number;
  pageSize: number;
  categories: Record<string, number>;
}

export async function queryStoreCatalog(
  slug: string,
  options: StoreCatalogQueryOptions = {},
  signal?: AbortSignal,
): Promise<StoreCatalogQueryResult> {
  const qs = new URLSearchParams();
  if (options.q?.trim()) qs.set("q", options.q.trim());
  if (options.tag?.trim()) qs.set("tag", options.tag.trim());
  if (options.sort?.trim()) qs.set("sort", options.sort.trim());
  if (typeof options.minPriceCents === "number" && options.minPriceCents >= 0) {
    qs.set("min_price_cents", String(Math.round(options.minPriceCents)));
  }
  if (typeof options.maxPriceCents === "number" && options.maxPriceCents >= 0) {
    qs.set("max_price_cents", String(Math.round(options.maxPriceCents)));
  }
  if (options.inStock) qs.set("in_stock", "true");
  if (typeof options.page === "number" && options.page > 0) {
    qs.set("page", String(options.page));
  }
  if (typeof options.pageSize === "number" && options.pageSize > 0) {
    qs.set("page_size", String(options.pageSize));
  }

  let path = `/v1/cms/sites/${encodeURIComponent(slug)}/search/products`;
  if (options.category?.trim()) {
    if (options.q?.trim()) {
      qs.set("category", options.category.trim());
    } else {
      path = `/v1/cms/sites/${encodeURIComponent(slug)}/categories/${encodeURIComponent(options.category.trim())}/products`;
    }
  }
  const queryStr = qs.toString();
  const res = await apiFetch<unknown>(queryStr ? `${path}?${queryStr}` : path, {
    method: "GET",
    requireAuth: false,
    signal,
  });
  const items = normalizeProductListResponse(res, slug);
  const obj = res && typeof res === "object" ? (res as Record<string, unknown>) : {};
  return {
    items,
    total: typeof obj.total === "number" ? obj.total : items.length,
    page: typeof obj.page === "number" ? obj.page : (options.page ?? 1),
    pageSize: typeof obj.page_size === "number" ? obj.page_size : (options.pageSize ?? 24),
    categories:
      obj.categories && typeof obj.categories === "object"
        ? (obj.categories as Record<string, number>)
        : {},
  };
}

function raceCallerAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    return Promise.reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (val) => {
        signal.removeEventListener("abort", onAbort);
        resolve(val);
      },
      (err) => {
        signal.removeEventListener("abort", onAbort);
        reject(err);
      },
    );
  });
}

export async function getStoreProductDetail(
  slug: string,
  productId: string,
  signal?: AbortSignal,
): Promise<CmsProductRecord> {
  const cacheKey = `${slug}::${productId}`;
  // Never pass a single caller's AbortSignal into the shared single-flight loader,
  // or unmounting Caller A would abort Caller B's coalesced fetch.
  return raceCallerAbort(
    storeProductCache.getOrLoad(cacheKey, "getStoreProductDetail", async () => {
      const raw = await apiFetch<unknown>(
        `/v1/cms/sites/${encodeURIComponent(slug)}/products/${encodeURIComponent(productId)}`,
        { method: "GET", requireAuth: false },
      );
      return normalizeCmsProduct(raw, slug, true);
    }),
    signal,
  );
}

export async function getProductRecommendations(
  slug: string,
  productId: string,
  signal?: AbortSignal,
): Promise<CmsProductRecord[]> {
  const cacheKey = `${slug}::${productId}`;
  return raceCallerAbort(
    storeRecommendationsCache.getOrLoad(cacheKey, "getProductRecommendations", async () => {
      const raw = await apiFetch<CmsProductRecord[] | { items?: CmsProductRecord[] }>(
        `/v1/cms/sites/${encodeURIComponent(slug)}/products/${encodeURIComponent(productId)}/recommendations`,
        { method: "GET", requireAuth: false },
      );
      const rawList = Array.isArray(raw) ? raw : Array.isArray(raw?.items) ? raw.items : [];
      return rawList.map((item) => normalizeCmsProduct(item, slug, true));
    }),
    signal,
  );
}

export async function checkoutStoreCart(
  slug: string,
  req: {
    guest_email: string;
    shipping_address: {
      label: string;
      line1: string;
      line2?: string;
      city: string;
      state?: string;
      country: string;
      postal_code: string;
      phone?: string;
      delivery_instructions?: string;
    };
    shipping_cents?: number;
    delivery_method?: string;
    delivery_quote_id?: string;
    tax_bps?: number;
    promo_code?: string;
    payment_method?: string;
    payment_intent_id?: string;
    idempotency_key?: string;
    expected_version?: number;
  },
): Promise<{
  order_id: string;
  tracking_token?: string;
  total_cents: number;
  status?: string;
  payment_status?: string;
}> {
  const cartId = loadStorefrontCartId(slug);
  const auth = customerAuth(slug);
  const idem = req.idempotency_key?.trim() || generateIdempotencyKey("checkout", slug);
  const res = await apiFetch<{
    order_id: string;
    tracking_token?: string;
    total_cents: number;
    status?: string;
    payment_status?: string;
  }>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/ops/cart/checkout`,
    {
      method: "POST",
      body: JSON.stringify({ ...req, idempotency_key: idem, ...(cartId ? { cart_id: cartId } : {}) }),
      timeoutMs: 35_000,
      idempotencyKey: idem,
      sideEffectClass: "external_mutating",
      ...auth,
      headers: {
        ...auth.headers,
        "Idempotency-Key": idem,
      },
    },
  );
  invalidateStorefrontClientCache(slug);
  emitCacheInvalidation("ebooks", slug);
  emitCacheInvalidation("media", slug);
  emitCacheInvalidation("digital", slug);
  emitCacheInvalidation("creator", slug);
  return res;
}

export function getNowPaymentsPublicConfig(
  slug: string,
  signal?: AbortSignal,
): Promise<NowPaymentsPublicConfig> {
  return raceCallerAbort(
    nowPaymentsConfigCache.getOrLoad(slug, "getNowPaymentsPublicConfig", () =>
      apiFetch<NowPaymentsPublicConfig>(
        `/v1/cms/sites/${encodeURIComponent(slug)}/ops/payments/nowpayments/config`,
        { method: "GET", requireAuth: false },
      ),
    ),
    signal,
  );
}

export async function createNowPaymentsInvoice(
  slug: string,
  req: {
    guest_email?: string;
    promo_code?: string;
    warehouse_id?: string;
    shipping_cents?: number;
    tax_bps?: number;
    currency?: string;
    delivery_method?: string;
    delivery_quote_id?: string;
    pay_currency?: string;
    success_url?: string;
    cancel_url?: string;
    shipping_address?: {
      label: string;
      line1: string;
      line2?: string;
      city: string;
      state?: string;
      country: string;
      postal_code: string;
      phone?: string;
      delivery_instructions?: string;
    };
    idempotency_key?: string;
    expected_version?: number;
  },
): Promise<CreateNowPaymentsInvoiceResponse> {
  const auth = customerAuth(slug);
  const idem = req.idempotency_key?.trim() || generateIdempotencyKey("nowpay", slug);
  const res = await apiFetch<CreateNowPaymentsInvoiceResponse>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/ops/payments/nowpayments/invoice`,
    {
      method: "POST",
      body: JSON.stringify({ ...req, idempotency_key: idem }),
      timeoutMs: 35_000,
      idempotencyKey: idem,
      sideEffectClass: "external_mutating",
      ...auth,
      headers: {
        ...auth.headers,
        "Idempotency-Key": idem,
      },
    },
  );
  emitCacheInvalidation("storefront", slug);
  return res;
}

export async function getStripePublicConfig(
  slug: string,
  signal?: AbortSignal,
): Promise<StripePublicConfig> {
  return raceCallerAbort(
    stripePublicConfigCache.getOrLoad(slug, "getStripePublicConfig", () =>
      apiFetch<StripePublicConfig>(
        `/v1/cms/sites/${encodeURIComponent(slug)}/ops/payments/stripe/config`,
        { method: "GET", requireAuth: false },
      ),
    ),
    signal,
  );
}

export function createStripePaymentIntent(
  slug: string,
  req: {
    guest_email?: string;
    promo_code?: string;
    warehouse_id?: string;
    shipping_cents?: number;
    tax_bps?: number;
    currency?: string;
    delivery_method?: string;
    delivery_quote_id?: string;
    shipping_address?: {
      label: string;
      line1: string;
      line2?: string;
      city: string;
      state?: string;
      country: string;
      postal_code: string;
      phone?: string;
      delivery_instructions?: string;
    };
    idempotency_key?: string;
    expected_version?: number;
  },
): Promise<{
  payment_intent_id: string;
  client_secret: string;
  publishable_key: string;
  amount_cents: number;
  currency: string;
  status: string;
  mode: string;
}> {
  const auth = customerAuth(slug);
  const idem = req.idempotency_key?.trim() || generateIdempotencyKey("stripe-pi", slug);
  return apiFetch(
    `/v1/cms/sites/${encodeURIComponent(slug)}/ops/payments/stripe/intent`,
    {
      method: "POST",
      body: JSON.stringify({ ...req, idempotency_key: idem }),
      timeoutMs: 35_000,
      idempotencyKey: idem,
      sideEffectClass: "external_mutating",
      ...auth,
      headers: {
        ...auth.headers,
        "Idempotency-Key": idem,
      },
    },
  );
}

export function listCustomerOrders(
  slug: string,
  signal?: AbortSignal,
): Promise<CustomerOrderSummaryRecord[]> {
  return apiFetch<CustomerOrderSummaryRecord[]>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/ops/customers/me/orders`,
    { method: "GET", ...customerAuth(slug), signal },
  );
}

export function lookupOrderTracking(
  slug: string,
  orderId: string,
  opts: { email?: string; order_token?: string; token?: string },
): Promise<PublicOrderStatusRecord> {
  const qs = new URLSearchParams();
  if (opts.email?.trim()) qs.set("email", opts.email.trim());
  const tok = opts.order_token?.trim() || opts.token?.trim();
  if (tok) qs.set("order_token", tok);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<PublicOrderStatusRecord>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/ops/orders/${encodeURIComponent(orderId)}/tracking${suffix}`,
    { method: "GET", ...customerAuth(slug) },
  );
}

export function requestOrderTrackingLink(
  slug: string,
  orderId: string,
): Promise<{ ok?: boolean; message?: string }> {
  return apiFetch(
    `/v1/cms/sites/${encodeURIComponent(slug)}/ops/orders/${encodeURIComponent(orderId)}/request-link`,
    { method: "POST", body: JSON.stringify({}) },
  );
}

export function createCustomerReturn(
  slug: string,
  req: {
    order_id: string;
    reason: string;
    refund_amount_cents: number;
    restock?: boolean;
    items?: { product_id: string; variant_id?: string | null; quantity: number }[];
  },
): Promise<CmsReturnRecord> {
  return apiFetch<CmsReturnRecord>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/ops/returns`,
    {
      method: "POST",
      body: JSON.stringify({ restock: false, ...req }),
      ...customerAuth(slug),
    },
  );
}

export function cancelCustomerOrder(
  slug: string,
  orderId: string,
  req: { reason?: string; idempotency_key?: string } = {},
): Promise<import("../types/galx.ts").CmsOrderRecord> {
  return apiFetch(
    `/v1/cms/sites/${encodeURIComponent(slug)}/ops/orders/${encodeURIComponent(orderId)}/customer-cancel`,
    {
      method: "POST",
      body: JSON.stringify(req),
      ...customerAuth(slug),
    },
  );
}

export function updateCustomerOrderShipping(
  slug: string,
  orderId: string,
  req: {
    shipping_address: {
      line1: string;
      line2?: string;
      city: string;
      state?: string;
      postal_code: string;
      country: string;
    };
    idempotency_key?: string;
  },
): Promise<import("../types/galx.ts").CmsOrderRecord> {
  return apiFetch(
    `/v1/cms/sites/${encodeURIComponent(slug)}/ops/orders/${encodeURIComponent(orderId)}/shipping-address`,
    {
      method: "PUT",
      body: JSON.stringify({
        ...req,
        shipping_address: { label: "Shipping", ...req.shipping_address },
      }),
      ...customerAuth(slug),
    },
  );
}

interface PromoValidationResponse {
  valid: boolean;
  code?: string;
  discount_cents: number;
  message?: string;
  kind?: "percent_bps" | "fixed_cents";
  value?: number;
  min_order_cents?: number;
  max_discount_cents?: number;
}

export function validatePromoCode(
  slug: string,
  code: string,
  subtotalCents: number,
): Promise<PromoValidationResponse> {
  return apiFetch<PromoValidationResponse>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/ops/promotions/validate`,
    {
      method: "POST",
      body: JSON.stringify({ code, subtotal_cents: subtotalCents }),
      requireAuth: false,
    },
  );
}

export function getPublicOrderStatus(
  slug: string,
  orderId: string,
  trackingToken?: string,
): Promise<PublicOrderStatusRecord> {
  const qs = trackingToken ? `?order_token=${encodeURIComponent(trackingToken)}` : "";
  return apiFetch<PublicOrderStatusRecord>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/ops/orders/${encodeURIComponent(orderId)}/tracking${qs}`,
    { method: "GET", ...customerAuth(slug) },
  );
}

export function reorderIntoCart(
  slug: string,
  orderId: string,
  creds?: { email?: string; order_token?: string },
): Promise<CartStateRecord> {
  const bodyPayload: Record<string, string> = {};
  if (creds?.email?.trim()) bodyPayload.email = creds.email.trim();
  if (creds?.order_token?.trim()) bodyPayload.order_token = creds.order_token.trim();
  return apiFetch<RawCartResponse>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/ops/orders/${encodeURIComponent(orderId)}/reorder`,
    { method: "POST", body: JSON.stringify(bodyPayload), ...customerAuth(slug) },
  ).then((raw) => setStoreCartCache(slug, normalizeCartState(raw)));
}

function emitViewerAuthInvalidation(slug: string): void {
  invalidateStorefrontClientCache(slug);
  emitCacheInvalidation("ebooks", slug);
  emitCacheInvalidation("media", slug);
  emitCacheInvalidation("digital", slug);
  emitCacheInvalidation("creator", slug);
}

export async function registerCustomerAccount(
  slug: string,
  req: { email: string; name: string; password: string; turnstile_token?: string },
): Promise<PortalAuthSession> {
  const cartToken = ensureGuestCartToken(slug);
  const res = await apiFetch<PortalAuthSession>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/auth/register`,
    {
      method: "POST",
      body: JSON.stringify({
        email: req.email,
        display_name: req.name,
        password: req.password,
        ...(req.turnstile_token ? { turnstile_token: req.turnstile_token } : {}),
      }),
      headers: { "x-cart-token": cartToken },
      requireAuth: false,
    },
  );
  emitViewerAuthInvalidation(slug);
  return res;
}

export async function loginCustomerAccount(
  slug: string,
  req: { email: string; password: string; turnstile_token?: string },
): Promise<PortalAuthSession> {
  const cartToken = ensureGuestCartToken(slug);
  const res = await apiFetch<PortalAuthSession>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/auth/login`,
    {
      method: "POST",
      body: JSON.stringify(req),
      headers: { "x-cart-token": cartToken },
      requireAuth: false,
    },
  );
  emitViewerAuthInvalidation(slug);
  return res;
}

export async function logoutCustomerAccount(slug: string, token: string): Promise<void> {
  const authOpts = customerAuth(slug);
  await apiFetch<void>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/auth/logout`,
    {
      method: "POST",
      body: JSON.stringify({}),
      ...authOpts,
      headers: token
        ? {
          Authorization: `Bearer ${token}`,
          "x-portal-token": token,
        }
        : authOpts.headers,
    },
  );
  emitViewerAuthInvalidation(slug);
}
