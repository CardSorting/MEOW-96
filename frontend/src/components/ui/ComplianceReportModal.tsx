// [LAYER: UI]
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { AlertTriangle, CheckCircle2, Flag, RefreshCw, ShieldAlert } from "lucide-react";
import { Link } from "react-router-dom";
import { getComplianceReportStatus, submitComplianceReport } from "@/api/compliance";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import type { TranslationKey } from "@/i18n/types";
import { ROUTES } from "@/lib/routes";
import {
  REPORT_CATEGORY_OPTIONS,
  type ReportPreset,
} from "@/lib/storefront-policies";
import type {
  ComplianceReportRecord,
  ReportCategory,
  ReportTargetKind,
} from "@/types/galx";

const TARGET_KIND_LABELS: Record<ReportTargetKind, string> = {
  storefront: "Storefront",
  product: "Product Listing",
  direct_message: "Direct Message",
  digital_asset: "Digital Asset",
  ebook: "eBook Publication",
  media: "Audio / Video Media",
  bio_link: "Link in Bio",
  customer: "Customer Account",
};

export function ComplianceReportModal({
  open,
  onClose,
  slug,
  storeName,
  preset,
  onSelfBlocked,
}: {
  open: boolean;
  onClose: () => void;
  slug: string;
  storeName: string;
  preset?: ReportPreset | null;
  onSelfBlocked?: () => void;
}) {
  const { toast } = useToast();
  const { t } = useI18n();
  const radioRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const [category, setCategory] = useState<ReportCategory>(
    preset?.defaultCategory ?? "harassment_abuse",
  );
  const [targetKind, setTargetKind] = useState<ReportTargetKind>(
    preset?.targetKind ?? "storefront",
  );
  const [summary, setSummary] = useState("");
  const [details, setDetails] = useState("");
  const [evidenceText, setEvidenceText] = useState("");
  const [reporterName, setReporterName] = useState("");
  const [reporterEmail, setReporterEmail] = useState("");
  const [hideFromTenant, setHideFromTenant] = useState(false);
  const [alsoBlockStorefront, setAlsoBlockStorefront] = useState(false);

  // DMCA / Copyright claim fields
  const [rightsOwnerName, setRightsOwnerName] = useState("");
  const [originalWorkDescription, setOriginalWorkDescription] = useState("");
  const [originalWorkUrl, setOriginalWorkUrl] = useState("");
  const [goodFaithAttestation, setGoodFaithAttestation] = useState(false);
  const [perjuryAttestation, setPerjuryAttestation] = useState(false);
  const [electronicSignature, setElectronicSignature] = useState("");

  // Fraud / Impersonation claim fields
  const [impersonatedRole, setImpersonatedRole] = useState("");
  const [claimedIdentity, setClaimedIdentity] = useState("");
  const [requestedPaymentMethod, setRequestedPaymentMethod] = useState("");
  const [requestedSensitiveData, setRequestedSensitiveData] = useState("");
  const [suspectedPhishingUrl, setSuspectedPhishingUrl] = useState("");

  const [busy, setBusy] = useState(false);
  const [statusChecking, setStatusChecking] = useState(false);
  const [receipt, setReceipt] = useState<ComplianceReportRecord | null>(null);

  useEffect(() => {
    if (!open) return;
    setCategory(preset?.defaultCategory ?? "harassment_abuse");
    setTargetKind(preset?.targetKind ?? "storefront");
    setSummary("");
    setDetails("");
    setEvidenceText("");
    setHideFromTenant(false);
    setAlsoBlockStorefront(false);
    setRightsOwnerName("");
    setOriginalWorkDescription("");
    setOriginalWorkUrl("");
    setGoodFaithAttestation(false);
    setPerjuryAttestation(false);
    setElectronicSignature("");
    setImpersonatedRole("");
    setClaimedIdentity("");
    setRequestedPaymentMethod("");
    setRequestedSensitiveData("");
    setSuspectedPhishingUrl("");
    setReceipt(null);
  }, [open, preset]);

  const activeCategoryMeta =
    REPORT_CATEGORY_OPTIONS.find((opt) => opt.value === category) ??
    REPORT_CATEGORY_OPTIONS[0];
  const isCopyright = category === "copyright_ip";
  const isFraudOrImpersonation = category === "impersonation" || category === "spam_scam";
  const showBlockOption =
    targetKind === "direct_message" ||
    targetKind === "storefront" ||
    category === "harassment_abuse" ||
    category === "direct_message_abuse" ||
    isFraudOrImpersonation;

  const hasFraudFields = Boolean(
    impersonatedRole.trim() ||
      claimedIdentity.trim() ||
      requestedPaymentMethod.trim() ||
      requestedSensitiveData.trim() ||
      suspectedPhishingUrl.trim(),
  );

  async function handleCheckReceiptStatus() {
    if (!receipt) return;
    setStatusChecking(true);
    try {
      const res = await getComplianceReportStatus(slug, receipt.reportId);
      setReceipt((prev) =>
        prev
          ? {
              ...prev,
              status: res.report.status,
              escalatedToOperator: res.report.escalatedToOperator,
              resolutionNote: res.report.resolutionNote ?? prev.resolutionNote,
              enforcementAction: res.report.enforcementAction ?? prev.enforcementAction,
              updatedAt: res.report.updatedAt,
            }
          : prev,
      );
      toast({ kind: "info", title: `Status: ${res.report.status}` });
    } catch (err) {
      toast({
        kind: "error",
        title: "Status lookup unavailable",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setStatusChecking(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const evidenceUrls = evidenceText
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);

    setBusy(true);
    try {
      const res = await submitComplianceReport(slug, {
        category,
        targetKind,
        targetId: preset?.targetId,
        targetLabel: preset?.targetLabel,
        targetUrl:
          preset?.targetUrl ||
          (typeof window !== "undefined" ? window.location.href : undefined),
        summary: summary.trim(),
        details: details.trim(),
        evidenceUrls,
        reporterName: reporterName.trim() || undefined,
        reporterEmail: reporterEmail.trim() || undefined,
        hideFromTenant,
        alsoBlockStorefront: showBlockOption && alsoBlockStorefront,
        ...(isCopyright
          ? {
              copyrightClaim: {
                rightsOwnerName: rightsOwnerName.trim(),
                originalWorkDescription: originalWorkDescription.trim(),
                originalWorkUrl: originalWorkUrl.trim() || undefined,
                goodFaithAttestation,
                perjuryAttestation,
                electronicSignature: electronicSignature.trim(),
              },
            }
          : {}),
        ...(isFraudOrImpersonation && hasFraudFields
          ? {
              fraudClaim: {
                impersonatedRole: impersonatedRole.trim() || undefined,
                claimedIdentity: claimedIdentity.trim() || undefined,
                requestedPaymentMethod: requestedPaymentMethod.trim() || undefined,
                requestedSensitiveData: requestedSensitiveData.trim() || undefined,
                suspectedPhishingUrl: suspectedPhishingUrl.trim() || undefined,
              },
            }
          : {}),
      });
      setReceipt(res.report);
      if (showBlockOption && alsoBlockStorefront) {
        onSelfBlocked?.();
      }
      toast({
        kind: "success",
        title: t("report.receiptTitle"),
        description: res.report.reportId,
      });
    } catch (err) {
      toast({
        kind: "error",
        title: t("ui.report.submitError"),
        description: err instanceof Error ? err.message : t("common.errorTitle"),
      });
    } finally {
      setBusy(false);
    }
  }

  function handleCategoryKeyDown(e: KeyboardEvent<HTMLButtonElement>, idx: number) {
    const count = REPORT_CATEGORY_OPTIONS.length;
    let nextIdx: number | null = null;
    if (e.key === "ArrowDown" || e.key === "ArrowRight") {
      nextIdx = (idx + 1) % count;
    } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
      nextIdx = (idx - 1 + count) % count;
    }
    if (nextIdx !== null) {
      e.preventDefault();
      const nextOpt = REPORT_CATEGORY_OPTIONS[nextIdx];
      if (nextOpt) {
        setCategory(nextOpt.value);
        radioRefs.current[nextIdx]?.focus();
      }
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      maxWidth="max-w-2xl"
      title={
        receipt
          ? t("report.receiptTitle")
          : t("report.modalTitle", { storeName })
      }
      description={
        receipt
          ? t("report.receiptDesc")
          : t("report.modalDesc")
      }
    >
      {receipt ? (
        <div className="space-y-5 text-xs">
          <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900 dark:bg-emerald-950/30">
            <CheckCircle2
              className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <div className="text-sm font-semibold text-foreground">
                {t("ui.report.logged", { id: receipt.reportId })}
              </div>
              <p className="leading-relaxed text-muted-foreground">
                {receipt.hideFromTenant
                  ? t("ui.report.confidentialReceipt")
                  : receipt.escalatedToOperator
                    ? t("ui.report.escalatedReceipt")
                    : t("ui.report.queuedReceipt")}
              </p>
            </div>
          </div>

          <div className="grid gap-3 rounded-xl border border-border bg-muted/30 p-4 sm:grid-cols-2">
            <div>
              <div className="text-[11px] text-muted-foreground">{t("ui.report.referenceId")}</div>
              <div className="font-mono font-semibold text-foreground">{receipt.reportId}</div>
            </div>
            <div>
              <div className="text-[11px] text-muted-foreground">{t("ui.report.routingStatus")}</div>
              <div className="mt-0.5 flex flex-wrap gap-1.5">
                <Badge tone="warning">{receipt.status}</Badge>
                <Badge tone={receipt.severity === "critical" || receipt.severity === "high" ? "destructive" : "neutral"}>
                  {receipt.severity}
                </Badge>
              </div>
            </div>
            <div className="sm:col-span-2">
              <div className="text-[11px] text-muted-foreground">{t("ui.report.summary")}</div>
              <div className="font-medium text-foreground">{receipt.summary}</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4 text-[11px] text-muted-foreground">
            <div className="flex gap-3">
              <Link
                to={ROUTES.storePage(slug, "copyright")}
                onClick={onClose}
                className="underline hover:text-foreground"
              >
                {t("store.footer.copyrightDmca")}
              </Link>
              <Link
                to={ROUTES.storePage(slug, "conduct")}
                onClick={onClose}
                className="underline hover:text-foreground"
              >
                {t("store.footer.conductSafety")}
              </Link>
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                loading={statusChecking}
                onClick={() => void handleCheckReceiptStatus()}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                {t("report.refreshStatus")}
              </Button>
              <Button type="button" size="sm" onClick={onClose}>
                {t("common.done")}
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 text-xs">
          {/* Target context pill */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2">
            <div className="flex items-center gap-2">
              <Flag className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span className="font-semibold text-foreground">
                {t("report.targetLabel", {
                  target: t(`report.target.${targetKind}` as TranslationKey) || TARGET_KIND_LABELS[targetKind],
                })}
              </span>
              {preset?.targetLabel && (
                <span className="max-w-[260px] truncate text-muted-foreground">
                  · {preset.targetLabel}
                </span>
              )}
            </div>
            {!preset?.targetKind && (
              <Select
                aria-label={t("report.targetTypeAria")}
                value={targetKind}
                onChange={(e) => setTargetKind(e.target.value as ReportTargetKind)}
                className="h-7 w-auto text-xs"
              >
                <option value="storefront">{t("report.target.storefront")}</option>
                <option value="product">{t("report.target.product")}</option>
                <option value="direct_message">{t("report.target.direct_message")}</option>
                <option value="ebook">{t("report.target.ebook")}</option>
                <option value="digital_asset">{t("report.target.digital_asset")}</option>
                <option value="bio_link">{t("report.target.bio_link")}</option>
              </Select>
            )}
          </div>

          {/* Step 1: What is this report about? */}
          <div className="space-y-2">
            <div id="rep-cat-heading" className="text-xs font-semibold text-foreground">
              {t("report.step1")}
            </div>
            <div
              className="grid gap-2 sm:grid-cols-2"
              role="radiogroup"
              aria-labelledby="rep-cat-heading"
            >
              {REPORT_CATEGORY_OPTIONS.map((opt, idx) => {
                const selected = category === opt.value;
                return (
                  <button
                    key={opt.value}
                    ref={(el) => {
                      radioRefs.current[idx] = el;
                    }}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => setCategory(opt.value)}
                    onKeyDown={(e) => handleCategoryKeyDown(e, idx)}
                    className={`rounded-lg border p-2.5 text-start transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      selected
                        ? "border-primary bg-accent/35"
                        : "border-border bg-card hover:bg-muted/50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">
                        {t(`report.cat.${opt.value}.label` as TranslationKey)}
                      </span>
                      <Badge
                        tone={
                          opt.severityHint === "critical" || opt.severityHint === "high"
                            ? "destructive"
                            : opt.severityHint === "medium"
                              ? "warning"
                              : "neutral"
                        }
                      >
                        {opt.severityHint}
                      </Badge>
                    </div>
                    <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
                      {t(`report.cat.${opt.value}.desc` as TranslationKey)}
                    </p>
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <ShieldAlert className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>
                {t("report.routing", {
                  routing: t(`report.cat.${activeCategoryMeta.value}.routing` as TranslationKey),
                })}
              </span>
            </div>
          </div>

          {/* Step 2: Report details */}
          <div className="space-y-3 border-t border-border pt-3">
            <Field label={t("report.summaryLabel")} htmlFor="rep-summary" required>
              <Input
                id="rep-summary"
                required
                minLength={5}
                maxLength={160}
                placeholder={t("report.summaryPlaceholder")}
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
              />
            </Field>

            <Field
              label={`Detailed Explanation (${details.length}/3000)`}
              htmlFor="rep-details"
            >
              <Textarea
                id="rep-details"
                required
                minLength={10}
                maxLength={3000}
                rows={3}
                placeholder="Describe what happened, relevant dates or message behavior, and why it violates policy..."
                value={details}
                onChange={(e) => setDetails(e.target.value)}
              />
            </Field>

            <Field
              label="Evidence URLs (optional, one https:// URL per line, max 5)"
              htmlFor="rep-evidence"
            >
              <Textarea
                id="rep-evidence"
                rows={2}
                placeholder="https://..."
                value={evidenceText}
                onChange={(e) => setEvidenceText(e.target.value)}
              />
            </Field>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Your Name (optional)" htmlFor="rep-name">
                <Input
                  id="rep-name"
                  placeholder="Optional display or legal name"
                  value={reporterName}
                  onChange={(e) => setReporterName(e.target.value)}
                />
              </Field>
              <Field
                label={isCopyright ? "Contact Email (required for DMCA)" : "Contact Email (optional)"}
                htmlFor="rep-email"
              >
                <Input
                  id="rep-email"
                  type="email"
                  required={isCopyright}
                  placeholder="you@example.com"
                  value={reporterEmail}
                  onChange={(e) => setReporterEmail(e.target.value)}
                />
              </Field>
            </div>
          </div>

          {/* DMCA / Copyright Attestations */}
          {isCopyright && (
            <div className="space-y-3 rounded-xl border border-amber-300/70 bg-amber-50/50 p-3.5 dark:border-amber-800 dark:bg-amber-950/20">
              <div className="flex items-center gap-1.5 font-semibold text-foreground">
                <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden="true" />
                <span>DMCA / Copyright Infringement Notice Requirements</span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Copyright Owner / Agent Name" htmlFor="dmca-owner">
                  <Input
                    id="dmca-owner"
                    required
                    minLength={2}
                    placeholder="Legal owner or authorized agent"
                    value={rightsOwnerName}
                    onChange={(e) => setRightsOwnerName(e.target.value)}
                  />
                </Field>
                <Field label="Original Work URL (optional)" htmlFor="dmca-url">
                  <Input
                    id="dmca-url"
                    type="url"
                    placeholder="https://..."
                    value={originalWorkUrl}
                    onChange={(e) => setOriginalWorkUrl(e.target.value)}
                  />
                </Field>
              </div>
              <Field
                label="Description of Original Copyrighted Work (min 10 characters)"
                htmlFor="dmca-desc"
              >
                <Textarea
                  id="dmca-desc"
                  required
                  minLength={10}
                  rows={2}
                  placeholder="Identify the copyrighted book, artwork, software, or product..."
                  value={originalWorkDescription}
                  onChange={(e) => setOriginalWorkDescription(e.target.value)}
                />
              </Field>
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={goodFaithAttestation}
                  onChange={(e) => setGoodFaithAttestation(e.target.checked)}
                  required
                  className="mt-0.5"
                />
                <span className="leading-snug text-foreground">
                  I have a good-faith belief that the disputed use is not authorized by the
                  copyright owner, its agent, or the law.
                </span>
              </label>
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={perjuryAttestation}
                  onChange={(e) => setPerjuryAttestation(e.target.checked)}
                  required
                  className="mt-0.5"
                />
                <span className="leading-snug text-foreground">
                  Under penalty of perjury, I attest that the information in this notice is
                  accurate and that I am the rights owner or authorized to act on their behalf.
                </span>
              </label>
              <Field label="Electronic Signature (full legal name)" htmlFor="dmca-sig">
                <Input
                  id="dmca-sig"
                  required
                  minLength={2}
                  placeholder="/s/ Jane Doe"
                  value={electronicSignature}
                  onChange={(e) => setElectronicSignature(e.target.value)}
                />
              </Field>
            </div>
          )}

          {/* Fraud / Staff Impersonation Claim Panel */}
          {isFraudOrImpersonation && (
            <div className="space-y-3 rounded-xl border border-rose-300/70 bg-rose-50/50 p-3.5 dark:border-rose-800 dark:bg-rose-950/20">
              <div className="flex items-center gap-1.5 font-semibold text-foreground">
                <ShieldAlert className="h-4 w-4 text-destructive" aria-hidden="true" />
                <span>Fraud / Staff Impersonation Details (GALX Trust &amp; Safety)</span>
              </div>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                GALX staff will never request passwords, 2FA/OTP codes, or off-platform payments
                (CashApp, Venmo, Zelle, gift cards, or crypto). Share any details below to help lock
                down impersonators immediately.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Impersonated Role (optional)" htmlFor="fr-role">
                  <Select
                    id="fr-role"
                    value={impersonatedRole}
                    onChange={(e) => setImpersonatedRole(e.target.value)}
                  >
                    <option value="">Select role if applicable</option>
                    <option value="galx_staff">GALX Platform Staff / Support</option>
                    <option value="store_owner">Storefront Owner / Admin</option>
                    <option value="verified_creator">Verified Creator / Brand</option>
                    <option value="payment_processor">Billing / Security Desk</option>
                  </Select>
                </Field>
                <Field label="Claimed Name / Handle" htmlFor="fr-ident">
                  <Input
                    id="fr-ident"
                    maxLength={120}
                    placeholder="e.g. @galx_support_desk"
                    value={claimedIdentity}
                    onChange={(e) => setClaimedIdentity(e.target.value)}
                  />
                </Field>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Requested Off-Platform Payment" htmlFor="fr-pay">
                  <Input
                    id="fr-pay"
                    maxLength={80}
                    placeholder="CashApp / Apple Gift Card / Crypto"
                    value={requestedPaymentMethod}
                    onChange={(e) => setRequestedPaymentMethod(e.target.value)}
                  />
                </Field>
                <Field label="Requested Password / Data" htmlFor="fr-data">
                  <Input
                    id="fr-data"
                    maxLength={80}
                    placeholder="Password / 2FA code / Card CVV"
                    value={requestedSensitiveData}
                    onChange={(e) => setRequestedSensitiveData(e.target.value)}
                  />
                </Field>
              </div>
              <Field label="Suspected Phishing URL (optional)" htmlFor="fr-url">
                <Input
                  id="fr-url"
                  type="url"
                  maxLength={512}
                  placeholder="https://galx-verify.example/..."
                  value={suspectedPhishingUrl}
                  onChange={(e) => setSuspectedPhishingUrl(e.target.value)}
                />
              </Field>
            </div>
          )}

          {/* Privacy & immediate self-protection controls */}
          <div className="space-y-2 rounded-xl border border-border bg-muted/20 p-3">
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={hideFromTenant}
                onChange={(e) => setHideFromTenant(e.target.checked)}
                className="mt-0.5"
              />
              <span className="leading-snug text-foreground">
                <strong>Confidential GALX Operator Escalation:</strong> Hide report details and my
                identity from the storefront merchant (GALX Trust &amp; Safety only).
              </span>
            </label>
            {showBlockOption && (
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={alsoBlockStorefront}
                  onChange={(e) => setAlsoBlockStorefront(e.target.checked)}
                  className="mt-0.5"
                />
                <span className="leading-snug text-foreground">
                  <strong>Block Direct Messages immediately:</strong> Prevent this storefront from
                  sending me direct messages or broadcasts.
                </span>
              </label>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            <div className="flex flex-wrap gap-3 text-[11px] text-muted-foreground">
              <Link
                to={ROUTES.storePage(slug, "copyright")}
                onClick={onClose}
                className="underline hover:text-foreground"
              >
                Copyright Policy
              </Link>
              <Link
                to={ROUTES.storePage(slug, "conduct")}
                onClick={onClose}
                className="underline hover:text-foreground"
              >
                Conduct Policy
              </Link>
              <Link
                to={ROUTES.terms}
                onClick={onClose}
                className="underline hover:text-foreground"
              >
                Terms of Use
              </Link>
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" size="sm" onClick={onClose}>
                {t("common.cancel")}
              </Button>
              <Button type="submit" size="sm" loading={busy}>
                {t("report.submitBtn")}
              </Button>
            </div>
          </div>
        </form>
      )}
    </Modal>
  );
}
