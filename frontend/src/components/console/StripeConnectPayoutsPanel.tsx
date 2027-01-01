// [LAYER: UI]
import { useState, type FormEvent } from "react";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileCheck2,
  Landmark,
  Loader2,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ConnectEligibilityCard } from "@/components/console/ConnectEligibilityCard";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Field, Input, Select } from "@/components/ui/Input";
import { useI18n } from "@/i18n/context";
import type { TranslationKey } from "@/i18n/types";
import { ROUTES } from "@/lib/routes";
import {
  formatDeadlineDate,
  getConnectBusinessTypes,
  resolveConnectPresentation,
  type ConnectBusinessType,
} from "@/lib/stripe-connect";
import { CONNECT_COUNTRIES } from "@/lib/stripe-redirect";
import type {
  ConnectEligibilityAssessment,
  ConnectStatusResponse,
  StripeLiveReadinessView,
} from "@/types/galx";

interface StripeConnectPayoutsPanelProps {
  connectStatus: ConnectStatusResponse | null;
  connectEligibility?: ConnectEligibilityAssessment | null;
  stripeReadiness?: StripeLiveReadinessView | null;
  planName?: string;
  planFeeBps?: number;
  storeName?: string | null;
  storeCurrency?: string | null;
  country: string;
  onCountryChange: (value: string) => void;
  businessType: ConnectBusinessType;
  onBusinessTypeChange: (value: ConnectBusinessType) => void;
  email: string;
  onEmailChange: (value: string) => void;
  busyKey: string | null;
  connectReturnState?: "return" | "refresh" | null;
  connectAutoSyncing?: boolean;
  connectError?: string | null;
  onDismissReturnBanner?: () => void;
  onDismissConnectError?: () => void;
  onRunEligibilityScan?: () => void;
  onStartOrContinue: (e?: FormEvent) => void;
  onRefreshStatus: () => void;
  onOpenExpressDashboard: () => void;
  onResetIncomplete: () => Promise<void>;
}

const PROGRESS_STEPS: Array<{ step: 1 | 2 | 3; labelKey: TranslationKey; hint: string }> = [
  { step: 1, labelKey: "console.ext.connect.step1", hint: "Country, entity & contact" },
  { step: 2, labelKey: "console.ext.connect.step2", hint: "ID & bank account" },
  { step: 3, labelKey: "console.ext.connect.step3", hint: "Automatic deposits" },
];

