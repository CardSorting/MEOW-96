// [LAYER: UI]
import { BoundedTtlCache } from "../lib/bounded-cache.ts";
import { onCacheInvalidation } from "./cache-bus.ts";
import {
  buildStaticFallbackBundle,
  escapeHtml,
  toFacetSummary,
  toMicroApp,
  toProduct,
  toStore,
  type BackendDiscoverMicroApp,
  type BackendDiscoverProduct,
  type BackendDiscoverStore,
  type BackendDiscoverTagFacet,
  type BackendFacetSummary,
  type DiscoverFacetSummary,
  type DiscoverTagFacet,
} from "./discover-mappers.ts";
import { apiFetch } from "./http.ts";
import { loadSettings } from "../lib/storage.ts";
import type { ClientSandboxBundleResponse } from "./digital.ts";
import type {
  DiscoverCategory,
  DiscoverProduct,
  DiscoverSort,
  DiscoverStore,
  DiscoverStoreSort,
} from "../pages/discover/discoverData.ts";
import type {
  DiscoverMicroApp,
  MicroAppGenre,
  MicroAppPriceFilter,
  MicroAppSort,
} from "../pages/discover/microAppsData.ts";

export {
  buildStaticFallbackBundle,
  escapeHtml,
  type DiscoverFacetSummary,
};

interface DiscoverProductsQueryParams {
  q?: string;
  category?: DiscoverCategory;
  storeSlug?: string;
  collection?: string;
  format?: string;
  price?: string;
  minRating?: number;
  tag?: string;
  sort?: DiscoverSort;
  interests?: string[];
  following?: string[];
  limit?: number;
  offset?: number;
}

