// [LAYER: UI]
import type {
  BioPageConfig,
  BioShopLayout,
  BioTapBehavior,
  CartStateRecord,
  CmsProductRecord,
  ProductVariantRecord,
} from "../types/galx.ts";
import { pickDiverseShowcase } from "./socials.ts";

export const MAX_BIO_FEATURED_PRODUCTS = 24;
const DEFAULT_AUTO_SHOWCASE_LIMIT = 8;
const MAX_BIO_PICK_LINE_QTY = 20;
const MAX_BIO_PICK_LINES = 24;

export type BioShowcaseTab = "featured" | "all" | "in_bag" | "under_50" | `cat:${string}`;

export type BioCategoryIconKind =
  | "apparel"
  | "audio"
  | "digital"
  | "book"
  | "ticket"
  | "collectible"
  | "drink"
  | "default";

export interface BioDropLine {
  product_id: string;
  variant_id?: string | null;
  quantity: number;
  product: CmsProductRecord;
  variant?: ProductVariantRecord | null;
}

export interface ParsedBioDropQuery {
  lines: BioDropLine[];
  promoCode: string | null;
  title: string | null;
  invalidRefs: string[];
}

interface BioReadinessCheck {
  id: string;
  label: string;
  done: boolean;
  actionTo: string;
}

interface BioReadinessSummary {
  scorePct: number;
  completed: number;
  total: number;
  checks: BioReadinessCheck[];
}

interface BioCheckoutProgress {
  subtotalCents: number;
  discountCents: number;
  netSubtotalCents: number;
  freeShippingThresholdCents: number;
  remainingForFreeShippingCents: number;
  freeShippingProgressPct: number;
  freeShippingUnlocked: boolean;
}

interface BioProductPresentation {
  activeVariants: ProductVariantRecord[];
  hasVariants: boolean;
  outOfStock: boolean;
  lowStockQty: number | null;
  onSale: boolean;
  savePct: number;
  isDigitalHint: boolean;
  iconKind: BioCategoryIconKind;
}

const VALID_LAYOUTS = new Set<BioShopLayout>(["grid", "spotlight", "compact"]);
const VALID_TAP_BEHAVIORS = new Set<BioTapBehavior>([
  "quick_bag",
  "express_checkout",
  "open_drawer",
]);

export function normalizeBioLayout(raw?: string): BioShopLayout {
  if (raw && VALID_LAYOUTS.has(raw as BioShopLayout)) {
    return raw as BioShopLayout;
  }
  return "grid";
}

export function normalizeBioTapBehavior(raw?: string): BioTapBehavior {
  if (raw && VALID_TAP_BEHAVIORS.has(raw as BioTapBehavior)) {
    return raw as BioTapBehavior;
  }
  return "quick_bag";
}

export function sanitizeBioPromoCode(raw?: string | null): string {
  if (!raw) return "";
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, "")
    .slice(0, 32);
}

export function normalizeBioConfig(raw?: Partial<BioPageConfig>): BioPageConfig {
  const seen = new Set<string>();
  const dedupedFeatured: string[] = [];
  for (const id of raw?.featuredProductIds ?? []) {
    const clean = id.trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    dedupedFeatured.push(clean);
    if (dedupedFeatured.length >= MAX_BIO_FEATURED_PRODUCTS) break;
  }

  const thresholdRaw = raw?.freeShippingThresholdCents;
  const freeShippingThresholdCents =
    typeof thresholdRaw === "number" && Number.isFinite(thresholdRaw) && thresholdRaw > 0
      ? Math.min(Math.round(thresholdRaw), 100_000_000)
      : 0;

  return {
    headline: raw?.headline ?? "",
    handle: raw?.handle ?? "",
    bio: raw?.bio ?? "",
    avatarUrl: raw?.avatarUrl,
    showStoreCatalogLink: raw?.showStoreCatalogLink ?? true,
    showSupportLink: raw?.showSupportLink ?? true,
    featuredProductIds: dedupedFeatured,
    customLinks: [...(raw?.customLinks ?? [])],
    shopLayout: normalizeBioLayout(raw?.shopLayout),
    tapBehavior: normalizeBioTapBehavior(raw?.tapBehavior),
    shopTitle: raw?.shopTitle?.trim() ?? "",
    quickCheckoutCta: raw?.quickCheckoutCta?.trim() ?? "",
    promoCode: sanitizeBioPromoCode(raw?.promoCode),
    promoLabel: raw?.promoLabel?.trim().slice(0, 80) ?? "",
    freeShippingThresholdCents,
    enableBundleAddAll: Boolean(raw?.enableBundleAddAll),
    bundleLabel: raw?.bundleLabel?.trim().slice(0, 64) ?? "",
    showSearch: raw?.showSearch ?? true,
  };
}

