// [LAYER: UI]
import { createProduct, publishProduct } from "../api/console.ts";
import type { DigitalAssetRecord, MicroAppBundleRecord } from "../api/digital.ts";
import type { EbookRecord } from "../api/ebooks.ts";
import type { MediaRecord } from "../types/media.ts";
import { formatCents } from "./format.ts";
import { ROUTES } from "./routes.ts";
import type { CmsProductRecord } from "../types/galx.ts";

export type DigitalPricingMode = "create_new" | "existing" | "free";
export type ListingPublishStatus = "published" | "draft";

export interface DigitalPricingState {
  mode: DigitalPricingMode;
  priceDollars: string;
  compareAtDollars: string;
  productId: string;
  status: ListingPublishStatus;
}

export const QUICK_PRICE_PRESETS_CENTS = [199, 499, 999, 1499, 2499, 4999] as const;
export const DM_PPV_PRESETS_CENTS = [199, 499, 999, 1999] as const;

export function parseDollarsToCents(raw: string): number {
  const cleaned = raw.trim();
  if (!cleaned) return 0;
  const parsed = Number.parseFloat(cleaned);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.round(parsed * 100);
}

export function computeDiscountPercent(
  priceCents: number,
  compareAtCents?: number | null,
): number | null {
  if (!compareAtCents || compareAtCents <= priceCents || priceCents <= 0) return null;
  const pct = Math.round(((compareAtCents - priceCents) / compareAtCents) * 100);
  return pct > 0 ? pct : null;
}

export function resolveListingPreview(
  state: DigitalPricingState,
  products: CmsProductRecord[],
  currency = "USD",
): {
  badgeText: string;
  tone: "success" | "primary" | "warning" | "neutral";
  detailText: string;
  isPaid: boolean;
  effectivePriceCents: number;
  discountPct: number | null;
} {
  if (state.mode === "free") {
    return {
      badgeText: state.status === "draft" ? "Draft · Free" : "Free Public Release",
      tone: state.status === "draft" ? "neutral" : "success",
      detailText:
        state.status === "draft"
          ? "Saved as draft. Not visible on your public storefront yet."
          : "Shoppers can access or download this item immediately for $0.00.",
      isPaid: false,
      effectivePriceCents: 0,
      discountPct: null,
    };
  }

  if (state.mode === "existing") {
    const prod = products.find((p) => p.product_id === state.productId);
    if (!prod) {
      return {
        badgeText: "Select a Store Product",
        tone: "warning",
        detailText: "Choose an existing storefront product to link pricing and checkout.",
        isPaid: true,
        effectivePriceCents: 0,
        discountPct: null,
      };
    }
    const isFreeProd = prod.price_cents <= 0;
    const discountPct = computeDiscountPercent(prod.price_cents, prod.compare_at_price_cents);
    return {
      badgeText: isFreeProd ? "Linked · Free" : `Linked · ${formatCents(prod.price_cents, prod.currency || currency)}`,
      tone: isFreeProd ? "success" : "primary",
      detailText: `${prod.title} (${prod.sku})${discountPct ? ` · ${discountPct}% OFF` : ""}`,
      isPaid: !isFreeProd,
      effectivePriceCents: prod.price_cents,
      discountPct,
    };
  }

  const parsedRawPrice = Number.parseFloat(state.priceDollars.trim());
  if (!Number.isFinite(parsedRawPrice) || parsedRawPrice <= 0) {
    return {
      badgeText: "Enter a price > $0.00",
      tone: "warning",
      detailText: "Enter a valid sale price greater than $0.00, or switch to Free.",
      isPaid: true,
      effectivePriceCents: 0,
      discountPct: null,
    };
  }

  const priceCents = parseDollarsToCents(state.priceDollars);
  const compareCents = parseDollarsToCents(state.compareAtDollars);
  const discountPct = computeDiscountPercent(priceCents, compareCents);
  const isDraft = state.status === "draft";

  return {
    badgeText: `${isDraft ? "Draft · " : ""}${formatCents(priceCents, currency)}${discountPct ? ` (${discountPct}% OFF)` : ""}`,
    tone: isDraft ? "neutral" : "primary",
    detailText: isDraft
      ? "Creates a draft product in your catalog. Publish it when you're ready to sell."
      : "Creates & publishes a live storefront product with instant checkout & unlock.",
    isPaid: true,
    effectivePriceCents: priceCents,
    discountPct,
  };
}