interface DiscoverProductsPageResponse {
  items: DiscoverProduct[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
  facets?: DiscoverFacetSummary;
}

interface DiscoverStoresQueryParams {
  q?: string;
  category?: DiscoverCategory;
  collection?: string;
  tag?: string;
  minRating?: number;
  sort?: DiscoverStoreSort;
  limit?: number;
  offset?: number;
}

interface DiscoverStoresPageResponse {
  items: DiscoverStore[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
  facets?: DiscoverFacetSummary;
}

interface DiscoverAppsQueryParams {
  q?: string;
  genre?: MicroAppGenre;
  runtime?: string;
  price?: MicroAppPriceFilter;
  tag?: string;
  playInBrowser?: boolean;
  mobileFriendly?: boolean;
  sort?: MicroAppSort;
  limit?: number;
  offset?: number;
}

interface DiscoverAppsPageResponse {
  items: DiscoverMicroApp[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

const DISCOVER_CACHE_TTL_MS = 15_000;
const DISCOVER_DETAIL_CACHE_MAX = 32;
type DiscoverOverviewData = {
  stores: DiscoverStore[];
  products: DiscoverProduct[];
  apps: DiscoverMicroApp[];
  tags: DiscoverTagFacet[];
};
const discoverOverviewCache = new BoundedTtlCache<DiscoverOverviewData>({
  maxEntries: 2,
  ttlMs: DISCOVER_CACHE_TTL_MS,
  browserOnly: true,
});
const discoverStoreDetailCache = new BoundedTtlCache<StoreDetailResponse>({
  maxEntries: DISCOVER_DETAIL_CACHE_MAX,
  ttlMs: DISCOVER_CACHE_TTL_MS,
  browserOnly: true,
});
const discoverProductDetailCache = new BoundedTtlCache<ProductDetailResponse>({
  maxEntries: DISCOVER_DETAIL_CACHE_MAX,
  ttlMs: DISCOVER_CACHE_TTL_MS,
  browserOnly: true,
});
const discoverAppDetailCache = new BoundedTtlCache<DiscoverMicroApp>({
  maxEntries: DISCOVER_DETAIL_CACHE_MAX,
  ttlMs: DISCOVER_CACHE_TTL_MS,
  browserOnly: true,
});

export function invalidateDiscoverClientCache(): void {
  discoverOverviewCache.clear();
  discoverStoreDetailCache.clear();
  discoverProductDetailCache.clear();
  discoverAppDetailCache.clear();
}

onCacheInvalidation("discover", () => invalidateDiscoverClientCache());

export async function fetchPublicDiscoverProducts(
  params: DiscoverProductsQueryParams = {},
  signal?: AbortSignal,
): Promise<DiscoverProductsPageResponse> {
  const qs = new URLSearchParams();
  if (params.q && params.q.trim()) qs.set("q", params.q.trim());
  if (params.category && params.category !== "all") qs.set("category", params.category);
  if (params.storeSlug && params.storeSlug !== "all") qs.set("store_slug", params.storeSlug);
  if (params.collection && params.collection !== "all") qs.set("collection", params.collection);
  if (params.format && params.format !== "all") qs.set("format", params.format);
  if (params.price && params.price !== "all") qs.set("price", params.price);
  if (typeof params.minRating === "number" && params.minRating > 0) {
    qs.set("min_rating", String(params.minRating));
  }
  if (params.tag && params.tag.trim()) qs.set("tag", params.tag.trim());
  if (params.sort) qs.set("sort", params.sort);
  if (params.interests && params.interests.length > 0) {
    qs.set("interests", params.interests.slice(0, 24).join(","));
  }
  if (params.following && params.following.length > 0) {
    qs.set("following", params.following.slice(0, 50).join(","));
  }
  if (typeof params.limit === "number") qs.set("limit", String(params.limit));
  if (typeof params.offset === "number" && params.offset > 0) qs.set("offset", String(params.offset));
  const query = qs.toString();
  const path = query ? `/v1/cms/discover/products?${query}` : "/v1/cms/discover/products";
  const currentSettings = loadSettings();
  const hasAuth = Boolean(currentSettings.sessionActive || currentSettings.bearerToken?.trim());
  const res = await apiFetch<{
    products?: BackendDiscoverProduct[];
    total?: number;
    limit?: number;
    offset?: number;
    has_more?: boolean;
    facets?: BackendFacetSummary;
  }>(path, { requireAuth: hasAuth, suppressSessionExpired: true, signal });
  return {
    items: (res.products ?? []).map(toProduct),
    total: res.total ?? 0,
    limit: res.limit ?? params.limit ?? 24,
    offset: res.offset ?? params.offset ?? 0,
    hasMore: Boolean(res.has_more),
    facets: toFacetSummary(res.facets),
  };
}

export async function fetchPublicDiscoverStores(
  params: DiscoverStoresQueryParams = {},
  signal?: AbortSignal,
): Promise<DiscoverStoresPageResponse> {
  const qs = new URLSearchParams();
  if (params.q && params.q.trim()) qs.set("q", params.q.trim());
  if (params.category && params.category !== "all") qs.set("category", params.category);
  if (params.collection && params.collection !== "all") qs.set("collection", params.collection);
  if (params.tag && params.tag.trim()) qs.set("tag", params.tag.trim());
  if (typeof params.minRating === "number" && params.minRating > 0) {
    qs.set("min_rating", String(params.minRating));
  }
  if (params.sort) qs.set("sort", params.sort);
  if (typeof params.limit === "number") qs.set("limit", String(params.limit));
  if (typeof params.offset === "number" && params.offset > 0) qs.set("offset", String(params.offset));
  const query = qs.toString();
  const path = query ? `/v1/cms/discover/stores?${query}` : "/v1/cms/discover/stores";
  const res = await apiFetch<{
    stores?: BackendDiscoverStore[];
    total?: number;
    limit?: number;
    offset?: number;
    has_more?: boolean;
    facets?: BackendFacetSummary;
  }>(path, { requireAuth: false, suppressSessionExpired: true, signal });
  return {
    items: (res.stores ?? []).map(toStore),
    total: res.total ?? 0,
    limit: res.limit ?? params.limit ?? 24,
    offset: res.offset ?? params.offset ?? 0,
    hasMore: Boolean(res.has_more),
    facets: toFacetSummary(res.facets),
  };
}

export async function fetchPublicDiscoverApps(
  params: DiscoverAppsQueryParams = {},
  signal?: AbortSignal,
): Promise<DiscoverAppsPageResponse> {
  const qs = new URLSearchParams();
  if (params.q && params.q.trim()) qs.set("q", params.q.trim());
  if (params.genre && params.genre !== "all") qs.set("genre", params.genre);
  if (params.runtime && params.runtime !== "all") qs.set("runtime", params.runtime);
  if (params.price && params.price !== "all") qs.set("price", params.price);
  if (params.tag && params.tag.trim()) qs.set("tag", params.tag.trim());
  if (params.playInBrowser) qs.set("play_in_browser", "true");
  if (params.mobileFriendly) qs.set("mobile_friendly", "true");
  if (params.sort) qs.set("sort", params.sort);
  if (typeof params.limit === "number") qs.set("limit", String(params.limit));
  if (typeof params.offset === "number" && params.offset > 0) qs.set("offset", String(params.offset));
  const query = qs.toString();
  const path = query ? `/v1/cms/discover/apps?${query}` : "/v1/cms/discover/apps";
  const res = await apiFetch<{
    apps?: BackendDiscoverMicroApp[];
    total?: number;
    limit?: number;
    offset?: number;
    has_more?: boolean;
  }>(path, { requireAuth: false, suppressSessionExpired: true, signal });
  return {
    items: (res.apps ?? []).map(toMicroApp),
    total: res.total ?? 0,
    limit: res.limit ?? params.limit ?? 24,
    offset: res.offset ?? params.offset ?? 0,
    hasMore: Boolean(res.has_more),
  };
}

export async function fetchPublicDiscoverOverview(signal?: AbortSignal): Promise<{
  stores: DiscoverStore[];
  products: DiscoverProduct[];
  apps: DiscoverMicroApp[];
  tags: DiscoverTagFacet[];
}> {
  const cached = discoverOverviewCache.get("overview");
  if (cached) return cached;
  const startEpoch = discoverOverviewCache.captureEpoch();
  try {
    const res = await apiFetch<{
      stores?: BackendDiscoverStore[];
      products?: BackendDiscoverProduct[];
      apps?: BackendDiscoverMicroApp[];
      facets?: { tags?: BackendDiscoverTagFacet[] };
    }>("/v1/cms/discover", { requireAuth: false, signal });
    const mapped = {
      stores: (res.stores ?? []).map(toStore),
      products: (res.products ?? []).map(toProduct),
      apps: (res.apps ?? []).map(toMicroApp),
      tags: (res.facets?.tags ?? []).map((t) => ({
        tag: t.tag,
        productCount: t.product_count,
        storeCount: t.store_count,
        totalCount: t.total_count,
      })),
    };
    discoverOverviewCache.setIfEpoch(startEpoch, "overview", mapped);
    return mapped;
  } catch {
    return { stores: [], products: [], apps: [], tags: [] };
  }
}

export interface StoreDetailResponse {
  store: DiscoverStore;
  products: DiscoverProduct[];
  apps: DiscoverMicroApp[];
}

export async function fetchPublicDiscoverStore(
  slug: string,
  signal?: AbortSignal,
): Promise<StoreDetailResponse | null> {
  const cached = discoverStoreDetailCache.get(slug);
  if (cached) return cached;
  const startEpoch = discoverStoreDetailCache.captureEpoch();
  try {
    const res = await apiFetch<{
      store: BackendDiscoverStore;
      products?: BackendDiscoverProduct[];
      apps?: BackendDiscoverMicroApp[];
    }>(`/v1/cms/discover/stores/${encodeURIComponent(slug)}`, {
      requireAuth: false,
      signal,
    });
    const mapped: StoreDetailResponse = {
      store: toStore(res.store),
      products: (res.products ?? []).map(toProduct),
      apps: (res.apps ?? []).map(toMicroApp),
    };
    discoverStoreDetailCache.setIfEpoch(startEpoch, slug, mapped);
    return mapped;
  } catch {
    return null;
  }
}

export interface ProductDetailResponse {
  product: DiscoverProduct;
  store?: DiscoverStore;
  storeProducts: DiscoverProduct[];
  relatedProducts: DiscoverProduct[];
}

export async function fetchPublicDiscoverProduct(
  productId: string,
  signal?: AbortSignal,
  storeSlug?: string,
): Promise<ProductDetailResponse | null> {
  const cleanStore = storeSlug?.trim() || "";
  const cacheKey = cleanStore ? `${cleanStore}::${productId}` : productId;
  const cached = discoverProductDetailCache.get(cacheKey);
  if (cached) return cached;
  const startEpoch = discoverProductDetailCache.captureEpoch();
  try {
    const querySuffix = cleanStore ? `?store=${encodeURIComponent(cleanStore)}` : "";
    const res = await apiFetch<{
      product: BackendDiscoverProduct;
      store?: BackendDiscoverStore;
      store_products?: BackendDiscoverProduct[];
      related_products?: BackendDiscoverProduct[];
    }>(`/v1/cms/discover/products/${encodeURIComponent(productId)}${querySuffix}`, {
      requireAuth: false,
      signal,
    });
    const mapped: ProductDetailResponse = {
      product: toProduct(res.product),
      store: res.store ? toStore(res.store) : undefined,
      storeProducts: (res.store_products ?? []).map(toProduct),
      relatedProducts: (res.related_products ?? []).map(toProduct),
    };
    discoverProductDetailCache.setIfEpoch(startEpoch, cacheKey, mapped);
    return mapped;
  } catch {
    return null;
  }
}

export async function fetchPublicDiscoverApp(
  appId: string,
  signal?: AbortSignal,
): Promise<DiscoverMicroApp | null> {
  const cached = discoverAppDetailCache.get(appId);
  if (cached) return cached;
  const startEpoch = discoverAppDetailCache.captureEpoch();
  try {
    const res = await apiFetch<{ app: BackendDiscoverMicroApp }>(
      `/v1/cms/discover/apps/${encodeURIComponent(appId)}`,
      { requireAuth: false, signal },
    );
    const mapped = toMicroApp(res.app);
    if (!mapped.requiresEntitlement && res.app.bundle_endpoint) {
      const bundle = await apiFetch<ClientSandboxBundleResponse>(res.app.bundle_endpoint, {
        requireAuth: false,
        signal,
      }).catch(() => null);
      if (bundle) {
        mapped.sandboxBundle = bundle;
      }
    }
    discoverAppDetailCache.setIfEpoch(startEpoch, appId, mapped);
    return mapped;
  } catch {
    return null;
  }
}
