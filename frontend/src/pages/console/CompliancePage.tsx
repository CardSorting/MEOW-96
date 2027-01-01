// [LAYER: UI]
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Ban, FileWarning, Lock, ShieldAlert } from "lucide-react";
import { useParams } from "react-router-dom";
import {
  createMerchantBlock,
  deleteMerchantBlock,
  getMerchantComplianceOverview,
  triageMerchantReport,
  updateMerchantComplianceSettings,
} from "@/api/compliance";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ConsoleSectionNav } from "@/components/ui/ConsoleSectionNav";
import { FilterToolbar } from "@/components/ui/FilterToolbar";
import { Field, Input, Select } from "@/components/ui/Input";
import { PageHeader } from "@/components/ui/PageHeader";
import { KpiGridSkeleton } from "@/components/ui/Skeleton";
import { EmptyState, ErrorState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import { ROUTES } from "@/lib/routes";
import type {
  ComplianceReportRecord,
  DmAccessMode,
  MerchantComplianceOverview,
  MessageBlockRecord,
  ReportStatus,
} from "@/types/galx";
import { CompliancePolicyTab } from "./CompliancePolicyTab";
import { ComplianceTriageModal } from "./ComplianceTriageModal";
import { NoStoreState } from "./NoStoreState";

type TabKey = "reports" | "policy" | "blocks" | "events";

export function CompliancePage() {
  const { activeStore, activeSlug } = useAuth();
  const { t, formatDate } = useI18n();
  const { toast } = useToast();
  const { section } = useParams<{ section?: string }>();

  const siteRef = activeStore?.published?.slug || activeSlug || "";
  const tab: TabKey =
    section === "policy" || section === "blocks" || section === "events" ? section : "reports";
  const [data, setData] = useState<MerchantComplianceOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [reportSearch, setReportSearch] = useState("");
  const [reportStatusFilter, setReportStatusFilter] = useState("all");

  const [dmAccessMode, setDmAccessMode] = useState<DmAccessMode>("open");
  const [requireConductAck, setRequireConductAck] = useState(true);
  const [blockExternalLinks, setBlockExternalLinks] = useState(true);
  const [maxPerMin, setMaxPerMin] = useState("10");
  const [strikeThreshold, setStrikeThreshold] = useState("3");
  const [keywordsText, setKeywordsText] = useState("");
  const [legalEntityName, setLegalEntityName] = useState("");
  const [copyrightNotice, setCopyrightNotice] = useState("");
  const [dmcaContactEmail, setDmcaContactEmail] = useState("");
  const [r18Disclosed, setR18Disclosed] = useState(false);
  const [r18MinimumAge, setR18MinimumAge] = useState(18);
  const [r18CustomNotice, setR18CustomNotice] = useState("");
  const [policySnapshot, setPolicySnapshot] = useState("");

  const [selectedReport, setSelectedReport] = useState<ComplianceReportRecord | null>(null);
  const [triageStatus, setTriageStatus] = useState<ReportStatus>("under_review");
  const [triageNote, setTriageNote] = useState("");
  const [triageAction, setTriageAction] = useState("");

  const [blockKey, setBlockKey] = useState("");
  const [blockLabel, setBlockLabel] = useState("");
  const [blockReason, setBlockReason] = useState("");
  const [blockDuration, setBlockDuration] = useState("");
  const [unblockTarget, setUnblockTarget] = useState<MessageBlockRecord | null>(null);

  const syncPolicyForm = useCallback((ov: MerchantComplianceOverview) => {
    const next = {
      dmAccessMode: ov.policy.dmAccessMode,
      requireConductAck: ov.policy.requireConductAck,
      blockExternalLinks: ov.policy.blockExternalLinksFromCustomers,
      maxPerMin: String(ov.policy.maxMessagesPerMinute),
      strikeThreshold: String(ov.policy.autoMuteStrikeThreshold),
      keywordsText: (ov.policy.blockedKeywords ?? []).join(", "),
      legalEntityName: ov.policy.legalEntityName ?? "",
      copyrightNotice: ov.policy.copyrightNotice ?? "",
      dmcaContactEmail: ov.policy.dmcaContactEmail ?? "",
      r18Disclosed: Boolean(ov.policy.r18Disclosed),
      r18MinimumAge: ov.policy.r18MinimumAge ?? 18,
      r18CustomNotice: ov.policy.r18CustomNotice ?? "",
    };
    setDmAccessMode(next.dmAccessMode);
    setRequireConductAck(next.requireConductAck);
    setBlockExternalLinks(next.blockExternalLinks);
    setMaxPerMin(next.maxPerMin);
    setStrikeThreshold(next.strikeThreshold);
    setKeywordsText(next.keywordsText);
    setLegalEntityName(next.legalEntityName);
    setCopyrightNotice(next.copyrightNotice);
    setDmcaContactEmail(next.dmcaContactEmail);
    setR18Disclosed(next.r18Disclosed);
    setR18MinimumAge(next.r18MinimumAge);
    setR18CustomNotice(next.r18CustomNotice);
    setPolicySnapshot(JSON.stringify(next));
  }, []);

  const load = useCallback(async () => {
    if (!siteRef) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const ov = await getMerchantComplianceOverview(siteRef);
      setData(ov);
      syncPolicyForm(ov);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load compliance state");
    } finally {
      setLoading(false);
    }
  }, [siteRef, syncPolicyForm]);

  useEffect(() => {
    void load();
  }, [load]);

  const policyDirty = useMemo(() => {
    if (!policySnapshot) return false;
    return (
      JSON.stringify({
        dmAccessMode,
        requireConductAck,
        blockExternalLinks,
        maxPerMin,
        strikeThreshold,
        keywordsText,
        legalEntityName,
        copyrightNotice,
        dmcaContactEmail,
        r18Disclosed,
        r18MinimumAge,
        r18CustomNotice,
      }) !== policySnapshot
    );
  }, [
    policySnapshot,
    dmAccessMode,
    requireConductAck,
    blockExternalLinks,
    maxPerMin,
    strikeThreshold,
    keywordsText,
    legalEntityName,
    copyrightNotice,
    dmcaContactEmail,
    r18Disclosed,
    r18MinimumAge,
    r18CustomNotice,
  ]);

  const filteredReports = useMemo(() => {
    const list = data?.reports ?? [];
    const q = reportSearch.trim().toLowerCase();
    return list.filter((rep) => {
      if (reportStatusFilter !== "all" && rep.status !== reportStatusFilter) return false;
      if (q) {
        const hit =
          rep.reportId.toLowerCase().includes(q) ||
          rep.summary.toLowerCase().includes(q) ||
          rep.details.toLowerCase().includes(q) ||
          (rep.targetLabel ?? "").toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [data?.reports, reportSearch, reportStatusFilter]);

  async function handleSavePolicy() {
    if (!siteRef) return;
    setBusy(true);
    try {
      const keywords = keywordsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      await updateMerchantComplianceSettings(siteRef, {
        dmAccessMode,
        requireConductAck,
        blockExternalLinksFromCustomers: blockExternalLinks,
        maxMessagesPerMinute: Number.parseInt(maxPerMin || "10", 10),
        autoMuteStrikeThreshold: Number.parseInt(strikeThreshold || "3", 10),
        blockedKeywords: keywords,
        legalEntityName: legalEntityName.trim(),
        copyrightNotice: copyrightNotice.trim(),
        dmcaContactEmail: dmcaContactEmail.trim(),
        r18Disclosed,
        r18MinimumAge,
        r18CustomNotice: r18CustomNotice.trim(),
      });
      await load();
      toast({ kind: "success", title: "Compliance & DM safety settings saved" });
    } catch (err) {
      toast({
        kind: "error",
        title: "Save failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleTriageSubmit(e: FormEvent) {
    e.preventDefault();
    if (!siteRef || !selectedReport) return;
    setBusy(true);
    try {
      await triageMerchantReport(siteRef, selectedReport.reportId, {
        status: triageStatus,
        resolutionNote: triageNote.trim() || undefined,
        enforcementAction: triageAction.trim() || undefined,
      });
      setSelectedReport(null);
      await load();
      toast({ kind: "success", title: "Report updated" });
    } catch (err) {
      toast({
        kind: "error",
        title: "Triage failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateBlock(e: FormEvent) {
    e.preventDefault();
    if (!siteRef || !blockKey.trim() || !blockReason.trim()) return;
    setBusy(true);
    try {
      const mins = blockDuration.trim() ? Number.parseInt(blockDuration, 10) : undefined;
      await createMerchantBlock(siteRef, {
        targetKey: blockKey.trim(),
        targetLabel: blockLabel.trim() || undefined,
        reason: blockReason.trim(),
        ...(mins && mins > 0 ? { durationMinutes: mins } : {}),
      });
      setBlockKey("");
      setBlockLabel("");
      setBlockReason("");
      setBlockDuration("");
      await load();
      toast({ kind: "success", title: "Message block created" });
    } catch (err) {
      toast({
        kind: "error",
        title: "Could not block account",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  if (!activeStore) {
    return (
      <NoStoreState description="Select or create a store to manage compliance, copyright notices, and DM anti-harassment controls." />
    );
  }
  if (loading && !data) {
    return (
      <div className="space-y-6">
        <PageHeader
          title={t("console.page.compliance")}
          description={t("console.ext.compliance.subtitle")}
        />
        <KpiGridSkeleton count={4} label={t("common.loading")} />
      </div>
    );
  }
  if (error) return <ErrorState message={error} onRetry={() => void load()} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("console.page.compliance")}
        description={t("console.ext.compliance.subtitle")}
      />

      {data?.policy.operatorDmLocked && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-xs"
        >
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
          <div>
            <div className="font-semibold text-foreground">
              Storefront Direct Messaging Locked by GALX Operator
            </div>
            <p className="text-muted-foreground">
              {data.policy.operatorLockReason ||
                "Contact GALX Trust & Safety to review pending compliance enforcement."}
            </p>
          </div>
        </div>
      )}

      {(data?.confidentialOperatorReportsCount ?? 0) > 0 && (
        <div className="flex items-center gap-2 rounded-xl border border-border bg-muted/35 px-4 py-2.5 text-xs text-muted-foreground">
          <ShieldAlert className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <span>
            {data?.confidentialOperatorReportsCount} confidential report(s) escalated directly to
            GALX Trust &amp; Safety are withheld from storefront view to protect reporter safety.
          </span>
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card>
          <CardBody className="space-y-1">
            <div className="text-xs text-muted-foreground">Open / Reviewing</div>
            <div className="text-2xl font-bold">{data?.stats.openReports ?? 0}</div>
          </CardBody>
        </Card>
        <Card>
          <CardBody className="space-y-1">
            <div className="text-xs text-muted-foreground">Escalated to GALX</div>
            <div className="text-2xl font-bold">{data?.stats.escalatedReports ?? 0}</div>
          </CardBody>
        </Card>
        <Card>
          <CardBody className="space-y-1">
            <div className="text-xs text-muted-foreground">Active Message Blocks</div>
            <div className="text-2xl font-bold">{data?.stats.activeBlocks ?? 0}</div>
          </CardBody>
        </Card>
        <Card>
          <CardBody className="space-y-1">
            <div className="text-xs text-muted-foreground">Customer Opt-Out Blocks</div>
            <div className="text-2xl font-bold">{data?.stats.selfBlockedCustomers ?? 0}</div>
          </CardBody>
        </Card>
      </div>

      <ConsoleSectionNav
        ariaLabel="Compliance management sections"
        items={[
          {
            id: "reports",
            label: `Reports (${data?.stats.totalReports ?? 0})`,
            to: ROUTES.consoleCompliance,
            end: true,
            icon: FileWarning,
          },
          {
            id: "policy",
            label: `${t("console.ext.compliance.policyTab")}${policyDirty ? " •" : ""}`,
            to: ROUTES.consoleComplianceSection("policy"),
            icon: ShieldAlert,
          },
          {
            id: "blocks",
            label: `Blocks (${data?.stats.activeBlocks ?? 0})`,
            to: ROUTES.consoleComplianceSection("blocks"),
            icon: Ban,
          },
          {
            id: "events",
            label: `Safety Log (${data?.stats.safetyInterceptions ?? 0})`,
            to: ROUTES.consoleComplianceSection("events"),
            icon: Lock,
          },
        ]}
      />

      {tab === "reports" && (
        <div className="space-y-4">
          {(data?.reports.length ?? 0) > 0 && (
            <FilterToolbar
              searchValue={reportSearch}
              onSearchChange={setReportSearch}
              searchPlaceholder="Filter reports by ID, summary, or target…"
              searchAriaLabel="Search compliance reports"
              totalCount={data?.reports.length ?? 0}
              filteredCount={filteredReports.length}
              hasActiveFilters={Boolean(reportSearch.trim()) || reportStatusFilter !== "all"}
              onResetFilters={() => {
                setReportSearch("");
                setReportStatusFilter("all");
              }}
            >
              <Select
                aria-label="Filter reports by status"
                value={reportStatusFilter}
                onChange={(e) => setReportStatusFilter(e.target.value)}
                className="w-44"
              >
                <option value="all">{t("admin.ext.common.allStatuses")}</option>
                <option value="open">{t("console.ext.common.open")}</option>
                <option value="under_review">{t("admin.ext.common.underReview")}</option>
                <option value="escalated">{t("admin.ext.common.escalated")}</option>
                <option value="action_taken">{t("admin.ext.common.actionTaken")}</option>
                <option value="dismissed">{t("admin.ext.common.dismissed")}</option>
              </Select>
            </FilterToolbar>
          )}

          <Card>
            <CardHeader
              title="Storefront Compliance Reports"
              description="Review reports filed on products, digital downloads, eBooks, and direct messages."
            />
            <CardBody className="divide-y divide-border p-0">
              {!data || data.reports.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    headingLevel="h3"
                    title="No compliance reports recorded"
                    description="Storefront copyright, DMCA, and conduct reports submitted by shoppers will appear here."
                  />
                </div>
              ) : filteredReports.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    headingLevel="h3"
                    title="No reports match your filters"
                    description="Clear your search query or status filter."
                    action={
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setReportSearch("");
                          setReportStatusFilter("all");
                        }}
                      >
                        {t("console.ext.common.clearFilters")}
                      </Button>
                    }
                  />
                </div>
              ) : (
                filteredReports.map((rep) => (
                  <div
                    key={rep.reportId}
                    className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 text-xs"
                  >
                    <div className="space-y-1 max-w-2xl">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-foreground">
                          {rep.reportId}
                        </span>
                        <Badge tone={statusTone(rep.status)}>
                          {formatStatusLabel(rep.status)}
                        </Badge>
                        <Badge tone={statusTone(rep.severity)}>
                          {formatStatusLabel(rep.severity)}
                        </Badge>
                        <Badge tone="neutral">{formatStatusLabel(rep.category)}</Badge>
                        <Badge tone="neutral">{formatStatusLabel(rep.targetKind)}</Badge>
                        {rep.escalatedToOperator && <Badge tone="primary">GALX Escalated</Badge>}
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
                        Filed {formatDate(rep.createdAt)}
                        {rep.targetLabel ? ` · Target: ${rep.targetLabel}` : ""}
                        {rep.reviewedBy ? ` · Reviewed by ${rep.reviewedBy}` : ""}
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setSelectedReport(rep);
                        setTriageStatus(rep.status);
                        setTriageNote(rep.resolutionNote ?? "");
                        setTriageAction(rep.enforcementAction ?? "");
                      }}
                    >
                      Inspect &amp; Triage
                    </Button>
                  </div>
                ))
              )}
            </CardBody>
          </Card>
        </div>
      )}

      {tab === "policy" && (
        <CompliancePolicyTab
          storeName={activeStore.name}
          dmAccessMode={dmAccessMode}
          requireConductAck={requireConductAck}
          blockExternalLinks={blockExternalLinks}
          maxPerMin={maxPerMin}
          strikeThreshold={strikeThreshold}
          keywordsText={keywordsText}
          legalEntityName={legalEntityName}
          copyrightNotice={copyrightNotice}
          dmcaContactEmail={dmcaContactEmail}
          r18Disclosed={r18Disclosed}
          r18MinimumAge={r18MinimumAge}
          r18CustomNotice={r18CustomNotice}
          dirty={policyDirty}
          busy={busy}
          onDmAccessModeChange={setDmAccessMode}
          onRequireConductAckChange={setRequireConductAck}
          onBlockExternalLinksChange={setBlockExternalLinks}
          onMaxPerMinChange={setMaxPerMin}
          onStrikeThresholdChange={setStrikeThreshold}
          onKeywordsTextChange={setKeywordsText}
          onLegalEntityNameChange={setLegalEntityName}
          onCopyrightNoticeChange={setCopyrightNotice}
          onDmcaContactEmailChange={setDmcaContactEmail}
          onR18DisclosedChange={setR18Disclosed}
          onR18MinimumAgeChange={setR18MinimumAge}
          onR18CustomNoticeChange={setR18CustomNotice}
          onDiscard={() => data && syncPolicyForm(data)}
          onSave={handleSavePolicy}
        />
      )}

      {tab === "blocks" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-5">
            <CardHeader
              title="Block or Mute a Customer / Visitor"
              description="Target key matches viewer IDs (user or visitor keys shown in DM threads)."
            />
            <CardBody>
              <form onSubmit={(e) => void handleCreateBlock(e)} className="space-y-3 text-xs">
                <Field label="Target ID / Key" htmlFor="blk-key" required>
                  <Input
                    id="blk-key"
                    required
                    placeholder="v:guest or u:..."
                    value={blockKey}
                    onChange={(e) => setBlockKey(e.target.value)}
                  />
                </Field>
                <Field label="Display Label (optional)" htmlFor="blk-lbl">
                  <Input
                    id="blk-lbl"
                    placeholder="Customer display name"
                    value={blockLabel}
                    onChange={(e) => setBlockLabel(e.target.value)}
                  />
                </Field>
                <Field label={t("console.ext.common.reason")} htmlFor="blk-reason" required>
                  <Input
                    id="blk-reason"
                    required
                    placeholder="Abusive conduct in DMs"
                    value={blockReason}
                    onChange={(e) => setBlockReason(e.target.value)}
                  />
                </Field>
                <Field label="Duration (minutes, blank = permanent)" htmlFor="blk-dur">
                  <Input
                    id="blk-dur"
                    type="number"
                    min={1}
                    placeholder="1440 for 24h mute"
                    value={blockDuration}
                    onChange={(e) => setBlockDuration(e.target.value)}
                  />
                </Field>
                <Button type="submit" size="sm" loading={busy} className="w-full">
                  <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                  Apply Message Block
                </Button>
              </form>
            </CardBody>
          </Card>

          <Card className="lg:col-span-7">
            <CardHeader title="Active & Historical Blocks" />
            <CardBody className="divide-y divide-border p-0">
              {!data || data.blocks.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    headingLevel="h3"
                    title="No message blocks"
                    description="Blocked visitors and temporary mutes appear here."
                  />
                </div>
              ) : (
                data.blocks.map((blk) => (
                  <div
                    key={blk.blockId}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-semibold text-foreground">
                          {blk.targetLabel || blk.targetKey}
                        </span>
                        <Badge tone={blk.blockerRole === "operator" ? "destructive" : "warning"}>
                          {formatStatusLabel(blk.blockerRole)}
                        </Badge>
                        <Badge tone="neutral">{formatStatusLabel(blk.scope)}</Badge>
                      </div>
                      <div className="text-muted-foreground">{blk.reason}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {blk.expiresAt
                          ? `Expires ${formatDate(blk.expiresAt)}`
                          : "Permanent until lifted"}
                      </div>
                    </div>
                    {blk.scope === "store" && blk.blockerRole !== "operator" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        loading={busy}
                        onClick={() => setUnblockTarget(blk)}
                      >
                        Unblock
                      </Button>
                    ) : (
                      <Badge tone="neutral">Operator Controlled</Badge>
                    )}
                  </div>
                ))
              )}
            </CardBody>
          </Card>
        </div>
      )}

      {tab === "events" && (
        <Card>
          <CardHeader
            title="Automated Anti-Harassment & Spam Interceptions"
            description="Server-side blocked threats, external link attempts, and automatic cooldowns."
            actions={<FileWarning className="h-4 w-4 text-primary" aria-hidden="true" />}
          />
          <CardBody className="divide-y divide-border p-0">
            {!data || data.safetyEvents.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  headingLevel="h3"
                  title="No safety interceptions logged yet"
                  description="Blocked spam, external URLs, and rate-limit events appear here automatically."
                />
              </div>
            ) : (
              data.safetyEvents.map((ev) => (
                <div
                  key={ev.eventId}
                  className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <Badge tone="warning">{formatStatusLabel(ev.kind)}</Badge>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {ev.actorKey}
                      </span>
                    </div>
                    <div className="text-foreground">{ev.detail}</div>
                  </div>
                  <span className="text-[11px] text-muted-foreground">
                    {formatDate(ev.createdAt)}
                  </span>
                </div>
              ))
            )}
          </CardBody>
        </Card>
      )}

      <ComplianceTriageModal
        selectedReport={selectedReport}
        triageStatus={triageStatus}
        triageAction={triageAction}
        triageNote={triageNote}
        busy={busy}
        onClose={() => setSelectedReport(null)}
        onStatusChange={setTriageStatus}
        onActionChange={setTriageAction}
        onNoteChange={setTriageNote}
        onSubmit={(e) => void handleTriageSubmit(e)}
      />

      <ConfirmDialog
        open={Boolean(unblockTarget)}
        onClose={() => setUnblockTarget(null)}
        tone="warning"
        title={`Unblock ${unblockTarget?.targetLabel || unblockTarget?.targetKey || "account"}?`}
        description="This participant will be able to send direct messages to your storefront again."
        confirmLabel="Unblock"
        loading={busy}
        onConfirm={async () => {
          if (!siteRef || !unblockTarget) return;
          const target = unblockTarget;
          setUnblockTarget(null);
          setBusy(true);
          try {
            await deleteMerchantBlock(siteRef, target.blockId);
            await load();
            toast({ kind: "success", title: "Block removed" });
          } catch (err) {
            toast({
              kind: "error",
              title: "Cannot remove block",
              description: err instanceof Error ? err.message : "Error",
            });
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
}
