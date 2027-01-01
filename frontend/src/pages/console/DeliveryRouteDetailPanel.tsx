// [LAYER: UI]
import { useMemo, useState } from "react";
import {
  Download,
  ExternalLink,
  MapPin,
  MessageSquare,
  Navigation,
  Pencil,
  Play,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Smartphone,
  XCircle,
} from "lucide-react";
import {
  addDeliveryRouteStops,
  cancelDeliveryRoute,
  dispatchDeliveryRoute,
  reorderDeliveryRouteStops,
  removeDeliveryRouteStop,
  requeueDeliveryRouteStop,
  rotateDeliveryRouteToken,
  updateDeliveryRoute,
  updateDeliveryRouteStopStatus,
  type DeliveryRouteRecord,
  type DeliveryRouteStop,
  type EligibleLocalOrderItem,
} from "@/api/local-commerce";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Field, Input, Select } from "@/components/ui/Input";
import { StatusViewTabs } from "@/components/ui/StatusViewTabs";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import {
  buildDeliveryRouteCsv,
  buildDriverShareUrl,
  buildDriverSmsHref,
  buildPrintableRouteManifestHtml,
  computeStopPerishableAlert,
  formatDistanceSavings,
} from "@/lib/delivery-route-helpers";
import { copyTextToClipboard } from "@/lib/format";
import { listLastMileContracts, type LastMileServiceContract } from "@/lib/last-mile-contracts";
import { loadLocalPickupConfig } from "@/lib/local-commerce-ops";
import { ROUTES } from "@/lib/routes";
import { downloadCsvFile } from "@/lib/shipping-helpers";
import { sanitizeExternalUrl } from "@/lib/socials";
import { DeliveryRoutePickList } from "./DeliveryRoutePickList";
import { DeliveryRouteStopCard } from "./DeliveryRouteStopCard";
import { RouteTopologyMap } from "./RouteTopologyMap";

interface DeliveryRouteDetailPanelProps {
  activeSlug: string;
  storeName?: string;
  route: DeliveryRouteRecord;
  unroutedOrders?: EligibleLocalOrderItem[];
  onRouteChanged: (updated?: DeliveryRouteRecord) => Promise<void> | void;
}

