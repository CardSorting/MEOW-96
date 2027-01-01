// [LAYER: UI]
import type {
  CmsCustomerRecord,
  CmsOrderRecord,
  CmsProductRecord,
  CmsRefundRecord,
  InventoryLevelRecord,
  OpsOverviewSnapshot,
  ProductAttributeRecord,
  ProductMediaRecord,
  ProductVariantRecord,
} from "../types/galx.ts";

interface RawProductContent {
  title?: string;
  description_html?: string;
  seo_title?: string;
  seo_description?: string;
  media?: ProductMediaRecord[];
  attributes?: ProductAttributeRecord[];
}

type RawCmsProduct = Partial<CmsProductRecord> & {
  description_html?: string;
  draft_content?: RawProductContent | null;
  published_snapshot?: {
    slug?: string;
    content?: RawProductContent | null;
    variants?: CmsProductRecord["variants"];
  } | null;
  available_qty?: number;
};

function cleanNonEmpty(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeMediaList(media: unknown): ProductMediaRecord[] {
  if (!Array.isArray(media)) return [];
  return media
    .filter((m): m is ProductMediaRecord => Boolean(m && typeof m === "object" && typeof (m as ProductMediaRecord).url === "string" && (m as ProductMediaRecord).url.trim()))
    .map((m, idx) => ({
      media_id: m.media_id || `media_${idx}`,
      url: m.url.trim(),
      alt_text: typeof m.alt_text === "string" ? m.alt_text : "",
      role: m.role ?? (idx === 0 ? "hero" : "gallery"),
      sort_order: typeof m.sort_order === "number" ? m.sort_order : idx,
      is_private: Boolean(m.is_private),
    }));
}

function normalizeVariantList(rawVariants: unknown): ProductVariantRecord[] {
  if (!Array.isArray(rawVariants)) return [];
  const out: ProductVariantRecord[] = [];
  for (const raw of rawVariants) {
    if (!raw || typeof raw !== "object") continue;
    const v = raw as Record<string, unknown>;
    if (v.retired === true || v.active === false) continue;
    const variantId = cleanNonEmpty(v.variant_id);
    if (!variantId) continue;
    const sku = cleanNonEmpty(v.sku);
    const title = cleanNonEmpty(v.title) || cleanNonEmpty(v.label) || sku || variantId;
    const rawOpts =
      v.options && typeof v.options === "object"
        ? (v.options as Record<string, unknown>)
        : v.attributes && typeof v.attributes === "object"
          ? (v.attributes as Record<string, unknown>)
          : {};
    const options: Record<string, string> = {};
    for (const [k, val] of Object.entries(rawOpts)) {
      if (typeof val === "string" && k.trim()) options[k] = val;
    }
    out.push({
      variant_id: variantId,
      sku,
      title,
      price_cents: typeof v.price_cents === "number" ? v.price_cents : 0,
      compare_at_price_cents:
        typeof v.compare_at_price_cents === "number" ? v.compare_at_price_cents : null,
      options,
      active: typeof v.active === "boolean" ? v.active : true,
    });
  }
  return out;
}

export function normalizeCmsProduct(
  raw: unknown,
  fallbackSiteSlug = "",
  preferPublished = false,
): CmsProductRecord {
  const item = (raw && typeof raw === "object" ? raw : {}) as RawCmsProduct;
  const primaryContent = preferPublished
    ? item.published_snapshot?.content ?? item.draft_content
    : item.draft_content ?? item.published_snapshot?.content;
  const fallbackContent = preferPublished
    ? item.draft_content
    : item.published_snapshot?.content;

  const media =
    normalizeMediaList(item.media).length > 0
      ? normalizeMediaList(item.media)
      : normalizeMediaList(primaryContent?.media).length > 0
        ? normalizeMediaList(primaryContent?.media)
        : normalizeMediaList(fallbackContent?.media);

  const summary =
    cleanNonEmpty(item.summary) ||
    cleanNonEmpty(primaryContent?.seo_description) ||
    cleanNonEmpty(fallbackContent?.seo_description);

  const description =
    cleanNonEmpty(item.description) ||
    cleanNonEmpty(item.description_html) ||
    cleanNonEmpty(primaryContent?.description_html) ||
    cleanNonEmpty(fallbackContent?.description_html) ||
    undefined;

  const publishStateRaw =
    typeof item.publish_state === "string" ? item.publish_state.toLowerCase() : undefined;

  const attributes =
    Array.isArray(item.attributes) && item.attributes.length > 0
      ? item.attributes
      : Array.isArray(primaryContent?.attributes) && primaryContent.attributes.length > 0
        ? primaryContent.attributes
        : Array.isArray(fallbackContent?.attributes)
          ? fallbackContent.attributes
          : [];

  const seoTitle =
    cleanNonEmpty((item as { seo_title?: string }).seo_title) ||
    cleanNonEmpty(primaryContent?.seo_title) ||
    cleanNonEmpty(fallbackContent?.seo_title) ||
    undefined;

  const variants = normalizeVariantList(item.variants);
  const resolvedVariants =
    variants.length > 0 ? variants : normalizeVariantList(item.published_snapshot?.variants);

  return {
    product_id: cleanNonEmpty(item.product_id),
    site_slug: cleanNonEmpty(item.site_slug) || fallbackSiteSlug,
    sku: cleanNonEmpty(item.sku) || cleanNonEmpty(item.slug),
    slug: cleanNonEmpty(item.slug) || item.published_snapshot?.slug || undefined,
    title: cleanNonEmpty(item.title) || cleanNonEmpty(primaryContent?.title),
    summary,
    description,
    description_html: cleanNonEmpty(item.description_html) || description,
    ...(seoTitle ? { seo_title: seoTitle } : {}),
    category: cleanNonEmpty(item.category) || "General",
    price_cents: typeof item.price_cents === "number" ? item.price_cents : 0,
    compare_at_price_cents: item.compare_at_price_cents ?? null,
    currency: cleanNonEmpty(item.currency) || "USD",
    supplier_id: item.supplier_id ?? null,
    active:
      typeof item.active === "boolean"
        ? item.active
        : publishStateRaw === "published",
    publish_state: item.publish_state,
    quality_score: item.quality_score,
    media,
    attributes,
    variants: resolvedVariants,
    tags: Array.isArray(item.tags) ? item.tags : [],
    version: item.version,
    available_qty: typeof item.available_qty === "number" ? item.available_qty : undefined,
    created_at: cleanNonEmpty(item.created_at) || new Date().toISOString(),
    updated_at: item.updated_at,
  };
}

export function normalizeInventoryLevel(
  raw: Partial<InventoryLevelRecord> & { damaged?: number; quarantined?: number },
  skuByProductId?: Map<string, string>,
): InventoryLevelRecord {
  const onHand = typeof raw.on_hand === "number" ? raw.on_hand : 0;
  const reserved = typeof raw.reserved === "number" ? raw.reserved : 0;
  const damaged = typeof raw.damaged === "number" ? raw.damaged : 0;
  const quarantined = typeof raw.quarantined === "number" ? raw.quarantined : 0;
  const available =
    typeof raw.available === "number"
      ? raw.available
      : Math.max(0, onHand - reserved - damaged - quarantined);
  return {
    product_id: raw.product_id ?? "",
    sku: cleanNonEmpty(raw.sku) || skuByProductId?.get(raw.product_id ?? "") || raw.product_id || "",
    on_hand: onHand,
    reserved,
    available,
    reorder_point: typeof raw.reorder_point === "number" ? raw.reorder_point : 5,
    updated_at: raw.updated_at ?? "",
  };
}

export function normalizeOpsOverviewSnapshot(
  raw: OpsOverviewSnapshot | null | undefined,
  fallbackSlug: string,
): OpsOverviewSnapshot {
  const safeRaw = (raw && typeof raw === "object" ? raw : {}) as Partial<OpsOverviewSnapshot>;
  const products = (safeRaw.products ?? []).map((p) => normalizeCmsProduct(p, fallbackSlug, false));
  const skuByProductId = new Map(products.map((p) => [p.product_id, p.sku]));
  const currencyHint = products[0]?.currency || "USD";

  const refundedByOrder = new Map<string, number>();
  for (const r of (safeRaw.refunds ?? []) as CmsRefundRecord[]) {
    const status = String(r.status || "").toLowerCase();
    if (status === "succeeded" || status === "completed") {
      refundedByOrder.set(r.order_id, (refundedByOrder.get(r.order_id) ?? 0) + (r.amount_cents ?? 0));
    }
  }

  const orderStatsByCustomer = new Map<string, { count: number; totalCents: number }>();
  const orders: CmsOrderRecord[] = (safeRaw.orders ?? []).map((o) => {
    const st = String(o.status || "").toLowerCase();
    if (o.customer_id && st !== "cancelled") {
      const prev = orderStatsByCustomer.get(o.customer_id) ?? { count: 0, totalCents: 0 };
      orderStatsByCustomer.set(o.customer_id, {
        count: prev.count + 1,
        totalCents: prev.totalCents + (o.total_cents ?? 0),
      });
    }
    return {
      ...o,
      site_slug: o.site_slug || safeRaw.site_slug || fallbackSlug,
      refunded_cents:
        typeof o.refunded_cents === "number"
          ? o.refunded_cents
          : refundedByOrder.get(o.order_id) ?? 0,
      currency: cleanNonEmpty(o.currency) || currencyHint,
    };
  });

  const customers: CmsCustomerRecord[] = (safeRaw.customers ?? []).map((c) => {
    const stats = orderStatsByCustomer.get(c.customer_id);
    return {
      ...c,
      site_slug: c.site_slug || safeRaw.site_slug || fallbackSlug,
      orders_count:
        typeof c.orders_count === "number" && Number.isFinite(c.orders_count)
          ? c.orders_count
          : stats?.count ?? 0,
      lifetime_value_cents:
        typeof c.lifetime_value_cents === "number" && Number.isFinite(c.lifetime_value_cents)
          ? c.lifetime_value_cents
          : stats?.totalCents ?? 0,
    };
  });

  const inventory = (safeRaw.inventory ?? []).map((inv) => normalizeInventoryLevel(inv, skuByProductId));
  const suppliers = (safeRaw.suppliers ?? []).map((s) => ({
    ...s,
    status: cleanNonEmpty(s.status) || "active",
  }));

  return {
    ...(safeRaw as OpsOverviewSnapshot),
    site_slug: safeRaw.site_slug || fallbackSlug,
    products,
    inventory,
    orders,
    customers,
    suppliers,
  };
}