export function getActiveProductVariants(product: CmsProductRecord): ProductVariantRecord[] {
  return (product.variants ?? []).filter((v) => v.active !== false);
}

function resolveBioCategoryIconKind(product: CmsProductRecord): BioCategoryIconKind {
  const haystack = [
    product.category ?? "",
    product.title ?? "",
    ...(product.tags ?? []),
  ]
    .join(" ")
    .toLowerCase();

  if (/\b(hoodie|tee|shirt|apparel|jacket|cap|hat|merch|clothing|sneaker|shoe)\b/.test(haystack)) {
    return "apparel";
  }
  if (/\b(album|track|vinyl|beat|audio|music|sample|podcast|sound)\b/.test(haystack)) {
    return "audio";
  }
  if (/\b(ebook|book|guide|zine|manual|pdf|journal|course|playbook)\b/.test(haystack)) {
    return "book";
  }
  if (/\b(ticket|pass|event|vip|workshop|concert|show|seat)\b/.test(haystack)) {
    return "ticket";
  }
  if (/\b(card|tcg|booster|slab|foil|figurine|poster|print|collectible|art)\b/.test(haystack)) {
    return "collectible";
  }
  if (/\b(coffee|tea|drink|roast|matcha|bean|snack|bottle|mug)\b/.test(haystack)) {
    return "drink";
  }
  if (/\b(digital|download|template|preset|plugin|app|software|bundle|pack|license)\b/.test(haystack)) {
    return "digital";
  }
  return "default";
}

export function getBioProductPresentation(product: CmsProductRecord): BioProductPresentation {
  const activeVariants = getActiveProductVariants(product);
  const hasVariants = activeVariants.length > 0;
  const outOfStock = product.available_qty === 0;
  const lowStockQty =
    typeof product.available_qty === "number" &&
    product.available_qty > 0 &&
    product.available_qty <= 5
      ? product.available_qty
      : null;

  const onSale =
    typeof product.compare_at_price_cents === "number" &&
    product.compare_at_price_cents > 0 &&
    product.compare_at_price_cents > product.price_cents;

  const savePct = onSale
    ? Math.max(
        1,
        Math.round(
          ((product.compare_at_price_cents! - product.price_cents) /
            product.compare_at_price_cents!) *
            100,
        ),
      )
    : 0;

  const iconKind = resolveBioCategoryIconKind(product);
  const isDigitalHint =
    iconKind === "digital" ||
    iconKind === "book" ||
    iconKind === "audio" ||
    (product.tags ?? []).some((tag) => /digital|instant|download|ebook|audio/i.test(tag));

  return {
    activeVariants,
    hasVariants,
    outOfStock,
    lowStockQty,
    onSale,
    savePct,
    isDigitalHint,
    iconKind,
  };
}

export function resolveFeaturedBioProducts(
  activeCatalog: CmsProductRecord[],
  featuredProductIds?: string[],
): CmsProductRecord[] {
  const ids = featuredProductIds ?? [];
  if (ids.length > 0) {
    const byId = new Map(activeCatalog.map((p) => [p.product_id, p]));
    const ordered = ids
      .slice(0, MAX_BIO_FEATURED_PRODUCTS)
      .map((id) => byId.get(id))
      .filter((p): p is CmsProductRecord => Boolean(p));
    if (ordered.length > 0) return ordered;
  }
  return pickDiverseShowcase(activeCatalog, DEFAULT_AUTO_SHOWCASE_LIMIT);
}

