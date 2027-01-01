// [LAYER: UI]
import type { ProductEditorSidebarProps } from "@/pages/console/ProductEditorSidebar";
import type { CmsProductRecord, InventoryLevelRecord } from "@/types/galx";

interface EditorReadinessInput {
  title: string;
  description: string;
  effectiveSummary: string;
  mediaCount: number;
  priceCents: number;
  category: string;
  tagsCount: number;
  sku: string;
}

export function deriveEffectiveSummary(
  summary: string,
  description: string,
  title: string,
): string {
  if (summary.trim()) return summary.trim();
  const firstLine = description
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-•*]\s*/, "").trim())
    .find(Boolean);
  if (firstLine) return firstLine.slice(0, 180);
  return title.trim();
}

export function computeEditorReadiness(
  input: EditorReadinessInput,
): {
  checks: ProductEditorSidebarProps["readinessChecks"];
  score: number;
} {
  const checks = [
    { label: "Clear product title (10+ chars)", done: input.title.trim().length >= 10 },
    {
      label: "Product description",
      done: input.description.trim().length >= 10 || input.effectiveSummary.length >= 10,
    },
    { label: "At least 1 product image", done: input.mediaCount > 0 },
    { label: "Selling price set (> $0)", done: input.priceCents > 0 },
    {
      label: "Category & search tags",
      done: Boolean(input.category.trim()) && input.tagsCount > 0,
    },
    { label: "SKU assigned", done: Boolean(input.sku.trim()) },
  ];
  const passed = checks.filter((c) => c.done).length;
  return {
    checks,
    score: Math.round((passed / checks.length) * 100),
  };
}

export function computeProfitAndDiscount(
  priceDollars: string,
  compareAtDollars: string,
  costDollars: string,
): {
  priceCents: number;
  compareAtCents: number | null;
  costCents: number | null;
  profitStats: { profit: number; margin: number } | null;
  discountPct: number | null;
} {
  const parsedPrice = Number(priceDollars);
  const priceCents =
    Number.isFinite(parsedPrice) && parsedPrice >= 0 ? Math.round(parsedPrice * 100) : 0;

  let compareAtCents: number | null = null;
  if (compareAtDollars.trim()) {
    const parsedCompare = Number(compareAtDollars);
    if (Number.isFinite(parsedCompare) && parsedCompare > 0) {
      compareAtCents = Math.round(parsedCompare * 100);
    }
  }

  let costCents: number | null = null;
  if (costDollars.trim()) {
    const parsedCost = Number(costDollars);
    if (Number.isFinite(parsedCost) && parsedCost >= 0) {
      costCents = Math.round(parsedCost * 100);
    }
  }

  let profitStats: { profit: number; margin: number } | null = null;
  if (costCents !== null && priceCents > 0) {
    const profit = priceCents - costCents;
    profitStats = { profit, margin: Math.round((profit / priceCents) * 100) };
  }

  const discountPct =
    compareAtCents && compareAtCents > priceCents && priceCents > 0
      ? Math.round(((compareAtCents - priceCents) / compareAtCents) * 100)
      : null;

  return { priceCents, compareAtCents, costCents, profitStats, discountPct };
}

export function getEffectivePublishState(
  p: Pick<CmsProductRecord, "publish_state" | "active">,
): string {
  return (p.publish_state || (p.active ? "published" : "draft")).toLowerCase();
}

export function isProductPublished(
  p: Pick<CmsProductRecord, "publish_state" | "active">,
): boolean {
  return getEffectivePublishState(p) === "published";
}

export function isProductRetired(p: Pick<CmsProductRecord, "publish_state" | "active">): boolean {
  const state = getEffectivePublishState(p);
  return state === "retired" || state === "archived";
}

export function buildInventoryStockMap(
  inventory: InventoryLevelRecord[],
): Map<string, InventoryLevelRecord> {
  const map = new Map<string, InventoryLevelRecord>();
  for (const inv of inventory) map.set(inv.product_id, inv);
  return map;
}

export function summarizeCatalogCounts(
  products: CmsProductRecord[],
  stockMap: Map<string, InventoryLevelRecord>,
) {
  let published = 0;
  let draft = 0;
  let unpublished = 0;
  let lowStock = 0;
  let retired = 0;
  for (const p of products) {
    const state = getEffectivePublishState(p);
    if (state === "published") published++;
    else if (state === "draft") draft++;
    else if (state === "unpublished") unpublished++;
    else if (state === "retired" || state === "archived") retired++;
    const inv = stockMap.get(p.product_id);
    if (inv && inv.available <= inv.reorder_point) lowStock++;
  }
  return { all: products.length, published, draft, unpublished, lowStock, retired };
}

export function filterCatalogProducts(
  products: CmsProductRecord[],
  stockMap: Map<string, InventoryLevelRecord>,
  filters: {
    search: string;
    categoryFilter: string;
    tagFilter: string;
    statusFilter: string;
  },
): CmsProductRecord[] {
  const q = filters.search.trim().toLowerCase();
  return products.filter((p) => {
    if (q) {
      const hit =
        p.title.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        (p.tags ?? []).some((tg) => tg.toLowerCase().includes(q));
      if (!hit) return false;
    }
    if (filters.categoryFilter !== "all" && (p.category || "General") !== filters.categoryFilter) {
      return false;
    }
    if (
      filters.tagFilter !== "all" &&
      !(p.tags ?? []).some((tg) => tg.toLowerCase() === filters.tagFilter)
    ) {
      return false;
    }
    const state = getEffectivePublishState(p);
    if (filters.statusFilter === "low_stock") {
      const inv = stockMap.get(p.product_id);
      return Boolean(inv && inv.available <= inv.reorder_point);
    }
    if (filters.statusFilter === "retired") {
      return state === "retired" || state === "archived";
    }
    if (filters.statusFilter !== "all" && state !== filters.statusFilter) {
      return false;
    }
    return true;
  });
}
