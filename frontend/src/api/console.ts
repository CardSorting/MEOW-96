// [LAYER: UI]
import {
  clearConsolePortalToken,
  loadConsolePortalToken,
  loadSettings,
  saveConsolePortalToken,
} from "../lib/storage.ts";
import { raceWithDeadline } from "../lib/swr-cache.ts";
import type {
  CatalogQualityReport,
  CmsAppRecord,
  CmsCustomerRecord,
  CmsOrderRecord,
  CmsProductRecord,
  CmsPromotionRecord,
  CmsRole,
  CmsSiteAnalyticsRecord,
  CmsSupplierRecord,
  CmsTicketRecord,
  OpsOverviewSnapshot,
  PortalAuthSession,
  PortalUserView,
  ProductAttributeRecord,
  ProductMediaRecord,
  StorefrontBrandingConfig,
  TenantStoreSetupRequest,
  TenantStoreSetupResult,
} from "../types/galx.ts";
import { buildAutoStorefrontPages } from "../lib/auto-storefront-pages.ts";
import type { BackendProductVariantPayload } from "../lib/product-variants.ts";
import { DEFAULT_STOREFRONT_CONFIG } from "../lib/storefront-config.ts";
import { emitCacheInvalidation, onCacheInvalidation } from "./cache-bus.ts";
import { fetchSwr, invalidateSwrPrefix, peekSwr, tenantSwrKey } from "../lib/swr-cache.ts";
import { ApiError, apiFetch, type ApiFetchOptions } from "./http.ts";
import { normalizeCmsProduct, normalizeOpsOverviewSnapshot } from "./product-normalizer.ts";

export { checkSlugAvailability } from "./slugs.ts";
export { DEFAULT_STOREFRONT_CONFIG, parseStorefrontConfig } from "../lib/storefront-config.ts";

let ownerSsoGeneration = 0;
const MAX_OWNER_SSO_INFLIGHT = 64;
const OWNER_SSO_DEADLINE_MS = 35_000;
const inFlightOwnerSso = new Map<string, Promise<string>>();

export async function ensureConsolePortalToken(
  siteRef: string,
  forceRefresh = false,
): Promise<string> {
  if (!forceRefresh) {
    const cached = loadConsolePortalToken(siteRef);
    if (cached) return cached;
    const inflight = inFlightOwnerSso.get(siteRef);
    if (inflight) return raceWithDeadline(inflight, "ensureConsolePortalToken", OWNER_SSO_DEADLINE_MS);
  }
  const capturedGen = ownerSsoGeneration;
  const fetchOwnerToken = (timeoutMs: number) =>
    apiFetch<PortalAuthSession>(
      `/v1/cms/sites/${encodeURIComponent(siteRef)}/auth/owner-sso`,
      { method: "POST", timeoutMs, body: JSON.stringify({}) },
    );
  const executeSso = () =>
    fetchOwnerToken(12_000)
      .catch((err) => {
        const isTransientAbort =
          err instanceof DOMException &&
          (err.name === "TimeoutError" || err.name === "AbortError");
        if (!isTransientAbort || capturedGen !== ownerSsoGeneration) {
          throw err;
        }
        return fetchOwnerToken(20_000);
      })
      .then((res) => {
        if (capturedGen === ownerSsoGeneration) {
          saveConsolePortalToken(siteRef, res.token);
        }
        return res.token;
      });

  if (inFlightOwnerSso.size >= MAX_OWNER_SSO_INFLIGHT) {
    return raceWithDeadline(executeSso(), "ensureConsolePortalToken", OWNER_SSO_DEADLINE_MS);
  }

  const reqPromise = executeSso().finally(() => {
    if (inFlightOwnerSso.get(siteRef) === reqPromise) {
      inFlightOwnerSso.delete(siteRef);
    }
  });
  inFlightOwnerSso.set(siteRef, reqPromise);
  return raceWithDeadline(reqPromise, "ensureConsolePortalToken", OWNER_SSO_DEADLINE_MS);
}

const OPS_OVERVIEW_FRESH_MS = 90_000;
const OPS_OVERVIEW_STALE_MS = 10 * 60 * 1000;

function opsOverviewCacheKey(slug: string): string {
  return tenantSwrKey(loadSettings().tenantId, `ops_overview:${slug.trim().toLowerCase()}`);
}

