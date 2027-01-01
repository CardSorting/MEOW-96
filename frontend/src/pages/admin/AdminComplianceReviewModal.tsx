// [LAYER: UI]
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { ExternalLink } from "lucide-react";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Field, Input, Select, Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useI18n } from "@/i18n/context";
import { formatDateTime } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import { sanitizeExternalUrl } from "@/lib/socials";
import type {
  ComplianceReportRecord,
  DelegationTarget,
  EnforcementTier,
  ReportStatus,
} from "@/types/galx";

interface AdminComplianceReviewModalProps {
  report: ComplianceReportRecord | null;
  busy: boolean;
  opStatus: ReportStatus;
  setOpStatus: (status: ReportStatus) => void;
  opDelegation: DelegationTarget;
  setOpDelegation: (target: DelegationTarget) => void;
  opEnforcementTier: EnforcementTier;
  setOpEnforcementTier: (tier: EnforcementTier) => void;
  opAction: string;
  setOpAction: (action: string) => void;
  opNote: string;
  setOpNote: (note: string) => void;
  lockDms: boolean;
  setLockDms: (locked: boolean) => void;
  alsoBlockActor: boolean;
  setAlsoBlockActor: (block: boolean) => void;
  blockTargetKey: string;
  setBlockTargetKey: (key: string) => void;
  blockScope: "store" | "platform";
  setBlockScope: (scope: "store" | "platform") => void;
  onClose: () => void;
  onSubmitDecision: () => Promise<void>;
}