export async function resolveOrCreateListingProduct(params: {
  slug: string;
  state: DigitalPricingState;
  skuPrefix: string;
  title: string;
  summary: string;
  category: string;
  coverUrl?: string;
  createFreeProduct?: boolean;
  onProductCreated?: (prod: CmsProductRecord) => void;
}): Promise<{
  productId?: string;
  createdProduct?: CmsProductRecord;
  isFree: boolean;
}> {
  const {
    slug,
    state,
    skuPrefix,
    title,
    summary,
    category,
    coverUrl,
    createFreeProduct = false,
    onProductCreated,
  } = params;

  if (state.mode === "existing") {
    const pid = state.productId.trim() || undefined;
    return { productId: pid, isFree: !pid };
  }

  if (state.mode === "free" && !createFreeProduct) {
    return { productId: undefined, isFree: true };
  }

  if (state.mode === "create_new") {
    const parsed = Number.parseFloat(state.priceDollars.trim());
    if (!Number.isFinite(parsed) || parsed <= 0) {
      throw new Error("Enter a valid price greater than $0.00, or switch to Free.");
    }
  }

  const priceCents = state.mode === "free" ? 0 : parseDollarsToCents(state.priceDollars);
  const compareAtCents =
    state.mode === "free" ? 0 : parseDollarsToCents(state.compareAtDollars);

  const cleanCover = coverUrl?.trim();
  const isDraft = state.status === "draft";
  const draft = await createProduct(slug, {
    sku: `${skuPrefix}-${Date.now().toString(36).toUpperCase()}`,
    title: title.trim() || "Digital Release",
    summary: summary.trim() || `${category} release`,
    category,
    price_cents: priceCents,
    compare_at_price_cents: compareAtCents > priceCents ? compareAtCents : undefined,
    initial_stock: 9999,
    status: isDraft ? "draft" : "active",
    publish_state: isDraft ? "draft" : "published",
    media: cleanCover
      ? [
          {
            media_id: `img_${Date.now().toString(36)}`,
            url: cleanCover,
            alt_text: title.trim() || "Cover",
            role: "hero",
            sort_order: 0,
          },
        ]
      : [],
  });

  const finalProduct =
    !isDraft && draft.publish_state !== "published"
      ? await publishProduct(slug, draft.product_id).catch(() => draft)
      : draft;

  onProductCreated?.(finalProduct);
  return {
    productId: finalProduct.product_id,
    createdProduct: finalProduct,
    isFree: priceCents <= 0,
  };
}

export type ShareableItemKind =
  | "digital"
  | "audio"
  | "video"
  | "ebook"
  | "microapp"
  | "product";

export interface StoreShareableItem {
  id: string;
  kind: ShareableItemKind;
  title: string;
  subtitle: string;
  url: string;
  priceCents: number;
  isFree: boolean;
  currency: string;
  thumbnailUrl?: string;
}