function catalogQualityCacheKey(slug: string): string {
  return tenantSwrKey(loadSettings().tenantId, `catalog_quality:${slug.trim().toLowerCase()}`);
}

function storeAnalyticsCacheKey(appId: string): string {
  return tenantSwrKey(loadSettings().tenantId, `store_analytics:${appId.trim().toLowerCase()}`);
}

export function peekOpsOverview(slug: string): OpsOverviewSnapshot | null {
  if (!slug.trim() || typeof window === "undefined") return null;
  return peekSwr<OpsOverviewSnapshot>(opsOverviewCacheKey(slug), true);
}

onCacheInvalidation("session", () => {
  ownerSsoGeneration += 1;
  inFlightOwnerSso.clear();
});

export function invalidateOpsOverviewCache(siteRef?: string): void {
  if (siteRef) {
    invalidateSwrPrefix(opsOverviewCacheKey(siteRef));
    invalidateSwrPrefix(catalogQualityCacheKey(siteRef));
    invalidateSwrPrefix(storeAnalyticsCacheKey(siteRef));
    emitCacheInvalidation("storefront", siteRef);
  } else {
    const tidPrefix = tenantSwrKey(loadSettings().tenantId, "");
    invalidateSwrPrefix(`${tidPrefix}ops_overview:`);
    invalidateSwrPrefix(`${tidPrefix}catalog_quality:`);
    invalidateSwrPrefix(`${tidPrefix}store_analytics:`);
    emitCacheInvalidation("storefront");
  }
}

export async function opsFetch<T>(
  siteRef: string,
  subPath: string,
  options: ApiFetchOptions = {},
): Promise<T> {
  const method = (options.method ?? "GET").toUpperCase();
  const fullPath = `/v1/cms/sites/${encodeURIComponent(siteRef)}${subPath}`;
  const activeSettings = options.settings ?? loadSettings();
  const hasPlatformSession = Boolean(
    activeSettings.sessionActive || activeSettings.bearerToken?.trim() || options.tokenOverride?.trim(),
  );
  const cachedPortalToken = loadConsolePortalToken(siteRef);
  const portalToken =
    cachedPortalToken || (hasPlatformSession ? "" : await ensureConsolePortalToken(siteRef));
  const baseHeaders: Record<string, string> = {
    ...(options.headers as Record<string, string> | undefined),
  };
  if (portalToken) {
    baseHeaders["x-portal-token"] = portalToken;
  }
  try {
    const res = await apiFetch<T>(fullPath, {
      ...options,
      timeoutMs: options.timeoutMs ?? 25_000,
      suppressSessionExpired: true,
      headers: baseHeaders,
    });
    if (method !== "GET") {
      invalidateOpsOverviewCache(siteRef);
      emitCacheInvalidation("discover");
    }
    return res;
  } catch (err) {
    if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
      const portalToken = await ensureConsolePortalToken(siteRef, true);
      const res = await apiFetch<T>(fullPath, {
        ...options,
        timeoutMs: options.timeoutMs ?? 25_000,
        suppressSessionExpired: true,
        headers: {
          ...(options.headers as Record<string, string> | undefined),
          "x-portal-token": portalToken,
        },
      });
      if (method !== "GET") {
        invalidateOpsOverviewCache(siteRef);
        emitCacheInvalidation("discover");
      }
      return res;
    }
    throw err;
  }
}

export function opsPostJson<T>(siteRef: string, subPath: string, payload: unknown = {}): Promise<T> {
  return opsFetch<T>(siteRef, subPath, { method: "POST", body: JSON.stringify(payload) });
}

export function opsPutJson<T>(siteRef: string, subPath: string, payload: unknown): Promise<T> {
  return opsFetch<T>(siteRef, subPath, { method: "PUT", body: JSON.stringify(payload) });
}

export function opsPatchJson<T>(siteRef: string, subPath: string, payload: unknown): Promise<T> {
  return opsFetch<T>(siteRef, subPath, { method: "PATCH", body: JSON.stringify(payload) });
}

export function opsDeleteJson<T>(siteRef: string, subPath: string): Promise<T> {
  return opsFetch<T>(siteRef, subPath, { method: "DELETE" });
}

export function listStores(settings?: ApiFetchOptions["settings"]): Promise<CmsAppRecord[]> {
  return apiFetch<CmsAppRecord[]>("/v1/cms/apps", {
    method: "GET",
    timeoutMs: 30_000,
    ...(settings ? { settings } : {}),
  });
}

