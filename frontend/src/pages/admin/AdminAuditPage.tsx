// [LAYER: UI]
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import {
  getAdminEconomicContainment,
  getAdminModerationStats,
  getAdminSecurityTelemetry,
  listAdminAudit,
  listIsolationEvents,
} from "@/api/admin";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { DataTable } from "@/components/ui/DataTable";
import { FilterToolbar } from "@/components/ui/FilterToolbar";
import { Select } from "@/components/ui/Input";
import { PageHeader } from "@/components/ui/PageHeader";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { ErrorState } from "@/components/ui/StateViews";
import { useI18n } from "@/i18n/context";
import { formatDateTime } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import { useAsyncSequence } from "@/lib/use-async-sequence";
import { AdminSecurityTelemetryPanel } from "@/pages/admin/AdminSecurityTelemetryPanel";
import type {
  AdminAuditEventRecord,
  AdminSecurityTelemetryResponse,
  EconomicContainmentSnapshot,
  IsolationEventRecord,
} from "@/types/galx";

export function AdminAuditPage() {
  const { t } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab: "audit" | "telemetry" =
    searchParams.get("tab") === "telemetry" ? "telemetry" : "audit";
  const asyncSeq = useAsyncSequence();
  const [audit, setAudit] = useState<AdminAuditEventRecord[]>([]);
  const [events, setEvents] = useState<IsolationEventRecord[]>([]);
  const [telemetry, setTelemetry] = useState<AdminSecurityTelemetryResponse | null>(null);
  const [economics, setEconomics] = useState<EconomicContainmentSnapshot | null>(null);
  const [moderationStats, setModerationStats] = useState<
    import("@/types/admin").ListingModerationStatsSnapshot | null
  >(null);
  const [search, setSearch] = useState("");
  const [outcomeFilter, setOutcomeFilter] = useState("all");
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const selectTab = useCallback(
    (tab: "audit" | "telemetry") => {
      setSearchParams(tab === "telemetry" ? { tab: "telemetry" } : {}, { replace: true });
    },
    [setSearchParams],
  );

  const load = useCallback(async () => {
    const seq = asyncSeq.next();
    setLoading(true);
    setError(null);
    try {
      const [a, ev, sec, econ, modStats] = await Promise.all([
        listAdminAudit({ limit: 150 }),
        listIsolationEvents().catch(() => []),
        getAdminSecurityTelemetry({ limit: 150 }).catch(() => null),
        getAdminEconomicContainment().catch(() => null),
        getAdminModerationStats().catch(() => null),
      ]);
      if (!asyncSeq.isCurrent(seq)) return;
      setAudit(a);
      setEvents(ev);
      setTelemetry(sec);
      setEconomics(econ);
      setModerationStats(modStats);
      setHasLoaded(true);
    } catch (err) {
      if (!asyncSeq.isCurrent(seq)) return;
      setError(err instanceof Error ? err.message : "Failed to load audit logs");
    } finally {
      if (asyncSeq.isCurrent(seq)) {
        setLoading(false);
      }
    }
  }, [asyncSeq]);

  useEffect(() => {
    void load();
    return () => {
      asyncSeq.invalidate();
    };
  }, [load, asyncSeq]);

  const filteredAudit = useMemo(() => {
    const q = search.trim().toLowerCase();
    return audit.filter((r) => {
      if (q) {
        const hit =
          r.action.toLowerCase().includes(q) ||
          r.tenant_id.toLowerCase().includes(q) ||
          (r.actor_account_id ?? "").toLowerCase().includes(q) ||
          r.actor_role_id.toLowerCase().includes(q) ||
          (r.target_id ?? "").toLowerCase().includes(q) ||
          r.target_type.toLowerCase().includes(q) ||
          (r.reason ?? "").toLowerCase().includes(q);
        if (!hit) return false;
      }
      if (outcomeFilter !== "all" && r.outcome.toLowerCase() !== outcomeFilter) {
        return false;
      }
      return true;
    });
  }, [audit, search, outcomeFilter]);

  if (loading && !hasLoaded) {
    return (
      <div className="space-y-6">
        <PageHeader
          title={t("admin.page.audit")}
          description={t("admin.ext.audit.desc")}
        />
        <TableSkeleton rows={6} columns={6} />
      </div>
    );
  }
  if (error && !hasLoaded) return <ErrorState message={error} onRetry={() => void load()} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("admin.page.audit")}
        description={t("admin.ext.audit.desc")}
        actions={
          <>
            <Link
              to={ROUTES.adminTenants}
              className="inline-flex items-center rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted"
            >
              {t("admin.nav.tenants")}
            </Link>
            <Link
              to={ROUTES.adminUsers}
              className="inline-flex items-center rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted"
            >
              {t("admin.nav.users")}
            </Link>
            <Link
              to={ROUTES.adminCompliance}
              className="inline-flex items-center rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted"
            >
              {t("admin.nav.compliance")}
            </Link>
            <Button size="sm" variant="outline" onClick={() => void load()} loading={loading}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {t("console.ext.common.refresh")}
            </Button>
          </>
        }
      />

      <div
        role="tablist"
        aria-label={t("admin.page.audit")}
        className="inline-flex rounded-lg border border-border bg-muted p-0.5 text-xs"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "audit"}
          onClick={() => selectTab("audit")}
          className={`rounded-md px-3 py-1.5 font-medium cursor-pointer ${
            activeTab === "audit"
              ? "bg-card text-foreground shadow-2xs"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {t("admin.ext.audit.tabAudit", { count: audit.length })}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "telemetry"}
          onClick={() => selectTab("telemetry")}
          className={`rounded-md px-3 py-1.5 font-medium cursor-pointer ${
            activeTab === "telemetry"
              ? "bg-card text-foreground shadow-2xs"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {t("admin.ext.audit.tabTelemetry", { count: telemetry?.events.length ?? 0 })}
        </button>
      </div>

      {activeTab === "telemetry" ? (
        <AdminSecurityTelemetryPanel
          telemetry={telemetry}
          economics={economics}
          moderationStats={moderationStats}
          onEconomicsUpdated={setEconomics}
        />
      ) : (
        <>
          <FilterToolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder={t("common.search")}
        searchAriaLabel={t("common.search")}
        totalCount={audit.length}
        filteredCount={filteredAudit.length}
        hasActiveFilters={Boolean(search || outcomeFilter !== "all")}
        onResetFilters={() => {
          setSearch("");
          setOutcomeFilter("all");
        }}
      >
        <Select
          aria-label={t("admin.ext.common.outcome")}
          value={outcomeFilter}
          onChange={(e) => setOutcomeFilter(e.target.value)}
          className="h-9 w-auto text-xs"
        >
          <option value="all">{t("admin.ext.common.allOutcomes")}</option>
          <option value="allowed">{t("admin.ext.common.allowed")}</option>
          <option value="success">{t("console.ext.common.completed")}</option>
          <option value="denied">{t("admin.ext.common.denied")}</option>
          <option value="failed">{t("console.ext.common.failed")}</option>
        </Select>
      </FilterToolbar>

      <DataTable<AdminAuditEventRecord>
        rows={filteredAudit}
        rowKey={(r) => r.event_id}
        pageSize={15}
        caption={t("admin.page.audit")}
        emptyState={
          <div className="p-6 text-center text-xs text-muted-foreground">
            {t("console.ext.common.noResults")}
          </div>
        }
        mobileCardRender={(r) => (
          <div className="space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono font-semibold text-foreground">{r.action}</span>
              <Badge tone={statusTone(r.outcome)}>{formatStatusLabel(r.outcome)}</Badge>
            </div>
            <div className="text-[11px] text-muted-foreground">
              {t("admin.ext.common.tenantId")}: <span className="font-mono">{r.tenant_id}</span> · {t("admin.ext.common.actor")}:{" "}
              <span className="font-mono">{r.actor_account_id || r.actor_role_id}</span>
            </div>
            <div className="text-[11px] text-muted-foreground">
              {t("admin.ext.common.target")}: {r.target_type}
              {r.target_id ? ` (${r.target_id})` : ""}
            </div>
            {r.reason && <div className="text-[11px] text-muted-foreground">{t("console.ext.common.reason")}: {r.reason}</div>}
            <div className="text-[11px] text-muted-foreground">{formatDateTime(r.created_at)}</div>
          </div>
        )}
        columns={[
          {
            key: "time",
            header: t("admin.ext.common.timestamp"),
            sortable: true,
            sortValue: (r) => r.created_at,
            render: (r) => (
              <span className="whitespace-nowrap text-xs text-muted-foreground">
                {formatDateTime(r.created_at)}
              </span>
            ),
          },
          {
            key: "tenant",
            header: t("admin.ext.common.tenantId"),
            sortable: true,
            sortValue: (r) => r.tenant_id,
            render: (r) => <span className="font-mono text-xs">{r.tenant_id}</span>,
          },
          {
            key: "action",
            header: t("admin.ext.common.action"),
            sortable: true,
            sortValue: (r) => r.action,
            render: (r) => <span className="font-mono text-xs">{r.action}</span>,
          },
          {
            key: "actor",
            header: t("admin.ext.common.actor"),
            sortable: true,
            sortValue: (r) => r.actor_account_id || r.actor_role_id,
            render: (r) => (
              <span className="font-mono text-xs">
                {r.actor_account_id || r.actor_role_id}
              </span>
            ),
          },
          {
            key: "target",
            header: t("admin.ext.common.target"),
            sortable: true,
            sortValue: (r) => `${r.target_type}:${r.target_id ?? ""}`,
            render: (r) => (
              <span className="font-mono text-xs text-muted-foreground">
                {r.target_type}
                {r.target_id ? ` · ${r.target_id}` : ""}
              </span>
            ),
          },
          {
            key: "reason",
            header: t("console.ext.common.reason"),
            render: (r) => (
              <span className="line-clamp-2 max-w-xs text-xs text-muted-foreground">
                {r.reason || "—"}
              </span>
            ),
          },
          {
            key: "outcome",
            header: t("admin.ext.common.outcome"),
            sortable: true,
            sortValue: (r) => r.outcome,
            render: (r) => (
              <Badge tone={statusTone(r.outcome)}>{formatStatusLabel(r.outcome)}</Badge>
            ),
          },
        ]}
      />

      {events.length > 0 && (
        <Card>
          <CardHeader title={t("admin.ext.audit.isolationEvents")} />
          <CardBody className="divide-y divide-border p-0">
            {events.map((ev) => (
              <div
                key={ev.event_id}
                className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono font-semibold">{ev.action}</span>
                    <Badge tone="neutral">{formatStatusLabel(ev.boundary)}</Badge>
                    <Badge tone={statusTone(ev.outcome)}>{formatStatusLabel(ev.outcome)}</Badge>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {ev.tenant_id}
                    </span>
                  </div>
                  <div className="text-muted-foreground">{ev.detail}</div>
                </div>
                <span className="text-muted-foreground">{formatDateTime(ev.created_at)}</span>
              </div>
            ))}
          </CardBody>
        </Card>
      )}
        </>
      )}
    </div>
  );
}
