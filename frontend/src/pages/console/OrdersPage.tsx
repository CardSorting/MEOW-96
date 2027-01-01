// [LAYER: UI]
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Clock,
  DollarSign,
  Download,
  Navigation,
  PackageCheck,
  RefreshCw,
  ShoppingBag,
} from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { getOpsOverview, peekOpsOverview } from "@/api/console";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DataTable } from "@/components/ui/DataTable";
import { FilterToolbar } from "@/components/ui/FilterToolbar";
import { MetricStrip } from "@/components/ui/MetricStrip";
import { PageHeader } from "@/components/ui/PageHeader";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { EmptyState, ErrorState } from "@/components/ui/StateViews";
import { StatusViewTabs } from "@/components/ui/StatusViewTabs";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import {
  acknowledgeArrivalCheckin,
  completeArrivalCheckin,
  formatPickupCode,
  loadArrivalCheckins,
  type ArrivalCheckinRecord,
} from "@/lib/local-commerce-ops";
import { ROUTES } from "@/lib/routes";
import { buildPirateShipOrdersCsv, downloadCsvFile } from "@/lib/shipping-helpers";
import type { CmsCustomerRecord, CmsOrderRecord } from "@/types/galx";
import { OrderMobileCard } from "./ConsoleMobileCards";
import { CurbsideArrivalQueue, KitchenPacingBar } from "./KitchenPacingBar";
import { NoStoreState } from "./NoStoreState";

