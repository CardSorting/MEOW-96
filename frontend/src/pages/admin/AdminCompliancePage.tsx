// [LAYER: UI]
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Lock, RefreshCw, ShieldAlert, Unlock } from "lucide-react";
import {
  ackOperatorNotification,
  actionOperatorReport,
  createOperatorBlock,
  deleteOperatorBlock,
  listOperatorComplianceReports,
  setOperatorStoreDmLock,
} from "@/api/compliance";
import { Badge, formatStatusLabel, statusTone, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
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
  ComplianceReportRecord,
  DelegationTarget,
  EnforcementTier,
  OperatorComplianceOverview,
  ReportStatus,
} from "@/types/galx";
import { AdminComplianceBlocksCard } from "./AdminComplianceBlocksCard";
import { AdminComplianceReviewModal } from "./AdminComplianceReviewModal";
import { AdminMicroAppsReviewCard } from "./AdminMicroAppsReviewCard";

function severityTone(severity: string): BadgeTone {
  const s = severity.trim().toLowerCase();
  if (s === "critical" || s === "high") return "destructive";
  if (s === "medium") return "warning";
  return "neutral";
}

export function AdminCompliancePage() {
  const { principal } = useAuth();
  const { toast } = useToast();
  const { t } = useI18n();
  const canWriteCompliance = hasAdminPermission(principal, "platform:compliance:write");

  const [data, setData] = useState<OperatorComplianceOverview | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [activeReport, setActiveReport] = useState<ComplianceReportRecord | null>(null);
  const [opStatus, setOpStatus] = useState<ReportStatus>("under_review");
  const [opDelegation, setOpDelegation] = useState<DelegationTarget>("trust_and_safety");
  const [opEnforcementTier, setOpEnforcementTier] = useState<EnforcementTier>("none");
  const [opNote, setOpNote] = useState("");
  const [opAction, setOpAction] = useState("");
  const [lockDms, setLockDms] = useState(false);
  const [alsoBlockActor, setAlsoBlockActor] = useState(false);
  const [blockTargetKey, setBlockTargetKey] = useState("");
  const [blockScope, setBlockScope] = useState<"store" | "platform">("store");

  // Storefront DM Lock panel
  const [lockSlug, setLockSlug] = useState("");
  const [lockReason, setLockReason] = useState("");

  // Block panel
  const [newBlockScope, setNewBlockScope] = useState<"store" | "platform">("store");
  const [newBlockSlug, setNewBlockSlug] = useState("");
  const [newBlockTarget, setNewBlockTarget] = useState("");
  const [newBlockReason, setNewBlockReason] = useState("");

  const [pendingConfirm, setPendingConfirm] = useState<
    | { kind: "dm_lock"; slug: string; reason?: string }
    | { kind: "platform_block" }
    | { kind: "remove_block"; blockId: string; targetKey: string }
    | null
  >(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listOperatorComplianceReports({
        ...(statusFilter ? { status: statusFilter } : {}),
        ...(categoryFilter ? { category: categoryFilter } : {}),
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load operator compliance queue");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, categoryFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredReports = useMemo(() => {
    const reports = data?.reports ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return reports;
    return reports.filter(
      (rep) =>
        rep.reportId.toLowerCase().includes(q) ||
        rep.summary.toLowerCase().includes(q) ||
        rep.details.toLowerCase().includes(q) ||
        rep.siteSlug.toLowerCase().includes(q) ||
        rep.reporterKey.toLowerCase().includes(q),
    );
  }, [data?.reports, search]);

  async function handleOperatorAction() {
    if (!activeReport) return;
    setBusy(true);
    try {
      await actionOperatorReport(activeReport.reportId, {
        status: opStatus,
        delegatedTo: opDelegation,
        enforcementTier: opEnforcementTier,
        resolutionNote: opNote.trim() || undefined,
        enforcementAction: opAction.trim() || undefined,
        lockStorefrontDms: lockDms,
        ...(alsoBlockActor && blockTargetKey.trim()
          ? {
              blockActor: {
                targetKey: blockTargetKey.trim(),
                scope: blockScope,
                reason: opNote.trim() || "GALX Operator Trust & Safety enforcement",
              },
            }
          : {}),
      });
      setActiveReport(null);
      await load();
      toast({ kind: "success", title: "Operator compliance action recorded" });
    } catch (err) {
      toast({
        kind: "error",
        title: "Action failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleDmLock(slug: string, locked: boolean, reason?: string) {
    if (!slug.trim()) return;
    setBusy(true);
    try {
      await setOperatorStoreDmLock(slug.trim(), locked, reason?.trim() || undefined);
      setLockSlug("");
      setLockReason("");
      await load();
      toast({
        kind: "success",
        title: locked ? "Storefront DMs locked" : "Storefront DMs unlocked",
      });
    } catch (err) {
      toast({
        kind: "error",
        title: "Lock update failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function executeCreateBlock() {
    if (!newBlockTarget.trim() || !newBlockReason.trim()) return;
    setBusy(true);
    try {
      await createOperatorBlock({
        scope: newBlockScope,
        ...(newBlockScope === "store" ? { siteSlug: newBlockSlug.trim() } : {}),
        targetKey: newBlockTarget.trim(),
        reason: newBlockReason.trim(),
      });
      setNewBlockTarget("");
      setNewBlockReason("");
      await load();
      toast({ kind: "success", title: "Operator block added" });
    } catch (err) {
      toast({
        kind: "error",
        title: "Could not create block",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  function handleCreateBlockSubmit(e: FormEvent) {
    e.preventDefault();
    if (!newBlockTarget.trim() || !newBlockReason.trim()) return;
    if (newBlockScope === "platform") {
      setPendingConfirm({ kind: "platform_block" });
      return;
    }
    void executeCreateBlock();
  }

  async function handleAckNotification(
    notificationId: string,
    status: "acknowledged" | "resolved",
  ) {
    setBusy(true);
    try {
      await ackOperatorNotification(notificationId, status);
      await load();
      toast({
        kind: "success",
        title: status === "resolved" ? "Notification resolved" : "Notification acknowledged",
      });
    } catch (err) {
      toast({
        kind: "error",
        title: "Notification update failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteBlock(blockId: string) {
    setBusy(true);
    try {
      await deleteOperatorBlock(blockId);
      await load();
      toast({ kind: "success", title: "Operator block removed" });
    } catch (err) {
      toast({
        kind: "error",
        title: "Remove failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <PageHeader
          title={t("admin.page.compliance")}
          description={t("admin.ext.compliance.desc")}
        />
        <KpiGridSkeleton count={6} />
      </div>
    );
  }
  if (error && !data) return <ErrorState message={error} onRetry={() => void load()} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("admin.page.compliance")}
        description={t("admin.ext.compliance.desc")}
        actions={
          <>
            <Link
              to={ROUTES.adminAudit}
              className="inline-flex items-center rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted"
            >
              {t("admin.nav.audit")}
            </Link>
            <Link
              to={ROUTES.adminTenants}
              className="inline-flex items-center rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted"
            >
              {t("admin.nav.tenants")}
            </Link>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void load()}
              loading={loading}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {t("console.ext.common.refresh")}
            </Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
        <Card>
          <CardBody className="space-y-1">
            <div className="text-[11px] text-muted-foreground">{t("store.order.total")}</div>
            <div className="text-xl font-bold">{data?.stats.totalReports ?? 0}</div>
          </CardBody>
        </Card>
        <Card>
          <CardBody className="space-y-1">
            <div className="text-[11px] text-muted-foreground">{t("console.ext.common.open")}</div>
            <div className="text-xl font-bold">{data?.stats.openReports ?? 0}</div>
          </CardBody>
        </Card>
        <Card>
          <CardBody className="space-y-1">
            <div className="text-[11px] text-muted-foreground">{t("admin.ext.common.escalated")}</div>
            <div className="text-xl font-bold">{data?.stats.escalatedReports ?? 0}</div>
          </CardBody>
        </Card>
        <Card>
          <CardBody className="space-y-1">
            <div className="text-[11px] text-muted-foreground">{t("report.cat.copyright_ip.label")}</div>
            <div className="text-xl font-bold">{data?.stats.copyrightReports ?? 0}</div>
          </CardBody>
        </Card>
        <Card>
          <CardBody className="space-y-1">
            <div className="text-[11px] text-muted-foreground">{t("admin.ext.compliance.blocksTitle")}</div>
            <div className="text-xl font-bold">{data?.stats.activeBlocks ?? 0}</div>
          </CardBody>
        </Card>
        <Card>
          <CardBody className="space-y-1">
            <div className="text-[11px] text-muted-foreground">Locked / R18 Stores</div>
            <div className="text-xl font-bold">
              {data?.stats.lockedStoresCount ?? 0} / {data?.stats.r18StoresCount ?? 0}
            </div>
          </CardBody>
        </Card>
      </div>

      <FilterToolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder={t("common.search")}
        searchAriaLabel={t("common.search")}
        totalCount={data?.reports.length ?? 0}
        filteredCount={filteredReports.length}
        hasActiveFilters={Boolean(search || statusFilter || categoryFilter)}
        onResetFilters={() => {
          setSearch("");
          setStatusFilter("");
          setCategoryFilter("");
        }}
      >
        <Select
          aria-label={t("common.status")}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-9 w-auto text-xs"
        >
          <option value="">{t("admin.ext.common.allStatuses")}</option>
          <option value="open">{t("console.ext.common.open")}</option>
          <option value="under_review">{t("admin.ext.common.underReview")}</option>
          <option value="escalated">{t("admin.ext.common.escalated")}</option>
          <option value="action_taken">{t("admin.ext.common.actionTaken")}</option>
          <option value="dismissed">{t("admin.ext.common.dismissed")}</option>
        </Select>
        <Select
          aria-label={t("console.ext.common.category")}
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="h-9 w-auto text-xs"
        >
          <option value="">{t("admin.ext.common.allCategories")}</option>
          <option value="copyright_ip">{t("report.cat.copyright_ip.label")}</option>
          <option value="impersonation">{t("report.cat.impersonation.label")}</option>
          <option value="harassment_abuse">{t("report.cat.harassment_abuse.label")}</option>
          <option value="direct_message_abuse">{t("report.cat.direct_message_abuse.label")}</option>
          <option value="privacy_doxxing">{t("report.cat.privacy_doxxing.label")}</option>
          <option value="illegal_prohibited">{t("report.cat.illegal_prohibited.label")}</option>
          <option value="spam_scam">{t("report.cat.spam_scam.label")}</option>
          <option value="other">{t("report.cat.other.label")}</option>
        </Select>
      </FilterToolbar>

      {/* Reports Queue */}
      <Card>
        <CardHeader
          title={t("admin.nav.compliance")}
          actions={<ShieldAlert className="h-4 w-4 text-primary" aria-hidden="true" />}
        />
        <CardBody className="divide-y divide-border p-0">
          {filteredReports.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted-foreground">
              {t("console.ext.common.noResults")}
            </div>
          ) : (
            filteredReports.map((rep) => (
              <div
                key={rep.reportId}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 text-xs"
              >
                <div className="space-y-1 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono font-semibold text-foreground">{rep.reportId}</span>
                    <Badge tone={statusTone(rep.status)}>
                      {formatStatusLabel(rep.status)}
                    </Badge>
                    <Badge tone={severityTone(rep.severity)}>
                      {formatStatusLabel(rep.severity)}
                    </Badge>
                    <Badge tone="neutral">{formatStatusLabel(rep.category)}</Badge>
                    <Link
                      to={ROUTES.storeRoot(rep.siteSlug)}
                      className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium hover:text-primary"
                    >
                      Store: {rep.siteSlug}
                    </Link>
                    {rep.hideFromTenant && <Badge tone="warning">Confidential</Badge>}
                    {rep.delegatedTo && (
                      <Badge tone="neutral">
                        Delegated: {formatStatusLabel(rep.delegatedTo)}
                      </Badge>
                    )}
                    {rep.enforcementTier && rep.enforcementTier !== "none" && (
                      <Badge tone="warning">
                        Tier: {formatStatusLabel(rep.enforcementTier)}
                      </Badge>
                    )}
                  </div>
                  <div className="font-semibold text-foreground">{rep.summary}</div>
                  <p className="text-muted-foreground line-clamp-2">{rep.details}</p>
                  <div className="text-[11px] text-muted-foreground">
                    Role: {rep.reporterRole} · Reporter Key: {rep.reporterKey} ·{" "}
                    {formatDateTime(rep.createdAt)}
                  </div>
                </div>
                {canWriteCompliance && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      setActiveReport(rep);
                      setOpStatus(rep.status || "under_review");
                      setOpDelegation(rep.delegatedTo ?? "trust_and_safety");
                      setOpEnforcementTier(rep.enforcementTier ?? "none");
                      setOpNote(rep.resolutionNote ?? "");
                      setOpAction(rep.enforcementAction ?? "");
                      setLockDms(false);
                      setAlsoBlockActor(false);
                      setBlockTargetKey(
                        rep.targetId && rep.targetId !== rep.reporterKey ? rep.targetId : "",
                      );
                    }}
                  >
                    Review &amp; Enforce
                  </Button>
                )}
              </div>
            ))
          )}
        </CardBody>
      </Card>

      {/* Admin Offender Notifications & Proportional Standing */}
      {((data?.notifications?.length ?? 0) > 0 || (data?.offenders?.length ?? 0) > 0) && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader
              title={`Admin Offender Notifications (${data?.stats.unreadNotifications ?? 0} unread)`}
              description="Automated & delegated alerts for repeat offenders, auto-mutes, and escalated terms violations."
            />
            <CardBody className="max-h-72 space-y-2.5 overflow-y-auto text-xs">
              {(data?.notifications ?? []).length === 0 ? (
                <div className="text-muted-foreground">No offender notifications.</div>
              ) : (
                (data?.notifications ?? []).slice(0, 12).map((notif) => (
                  <div
                    key={notif.notificationId}
                    className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-border bg-muted/20 p-2.5"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge tone={notif.status === "unread" ? "warning" : "neutral"}>
                          {formatStatusLabel(notif.status)}
                        </Badge>
                        <Badge tone={severityTone(notif.severity)}>
                          {formatStatusLabel(notif.severity)}
                        </Badge>
                        <span className="font-mono text-[11px] text-muted-foreground">
                          @{notif.siteSlug}
                        </span>
                        {notif.offenderKey && (
                          <span className="font-mono text-[11px] text-foreground">
                            {notif.offenderKey}
                          </span>
                        )}
                      </div>
                      <div className="font-medium text-foreground">{notif.summary}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {formatDateTime(notif.createdAt)}
                        {notif.delegatedTo
                          ? ` · Delegated: ${formatStatusLabel(notif.delegatedTo)}`
                          : ""}
                      </div>
                    </div>
                    {notif.status === "unread" && canWriteCompliance && (
                      <div className="flex shrink-0 gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() =>
                            void handleAckNotification(notif.notificationId, "acknowledged")
                          }
                        >
                          Acknowledge
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() =>
                            void handleAckNotification(notif.notificationId, "resolved")
                          }
                        >
                          Resolve
                        </Button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title={`Offender Standing (${data?.stats.repeatOffenders ?? 0} repeat)`}
              description="Proportional strike & block context so enforcement stays balanced and non-overbearing."
            />
            <CardBody className="max-h-72 space-y-2 overflow-y-auto text-xs">
              {(data?.offenders ?? []).length === 0 ? (
                <div className="text-muted-foreground">No flagged actor history recorded.</div>
              ) : (
                (data?.offenders ?? []).slice(0, 12).map((off) => (
                  <div
                    key={off.actorKey}
                    className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-semibold text-foreground">
                          {off.actorKey}
                        </span>
                        <Badge
                          tone={
                            off.standing === "suspended" || off.standing === "restricted"
                              ? "destructive"
                              : off.standing === "cooldown" || off.standing === "warned"
                                ? "warning"
                                : "neutral"
                          }
                        >
                          {formatStatusLabel(off.standing)}
                        </Badge>
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        Strikes: {off.strikes} · Reports: {off.reportCount} ({off.escalatedReports}{" "}
                        escalated) · Active Blocks: {off.activeBlocks}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </CardBody>
          </Card>
        </div>
      )}

      {/* Store DM Locks & Blocklist */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Storefront DM Lock Controls" />
          <CardBody className="space-y-4 text-xs">
            <div className="grid gap-2 sm:grid-cols-2">
              <Field label="Storefront Slug or App ID" htmlFor="op-lock-slug">
                <Input
                  id="op-lock-slug"
                  placeholder="store-slug or cms_..."
                  value={lockSlug}
                  onChange={(e) => setLockSlug(e.target.value)}
                />
              </Field>
              <Field label="Enforcement Reason" htmlFor="op-lock-reason">
                <Input
                  id="op-lock-reason"
                  placeholder="Pending harassment / DMCA investigation"
                  value={lockReason}
                  onChange={(e) => setLockReason(e.target.value)}
                />
              </Field>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                loading={busy}
                disabled={!canWriteCompliance || !lockSlug.trim()}
                onClick={() =>
                  setPendingConfirm({
                    kind: "dm_lock",
                    slug: lockSlug.trim(),
                    reason: lockReason.trim() || undefined,
                  })
                }
              >
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                Lock Storefront DMs
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                loading={busy}
                disabled={!canWriteCompliance || !lockSlug.trim()}
                onClick={() => void handleToggleDmLock(lockSlug, false)}
              >
                <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                Unlock DMs
              </Button>
            </div>

            {(data?.lockedStores ?? []).length > 0 && (
              <div className="divide-y divide-border rounded-lg border border-border">
                {data?.lockedStores.map((ls) => (
                  <div key={ls.slug} className="flex items-center justify-between gap-2 px-3 py-2">
                    <div>
                      <div className="font-mono font-semibold">{ls.slug}</div>
                      <div className="text-[11px] text-muted-foreground">{ls.reason}</div>
                    </div>
                    {canWriteCompliance && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void handleToggleDmLock(ls.slug, false)}
                      >
                        Unlock
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>

        <AdminComplianceBlocksCard
          newBlockScope={newBlockScope}
          setNewBlockScope={setNewBlockScope}
          newBlockSlug={newBlockSlug}
          setNewBlockSlug={setNewBlockSlug}
          newBlockTarget={newBlockTarget}
          setNewBlockTarget={setNewBlockTarget}
          newBlockReason={newBlockReason}
          setNewBlockReason={setNewBlockReason}
          busy={busy}
          canWrite={canWriteCompliance}
          blocks={data?.blocks ?? []}
          onSubmitBlock={handleCreateBlockSubmit}
          onRequestRemove={(blockId, targetKey) =>
            setPendingConfirm({
              kind: "remove_block",
              blockId,
              targetKey,
            })
          }
        />
      </div>

      <AdminMicroAppsReviewCard canWriteCompliance={canWriteCompliance} />

      <AdminComplianceReviewModal
        report={activeReport}
        busy={busy}
        opStatus={opStatus}
        setOpStatus={setOpStatus}
        opDelegation={opDelegation}
        setOpDelegation={setOpDelegation}
        opEnforcementTier={opEnforcementTier}
        setOpEnforcementTier={setOpEnforcementTier}
        opAction={opAction}
        setOpAction={setOpAction}
        opNote={opNote}
        setOpNote={setOpNote}
        lockDms={lockDms}
        setLockDms={setLockDms}
        alsoBlockActor={alsoBlockActor}
        setAlsoBlockActor={setAlsoBlockActor}
        blockTargetKey={blockTargetKey}
        setBlockTargetKey={setBlockTargetKey}
        blockScope={blockScope}
        setBlockScope={setBlockScope}
        onClose={() => setActiveReport(null)}
        onSubmitDecision={handleOperatorAction}
      />

      <ConfirmDialog
        open={Boolean(pendingConfirm)}
        onClose={() => setPendingConfirm(null)}
        onConfirm={async () => {
          const item = pendingConfirm;
          setPendingConfirm(null);
          if (!item) return;
          if (item.kind === "dm_lock") {
            await handleToggleDmLock(item.slug, true, item.reason);
          } else if (item.kind === "platform_block") {
            await executeCreateBlock();
          } else if (item.kind === "remove_block") {
            await handleDeleteBlock(item.blockId);
          }
        }}
        tone={pendingConfirm?.kind === "remove_block" ? "warning" : "destructive"}
        title={
          pendingConfirm?.kind === "dm_lock"
            ? `Lock Direct Messages for "${pendingConfirm.slug}"?`
            : pendingConfirm?.kind === "platform_block"
              ? `Apply Platform-Wide Block on "${newBlockTarget.trim()}"?`
              : `Remove Block on "${pendingConfirm?.targetKey ?? ""}"?`
        }
        description={
          pendingConfirm?.kind === "dm_lock"
            ? "Storefront customers and creators will immediately be blocked from sending direct messages until unlocked."
            : pendingConfirm?.kind === "platform_block"
              ? "A platform-wide operator block prevents this actor from messaging across all storefronts."
              : "Lifting this operator block immediately restores messaging access for the target actor."
        }
        confirmLabel={
          pendingConfirm?.kind === "dm_lock"
            ? "Lock Storefront DMs"
            : pendingConfirm?.kind === "platform_block"
              ? "Apply Platform Block"
              : "Remove Block"
        }
        confirmTextMatch={
          pendingConfirm?.kind === "platform_block" ? newBlockTarget.trim() : undefined
        }
        loading={busy}
      />
    </div>
  );
}