export {
  buildAutoStorefrontPages,
  type AutoGeneratedPage,
} from "../lib/auto-storefront-pages.ts";

export function createStore(req: {
  name: string;
  description: string;
}): Promise<CmsAppRecord> {
  const initialConfig: StorefrontBrandingConfig = {
    ...DEFAULT_STOREFRONT_CONFIG,
    storeName: req.name,
    tagline: req.description,
  };
  return apiFetch<CmsAppRecord>("/v1/cms/apps", {
    method: "POST",
    body: JSON.stringify({
      name: req.name,
      description: req.description,
      model: "commerce-storefront-v1",
      files: [
        {
          path: "storefront.config.json",
          content: JSON.stringify(initialConfig, null, 2),
          language: "json",
          layer: "micro-overlay",
        },
      ],
      pages: buildAutoStorefrontPages(initialConfig, []),
    }),
  });
}

export async function setupTenantStore(
  req: TenantStoreSetupRequest,
): Promise<TenantStoreSetupResult> {
  const res = await apiFetch<TenantStoreSetupResult>("/v1/cms/stores/setup", {
    method: "POST",
    timeoutMs: 30_000,
    body: JSON.stringify(req),
  });
  if (!res || !res.app || !res.app.app_id) {
    throw new Error("Store setup returned an empty response. Please try again.");
  }
  if (res.owner_portal_token) {
    saveConsolePortalToken(res.app.app_id, res.owner_portal_token);
    if (res.app.published?.slug) {
      saveConsolePortalToken(res.app.published.slug, res.owner_portal_token);
    }
  }
  return res;
}

export async function deleteStore(appId: string): Promise<void> {
  await apiFetch<void>(`/v1/cms/apps/${encodeURIComponent(appId)}`, {
    method: "DELETE",
  });
  clearConsolePortalToken(appId);
}

export function saveStorefrontConfig(
  appId: string,
  config: StorefrontBrandingConfig,
  products?: CmsProductRecord[],
): Promise<CmsAppRecord> {
  return apiFetch<CmsAppRecord>(`/v1/cms/apps/${encodeURIComponent(appId)}/micro`, {
    method: "POST",
    body: JSON.stringify({
      name: config.storeName,
      summary: config.tagline,
      files: [
        {
          path: "storefront.config.json",
          content: JSON.stringify(config, null, 2),
          language: "json",
          layer: "micro-overlay",
        },
      ],
      ...(products !== undefined
        ? { pages: buildAutoStorefrontPages(config, products) }
        : {}),
    }),
  });
}

export async function publishStorefront(
  appId: string,
  req: {
    slug: string;
    visibility: "public" | "workspace" | "private";
    custom_domain?: string;
    config?: StorefrontBrandingConfig;
    products?: CmsProductRecord[];
  },
): Promise<CmsAppRecord> {
  if (req.config) {
    let products = req.products;
    if (products === undefined) {
      const cachedOverview = peekOpsOverview(req.slug) ?? peekOpsOverview(appId);
      if (cachedOverview) {
        products = cachedOverview.products ?? [];
      } else {
        products = await getOpsOverview(req.slug || appId)
          .then((ov) => ov.products ?? [])
          .catch(() => undefined);
      }
    }
    await saveStorefrontConfig(appId, req.config, products);
  }

  const published = await apiFetch<CmsAppRecord>(
    `/v1/cms/apps/${encodeURIComponent(appId)}/publish`,
    {
      method: "POST",
      body: JSON.stringify({
        publish_target: "heav3ns-press",
        slug: req.slug,
        visibility: req.visibility,
        custom_domain: req.custom_domain || null,
      }),
    },
  );
  invalidateOpsOverviewCache(appId);
  invalidateOpsOverviewCache(req.slug);
  emitCacheInvalidation("discover");
  return published;
}

export async function unpublishStorefront(appId: string): Promise<CmsAppRecord> {
  const res = await apiFetch<CmsAppRecord>(`/v1/cms/apps/${encodeURIComponent(appId)}/publish`, {
    method: "DELETE",
  });
  invalidateOpsOverviewCache(appId);
  emitCacheInvalidation("discover");
  return res;
}

