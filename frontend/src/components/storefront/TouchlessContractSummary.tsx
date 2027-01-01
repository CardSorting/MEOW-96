// [LAYER: UI]
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  Clock,
  Copy,
  KeyRound,
  PackageCheck,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { getDeviceProfile } from "@/lib/device-profile";
import { copyTextToClipboard } from "@/lib/format";
import {
  verifyContractChain,
  type LastMileServiceContract,
} from "@/lib/last-mile-contracts";
import {
  computeHoldExpiration,
  type LocalPickupConfig,
} from "@/lib/local-commerce-ops";
import {
  loadPickSession,
  PICK_ZONE_LABELS,
} from "@/lib/picking-fulfillment";
import {
  findOrderContract,
  formatHandoffPreferenceLabel,
  formatSubstitutionPreferenceLabel,
  type LocalOrderPickupMetadata,
} from "@/lib/storefront-pickup-helpers";

interface TouchlessContractSummaryProps {
  slug: string;
  orderId: string;
  orderMeta?: LocalOrderPickupMetadata | null;
  pickupConfig?: LocalPickupConfig | null;
  fallbackShipmentPin?: string | null;
}

export function TouchlessContractSummary({
  slug,
  orderId,
  orderMeta,
  pickupConfig,
  fallbackShipmentPin,
}: TouchlessContractSummaryProps) {
  const { toast } = useToast();
  const { t } = useI18n();
  const [copiedPin, setCopiedPin] = useState(false);
  const [clockTick, setClockTick] = useState(() => Date.now());

  useEffect(() => {
    const intervalMs = Math.round(30_000 * getDeviceProfile().limits.pollMultiplier);
    const timer = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      setClockTick(Date.now());
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, []);

  const contract: LastMileServiceContract | null = useMemo(
    () => findOrderContract(slug, orderId, orderMeta?.contractId),
    [slug, orderId, orderMeta?.contractId, clockTick],
  );

  const pickSession = useMemo(
    () => loadPickSession(slug, orderId),
    [slug, orderId, clockTick],
  );

  const chainCheck = useMemo(
    () => (contract ? verifyContractChain(contract) : null),
    [contract],
  );

  const stagedEvent = contract?.custodyChain.find((ev) => ev.stage === "merchant_staged");
  const readyAtIso = pickSession?.staging?.stagedAtIso ?? stagedEvent?.timestampIso ?? null;
  const holdWindowMinutes =
    contract?.sla.maxHoldMinutes ?? pickupConfig?.holdWindowMinutes ?? 2880;
  const holdStatus = useMemo(
    () => computeHoldExpiration(readyAtIso, holdWindowMinutes, new Date(clockTick)),
    [readyAtIso, holdWindowMinutes, clockTick],
  );

  const verificationPin =
    contract?.consumerTerms.verificationPin ?? fallbackShipmentPin ?? null;
  const handoffPref = contract?.consumerTerms.handoffPreference ?? orderMeta?.handoffPreference;
  const subPref =
    contract?.consumerTerms.substitutionPreference ?? orderMeta?.substitutionPreference;
  const proxyName =
    contract?.consumerTerms.proxyRecipient?.name ?? orderMeta?.proxyRecipientName ?? "";
  const proxyRel =
    contract?.consumerTerms.proxyRecipient?.relationship ??
    orderMeta?.proxyRecipientRelationship ??
    "";
  const safeDropGranted =
    contract?.consumerTerms.safeDropConsent?.granted ?? orderMeta?.safeDropConsentGranted ?? false;
  const safeDropLocation =
    contract?.consumerTerms.safeDropConsent?.safeDropLocation ?? orderMeta?.safeDropLocation ?? "";

  if (!contract && !pickSession?.staging && !verificationPin && !handoffPref) {
    return null;
  }

  async function handleCopyPin() {
    if (!verificationPin) return;
    const ok = await copyTextToClipboard(verificationPin);
    if (!ok) {
      toast({ kind: "error", title: t("common.errorTitle") });
      return;
    }
    setCopiedPin(true);
    window.setTimeout(() => setCopiedPin(false), 2000);
    toast({ kind: "success", title: t("common.copied") });
  }

  return (
    <div
      data-testid="touchless-contract-summary"
      className="space-y-3 rounded-xl border border-border bg-muted/25 p-3.5 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold uppercase tracking-wider text-foreground">
          <ShieldCheck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          {t("store.ext.pickup.handoffCustody")}
        </div>
        {chainCheck && (
          <Badge tone={chainCheck.valid ? "success" : "destructive"}>
            {chainCheck.valid ? (
              <ShieldCheck className="me-1 h-3 w-3" aria-hidden="true" />
            ) : (
              <ShieldAlert className="me-1 h-3 w-3" aria-hidden="true" />
            )}
            {chainCheck.valid
              ? `${t("store.ext.pickup.custodyVerified")} (${chainCheck.verifiedEvents})`
              : t("store.ext.pickup.custodyAlert")}
          </Badge>
        )}
      </div>

      {verificationPin && (
        <div className="flex flex-col gap-2.5 rounded-lg border border-primary/30 bg-background p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              <KeyRound className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              {t("store.ext.pickup.verificationPin")}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                data-testid="handoff-pin-badge"
                className="font-mono text-2xl font-black tracking-[0.25em] text-foreground"
              >
                {verificationPin}
              </span>
              <span className="text-[11px] text-muted-foreground">
                {t("store.ext.pickup.sharePinHint")}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyPin()}
            aria-label={t("common.copy")}
            className="inline-flex min-h-11 w-full shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border bg-muted/40 px-3.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto"
          >
            {copiedPin ? (
              <>
                <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                {t("common.copied")}
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                {t("common.copy")}
              </>
            )}
          </button>
        </div>
      )}

      {/* Staging Bin & Hold Expiration Countdown */}
      <div className="grid gap-2 sm:grid-cols-2">
        {pickSession?.staging ? (
          <div className="flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-emerald-950 dark:text-emerald-200">
            <PackageCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <div className="min-w-0">
              <div className="font-semibold">
                Staged in Bin {pickSession.staging.binCode}
              </div>
              <div className="text-[11px] opacity-90">
                {PICK_ZONE_LABELS[pickSession.staging.zone]} · {pickSession.staging.bagCount} bag
                {pickSession.staging.bagCount === 1 ? "" : "s"}
                {pickSession.staging.sealed ? " · Tamper-sealed" : ""}
              </div>
            </div>
          </div>
        ) : stagedEvent ? (
          <div className="flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-emerald-950 dark:text-emerald-200">
            <PackageCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <div className="min-w-0">
              <div className="font-semibold">Staged &amp; Ready for Release</div>
              <div className="text-[11px] opacity-90">Verified by merchant staging scan</div>
            </div>
          </div>
        ) : null}

        <div
          className={`flex items-start gap-2 rounded-lg border p-2.5 ${
            holdStatus.isExpired
              ? "border-destructive/40 bg-destructive/10 text-destructive"
              : "border-border bg-background text-foreground"
          }`}
        >
          {holdStatus.isExpired ? (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          )}
          <div className="min-w-0">
            <div className="font-semibold">{holdStatus.label}</div>
            <div className="text-[11px] text-muted-foreground">
              {readyAtIso ? "Active hold countdown" : "Starts once order is staged"}
            </div>
          </div>
        </div>
      </div>

      {/* Bound Terms: Handoff, Proxy Pickup, Safe-Drop & Substitutions */}
      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
        {handoffPref && (
          <Badge tone="neutral">Handoff: {formatHandoffPreferenceLabel(handoffPref)}</Badge>
        )}
        {proxyName && (
          <Badge tone="primary">
            <Users className="me-1 h-3 w-3" aria-hidden="true" />
            Authorized Proxy: {proxyName}
            {proxyRel ? ` (${proxyRel})` : ""}
          </Badge>
        )}
        {safeDropGranted && (
          <Badge tone="success">
            Safe-Drop Authorized{safeDropLocation ? ` · ${safeDropLocation}` : ""}
          </Badge>
        )}
        {subPref && (
          <Badge tone="neutral">
            <RefreshCw className="me-1 h-3 w-3" aria-hidden="true" />
            {formatSubstitutionPreferenceLabel(subPref)}
          </Badge>
        )}
      </div>
    </div>
  );
}