export function StripeConnectPayoutsPanel({
  connectStatus,
  connectEligibility = null,
  stripeReadiness,
  planName = "Starter",
  planFeeBps = 200,
  storeName,
  storeCurrency = "USD",
  country,
  onCountryChange,
  businessType,
  onBusinessTypeChange,
  email,
  onEmailChange,
  busyKey,
  connectReturnState,
  connectAutoSyncing = false,
  connectError = null,
  onDismissReturnBanner,
  onDismissConnectError,
  onRunEligibilityScan,
  onStartOrContinue,
  onRefreshStatus,
  onOpenExpressDashboard,
  onResetIncomplete,
}: StripeConnectPayoutsPanelProps) {
  const { t, locale } = useI18n();
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  const businessTypes = getConnectBusinessTypes(t);
  const presentation = resolveConnectPresentation(connectStatus, stripeReadiness, planFeeBps, t);
  const isConnected = Boolean(connectStatus?.connected);
  const canExpressDashboard = Boolean(
    connectStatus?.express_dashboard_ready ??
      (connectStatus?.connected && connectStatus?.details_submitted),
  );
  const canResetIncomplete = Boolean(
    connectStatus?.can_reset_incomplete ??
      (connectStatus?.connected &&
        !connectStatus?.details_submitted &&
        !connectStatus?.charges_enabled &&
        !connectStatus?.payouts_enabled),
  );
  const deadlineLabel = formatDeadlineDate(connectStatus?.current_deadline, locale);
  const stripeConfigured = stripeReadiness?.configured ?? true;
  const isLiveMode = stripeReadiness?.mode === "live";
  const selectedBusinessInfo =
    businessTypes.find((b) => b.value === businessType) ?? businessTypes[0];

  return (
    <div id="payouts">
      <Card>
        <CardHeader
        title={t("console.ext.connect.title")}
        description="Verify your bank account once via Stripe Express to receive direct payouts from storefront sales, memberships, and digital drops."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={presentation.badgeTone}>{presentation.badgeLabel}</Badge>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onRefreshStatus}
              loading={busyKey === "connect-refresh"}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {t("console.ext.common.refreshStatus")}
            </Button>
          </div>
        }
      />

      <CardBody className="space-y-5">
        {/* 3-Step Horizontal Onboarding Progress */}
        <ol
          aria-label={t("console.ext.connect.title")}
          className="grid gap-2 sm:grid-cols-3"
        >
          {PROGRESS_STEPS.map((item) => {
            const done =
              presentation.stage === "active"
                ? true
                : item.step < presentation.stepIndex;
            const current =
              presentation.stage !== "active" && item.step === presentation.stepIndex;
            return (
              <li
                key={item.step}
                aria-current={current ? "step" : undefined}
                className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs ${
                  done
                    ? "border-emerald-500/35 bg-emerald-500/8 text-foreground"
                    : current
                      ? "border-primary/45 bg-primary/8 text-foreground"
                      : "border-border bg-background-lighter text-muted-foreground"
                }`}
              >
                <span
                  className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                    done
                      ? "bg-emerald-600 text-white"
                      : current
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground"
                  }`}
                >
                  {done ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : item.step}
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{t(item.labelKey)}</span>
                  <span className="block truncate text-[11px] text-muted-foreground">
                    {item.hint}
                  </span>
                </span>
              </li>
            );
          })}
        </ol>

        {/* Return / Refresh Link Recovery Banner */}
        {connectReturnState === "refresh" && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300/70 bg-amber-50/80 px-4 py-3 text-xs text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/35 dark:text-amber-200"
          >
            <div className="flex items-start gap-2.5">
              <Clock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div className="space-y-0.5">
                <p className="font-semibold">
                  Your Stripe onboarding link expired or was interrupted
                </p>
                <p className="opacity-90">
                  Stripe setup links are single-use and time-limited for your security. Generate a fresh link to pick up right where you left off.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                loading={busyKey === "connect-onboard"}
                onClick={() => onStartOrContinue()}
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                {t("console.ext.connect.freshLink")}
              </Button>
              {onDismissReturnBanner && (
                <Button type="button" size="sm" variant="ghost" onClick={onDismissReturnBanner}>
                  {t("console.ext.common.dismiss")}
                </Button>
              )}
            </div>
          </div>
        )}

        {connectReturnState === "return" && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 text-xs"
          >
            <div className="flex items-start gap-2.5">
              {connectAutoSyncing ? (
                <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-primary" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              )}
              <div className="space-y-0.5">
                <p className="font-semibold text-foreground">{presentation.headline}</p>
                <p className="text-muted-foreground">
                  {presentation.summary}
                  {connectAutoSyncing && " Syncing latest verification checks with Stripe…"}
                </p>
              </div>
            </div>
            {onDismissReturnBanner && (
              <Button type="button" size="sm" variant="ghost" onClick={onDismissReturnBanner}>
                {t("console.ext.common.dismiss")}
              </Button>
            )}
          </div>
        )}

        {connectError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-300/70 bg-red-50/80 px-4 py-3 text-xs text-red-900 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-200"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div className="space-y-0.5">
                <p className="font-semibold">Stripe Connect action could not be completed</p>
                <p className="opacity-90">{connectError}</p>
              </div>
            </div>
            {onDismissConnectError && (
              <Button type="button" size="sm" variant="ghost" onClick={onDismissConnectError}>
                {t("console.ext.common.dismiss")}
              </Button>
            )}
          </div>
        )}

        {/* Checkout Gate Warning when strict Connect is enforced */}
        {presentation.checkoutBlockedByConnect && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-amber-300/70 bg-amber-50/80 px-4 py-3 text-xs text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/35 dark:text-amber-200"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="font-semibold">
                Customer card checkout is paused until payouts are verified
              </p>
              <p className="opacity-90">
                This environment requires Stripe Connect charges to be enabled before shoppers can complete paid checkouts. Finish setup below to open checkout.
              </p>
            </div>
          </div>
        )}

        {/* Unconfigured Stripe Environment Hint */}
        {!stripeConfigured && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-xl border border-border bg-muted/40 px-4 py-3 text-xs text-muted-foreground"
          >
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-foreground" aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="font-semibold text-foreground">
                Stripe API keys are not configured in this environment
              </p>
              <p>
                Hosted Stripe Express onboarding requires <span className="font-mono">STRIPE_SECRET_KEY</span> and{" "}
                <span className="font-mono">STRIPE_PUBLISHABLE_KEY</span>. You can preview your payout settings below.
              </p>
            </div>
          </div>
        )}

        {/* Radar Risk Quarantine Banner */}
        {connectStatus?.risk_quarantined && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-red-400/70 bg-red-50/85 px-4 py-3 text-xs text-red-950 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-200"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="font-semibold">
                Stripe card checkouts and payouts are currently quarantined
              </p>
              <p className="opacity-90">
                GALX Radar Shield paused card processing on this workspace to protect platform payment infrastructure pending Trust &amp; Safety underwriting review.
              </p>
            </div>
          </div>
        )}

        {/* Pre-Emptive Stripe Radar Eligibility Shield */}
        {onRunEligibilityScan && (
          <ConnectEligibilityCard
            eligibility={connectEligibility}
            scanning={busyKey === "connect-eligibility-scan"}
            onRunScan={onRunEligibilityScan}
          />
        )}

        {/* Status & Economics Summary Grid */}
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="space-y-3 rounded-xl border border-border bg-background-lighter p-4 lg:col-span-7">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-foreground">
                  {presentation.headline}
                </h3>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {presentation.summary}
                </p>
              </div>
            </div>

            <dl className="grid gap-2.5 pt-1 text-xs sm:grid-cols-3">
              <div className="rounded-lg border border-border bg-card p-2.5">
                <dt className="text-[11px] text-muted-foreground">{t("console.ext.connect.expressAccount")}</dt>
                <dd className="mt-0.5 truncate font-mono font-semibold text-foreground">
                  {connectStatus?.account_id ?? t("console.ext.connect.badgeNotConnected")}
                </dd>
              </div>
              <div className="rounded-lg border border-border bg-card p-2.5">
                <dt className="text-[11px] text-muted-foreground">{t("console.ext.connect.cardCharges")}</dt>
                <dd className="mt-0.5 font-semibold text-foreground">
                  {connectStatus?.charges_enabled ? t("common.enabled") : t("console.ext.common.pending")}
                </dd>
              </div>
              <div className="rounded-lg border border-border bg-card p-2.5">
                <dt className="text-[11px] text-muted-foreground">{t("console.ext.connect.bankPayouts")}</dt>
                <dd className="mt-0.5 font-semibold text-foreground">
                  {connectStatus?.payouts_enabled ? t("common.enabled") : t("console.ext.common.pending")}
                </dd>
              </div>
            </dl>

            {connectStatus?.payout_destination_summary && (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/8 px-3 py-2 text-xs text-foreground">
                <Landmark className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span>
                  Payout destination:{" "}
                  <strong className="font-mono">{connectStatus.payout_destination_summary}</strong>
                </span>
              </div>
            )}

            {/* Humanized Action Items when Stripe requires details */}
            {presentation.requirements.length > 0 && (
              <div className="space-y-2 rounded-lg border border-amber-300/60 bg-amber-50/50 p-3 text-xs dark:border-amber-800/50 dark:bg-amber-950/25">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">
                    Items Stripe needs to finish verification
                  </span>
                  {deadlineLabel && (
                    <span className="font-mono text-[11px] text-amber-800 dark:text-amber-300">
                      Due by {deadlineLabel}
                    </span>
                  )}
                </div>
                <ul className="space-y-1.5">
                  {presentation.requirements.slice(0, 6).map((item) => (
                    <li key={item.code} className="flex items-start gap-2">
                      <FileCheck2
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-400"
                        aria-hidden="true"
                      />
                      <div>
                        <span className="font-medium text-foreground">{item.label}</span>
                        <span className="block text-[11px] text-muted-foreground">
                          {item.guidance}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Payout Economics & Before-You-Start Checklist */}
          <div className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-background-lighter p-4 text-xs lg:col-span-5">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-foreground">
                  Payout Split ({planName} Plan)
                </span>
                <span className="rounded-full bg-primary/10 px-2 py-0.5 font-mono text-[11px] font-semibold text-primary">
                  Keep {presentation.keepRateLabel}
                </span>
              </div>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Direct storefront sales keep{" "}
                <strong className="text-foreground">{presentation.keepRateLabel}</strong> after GALX&apos;s{" "}
                <strong className="text-foreground">{presentation.platformFeeLabel}</strong> platform fee (standard Stripe card processing 2.9% + $0.30 US applies separately).
              </p>
              <div className="grid grid-cols-2 gap-2 pt-0.5 text-[11px]">
                <div className="rounded-lg border border-border bg-card p-2">
                  <span className="text-muted-foreground">Deposit Schedule</span>
                  <span className="mt-0.5 block font-semibold text-foreground">
                    Automatic rolling payouts
                  </span>
                </div>
                <div className="rounded-lg border border-border bg-card p-2">
                  <span className="text-muted-foreground">Environment</span>
                  <span className="mt-0.5 block font-semibold text-foreground">
                    {isLiveMode ? "Live Stripe" : "Test / Sandbox Mode"}
                  </span>
                </div>
              </div>
            </div>

            {presentation.stage !== "active" ? (
              <div className="space-y-1.5 border-t border-border pt-3">
                <p className="font-semibold text-foreground">
                  What to have ready (~3–5 minutes)
                </p>
                <ul className="space-y-1 text-[11px] text-muted-foreground">
                  <li className="flex items-center gap-1.5">
                    <Check className="h-3 w-3 shrink-0 text-success" aria-hidden="true" />
                    Bank routing &amp; account number (or eligible debit card)
                  </li>
                  <li className="flex items-center gap-1.5">
                    <Check className="h-3 w-3 shrink-0 text-success" aria-hidden="true" />
                    Government ID &amp; SSN last 4 (or EIN for companies)
                  </li>
                  <li className="flex items-center gap-1.5">
                    <ShieldCheck className="h-3 w-3 shrink-0 text-success" aria-hidden="true" />
                    Encrypted &amp; hosted directly by Stripe — GALX never stores bank logins
                  </li>
                </ul>
              </div>
            ) : (
              <div className="flex items-center gap-2 border-t border-border pt-3 text-[11px] text-muted-foreground">
                <ShieldCheck className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                <span>
                  Verified via Stripe Express. Manage bank accounts, payout schedules, and 1099 tax forms anytime in the Express Dashboard.
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Account Configuration & Action Form */}
        <form onSubmit={onStartOrContinue} className="space-y-4 rounded-xl border border-border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
              <Building2 className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>
                {isConnected ? "Connected Payout Profile" : "Step 1: Payout Country & Entity Type"}
              </span>
            </div>
            {storeName && (
              <span className="text-[11px] text-muted-foreground">
                Prefilled for <strong className="text-foreground">{storeName}</strong> ({storeCurrency || "USD"})
              </span>
            )}
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            <Field
              label={t("console.ext.connect.country")}
              htmlFor="connect-country"
              hint={
                isConnected && !canResetIncomplete
                  ? "Locked after Stripe Express submission."
                  : isConnected && canResetIncomplete
                    ? "Unsubmitted draft — changing country rotates your draft automatically."
                    : "Where your bank account is registered."
              }
            >
              <Select
                id="connect-country"
                value={country}
                disabled={isConnected && !canResetIncomplete}
                onChange={(e) => onCountryChange(e.target.value)}
              >
                {CONNECT_COUNTRIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </Field>

            <Field
              label={t("console.ext.connect.businessType")}
              htmlFor="connect-business-type"
              hint={
                isConnected && !canResetIncomplete
                  ? "Managed inside Stripe Express."
                  : selectedBusinessInfo.description
              }
            >
              <Select
                id="connect-business-type"
                value={businessType}
                disabled={isConnected && !canResetIncomplete}
                onChange={(e) => onBusinessTypeChange(e.target.value as ConnectBusinessType)}
              >
                {businessTypes.map((bt) => (
                  <option key={bt.value} value={bt.value}>
                    {bt.label}
                  </option>
                ))}
              </Select>
            </Field>

            <Field
              label={t("console.ext.connect.contactEmail")}
              htmlFor="connect-email"
              hint="Receives Stripe verification and payout alerts."
            >
              <Input
                id="connect-email"
                type="email"
                placeholder="finance@brand.com"
                disabled={isConnected && !canResetIncomplete}
                value={email}
                onChange={(e) => onEmailChange(e.target.value)}
              />
            </Field>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
            <div className="flex flex-wrap items-center gap-2">
              {presentation.stage === "active" ? (
                <>
                  <Button
                    type="button"
                    disabled={!canExpressDashboard}
                    loading={busyKey === "connect-dashboard"}
                    onClick={onOpenExpressDashboard}
                  >
                    {t("console.ext.connect.ctaDashboard")}
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                  <Button
                    type="submit"
                    variant="outline"
                    loading={busyKey === "connect-onboard"}
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    {t("console.ext.connect.ctaContinue")}
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    type="submit"
                    loading={busyKey === "connect-onboard"}
                    disabled={Boolean(connectEligibility && !connectEligibility.can_onboard)}
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    {connectEligibility && !connectEligibility.can_onboard
                      ? connectEligibility.decision === "manual_review"
                        ? "Pending Underwriting Review"
                        : "Ineligible for Stripe Connect"
                      : isConnected
                        ? t("console.ext.connect.ctaContinue")
                        : t("console.ext.connect.ctaConnect")}
                  </Button>
                  {canExpressDashboard && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={onOpenExpressDashboard}
                      loading={busyKey === "connect-dashboard"}
                    >
                      {t("console.ext.connect.ctaDashboard")}
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  )}
                </>
              )}
            </div>

            {canResetIncomplete && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={busyKey !== null}
                onClick={() => setResetConfirmOpen(true)}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                {t("console.ext.connect.resetBtn")}
              </Button>
            )}
          </div>
        </form>

        {presentation.stage === "active" && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/5 px-4 py-3 text-xs">
            <div className="space-y-0.5">
              <p className="font-semibold text-foreground">
                Ready for customers — what would you like to do next?
              </p>
              <p className="text-muted-foreground">
                Your storefront can now accept payments and send automatic payouts to your bank.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to={ROUTES.consoleOverview}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t("console.ext.overview.setupGuideTitle")}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              <Link
                to={ROUTES.consoleProducts}
                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t("console.nav.products")}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        )}
      </CardBody>

      <ConfirmDialog
        open={resetConfirmOpen}
        onClose={() => setResetConfirmOpen(false)}
        tone="warning"
        title={t("console.ext.connect.resetTitle")}
        description="Because you haven't submitted your verification details yet, you can safely unlink this draft Express account and pick a different payout country or business type."
        confirmLabel={t("console.ext.connect.resetBtn")}
        loading={busyKey === "connect-reset"}
        onConfirm={async () => {
          setResetConfirmOpen(false);
          await onResetIncomplete();
        }}
      />
      </Card>
    </div>
  );
}