export function buildStorefrontItemsForPicker(params: {
  slug: string;
  currency?: string;
  products?: CmsProductRecord[];
  assets?: DigitalAssetRecord[];
  media?: MediaRecord[];
  ebooks?: EbookRecord[];
  microapps?: MicroAppBundleRecord[];
}): StoreShareableItem[] {
  const {
    slug,
    currency = "USD",
    products = [],
    assets = [],
    media = [],
    ebooks = [],
    microapps = [],
  } = params;
  if (!slug) return [];

  const productById = new Map(products.map((p) => [p.product_id, p]));
  const items: StoreShareableItem[] = [];

  for (const app of microapps) {
    const prod = productById.get(app.productId);
    const priceCents = prod?.price_cents ?? 0;
    const title = app.listing?.displayName || prod?.title || app.repoFullName;
    items.push({
      id: `app:${app.appId}`,
      kind: "microapp",
      title,
      subtitle: `${app.runtimeEnv} · Micro-App`,
      url: ROUTES.storeAppDetail(slug, app.appId),
      priceCents,
      isFree: priceCents <= 0,
      currency: prod?.currency || currency,
      thumbnailUrl: app.listing?.iconUrl,
    });
  }

  for (const book of ebooks) {
    const prod = book.productId ? productById.get(book.productId) : undefined;
    const isFree = book.isFree || !prod || prod.price_cents <= 0;
    items.push({
      id: `ebook:${book.ebookId}`,
      kind: "ebook",
      title: book.title,
      subtitle: `${book.format.toUpperCase()} eBook · ${book.author || "Store Author"}`,
      url: `${ROUTES.storeEbooks(slug)}?ebook=${encodeURIComponent(book.ebookId)}`,
      priceCents: isFree ? 0 : prod?.price_cents ?? 0,
      isFree,
      currency: prod?.currency || currency,
      thumbnailUrl: book.coverUrl ?? undefined,
    });
  }

  for (const m of media) {
    const prod = m.productId ? productById.get(m.productId) : undefined;
    const isFree = m.isFree || !prod || prod.price_cents <= 0;
    items.push({
      id: `media:${m.mediaId}`,
      kind: m.kind === "video" ? "video" : "audio",
      title: m.title,
      subtitle: `${m.kind === "video" ? "Video Clip" : "Audio Track"}${m.artist ? ` · ${m.artist}` : ""}`,
      url: `${ROUTES.storeMedia(slug)}?media=${encodeURIComponent(m.mediaId)}`,
      priceCents: isFree ? 0 : prod?.price_cents ?? 0,
      isFree,
      currency: prod?.currency || currency,
      thumbnailUrl: m.coverUrl || m.posterCdnPath || undefined,
    });
  }

  for (const a of assets) {
    if (
      a.isPublic ||
      a.productId === "media" ||
      a.productId === "site-media" ||
      a.productId.startsWith("creator-") ||
      a.productId.startsWith("album-") ||
      a.productId.startsWith("music-") ||
      a.productId.startsWith("feed-") ||
      a.productId.startsWith("ebook-")
    ) {
      continue;
    }
    const prod = productById.get(a.productId);
    const priceCents = prod?.price_cents ?? 0;
    items.push({
      id: `asset:${a.assetId}`,
      kind: "digital",
      title: a.filename,
      subtitle: prod ? `${prod.title} · Digital Download` : "Digital Download",
      url: prod ? ROUTES.storeProductDetail(slug, prod.product_id) : ROUTES.storeApps(slug),
      priceCents,
      isFree: priceCents <= 0,
      currency: prod?.currency || currency,
      thumbnailUrl: prod?.media?.[0]?.url,
    });
  }

  for (const p of products) {
    items.push({
      id: `product:${p.product_id}`,
      kind: "product",
      title: p.title,
      subtitle: `${p.category || "Product"} · ${p.sku}`,
      url: ROUTES.storeProductDetail(slug, p.product_id),
      priceCents: p.price_cents,
      isFree: p.price_cents <= 0,
      currency: p.currency || currency,
      thumbnailUrl: p.media?.[0]?.url,
    });
  }

  return items;
}

export function classifyAttachmentUrl(url: string): {
  kind: ShareableItemKind | "link";
  actionLabel: string;
} {
  const lower = url.toLowerCase();
  if (lower.includes("/ebooks")) return { kind: "ebook", actionLabel: "Open eBook Reader" };
  if (lower.includes("/media")) return { kind: "audio", actionLabel: "Open Audio & Video" };
  if (lower.includes("/apps/")) return { kind: "microapp", actionLabel: "Launch Micro-App" };
  if (lower.includes("/apps")) return { kind: "digital", actionLabel: "Open Digital Store" };
  if (lower.includes("/products/") || lower.includes("/product/")) return { kind: "product", actionLabel: "View Store Listing" };
  if (lower.includes("/digital/assets/")) return { kind: "digital", actionLabel: "Download File" };
  return { kind: "link", actionLabel: "Open Attachment" };
}

const DIGITAL_PRODUCT_CATEGORIES = new Set([
  "digital",
  "digital downloads",
  "ebooks",
  "audio & music",
  "video clips",
  "micro-apps",
]);

export function isDigitalProductCategory(category?: string | null): boolean {
  if (!category) return false;
  return DIGITAL_PRODUCT_CATEGORIES.has(category.trim().toLowerCase());
}

export function isDigitalOnlyCart(
  items: ReadonlyArray<{ product_id: string }>,
  catalogById: ReadonlyMap<string, CmsProductRecord>,
  digitalProductIds?: ReadonlySet<string>,
): boolean {
  if (items.length === 0) return false;
  return items.every((item) => {
    if (digitalProductIds?.has(item.product_id)) return true;
    const prod = catalogById.get(item.product_id);
    return isDigitalProductCategory(prod?.category);
  });
}
