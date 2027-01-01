// [LAYER: UI]
import { useMemo, useState } from "react";
import { AlertTriangle, CheckSquare, Layers, PackageCheck, Square } from "lucide-react";
import type { DeliveryRouteRecord, DeliveryRouteStop } from "@/api/local-commerce";
import { Badge } from "@/components/ui/Badge";
import { useI18n } from "@/i18n/context";
import { classifyDeliveryNote } from "@/lib/delivery-route-helpers";
import { formatPickupCode } from "@/lib/local-commerce-ops";
import {
  buildBatchWavePickList,
  type BatchWaveOrderInput,
  type PickLineItemInput,
  type PickZone,
} from "@/lib/picking-fulfillment";

function inferRouteItemZone(title: string): { zone: PickZone; fragile: boolean; heavy: boolean } {
  const hay = title.toLowerCase();
  let zone: PickZone = "ambient_aisle";
  if (/(frozen|ice cream|gelato|sorbet|popsicle)/.test(hay)) zone = "frozen";
  else if (/(chilled|milk|dairy|yogurt|cheese|salad|cold|juice|produce|fresh)/.test(hay)) zone = "chilled";
  else if (/(hot|soup|pizza|burger|latte|espresso|ramen|taco|baked)/.test(hay)) zone = "hot_expo";
  else if (/(bulk|case|backroom|pallet)/.test(hay)) zone = "backroom";
  else if (/(gift card|counter|flowers|bouquet)/.test(hay)) zone = "front_counter";

  const fragile = /(glass|ceramic|egg|bottle|vase|fragile|pastry|cake|wine)/.test(hay);
  const heavy = !fragile && /(case|gallon|pack|sack|12-pack|24-pack|heavy)/.test(hay);
  return { zone, fragile, heavy };
}

function parseStopItemsForWave(stop: DeliveryRouteStop): PickLineItemInput[] {
  const rawParts = (stop.items_summary || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const items: PickLineItemInput[] = [];
  for (const part of rawParts) {
    if (/^\+\d+\s+more$/i.test(part)) continue;
    const match = /^(.*?)\s*[×x](\d+)$/i.exec(part);
    const title = (match ? match[1] : part).trim();
    if (!title) continue;
    const qtyRequested = match ? Math.max(1, Number.parseInt(match[2], 10) || 1) : 1;
    const attrs = inferRouteItemZone(title);
    const sku = title
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 32) || `ITEM-${items.length + 1}`;
    items.push({
      sku,
      title,
      qtyRequested,
      zone: attrs.zone,
      fragile: attrs.fragile,
      heavy: attrs.heavy,
    });
  }

  if (items.length === 0) {
    items.push({
      sku: stop.order_id,
      title: `Order ${stop.order_id} Pack`,
      qtyRequested: Math.max(1, stop.item_count || 1),
      zone: "front_counter",
    });
  }
  return items;
}

