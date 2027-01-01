// [LAYER: UI]
//! Per-product marketplace specifics (eBay US & TCGplayer) persisted locally
//! and eBay Seller Hub CSV export helper.

import { findEbayCategory } from "./ebay-taxonomy";
import { escapeCsvCell as escapeCsv } from "./format.ts";

interface ProductMarketplaceMeta {
  condition?: string;
  costDollars?: string;
  ebayCategoryId?: string;
  tcgplayerProductLine?: string;
  setName?: string;
  cardNumber?: string;
  rarity?: string;
}

const STORAGE_PREFIX = "galx:marketplace-meta:";

export function loadStoreMarketplaceMeta(
  storeSlug: string | null,
): Record<string, ProductMarketplaceMeta> {
  if (!storeSlug || typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${storeSlug}`);
    return raw ? (JSON.parse(raw) as Record<string, ProductMarketplaceMeta>) : {};
  } catch {
    return {};
  }
}

export function saveProductMarketplaceMeta(
  storeSlug: string | null,
  productKey: string,
  meta: ProductMarketplaceMeta,
): void {
  if (!storeSlug || !productKey || typeof window === "undefined") return;
  try {
    const all = loadStoreMarketplaceMeta(storeSlug);
    all[productKey] = meta;
    window.localStorage.setItem(`${STORAGE_PREFIX}${storeSlug}`, JSON.stringify(all));
  } catch {
    // ignore storage quota errors
  }
}

function mapConditionToEbayId(condition?: string): string {
  const c = (condition || "").toLowerCase();
  if (c === "new") return "1000";
  if (c === "like new") return "2750";
  if (c === "near mint" || c === "lightly played" || c === "moderately played" || c === "heavily played" || c === "damaged") {
    return "4000"; // Ungraded collectible card condition ID
  }
  if (c === "very good") return "4000";
  if (c === "good") return "5000";
  return "3000";
}

export function generateSkuFromTitle(title: string): string {
  const cleaned = title
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 12);
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${cleaned || "PROD"}-${suffix}`;
}

export function buildEbaySellerHubCsv(
  items: Array<{
    sku: string;
    title: string;
    description: string;
    category: string;
    price_cents: number;
    quantity: number;
    photo_url?: string;
    meta?: ProductMarketplaceMeta;
  }>,
): string {
  const headers = [
    "*Action(SiteID=US|Country=US|Currency=USD|Version=1193)",
    "*Category",
    "*Title",
    "*Description",
    "*ConditionID",
    "PicURL",
    "*Quantity",
    "*StartPrice",
    "CustomLabel",
  ];
  const rows: string[] = [headers.map(escapeCsv).join(",")];
  for (const item of items) {
    const matched = findEbayCategory(item.category);
    const categoryId = item.meta?.ebayCategoryId || matched?.id || "99";
    const row = [
      "Add",
      categoryId,
      item.title.slice(0, 80),
      item.description || item.title,
      mapConditionToEbayId(item.meta?.condition),
      item.photo_url || "",
      item.quantity,
      (item.price_cents / 100).toFixed(2),
      item.sku,
    ];
    rows.push(row.map(escapeCsv).join(","));
  }
  return rows.join("\n");
}