export function getStoreAnalytics(
  appId: string,
  forceRefresh = false,
): Promise<CmsSiteAnalyticsRecord> {
  const run = () =>
    apiFetch<CmsSiteAnalyticsRecord>(`/v1/cms/apps/${encodeURIComponent(appId)}/analytics`, {
      method: "GET",
    });
  if (typeof window === "undefined") return run();
  return fetchSwr<CmsSiteAnalyticsRecord>(storeAnalyticsCacheKey(appId), run, {
    freshTtlMs: 120_000,
    staleTtlMs: 10 * 60 * 1000,
    forceRefresh,
    persistSession: true,
  });
}

export {
  applyAppTheme,
  getAppTheme,
  invalidateThemesCache,
  listThemes,
  patchAppThemeOverrides,
  rollbackAppTheme,
} from "./console-themes.ts";

export async function getOpsOverview(
  slug: string,
  forceRefresh = false,
): Promise<OpsOverviewSnapshot> {
  if (typeof window === "undefined") {
    const raw = await opsFetch<OpsOverviewSnapshot>(slug, "/ops/overview", { method: "GET" });
    return normalizeOpsOverviewSnapshot(raw, slug);
  }
  return fetchSwr<OpsOverviewSnapshot>(
    opsOverviewCacheKey(slug),
    async () => {
      const raw = await opsFetch<OpsOverviewSnapshot>(slug, "/ops/overview", { method: "GET" });
      return normalizeOpsOverviewSnapshot(raw, slug);
    },
    {
      freshTtlMs: OPS_OVERVIEW_FRESH_MS,
      staleTtlMs: OPS_OVERVIEW_STALE_MS,
      forceRefresh,
      persistSession: true,
    },
  );
}

export async function createProduct(
  slug: string,
  req: {
    sku: string;
    title: string;
    summary: string;
    description?: string;
    seo_title?: string;
    category: string;
    tags?: string[];
    price_cents: number;
    compare_at_price_cents?: number | null;
    currency?: string;
    supplier_id?: string | null;
    initial_stock?: number;
    status?: "draft" | "active" | "archived";
    publish_state?: "draft" | "published" | "unpublished" | "retired";
    media?: ProductMediaRecord[];
    attributes?: ProductAttributeRecord[];
    variants?: BackendProductVariantPayload[];
  },
): Promise<CmsProductRecord> {
  const created = await opsFetch<CmsProductRecord>(slug, "/ops/products", {
    method: "POST",
    body: JSON.stringify({
      ...req,
      description_html: req.description?.trim() || req.summary?.trim() || undefined,
    }),
  });
  return normalizeCmsProduct(created, slug, false);
}