export function DeliveryRouteDetailPanel({
  activeSlug,
  storeName,
  route,
  unroutedOrders = [],
  onRouteChanged,
}: DeliveryRouteDetailPanelProps) {
  const { toast } = useToast();
  const { t } = useI18n();
  const [viewTab, setViewTab] = useState<string>("stops");
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [pinInputs, setPinInputs] = useState<Record<string, string>>({});
  const [noteInputs, setNoteInputs] = useState<Record<string, string>>({});
  const [failInputs, setFailInputs] = useState<Record<string, string>>({});
  const [cancelReason, setCancelReason] = useState("");
  const [addOrderId, setAddOrderId] = useState("");
  const [confirmKind, setConfirmKind] = useState<"rotate" | "cancel" | null>(null);

  const [editingMeta, setEditingMeta] = useState(false);
  const [editRouteName, setEditRouteName] = useState(route.name);
  const [editDriverName, setEditDriverName] = useState(route.driver_name);
  const [editDriverPhone, setEditDriverPhone] = useState(route.driver_phone ?? "");
  const [editVehicle, setEditVehicle] = useState(route.vehicle_label ?? "");

  const { savedMiles, savedPct } = formatDistanceSavings(
    route.baseline_distance_miles,
    route.optimized_distance_miles,
  );
  const deliveredCount = route.stops.filter((s) => s.status === "delivered").length;
  const failedCount = route.stops.filter((s) => s.status === "failed").length;
  const completedCount = route.stops.filter((s) =>
    ["delivered", "failed", "skipped"].includes(s.status),
  ).length;
  const progressPct =
    route.stops.length > 0 ? Math.round((completedCount / route.stops.length) * 100) : 0;

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const driverShareUrl = buildDriverShareUrl(
    origin,
    ROUTES.storeDriverRun(activeSlug, route.route_id),
    route.driver_token,
  );
  const driverSmsHref = route.driver_token
    ? buildDriverSmsHref(
        route.driver_phone,
        `Delivery Run (${route.name}): ${driverShareUrl}`,
      )
    : null;

  function openEditPanel() {
    setEditRouteName(route.name);
    setEditDriverName(route.driver_name);
    setEditDriverPhone(route.driver_phone ?? "");
    setEditVehicle(route.vehicle_label ?? "");
    setEditingMeta((prev) => !prev);
  }

  async function runAction(key: string, fn: () => Promise<void>) {
    setBusyAction(key);
    try {
      await fn();
    } catch (err) {
      toast({
        kind: "error",
        title: "Route action failed",
        description: err instanceof Error ? err.message : "Please retry.",
      });
    } finally {
      setBusyAction(null);
    }
  }

  function handleDispatch() {
    return runAction("dispatch", async () => {
      const res = await dispatchDeliveryRoute(activeSlug, route.route_id);
      toast({
        kind: "success",
        title: "Route dispatched",
        description: `${res.affected_order_ids.length} order(s) fulfilled; Stop #1 is now En Route.`,
      });
      await onRouteChanged(res.route);
    });
  }

  function handleReoptimize() {
    return runAction("reoptimize", async () => {
      const updated = await reorderDeliveryRouteStops(activeSlug, route.route_id, {
        stop_ids: route.stops.map((s) => s.stop_id),
        reoptimize: true,
      });
      toast({ kind: "success", title: "Route sequence re-optimized" });
      await onRouteChanged(updated);
    });
  }

  function handleSaveMeta() {
    return runAction("save-meta", async () => {
      const res = await updateDeliveryRoute(activeSlug, route.route_id, {
        name: editRouteName.trim() || undefined,
        driver_name: editDriverName.trim() || undefined,
        driver_phone: editDriverPhone.trim(),
        vehicle_label: editVehicle.trim(),
      });
      setEditingMeta(false);
      toast({ kind: "success", title: "Driver & route details updated" });
      await onRouteChanged(res.route);
    });
  }

  function handleRotateToken() {
    return runAction("rotate-token", async () => {
      const updated = await rotateDeliveryRouteToken(activeSlug, route.route_id);
      const nextUrl = buildDriverShareUrl(
        origin,
        ROUTES.storeDriverRun(activeSlug, updated.route_id),
        updated.driver_token,
      );
      void copyTextToClipboard(nextUrl);
      toast({
        kind: "success",
        title: "Driver link rotated & copied",
        description: "Previous driver link was revoked.",
      });
      await onRouteChanged(updated);
    });
  }

  function handleMoveStop(index: number, delta: -1 | 1) {
    const nextIndex = index + delta;
    if (nextIndex < 0 || nextIndex >= route.stops.length) return;
    const ids = route.stops.map((s) => s.stop_id);
    const [moved] = ids.splice(index, 1);
    ids.splice(nextIndex, 0, moved);
    return runAction(`move:${moved}`, async () => {
      const updated = await reorderDeliveryRouteStops(activeSlug, route.route_id, {
        stop_ids: ids,
        reoptimize: false,
      });
      await onRouteChanged(updated);
    });
  }

  function handleRemoveStop(stop: DeliveryRouteStop) {
    return runAction(`remove:${stop.stop_id}`, async () => {
      const updated = await removeDeliveryRouteStop(activeSlug, route.route_id, stop.stop_id);
      toast({ kind: "info", title: `Removed ${stop.order_id} from draft route` });
      await onRouteChanged(updated);
    });
  }

  function handleRequeueStop(stop: DeliveryRouteStop) {
    return runAction(`requeue:${stop.stop_id}`, async () => {
      const res = await requeueDeliveryRouteStop(
        activeSlug,
        route.route_id,
        stop.stop_id,
        "Returned to ready queue from delivery route panel",
      );
      toast({
        kind: "success",
        title: `Order ${stop.order_id} returned to Ready Queue`,
        description: "Inventory restored and ready for next delivery run.",
      });
      await onRouteChanged(res.route);
    });
  }

  function handleAddStop(targetOrderId: string) {
    if (!targetOrderId) return;
    return runAction("add-stop", async () => {
      const updated = await addDeliveryRouteStops(activeSlug, route.route_id, {
        order_ids: [targetOrderId],
        reoptimize: true,
      });
      setAddOrderId("");
      toast({
        kind: "success",
        title: `Added ${targetOrderId} & re-optimized route`,
      });
      await onRouteChanged(updated);
    });
  }

  function handleCancel() {
    return runAction("cancel", async () => {
      const res = await cancelDeliveryRoute(activeSlug, route.route_id, cancelReason.trim());
      toast({
        kind: "info",
        title: "Route canceled",
        description: `${res.affected_order_ids.length} un-delivered order(s) returned to Pending queue.`,
      });
      setCancelReason("");
      await onRouteChanged(res.route);
    });
  }

  function handleStopStatus(
    stop: DeliveryRouteStop,
    status: "en_route" | "arrived" | "delivered" | "failed",
    pinOverride = false,
  ) {
    return runAction(`${stop.stop_id}:${status}`, async () => {
      const pin = (pinInputs[stop.stop_id] || "").trim() || undefined;
      const note = (noteInputs[stop.stop_id] || "").trim() || undefined;
      const failReason = (failInputs[stop.stop_id] || "").trim() || undefined;
      const res = await updateDeliveryRouteStopStatus(activeSlug, route.route_id, stop.stop_id, {
        status,
        verification_pin: pin,
        pin_override: pinOverride,
        proof_note: note,
        failure_reason: failReason,
        auto_advance_next: true,
      });
      toast({
        kind: status === "failed" ? "info" : "success",
        title: `Stop #${stop.sequence} marked ${formatStatusLabel(status)}`,
      });
      await onRouteChanged(res.route);
    });
  }

  function handlePrintManifest() {
    const html = buildPrintableRouteManifestHtml(route, storeName);
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    iframe.setAttribute("aria-hidden", "true");
    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      iframe.remove();
      URL.revokeObjectURL(url);
    };
    const fallbackTimer = window.setTimeout(cleanup, 60_000);
    iframe.onload = () => {
      const frameWin = iframe.contentWindow;
      if (!frameWin) {
        window.clearTimeout(fallbackTimer);
        iframe.remove();
        window.open(url, "_blank", "noopener,noreferrer");
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
        return;
      }
      frameWin.addEventListener(
        "afterprint",
        () => {
          window.clearTimeout(fallbackTimer);
          cleanup();
        },
        { once: true },
      );
      frameWin.focus();
      frameWin.print();
    };
    iframe.src = url;
    document.body.appendChild(iframe);
  }

  const canModifyRoute = !["completed", "canceled"].includes(route.status);
  const perishableSlaMinutes = loadLocalPickupConfig(activeSlug).perishableSlaMinutes;
  const routeReadyAtIso = route.started_at || route.planned_departure_at || route.created_at;
  const contractsByOrderId = useMemo(() => {
    const map = new Map<string, LastMileServiceContract>();
    for (const c of listLastMileContracts(activeSlug)) {
      if (!map.has(c.orderId)) map.set(c.orderId, c);
    }
    return map;
  }, [activeSlug]);
  const perishableAtRiskCount = route.stops.filter((st) => {
    const alert = computeStopPerishableAlert(st, routeReadyAtIso, perishableSlaMinutes);
    return alert !== null && alert.level !== "ok";
  }).length;

  return (
    <Card>
      <CardHeader
        title={route.name}
        description={`Driver: ${route.driver_name}${route.vehicle_label ? ` · ${route.vehicle_label}` : ""} · ${deliveredCount} delivered${failedCount > 0 ? `, ${failedCount} failed` : ""} of ${route.stops.length}`}
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={statusTone(route.status)}>{formatStatusLabel(route.status)}</Badge>
            <Badge tone="neutral">
              {route.optimized_distance_miles.toFixed(1)} mi (~{route.estimated_total_minutes}m)
            </Badge>
            {savedMiles > 0 && (
              <Badge tone="success">
                Saved {savedMiles.toFixed(1)} mi ({savedPct}%)
              </Badge>
            )}
            {perishableAtRiskCount > 0 && (
              <Badge tone="destructive">
                {perishableAtRiskCount} Perishable SLA Alert{perishableAtRiskCount === 1 ? "" : "s"}
              </Badge>
            )}
          </div>
        }
      />
      <CardBody className="space-y-4">
        {/* Route Progress Meter */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
            <span>
              Run Progress: {completedCount}/{route.stops.length} stops finalized
            </span>
            <span>{progressPct}%</span>
          </div>
          <div
            role="progressbar"
            aria-label="Route stop completion progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progressPct}
            className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
          >
            <div className="h-full bg-primary transition-all" style={{ width: `${progressPct}%` }} />
          </div>
        </div>

        {/* Operational Action Bar */}
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-muted/30 p-3">
          {route.status === "draft" && (
            <>
              <Button
                type="button"
                size="sm"
                loading={busyAction === "dispatch"}
                onClick={() => void handleDispatch()}
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                Dispatch Route &amp; Notify Stop #1
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                loading={busyAction === "reoptimize"}
                onClick={() => void handleReoptimize()}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Re-Optimize
              </Button>
            </>
          )}

          {canModifyRoute && (
            <Button type="button" size="sm" variant="outline" onClick={openEditPanel}>
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              Edit Driver
            </Button>
          )}

          {route.google_maps_leg_urls.map((rawUrl, idx) => {
            const safeUrl = sanitizeExternalUrl(rawUrl);
            if (!safeUrl) return null;
            return (
              <a
                key={`${route.route_id}-leg-${idx}`}
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Navigation className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                {route.google_maps_leg_urls.length > 1
                  ? `Maps Leg ${idx + 1}`
                  : "Google Maps Loop"}
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            );
          })}

          {route.driver_token && (
            <>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  void copyTextToClipboard(driverShareUrl);
                  toast({
                    kind: "success",
                    title: "Driver mobile link copied (#token)",
                    description: "Token stays in URL hash and off server access logs.",
                  });
                }}
              >
                <Smartphone className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                Copy Driver Link
              </Button>
              {driverSmsHref && (
                <a
                  href={driverSmsHref}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted"
                >
                  <MessageSquare className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  SMS Driver
                </a>
              )}
              {canModifyRoute && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  loading={busyAction === "rotate-token"}
                  onClick={() => setConfirmKind("rotate")}
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Rotate Link
                </Button>
              )}
            </>
          )}

          <Button type="button" size="sm" variant="outline" onClick={handlePrintManifest}>
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            Print Manifest
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              const csv = buildDeliveryRouteCsv(route);
              downloadCsvFile(`route-${route.route_id}.csv`, csv);
            }}
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            {t("console.ext.common.export")} CSV
          </Button>
        </div>

        {editingMeta && (
          <div className="grid gap-3 rounded-xl border border-primary/30 bg-primary/5 p-3 sm:grid-cols-2">
            <Field label={t("console.ext.common.name")} htmlFor="edit-rte-name">
              <Input
                id="edit-rte-name"
                value={editRouteName}
                onChange={(e) => setEditRouteName(e.target.value)}
              />
            </Field>
            <Field label={t("console.ext.routes.driverName")} htmlFor="edit-drv-name" required>
              <Input
                id="edit-drv-name"
                value={editDriverName}
                onChange={(e) => setEditDriverName(e.target.value)}
              />
            </Field>
            <Field label="Driver Phone" htmlFor="edit-drv-phone">
              <Input
                id="edit-drv-phone"
                value={editDriverPhone}
                onChange={(e) => setEditDriverPhone(e.target.value)}
              />
            </Field>
            <Field label="Vehicle" htmlFor="edit-drv-vehicle">
              <Input
                id="edit-drv-vehicle"
                value={editVehicle}
                onChange={(e) => setEditVehicle(e.target.value)}
              />
            </Field>
            <div className="flex items-center gap-2 sm:col-span-2">
              <Button
                type="button"
                size="sm"
                loading={busyAction === "save-meta"}
                disabled={!editDriverName.trim()}
                onClick={() => void handleSaveMeta()}
              >
                {t("console.ext.common.saveChanges")}
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => setEditingMeta(false)}>
                {t("common.cancel")}
              </Button>
            </div>
          </div>
        )}

        <StatusViewTabs
          ariaLabel="Route detail sub-views"
          value={viewTab}
          onChange={setViewTab}
          items={[
            { id: "stops", label: "Stops & Dispatch", count: route.stops.length },
            { id: "picklist", label: t("console.ext.routes.pickList") },
            { id: "map", label: "Route Map" },
          ]}
        />

        {viewTab === "picklist" ? (
          <DeliveryRoutePickList route={route} />
        ) : viewTab === "map" ? (
          <RouteTopologyMap
            stops={route.stops.map((s) => ({
              sequence: s.sequence,
              customer_name: s.customer_name,
              postal_code: s.address.postal_code,
              status: s.status,
              lat: s.lat,
              lng: s.lng,
            }))}
            depotLat={route.depot_lat}
            depotLng={route.depot_lng}
            depotLabel={route.depot_address.company || route.depot_address.name}
            returnToDepot={route.return_to_depot}
            distanceSource={route.distance_source}
          />
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <div className="flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                <span>
                  Depot: {route.depot_address.street1}, {route.depot_address.city}{" "}
                  {route.depot_address.zip} ·{" "}
                  {route.return_to_depot ? "Round-trip back to store" : "Ends at final stop"}
                </span>
              </div>
              <span>
                Mode:{" "}
                <strong className="text-foreground">
                  {route.distance_source === "coordinates"
                    ? "GPS Coordinates"
                    : route.distance_source === "hybrid"
                      ? "Hybrid GPS + Street Grid"
                      : "Postal & Street Grid Heuristic"}
                </strong>
              </span>
            </div>

            {route.status === "draft" && unroutedOrders.length > 0 && (() => {
              const targetAddId = unroutedOrders.some((o) => o.order_id === addOrderId)
                ? addOrderId
                : (unroutedOrders[0]?.order_id ?? "");
              return (
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-primary/35 bg-primary/5 px-3 py-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
                    <Plus className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    Add late order to draft:
                  </span>
                  <Select
                    aria-label="Add ready order to draft route"
                    value={targetAddId}
                    onChange={(e) => setAddOrderId(e.target.value)}
                    className="h-8 flex-1 text-xs"
                  >
                    {unroutedOrders.map((o) => (
                      <option key={o.order_id} value={o.order_id}>
                        {o.order_id} — {o.customer_name} ({o.shipping_address.line1},{" "}
                        {o.shipping_address.postal_code})
                      </option>
                    ))}
                  </Select>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    loading={busyAction === "add-stop"}
                    disabled={!targetAddId}
                    onClick={() => void handleAddStop(targetAddId)}
                  >
                    Add &amp; Re-Optimize
                  </Button>
                </div>
              );
            })()}

            <ol className="space-y-3">
              {route.stops.map((stop, idx) => (
                <DeliveryRouteStopCard
                  key={stop.stop_id}
                  routeStatus={route.status}
                  stop={stop}
                  idx={idx}
                  totalStops={route.stops.length}
                  storeName={storeName}
                  routeReadyAtIso={routeReadyAtIso}
                  perishableSlaMinutes={perishableSlaMinutes}
                  contract={contractsByOrderId.get(stop.order_id) ?? null}
                  busyAction={busyAction}
                  pinValue={pinInputs[stop.stop_id] ?? ""}
                  noteValue={noteInputs[stop.stop_id] ?? ""}
                  failValue={failInputs[stop.stop_id] ?? ""}
                  onPinChange={(val) =>
                    setPinInputs((prev) => ({ ...prev, [stop.stop_id]: val }))
                  }
                  onNoteChange={(val) =>
                    setNoteInputs((prev) => ({ ...prev, [stop.stop_id]: val }))
                  }
                  onFailChange={(val) =>
                    setFailInputs((prev) => ({ ...prev, [stop.stop_id]: val }))
                  }
                  onMoveStop={(i, d) => void handleMoveStop(i, d)}
                  onRemoveStop={(st) => void handleRemoveStop(st)}
                  onRequeueStop={(st) => void handleRequeueStop(st)}
                  onStopStatus={(st, status, override) =>
                    void handleStopStatus(st, status, override)
                  }
                />
              ))}
            </ol>
          </>
        )}

        {canModifyRoute && (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
            <Input
              aria-label={t("console.ext.common.reason")}
              placeholder={t("console.ext.common.reason")}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              className="h-8 max-w-xs text-xs"
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              loading={busyAction === "cancel"}
              onClick={() => setConfirmKind("cancel")}
            >
              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
              {route.status === "draft" ? "Cancel Draft Route" : "Cancel Remaining Stops"}
            </Button>
          </div>
        )}

        <ConfirmDialog
          open={confirmKind === "rotate"}
          onClose={() => setConfirmKind(null)}
          onConfirm={async () => {
            await handleRotateToken();
            setConfirmKind(null);
          }}
          title="Rotate Driver Run Link?"
          description="The driver's existing mobile link will stop working immediately. You will need to share the newly copied link."
          confirmLabel="Rotate Driver Link"
          tone="warning"
          loading={busyAction === "rotate-token"}
        />
        <ConfirmDialog
          open={confirmKind === "cancel"}
          onClose={() => setConfirmKind(null)}
          onConfirm={async () => {
            await handleCancel();
            setConfirmKind(null);
          }}
          title={route.status === "draft" ? "Cancel Draft Route?" : "Cancel Remaining Stops?"}
          description="Un-delivered stops will be returned to the Ready Queue and inventory for un-delivered local shipments will be restored."
          confirmLabel="Cancel Route"
          tone="destructive"
          loading={busyAction === "cancel"}
        />
      </CardBody>
    </Card>
  );
}
