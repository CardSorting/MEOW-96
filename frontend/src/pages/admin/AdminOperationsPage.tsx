// [LAYER: UI]
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Cpu, Database, RefreshCw, ShieldAlert } from "lucide-react";
import {
  lifecycleIsolationInstallation,
  listDependencyCircuits,
  listIsolationApplications,
  listIsolationInstallations,
  manageAdminDependencyCircuit,
  setIsolationApplicationStatus,
} from "@/api/admin";
import { AdminInfraTelemetryCard } from "@/components/admin/AdminInfraTelemetryCard";
import { AdminStorageDrCard } from "@/components/admin/AdminStorageDrCard";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { FilterToolbar } from "@/components/ui/FilterToolbar";
import { PageHeader } from "@/components/ui/PageHeader";
import { KpiGridSkeleton } from "@/components/ui/Skeleton";
import { ErrorState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { hasAdminPermission } from "@/lib/admin-access";
import { useAuth } from "@/lib/auth-context";
import { ROUTES } from "@/lib/routes";
import type {
  DependencyCircuitRecord,
  IsolationApplicationRecord,
  IsolationInstallationRecord,
} from "@/types/galx";

type OpsSectionTab = "all" | "infra" | "storage" | "isolation";

export function AdminOperationsPage() {
  const { principal } = useAuth();
  const { t } = useI18n();
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const canWriteOps = hasAdminPermission(principal, "platform:ops:write");

  const rawTab = (searchParams.get("tab") ?? "all").toLowerCase();
  const activeTab: OpsSectionTab =
    rawTab === "infra" || rawTab === "storage" || rawTab === "isolation" ? rawTab : "all";
  const selectTab = useCallback(
    (tab: OpsSectionTab) => {
      const next = new URLSearchParams(searchParams);
      if (tab === "all") {
        next.delete("tab");
      } else {
        next.set("tab", tab);
      }
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  const [apps, setApps] = useState<IsolationApplicationRecord[]>([]);
  const [installs, setInstalls] = useState<IsolationInstallationRecord[]>([]);
  const [circuits, setCircuits] = useState<DependencyCircuitRecord[]>([]);
  const [search, setSearch] = useState("");
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pendingAction, setPendingAction] = useState<
    | { kind: "app_status"; appId: string; name: string; nextStatus: string }
    | {
        kind: "inst_lifecycle";
        instId: string;
        action: "activate" | "suspend" | "recover" | "quarantine";
      }
    | { kind: "circuit"; dependency: string; action: "trip" | "reset" }
    | null
  >(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [a, i, c] = await Promise.all([
        listIsolationApplications(),
        listIsolationInstallations(),
        listDependencyCircuits(),
      ]);
      setApps(a);
      setInstalls(i);
      setCircuits(c);
      setHasLoaded(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load platform operations");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Familiar power-user keyboard shortcuts (1-4 switch views, r refreshes; ignored in form inputs)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === "1") selectTab("all");
      else if (e.key === "2") selectTab("infra");
      else if (e.key === "3") selectTab("storage");
      else if (e.key === "4") selectTab("isolation");
      else if (e.key === "r") void load();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectTab, load]);

  const q = search.trim().toLowerCase();
  const filteredApps = useMemo(
    () =>
      !q
        ? apps
        : apps.filter(
            (a) =>
              a.name.toLowerCase().includes(q) ||
              a.application_id.toLowerCase().includes(q),
          ),
    [apps, q],
  );
  const filteredInstalls = useMemo(
    () =>
      !q
        ? installs
        : installs.filter(
            (i) =>
              i.tenant_application_id.toLowerCase().includes(q) ||
              i.application_id.toLowerCase().includes(q) ||
              i.tenant_id.toLowerCase().includes(q),
          ),
    [installs, q],
  );
  const filteredCircuits = useMemo(
    () =>
      !q
        ? circuits
        : circuits.filter(
            (c) =>
              c.dependency.toLowerCase().includes(q) ||
              c.circuit.state.toLowerCase().includes(q),
          ),
    [circuits, q],
  );

  async function executePending() {
    const act = pendingAction;
    setPendingAction(null);
    if (!act || !canWriteOps) return;
    setBusy(true);
    try {
      if (act.kind === "app_status") {
        const res = await setIsolationApplicationStatus(act.appId, act.nextStatus);
        const nextStatus = typeof res.status === "string" ? res.status : act.nextStatus;
        setApps((prev) =>
          prev.map((a) => (a.application_id === act.appId ? { ...a, status: nextStatus } : a)),
        );
        toast({
          kind: "success",
          title: `Application updated to ${formatStatusLabel(nextStatus)}`,
          description: act.name,
        });
      } else if (act.kind === "inst_lifecycle") {
        await lifecycleIsolationInstallation(act.instId, act.action);
        toast({
          kind: "success",
          title: `Installation action "${act.action}" applied`,
          description: act.instId,
        });
        await load();
      } else {
        const updated = await manageAdminDependencyCircuit(act.dependency, act.action, {
          cooldown_secs: 60,
        });
        setCircuits((prev) =>
          prev.map((c) => (c.dependency === act.dependency ? updated : c)),
        );
        toast({
          kind: "success",
          title: `Dependency circuit "${act.dependency}" ${act.action === "trip" ? "tripped" : "reset"}`,
        });
      }
    } catch (err) {
      toast({
        kind: "error",
        title: "Operations update failed",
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
          title={t("admin.page.operations")}
          description={t("admin.ext.ops.desc")}
        />
        <KpiGridSkeleton count={3} />
      </div>
    );
  }
  if (error && !hasLoaded) return <ErrorState message={error} onRetry={() => void load()} />;

  const openCircuitCount = useMemo(
    () => circuits.filter((c) => c.circuit.state !== "closed").length,
    [circuits],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("admin.page.operations")}
        description={t("admin.ext.ops.desc")}
        actions={
          <>
            <Link
              to={ROUTES.adminTenants}
              className="inline-flex items-center rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted"
            >
              {t("admin.nav.tenants")}
            </Link>
            <Link
              to={ROUTES.adminAudit}
              className="inline-flex items-center rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted"
            >
              {t("admin.nav.audit")}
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
        aria-label="Operations command center views"
        className="flex flex-wrap items-center gap-2 border-b border-border pb-3"
      >
        {(
          [
            { id: "all", keyHint: "1", label: t("common.all"), icon: null, badge: null },
            { id: "infra", keyHint: "2", label: "Storage, Cache & Queues", icon: Cpu, badge: null },
            { id: "storage", keyHint: "3", label: "DR Snapshots & PITR", icon: Database, badge: null },
            {
              id: "isolation",
              keyHint: "4",
              label: "Isolation & Circuits",
              icon: ShieldAlert,
              badge: openCircuitCount > 0 ? `${openCircuitCount} open` : null,
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => selectTab(tab.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                selected
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "border border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              {Icon && <Icon className="h-3.5 w-3.5" aria-hidden="true" />}
              <span>{tab.label}</span>
              <kbd
                aria-hidden="true"
                className={`hidden rounded px-1 font-mono text-[10px] sm:inline ${
                  selected ? "bg-primary-foreground/20 text-primary-foreground" : "bg-muted text-muted-foreground"
                }`}
              >
                {tab.keyHint}
              </kbd>
              {tab.badge && <Badge tone="warning">{tab.badge}</Badge>}
            </button>
          );
        })}
      </div>

      {(activeTab === "all" || activeTab === "infra") && (
        <AdminInfraTelemetryCard canWriteOps={canWriteOps} />
      )}

      {(activeTab === "all" || activeTab === "storage") && (
        <AdminStorageDrCard canWriteOps={canWriteOps} />
      )}

      {(activeTab === "all" || activeTab === "isolation") && (
        <>
          <FilterToolbar
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder={t("common.search")}
            searchAriaLabel={t("common.search")}
            hasActiveFilters={Boolean(search)}
            onResetFilters={() => setSearch("")}
          />

          <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader title={t("admin.ext.ops.applications", { count: filteredApps.length })} />
          <CardBody className="divide-y divide-border p-0">
            {filteredApps.length === 0 ? (
              <div className="p-5 text-center text-xs text-muted-foreground">
                {t("console.ext.common.noResults")}
              </div>
            ) : (
              filteredApps.map((a) => {
                const isActive = a.status.toLowerCase() === "active";
                return (
                  <div key={a.application_id} className="space-y-2 px-5 py-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate font-medium">{a.name}</div>
                        <div className="truncate font-mono text-[11px] text-muted-foreground">
                          {a.application_id} · v{a.current_version}
                        </div>
                      </div>
                      <Badge tone={statusTone(a.status)}>{formatStatusLabel(a.status)}</Badge>
                    </div>
                    {canWriteOps && (
                      <Button
                        size="sm"
                        variant="outline"
                        loading={busy}
                        onClick={() =>
                          setPendingAction({
                            kind: "app_status",
                            appId: a.application_id,
                            name: a.name,
                            nextStatus: isActive ? "suspended" : "active",
                          })
                        }
                      >
                        {isActive ? "Suspend App" : "Activate App"}
                      </Button>
                    )}
                  </div>
                );
              })
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title={t("admin.ext.ops.installations", { count: filteredInstalls.length })} />
          <CardBody className="divide-y divide-border p-0">
            {filteredInstalls.length === 0 ? (
              <div className="p-5 text-center text-xs text-muted-foreground">
                {t("console.ext.common.noResults")}
              </div>
            ) : (
              filteredInstalls.map((inst) => {
                const st = inst.lifecycle_state.toLowerCase();
                const needsRecover =
                  st === "suspended" || st === "quarantined" || st === "degraded" || st === "failed";
                const nextAct: "activate" | "suspend" | "recover" = needsRecover
                  ? "recover"
                  : st === "installed"
                    ? "activate"
                    : "suspend";
                const btnLabel = needsRecover
                  ? "Recover Install"
                  : st === "installed"
                    ? "Activate Install"
                    : "Suspend Install";
                return (
                  <div key={inst.tenant_application_id} className="space-y-2 px-5 py-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate font-mono font-medium">
                          {inst.tenant_application_id}
                        </div>
                        <div className="truncate text-muted-foreground">
                          {inst.application_id} · <span className="font-mono">{inst.tenant_id}</span>
                        </div>
                      </div>
                      <Badge tone={statusTone(inst.lifecycle_state)}>
                        {formatStatusLabel(inst.lifecycle_state)}
                      </Badge>
                    </div>
                    {canWriteOps && (
                      <Button
                        size="sm"
                        variant="outline"
                        loading={busy}
                        onClick={() =>
                          setPendingAction({
                            kind: "inst_lifecycle",
                            instId: inst.tenant_application_id,
                            action: nextAct,
                          })
                        }
                      >
                        {btnLabel}
                      </Button>
                    )}
                  </div>
                );
              })
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title={t("admin.ext.ops.circuits", { count: filteredCircuits.length })} />
          <CardBody className="divide-y divide-border p-0">
            {filteredCircuits.length === 0 ? (
              <div className="p-5 text-center text-xs text-muted-foreground">
                {t("console.ext.common.noResults")}
              </div>
            ) : (
              filteredCircuits.map((c) => {
                const isOpen = c.circuit.state !== "closed";
                return (
                  <div key={c.dependency} className="space-y-2 px-5 py-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-medium">{c.dependency}</div>
                        {c.circuit.reason && (
                          <div className="truncate text-[11px] text-muted-foreground">
                            {c.circuit.reason}
                          </div>
                        )}
                        {c.circuit.until && (
                          <div className="font-mono text-[11px] text-muted-foreground">
                            Until: {c.circuit.until}
                          </div>
                        )}
                      </div>
                      <Badge tone={statusTone(c.circuit.state)}>
                        {formatStatusLabel(c.circuit.state)}
                      </Badge>
                    </div>
                    {canWriteOps && (
                      <Button
                        size="sm"
                        variant="outline"
                        loading={busy}
                        onClick={() =>
                          setPendingAction({
                            kind: "circuit",
                            dependency: c.dependency,
                            action: isOpen ? "reset" : "trip",
                          })
                        }
                      >
                        {isOpen ? "Reset Circuit" : "Trip Circuit"}
                      </Button>
                    )}
                  </div>
                );
              })
            )}
          </CardBody>
        </Card>
          </div>
        </>
      )}

      <ConfirmDialog
        open={Boolean(pendingAction)}
        onClose={() => setPendingAction(null)}
        onConfirm={executePending}
        tone={
          pendingAction?.kind === "app_status"
            ? pendingAction.nextStatus === "suspended"
              ? "warning"
              : "primary"
            : pendingAction?.kind === "inst_lifecycle" && pendingAction.action === "suspend"
              ? "warning"
              : pendingAction?.kind === "circuit" && pendingAction.action === "trip"
                ? "warning"
                : "primary"
        }
        title={
          pendingAction?.kind === "app_status"
            ? `${pendingAction.nextStatus === "suspended" ? "Suspend" : "Activate"} "${pendingAction.name}"?`
            : pendingAction?.kind === "inst_lifecycle"
              ? `${formatStatusLabel(pendingAction.action)} installation "${pendingAction.instId}"?`
              : `${pendingAction?.action === "trip" ? "Trip" : "Reset"} circuit "${pendingAction?.dependency ?? ""}"?`
        }
        description="Changing application, installation, or dependency circuit state affects live platform routing immediately."
        confirmLabel="Confirm State Change"
        loading={busy}
      />
    </div>
  );
}