export function AdminComplianceReviewModal({
  report,
  busy,
  opStatus,
  setOpStatus,
  opDelegation,
  setOpDelegation,
  opEnforcementTier,
  setOpEnforcementTier,
  opAction,
  setOpAction,
  opNote,
  setOpNote,
  lockDms,
  setLockDms,
  alsoBlockActor,
  setAlsoBlockActor,
  blockTargetKey,
  setBlockTargetKey,
  blockScope,
  setBlockScope,
  onClose,
  onSubmitDecision,
}: AdminComplianceReviewModalProps) {
  const { t } = useI18n();
  const [confirmOpen, setConfirmOpen] = useState(false);

  const needsHighImpactConfirm =
    (alsoBlockActor && blockScope === "platform" && blockTargetKey.trim().length > 0) ||
    lockDms;

  const trimmedTarget = blockTargetKey.trim();
  const isReporterKeyCopy = Boolean(
    report && trimmedTarget && trimmedTarget === report.reporterKey,
  );

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    if (!report) return;
    if (alsoBlockActor && !trimmedTarget) return;
    if (needsHighImpactConfirm) {
      setConfirmOpen(true);
      return;
    }
    void onSubmitDecision();
  }

  const safeTargetUrl = report?.targetUrl ? sanitizeExternalUrl(report.targetUrl) : "";

  return (
    <>
      <Modal
        open={Boolean(report)}
        onClose={onClose}
        maxWidth="max-w-2xl"
        title={t("admin.ext.compliance.reviewTitle", { id: report?.reportId ?? "" })}
        description={report?.summary}
      >
        {report && (
          <form onSubmit={handleFormSubmit} className="space-y-4 text-xs">
            <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone={statusTone(report.status)}>
                  {formatStatusLabel(report.status)}
                </Badge>
                <Badge tone="neutral">{formatStatusLabel(report.category)}</Badge>
                <Badge tone="neutral">{formatStatusLabel(report.targetKind)}</Badge>
                <Link
                  to={ROUTES.storeRoot(report.siteSlug)}
                  className="inline-flex items-center gap-1 rounded-full bg-background px-2 py-0.5 text-[11px] font-medium text-primary hover:underline"
                >
                  Store: {report.siteSlug}
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </Link>
              </div>

              <p className="whitespace-pre-line text-foreground">{report.details}</p>

              <div className="grid gap-1.5 rounded border border-border bg-background/70 p-2.5 text-[11px] text-muted-foreground sm:grid-cols-2">
                <div>
                  <span className="font-medium text-foreground">Reporter Role:</span>{" "}
                  {report.reporterRole}
                </div>
                <div>
                  <span className="font-medium text-foreground">Reporter Key:</span>{" "}
                  <span className="font-mono">{report.reporterKey}</span>
                </div>
                {report.reporterName && (
                  <div>
                    <span className="font-medium text-foreground">Reporter Name:</span>{" "}
                    {report.reporterName}
                  </div>
                )}
                {report.reporterEmail && (
                  <div>
                    <span className="font-medium text-foreground">Reporter Email:</span>{" "}
                    {report.reporterEmail}
                  </div>
                )}
                {report.targetId && (
                  <div>
                    <span className="font-medium text-foreground">Target ID:</span>{" "}
                    <span className="font-mono">{report.targetId}</span>
                  </div>
                )}
                {report.targetLabel && (
                  <div>
                    <span className="font-medium text-foreground">Target Label:</span>{" "}
                    {report.targetLabel}
                  </div>
                )}
                {safeTargetUrl && (
                  <div className="sm:col-span-2 break-all">
                    <span className="font-medium text-foreground">Reported URL:</span>{" "}
                    <a
                      href={safeTargetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-primary hover:underline"
                    >
                      {safeTargetUrl}
                      <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                    </a>
                  </div>
                )}
              </div>

              {report.evidenceUrls && report.evidenceUrls.length > 0 && (
                <div className="rounded border border-border bg-background/70 p-2.5 space-y-1">
                  <div className="font-semibold text-foreground">Submitted Evidence URLs</div>
                  <ul className="space-y-1">
                    {report.evidenceUrls.map((rawUrl, i) => {
                      const safeUrl = sanitizeExternalUrl(rawUrl);
                      return (
                        <li key={`${rawUrl}-${i}`} className="break-all text-[11px]">
                          {safeUrl ? (
                            <a
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-primary hover:underline"
                            >
                              {safeUrl}
                              <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                            </a>
                          ) : (
                            <span className="font-mono text-muted-foreground">{rawUrl}</span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              {report.copyrightClaim && (
                <div className="rounded border border-amber-300 bg-amber-50/70 p-2.5 space-y-1 dark:border-amber-800 dark:bg-amber-950/20">
                  <div className="font-semibold">DMCA Claim Verification</div>
                  <div>Owner: {report.copyrightClaim.rightsOwnerName}</div>
                  <div>Work: {report.copyrightClaim.originalWorkDescription}</div>
                  <div>Signature: {report.copyrightClaim.electronicSignature}</div>
                </div>
              )}

              {report.fraudClaim && (
                <div className="rounded border border-rose-300 bg-rose-50/70 p-2.5 space-y-1 dark:border-rose-800 dark:bg-rose-950/20">
                  <div className="font-semibold">Fraud / Staff Impersonation Metadata</div>
                  {report.fraudClaim.impersonatedRole && (
                    <div>Impersonated Role: {report.fraudClaim.impersonatedRole}</div>
                  )}
                  {report.fraudClaim.claimedIdentity && (
                    <div>Claimed Identity: {report.fraudClaim.claimedIdentity}</div>
                  )}
                  {report.fraudClaim.requestedPaymentMethod && (
                    <div>Requested Payment: {report.fraudClaim.requestedPaymentMethod}</div>
                  )}
                  {report.fraudClaim.requestedSensitiveData && (
                    <div>Requested Data: {report.fraudClaim.requestedSensitiveData}</div>
                  )}
                  {report.fraudClaim.suspectedPhishingUrl && (
                    <div className="break-all">Phishing URL: {report.fraudClaim.suspectedPhishingUrl}</div>
                  )}
                </div>
              )}

              {report.auditTrail.length > 0 && (
                <div className="border-t border-border pt-2 space-y-1">
                  <div className="font-semibold text-muted-foreground">Audit Trail</div>
                  {report.auditTrail.map((entry, idx) => (
                    <div key={`${entry.at}-${idx}`} className="text-[11px] text-muted-foreground">
                      {formatDateTime(entry.at)} · {entry.actor} · {entry.action}
                      {entry.note ? ` (${entry.note})` : ""}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("common.status")} htmlFor="op-act-status">
                <Select
                  id="op-act-status"
                  value={opStatus}
                  onChange={(e) => setOpStatus(e.target.value as ReportStatus)}
                >
                  <option value="open">{t("console.ext.common.open")}</option>
                  <option value="under_review">{t("admin.ext.common.underReview")}</option>
                  <option value="escalated">{t("admin.ext.common.escalated")}</option>
                  <option value="action_taken">{t("admin.ext.common.actionTaken")}</option>
                  <option value="dismissed">{t("admin.ext.common.dismissed")}</option>
                </Select>
              </Field>
              <Field label="Enforcement Action" htmlFor="op-act-name">
                <Input
                  id="op-act-name"
                  placeholder="e.g. Warning issued / DMCA takedown"
                  value={opAction}
                  onChange={(e) => setOpAction(e.target.value)}
                />
              </Field>
              <Field
                label="Delegate To"
                htmlFor="op-act-delegate"
                hint="Delegate store-level matters back to the merchant to avoid overbearing locks."
              >
                <Select
                  id="op-act-delegate"
                  value={opDelegation}
                  onChange={(e) => setOpDelegation(e.target.value as DelegationTarget)}
                >
                  <option value="trust_and_safety">GALX Trust &amp; Safety</option>
                  <option value="legal_dmca">GALX Legal / DMCA Desk</option>
                  <option value="platform_admin">Platform Admin</option>
                  <option value="storefront_merchant">
                    Delegate Back to Storefront Merchant
                  </option>
                </Select>
              </Field>
              <Field
                label="Graduated Enforcement Tier"
                htmlFor="op-act-tier"
                hint="Proportional response: prefer warnings or 24h cooldowns before restrictions."
              >
                <Select
                  id="op-act-tier"
                  value={opEnforcementTier}
                  onChange={(e) => setOpEnforcementTier(e.target.value as EnforcementTier)}
                >
                  <option value="none">No Enforcement Action</option>
                  <option value="notice_warning">Notice / Warning (Non-disruptive)</option>
                  <option value="temporary_cooldown">Temporary 24h Cooldown</option>
                  <option value="store_restriction">Storefront Restriction</option>
                  <option value="platform_suspension">Platform Suspension</option>
                </Select>
              </Field>
            </div>

            <Field label="Operator Resolution Note" htmlFor="op-act-note">
              <Textarea
                id="op-act-note"
                rows={2}
                value={opNote}
                onChange={(e) => setOpNote(e.target.value)}
              />
            </Field>

            <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={lockDms}
                  onChange={(e) => setLockDms(e.target.checked)}
                />
                <span>Lock direct messaging on storefront ({report.siteSlug})</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={alsoBlockActor}
                  onChange={(e) => setAlsoBlockActor(e.target.checked)}
                />
                <span>Apply operator message block to target actor</span>
              </label>
              {alsoBlockActor && (
                <div className="space-y-2 pt-1">
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Field
                      label="Block Target Actor Key"
                      htmlFor="op-review-block-key"
                      required
                      hint="Enter the offending account/user key (do not copy the reporter key)."
                      error={
                        isReporterKeyCopy
                          ? "Warning: This matches the reporter's key. Verify before blocking."
                          : undefined
                      }
                    >
                      <Input
                        id="op-review-block-key"
                        required
                        value={blockTargetKey}
                        onChange={(e) => setBlockTargetKey(e.target.value)}
                        placeholder="u:... or v:..."
                      />
                    </Field>
                    <Field label="Block Scope" htmlFor="op-review-block-scope">
                      <Select
                        id="op-review-block-scope"
                        value={blockScope}
                        onChange={(e) => setBlockScope(e.target.value as "store" | "platform")}
                      >
                        <option value="store">Store Block</option>
                        <option value="platform">Platform-Wide Block</option>
                      </Select>
                    </Field>
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={onClose}>
                {t("common.cancel")}
              </Button>
              <Button type="submit" size="sm" loading={busy}>
                {t("admin.ext.compliance.applyDecision")}
              </Button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={async () => {
          setConfirmOpen(false);
          await onSubmitDecision();
        }}
        tone="destructive"
        title="Confirm High-Impact Enforcement Action"
        description={`Apply compliance enforcement to report ${report?.reportId ?? ""}?`}
        consequences={[
          ...(lockDms
            ? [`Locks all direct messaging on storefront "${report?.siteSlug ?? ""}".`]
            : []),
          ...(alsoBlockActor && trimmedTarget
            ? [
                `Applies a ${blockScope === "platform" ? "PLATFORM-WIDE" : "store-scoped"} block on actor key "${trimmedTarget}".`,
              ]
            : []),
        ]}
        confirmLabel="Confirm Enforcement"
        confirmTextMatch={
          alsoBlockActor && blockScope === "platform" ? "CONFIRM" : undefined
        }
        loading={busy}
      />
    </>
  );
}
