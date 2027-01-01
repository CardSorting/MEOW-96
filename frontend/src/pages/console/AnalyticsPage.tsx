// [LAYER: UI]
import { useI18n } from "@/i18n/context";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  BarChart3,
  DollarSign,
  Download,
  MousePointerClick,
  RefreshCw,
  ShoppingBag,
  TrendingUp,
  Users,
} from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { getOpsOverview, getStoreAnalytics, parseStorefrontConfig, peekOpsOverview } from "@/api/console";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { KpiGridSkeleton } from "@/components/ui/Skeleton";
import { ErrorState } from "@/components/ui/StateViews";
import {
  aggregateCategoryRevenue,
  aggregateDailyRevenue,
  aggregateTopProducts,
  buildOrdersCsv,
  filterOrdersByWindow,
  type AnalyticsWindow,
} from "@/lib/analytics-helpers";
import { useAuth } from "@/lib/auth-context";
import { ROUTES } from "@/lib/routes";
import type { CmsSiteAnalyticsRecord, OpsOverviewSnapshot } from "@/types/galx";
import { NoStoreState } from "./NoStoreState";

const WINDOWS: { id: AnalyticsWindow; label: string }[] = [
  { id: "7d", label: "7D" },
  { id: "30d", label: "30D" },
  { id: "90d", label: "90D" },
  { id: "all", label: "All Time" },
];