export async function updateProductDraft(
  slug: string,
  req: {
    product_id: string;
    expected_version?: number;
    title?: string;
    summary?: string;
    description?: string;
    seo_title?: string;
    category?: string;
    tags?: string[];
    price_cents?: number;
    compare_at_price_cents?: number | null;
    media?: ProductMediaRecord[];
    attributes?: ProductAttributeRecord[];
    variants?: BackendProductVariantPayload[];
  },
): Promise<CmsProductRecord> {
  const hasContent =
    req.title !== undefined ||
    req.summary !== undefined ||
    req.description !== undefined ||
    req.seo_title !== undefined ||
    req.media !== undefined ||
    req.attributes !== undefined;
  const payload = {
    product_id: req.product_id,
    expected_version: req.expected_version ?? 1,
    category: req.category,
    tags: req.tags,
    price_cents: req.price_cents,
    ...(req.compare_at_price_cents !== undefined
      ? { compare_at_price_cents: req.compare_at_price_cents }
      : {}),
    content: hasContent
      ? {
          title: req.title ?? "",
          description_html: req.description ?? req.summary ?? "",
          ...(req.seo_title !== undefined ? { seo_title: req.seo_title } : {}),
          seo_description: req.summary ?? "",
          media: req.media ?? [],
          attributes: req.attributes ?? [],
        }
      : undefined,
  };
  const updated = await opsFetch<CmsProductRecord>(slug, "/ops/products/draft", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return normalizeCmsProduct(updated, slug, false);
}

export async function configureProductVariants(
  slug: string,
  productId: string,
  req: {
    expected_version: number;
    variants: BackendProductVariantPayload[];
  },
): Promise<CmsProductRecord> {
  const updated = await opsFetch<CmsProductRecord>(
    slug,
    `/ops/products/${encodeURIComponent(productId)}/variants`,
    {
      method: "POST",
      body: JSON.stringify(req),
    },
  );
  return normalizeCmsProduct(updated, slug, false);
}

export async function publishProduct(slug: string, productId: string): Promise<CmsProductRecord> {
  const res = await opsFetch<CmsProductRecord>(
    slug,
    `/ops/products/${encodeURIComponent(productId)}/publish`,
    { method: "POST", body: JSON.stringify({}) },
  );
  return normalizeCmsProduct(res, slug, false);
}

export async function unpublishProduct(
  slug: string,
  productId: string,
): Promise<CmsProductRecord> {
  const res = await opsFetch<CmsProductRecord>(
    slug,
    `/ops/products/${encodeURIComponent(productId)}/unpublish`,
    { method: "POST", body: JSON.stringify({}) },
  );
  return normalizeCmsProduct(res, slug, false);
}

export async function retireProduct(slug: string, productId: string): Promise<CmsProductRecord> {
  const res = await opsFetch<CmsProductRecord>(
    slug,
    `/ops/products/${encodeURIComponent(productId)}/retire`,
    { method: "POST", body: JSON.stringify({}) },
  );
  return normalizeCmsProduct(res, slug, false);
}

export function adjustInventory(
  slug: string,
  req: { product_id: string; delta: number; reason: string },
): Promise<Record<string, unknown>> {
  return opsFetch<Record<string, unknown>>(slug, "/ops/inventory/adjust", {
    method: "POST",
    body: JSON.stringify(req),
  });
}

export function getCatalogQuality(
  slug: string,
  forceRefresh = false,
): Promise<CatalogQualityReport> {
  const run = () =>
    opsFetch<CatalogQualityReport>(slug, "/ops/products/quality", {
      method: "GET",
    });
  if (typeof window === "undefined") return run();
  return fetchSwr<CatalogQualityReport>(catalogQualityCacheKey(slug), run, {
    freshTtlMs: 120_000,
    staleTtlMs: 10 * 60 * 1000,
    forceRefresh,
    persistSession: true,
  });
}

export function reconcileProjections(slug: string): Promise<Record<string, unknown>> {
  return opsFetch<Record<string, unknown>>(slug, "/ops/projections/reconcile", {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function captureOrderPayment(
  slug: string,
  orderId: string,
): Promise<CmsOrderRecord> {
  return opsPostJson<CmsOrderRecord>(slug, `/ops/orders/${encodeURIComponent(orderId)}/capture`);
}

export function fulfillOrder(
  slug: string,
  orderId: string,
  req: { carrier: string; tracking_number: string },
): Promise<CmsOrderRecord> {
  return opsPostJson<CmsOrderRecord>(slug, `/ops/orders/${encodeURIComponent(orderId)}/fulfill`, req);
}

export function refundOrder(
  slug: string,
  orderId: string,
  req: { amount_cents: number; reason: string },
): Promise<CmsOrderRecord> {
  return opsPostJson<CmsOrderRecord>(slug, `/ops/orders/${encodeURIComponent(orderId)}/refund`, req);
}

export function processReturn(
  slug: string,
  returnId: string,
  req: {
    status: string;
    approve_refund?: boolean;
    disposition?: string;
    resolution_type?: "refund" | "store_credit" | "exchange" | string;
    exchange_items?: { product_id: string; variant_id?: string | null; quantity: number }[];
  },
): Promise<import("@/types/galx").CmsReturnRecord> {
  return opsPostJson(slug, `/ops/returns/${encodeURIComponent(returnId)}/process`, req);
}

export function recoverStaleRefunds(
  slug: string,
  maxAgeSecs = 0,
): Promise<import("@/types/galx").CmsRefundRecord[]> {
  return opsPostJson(slug, `/ops/refunds/recover-stale`, { max_age_secs: maxAgeSecs });
}

export function getCustomerStoreCredit(
  slug: string,
  customerId: string,
): Promise<import("@/types/galx").StoreCreditBalanceRecord> {
  return opsFetch(slug, `/ops/customers/${encodeURIComponent(customerId)}/store-credit`);
}

export function issueStoreCredit(
  slug: string,
  customerId: string,
  req: { amount_cents: number; reason: string; idempotency_key?: string },
): Promise<import("@/types/galx").StoreCreditLedgerEntryRecord> {
  return opsPostJson(slug, `/ops/customers/${encodeURIComponent(customerId)}/store-credit/issue`, req);
}

export function reverseStoreCredit(
  slug: string,
  entryId: string,
  req: { reason: string; idempotency_key?: string },
): Promise<import("@/types/galx").StoreCreditLedgerEntryRecord> {
  return opsPostJson(slug, `/ops/store-credit/${encodeURIComponent(entryId)}/reverse`, req);
}

export function transitionOrderStatus(
  slug: string,
  orderId: string,
  status: string,
): Promise<CmsOrderRecord> {
  return opsPostJson<CmsOrderRecord>(slug, `/ops/orders/${encodeURIComponent(orderId)}/status`, { status });
}

export function createCustomer(
  slug: string,
  req: { email: string; name: string; phone?: string; segment?: string },
): Promise<CmsCustomerRecord> {
  return opsPostJson<CmsCustomerRecord>(slug, "/ops/customers", req);
}

export async function getCustomerDetail(
  slug: string,
  customerId: string,
): Promise<{ customer: CmsCustomerRecord; orders: CmsOrderRecord[] }> {
  const res = await opsFetch<{ customer: CmsCustomerRecord; orders: CmsOrderRecord[] }>(
    slug,
    `/ops/customers/${encodeURIComponent(customerId)}`,
    { method: "GET" },
  );
  const orders = (res.orders ?? []).map((o) => ({
    ...o,
    site_slug: o.site_slug || slug,
    refunded_cents: typeof o.refunded_cents === "number" ? o.refunded_cents : 0,
    currency: o.currency || "USD",
  }));
  const validOrders = orders.filter((o) => String(o.status || "").toLowerCase() !== "cancelled");
  const computedTotal = validOrders.reduce((sum, o) => sum + (o.total_cents ?? 0), 0);
  return {
    customer: {
      ...res.customer,
      site_slug: res.customer?.site_slug || slug,
      orders_count:
        typeof res.customer?.orders_count === "number" && Number.isFinite(res.customer.orders_count)
          ? res.customer.orders_count
          : validOrders.length,
      lifetime_value_cents:
        typeof res.customer?.lifetime_value_cents === "number" &&
        Number.isFinite(res.customer.lifetime_value_cents)
          ? res.customer.lifetime_value_cents
          : computedTotal,
    },
    orders,
  };
}

export function createSupplier(
  slug: string,
  req: { name: string; contact_email: string; lead_time_days: number },
): Promise<CmsSupplierRecord> {
  return opsPostJson<CmsSupplierRecord>(slug, "/ops/suppliers", req);
}

export function createPromotion(
  slug: string,
  req: {
    code: string;
    kind: "percent_bps" | "fixed_cents" | "free_shipping";
    value: number;
    min_order_cents?: number;
  },
): Promise<CmsPromotionRecord> {
  return opsPostJson<CmsPromotionRecord>(slug, "/ops/promotions", req);
}

export function listStaffUsers(slug: string): Promise<PortalUserView[]> {
  return opsFetch<PortalUserView[]>(slug, "/ops/users", { method: "GET" });
}

export function createStaffUser(
  slug: string,
  req: { email: string; name: string; password: string; role: CmsRole },
): Promise<PortalUserView> {
  return opsPostJson<PortalUserView>(slug, "/ops/users", {
    email: req.email,
    display_name: req.name,
    password: req.password,
    role: req.role,
    account_kind: "staff",
  });
}

export function updateStaffUserRole(
  slug: string,
  userId: string,
  role: CmsRole,
): Promise<PortalUserView> {
  return opsPutJson<PortalUserView>(slug, `/ops/users/${encodeURIComponent(userId)}/role`, { role });
}

export function revokeStaffSessions(slug: string, userId: string): Promise<void> {
  return opsPostJson<void>(slug, `/ops/users/${encodeURIComponent(userId)}/revoke-sessions`);
}

export function replyConsoleTicket(
  slug: string,
  ticketId: string,
  req: { body: string; is_internal?: boolean },
): Promise<CmsTicketRecord> {
  return opsPostJson<CmsTicketRecord>(slug, `/ops/tickets/${encodeURIComponent(ticketId)}/messages`, req);
}

export function updateConsoleTicket(
  slug: string,
  ticketId: string,
  req: { status?: string; priority?: string; assignee_user_id?: string },
): Promise<CmsTicketRecord> {
  return opsPutJson<CmsTicketRecord>(slug, `/ops/tickets/${encodeURIComponent(ticketId)}`, req);
}
