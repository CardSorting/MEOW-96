// [LAYER: UI]
import type { ClientSandboxBundleResponse, MicroAppRuntimeEnv } from "./digital.ts";
import type {
  DiscoverCategory,
  DiscoverFormat,
  DiscoverProduct,
  DiscoverStore,
  StoreCollectionSummary,
} from "../pages/discover/discoverData.ts";
import type { DiscoverMicroApp, MicroAppGenre } from "../pages/discover/microAppsData.ts";

export interface DiscoverTagFacet {
  tag: string;
  productCount: number;
  storeCount: number;
  totalCount: number;
}

interface DiscoverStoreFacet {
  slug: string;
  name: string;
  primaryCategory: string;
  categories: string[];
  productCount: number;
  collectionCount: number;
}

interface DiscoverCollectionFacet {
  slug: string;
  name: string;
  category: string;
  productCount: number;
  storeSlugs: string[];
}

export interface DiscoverFacetSummary {
  categories: Record<string, number>;
  formats: Record<string, number>;
  stores: DiscoverStoreFacet[];
  collections: DiscoverCollectionFacet[];
  tags: DiscoverTagFacet[];
}

interface BackendCollectionSummary {
  slug: string;
  name: string;
  category: string;
  product_count: number;
}

export interface BackendDiscoverStore {
  slug: string;
  name: string;
  tagline: string;
  category: string;
  categories?: string[];
  collections?: BackendCollectionSummary[];
  location: string;
  avatar_initials: string;
  cover_image: string;
  cover_alt: string;
  rating: number;
  review_count: number;
  followers: string;
  product_count: number;
  tier_price_cents: number;
  badges: string[];
  tags: string[];
  is_live_tenant: boolean;
  site_url?: string;
  published_at?: string;
}

export interface BackendDiscoverProduct {
  id: string;
  title: string;
  summary: string;
  description?: string;
  store_slug: string;
  store_name: string;
  category: string;
  collection?: string;
  collection_slug?: string;
  auto_assigned_category?: boolean;
  classification_signals?: string[];
  format: string;
  format_label: string;
  price_cents: number;
  compare_at_price_cents?: number | null;
  currency?: string;
  rating: number;
  review_count: number;
  sales_count: number;
  is_new: boolean;
  cover_image: string;
  cover_alt: string;
  tags: string[];
  included_specs: string[];
  is_live_tenant: boolean;
  created_at?: string;
}

export interface BackendDiscoverTagFacet {
  tag: string;
  product_count: number;
  store_count: number;
  total_count: number;
}

export interface BackendFacetSummary {
  categories?: Record<string, number>;
  formats?: Record<string, number>;
  stores?: Array<{
    slug: string;
    name: string;
    primary_category: string;
    categories: string[];
    product_count: number;
    collection_count: number;
  }>;
  collections?: Array<{
    slug: string;
    name: string;
    category: string;
    product_count: number;
    store_slugs: string[];
  }>;
  tags?: BackendDiscoverTagFacet[];
}

export interface BackendDiscoverMicroApp {
  id: string;
  product_id: string;
  title: string;
  tagline: string;
  author_handle: string;
  author_name: string;
  store_slug: string;
  genre: string;
  genre_label: string;
  runtime_env: string;
  runtime_label: string;
  play_in_browser: boolean;
  mobile_friendly: boolean;
  requires_entitlement?: boolean;
  price_cents: number;
  rating: number;
  rating_count: number;
  runs_count: string;
  is_new: boolean;
  cover_image: string;
  cover_alt: string;
  tags: string[];
  inputs: string[];
  bundle_endpoint: string;
}

export function escapeHtml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function toCollectionSummary(raw: BackendCollectionSummary): StoreCollectionSummary {
  return {
    slug: raw.slug,
    name: raw.name,
    category: (raw.category || "illustration") as Exclude<DiscoverCategory, "all">,
    productCount: raw.product_count,
  };
}

export function toStore(raw: BackendDiscoverStore): DiscoverStore {
  const primaryCat = (raw.category || "illustration") as Exclude<DiscoverCategory, "all">;
  const categories = (
    raw.categories && raw.categories.length > 0 ? raw.categories : [primaryCat]
  ) as Array<Exclude<DiscoverCategory, "all">>;
  return {
    slug: raw.slug,
    name: raw.name,
    tagline: raw.tagline,
    category: primaryCat,
    categories,
    collections: (raw.collections ?? []).map(toCollectionSummary),
    location: raw.location,
    avatarInitials: raw.avatar_initials,
    coverImage: raw.cover_image,
    coverAlt: raw.cover_alt,
    rating: raw.rating,
    reviewCount: raw.review_count,
    followers: raw.followers,
    productCount: raw.product_count,
    tierPriceCents: raw.tier_price_cents,
    badges: raw.badges,
    tags: raw.tags,
    isLiveTenant: raw.is_live_tenant,
    siteUrl: raw.site_url,
    publishedAt: raw.published_at,
  };
}