export function DeliveryRoutePickList({ route }: { route: DeliveryRouteRecord }) {
  const { t, formatNumber } = useI18n();
  const [checkedKeys, setCheckedKeys] = useState<Record<string, boolean>>({});

  const wave = useMemo(() => {
    const orders: BatchWaveOrderInput[] = route.stops.map((stop, idx) => ({
      orderId: stop.order_id,
      orderLabel: formatPickupCode(stop.order_id),
      toteLabel: `Tote ${idx + 1}`,
      routeId: route.route_id,
      items: parseStopItemsForWave(stop),
    }));
    return buildBatchWavePickList(orders, { waveId: `route_${route.route_id}` });
  }, [route]);

  const stopNameByOrderId = useMemo(() => {
    const map = new Map<string, string>();
    for (const stop of route.stops) {
      map.set(stop.order_id, stop.customer_name);
    }
    return map;
  }, [route.stops]);

  const checkedCount = useMemo(
    () => wave.lines.filter((line) => checkedKeys[`${line.sequence}:${line.sku}`]).length,
    [wave.lines, checkedKeys],
  );

  const specialStops = useMemo(
    () =>
      route.stops
        .map((st) => ({
          stop: st,
          note: classifyDeliveryNote(st.delivery_notes ?? st.address.delivery_instructions),
        }))
        .filter((entry): entry is { stop: typeof entry.stop; note: NonNullable<typeof entry.note> } =>
          Boolean(entry.note),
        ),
    [route.stops],
  );

  function toggleLine(key: string) {
    setCheckedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/20 p-3">
        <div className="flex items-center gap-2 font-semibold text-foreground">
          <PackageCheck className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <span>
            {t("console.ext.routes.pickList")} ({formatNumber(wave.totalUnits)} unit{wave.totalUnits === 1 ? "" : "s"} ·{" "}
            {formatNumber(wave.uniqueSkuCount)} SKU{wave.uniqueSkuCount === 1 ? "" : "s"} across {formatNumber(wave.orderCount)} tote
            {wave.orderCount === 1 ? "" : "s"})
          </span>
        </div>
        <Badge tone={checkedCount === wave.lines.length && wave.lines.length > 0 ? "success" : "neutral"}>
          {checkedCount} / {wave.lines.length} picked
        </Badge>
      </div>

      {/* Per-Order Tote Map */}
      {wave.totes.length > 0 && (
        <div className="space-y-1.5 rounded-xl border border-border bg-card p-3">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            <Layers className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>Tote Assignments (Walk Store Once)</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {wave.totes.map((tote) => (
              <span
                key={tote.orderId}
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/30 px-2 py-1 text-[11px] font-medium text-foreground"
              >
                <strong className="text-primary">{tote.toteLabel}</strong>
                <span>→</span>
                <span className="font-mono font-semibold">{tote.orderLabel}</span>
                {stopNameByOrderId.get(tote.orderId) && (
                  <span className="text-muted-foreground">({stopNameByOrderId.get(tote.orderId)})</span>
                )}
              </span>
            ))}
          </div>
        </div>
      )}

      {wave.lines.length === 0 ? (
        <div className="rounded-lg border border-border p-3 text-muted-foreground">
          No itemized pack counts listed on this route.
        </div>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {wave.lines.map((line) => {
            const lineKey = `${line.sequence}:${line.sku}`;
            const done = Boolean(checkedKeys[lineKey]);
            return (
              <li key={lineKey}>
                <button
                  type="button"
                  onClick={() => toggleLine(lineKey)}
                  className="flex min-h-11 w-full cursor-pointer items-start justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
                    {done ? (
                      <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    ) : (
                      <Square className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[10px] font-bold text-muted-foreground">
                          #{line.sequence}
                        </span>
                        <span
                          className={`break-words ${
                            done
                              ? "font-medium text-muted-foreground line-through"
                              : "font-semibold text-foreground"
                          }`}
                        >
                          {line.title}
                        </span>
                        <Badge tone="neutral">{line.zoneLabel}</Badge>
                        {line.heavy && <Badge tone="warning">Heavy</Badge>}
                        {line.fragile && <Badge tone="destructive">Fragile</Badge>}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                        {line.allocations.map((alloc) => (
                          <span
                            key={`${lineKey}-${alloc.orderId}`}
                            className="inline-flex items-center rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[10px] text-foreground"
                          >
                            {alloc.toteLabel} → {alloc.orderLabel} (x{alloc.qty})
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                  <Badge tone={done ? "success" : "primary"}>{line.totalQty}×</Badge>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {specialStops.length > 0 && (
        <div className="space-y-2 rounded-xl border border-amber-500/50 bg-amber-500/10 p-3">
          <div className="flex items-center gap-1.5 font-semibold text-foreground">
            <AlertTriangle className="h-4 w-4 text-amber-700 dark:text-amber-300" aria-hidden="true" />
            Packing &amp; Handling Notes ({specialStops.length} stop{specialStops.length === 1 ? "" : "s"})
          </div>
          <ul className="space-y-1.5">
            {specialStops.map(({ stop, note }) => (
              <li key={stop.stop_id} className="text-foreground">
                <span className="font-mono font-bold">#{stop.sequence}</span>{" "}
                <span className="font-semibold">{stop.customer_name}:</span> {note.text}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
