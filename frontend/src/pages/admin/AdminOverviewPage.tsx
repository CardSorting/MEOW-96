// [LAYER: UI]
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowUpRight, RefreshCw } from "lucide-react";
import {
  getAdminOverview,
  getCacheStats,
  getHealthz,
  getReadyz,
  getTenantIsolationHealth,
  getTenantUsage,
} from "@/api/admin";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { KpiGridSkeleton } from "@/components/ui/Skeleton";
import { ErrorState } from "@/components/ui/StateViews";
import { useI18n } from "@/i18n/context";
import { canAccessAdminRoute } from "@/lib/admin-access";
import { useAuth } from "@/lib/auth-context";
import { formatNumber } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import { useAsyncSequence } from "@/lib/use-async-sequence";
import type { AdminOverviewResponse, TenantHealthRecord } from "@/types/galx";

function MetricRows({ data }: { data: Record<string, unknown> | null }) {
  if (!data) {
    return (
      <p className="text-xs text-muted-foreground">No telemetry fields reported yet.</p>
    );
  }
  const entries = Object.entries(data).filter(
    ([, val]) => val !== null && typeof val !== "object",
  );
  if (entries.length === 0) {
    return (
      <p className="text-xs text-muted-foreground">Nested telemetry available below.</p>
    );
  }
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
      {entries.slice(0, 8).map(([key, val]) => (
        <div key={key} className="rounded-lg border border-border bg-muted/20 px-3 py-2">
          <dt className="truncate text-[11px] text-muted-foreground">
            {formatStatusLabel(key)}
          </dt>
          <dd className="mt-0.5 truncate font-mono font-semibold text-foreground">
            {String(val)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function AdminOverviewPage() {
  const { principal } = useAuth();
  const { t } = useI18n();
  const asyncSeq = useAsyncSequence();
  const [healthz, setHealthz] = useState<string>("unknown");
  const [readyz, setReadyz] = useState<string>("unknown");
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [tenantHealth, setTenantHealth] = useState<TenantHealthRecord | null>(null);
  const [usage, setUsage] = useState<Record<string, unknown> | null>(null);
  const [cache, setCache] = useState<Record<string, unknown> | null>(null);
  const [partialWarnings, setPartialWarnings] = useState<string[]>([]);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const seq = asyncSeq.next();
    setLoading(true);
    setError(null);
    setPartialWarnings([]);
    try {
      const results = await Promise.allSettled([
        getAdminOverview(),
        getHealthz(),
        getReadyz(),
        getTenantIsolationHealth(),
        getTenantUsage(),
        getCacheStats(),
      ]);
      if (!asyncSeq.isCurrent(seq)) return;
      const labels = [
        "Admin Overview",
        "Liveness",
        "Readiness",
        "Tenant Health",
        "Tenant Usage",
        "Cache Stats",
      ];
      const failed: string[] = [];
      let firstError = "Platform telemetry unavailable";

      results.forEach((res, idx) => {
        if (res.status === "rejected") {
          failed.push(labels[idx]);
          if (failed.length === 1 && res.reason instanceof Error) {
            firstError = res.reason.message;
          }
        }
      });

      if (failed.length === results.length) {
        setError(`All platform telemetry probes failed (${firstError}).`);
        return;
      }

      const [ov, h, r, th, u, c] = results;
      if (ov.status === "fulfilled") setOverview(ov.value);
      if (h.status === "fulfilled") setHealthz(h.value.status || "ok");
      if (r.status === "fulfilled") setReadyz(r.value.status || "ok");
      if (th.status === "fulfilled") setTenantHealth(th.value);
      if (u.status === "fulfilled") setUsage(u.value);
      if (c.status === "fulfilled") setCache(c.value);
      setPartialWarnings(failed);
      setHasLoaded(true);
    } catch (err) {
      if (!asyncSeq.isCurrent(seq)) return;
      setError(err instanceof Error ? err.message : "Failed to load platform overview");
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

  if (loading && !hasLoaded) {
    return (
      <div className="space-y-6">
        <PageHeader
          title={t("admin.page.overview")}
          description={t("admin.ext.overview.desc")}
        />
        <KpiGridSkeleton count={4} />
      </div>
    );
  }
  if (error && !hasLoaded) {
    return <ErrorState title={t("common.errorTitle")} message={error} onRetry={() => void load()} />;
  }

  const quickLinks = [
    { label: t("admin.page.tenants"), desc: t("admin.ext.tenants.desc"), to: ROUTES.adminTenants, permissionPath: ROUTES.adminTenants },
    { label: t("admin.page.users"), desc: t("admin.ext.users.desc"), to: ROUTES.adminUsers, permissionPath: ROUTES.adminUsers },
    { label: t("admin.page.operations"), desc: t("admin.ext.ops.desc"), to: ROUTES.adminOperations, permissionPath: ROUTES.adminOperations },
    { label: "Storage, Cache & Queues", desc: "WAL group-commit percentiles, 16-shard R2 LRU, BroccoliJobQueue, DLQ replay & containment.", to: `${ROUTES.adminOperations}?tab=infra`, permissionPath: ROUTES.adminOperations },
    { label: "DR Snapshots & PITR", desc: "GFS Hot/Warm/Cold snapshots, IEEE CRC32 scrubbing, reversible point-in-time recovery.", to: `${ROUTES.adminOperations}?tab=storage`, permissionPath: ROUTES.adminOperations },
    { label: t("admin.page.compliance"), desc: t("admin.ext.compliance.desc"), to: ROUTES.adminCompliance, permissionPath: ROUTES.adminCompliance },
    { label: t("admin.page.billing"), desc: t("admin.ext.billing.desc"), to: ROUTES.adminBilling, permissionPath: ROUTES.adminBilling },
    { label: t("admin.page.config"), desc: t("admin.ext.config.desc"), to: ROUTES.adminConfig, permissionPath: ROUTES.adminConfig },
    { label: t("admin.page.audit"), desc: t("admin.ext.audit.desc"), to: ROUTES.adminAudit, permissionPath: ROUTES.adminAudit },
    { label: t("admin.ext.overview.securityTelemetry"), desc: t("admin.ext.audit.economicsTitle"), to: `${ROUTES.adminAudit}?tab=telemetry`, permissionPath: ROUTES.adminAudit },
  ].filter((item) => canAccessAdminRoute(principal, item.permissionPath));

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("admin.page.overview")}
        description={t("admin.ext.overview.desc")}
        actions={
          <Button size="sm" variant="outline" onClick={() => void load()} loading={loading}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {t("console.ext.common.refresh")}
          </Button>
        }
      />

      {(error || partialWarnings.length > 0) && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50/70 px-4 py-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/20 dark:text-amber-200"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {error ?? `Degraded telemetry response: unavailable feeds (${partialWarnings.join(", ")}).`}
            </span>
          </span>
          <Button size="sm" variant="outline" onClick={() => void load()}>
            {t("common.retry")}
          </Button>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardBody>
            <div className="text-xs text-muted-foreground">{t("admin.ext.overview.totalTenants")}</div>
            <div className="mt-1.5 text-2xl font-semibold">
              {formatNumber(overview?.total_tenants ?? 0)}
            </div>
            <div className="mt-1 text-[11px] text-muted-foreground">
              {t("common.active")} {overview?.active_tenants ?? 0} · {t("admin.ext.common.suspended")} {overview?.suspended_tenants ?? 0} · {t("admin.ext.common.quarantined")} {overview?.quarantined_tenants ?? 0}
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-xs text-muted-foreground">{t("admin.ext.overview.accountsAdmins")}</div>
            <div className="mt-1.5 text-2xl font-semibold">
              {formatNumber(overview?.total_accounts ?? 0)}
            </div>
            <div className="mt-1 text-[11px] text-muted-foreground">
              {overview?.platform_admin_count ?? 0} {t("common.platformAdmin")}
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-xs text-muted-foreground">{t("admin.ext.overview.openCompliance")}</div>
            <div className="mt-1.5 text-2xl font-semibold">
              {formatNumber(overview?.open_compliance_reports ?? 0)}
            </div>
            <div className="mt-1 text-[11px] text-muted-foreground">
              {overview?.escalated_compliance_reports ?? 0} {t("admin.ext.common.escalated")} · {overview?.active_compliance_blocks ?? 0} {t("common.active")}
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-xs text-muted-foreground">{t("admin.ext.overview.securityAlerts")}</div>
            <div className="mt-1.5 text-2xl font-semibold">
              {formatNumber(
                (overview?.open_dependency_circuits ?? 0) +
                  (overview?.degraded_installations ?? 0) +
                  (overview?.active_elevated_subjects ?? 0),
              )}
            </div>
            <div className="mt-1 text-[11px] text-muted-foreground">
              {overview?.open_dependency_circuits ?? 0} open circuits ·{" "}
              {overview?.recent_denied_auth_count ?? 0} {t("admin.ext.common.denied")} ·{" "}
              {overview?.active_elevated_subjects ?? 0} elevated ·{" "}
              {overview?.suspended_accounts ?? 0} {t("admin.ext.common.suspended")} · RL coord:{" "}
              {overview?.coordinator_circuit_state ?? "closed"}
            </div>
          </CardBody>
        </Card>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardBody>
            <div className="text-xs text-muted-foreground">Runtime Liveness / Readiness</div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <Badge tone={statusTone(healthz)}>{formatStatusLabel(healthz)}</Badge>
              <Badge tone={statusTone(readyz)}>{formatStatusLabel(readyz)}</Badge>
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-xs text-muted-foreground">Ledger Mode</div>
            <div className="mt-2 font-mono text-xs font-semibold">
              {overview?.system_health.ledger_mode ?? "unknown"}
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-xs text-muted-foreground">Active Tenant Boundary</div>
            <div className="mt-2 flex items-center gap-2">
              <Badge tone={statusTone(tenantHealth?.status)}>
                {formatStatusLabel(tenantHealth?.status ?? "unavailable")}
              </Badge>
              <span className="truncate font-mono text-[11px] text-muted-foreground">
                {tenantHealth?.tenant_id ?? "—"}
              </span>
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-xs text-muted-foreground">Billing Bridge</div>
            <div className="mt-2">
              <Badge tone={overview?.system_health.stripe_configured ? "success" : "warning"}>
                {overview?.system_health.stripe_configured ? "Stripe Configured" : "Test / Unconfigured"}
              </Badge>
            </div>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title={t("admin.ext.overview.operatorWorkspaces")} />
        <CardBody className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {quickLinks.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className="group flex items-center justify-between rounded-xl border border-border bg-background px-4 py-3 text-xs transition-colors hover:border-primary/40 hover:bg-muted/40"
            >
              <div>
                <div className="font-semibold text-foreground">{item.label}</div>
                <div className="text-[11px] text-muted-foreground">{item.desc}</div>
              </div>
              <ArrowUpRight
                className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary"
                aria-hidden="true"
              />
            </Link>
          ))}
        </CardBody>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Active Tenant Usage" />
          <CardBody>
            <MetricRows data={usage} />
            <details className="mt-3 text-xs">
              <summary className="cursor-pointer font-medium text-muted-foreground hover:text-foreground">
                Raw JSON payload
              </summary>
              <pre className="mt-2 overflow-x-auto rounded-lg bg-muted/40 p-3 font-mono text-[11px]">
                {JSON.stringify(usage ?? {}, null, 2)}
              </pre>
            </details>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Cache Telemetry" />
          <CardBody>
            <MetricRows data={cache} />
            <details className="mt-3 text-xs">
              <summary className="cursor-pointer font-medium text-muted-foreground hover:text-foreground">
                Raw JSON payload
              </summary>
              <pre className="mt-2 overflow-x-auto rounded-lg bg-muted/40 p-3 font-mono text-[11px]">
                {JSON.stringify(cache ?? {}, null, 2)}
              </pre>
            </details>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