export function AnalyticsPage() {
  const { activeStore, activeSlug } = useAuth();
  const { t, formatMoney, formatNumber } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawRange = (searchParams.get("range") ?? "30d").toLowerCase();
  const windowRange: AnalyticsWindow =
    rawRange === "7d" || rawRange === "30d" || rawRange === "90d" || rawRange === "all"
      ? rawRange
      : "30d";
  const [hoveredRevIdx, setHoveredRevIdx] = useState<number | null>(null);
  const [hoveredVisitIdx, setHoveredVisitIdx] = useState<number | null>(null);
  const [overview, setOverview] = useState<OpsOverviewSnapshot | null>(() =>
    activeSlug ? peekOpsOverview(activeSlug) : null,
  );
  const [siteAnalytics, setSiteAnalytics] = useState<CmsSiteAnalyticsRecord | null>(null);
  const [loading, setLoading] = useState(() => !(activeSlug && peekOpsOverview(activeSlug)));
  const [error, setError] = useState<string | null>(null);

  function setWindowRange(next: AnalyticsWindow) {
    const nextParams = new URLSearchParams(searchParams);
    if (next === "30d") {
      nextParams.delete("range");
    } else {
      nextParams.set("range", next);
    }
    setSearchParams(nextParams, { replace: true });
    setHoveredRevIdx(null);
    setHoveredVisitIdx(null);
  }

  const load = useCallback(
    async (force = false) => {
      if (!activeStore || !activeSlug) return;
      if (force || !peekOpsOverview(activeSlug)) {
        setLoading(true);
      }
      setError(null);
      try {
        const [ov, sa] = await Promise.all([
          getOpsOverview(activeSlug, force),
          getStoreAnalytics(activeStore.app_id, force).catch(() => null),
        ]);
        setOverview(ov);
        setSiteAnalytics(sa);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load analytics");
      } finally {
        setLoading(false);
      }
    },
    [activeStore, activeSlug],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const allOrders = overview?.orders ?? [];
  const products = overview?.products ?? [];
  const customers = overview?.customers ?? [];
  const inventory = overview?.inventory ?? [];
  const tickets = overview?.tickets ?? [];

  const filteredOrders = useMemo(
    () => filterOrdersByWindow(allOrders, windowRange),
    [allOrders, windowRange],
  );

  const grossCents = useMemo(
    () => filteredOrders.reduce((s, o) => s + (o.total_cents || 0), 0),
    [filteredOrders],
  );
  const refundedCents = useMemo(
    () => filteredOrders.reduce((s, o) => s + (o.refunded_cents || 0), 0),
    [filteredOrders],
  );
  const netCents = Math.max(0, grossCents - refundedCents);
  const aovCents =
    filteredOrders.length > 0 ? Math.round(grossCents / filteredOrders.length) : 0;

  const repeatCustomers = useMemo(
    () => customers.filter((c) => c.orders_count > 1).length,
    [customers],
  );
  const repeatRate =
    customers.length > 0 ? Math.round((repeatCustomers / customers.length) * 100) : 0;

  const dailyRevenue = useMemo(
    () => aggregateDailyRevenue(filteredOrders),
    [filteredOrders],
  );
  const storeCurrency = useMemo(
    () => parseStorefrontConfig(activeStore ?? null).currency || allOrders[0]?.currency || "USD",
    [activeStore, allOrders],
  );
  const maxBars = windowRange === "7d" ? 7 : 30;
  const visibleRev = useMemo(() => dailyRevenue.slice(-maxBars), [dailyRevenue, maxBars]);
  const maxVisibleRev = useMemo(
    () => Math.max(1, ...visibleRev.map((d) => d.revenueCents)),
    [visibleRev],
  );

  const topProducts = useMemo(
    () => aggregateTopProducts(filteredOrders),
    [filteredOrders],
  );
  const categoryBreakdown = useMemo(
    () => aggregateCategoryRevenue(filteredOrders, products),
    [filteredOrders, products],
  );

  const dailyVisits = siteAnalytics?.daily_visits ?? [];
  const visibleVisits = useMemo(() => dailyVisits.slice(-maxBars), [dailyVisits, maxBars]);
  const maxVisibleVisits = useMemo(
    () => Math.max(1, ...visibleVisits.map((v) => v.visits)),
    [visibleVisits],
  );

  const topReferrers = useMemo(
    () =>
      Object.entries(siteAnalytics?.referrer_counts ?? {})
        .sort(([, a], [, b]) => b - a)
        .slice(0, 6),
    [siteAnalytics],
  );
  const topPages = useMemo(
    () =>
      Object.entries(siteAnalytics?.page_views ?? {})
        .sort(([, a], [, b]) => b - a)
        .slice(0, 6),
    [siteAnalytics],
  );
  const unfulfilledCount = useMemo(
    () =>
      filteredOrders.filter(
        (o) =>
          o.fulfillment_status.toLowerCase() !== "fulfilled" &&
          o.status.toLowerCase() !== "cancelled" &&
          o.status.toLowerCase() !== "refunded",
      ).length,
    [filteredOrders],
  );
  const openTicketsCount = useMemo(
    () =>
      tickets.filter((t) => {
        const s = t.status.toLowerCase();
        return s !== "resolved" && s !== "closed";
      }).length,
    [tickets],
  );
  const lowStockCount = useMemo(
    () => inventory.filter((i) => i.available <= i.reorder_point).length,
    [inventory],
  );

  function handleExportCsv() {
    const csv = buildOrdersCsv(filteredOrders);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeSlug || "store"}-orders-${windowRange}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!activeStore) {
    return (
      <NoStoreState description="Select a store to view revenue, product performance, and traffic analytics." />
    );
  }

  if (loading && !overview) {
    return (
      <div className="space-y-6">
        <PageHeader
          title={t("console.page.analytics")}
          description={t("console.ext.analytics.subtitle")}
        />
        <KpiGridSkeleton count={4} label={t("common.loading")} />
      </div>
    );
  }
  if (error) return <ErrorState message={error} onRetry={() => void load(true)} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("console.page.analytics")}
        description={t("console.ext.analytics.subtitle")}
        actions={
          <>
            <div
              role="group"
              aria-label="Date range for order metrics"
              className="flex max-w-full overflow-x-auto [scrollbar-width:none] rounded-lg border border-border bg-card p-0.5 text-xs"
            >
              {WINDOWS.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  aria-pressed={windowRange === w.id}
                  onClick={() => setWindowRange(w.id)}
                  className={`min-h-[36px] shrink-0 rounded-md px-2.5 py-1 font-medium cursor-pointer sm:min-h-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    windowRange === w.id
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {w.label}
                </button>
              ))}
            </div>

            <Button
              variant="outline"
              size="sm"
              className="min-h-[40px] sm:min-h-0"
              onClick={handleExportCsv}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {t("console.ext.common.export")}
            </Button>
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

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 sm:gap-4 lg:grid-cols-4">
        <Card>
          <CardBody className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-medium text-muted-foreground">{t("console.ext.overview.grossRevenue")}</div>
              <div className="mt-1.5 truncate text-xl font-bold tracking-tight tabular-nums sm:text-2xl">
                {formatMoney(netCents, storeCurrency)}
              </div>
              <div className="mt-1 text-[11px] text-muted-foreground">
                Gross {formatMoney(grossCents, storeCurrency)} · Refunds{" "}
                {formatMoney(refundedCents, storeCurrency)}
              </div>
            </div>
            <div className="shrink-0 rounded-lg bg-accent p-2 text-accent-foreground">
              <DollarSign className="h-4 w-4" aria-hidden="true" />
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-medium text-muted-foreground">{t("console.ext.overview.totalOrders")}</div>
              <div className="mt-1.5 truncate text-xl font-bold tracking-tight tabular-nums sm:text-2xl">
                {formatNumber(filteredOrders.length)}
              </div>
              <div className="mt-1 text-[11px] text-muted-foreground">
                {t("console.ext.overview.avgOrderValue")}: {formatMoney(aovCents, storeCurrency)}
              </div>
            </div>
            <div className="shrink-0 rounded-lg bg-accent p-2 text-accent-foreground">
              <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <span>Storefront Visits</span>
                <span className="rounded bg-muted px-1.5 py-0.5 text-[10px]">All-time</span>
              </div>
              <div className="mt-1.5 truncate text-xl font-bold tracking-tight tabular-nums sm:text-2xl">
                {formatNumber(siteAnalytics?.total_visits ?? 0)}
              </div>
              <div className="mt-1 text-[11px] text-muted-foreground">
                {formatNumber(siteAnalytics?.unique_visitors ?? 0)} unique · {formatNumber(siteAnalytics?.bio_visits ?? 0)} bio
              </div>
            </div>
            <div className="shrink-0 rounded-lg bg-accent p-2 text-accent-foreground">
              <Activity className="h-4 w-4" aria-hidden="true" />
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <span>{t("console.ext.analytics.conversionRate")}</span>
                <span className="rounded bg-muted px-1.5 py-0.5 text-[10px]">All-time</span>
              </div>
              <div className="mt-1.5 truncate text-xl font-bold tracking-tight tabular-nums sm:text-2xl">
                {formatNumber(repeatRate)}%
              </div>
              <div className="mt-1 text-[11px] text-muted-foreground">
                {formatNumber(repeatCustomers)} of {formatNumber(customers.length)} customer(s)
              </div>
            </div>
            <div className="shrink-0 rounded-lg bg-accent p-2 text-accent-foreground">
              <Users className="h-4 w-4" aria-hidden="true" />
            </div>
          </CardBody>
        </Card>
      </div>

      {/* Charts Row */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Revenue Over Time"
            description="Daily gross sales from orders in the selected window."
            actions={<TrendingUp className="h-4 w-4 text-primary" aria-hidden="true" />}
          />
          <CardBody>
            {dailyRevenue.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted-foreground">
                No order revenue recorded in this time window.
              </div>
            ) : (
              <div className="space-y-2">
                {(() => {
                  const activeRev =
                    hoveredRevIdx !== null && visibleRev[hoveredRevIdx]
                      ? visibleRev[hoveredRevIdx]
                      : visibleRev[visibleRev.length - 1];
                  return (
                    <>
                      <div className="flex items-center justify-between rounded-lg bg-muted/35 px-3 py-1.5 text-xs">
                        <span className="font-mono text-muted-foreground">{activeRev.date}</span>
                        <span className="font-semibold text-foreground">
                          {formatMoney(activeRev.revenueCents, storeCurrency)} · {formatNumber(activeRev.orders)}{" "}
                          order(s)
                        </span>
                      </div>
                      <div className="flex h-40 items-end gap-1 border-b border-border pb-2 sm:gap-2">
                        {visibleRev.map((d, idx) => {
                          const pct = Math.max(8, Math.round((d.revenueCents / maxVisibleRev) * 100));
                          const isSelected = idx === hoveredRevIdx;
                          return (
                            <button
                              key={d.date}
                              type="button"
                              aria-label={`${d.date}: ${formatMoney(d.revenueCents, storeCurrency)} (${d.orders} orders)`}
                              onClick={() => setHoveredRevIdx(idx)}
                              onMouseEnter={() => setHoveredRevIdx(idx)}
                              onFocus={() => setHoveredRevIdx(idx)}
                              onMouseLeave={() => setHoveredRevIdx(null)}
                              onBlur={() => setHoveredRevIdx(null)}
                              className="group flex h-full flex-1 flex-col items-center justify-end gap-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                            >
                              <div
                                style={{ height: `${pct}%` }}
                                className={`w-full max-w-[32px] rounded-t-md transition-colors ${
                                  isSelected
                                    ? "bg-primary"
                                    : "bg-primary/75 group-hover:bg-primary"
                                }`}
                              />
                            </button>
                          );
                        })}
                      </div>
                      <div className="flex justify-between font-mono text-[10px] text-muted-foreground">
                        <span>{visibleRev[0]?.date}</span>
                        <span>{visibleRev[visibleRev.length - 1]?.date}</span>
                      </div>
                    </>
                  );
                })()}
              </div>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Traffic &amp; Link-in-Bio Clicks"
            description={`${siteAnalytics?.total_link_clicks ?? 0} total link click(s) recorded.`}
            actions={<MousePointerClick className="h-4 w-4 text-primary" aria-hidden="true" />}
          />
          <CardBody>
            {dailyVisits.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted-foreground">
                Traffic buckets appear automatically as shoppers visit your published storefront or bio page.
              </div>
            ) : (
              <div className="space-y-2">
                {(() => {
                  const activeVisit =
                    hoveredVisitIdx !== null && visibleVisits[hoveredVisitIdx]
                      ? visibleVisits[hoveredVisitIdx]
                      : visibleVisits[visibleVisits.length - 1];
                  return (
                    <>
                      <div className="flex items-center justify-between rounded-lg bg-muted/35 px-3 py-1.5 text-xs">
                        <span className="font-mono text-muted-foreground">{activeVisit.date}</span>
                        <span className="font-semibold text-foreground">
                          {activeVisit.visits} storefront visit(s)
                        </span>
                      </div>
                      <div className="flex h-40 items-end gap-1 border-b border-border pb-2 sm:gap-2">
                        {visibleVisits.map((v, idx) => {
                          const pct = Math.max(8, Math.round((v.visits / maxVisibleVisits) * 100));
                          const isSelected = idx === hoveredVisitIdx;
                          return (
                            <button
                              key={v.date}
                              type="button"
                              aria-label={`${v.date}: ${v.visits} visits`}
                              onClick={() => setHoveredVisitIdx(idx)}
                              onMouseEnter={() => setHoveredVisitIdx(idx)}
                              onFocus={() => setHoveredVisitIdx(idx)}
                              onMouseLeave={() => setHoveredVisitIdx(null)}
                              onBlur={() => setHoveredVisitIdx(null)}
                              className="group flex h-full flex-1 flex-col items-center justify-end rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                            >
                              <div
                                style={{ height: `${pct}%` }}
                                className={`w-full max-w-[32px] rounded-t-md transition-colors ${
                                  isSelected
                                    ? "bg-primary"
                                    : "bg-primary/50 group-hover:bg-primary/80"
                                }`}
                              />
                            </button>
                          );
                        })}
                      </div>
                      <div className="flex justify-between font-mono text-[10px] text-muted-foreground">
                        <span>{visibleVisits[0]?.date}</span>
                        <span>{visibleVisits[visibleVisits.length - 1]?.date}</span>
                      </div>
                    </>
                  );
                })()}
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Product & Collection Breakdown + Operational Health */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader
            title={t("console.ext.analytics.topProducts")}
            actions={<BarChart3 className="h-4 w-4 text-primary" aria-hidden="true" />}
          />
          <CardBody className="divide-y divide-border p-0">
            {topProducts.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground">
                No product sales in this period.
              </div>
            ) : (
              topProducts.slice(0, 6).map((p) => (
                <div key={p.productId} className="flex items-center justify-between px-5 py-3 text-xs">
                  <div className="min-w-0 pr-3">
                    <div className="truncate font-medium text-foreground">{p.title}</div>
                    <div className="font-mono text-[11px] text-muted-foreground">
                      {formatNumber(p.unitsSold)} sold
                    </div>
                  </div>
                  <span className="shrink-0 font-semibold">
                    {formatMoney(p.revenueCents, storeCurrency)}
                  </span>
                </div>
              ))
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title={t("console.nav.collections")} />
          <CardBody className="divide-y divide-border p-0">
            {categoryBreakdown.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground">
                No collection sales in this period.
              </div>
            ) : (
              categoryBreakdown.slice(0, 6).map((c) => (
                <div key={c.category} className="flex items-center justify-between px-5 py-3 text-xs">
                  <div>
                    <div className="font-medium text-foreground">{c.category}</div>
                    <div className="text-[11px] text-muted-foreground">{formatNumber(c.units)} unit(s)</div>
                  </div>
                  <span className="font-semibold">
                    {formatMoney(c.revenueCents, storeCurrency)}
                  </span>
                </div>
              ))
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Operational Health" />
          <CardBody className="divide-y divide-border p-0 text-xs">
            <Link
              to={`${ROUTES.consoleOrders}?status=unfulfilled`}
              className="flex min-h-[44px] items-center justify-between gap-2 px-4 py-3 transition-colors hover:bg-muted/40 sm:px-5"
            >
              <span>Unfulfilled Orders</span>
              <Badge tone={unfulfilledCount > 0 ? "warning" : "success"}>
                {unfulfilledCount}
              </Badge>
            </Link>
            <Link
              to={`${ROUTES.consoleSupport}?status=open`}
              className="flex min-h-[44px] items-center justify-between gap-2 px-4 py-3 transition-colors hover:bg-muted/40 sm:px-5"
            >
              <span>Open Support Tickets</span>
              <Badge tone={openTicketsCount > 0 ? "warning" : "success"}>
                {openTicketsCount}
              </Badge>
            </Link>
            <Link
              to={`${ROUTES.consoleProducts}?filter=low_stock`}
              className="flex min-h-[44px] items-center justify-between gap-2 px-4 py-3 transition-colors hover:bg-muted/40 sm:px-5"
            >
              <span>Low Stock SKUs</span>
              <Badge tone={lowStockCount > 0 ? "destructive" : "success"}>
                {lowStockCount}
              </Badge>
            </Link>
          </CardBody>
        </Card>
      </div>

      {/* Referrers & Page Views */}
      {(topReferrers.length > 0 || topPages.length > 0) && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader title="Top Referrers" />
            <CardBody className="divide-y divide-border p-0 text-xs">
              {topReferrers.map(([ref, count]) => (
                <div key={ref} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                  <span className="min-w-0 truncate font-mono">{ref}</span>
                  <span className="shrink-0 font-semibold tabular-nums">{count}</span>
                </div>
              ))}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Top Storefront Pages" />
            <CardBody className="divide-y divide-border p-0 text-xs">
              {topPages.map(([page, views]) => (
                <div key={page} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                  <span className="min-w-0 truncate font-mono">{page}</span>
                  <span className="shrink-0 font-semibold tabular-nums">{views}</span>
                </div>
              ))}
            </CardBody>
          </Card>
        </div>
      )}
    </div>
  );
}
