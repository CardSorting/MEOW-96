// [LAYER: UI]
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Copy,
  DollarSign,
  Download,
  Plus,
  RefreshCw,
  Repeat,
  UserCheck,
  Users,
} from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { getOpsOverview, parseStorefrontConfig, peekOpsOverview } from "@/api/console";
import { Badge, formatStatusLabel } from "@/components/ui/Badge";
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
import { copyTextToClipboard } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import type { CmsCustomerRecord } from "@/types/galx";
import { CustomerMobileCard } from "./ConsoleMobileCards";
import { NoStoreState } from "./NoStoreState";

function segmentBadgeTone(segment?: string): "primary" | "success" | "warning" | "neutral" {
  const s = (segment || "standard").toLowerCase();
  if (s === "vip") return "primary";
  if (s === "repeat") return "success";
  if (s === "wholesale") return "warning";
  return "neutral";
}

function customerInitials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? "")
      .join("") || "C"
  );
}

function csvSafeCell(value: string | number): string {
  const raw = String(value ?? "");
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replaceAll('"', '""')}"`;
}

export function CustomersPage() {
  const { activeStore, activeSlug } = useAuth();
  const storeCurrency = useMemo(
    () => parseStorefrontConfig(activeStore ?? null).currency || "USD",
    [activeStore],
  );
  const { t, formatMoney, formatDate, formatNumber } = useI18n();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [customers, setCustomers] = useState<CmsCustomerRecord[]>(
    () => (activeSlug ? peekOpsOverview(activeSlug)?.customers : undefined) ?? [],
  );
  const [search, setSearch] = useState("");
  const segmentFilter = (searchParams.get("segment") || "all").toLowerCase();
  const [loading, setLoading] = useState(() =>
    Boolean(activeSlug) && !peekOpsOverview(activeSlug),
  );
  const [error, setError] = useState<string | null>(null);

  function setSegmentView(next: string) {
    const updated = new URLSearchParams(searchParams);
    if (next === "all") updated.delete("segment");
    else updated.set("segment", next);
    setSearchParams(updated, { replace: true });
  }

  const load = useCallback(async (force = false) => {
    if (!activeSlug) return;
    const cached = force ? null : peekOpsOverview(activeSlug);
    if (cached) {
      setCustomers(cached.customers ?? []);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      const overview = await getOpsOverview(activeSlug, force);
      setCustomers(overview.customers ?? []);
    } catch (err) {
      if (!cached) {
        setError(err instanceof Error ? err.message : "Failed to load customers");
      }
    } finally {
      setLoading(false);
    }
  }, [activeSlug]);

  useEffect(() => {
    void load();
  }, [load]);

  const stats = useMemo(() => {
    const repeat = customers.filter((c) => c.orders_count >= 2).length;
    const single = customers.filter((c) => c.orders_count <= 1).length;
    const highLtv = customers.filter((c) => (c.lifetime_value_cents || 0) >= 10_000).length;
    const combinedLtv = customers.reduce((sum, c) => sum + (c.lifetime_value_cents || 0), 0);
    const avgLtv = customers.length > 0 ? Math.round(combinedLtv / customers.length) : 0;
    return { repeat, single, highLtv, combinedLtv, avgLtv };
  }, [customers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return customers.filter((c) => {
      if (segmentFilter === "repeat" && c.orders_count < 2) return false;
      if (segmentFilter === "first_time" && c.orders_count >= 2) return false;
      if (segmentFilter === "high_ltv" && (c.lifetime_value_cents || 0) < 10_000) return false;
      if (
        segmentFilter !== "all" &&
        segmentFilter !== "repeat" &&
        segmentFilter !== "first_time" &&
        segmentFilter !== "high_ltv" &&
        (c.segment || "standard").toLowerCase() !== segmentFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        (c.phone || "").toLowerCase().includes(q) ||
        (c.segment || "").toLowerCase().includes(q)
      );
    });
  }, [customers, search, segmentFilter]);

  function handleExportCsv() {
    if (filtered.length === 0) return;
    const header = ["Customer ID", "Name", "Email", "Phone", "Segment", "Orders", "Lifetime Value", "Joined"];
    const lines = [
      header.map(csvSafeCell).join(","),
      ...filtered.map((c) =>
        [
          c.customer_id,
          c.name,
          c.email,
          c.phone || "",
          c.segment || "standard",
          c.orders_count,
          (c.lifetime_value_cents / 100).toFixed(2),
          c.created_at,
        ]
          .map(csvSafeCell)
          .join(","),
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${activeSlug || "store"}-customers.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast({ kind: "success", title: `Exported ${filtered.length} customer(s)` });
  }

  if (!activeSlug) {
    return <NoStoreState description="Select a store to view customer records." />;
  }

  if (loading && customers.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader
          title={t("console.page.customers")}
          description={t("console.ext.customers.subtitle")}
        />
        <TableSkeleton rows={5} columns={4} label={t("common.loading")} />
      </div>
    );
  }

  if (error) return <ErrorState message={error} onRetry={() => void load()} />;

  return (
    <div className="w-full space-y-6">
      <PageHeader
        title={t("console.page.customers")}
        description={t("console.ext.customers.subtitle")}
        badge={<Badge tone="neutral">{formatNumber(customers.length)}</Badge>}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="min-h-[40px] sm:min-h-0"
              onClick={() => void load(true)}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {t("console.ext.common.refresh")}
            </Button>
            {filtered.length > 0 && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="min-h-[40px] sm:min-h-0"
                onClick={handleExportCsv}
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {t("console.ext.common.export")}
              </Button>
            )}
            <Link
              to={ROUTES.consoleCustomerNew}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-90 sm:min-h-0 sm:h-8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {t("console.ext.customers.addCustomer")}
            </Link>
          </div>
        }
      />

      {customers.length > 0 && (
        <MetricStrip
          items={[
            {
              label: t("console.nav.customers"),
              value: formatNumber(customers.length),
              sub: "Storefront CRM profiles",
              icon: Users,
            },
            {
              label: "Repeat Buyers",
              value: formatNumber(stats.repeat),
              sub: "2+ completed orders",
              icon: Repeat,
              tone: stats.repeat > 0 ? "success" : "default",
            },
            {
              label: t("console.ext.customers.lifetimeSpend"),
              value: formatMoney(stats.combinedLtv, storeCurrency),
              sub: "Lifetime customer spend",
              icon: DollarSign,
            },
            {
              label: t("console.ext.overview.avgOrderValue"),
              value: formatMoney(stats.avgLtv, storeCurrency),
              sub: "Per customer profile",
              icon: UserCheck,
            },
          ]}
        />
      )}

      {customers.length > 0 && (
        <div className="space-y-3">
          <StatusViewTabs
            ariaLabel="Customer segments"
            value={segmentFilter}
            onChange={setSegmentView}
            className="flex-nowrap overflow-x-auto [scrollbar-width:none] sm:flex-wrap [&>button]:shrink-0 [&>button]:min-h-[40px] sm:[&>button]:min-h-0"
            items={[
              { id: "all", label: t("common.all"), count: customers.length },
              { id: "repeat", label: "Repeat Buyers (2+)", count: stats.repeat, tone: "success" },
              { id: "high_ltv", label: "High LTV", count: stats.highLtv, tone: "warning" },
              { id: "first_time", label: "First-Time / Leads", count: stats.single },
            ]}
          />
          <FilterToolbar
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder="Filter by name, email, phone, or segment…"
            searchAriaLabel="Search customers"
            totalCount={customers.length}
            filteredCount={filtered.length}
            hasActiveFilters={Boolean(search.trim()) || segmentFilter !== "all"}
            className="[&_input]:text-base sm:[&_input]:text-sm [&_input]:h-11 sm:[&_input]:h-9"
            onResetFilters={() => {
              setSearch("");
              setSegmentView("all");
            }}
          />
        </div>
      )}

      {customers.length === 0 ? (
        <EmptyState
          title="No customers yet"
          description="Customers appear automatically when they register or place an order on your storefront."
          action={
            <Link
              to={ROUTES.consoleCustomerNew}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {t("console.ext.customers.addCustomer")}
            </Link>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={t("console.ext.common.noResults")}
          description="Try clearing your search filter."
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSearch("");
                setSegmentView("all");
              }}
            >
              {t("console.ext.common.clearFilters")}
            </Button>
          }
        />
      ) : (
        <DataTable
          rows={filtered}
          rowKey={(c) => c.customer_id}
          pageSize={20}
          caption="Store customer directory"
          onRowClick={(c) => navigate(ROUTES.consoleCustomerDetail(c.customer_id))}
          mobileCardRender={(c) => (
            <CustomerMobileCard
              customer={c}
              initials={customerInitials(c.name)}
              badgeTone={segmentBadgeTone(c.segment)}
              storeCurrency={storeCurrency}
              onCopyEmail={(email) => {
                void copyTextToClipboard(email);
                toast({ kind: "success", title: "Email copied" });
              }}
            />
          )}
          columns={[
            {
              key: "name",
              header: t("console.ext.common.name"),
              sortable: true,
              sortValue: (c) => c.name,
              render: (c) => (
                <div className="flex items-center gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-primary/20 bg-primary/10 text-[11px] font-bold text-primary">
                    {customerInitials(c.name)}
                  </div>
                  <div className="min-w-0">
                    <Link
                      to={ROUTES.consoleCustomerDetail(c.customer_id)}
                      onClick={(e) => e.stopPropagation()}
                      className="font-medium text-foreground hover:text-primary hover:underline"
                    >
                      {c.name}
                    </Link>
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <span className="truncate">{c.email}</span>
                      <button
                        type="button"
                        aria-label={`Copy email for ${c.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          void copyTextToClipboard(c.email);
                          toast({ kind: "success", title: "Email copied" });
                        }}
                        className="rounded p-0.5 text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        <Copy className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              ),
            },
            {
              key: "segment",
              header: "Segment",
              sortable: true,
              sortValue: (c) => c.segment || "standard",
              render: (c) => (
                <Badge tone={segmentBadgeTone(c.segment)}>
                  {formatStatusLabel(c.segment || "standard")}
                </Badge>
              ),
            },
            {
              key: "joined",
              header: t("console.ext.common.created"),
              sortable: true,
              sortValue: (c) => c.created_at,
              render: (c) => (
                <span className="text-xs text-muted-foreground">
                  {formatDate(c.created_at)}
                </span>
              ),
            },
            {
              key: "orders",
              header: t("console.nav.orders"),
              align: "right",
              sortable: true,
              sortValue: (c) => c.orders_count,
              render: (c) => <span>{formatNumber(c.orders_count)}</span>,
            },
            {
              key: "ltv",
              header: t("console.ext.customers.lifetimeSpend"),
              align: "right",
              sortable: true,
              sortValue: (c) => c.lifetime_value_cents,
              render: (c) => (
                <span className="font-medium">
                  {formatMoney(c.lifetime_value_cents, storeCurrency)}
                </span>
              ),
            },
          ]}
        />
      )}
    </div>
  );
}