export function OrdersPage() {
  const { activeSlug } = useAuth();
  const { t, formatMoney, formatDate, formatNumber } = useI18n();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [orders, setOrders] = useState<CmsOrderRecord[]>(
    () => (activeSlug ? peekOpsOverview(activeSlug)?.orders : undefined) ?? [],
  );
  const [customers, setCustomers] = useState<CmsCustomerRecord[]>(
    () => (activeSlug ? peekOpsOverview(activeSlug)?.customers : undefined) ?? [],
  );
  const [arrivals, setArrivals] = useState<ArrivalCheckinRecord[]>(() =>
    activeSlug ? loadArrivalCheckins(activeSlug) : [],
  );
  const [loading, setLoading] = useState(() =>
    Boolean(activeSlug) && !peekOpsOverview(activeSlug),
  );
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const statusFilter = (searchParams.get("status") || "all").toLowerCase();

  const refreshArrivals = useCallback(() => {
    if (!activeSlug) {
      setArrivals([]);
      return;
    }
    setArrivals(loadArrivalCheckins(activeSlug));
  }, [activeSlug]);

  useEffect(() => {
    refreshArrivals();
    if (typeof window === "undefined") return;
    const onSync = () => refreshArrivals();
    window.addEventListener("storage", onSync);
    window.addEventListener("focus", onSync);
    return () => {
      window.removeEventListener("storage", onSync);
      window.removeEventListener("focus", onSync);
    };
  }, [refreshArrivals]);

  function handleAcknowledgeArrival(orderId: string) {
    if (!activeSlug) return;
    const updated = acknowledgeArrivalCheckin(activeSlug, orderId);
    refreshArrivals();
    if (updated) {
      toast({
        kind: "success",
        title: `Acknowledged ${updated.pickupCode}`,
        description: `${updated.customerName || orderId} notified that staff is heading out.`,
      });
    }
  }

  function handleHandOffArrival(orderId: string) {
    if (!activeSlug) return;
    const updated = completeArrivalCheckin(activeSlug, orderId);
    refreshArrivals();
    if (updated) {
      toast({
        kind: "success",
        title: `Handed off ${updated.pickupCode}`,
        description: `${updated.customerName || orderId} marked complete.`,
      });
    }
  }

  function setStatusView(nextStatus: string) {
    const next = new URLSearchParams(searchParams);
    if (nextStatus === "all") next.delete("status");
    else next.set("status", nextStatus);
    setSearchParams(next, { replace: true });
  }

  const load = useCallback(
    async (force = false) => {
      if (!activeSlug) return;
      const cached = force ? null : peekOpsOverview(activeSlug);
      if (cached) {
        setOrders(cached.orders ?? []);
        setCustomers(cached.customers ?? []);
        setArrivals(loadArrivalCheckins(activeSlug));
        setLoading(false);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const overview = await getOpsOverview(activeSlug, force);
        setOrders(overview.orders ?? []);
        setCustomers(overview.customers ?? []);
        setArrivals(loadArrivalCheckins(activeSlug));
      } catch (err) {
        if (!cached) {
          setError(err instanceof Error ? err.message : "Failed to load orders");
        }
      } finally {
        setLoading(false);
      }
    },
    [activeSlug],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const activeArrivalByOrderId = useMemo(() => {
    const map = new Map<string, ArrivalCheckinRecord>();
    for (const item of arrivals) {
      if (!item.handedOffAtIso) map.set(item.orderId, item);
    }
    return map;
  }, [arrivals]);

  const customerMap = useMemo(() => {
    const map = new Map<string, CmsCustomerRecord>();
    for (const c of customers) map.set(c.customer_id, c);
    return map;
  }, [customers]);

  const counts = useMemo(() => {
    let unfulfilled = 0;
    let localCourier = 0;
    let localPickup = 0;
    let pending = 0;
    let awaitingCapture = 0;
    let paid = 0;
    let fulfilled = 0;
    let cancelled = 0;
    let refunded = 0;
    let grossCents = 0;

    for (const o of orders) {
      grossCents += o.total_cents || 0;
      const st = o.status.toLowerCase();
      const paySt = o.payment_status.toLowerCase();
      const ful = o.fulfillment_status.toLowerCase();
      const dm = (o.delivery_method || "").toLowerCase();
      if (
        (dm === "local_courier_uber" || dm === "local_delivery_self") &&
        st !== "cancelled" &&
        st !== "refunded"
      ) {
        localCourier++;
      }
      if (
        (dm === "local_pickup" || activeArrivalByOrderId.has(o.order_id)) &&
        st !== "cancelled" &&
        st !== "refunded"
      ) {
        localPickup++;
      }
      if (ful !== "fulfilled" && st !== "cancelled" && st !== "refunded") unfulfilled++;
      if (st === "pending") pending++;
      else if (st === "fulfilled") fulfilled++;
      else if (st === "cancelled") cancelled++;
      else if (st === "refunded") refunded++;
      if (paySt === "captured") paid++;
      if ((paySt === "authorized" || paySt === "pending") && st !== "cancelled" && st !== "refunded") {
        awaitingCapture++;
      }
    }
    const localOps = localCourier + localPickup;
    const closed = cancelled + refunded;
    return {
      all: orders.length,
      unfulfilled,
      localCourier,
      localPickup,
      localOps,
      pending,
      awaitingCapture,
      paid,
      fulfilled,
      cancelled,
      refunded,
      closed,
      grossCents,
    };
  }, [orders, activeArrivalByOrderId]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      const st = o.status.toLowerCase();
      const paySt = o.payment_status.toLowerCase();
      const ful = o.fulfillment_status.toLowerCase();
      const dm = (o.delivery_method || "").toLowerCase();
      if (statusFilter === "unfulfilled") {
        if (ful === "fulfilled" || st === "cancelled" || st === "refunded") return false;
      } else if (statusFilter === "closed") {
        if (st !== "cancelled" && st !== "refunded") return false;
      } else if (statusFilter === "local") {
        const isLocal =
          dm === "local_courier_uber" ||
          dm === "local_delivery_self" ||
          dm === "local_pickup" ||
          activeArrivalByOrderId.has(o.order_id);
        if (!isLocal || st === "cancelled" || st === "refunded") return false;
      } else if (statusFilter === "local_courier") {
        if (dm !== "local_courier_uber" && dm !== "local_delivery_self") return false;
      } else if (statusFilter === "local_pickup") {
        if (dm !== "local_pickup" && !activeArrivalByOrderId.has(o.order_id)) return false;
      } else if (statusFilter === "paid") {
        if (paySt !== "captured") return false;
      } else if (statusFilter !== "all" && st !== statusFilter) {
        return false;
      }

      if (q) {
        const cust = customerMap.get(o.customer_id);
        const pickupCode = formatPickupCode(o.order_id).toLowerCase();
        const hitOrder =
          o.order_id.toLowerCase().includes(q) ||
          pickupCode.includes(q) ||
          o.customer_id.toLowerCase().includes(q) ||
          dm.includes(q) ||
          (cust?.name.toLowerCase().includes(q) ?? false) ||
          (cust?.email.toLowerCase().includes(q) ?? false) ||
          o.items.some(
            (i) => i.title.toLowerCase().includes(q) || i.sku.toLowerCase().includes(q),
          );
        if (!hitOrder) return false;
      }
      return true;
    });
  }, [orders, statusFilter, search, customerMap, activeArrivalByOrderId]);

  const unfulfilledLocalIds = useMemo(
    () =>
      orders
        .filter((o) => {
          const st = o.status.toLowerCase();
          const ful = o.fulfillment_status.toLowerCase();
          const pay = o.payment_status.toLowerCase();
          const dm = (o.delivery_method || "").toLowerCase();
          return (
            (dm === "local_delivery_self" || dm === "local_courier_uber") &&
            ful !== "fulfilled" &&
            (pay === "captured" || pay === "partially_refunded") &&
            st !== "cancelled" &&
            st !== "refunded"
          );
        })
        .map((o) => o.order_id),
    [orders],
  );

  if (!activeSlug) {
    return <NoStoreState description="Select a store to manage customer orders." />;
  }

  if (loading && orders.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader
          title={t("console.page.orders")}
          description={t("console.ext.orders.subtitle")}
        />
        <TableSkeleton rows={5} columns={5} label={t("common.loading")} />
      </div>
    );
  }

  if (error) return <ErrorState message={error} onRetry={() => void load(true)} />;

  const hasFilters = Boolean(search.trim()) || statusFilter !== "all";
  const orderDirective =
    orders.length === 0
      ? t("console.ext.orders.subtitle")
      : counts.unfulfilled > 0
        ? `${formatNumber(counts.unfulfilled)} order${counts.unfulfilled === 1 ? "" : "s"} need fulfillment — open an order to ship or complete handoff.`
        : "All open orders are fulfilled.";

  const metricItems = [
    {
      label: "Needs Action",
      value: formatNumber(counts.unfulfilled),
      sub: counts.unfulfilled > 0 ? "Ready to ship or hand off" : "Queue clear",
      icon: PackageCheck,
      tone: (counts.unfulfilled > 0 ? "warning" : "success") as "warning" | "success",
    },
    ...(counts.awaitingCapture > 0
      ? [
          {
            label: "Awaiting Capture",
            value: formatNumber(counts.awaitingCapture),
            sub: "Authorized payments to capture",
            icon: Clock,
            tone: "warning" as const,
          },
        ]
      : []),
    {
      label: t("console.ext.overview.totalOrders"),
      value: formatNumber(counts.all),
      sub: `${formatNumber(counts.fulfilled)} completed`,
      icon: ShoppingBag,
    },
    {
      label: t("console.ext.overview.grossRevenue"),
      value: formatMoney(counts.grossCents),
      sub: "Recorded order total",
      icon: DollarSign,
    },
  ];

  const queueTabs = [
    {
      id: "unfulfilled",
      label: "Needs Action",
      count: counts.unfulfilled,
      tone: counts.unfulfilled > 0 ? ("warning" as const) : undefined,
    },
    { id: "all", label: t("common.all"), count: counts.all },
    ...(counts.localOps > 0
      ? [
          {
            id: "local",
            label: "Local Pickup & Delivery",
            count: counts.localOps,
            tone: activeArrivalByOrderId.size > 0 ? ("warning" as const) : undefined,
          },
        ]
      : []),
    { id: "fulfilled", label: t("console.ext.common.completed"), count: counts.fulfilled },
    { id: "closed", label: "Closed", count: counts.closed },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("console.page.orders")}
        description={orderDirective}
        badge={<Badge tone="neutral">{formatNumber(orders.length)}</Badge>}
        actions={
          <>
            {unfulfilledLocalIds.length > 0 && (
              <Link
                to={`${ROUTES.consoleDeliveryRoutes}?orders=${encodeURIComponent(unfulfilledLocalIds.join(","))}`}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/10 px-3 text-xs font-semibold text-primary hover:bg-primary/15 sm:min-h-0 sm:h-8"
              >
                <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                Optimize {unfulfilledLocalIds.length} Local Order
                {unfulfilledLocalIds.length === 1 ? "" : "s"}
              </Link>
            )}
            {orders.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                className="min-h-[40px] sm:min-h-0"
                onClick={() => {
                  const unfulfilledList = orders.filter((o) => {
                    const st = o.status.toLowerCase();
                    const ful = o.fulfillment_status.toLowerCase();
                    return ful !== "fulfilled" && st !== "cancelled" && st !== "refunded";
                  });
                  const target = unfulfilledList.length > 0 ? unfulfilledList : filtered;
                  const csv = buildPirateShipOrdersCsv(target, customerMap);
                  const datePart = new Date().toISOString().slice(0, 10);
                  downloadCsvFile(`pirateship-orders-${activeSlug}-${datePart}.csv`, csv);
                }}
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {t("console.ext.common.export")}
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              className="min-h-[40px] sm:min-h-0"
              onClick={() => void load(true)}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {t("console.ext.common.refresh")}
            </Button>
          </>
        }
      />

      {counts.localOps > 0 && <KitchenPacingBar activeSlug={activeSlug} />}

      <CurbsideArrivalQueue
        arrivals={arrivals}
        onAcknowledge={handleAcknowledgeArrival}
        onHandOff={handleHandOffArrival}
      />

      {orders.length > 0 && <MetricStrip items={metricItems} />}

      {orders.length > 0 && (
        <div className="space-y-3">
          <StatusViewTabs
            ariaLabel="Order queue views"
            value={statusFilter}
            onChange={setStatusView}
            className="flex-nowrap overflow-x-auto [scrollbar-width:none] sm:flex-wrap [&>button]:shrink-0 [&>button]:min-h-[40px] sm:[&>button]:min-h-0"
            items={queueTabs}
          />

          <FilterToolbar
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder="Filter by order ID, buyer, SKU, or item…"
            searchAriaLabel="Search orders"
            totalCount={orders.length}
            filteredCount={filtered.length}
            hasActiveFilters={hasFilters}
            className="[&_input]:text-base sm:[&_input]:text-sm [&_input]:h-11 sm:[&_input]:h-9"
            onResetFilters={() => {
              setSearch("");
              setStatusView("all");
            }}
          />
        </div>
      )}

      {orders.length === 0 ? (
        <EmptyState
          title="No orders recorded yet"
          description="Orders placed via your customer storefront will appear here automatically."
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={t("console.ext.common.noResults")}
          description="Try clearing your search query or switching back to All orders."
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSearch("");
                setStatusView("all");
              }}
            >
              {t("console.ext.common.clearFilters")}
            </Button>
          }
        />
      ) : (
        <DataTable
          rows={filtered}
          rowKey={(o) => o.order_id}
          pageSize={20}
          caption="Store orders"
          onRowClick={(o) => navigate(ROUTES.consoleOrderDetail(o.order_id))}
          mobileCardRender={(o) => (
            <OrderMobileCard order={o} customer={customerMap.get(o.customer_id)} />
          )}
          columns={[
            {
              key: "id",
              header: t("store.account.orderId"),
              sortable: true,
              sortValue: (o) => o.created_at,
              render: (o) => (
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Link
                      to={ROUTES.consoleOrderDetail(o.order_id)}
                      onClick={(e) => e.stopPropagation()}
                      className="font-mono text-xs font-semibold text-primary hover:underline"
                    >
                      {o.order_id}
                    </Link>
                    {(o.delivery_method === "local_pickup" || activeArrivalByOrderId.has(o.order_id)) && (
                      <span className="rounded border border-primary/30 bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-primary">
                        {formatPickupCode(o.order_id)}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    {formatDate(o.created_at)}
                  </div>
                </div>
              ),
            },
            {
              key: "customer",
              header: t("console.nav.customers"),
              render: (o) => {
                const cust = customerMap.get(o.customer_id);
                return cust ? (
                  <Link
                    to={ROUTES.consoleCustomerDetail(cust.customer_id)}
                    onClick={(e) => e.stopPropagation()}
                    className="text-xs hover:text-primary hover:underline"
                  >
                    <div className="font-medium text-foreground">{cust.name}</div>
                    <div className="text-[11px] text-muted-foreground">{cust.email}</div>
                  </Link>
                ) : (
                  <span className="font-mono text-xs text-muted-foreground">{o.customer_id}</span>
                );
              },
            },
            {
              key: "items",
              header: "Items",
              render: (o) => (
                <span className="text-xs text-muted-foreground">
                  {o.items.reduce((s, i) => s + i.quantity, 0)} item(s)
                </span>
              ),
            },
            {
              key: "payment",
              header: "Payment",
              sortable: true,
              sortValue: (o) => o.payment_status,
              render: (o) => (
                <Badge tone={statusTone(o.payment_status)}>
                  {formatStatusLabel(o.payment_status)}
                </Badge>
              ),
            },
            {
              key: "fulfillment",
              header: t("console.ext.orders.fulfillment"),
              sortable: true,
              sortValue: (o) => o.fulfillment_status,
              render: (o) => (
                <div className="flex flex-wrap items-center gap-1">
                  <Badge tone={statusTone(o.fulfillment_status)}>
                    {formatStatusLabel(o.fulfillment_status)}
                  </Badge>
                  {o.delivery_method === "local_courier_uber" && (
                    <Badge tone="primary">Courier</Badge>
                  )}
                  {o.delivery_method === "local_delivery_self" && (
                    <Badge tone="success">Own Fleet</Badge>
                  )}
                  {o.delivery_method === "local_pickup" && (
                    <Badge tone="warning">Pickup</Badge>
                  )}
                  {activeArrivalByOrderId.has(o.order_id) && (
                    <Badge tone="destructive">I&apos;m Here!</Badge>
                  )}
                </div>
              ),
            },
            {
              key: "total",
              header: t("store.order.total"),
              align: "right",
              sortable: true,
              sortValue: (o) => o.total_cents,
              render: (o) => (
                <span className="font-medium">{formatMoney(o.total_cents, o.currency)}</span>
              ),
            },
          ]}
        />
      )}
    </div>
  );
}