export function resolveBioShowcaseItems(params: {
  activeCatalog: CmsProductRecord[];
  featuredProducts: CmsProductRecord[];
  tab: BioShowcaseTab;
  searchQuery?: string;
  cartQtyByProduct: Map<string, number>;
}): CmsProductRecord[] {
  const { activeCatalog, featuredProducts, tab, cartQtyByProduct } = params;
  const q = (params.searchQuery ?? "").trim().toLowerCase();

  let base: CmsProductRecord[];
  if (q) {
    // Searching searches across the entire active catalog so buyers find any item immediately.
    base = activeCatalog;
  } else if (tab === "featured") {
    base = featuredProducts;
  } else if (tab === "all") {
    base = activeCatalog.slice(0, MAX_BIO_FEATURED_PRODUCTS);
  } else if (tab === "in_bag") {
    base = activeCatalog.filter((p) => (cartQtyByProduct.get(p.product_id) ?? 0) > 0);
  } else if (tab === "under_50") {
    base = activeCatalog
      .filter((p) => p.price_cents > 0 && p.price_cents < 5000 && p.available_qty !== 0)
      .slice(0, MAX_BIO_FEATURED_PRODUCTS);
  } else {
    const targetCat = tab.slice(4);
    base = activeCatalog
      .filter((p) => p.category?.trim() === targetCat)
      .slice(0, MAX_BIO_FEATURED_PRODUCTS);
  }

  if (!q) return base;

  return base
    .filter((p) => {
      if (p.title.toLowerCase().includes(q)) return true;
      if ((p.category ?? "").toLowerCase().includes(q)) return true;
      if ((p.sku ?? "").toLowerCase().includes(q)) return true;
      if ((p.summary ?? "").toLowerCase().includes(q)) return true;
      return (p.tags ?? []).some((tag) => tag.toLowerCase().includes(q));
    })
    .slice(0, MAX_BIO_FEATURED_PRODUCTS);
}

export function getBundleEligibleProducts(
  featuredProducts: CmsProductRecord[],
): CmsProductRecord[] {
  return featuredProducts.filter((p) => {
    if (p.active === false || p.available_qty === 0) return false;
    const variants = getActiveProductVariants(p);
    return variants.length === 0;
  });
}

/**
 * Parses shareable direct-to-cart drop parameters:
 *   ?pick=prod_1:2,prod_2~var_sm:1&promo=DROP10
 * Validates every item against the active in-stock catalog and caps quantities.
 */
export function sanitizeBioDropTitle(raw?: string | null): string {
  if (!raw) return "";
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
}

export function clampBioQuantity(requestedQty: number, availableQty?: number): number {
  const safeReq = Math.max(0, Math.floor(Number.isFinite(requestedQty) ? requestedQty : 0));
  if (typeof availableQty === "number" && availableQty >= 0) {
    return Math.min(safeReq, availableQty, 99);
  }
  return Math.min(safeReq, 99);
}

export function computeBioReadiness(params: {
  bio: BioPageConfig;
  activeProductCount: number;
  socialsCount: number;
  isPublished: boolean;
}): BioReadinessSummary {
  const { bio, activeProductCount, socialsCount, isPublished } = params;
  const checks: BioReadinessCheck[] = [
    {
      id: "profile",
      label: "Set bio headline & welcome copy",
      done: Boolean(bio.headline.trim() && bio.bio.trim()),
      actionTo: "/console/bio",
    },
    {
      id: "tiles",
      label: "Pin featured items for your icon array",
      done: bio.featuredProductIds.length >= 2 || (bio.featuredProductIds.length >= 1 && activeProductCount <= 1),
      actionTo: "/console/bio",
    },
    {
      id: "checkout",
      label: "Configure promo, bundle, or free-shipping goal",
      done: Boolean(
        bio.promoCode?.trim() ||
          bio.enableBundleAddAll ||
          (bio.freeShippingThresholdCents ?? 0) > 0,
      ),
      actionTo: "/console/bio/checkout",
    },
    {
      id: "links",
      label: "Add at least one social or custom link",
      done: socialsCount > 0 || bio.customLinks.some((l) => l.active),
      actionTo: "/console/bio/links",
    },
    {
      id: "published",
      label: "Publish storefront for live /bio, QR & NFC",
      done: isPublished,
      actionTo: "/console/bio/share",
    },
  ];
  const completed = checks.filter((c) => c.done).length;
  return {
    scorePct: Math.round((completed / checks.length) * 100),
    completed,
    total: checks.length,
    checks,
  };
}

