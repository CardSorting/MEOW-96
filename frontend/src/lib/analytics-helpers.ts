// [LAYER: UI]
import type { CmsOrderRecord, CmsProductRecord } from "@/types/galx";

export type AnalyticsWindow = "7d" | "30d" | "90d" | "all";

export function filterOrdersByWindow(
  orders: CmsOrderRecord[],
  window: AnalyticsWindow,
  now = new Date(),
): CmsOrderRecord[] {
  if (window === "all") return orders;
  const days = window === "7d" ? 7 : window === "30d" ? 30 : 90;
  const cutoff = now.getTime() - days * 86_400_000;
  return orders.filter((o) => {
    const t = new Date(o.created_at).getTime();
    return Number.isFinite(t) && t >= cutoff;
  });
}

interface DailyRevenuePoint {
  date: string;
  revenueCents: number;
  orders: number;
}

export function aggregateDailyRevenue(orders: CmsOrderRecord[]): DailyRevenuePoint[] {
  const byDay = new Map<string, { revenueCents: number; orders: number }>();
  for (const o of orders) {
    const day = (o.created_at || "").slice(0, 10) || "unknown";
    const cur = byDay.get(day) ?? { revenueCents: 0, orders: 0 };
    cur.revenueCents += o.total_cents || 0;
    cur.orders += 1;
    byDay.set(day, cur);
  }
  return Array.from(byDay.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, val]) => ({ date, ...val }));
}

interface TopProductStat {
  productId: string;
  title: string;
  sku: string;
  unitsSold: number;
  revenueCents: number;
}

export function aggregateTopProducts(orders: CmsOrderRecord[]): TopProductStat[] {
  const map = new Map<string, TopProductStat>();
  for (const o of orders) {
    if (o.status.toLowerCase() === "cancelled") continue;
    for (const item of o.items) {
      const existing = map.get(item.product_id) ?? {
        productId: item.product_id,
        title: item.title,
        sku: item.sku,
        unitsSold: 0,
        revenueCents: 0,
      };
      existing.unitsSold += item.quantity;
      existing.revenueCents += item.line_total_cents;
      map.set(item.product_id, existing);
    }
  }
  return Array.from(map.values()).sort((a, b) => b.revenueCents - a.revenueCents);
}

export function aggregateCategoryRevenue(
  orders: CmsOrderRecord[],
  products: CmsProductRecord[],
): { category: string; revenueCents: number; units: number }[] {
  const catByProd = new Map(products.map((p) => [p.product_id, p.category || "Uncategorized"]));
  const map = new Map<string, { revenueCents: number; units: number }>();
  for (const o of orders) {
    if (o.status.toLowerCase() === "cancelled") continue;
    for (const item of o.items) {
      const cat = catByProd.get(item.product_id) ?? "Uncategorized";
      const cur = map.get(cat) ?? { revenueCents: 0, units: 0 };
      cur.revenueCents += item.line_total_cents;
      cur.units += item.quantity;
      map.set(cat, cur);
    }
  }
  return Array.from(map.entries())
    .map(([category, val]) => ({ category, ...val }))
    .sort((a, b) => b.revenueCents - a.revenueCents);
}

export function buildOrdersCsv(orders: CmsOrderRecord[]): string {
  const header = "order_id,created_at,status,payment_status,fulfillment_status,items_count,total_cents,refunded_cents,currency";
  const rows = orders.map((o) => {
    const count = o.items.reduce((s, i) => s + i.quantity, 0);
    return [
      o.order_id,
      o.created_at,
      o.status,
      o.payment_status,
      o.fulfillment_status,
      String(count),
      String(o.total_cents),
      String(o.refunded_cents),
      o.currency,
    ]
      .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
      .join(",");
  });
  return [header, ...rows].join("\n");
}