export function toFacetSummary(raw?: BackendFacetSummary): DiscoverFacetSummary | undefined {
  if (!raw) return undefined;
  return {
    categories: raw.categories ?? {},
    formats: raw.formats ?? {},
    stores: (raw.stores ?? []).map((s) => ({
      slug: s.slug,
      name: s.name,
      primaryCategory: s.primary_category,
      categories: s.categories ?? [],
      productCount: s.product_count,
      collectionCount: s.collection_count,
    })),
    collections: (raw.collections ?? []).map((c) => ({
      slug: c.slug,
      name: c.name,
      category: c.category,
      productCount: c.product_count,
      storeSlugs: c.store_slugs ?? [],
    })),
    tags: (raw.tags ?? []).map((t) => ({
      tag: t.tag,
      productCount: t.product_count,
      storeCount: t.store_count,
      totalCount: t.total_count,
    })),
  };
}

export function toProduct(raw: BackendDiscoverProduct): DiscoverProduct {
  const originalPriceCents =
    typeof raw.compare_at_price_cents === "number" &&
    raw.compare_at_price_cents > raw.price_cents
      ? raw.compare_at_price_cents
      : undefined;
  return {
    id: raw.id,
    title: raw.title,
    summary: raw.summary,
    description: raw.description,
    storeSlug: raw.store_slug,
    storeName: raw.store_name,
    category: (raw.category || "illustration") as Exclude<DiscoverCategory, "all">,
    collection: raw.collection,
    collectionSlug: raw.collection_slug,
    autoAssignedCategory: raw.auto_assigned_category ?? true,
    classificationSignals: raw.classification_signals ?? [],
    format: (raw.format || "digital") as DiscoverFormat,
    formatLabel: raw.format_label,
    priceCents: raw.price_cents,
    originalPriceCents,
    currency: raw.currency || "USD",
    rating: raw.rating,
    reviewCount: raw.review_count,
    salesCount: raw.sales_count,
    isNew: raw.is_new,
    coverImage: raw.cover_image,
    coverAlt: raw.cover_alt,
    tags: raw.tags,
    includedSpecs: raw.included_specs,
    isLiveTenant: raw.is_live_tenant,
    createdAt: raw.created_at,
  };
}

export function buildStaticFallbackBundle(
  appId: string,
  runtimeEnv: MicroAppRuntimeEnv,
  title: string,
  tagline: string,
): ClientSandboxBundleResponse {
  return {
    appId,
    runtimeEnv,
    entrypoint: "index.html",
    sandboxPolicy: "",
    csp: "default-src 'none'; style-src 'unsafe-inline';",
    html: `<!doctype html><html><body style="background:#0a0b0e;color:#fff;font-family:sans-serif;display:grid;place-items:center;min-height:100vh"><div><h2>${escapeHtml(title)}</h2><p>${escapeHtml(tagline)}</p></div></body></html>`,
  };
}

export function toMicroApp(raw: BackendDiscoverMicroApp): DiscoverMicroApp {
  const runtimeEnv = (raw.runtime_env || "static_html") as MicroAppRuntimeEnv;
  const requiresEntitlement =
    raw.requires_entitlement ?? (raw.price_cents > 0 || !raw.play_in_browser);
  return {
    id: raw.id,
    title: raw.title,
    tagline: raw.tagline,
    authorHandle: raw.author_handle,
    authorName: raw.author_name,
    storeSlug: raw.store_slug,
    requiresEntitlement,
    genre: (raw.genre || "creative_tool") as Exclude<MicroAppGenre, "all">,
    genreLabel: raw.genre_label,
    runtimeEnv,
    runtimeLabel: raw.runtime_label,
    playInBrowser: raw.play_in_browser,
    mobileFriendly: raw.mobile_friendly,
    priceCents: raw.price_cents,
    rating: raw.rating,
    ratingCount: raw.rating_count,
    runsCount: raw.runs_count,
    isNew: raw.is_new,
    coverImage: raw.cover_image,
    coverAlt: raw.cover_alt,
    tags: raw.tags,
    inputs: raw.inputs,
    sandboxBundle: buildStaticFallbackBundle(raw.id, runtimeEnv, raw.title, raw.tagline),
  };
}
