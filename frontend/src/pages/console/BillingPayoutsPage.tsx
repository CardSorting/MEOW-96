// [LAYER: UI]
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useNavigate, useParams, useSearchParams, Link } from "react-router-dom";
import {
  ArrowRight,
  Coins,
  CreditCard,
  Landmark,
  Layers,
  Receipt,
  RefreshCw,
  Wand2,
} from "lucide-react";
import {
  changeBillingSubscriptionPlan,
  createBillingCheckoutSession,
  createBillingPortalSession,
  createStripeConnectLoginLink,
  getBillingPlans,
  getBillingSummary,
  getNowPaymentsStatus,
  getStripeConnectEligibility,
  getStripeConnectStatus,
  peekBillingSummary,
  peekNowPaymentsStatus,
  peekStripeConnectStatus,
  resetStripeConnectOnboarding,
  scanStripeConnectEligibility,
  settleListingFees,
  startStripeConnectOnboarding,
  syncBillingCheckoutSession,
  syncLiveBillingSubscription,
} from "@/api/billing";
import { parseStorefrontConfig } from "@/api/console";
import { BillingInvoicesCard } from "@/components/console/BillingInvoicesCard";
import { BillingListingFeesCard } from "@/components/console/BillingListingFeesCard";
import { BillingPlansGridCard } from "@/components/console/BillingPlansGridCard";
import { PlanUsageLimitsCard } from "@/components/console/PlanUsageLimitsCard";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { StripeConnectPayoutsPanel } from "@/components/console/StripeConnectPayoutsPanel";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ConsoleSectionNav } from "@/components/ui/ConsoleSectionNav";
import { PageHeader } from "@/components/ui/PageHeader";
import { KpiGridSkeleton } from "@/components/ui/Skeleton";
import { ErrorState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import { openCreateStoreModal } from "@/lib/navigation";
import { ROUTES } from "@/lib/routes";
import { canManageBilling, isEntitledSubscriptionStatus } from "@/lib/tenant-access";
import { useConnectReturnAutoSync } from "@/lib/use-connect-auto-sync";
import {
  detectDefaultConnectCountry,
  resolveConnectPresentation,
  type ConnectBusinessType,
} from "@/lib/stripe-connect";
import { redirectOrNotify } from "@/lib/stripe-redirect";
import { useAsyncSequence } from "@/lib/use-async-sequence";
import type {
  BillingInterval,
  BillingPortalFlow,
  ConnectEligibilityAssessment,
  ConnectStatusResponse,
  NowPaymentsStatusResponse,
  ShopifySavingsComparison,
  StorefrontMonetizationPlan,
  TenantBillingSummary,
} from "@/types/galx";
import { BillingOverviewStrip } from "./BillingOverviewStrip";

type BillingSection = "overview" | "payouts" | "plans" | "invoices";
const BILLING_SECTIONS: BillingSection[] = ["overview", "payouts", "plans", "invoices"];

export function BillingPayoutsPage() {
  const { section: rawSection } = useParams<{ section?: string }>();
  const {
    activeStore,
    principal,
    settings,
    clearIntendedPlan,
    refreshSession,
    activateTierSubscription,
  } = useAuth();
  const allowManageBilling = canManageBilling(principal);
  const navigate = useNavigate();
  const { toast } = useToast();
  const { t, formatMoney } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const loadSeq = useAsyncSequence();

  const tabParam = searchParams.get("tab")?.trim().toLowerCase() ?? "";
  const resolvedRawSection = (rawSection || tabParam || "overview").toLowerCase();
  const activeSection: BillingSection = BILLING_SECTIONS.includes(
    resolvedRawSection as BillingSection,
  )
    ? (resolvedRawSection as BillingSection)
    : "overview";

  const [plans, setPlans] = useState<StorefrontMonetizationPlan[]>([]);
  const [benchmark, setBenchmark] = useState<ShopifySavingsComparison | null>(null);
  const [summary, setSummary] = useState<TenantBillingSummary | null>(() => peekBillingSummary());
  const [connectStatus, setConnectStatus] = useState<ConnectStatusResponse | null>(() =>
    peekStripeConnectStatus(),
  );
  const [connectEligibility, setConnectEligibility] =
    useState<ConnectEligibilityAssessment | null>(null);
  const [nowPaymentsStatus, setNowPaymentsStatus] = useState<NowPaymentsStatusResponse | null>(() =>
    peekNowPaymentsStatus(),
  );
  const queryBilling = searchParams.get("billing");
  const [interval, setInterval] = useState<BillingInterval>(() =>
    queryBilling === "monthly" || queryBilling === "annual"
      ? queryBilling
      : settings.intendedPlan?.billing ?? "annual",
  );

  const storeCfg = useMemo(() => parseStorefrontConfig(activeStore ?? null), [activeStore]);
  const [connectCountry, setConnectCountry] = useState(() =>
    detectDefaultConnectCountry(storeCfg.currency),
  );
  const [connectBusinessType, setConnectBusinessType] =
    useState<ConnectBusinessType>("individual");
  const [connectEmail, setConnectEmail] = useState(() => principal?.email ?? "");
  const [connectReturnState, setConnectReturnState] = useState<"return" | "refresh" | null>(null);
  const [connectAutoSyncing, setConnectAutoSyncing] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [loading, setLoading] = useState(() => !peekBillingSummary());
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const connectSubmitLockRef = useRef(false);
  const tenantId = principal?.tenant_id ?? "";

  useEffect(() => {
    setConnectEmail(principal?.email ?? "");
  }, [tenantId, principal?.email]);

  useEffect(() => {
    setSummary(peekBillingSummary());
    setConnectStatus(peekStripeConnectStatus());
    setNowPaymentsStatus(peekNowPaymentsStatus());
    setConnectReturnState(null);
    setConnectError(null);
    setError(null);
    setBusyKey(null);
  }, [tenantId]);

  const load = useCallback(async (forceRefresh = false) => {
    if (!tenantId) {
      loadSeq.invalidate();
      setLoading(false);
      return;
    }
    const seq = loadSeq.next();
    if (forceRefresh || !peekBillingSummary()) {
      setLoading(true);
    }
    setError(null);
    try {
      const [plansRes, summaryRes, connectRes, npRes, eligRes] = await Promise.all([
        getBillingPlans(),
        getBillingSummary(forceRefresh),
        getStripeConnectStatus(forceRefresh),
        getNowPaymentsStatus(forceRefresh).catch(() => null),
        getStripeConnectEligibility().catch(() => null),
      ]);
      if (!loadSeq.isCurrent(seq)) return;
      setPlans(plansRes.plans);
      setBenchmark(plansRes.shopify_benchmark_example);
      setSummary(summaryRes);
      setConnectStatus(connectRes);
      setNowPaymentsStatus(npRes);
      if (eligRes) setConnectEligibility(eligRes);
      if (connectRes.country) {
        setConnectCountry(connectRes.country);
      } else {
        setConnectCountry((prev) => prev || detectDefaultConnectCountry(storeCfg.currency));
      }
      if (
        connectRes.business_type === "individual" ||
        connectRes.business_type === "company" ||
        connectRes.business_type === "non_profit" ||
        connectRes.business_type === "government_entity"
      ) {
        setConnectBusinessType(connectRes.business_type);
      }
      if (!queryBilling && !settings.intendedPlan) {
        setInterval(summaryRes.billing.billing_interval);
      }
      return { connectRes, stripe: summaryRes.stripe };
    } catch (err) {
      if (!loadSeq.isCurrent(seq)) return;
      setError(err instanceof Error ? err.message : "Failed to load billing and payout details");
    } finally {
      if (loadSeq.isCurrent(seq)) {
        setLoading(false);
      }
    }
    return undefined;
  }, [tenantId, queryBilling, settings.intendedPlan, loadSeq, storeCfg.currency]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const checkoutState = searchParams.get("checkout");
    const connectState = searchParams.get("connect");
    const nextAction = searchParams.get("next")?.trim() ?? "";
    const sessionId = searchParams.get("session_id")?.trim() ?? "";
    if (!checkoutState && !connectState) return;
    const next = new URLSearchParams(searchParams);
    next.delete("checkout");
    next.delete("connect");
    next.delete("session_id");
    next.delete("upgrade");
    next.delete("plan");
    next.delete("billing");
    next.delete("next");
    setSearchParams(next, { replace: true });

    void (async () => {
      if (checkoutState === "success") {
        clearIntendedPlan();
        if (sessionId && sessionId !== "{CHECKOUT_SESSION_ID}") {
          try {
            const synced = await syncBillingCheckoutSession(sessionId);
            setSummary(synced);
          } catch {
            // Fall through to summary refresh; webhook may already have landed.
          }
        }
        await refreshSession();
        toast({
          kind: "success",
          title: "Stripe Checkout completed",
          description: "Subscription entitlement and workspace limits are now synced.",
        });
        if (nextAction === "create-store") {
          navigate(ROUTES.consoleOverview, { replace: true });
          window.setTimeout(() => openCreateStoreModal(), 100);
          return;
        }
      } else if (checkoutState === "canceled") {
        toast({
          kind: "info",
          title: "Stripe Checkout canceled",
          description: "No charges were made.",
        });
      }
      const loaded = await load();
      if (connectState === "return" || connectState === "refresh") {
        setConnectReturnState(connectState);
        const latestStatus = loaded?.connectRes ?? null;
        const pres = resolveConnectPresentation(latestStatus, loaded?.stripe ?? summary?.stripe);
        if (connectState === "refresh") {
          toast({
            kind: "info",
            title: "Continue Stripe Connect setup",
            description: "Generate a fresh Stripe onboarding link to resume verification.",
          });
        } else if (pres.stage === "active") {
          toast({
            kind: "success",
            title: "Stripe payouts are active!",
            description: pres.summary,
          });
        } else if (pres.stage === "pending_verification") {
          toast({
            kind: "info",
            title: "Details submitted — Stripe review in progress",
            description: pres.summary,
          });
        } else {
          toast({
            kind: "info",
            title: "Stripe Connect status updated",
            description: pres.summary,
          });
        }
      }
    })();
  }, [searchParams, setSearchParams, toast, load, clearIntendedPlan, refreshSession, summary?.stripe, navigate]);

  async function handleActivateFree() {
    setBusyKey("activate:free");
    const nextAction = searchParams.get("next")?.trim() ?? "";
    try {
      const res = await activateTierSubscription({ plan: "free", interval });
      if (res.summary) {
        setSummary(res.summary);
      }
      await refreshSession();
      toast({
        kind: "success",
        title: "Free Starter plan activated",
        description: "Your account is subscribed to Starter ($0/mo) and ready for storefront creation.",
      });
      if (nextAction === "create-store") {
        navigate(ROUTES.consoleOverview, { replace: true });
        window.setTimeout(() => openCreateStoreModal(), 100);
        return;
      }
      await load();
    } catch (err) {
      toast({
        kind: "error",
        title: "Unable to activate Free Starter plan",
        description: err instanceof Error ? err.message : "Request failed",
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleCheckout(planCode: string) {
    setBusyKey(`checkout:${planCode}`);
    const nextAction = searchParams.get("next")?.trim() ?? "";
    const nextSuffix = nextAction ? `&next=${encodeURIComponent(nextAction)}` : "";
    try {
      const res = await createBillingCheckoutSession({
        plan: planCode,
        interval,
        success_url: `${window.location.origin}${ROUTES.consoleBilling}?checkout=success&session_id={CHECKOUT_SESSION_ID}${nextSuffix}`,
        cancel_url: `${window.location.origin}${ROUTES.consoleBilling}?checkout=canceled${nextSuffix}`,
      });
      redirectOrNotify(
        res.url,
        res.mode,
        `Checkout session created for ${planCode}`,
        toast,
        () => void load(),
      );
    } catch (err) {
      toast({
        kind: "error",
        title: "Unable to start Stripe Checkout",
        description: err instanceof Error ? err.message : "Request failed",
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleSwitchPlan(planCode: string, nextInterval: BillingInterval = interval) {
    setBusyKey(`switch:${planCode}`);
    try {
      const updated = await changeBillingSubscriptionPlan(planCode, nextInterval);
      setSummary(updated);
      clearIntendedPlan();
      await refreshSession();
      toast({
        kind: "success",
        title: `Switched to ${updated.plan.name} (${nextInterval})`,
        description:
          "Updated your active Stripe subscription directly with proration — no duplicate subscription created.",
      });
    } catch (err) {
      toast({
        kind: "error",
        title: "Unable to switch subscription plan",
        description: err instanceof Error ? err.message : "Request failed",
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleSyncStripe() {
    setBusyKey("sync-stripe");
    try {
      const updated = await syncLiveBillingSubscription();
      setSummary(updated);
      await refreshSession();
      toast({
        kind: "success",
        title: "Synced live Stripe status",
        description: `Active plan: ${updated.plan.name} (${formatStatusLabel(updated.billing.subscription_status)})`,
      });
    } catch (err) {
      toast({
        kind: "error",
        title: "Unable to sync Stripe status",
        description: err instanceof Error ? err.message : "Request failed",
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handlePortal(flow?: BillingPortalFlow) {
    setBusyKey(flow ? `portal:${flow}` : "portal");
    try {
      const res = await createBillingPortalSession(
        `${window.location.origin}${ROUTES.consoleBilling}`,
        flow,
      );
      redirectOrNotify(res.url, res.mode, "Stripe Billing Portal ready", toast, () => void load());
    } catch (err) {
      toast({
        kind: "error",
        title: "Unable to open Stripe Billing Portal",
        description: err instanceof Error ? err.message : "Request failed",
      });
    } finally {
      setBusyKey(null);
    }
  }

  const handleConnectActivated = useCallback(() => {
    toast({
      kind: "success",
      title: "Stripe payouts are now active!",
      description: "Your Express verification settled and bank payouts are ready.",
    });
  }, [toast]);

  useConnectReturnAutoSync({
    enabled: connectReturnState === "return",
    connected: Boolean(connectStatus?.connected),
    payoutsEnabled: Boolean(connectStatus?.payouts_enabled),
    onSyncingChange: setConnectAutoSyncing,
    onStatusUpdate: setConnectStatus,
    onActivated: handleConnectActivated,
  });

  async function handleConnectEligibilityScan() {
    setConnectError(null);
    setBusyKey("connect-eligibility-scan");
    try {
      const liveSlug = activeStore?.published?.slug;
      const storeUrl = liveSlug
        ? `${window.location.origin}${ROUTES.storeRoot(liveSlug)}`
        : undefined;
      const assessment = await scanStripeConnectEligibility({
        country: connectCountry,
        business_type: connectBusinessType,
        email: connectEmail.trim() || undefined,
        business_name: activeStore?.name || undefined,
        store_url: storeUrl,
        product_description: activeStore?.description || storeCfg.tagline || undefined,
      });
      setConnectEligibility(assessment);
      toast({
        kind: assessment.can_onboard ? "success" : "info",
        title: assessment.can_onboard
          ? "Pre-Connect Radar screening passed"
          : assessment.decision === "manual_review"
            ? "Underwriting review required"
            : "Blocked by Radar pre-screen",
        description: `Risk score ${assessment.risk_score}/100 (${assessment.findings.length} finding(s)).`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Eligibility scan failed";
      setConnectError(msg);
      toast({
        kind: "error",
        title: "Pre-Connect eligibility scan failed",
        description: msg,
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleConnectOnboard(e?: FormEvent) {
    e?.preventDefault();
    if (connectSubmitLockRef.current) return;
    connectSubmitLockRef.current = true;
    setConnectError(null);
    setBusyKey("connect-onboard");
    try {
      const liveSlug = activeStore?.published?.slug;
      const storeUrl = liveSlug
        ? `${window.location.origin}${ROUTES.storeRoot(liveSlug)}`
        : undefined;
      const returnPath = ROUTES.consoleBillingSection("payouts");
      const res = await startStripeConnectOnboarding({
        country: connectCountry,
        business_type: connectBusinessType,
        email: connectEmail.trim() || undefined,
        business_name: activeStore?.name || undefined,
        store_url: storeUrl,
        product_description: activeStore?.description || storeCfg.tagline || undefined,
        return_url: `${window.location.origin}${returnPath}?connect=return`,
        refresh_url: `${window.location.origin}${returnPath}?connect=refresh`,
      });
      redirectOrNotify(
        res.onboarding_url,
        res.mode,
        `Stripe Connect account ${res.account_id} ready`,
        toast,
        () => void load(),
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Request failed";
      setConnectError(msg);
      void getStripeConnectEligibility({
        country: connectCountry,
        business_type: connectBusinessType,
        email: connectEmail.trim() || undefined,
      })
        .then(setConnectEligibility)
        .catch(() => {});
      toast({
        kind: "error",
        title: "Stripe Connect onboarding failed",
        description: msg,
      });
    } finally {
      connectSubmitLockRef.current = false;
      setBusyKey(null);
    }
  }

  async function handleConnectRefresh() {
    setConnectError(null);
    setBusyKey("connect-refresh");
    try {
      const latest = await getStripeConnectStatus(true);
      setConnectStatus(latest);
      const pres = resolveConnectPresentation(latest, summary?.stripe);
      toast({
        kind: pres.stage === "active" ? "success" : "info",
        title: `Payout status: ${pres.badgeLabel}`,
        description: pres.summary,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Request failed";
      setConnectError(msg);
      toast({
        kind: "error",
        title: "Unable to refresh Connect status",
        description: msg,
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleConnectReset() {
    setConnectError(null);
    setBusyKey("connect-reset");
    try {
      const reset = await resetStripeConnectOnboarding();
      setConnectStatus(reset);
      setConnectReturnState(null);
      toast({
        kind: "info",
        title: "Draft payout setup cleared",
        description: "Choose your payout country and business type to start again.",
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Request failed";
      setConnectError(msg);
      toast({
        kind: "error",
        title: "Could not reset Connect setup",
        description: msg,
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleConnectDashboard() {
    setConnectError(null);
    setBusyKey("connect-dashboard");
    try {
      const res = await createStripeConnectLoginLink();
      redirectOrNotify(
        res.url,
        res.mode,
        "Stripe Express Dashboard link ready",
        toast,
        () => void load(),
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Request failed";
      setConnectError(msg);
      toast({
        kind: "error",
        title: "Unable to open Stripe Express Dashboard",
        description: msg,
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleSettleListingFees() {
    setBusyKey("settle-listing-fees");
    try {
      const receipt = await settleListingFees();
      toast({
        kind: "success",
        title:
          receipt.settled_cents > 0
            ? `Added ${formatMoney(receipt.settled_cents)} to your Stripe invoice`
            : "No unsettled listing fees above $1.00",
        description: receipt.stripe_invoice_item_id
          ? `Stripe InvoiceItem ${receipt.stripe_invoice_item_id}`
          : "Sub-cent remainders are carried forward cleanly.",
      });
      await load();
    } catch (err) {
      toast({
        kind: "error",
        title: "Unable to settle listing fees",
        description: err instanceof Error ? err.message : "Request failed",
      });
    } finally {
      setBusyKey(null);
    }
  }

  if (loading && !summary) {
    return (
      <div className="space-y-6">
        <PageHeader
          title={t("console.ext.billing.pageTitle")}
          description={t("console.ext.billing.pageDesc")}
        />
        <KpiGridSkeleton count={4} />
      </div>
    );
  }

  if (error && !summary) {
    return <ErrorState message={error} onRetry={() => void load()} />;
  }

  const activePlan = summary?.plan;
  const billing = summary?.billing;
  const hasEntitledStripeSub = Boolean(
    billing?.stripe_subscription_id &&
    ["active", "trialing", "past_due"].includes(billing.subscription_status),
  );
  const connectPresentation = resolveConnectPresentation(
    connectStatus,
    summary?.stripe,
    activePlan?.platform_fee_bps,
  );
  const isEntitled = isEntitledSubscriptionStatus(billing?.subscription_status);
  const requestedUpgradeRaw =
    (searchParams.get("upgrade") ||
      searchParams.get("plan") ||
      settings.intendedPlan?.marketingPlan ||
      settings.intendedPlan?.tier ||
      "")
      .trim()
      .toLowerCase();
  const targetUpgradePlan =
    requestedUpgradeRaw && plans.length > 0
      ? plans.find(
        (p) =>
          (p.code.toLowerCase() === requestedUpgradeRaw ||
            p.tier.toLowerCase() === requestedUpgradeRaw ||
            p.name.toLowerCase() === requestedUpgradeRaw) &&
          (!isEntitled || p.tier !== billing?.plan_tier) &&
          p.self_serve,
      ) ?? null
      : null;

  const payoutsSectionNode = (
    <div className="space-y-6">
      <StripeConnectPayoutsPanel
        connectStatus={connectStatus}
        connectEligibility={connectEligibility}
        stripeReadiness={summary?.stripe}
        planName={activePlan?.name ?? "Starter"}
        planFeeBps={activePlan?.platform_fee_bps ?? 200}
        storeName={activeStore?.name}
        storeCurrency={storeCfg.currency || "USD"}
        country={connectCountry}
        onCountryChange={setConnectCountry}
        businessType={connectBusinessType}
        onBusinessTypeChange={setConnectBusinessType}
        email={connectEmail}
        onEmailChange={setConnectEmail}
        busyKey={busyKey}
        connectReturnState={connectReturnState}
        connectAutoSyncing={connectAutoSyncing}
        connectError={connectError}
        onDismissReturnBanner={() => setConnectReturnState(null)}
        onDismissConnectError={() => setConnectError(null)}
        onRunEligibilityScan={() => void handleConnectEligibilityScan()}
        onStartOrContinue={handleConnectOnboard}
        onRefreshStatus={() => void handleConnectRefresh()}
        onOpenExpressDashboard={() => void handleConnectDashboard()}
        onResetIncomplete={handleConnectReset}
      />
      <Card>
        <CardHeader
          title="Crypto Payouts (NOWPayments Alternative)"
          description="Don't want to onboard with Stripe? Link a crypto wallet to accept 350+ coins and withdraw settled earnings."
          actions={
            <Badge tone={nowPaymentsStatus?.wallet_linked ? "success" : "neutral"}>
              {nowPaymentsStatus?.wallet_linked ? "Wallet Linked" : "Not Linked"}
            </Badge>
          }
        />
        <CardBody className="flex flex-wrap items-center justify-between gap-4">
          <div className="text-xs text-muted-foreground space-y-1">
            <div>
              Available balance:{" "}
              <strong className="text-foreground">
                {formatMoney(nowPaymentsStatus?.available_payout_cents ?? 0, "USD")}
              </strong>
              {nowPaymentsStatus?.payout_currency && (
                <> · Settling in <code>{nowPaymentsStatus.payout_currency.toUpperCase()}</code></>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link to={ROUTES.consoleBillingCryptoSetup}>
              <Button size="sm" variant={nowPaymentsStatus?.wallet_linked ? "outline" : "primary"}>
                <Wand2 className="h-3.5 w-3.5 mr-1.5" />
                {nowPaymentsStatus?.wallet_linked ? "Setup Wizard" : "Link Wallet Wizard"}
              </Button>
            </Link>
            <Link to={ROUTES.consoleBillingCrypto}>
              <Button size="sm" variant="outline">
                <Coins className="h-3.5 w-3.5 mr-1.5" />
                Open Crypto Hub
                <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
              </Button>
            </Link>
          </div>
        </CardBody>
      </Card>
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("console.ext.billing.pageTitle")}
        description={t("console.ext.billing.pageDesc")}
        badge={
          billing ? (
            <Badge tone={statusTone(billing.subscription_status)}>
              {activePlan?.name ?? billing.plan_tier} · {formatStatusLabel(billing.subscription_status)}
            </Badge>
          ) : undefined
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {billing?.stripe_customer_id && (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  className="min-h-11 sm:min-h-0"
                  onClick={() => void handleSyncStripe()}
                  loading={busyKey === "sync-stripe"}
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("console.ext.common.refreshStatus")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="min-h-11 sm:min-h-0"
                  onClick={() => void handlePortal()}
                  loading={busyKey === "portal"}
                >
                  <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("console.ext.billing.managePortal")}
                </Button>
              </>
            )}
            <Button
              size="sm"
              variant="outline"
              className="min-h-11 sm:min-h-0"
              onClick={() => void load(true)}
              loading={loading}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {t("console.ext.common.refresh")}
            </Button>
          </div>
        }
      />

      <ConsoleSectionNav
        ariaLabel={t("console.ext.billing.pageTitle")}
        activeId={activeSection}
        className="no-scrollbar [&>div]:flex-nowrap sm:[&>div]:flex-wrap"
        items={[
          {
            id: "overview",
            label: t("console.nav.overview"),
            to: ROUTES.consoleBilling,
            end: true,
            icon: CreditCard,
          },
          {
            id: "payouts",
            label: t("console.ext.connect.title"),
            to: ROUTES.consoleBillingSection("payouts"),
            icon: Landmark,
            badge: connectPresentation.badgeLabel,
          },
          {
            id: "plans",
            label: t("console.ext.billing.plansTitle"),
            to: ROUTES.consoleBillingSection("plans"),
            icon: Layers,
          },
          {
            id: "invoices",
            label: t("console.ext.billing.invoicesTitle"),
            to: ROUTES.consoleBillingSection("invoices"),
            icon: Receipt,
          },
        ]}
      />

      {!allowManageBilling && (
        <div
          role="status"
          className="rounded-xl border border-amber-300/60 bg-amber-50/70 px-4 py-2.5 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200"
        >
          Your current role (<span className="font-mono">{principal?.role_id}</span>) has read-only billing access. Ask a Workspace Owner to change plans or manage payouts.
        </div>
      )}

      <BillingOverviewStrip
        showKpis={activeSection === "overview" || activeSection === "payouts"}
        activePlan={activePlan}
        billing={billing}
        connectStatus={connectStatus}
        connectBadgeLabel={connectPresentation.badgeLabel}
        targetUpgradePlan={targetUpgradePlan}
        hasEntitledStripeSub={hasEntitledStripeSub}
        interval={interval}
        busyKey={busyKey}
        onActivateUpgrade={(planCode) =>
          void (planCode === "starter" || planCode === "free"
            ? handleActivateFree()
            : hasEntitledStripeSub
              ? handleSwitchPlan(planCode, interval)
              : handleCheckout(planCode))
        }
        onDismissUpgrade={() => {
          clearIntendedPlan();
          const next = new URLSearchParams(searchParams);
          next.delete("upgrade");
          next.delete("plan");
          next.delete("billing");
          setSearchParams(next, { replace: true });
        }}
      />

      {(activeSection === "overview" || activeSection === "payouts") && payoutsSectionNode}

      {(activeSection === "overview" || activeSection === "plans") && summary && (
        <PlanUsageLimitsCard summary={summary} />
      )}

      {(activeSection === "overview" || activeSection === "plans") && (
        <BillingPlansGridCard
          plans={plans}
          benchmark={benchmark}
          billing={billing}
          interval={interval}
          hasEntitledStripeSub={hasEntitledStripeSub}
          busyKey={busyKey}
          onChangeInterval={setInterval}
          onSwitchPlan={(code, nextInt) => void handleSwitchPlan(code, nextInt)}
          onPortal={(flow) => void handlePortal(flow)}
          onCheckout={(code) => void handleCheckout(code)}
          onActivateFree={() => void handleActivateFree()}
          canManageBilling={allowManageBilling}
          onEnterpriseInfo={() =>
            toast({
              kind: "info",
              title: "Enterprise plan provisioning",
              description:
                "Contact your GALX platform operator to provision dedicated Enterprise limits.",
            })
          }
        />
      )}

      {(activeSection === "overview" || activeSection === "invoices") && billing && (
        <BillingListingFeesCard
          billing={billing}
          busyKey={busyKey}
          onSettleListingFees={() => void handleSettleListingFees()}
        />
      )}

      {(activeSection === "overview" || activeSection === "invoices") && (
        <BillingInvoicesCard invoices={summary?.invoices ?? []} />
      )}
    </div>
  );
}
