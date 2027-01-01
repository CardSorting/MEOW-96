// [LAYER: UI]
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import {
  getTenantIsolationHealth,
  listAdminTenants,
  setAdminTenantTier,
  setTenantLifecycleStatus,
} from "@/api/admin";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DataTable } from "@/components/ui/DataTable";
import { FilterToolbar } from "@/components/ui/FilterToolbar";
import { Field, Input, Select } from "@/components/ui/Input";
import { PageHeader } from "@/components/ui/PageHeader";
import { KpiGridSkeleton } from "@/components/ui/Skeleton";
import { ErrorState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { hasAdminPermission } from "@/lib/admin-access";
import { useAuth } from "@/lib/auth-context";
import { formatDateTime } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import type {
  AdminTenantDirectoryRow,
  InferenceTierKind,
  TenantHealthRecord,
} from "@/types/galx";

export function AdminTenantsPage() {
  const { principal } = useAuth();
  const { toast } = useToast();
  const { t } = useI18n();
  const canWriteTenants = hasAdminPermission(principal, "platform:tenants:write");

  const [tenants, setTenants] = useState<AdminTenantDirectoryRow[]>([]);
  const [health, setHealth] = useState<TenantHealthRecord | null>(null);
  const [targetTenantId, setTargetTenantId] = useState(principal?.tenant_id ?? "");
  const [nextStatus, setNextStatus] = useState("active");
  const [tierTenantId, setTierTenantId] = useState(principal?.tenant_id ?? "");
  const [nextTier, setNextTier] = useState<InferenceTierKind>("standard");
  const [tierReason, setTierReason] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dirRes, healthRes] = await Promise.all([
        listAdminTenants(),
        getTenantIsolationHealth().catch(() => null),
      ]);
      setTenants(dirRes);
      if (healthRes) {
        setHealth(healthRes);
        if (healthRes.tenant_id) {
          setTargetTenantId((prev) => prev || healthRes.tenant_id);
          setTierTenantId((prev) => prev || healthRes.tenant_id);
        }
      }
      setHasLoaded(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load tenant directory");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredTenants = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tenants.filter((row) => {
      if (q) {
        const hit =
          row.tenant_id.toLowerCase().includes(q) ||
          row.name.toLowerCase().includes(q) ||
          row.slug.toLowerCase().includes(q) ||
          row.owner_emails.some((e) => e.toLowerCase().includes(q));
        if (!hit) return false;
      }
      if (statusFilter !== "all" && row.lifecycle_status.toLowerCase() !== statusFilter) {
        return false;
      }
      return true;
    });
  }, [tenants, search, statusFilter]);

  async function executeTransition() {
    const cleanTarget = targetTenantId.trim();
    if (!cleanTarget || !canWriteTenants) return;
    setBusy(true);
    try {
      await setTenantLifecycleStatus(cleanTarget, nextStatus);
      toast({ kind: "success", title: `Tenant "${cleanTarget}" transitioned to ${nextStatus}` });
      await load();
    } catch (err) {
      toast({
        kind: "error",
        title: "Status update failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  function handleTransitionSubmit(e: FormEvent) {
    e.preventDefault();
    if (!targetTenantId.trim() || !canWriteTenants) return;
    if (nextStatus === "suspended" || nextStatus === "quarantined" || nextStatus === "terminated") {
      setConfirmOpen(true);
      return;
    }
    void executeTransition();
  }

  async function handleTierSubmit(e: FormEvent) {
    e.preventDefault();
    const cleanTarget = tierTenantId.trim();
    if (!cleanTarget || !canWriteTenants) return;
    setBusy(true);
    try {
      await setAdminTenantTier(cleanTarget, nextTier, tierReason);
      toast({ kind: "success", title: `Tenant "${cleanTarget}" tier updated to ${nextTier}` });
      setTierReason("");
      await load();
    } catch (err) {
      toast({
        kind: "error",
        title: "Tier update failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  if (loading && !hasLoaded) {
    return (
      <div className="space-y-6">
        <PageHeader
          title={t("admin.page.tenants")}
          description={t("admin.ext.tenants.desc")}
        />
        <KpiGridSkeleton count={3} />
      </div>
    );
  }
  if (error && !hasLoaded) return <ErrorState message={error} onRetry={() => void load()} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("admin.page.tenants")}
        description={t("admin.ext.tenants.desc")}
        actions={
          <>
            <Link
              to={ROUTES.adminAudit}
              className="inline-flex items-center rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted"
            >
              {t("admin.nav.audit")}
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

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader title={t("admin.ext.tenants.activeHealth")} />
          <CardBody className="space-y-2.5 text-sm">
            <div className="flex justify-between gap-2">
              <span className="text-muted-foreground">{t("admin.ext.common.tenantId")}</span>
              <span className="truncate font-mono text-xs font-medium">{health?.tenant_id ?? "—"}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-muted-foreground">{t("admin.ext.common.lifecycleStatus")}</span>
              <Badge tone={statusTone(health?.status)}>
                {formatStatusLabel(health?.status ?? "unknown")}
              </Badge>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-muted-foreground">Concurrent Runs</span>
              <span>{health?.active_concurrent_runs ?? 0} / {health?.limits?.max_concurrent_runs ?? 0}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-muted-foreground">{t("admin.nav.operations")}</span>
              <span>
                {health?.active_installations ?? 0} {t("common.active")} · {health?.quarantined_installations ?? 0} {t("admin.ext.common.quarantined")}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-muted-foreground">Queue Depth</span>
              <span>{health?.queue_depth ?? 0} / {health?.limits?.max_queue_depth ?? 0}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-muted-foreground">Recent Violations / Failures</span>
              <span>
                {health?.recent_isolation_violations ?? 0} / {health?.recent_failures ?? 0}
              </span>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title={t("admin.ext.tenants.transitionTitle")}
            description={t("admin.ext.tenants.desc")}
          />
          <CardBody>
            <form onSubmit={handleTransitionSubmit} className="space-y-3">
              <Field label={t("admin.ext.common.tenantId")} htmlFor="ten-id" required>
                <Input
                  id="ten-id"
                  required
                  disabled={!canWriteTenants}
                  value={targetTenantId}
                  onChange={(e) => setTargetTenantId(e.target.value)}
                />
              </Field>
              <Field label={t("admin.ext.common.lifecycleStatus")} htmlFor="ten-status">
                <Select
                  id="ten-status"
                  value={nextStatus}
                  disabled={!canWriteTenants}
                  onChange={(e) => setNextStatus(e.target.value)}
                >
                  <option value="active">{t("common.active")}</option>
                  <option value="restricted">{t("admin.ext.role.restricted")}</option>
                  <option value="suspended">{t("admin.ext.common.suspended")}</option>
                  <option value="quarantined">{t("admin.ext.common.quarantined")}</option>
                  <option value="terminated">{t("admin.ext.common.terminated")}</option>
                </Select>
              </Field>
              {!canWriteTenants && (
                <p className="text-xs text-muted-foreground">
                  {t("admin.ext.common.readOnlyPerm", { permission: "platform:tenants:write" })}
                </p>
              )}
              <Button type="submit" loading={busy} disabled={!canWriteTenants || busy}>
                {t("admin.ext.tenants.updateStatus")}
              </Button>
            </form>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title={t("admin.ext.tenants.assignTierTitle")}
            description={t("admin.ext.billing.desc")}
          />
          <CardBody>
            <form onSubmit={(e) => void handleTierSubmit(e)} className="space-y-3">
              <Field label={t("admin.ext.common.tenantId")} htmlFor="ten-tier-id" required>
                <Input
                  id="ten-tier-id"
                  required
                  disabled={!canWriteTenants}
                  value={tierTenantId}
                  onChange={(e) => setTierTenantId(e.target.value)}
                />
              </Field>
              <Field label={t("admin.ext.common.planTier")} htmlFor="ten-tier-val">
                <Select
                  id="ten-tier-val"
                  value={nextTier}
                  disabled={!canWriteTenants}
                  onChange={(e) => setNextTier(e.target.value as InferenceTierKind)}
                >
                  <option value="free">{t("store.checkout.free")}</option>
                  <option value="standard">Standard</option>
                  <option value="pro">Pro</option>
                  <option value="enterprise">Enterprise</option>
                </Select>
              </Field>
              <Field label={t("console.ext.common.reason")} htmlFor="ten-tier-reason">
                <Input
                  id="ten-tier-reason"
                  disabled={!canWriteTenants}
                  placeholder="Contract entitlement / support exception"
                  value={tierReason}
                  onChange={(e) => setTierReason(e.target.value)}
                />
              </Field>
              <Button type="submit" loading={busy} disabled={!canWriteTenants || busy}>
                {t("admin.ext.tenants.saveTier")}
              </Button>
            </form>
          </CardBody>
        </Card>
      </div>

      <div className="space-y-3">
        <FilterToolbar
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder={t("common.search")}
          searchAriaLabel={t("common.search")}
          totalCount={tenants.length}
          filteredCount={filteredTenants.length}
          hasActiveFilters={Boolean(search || statusFilter !== "all")}
          onResetFilters={() => {
            setSearch("");
            setStatusFilter("all");
          }}
        >
          <Select
            aria-label={t("admin.ext.common.lifecycleStatus")}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 w-auto text-xs"
          >
            <option value="all">{t("admin.ext.common.allStatuses")}</option>
            <option value="active">{t("common.active")}</option>
            <option value="restricted">{t("admin.ext.role.restricted")}</option>
            <option value="suspended">{t("admin.ext.common.suspended")}</option>
            <option value="quarantined">{t("admin.ext.common.quarantined")}</option>
            <option value="terminated">{t("admin.ext.common.terminated")}</option>
          </Select>
        </FilterToolbar>

        <DataTable<AdminTenantDirectoryRow>
          rows={filteredTenants}
          rowKey={(r) => r.tenant_id}
          pageSize={15}
          caption={t("admin.ext.tenants.directoryCaption")}
          emptyState={
            <div className="p-6 text-center text-xs text-muted-foreground">
              {t("console.ext.common.noResults")}
            </div>
          }
          mobileCardRender={(r) => (
            <div className="space-y-2 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold text-foreground">{r.name}</div>
                  <div className="font-mono text-[11px] text-muted-foreground">{r.tenant_id}</div>
                </div>
                <Badge tone={statusTone(r.lifecycle_status)}>
                  {formatStatusLabel(r.lifecycle_status)}
                </Badge>
              </div>
              <div className="text-[11px] text-muted-foreground">
                Tier: <span className="font-mono">{r.plan_tier}</span> · Members: {r.member_count} · Installs: {r.active_installations}
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setTargetTenantId(r.tenant_id);
                  setNextStatus(r.lifecycle_status);
                  setTierTenantId(r.tenant_id);
                  setNextTier(r.plan_tier);
                }}
              >
                Select Tenant
              </Button>
            </div>
          )}
          columns={[
            {
              key: "tenant",
              header: t("admin.nav.tenants"),
              sortable: true,
              sortValue: (r) => r.name.toLowerCase(),
              render: (r) => (
                <div>
                  <div className="font-medium text-foreground">{r.name}</div>
                  <div className="font-mono text-[11px] text-muted-foreground">
                    {r.tenant_id} · /{r.slug}
                  </div>
                </div>
              ),
            },
            {
              key: "status",
              header: t("common.status"),
              sortable: true,
              sortValue: (r) => r.lifecycle_status,
              render: (r) => (
                <Badge tone={statusTone(r.lifecycle_status)}>
                  {formatStatusLabel(r.lifecycle_status)}
                </Badge>
              ),
            },
            {
              key: "tier",
              header: t("admin.ext.common.planTier"),
              sortable: true,
              sortValue: (r) => r.plan_tier,
              render: (r) => <Badge tone="primary">{formatStatusLabel(r.plan_tier)}</Badge>,
            },
            {
              key: "owners",
              header: t("admin.nav.users"),
              render: (r) => (
                <div className="text-xs">
                  <div>{r.member_count} member(s)</div>
                  <div className="max-w-xs truncate text-[11px] text-muted-foreground">
                    {r.owner_emails.join(", ") || "—"}
                  </div>
                </div>
              ),
            },
            {
              key: "installs",
              header: t("admin.nav.operations"),
              render: (r) => (
                <span className="text-xs">
                  {r.active_installations} {t("common.active")}
                  {r.quarantined_installations > 0
                    ? ` · ${r.quarantined_installations} ${t("admin.ext.common.quarantined")}`
                    : ""}
                </span>
              ),
            },
            {
              key: "created",
              header: t("console.ext.common.created"),
              sortable: true,
              sortValue: (r) => r.created_at,
              render: (r) => (
                <span className="whitespace-nowrap text-xs text-muted-foreground">
                  {formatDateTime(r.created_at)}
                </span>
              ),
            },
            {
              key: "actions",
              header: t("console.ext.common.actions"),
              render: (r) => (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setTargetTenantId(r.tenant_id);
                    setNextStatus(r.lifecycle_status);
                    setTierTenantId(r.tenant_id);
                    setNextTier(r.plan_tier);
                  }}
                >
                  {t("admin.ext.common.target")}
                </Button>
              ),
            },
          ]}
        />
      </div>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={async () => {
          setConfirmOpen(false);
          await executeTransition();
        }}
        tone={nextStatus === "terminated" ? "destructive" : "warning"}
        title={
          nextStatus === "terminated"
            ? `Terminate Tenant "${targetTenantId.trim()}"?`
            : `${formatStatusLabel(nextStatus)} Tenant "${targetTenantId.trim()}"?`
        }
        description={
          nextStatus === "terminated"
            ? "Terminating permanently isolates the tenant and blocks all runtime requests and storefronts."
            : "Suspending or quarantining pauses tenant execution and blocks API traffic until reactivated."
        }
        consequences={
          nextStatus === "terminated"
            ? [
                "Active storefront routes and checkout sessions stop serving immediately.",
                "Scoped tokens for this tenant can no longer invoke runtime endpoints.",
              ]
            : ["Requests targeting this tenant will be rejected while isolated."]
        }
        confirmLabel={
          nextStatus === "terminated"
            ? "Terminate Tenant"
            : `Set ${formatStatusLabel(nextStatus)}`
        }
        confirmTextMatch={nextStatus === "terminated" ? targetTenantId.trim() : undefined}
        loading={busy}
      />
    </div>
  );
}
