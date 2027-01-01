// [LAYER: UI]
import { useMemo } from "react";
import { Badge } from "@/components/ui/Badge";
import { useI18n } from "@/i18n/context";

interface RouteTopologyStopInput {
  sequence: number;
  customer_name: string;
  postal_code?: string;
  status?: string;
  lat?: number | null;
  lng?: number | null;
}

export function RouteTopologyMap({
  stops,
  depotLat,
  depotLng,
  depotLabel = "Store Depot",
  returnToDepot = true,
  distanceSource = "postal_heuristic",
}: {
  stops: RouteTopologyStopInput[];
  depotLat?: number | null;
  depotLng?: number | null;
  depotLabel?: string;
  returnToDepot?: boolean;
  distanceSource?: string;
}) {
  const { t, formatNumber } = useI18n();
  const geometry = useMemo(() => {
    const w = 420;
    const h = 210;
    const padX = 38;
    const padY = 28;
    const hasDepotGeo =
      typeof depotLat === "number" &&
      Number.isFinite(depotLat) &&
      typeof depotLng === "number" &&
      Number.isFinite(depotLng);
    const geoStops = stops.filter(
      (s) =>
        typeof s.lat === "number" &&
        Number.isFinite(s.lat) &&
        typeof s.lng === "number" &&
        Number.isFinite(s.lng),
    );
    const useGeo = hasDepotGeo && geoStops.length === stops.length && stops.length > 0;

    if (useGeo) {
      const lats = [depotLat as number, ...geoStops.map((s) => s.lat as number)];
      const lngs = [depotLng as number, ...geoStops.map((s) => s.lng as number)];
      const minLat = Math.min(...lats);
      const maxLat = Math.max(...lats);
      const minLng = Math.min(...lngs);
      const maxLng = Math.max(...lngs);
      const spanLng = Math.max(0.004, maxLng - minLng);
      const spanLat = Math.max(0.004, maxLat - minLat);

      const project = (lat: number, lng: number) => ({
        x: padX + ((lng - minLng) / spanLng) * (w - padX * 2),
        y: h - padY - ((lat - minLat) / spanLat) * (h - padY * 2),
      });

      const depotPt = project(depotLat as number, depotLng as number);
      const stopPts = stops.map((s) => ({
        ...s,
        ...project(s.lat as number, s.lng as number),
      }));
      return { w, h, depotPt, stopPts, projectedMode: "GPS Map Projection" };
    }

    const depotPt = { x: w / 2, y: h / 2 };
    const rx = (w - padX * 2) / 2;
    const ry = (h - padY * 2) / 2;
    const stopPts = stops.map((s, idx) => {
      const theta = -Math.PI / 2 + (idx / Math.max(1, stops.length)) * Math.PI * 2;
      return {
        ...s,
        x: w / 2 + rx * Math.cos(theta),
        y: h / 2 + ry * Math.sin(theta),
      };
    });
    return { w, h, depotPt, stopPts, projectedMode: "Schematic Loop Diagram" };
  }, [stops, depotLat, depotLng]);

  if (stops.length === 0) return null;

  const polylinePoints = [
    `${geometry.depotPt.x.toFixed(1)},${geometry.depotPt.y.toFixed(1)}`,
    ...geometry.stopPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`),
  ].join(" ");

  const lastStop = geometry.stopPts[geometry.stopPts.length - 1];

  return (
    <div className="space-y-2 rounded-xl border border-border bg-muted/20 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-foreground">
          {t("console.ext.routes.title")} ({formatNumber(stops.length)})
        </span>
        <div className="flex items-center gap-1.5">
          <Badge tone="neutral">{geometry.projectedMode}</Badge>
          {distanceSource === "coordinates" && <Badge tone="success">Exact GPS</Badge>}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${geometry.w} ${geometry.h}`}
        role="img"
        aria-label={`Route loop starting at ${depotLabel} through ${stops.length} stops${returnToDepot ? " and returning to depot" : ""}`}
        className="h-48 w-full rounded-lg border border-border/60 bg-card text-foreground"
      >
        <polyline
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.45"
          strokeWidth="2.2"
          strokeLinejoin="round"
          points={polylinePoints}
        />
        {returnToDepot && lastStop && (
          <line
            x1={lastStop.x}
            y1={lastStop.y}
            x2={geometry.depotPt.x}
            y2={geometry.depotPt.y}
            stroke="currentColor"
            strokeOpacity="0.35"
            strokeWidth="1.6"
            strokeDasharray="5 4"
          />
        )}

        {/* Depot Node */}
        <g transform={`translate(${geometry.depotPt.x}, ${geometry.depotPt.y})`}>
          <rect x="-12" y="-12" width="24" height="24" rx="6" className="fill-primary" />
          <text
            x="0"
            y="4"
            textAnchor="middle"
            fontSize="11"
            fontWeight="700"
            className="fill-primary-foreground"
          >
            D
          </text>
        </g>

        {/* Stop Nodes */}
        {geometry.stopPts.map((pt) => {
          const fillClass =
            pt.status === "delivered"
              ? "fill-emerald-600"
              : pt.status === "failed"
                ? "fill-destructive"
                : pt.status === "en_route" || pt.status === "arrived"
                  ? "fill-amber-500"
                  : "fill-foreground";
          return (
            <g key={pt.sequence} transform={`translate(${pt.x}, ${pt.y})`}>
              <circle r="11" className={fillClass} />
              <text
                x="0"
                y="3.5"
                textAnchor="middle"
                fontSize="10"
                fontWeight="700"
                className="fill-background"
              >
                {pt.sequence}
              </text>
              <title>
                #{pt.sequence} {pt.customer_name}
                {pt.postal_code ? ` (${pt.postal_code})` : ""}
              </title>
            </g>
          );
        })}
      </svg>

      <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
        <span>
          <strong className="text-primary">D</strong> {depotLabel}
        </span>
        <span>Solid line: Outbound sequence (#1 → #{stops.length})</span>
        {returnToDepot && <span>Dashed line: Return to depot</span>}
      </div>
    </div>
  );
}