export function parseBioDropQuery(
  searchParams: URLSearchParams,
  activeCatalog: CmsProductRecord[],
): ParsedBioDropQuery {
  const promoRaw = searchParams.get("promo");
  const promoCode = sanitizeBioPromoCode(promoRaw) || null;
  const title = sanitizeBioDropTitle(searchParams.get("title")) || null;
  const pickRaw = searchParams.get("pick")?.trim() ?? "";

  if (!pickRaw) {
    return { lines: [], promoCode, title, invalidRefs: [] };
  }

  const byId = new Map<string, CmsProductRecord>();
  const bySlug = new Map<string, CmsProductRecord>();
  for (const product of activeCatalog) {
    if (product.active === false) continue;
    byId.set(product.product_id, product);
    if (product.slug?.trim()) {
      bySlug.set(product.slug.trim().toLowerCase(), product);
    }
  }

  const lines: BioDropLine[] = [];
  const invalidRefs: string[] = [];
  const dedupeIndex = new Map<string, number>();

  for (const token of pickRaw.split(",").slice(0, MAX_BIO_PICK_LINES)) {
    const clean = token.trim();
    if (!clean) continue;

    const colonIdx = clean.lastIndexOf(":");
    let refPart = clean;
    let qty = 1;
    if (colonIdx > 0) {
      const parsedQty = Number.parseInt(clean.slice(colonIdx + 1), 10);
      if (Number.isFinite(parsedQty) && parsedQty > 0) {
        refPart = clean.slice(0, colonIdx).trim();
        qty = Math.min(parsedQty, MAX_BIO_PICK_LINE_QTY);
      }
    }

    const [productRefRaw, variantRefRaw] = refPart.split("~");
    const productRef = (productRefRaw ?? "").trim();
    const variantRef = (variantRefRaw ?? "").trim() || null;

    const product = byId.get(productRef) ?? bySlug.get(productRef.toLowerCase());
    if (!product || product.available_qty === 0) {
      invalidRefs.push(clean);
      continue;
    }

    const activeVariants = getActiveProductVariants(product);
    let chosenVariant: ProductVariantRecord | null = null;
    if (activeVariants.length > 0) {
      if (variantRef) {
        chosenVariant =
          activeVariants.find((v) => v.variant_id === variantRef || v.sku === variantRef) ?? null;
        if (!chosenVariant) {
          invalidRefs.push(clean);
          continue;
        }
      } else {
        chosenVariant = activeVariants[0] ?? null;
      }
    }

    const lineKey = `${product.product_id}::${chosenVariant?.variant_id ?? ""}`;
    const existingIdx = dedupeIndex.get(lineKey);
    if (existingIdx !== undefined) {
      lines[existingIdx] = {
        ...lines[existingIdx],
        quantity: Math.min(lines[existingIdx].quantity + qty, MAX_BIO_PICK_LINE_QTY),
      };
    } else {
      dedupeIndex.set(lineKey, lines.length);
      lines.push({
        product_id: product.product_id,
        variant_id: chosenVariant?.variant_id ?? null,
        quantity: qty,
        product,
        variant: chosenVariant,
      });
    }
  }

  return { lines, promoCode, title, invalidRefs };
}

export function buildBioDropShareUrl(params: {
  origin: string;
  slug: string;
  items: { product_id: string; variant_id?: string | null; quantity?: number }[];
  promoCode?: string;
  title?: string;
}): string {
  const cleanSlug = params.slug.trim();
  if (!cleanSlug) return "";
  const baseOrigin = params.origin.replace(/\/+$/, "");
  const path = `/store/${encodeURIComponent(cleanSlug)}/bio/drop`;
  const qs = new URLSearchParams();

  const pickTokens = params.items
    .filter((i) => i.product_id.trim().length > 0)
    .slice(0, MAX_BIO_PICK_LINES)
    .map((i) => {
      const qty = Math.max(1, Math.min(Math.round(i.quantity ?? 1), MAX_BIO_PICK_LINE_QTY));
      const ref = i.variant_id ? `${i.product_id}~${i.variant_id}` : i.product_id;
      return qty > 1 ? `${ref}:${qty}` : ref;
    });

  if (pickTokens.length > 0) {
    qs.set("pick", pickTokens.join(","));
  }
  const cleanPromo = sanitizeBioPromoCode(params.promoCode);
  if (cleanPromo) {
    qs.set("promo", cleanPromo);
  }
  const cleanTitle = sanitizeBioDropTitle(params.title);
  if (cleanTitle) {
    qs.set("title", cleanTitle);
  }
  const query = qs.toString();
  return `${baseOrigin}${path}${query ? `?${query}` : ""}`;
}

