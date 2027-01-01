// [LAYER: UI]
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckSquare,
  Navigation,
  RefreshCw,
  Route,
  Search,
  Settings,
  Sparkles,
  Square,
  Truck,
} from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import {
  createDeliveryRoutes,
  listDeliveryRoutes,
  listEligibleLocalOrders,
  optimizeLocalDeliveryRoute,
  type DeliveryRouteRecord,
  type EligibleLocalOrderItem,
  type OptimizeRouteResponse,
} from "@/api/local-commerce";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field, Input, Select } from "@/components/ui/Input";
import { MetricStrip } from "@/components/ui/MetricStrip";
import { PageHeader } from "@/components/ui/PageHeader";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { EmptyState, ErrorState } from "@/components/ui/StateViews";
import { StatusViewTabs } from "@/components/ui/StatusViewTabs";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import { formatDistanceSavings } from "@/lib/delivery-route-helpers";
import { computePerishableAlert, loadLocalPickupConfig } from "@/lib/local-commerce-ops";
import { ROUTES } from "@/lib/routes";
import { DeliveryRouteDetailPanel } from "./DeliveryRouteDetailPanel";
import { NoStoreState } from "./NoStoreState";
import { RouteTopologyMap } from "./RouteTopologyMap";

export function DeliveryRoutesPage() {
  const { activeSlug, activeStore } = useAuth();
  const { t, formatMoney, formatNumber } = useI18n();
  const { toast } = useToast();
  const [searchParams] = useSearchParams();
  const requestedOrderId = searchParams.get("order")?.trim() || "";
  const requestedOrdersCsv = searchParams.get("orders")?.trim() || "";
  const requestedRouteId = searchParams.get("route")?.trim() || "";
  const initialSelectedIds = useMemo(() => {
    const out = new Set<string>();
    if (requestedOrderId) out.add(requestedOrderId);
    for (const part of requestedOrdersCsv.split(",")) {
      const id = part.trim();
      if (id) out.add(id);
    }
    return Array.from(out);
  }, [requestedOrderId, requestedOrdersCsv]);

  const [eligibleOrders, setEligibleOrders] = useState<EligibleLocalOrderItem[]>([]);
  const [routes, setRoutes] = useState<DeliveryRouteRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [includeAllUnfulfilled, setIncludeAllUnfulfilled] = useState(
    Boolean(requestedOrderId || requestedOrdersCsv),
  );
  const [orderQuery, setOrderQuery] = useState("");
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>(initialSelectedIds);

  const [routeName, setRouteName] = useState("");
  const [driverName, setDriverName] = useState("");
  const [driverPhone, setDriverPhone] = useState("");
  const [vehicleLabel, setVehicleLabel] = useState("");
  const [driverCount, setDriverCount] = useState("1");
  const [plannedDeparture, setPlannedDeparture] = useState("");
  const [returnToDepot, setReturnToDepot] = useState(true);

  const [optimizing, setOptimizing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [preview, setPreview] = useState<OptimizeRouteResponse | null>(null);

  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(
    requestedRouteId || null,
  );

  const loadData = useCallback(
    async (includeAll = includeAllUnfulfilled) => {
      if (!activeSlug) return;
      setLoading(true);
      setError(null);
      try {
        const [ordersRes, routesRes] = await Promise.all([
          listEligibleLocalOrders(activeSlug, includeAll),
          listDeliveryRoutes(activeSlug),
        ]);
        setEligibleOrders(ordersRes);
        setRoutes(routesRes);
        const unroutedSet = new Set(
          ordersRes.filter((o) => !o.active_route_id).map((o) => o.order_id),
        );
        setSelectedOrderIds((prev) => prev.filter((id) => unroutedSet.has(id)));
        setSelectedRouteId((prev) => {
          if (requestedRouteId && routesRes.some((r) => r.route_id === requestedRouteId)) {
            return requestedRouteId;
          }
          if (prev && routesRes.some((r) => r.route_id === prev)) return prev;
          return routesRes[0]?.route_id ?? null;
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load local delivery routes.");
      } finally {
        setLoading(false);
      }
    },
    [activeSlug, includeAllUnfulfilled, requestedRouteId],
  );

  useEffect(() => {
    void loadData(includeAllUnfulfilled);
  }, [loadData, includeAllUnfulfilled]);

  const unroutedOrders = useMemo(
    () => eligibleOrders.filter((o) => !o.active_route_id),
    [eligibleOrders],
  );
  const perishableSlaMinutes = useMemo(
    () => (activeSlug ? loadLocalPickupConfig(activeSlug).perishableSlaMinutes : 30),
    [activeSlug],
  );

  const visibleEligibleOrders = useMemo(() => {
    const q = orderQuery.trim().toLowerCase();
    if (!q) return eligibleOrders;
    return eligibleOrders.filter(
      (ord) =>
        ord.order_id.toLowerCase().includes(q) ||
        ord.customer_name.toLowerCase().includes(q) ||
        ord.shipping_address.line1.toLowerCase().includes(q) ||
        ord.shipping_address.city.toLowerCase().includes(q) ||
        ord.shipping_address.postal_code.toLowerCase().includes(q),
    );
  }, [eligibleOrders, orderQuery]);

  const targetOrderSummary = useMemo(() => {
    const targetSet = new Set(
      selectedOrderIds.length > 0 ? selectedOrderIds : unroutedOrders.map((o) => o.order_id),
    );
    const chosen = unroutedOrders.filter((o) => targetSet.has(o.order_id));
    const units = chosen.reduce((s, o) => s + o.item_count, 0);
    const totalCents = chosen.reduce((s, o) => s + o.total_cents, 0);
    return {
      count: chosen.length,
      units,
      totalCents,
      currency: chosen[0]?.currency || "USD",
    };
  }, [selectedOrderIds, unroutedOrders]);

  const filteredRoutes = useMemo(() => {
    if (statusFilter === "all") return routes;
    return routes.filter((r) => r.status === statusFilter);
  }, [routes, statusFilter]);

  const activeRoute = useMemo(
    () => routes.find((r) => r.route_id === selectedRouteId) ?? filteredRoutes[0] ?? null,
    [routes, selectedRouteId, filteredRoutes],
  );

  const metrics = useMemo(() => {
    const activeRuns = routes.filter((r) =>
      ["draft", "dispatched", "in_progress"].includes(r.status),
    ).length;
    const completedStops = routes.reduce(
      (sum, r) => sum + r.stops.filter((s) => s.status === "delivered").length,
      0,
    );
    const totalSavedMiles = routes.reduce((sum, r) => sum + (r.distance_saved_miles || 0), 0);
    return {
      readyOrders: unroutedOrders.length,
      activeRuns,
      completedStops,
      totalSavedMiles: Math.round(totalSavedMiles * 10) / 10,
    };
  }, [routes, unroutedOrders.length]);

  const recentDrivers = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ name: string; phone: string; vehicle: string }> = [];
    for (const r of routes) {
      const name = r.driver_name.replace(/\s+#\d+$/, "").trim();
      const key = name.toLowerCase();
      if (!name || seen.has(key)) continue;
      seen.add(key);
      list.push({ name, phone: r.driver_phone ?? "", vehicle: r.vehicle_label ?? "" });
      if (list.length >= 4) break;
    }
    return list;
  }, [routes]);

  function parsedDepartureIso(): string | undefined {
    const raw = plannedDeparture.trim();
    if (!raw) return undefined;
    const dt = new Date(raw);
    return Number.isNaN(dt.getTime()) ? undefined : dt.toISOString();
  }

  function toggleOrderSelection(orderId: string) {
    setPreview(null);
    setSelectedOrderIds((prev) =>
      prev.includes(orderId) ? prev.filter((id) => id !== orderId) : [...prev, orderId],
    );
  }

  function selectAllUnrouted() {
    setPreview(null);
    setSelectedOrderIds(unroutedOrders.map((o) => o.order_id));
  }

  async function handlePreviewOptimize() {
    if (!activeSlug) return;
    setOptimizing(true);
    try {
      const targetIds =
        selectedOrderIds.length > 0
          ? selectedOrderIds
          : unroutedOrders.map((o) => o.order_id);
      const res = await optimizeLocalDeliveryRoute(activeSlug, {
        order_ids: targetIds,
        include_all_unfulfilled: includeAllUnfulfilled,
        driver_count: Number.parseInt(driverCount, 10) || 1,
        return_to_depot: returnToDepot,
        planned_departure_at: parsedDepartureIso(),
      });
      setPreview(res);
      const savings = formatDistanceSavings(res.total_baseline_miles, res.total_optimized_miles);
      toast({
        kind: "success",
        title: `Optimized ${res.total_stops} stop(s)`,
        description:
          savings.savedMiles > 0
            ? `Saved ${savings.savedMiles} mi (${savings.savedPct}%) across ${res.plans.length} route(s).`
            : `Sequenced ${res.plans.length} route(s) (${res.total_optimized_miles.toFixed(1)} mi).`,
      });
    } catch (err) {
      toast({
        kind: "error",
        title: "Optimization preview failed",
        description:
          err instanceof Error
            ? err.message
            : "Select eligible orders and check store origin address.",
      });
    } finally {
      setOptimizing(false);
    }
  }

  async function handleCreateRoutes() {
    if (!activeSlug) return;
    if (!driverName.trim()) {
      toast({ kind: "error", title: "Enter a driver name before creating the route." });
      return;
    }
    setCreating(true);
    try {
      const targetIds =
        selectedOrderIds.length > 0
          ? selectedOrderIds
          : unroutedOrders.map((o) => o.order_id);
      const created = await createDeliveryRoutes(activeSlug, {
        name: routeName.trim() || undefined,
        driver_name: driverName.trim(),
        driver_phone: driverPhone.trim() || undefined,
        vehicle_label: vehicleLabel.trim() || undefined,
        order_ids: targetIds,
        include_all_unfulfilled: includeAllUnfulfilled,
        driver_count: Number.parseInt(driverCount, 10) || 1,
        return_to_depot: returnToDepot,
        planned_departure_at: parsedDepartureIso(),
        optimize: true,
      });
      setPreview(null);
      setSelectedOrderIds([]);
      setRouteName("");
      toast({
        kind: "success",
        title: `Created ${created.length} optimized route(s)`,
        description: "Review stops, copy the mobile driver link, or click Dispatch Route.",
      });
      await loadData(includeAllUnfulfilled);
      if (created[0]) setSelectedRouteId(created[0].route_id);
    } catch (err) {
      toast({
        kind: "error",
        title: "Route creation failed",
        description:
          err instanceof Error ? err.message : "Verify orders and Settings → Apps & Automations.",
      });
    } finally {
      setCreating(false);
    }
  }

  if (!activeSlug) {
    return <NoStoreState description="Select a store to plan and optimize local delivery routes." />;
  }

  if (loading && routes.length === 0 && eligibleOrders.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader
          title={t("console.ext.routes.title")}
          description={t("console.ext.routes.subtitle")}
        />
        <TableSkeleton rows={5} columns={4} label={t("common.loading")} />
      </div>
    );
  }

  if (error) return <ErrorState message={error} onRetry={() => void loadData()} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("console.ext.routes.title")}
        description={t("console.ext.routes.subtitle")}
        badge={<Badge tone="neutral">{formatNumber(routes.length)}</Badge>}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={ROUTES.consoleSettingsSection("developers")}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted/60"
            >
              <Settings className="h-3.5 w-3.5" aria-hidden="true" />
              {t("console.ext.settings.localCommerce")}
            </Link>
            <Button variant="outline" size="sm" onClick={() => void loadData()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {t("console.ext.common.refresh")}
            </Button>
          </div>
        }
      />

      <MetricStrip
        items={[
          {
            label: "Ready Local Orders",
            value: formatNumber(metrics.readyOrders),
            sub: "Unrouted paid stops",
            icon: Truck,
            tone: metrics.readyOrders > 0 ? "warning" : "default",
          },
          {
            label: "Active Delivery Runs",
            value: formatNumber(metrics.activeRuns),
            sub: "Draft & In Progress routes",
            icon: Navigation,
            tone: metrics.activeRuns > 0 ? "success" : "default",
          },
          {
            label: t("console.ext.common.completed"),
            value: formatNumber(metrics.completedStops),
            sub: "Delivered with POD / PIN",
            icon: CheckSquare,
            tone: "success",
          },
          {
            label: "Estimated Miles Saved",
            value: `${metrics.totalSavedMiles.toFixed(1)} mi`,
            sub: "Via 2-Opt + Or-Opt solver",
            icon: Route,
          },
        ]}
      />

      <div className="grid gap-6 xl:grid-cols-12">
        {/* Left: Eligible Queue & Optimizer */}
        <div className="space-y-4 xl:col-span-5 [&_input]:text-base sm:[&_input]:text-sm [&_select]:text-base sm:[&_select]:text-sm">
          <Card>
            <CardHeader
              title="1. Eligible Orders &amp; Route Optimizer"
              description="Pick orders to include or optimize all ready stops automatically."
              actions={
                unroutedOrders.length > 0 && (
                  <Button type="button" size="sm" variant="outline" onClick={selectAllUnrouted}>
                    {t("console.ext.common.selectAll")} ({formatNumber(unroutedOrders.length)})
                  </Button>
                )
              }
            />
            <CardBody className="space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground">
                  <input
                    type="checkbox"
                    checked={includeAllUnfulfilled}
                    onChange={(e) => setIncludeAllUnfulfilled(e.target.checked)}
                    className="rounded border-input"
                  />
                  Include all paid unfulfilled physical orders
                </label>
                {targetOrderSummary.count > 0 && (
                  <Badge tone="primary">
                    {targetOrderSummary.count} stop(s) · {targetOrderSummary.units} unit(s) ·{" "}
                    {formatMoney(targetOrderSummary.totalCents, targetOrderSummary.currency)}
                  </Badge>
                )}
              </div>

              {eligibleOrders.length > 0 && (
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute start-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    aria-label="Filter ready orders by ID, buyer, street, or ZIP"
                    placeholder="Filter by order ID, buyer, street, or ZIP..."
                    value={orderQuery}
                    onChange={(e) => setOrderQuery(e.target.value)}
                    className="h-8 ps-8 text-xs"
                  />
                </div>
              )}

              {eligibleOrders.length === 0 ? (
                <EmptyState
                  title="No eligible local orders queued"
                  description="Captured storefront orders with delivery addresses appear here automatically. Enable 'Include all paid unfulfilled physical orders' to route parcel orders locally."
                />
              ) : visibleEligibleOrders.length === 0 ? (
                <div className="rounded-lg border border-border p-3 text-xs text-muted-foreground">
                  No orders matched “{orderQuery}”.
                </div>
              ) : (
                <div className="max-h-72 space-y-2 overflow-y-auto pe-1">
                  {visibleEligibleOrders.map((ord) => {
                    const checked = selectedOrderIds.includes(ord.order_id);
                    const locked = Boolean(ord.active_route_id);
                    const sla = computePerishableAlert(
                      ord.created_at,
                      perishableSlaMinutes,
                    );
                    return (
                      <div
                        key={ord.order_id}
                        className={`flex items-start justify-between gap-2 rounded-xl border p-2.5 text-xs ${
                          checked ? "border-primary bg-primary/5" : "border-border bg-background"
                        }`}
                      >
                        <button
                          type="button"
                          disabled={locked}
                          onClick={() => toggleOrderSelection(ord.order_id)}
                          className="flex min-h-11 flex-1 cursor-pointer items-start gap-2 text-left disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {checked ? (
                            <CheckSquare className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                          ) : (
                            <Square className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                          )}
                          <div className="space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-mono font-semibold text-foreground">
                                {ord.order_id}
                              </span>
                              <span className="text-foreground">{ord.customer_name}</span>
                              {ord.is_self_delivery && <Badge tone="success">Own-Fleet</Badge>}
                              {locked && <Badge tone="warning">On {ord.active_route_id}</Badge>}
                              {!locked && sla.level !== "ok" && (
                                <Badge tone={sla.level === "urgent" ? "destructive" : "warning"}>
                                  {sla.label}
                                </Badge>
                              )}
                            </div>
                            <div className="text-muted-foreground">
                              {ord.shipping_address.line1}, {ord.shipping_address.city}{" "}
                              {ord.shipping_address.postal_code}
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              {ord.items_summary} · {formatMoney(ord.total_cents, ord.currency)}
                            </div>
                          </div>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="space-y-3 border-t border-border pt-3">
                {recentDrivers.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="text-muted-foreground">Recent drivers:</span>
                    {recentDrivers.map((d) => (
                      <button
                        key={d.name}
                        type="button"
                        onClick={() => {
                          setDriverName(d.name);
                          setDriverPhone(d.phone);
                          setVehicleLabel(d.vehicle);
                        }}
                        className="cursor-pointer rounded-full border border-border bg-muted/40 px-2.5 py-0.5 font-medium text-foreground hover:bg-muted"
                      >
                        {d.name}
                      </button>
                    ))}
                  </div>
                )}
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label={t("console.ext.routes.driverName")} htmlFor="dr-driver-name" required>
                    <Input
                      id="dr-driver-name"
                      placeholder="Alex Rivera"
                      value={driverName}
                      onChange={(e) => setDriverName(e.target.value)}
                    />
                  </Field>
                  <Field label="Route Name (optional)" htmlFor="dr-route-name">
                    <Input
                      id="dr-route-name"
                      placeholder="Afternoon SF Loop"
                      value={routeName}
                      onChange={(e) => setRouteName(e.target.value)}
                    />
                  </Field>
                  <Field label="Driver Phone (optional)" htmlFor="dr-driver-phone">
                    <Input
                      id="dr-driver-phone"
                      placeholder="+14155550144"
                      value={driverPhone}
                      onChange={(e) => setDriverPhone(e.target.value)}
                    />
                  </Field>
                  <Field label="Vehicle (optional)" htmlFor="dr-vehicle">
                    <Input
                      id="dr-vehicle"
                      placeholder="Silver Civic / Van #2"
                      value={vehicleLabel}
                      onChange={(e) => setVehicleLabel(e.target.value)}
                    />
                  </Field>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Drivers / Split Runs" htmlFor="dr-driver-count">
                    <Select
                      id="dr-driver-count"
                      value={driverCount}
                      onChange={(e) => setDriverCount(e.target.value)}
                    >
                      <option value="1">1 Driver (Single Loop)</option>
                      <option value="2">2 Drivers (Geo Split)</option>
                      <option value="3">3 Drivers</option>
                      <option value="4">4 Drivers</option>
                      <option value="5">5 Drivers</option>
                    </Select>
                  </Field>
                  <Field label="Planned Departure (optional)" htmlFor="dr-departure">
                    <Input
                      id="dr-departure"
                      type="datetime-local"
                      value={plannedDeparture}
                      onChange={(e) => setPlannedDeparture(e.target.value)}
                    />
                  </Field>
                </div>

                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-foreground">
                  <input
                    type="checkbox"
                    checked={returnToDepot}
                    onChange={(e) => setReturnToDepot(e.target.checked)}
                    className="rounded border-input"
                  />
                  Round-trip back to store depot
                </label>

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={unroutedOrders.length === 0}
                    loading={optimizing}
                    onClick={() => void handlePreviewOptimize()}
                  >
                    <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    {t("console.ext.common.preview")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={unroutedOrders.length === 0 || !driverName.trim()}
                    loading={creating}
                    onClick={() => void handleCreateRoutes()}
                  >
                    <Route className="h-3.5 w-3.5" aria-hidden="true" />
                    Create Optimized Route
                  </Button>
                </div>

                {preview && (
                  <div className="space-y-3 rounded-xl border border-primary/30 bg-primary/5 p-3 text-xs">
                    <div className="font-semibold text-foreground">
                      Preview: {preview.total_stops} stops ·{" "}
                      {preview.total_optimized_miles.toFixed(1)} mi (was{" "}
                      {preview.total_baseline_miles.toFixed(1)} mi
                      {preview.total_saved_miles > 0
                        ? `, saves ${preview.total_saved_miles.toFixed(1)} mi`
                        : ""}
                      )
                    </div>
                    {preview.plans.map((p) => (
                      <div key={p.route_index} className="space-y-2">
                        <div className="font-medium text-foreground">
                          {p.label}: ~{p.estimated_total_minutes} min total
                        </div>
                        <RouteTopologyMap
                          stops={p.stops.map((st) => ({
                            sequence: st.sequence,
                            customer_name: st.customer_name,
                            postal_code: st.address.postal_code,
                            lat: st.lat,
                            lng: st.lng,
                          }))}
                          returnToDepot={returnToDepot}
                          distanceSource={p.distance_source}
                        />
                        <ol className="list-decimal space-y-0.5 ps-4 text-muted-foreground">
                          {p.stops.map((st) => (
                            <li key={st.order_id}>
                              {st.address.line1}, {st.address.city} ({st.customer_name}) ·{" "}
                              {st.distance_from_prev_miles.toFixed(1)} mi
                            </li>
                          ))}
                        </ol>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </CardBody>
          </Card>
        </div>

        {/* Right: Active & Historical Routes */}
        <div className="space-y-4 xl:col-span-7">
          <StatusViewTabs
            ariaLabel="Delivery route status views"
            value={statusFilter}
            onChange={setStatusFilter}
            items={[
              { id: "all", label: t("common.all"), count: routes.length },
              {
                id: "draft",
                label: t("common.draft"),
                count: routes.filter((r) => r.status === "draft").length,
              },
              {
                id: "in_progress",
                label: "In Progress",
                count: routes.filter((r) => r.status === "in_progress").length,
                tone: "warning",
              },
              {
                id: "completed",
                label: t("console.ext.common.completed"),
                count: routes.filter((r) => r.status === "completed").length,
                tone: "success",
              },
              {
                id: "canceled",
                label: t("console.ext.common.cancelled"),
                count: routes.filter((r) => r.status === "canceled").length,
              },
            ]}
          />

          {filteredRoutes.length === 0 ? (
            <EmptyState
              title="No delivery routes yet"
              description="Select ready orders on the left, enter a driver name, and click Create Optimized Route."
            />
          ) : (
            <div className="space-y-4">
              <div className="grid gap-2.5 sm:grid-cols-2">
                {filteredRoutes.map((r) => {
                  const selected = activeRoute?.route_id === r.route_id;
                  const done = r.stops.filter((s) => s.status === "delivered").length;
                  return (
                    <button
                      key={r.route_id}
                      type="button"
                      onClick={() => setSelectedRouteId(r.route_id)}
                      className={`flex cursor-pointer flex-col gap-1 rounded-xl border p-3 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        selected
                          ? "border-primary bg-primary/5"
                          : "border-border bg-card hover:bg-muted/40"
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="truncate font-semibold text-foreground">{r.name}</span>
                        <Badge tone={statusTone(r.status)}>{formatStatusLabel(r.status)}</Badge>
                      </div>
                      <div className="text-muted-foreground">
                        {r.driver_name} · {done}/{r.stops.length} stops ·{" "}
                        {r.optimized_distance_miles.toFixed(1)} mi
                      </div>
                    </button>
                  );
                })}
              </div>

              {activeRoute && (
                <DeliveryRouteDetailPanel
                  key={activeRoute.route_id}
                  activeSlug={activeSlug}
                  storeName={activeStore?.name}
                  route={activeRoute}
                  unroutedOrders={unroutedOrders}
                  onRouteChanged={async (updated) => {
                    await loadData(includeAllUnfulfilled);
                    if (updated) setSelectedRouteId(updated.route_id);
                  }}
                />
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