export function computeBioCheckoutProgress(params: {
  subtotalCents: number;
  discountCents?: number;
  freeShippingThresholdCents?: number;
}): BioCheckoutProgress {
  const subtotalCents = Math.max(0, Math.round(params.subtotalCents || 0));
  const discountCents = Math.max(0, Math.round(params.discountCents || 0));
  const netSubtotalCents = Math.max(0, subtotalCents - discountCents);
  const threshold = Math.max(0, Math.round(params.freeShippingThresholdCents || 0));

  if (threshold <= 0) {
    return {
      subtotalCents,
      discountCents,
      netSubtotalCents,
      freeShippingThresholdCents: 0,
      remainingForFreeShippingCents: 0,
      freeShippingProgressPct: 0,
      freeShippingUnlocked: false,
    };
  }

  const remaining = Math.max(0, threshold - netSubtotalCents);
  const pct = Math.min(100, Math.round((netSubtotalCents / threshold) * 100));
  return {
    subtotalCents,
    discountCents,
    netSubtotalCents,
    freeShippingThresholdCents: threshold,
    remainingForFreeShippingCents: remaining,
    freeShippingProgressPct: pct,
    freeShippingUnlocked: remaining === 0 && netSubtotalCents > 0,
  };
}

export interface BioCartMutationQueue {
  enqueue: (
    key: string,
    task: () => Promise<CartStateRecord>,
  ) => Promise<CartStateRecord | null>;
  flush: () => Promise<void>;
  reset: () => void;
  getGeneration: () => number;
}

/**
 * Serializes cart kernel mutations (FIFO) so rapid multi-tile taps on Link-in-Bio
 * never clobber newer cart state with out-of-order responses, while reporting
 * accurate per-tile pending counts and cancelling stale results on store switch.
 */
export function createBioCartMutationQueue(callbacks: {
  onPendingChange?: (pendingCounts: Record<string, number>) => void;
  onSuccess?: (cart: CartStateRecord) => void;
  onError?: (err: unknown, key: string) => void;
} = {}): BioCartMutationQueue {
  let chain: Promise<void> = Promise.resolve();
  let generation = 0;
  const pendingCounts: Record<string, number> = {};

  function notifyPending() {
    callbacks.onPendingChange?.({ ...pendingCounts });
  }

  function incrementPending(key: string) {
    pendingCounts[key] = (pendingCounts[key] ?? 0) + 1;
    notifyPending();
  }

  function decrementPending(key: string) {
    const next = (pendingCounts[key] ?? 1) - 1;
    if (next <= 0) {
      delete pendingCounts[key];
    } else {
      pendingCounts[key] = next;
    }
    notifyPending();
  }

  return {
    enqueue(key, task) {
      const capturedGen = generation;
      incrementPending(key);

      let resolveOuter!: (cart: CartStateRecord | null) => void;
      const outerPromise = new Promise<CartStateRecord | null>((resolve) => {
        resolveOuter = resolve;
      });

      chain = chain
        .then(async () => {
          if (capturedGen !== generation) {
            resolveOuter(null);
            return;
          }
          try {
            const nextCart = await task();
            if (capturedGen !== generation) {
              resolveOuter(null);
              return;
            }
            callbacks.onSuccess?.(nextCart);
            resolveOuter(nextCart);
          } catch (err) {
            if (capturedGen === generation) {
              callbacks.onError?.(err, key);
            }
            resolveOuter(null);
          } finally {
            if (capturedGen === generation) {
              decrementPending(key);
            }
          }
        })
        .catch(() => {
          resolveOuter(null);
        });

      return outerPromise;
    },
    flush() {
      return chain;
    },
    reset() {
      generation += 1;
      for (const k of Object.keys(pendingCounts)) {
        delete pendingCounts[k];
      }
      notifyPending();
    },
    getGeneration() {
      return generation;
    },
  };
}
