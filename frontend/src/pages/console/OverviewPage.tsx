// [LAYER: UI]
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Boxes,
  Crown,
  DollarSign,
  ExternalLink,
  Headphones,
  Landmark,
  Megaphone,
  MessageSquare,
  PackageCheck,
  Palette,
  Plus,
  Rocket,
  ShoppingBag,
  Sparkles,
  Users,
} from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import {
  getBillingSummary,
  getStripeConnectStatus,
  peekBillingSummary,
  peekStripeConnectStatus,
} from "@/api/billing";
import { getOpsOverview, parseStorefrontConfig, peekOpsOverview } from "@/api/console";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { MetricStrip } from "@/components/ui/MetricStrip";
import { PageHeader } from "@/components/ui/PageHeader";
import { KpiGridSkeleton, TableSkeleton } from "@/components/ui/Skeleton";
import { ErrorState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import { useConsoleMetrics } from "@/lib/console-metrics-context";
import { cn } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import { resolveConnectPresentation } from "@/lib/stripe-connect";
import type { ConnectStatusResponse, StripeLiveReadinessView } from "@/types/billing";
import type { OpsOverviewSnapshot } from "@/types/galx";
import { NoStoreState } from "./NoStoreState";
import { StoreSetupGuide } from "./StoreSetupGuide";

export function OverviewPage() {
  const { activeStore, activeSlug, settings, clearIntendedPlan } = useAuth();
  const { unreadMessages } = useConsoleMetrics();
  const { t, formatMoney, formatDate, formatNumber } = useI18n();
  const { toast } = useToast();
  const location = useLocation();
  const onboardingWarning =
    (location.state as { onboardingWarning?: string } | null)?.onboardingWarning ?? null;
  const [snapshot, setSnapshot] = useState<OpsOverviewSnapshot | null>(() =>
    activeSlug ? peekOpsOverview(activeSlug) : null,
  );
  const [connectStatus, setConnectStatus] = useState<ConnectStatusResponse | null>(() =>
    peekStripeConnectStatus(),
  );
  const [stripeReadiness, setStripeReadiness] = useState<StripeLiveReadinessView | null>(
    () => peekBillingSummary()?.stripe ?? null,
  );
  const [loading, setLoading] = useState(() =>
    Boolean(activeSlug) && !peekOpsOverview(activeSlug),
  );
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (force = false) => {
    if (!activeSlug) return;
    const cached = force ? null : peekOpsOverview(activeSlug);
    if (cached) {
      setSnapshot(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    // Hydrate billing & connect status in the background without ever blocking the overview UI
    void getStripeConnectStatus(force)
      .then((res) => setConnectStatus(res))
      .catch(() => undefined);
    void getBillingSummary(force)
      .then((res) => setStripeReadiness(res?.stripe ?? null))
      .catch(() => undefined);
    try {
      const data = await getOpsOverview(activeSlug, force);
      setSnapshot(data);
    } catch (err) {
      if (!cached) {
        setError(err instanceof Error ? err.message : "Failed to load store overview");
      }
    } finally {
      setLoading(false);
    }
  }, [activeSlug]);

  useEffect(() => {
    void load();
  }, [load]);

  const products = snapshot?.products ?? [];
  const orders = snapshot?.orders ?? [];
  const customers = snapshot?.customers ?? [];
  const tickets = snapshot?.tickets ?? [];

  const grossRevenue = useMemo(
    () => orders.reduce((sum, o) => sum + (o.total_cents || 0), 0),
    [orders],
  );
  const lowStock = useMemo(
    () => (snapshot?.inventory ?? []).filter((i) => i.available <= i.reorder_point),
    [snapshot?.inventory],
  );
  const activeProductCount = useMemo(
    () => products.filter((p) => p.active).length,
    [products],
  );
  const unfulfilledOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.fulfillment_status.toLowerCase() !== "fulfilled" &&
          o.status.toLowerCase() !== "cancelled" &&
          o.status.toLowerCase() !== "refunded",
      ),
    [orders],
  );
  const openTickets = useMemo(
    () =>
      tickets.filter((t) => {
        const s = t.status.toLowerCase();
        return s !== "resolved" && s !== "closed";
      }),
    [tickets],
  );
  const storeCfg = useMemo(() => parseStorefrontConfig(activeStore ?? null), [activeStore]);

  const warningBanner = onboardingWarning ? (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50/80 px-4 py-3 text-xs text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200"
    >
      <span>
        Account created, but initial storefront setup needs review: {onboardingWarning}
      </span>
      <Link
        to={activeStore ? ROUTES.consoleStorefront : ROUTES.consoleOverview}
        className="font-semibold underline hover:opacity-80"
      >
        {activeStore ? "Finish storefront setup" : "Review workspace setup"} &rarr;
      </Link>
    </div>
  ) : null;

  if (!activeStore) {
    return (
      <div className="space-y-6">
        {warningBanner}
        <NoStoreState />
      </div>
    );
  }

  if (loading && !snapshot) {
    return (
      <div className="space-y-6">
        <PageHeader
          title={t("console.page.overview")}
          description={`${activeStore.name} — Store health & launch checklist`}
        />
        <KpiGridSkeleton count={4} label="Loading store overview..." />
        <TableSkeleton rows={4} columns={3} />
      </div>
    );
  }

  const syncErrorBanner = error ? (
    <ErrorState message={error} onRetry={() => void load()} />
  ) : null;

  const isPublished = Boolean(activeStore.published?.slug);
  const payoutReady = Boolean(connectStatus?.charges_enabled && connectStatus?.payouts_enabled);
  const connectPres = resolveConnectPresentation(connectStatus, stripeReadiness);
  const intendedPlan = settings.intendedPlan;
  const storeCurrency = storeCfg.currency || orders[0]?.currency || "USD";
  const activeTierCount = (storeCfg.subscriptionTiers ?? []).filter((tier) => tier.active).length;

  const attentionItems: Array<{ label: string; count?: number; to: string; icon: typeof PackageCheck }> = [];
  if (unfulfilledOrders.length > 0) {
    attentionItems.push({
      label: "Orders to fulfill",
      count: unfulfilledOrders.length,
      to: `${ROUTES.consoleOrders}?status=unfulfilled`,
      icon: PackageCheck,
    });
  }
  if (lowStock.length > 0) {
    attentionItems.push({
      label: "Items running low",
      count: lowStock.length,
      to: `${ROUTES.consoleProducts}?filter=low_stock`,
      icon: AlertTriangle,
    });
  }
  if (openTickets.length > 0) {
    attentionItems.push({
      label: "Open support tickets",
      count: openTickets.length,
      to: `${ROUTES.consoleSupport}?status=open`,
      icon: MessageSquare,
    });
  }
  if (unreadMessages > 0) {
    attentionItems.push({
      label: "Unread messages",
      count: unreadMessages,
      to: ROUTES.consoleMessages,
      icon: MessageSquare,
    });
  }
  if (!isPublished) {
    attentionItems.push({
      label: "Storefront is in Draft — publish to go live",
      to: ROUTES.consoleStorefront,
      icon: Rocket,
    });
  }
  if (
    !payoutReady &&
    (products.length > 0 ||
      connectPres.checkoutBlockedByConnect ||
      connectPres.stage === "action_required" ||
      connectPres.stage === "restricted")
  ) {
    attentionItems.push({
      label:
        connectPres.stage === "action_required" || connectPres.stage === "restricted"
          ? "Finish Stripe verification"
          : connectPres.stage === "pending_verification"
            ? "Stripe verification under review"
            : connectPres.checkoutBlockedByConnect
              ? "Activate Stripe payouts to enable checkout"
              : "Connect Stripe payouts",
      to: ROUTES.consoleBillingSection("payouts"),
      icon: Landmark,
    });
  }

  const inboxAndTicketCount = unreadMessages + openTickets.length;

  return (
    <div className="space-y-5">
      {warningBanner}
      {syncErrorBanner}

      {intendedPlan && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-primary/8 px-4 py-3 text-xs"
        >
          <div className="flex items-center gap-2.5">
            <Sparkles className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <p className="font-semibold text-foreground">
                Your Starter store is live! Finish activating{" "}
                <span className="capitalize">
                  {intendedPlan.marketingPlan ?? intendedPlan.tier}
                </span>{" "}
                ({intendedPlan.billing})
              </p>
              <p className="text-muted-foreground">
                Unlock lower fees and expanded storefront limits via Stripe Checkout whenever you’re ready.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              to={`${ROUTES.consoleBilling}?upgrade=${encodeURIComponent(intendedPlan.marketingPlan ?? intendedPlan.tier)}&billing=${encodeURIComponent(intendedPlan.billing)}`}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Continue to Billing
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <Button type="button" size="sm" variant="ghost" onClick={clearIntendedPlan}>
              {t("console.ext.billing.continueFree")}
            </Button>
          </div>
        </div>
      )}

      {/* Mobile-First Dispatch Hero Card */}
      <section
        aria-label={t("console.page.overview")}
        className="rounded-3xl border border-border bg-card p-5 shadow-2xs sm:p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-extrabold tracking-tight text-foreground sm:text-2xl">
                {activeStore.name}
              </h1>
              <Badge tone={isPublished ? "success" : "warning"}>
                {activeStore.published?.slug
                  ? `${t("common.published")} · /store/${activeStore.published.slug}`
                  : t("common.draft")}
              </Badge>
            </div>
            <div className="flex flex-wrap items-baseline gap-2.5 pt-1">
              <span className="text-3xl font-extrabold tracking-tight tabular-nums text-foreground sm:text-4xl">
                {formatMoney(grossRevenue, storeCurrency)}
              </span>
              <span className="text-xs font-medium text-muted-foreground">
                {formatNumber(orders.length)} {t("console.ext.overview.totalOrders")}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={ROUTES.consoleProductNew}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t("console.ext.products.addProduct")}
            </Link>
            {activeStore.published?.slug ? (
              <Link
                to={ROUTES.storeRoot(activeStore.published.slug)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-background px-4 text-xs font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t("console.openStorefront")}
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            ) : (
              <Link
                to={ROUTES.consoleStorefront}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-background px-4 text-xs font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t("console.ext.common.configure")}
                <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
              </Link>
            )}
          </div>
        </div>

        {/* 3-Tile Dispatch Triage Strip */}
        <div className="dispatch-rule mt-5 grid grid-cols-3 gap-2.5 pt-5 sm:gap-3">
          <Link
            to={`${ROUTES.consoleOrders}?status=unfulfilled`}
            className={cn(
              "dispatch-tap flex min-h-[80px] flex-col justify-between rounded-2xl border p-3.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              unfulfilledOrders.length > 0
                ? "border-[var(--dispatch-signal)] bg-[var(--dispatch-signal-soft)]"
                : "border-border bg-background hover:bg-muted/60",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span
                className={cn(
                  "text-2xl font-extrabold leading-none tabular-nums sm:text-3xl",
                  unfulfilledOrders.length > 0 ? "text-[var(--dispatch-signal)]" : "text-foreground",
                )}
              >
                {formatNumber(unfulfilledOrders.length)}
              </span>
              {unfulfilledOrders.length > 0 && (
                <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--dispatch-signal)]" aria-hidden="true" />
              )}
            </div>
            <span className="mt-1.5 text-[11px] font-semibold text-muted-foreground sm:text-xs">
              {t("console.nav.orders")}
            </span>
          </Link>

          <Link
            to={`${ROUTES.consoleProducts}?filter=low_stock`}
            className={cn(
              "dispatch-tap flex min-h-[80px] flex-col justify-between rounded-2xl border p-3.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              lowStock.length > 0
                ? "border-amber-500/70 bg-amber-50/70 dark:bg-amber-950/30"
                : "border-border bg-background hover:bg-muted/60",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span
                className={cn(
                  "text-2xl font-extrabold leading-none tabular-nums sm:text-3xl",
                  lowStock.length > 0 ? "text-amber-700 dark:text-amber-300" : "text-foreground",
                )}
              >
                {formatNumber(lowStock.length)}
              </span>
              {lowStock.length > 0 && (
                <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-amber-500" aria-hidden="true" />
              )}
            </div>
            <span className="mt-1.5 text-[11px] font-semibold text-muted-foreground sm:text-xs">
              Low stock
            </span>
          </Link>

          <Link
            to={ROUTES.consoleMessages}
            className={cn(
              "dispatch-tap flex min-h-[80px] flex-col justify-between rounded-2xl border p-3.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              inboxAndTicketCount > 0
                ? "border-primary/60 bg-accent/60"
                : "border-border bg-background hover:bg-muted/60",
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <span
                className={cn(
                  "text-2xl font-extrabold leading-none tabular-nums sm:text-3xl",
                  inboxAndTicketCount > 0 ? "text-primary" : "text-foreground",
                )}
              >
                {formatNumber(inboxAndTicketCount)}
              </span>
              {inboxAndTicketCount > 0 && (
                <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />
              )}
            </div>
            <span className="mt-1.5 text-[11px] font-semibold text-muted-foreground sm:text-xs">
              {t("console.nav.messages")}
            </span>
          </Link>
        </div>
      </section>

      {attentionItems.length > 0 && (
        <section
          aria-label="Needs attention"
          className="flex flex-nowrap items-center gap-2 overflow-x-auto [scrollbar-width:none] rounded-2xl border border-border bg-card px-3.5 py-2.5 text-xs sm:flex-wrap sm:px-4"
        >
          <span className="me-1 shrink-0 text-[11px] font-bold text-muted-foreground">
            Needs Attention:
          </span>
          {attentionItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.label}
                to={item.to}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1 font-medium text-foreground transition-colors hover:border-primary/50 hover:bg-accent/50 sm:min-h-[34px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Icon className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                <span>{item.label}</span>
                {item.count !== undefined && (
                  <span className="rounded-full bg-primary/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-primary tabular-nums">
                    {item.count}
                  </span>
                )}
              </Link>
            );
          })}
        </section>
      )}

      <StoreSetupGuide
        storeKey={activeStore.published?.slug || activeStore.app_id}
        storeSlug={activeStore.published?.slug}
        isPublished={isPublished}
        productsCount={products.length}
        payoutReady={payoutReady}
        connectStatus={connectStatus}
        stripeReadiness={stripeReadiness}
        hasBranding={Boolean(activeStore.published?.slug || activeStore.description)}
        onCopyLiveUrl={(liveSlug) => {
          const url = `${window.location.origin}${ROUTES.storeRoot(liveSlug)}`;
          void navigator.clipboard?.writeText(url).catch(() => undefined);
          toast({ kind: "success", title: "Storefront URL copied", description: url });
        }}
      />

      <section aria-label={t("console.ext.overview.quickActions")} className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs font-bold text-muted-foreground">
            {t("console.ext.overview.quickActions")}
          </h2>
          <Link
            to={ROUTES.consoleStorefrontSection("modules")}
            className="text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
          >
            {t("console.ext.storefront.modules")} &rarr;
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
          <Link
            to={ROUTES.consoleProductNew}
            className="group flex min-h-[72px] items-start gap-3 rounded-2xl border border-border bg-card p-3.5 text-xs transition-colors hover:border-primary/40 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Boxes className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="min-w-0 space-y-0.5">
              <span className="block font-semibold text-foreground group-hover:text-primary">
                {t("console.nav.products")}
              </span>
              <span className="block text-[11px] leading-snug text-muted-foreground">
                Add &amp; publish listings
              </span>
            </span>
          </Link>
          <Link
            to={ROUTES.consoleOrders}
            className="group flex min-h-[72px] items-start gap-3 rounded-2xl border border-border bg-card p-3.5 text-xs transition-colors hover:border-primary/40 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="min-w-0 space-y-0.5">
              <span className="block font-semibold text-foreground group-hover:text-primary">
                {t("console.nav.orders")}
              </span>
              <span className="block text-[11px] leading-snug text-muted-foreground">
                Fulfillment &amp; payouts
              </span>
            </span>
          </Link>
          <Link
            to={`${ROUTES.consoleMessages}?tab=outreach`}
            className="group flex min-h-[72px] items-start gap-3 rounded-2xl border border-border bg-card p-3.5 text-xs transition-colors hover:border-primary/40 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Megaphone className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="min-w-0 space-y-0.5">
              <span className="block font-semibold text-foreground group-hover:text-primary">
                {t("console.ext.messages.outreach")}
              </span>
              <span className="block text-[11px] leading-snug text-muted-foreground">
                Welcome notes &amp; VIP drops
              </span>
            </span>
          </Link>
          <Link
            to={ROUTES.consoleStorefront}
            className="group flex min-h-[72px] items-start gap-3 rounded-2xl border border-border bg-card p-3.5 text-xs transition-colors hover:border-primary/40 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <Palette className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="min-w-0 space-y-0.5">
              <span className="block font-semibold text-foreground group-hover:text-primary">
                {t("console.page.storefront")}
              </span>
              <span className="block text-[11px] leading-snug text-muted-foreground">
                Logo, banner &amp; modules
              </span>
            </span>
          </Link>
        </div>
      </section>

      <section aria-label="Creator and sales channels" className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 sm:gap-3">
        <Link
          to={`${ROUTES.consoleMessages}?tab=memberships`}
          className="flex min-h-[56px] items-center gap-3 rounded-2xl border border-border bg-card p-3 text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Crown className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block truncate font-semibold">{t("console.ext.creator.membershipTiers")}</span>
            <span className="block truncate text-[11px] text-muted-foreground">
              {formatNumber(activeTierCount)} active tier{activeTierCount === 1 ? "" : "s"}
            </span>
          </span>
        </Link>
        <Link
          to={ROUTES.consoleEbooks}
          className="flex min-h-[56px] items-center gap-3 rounded-2xl border border-border bg-card p-3 text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <BookOpen className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block truncate font-semibold">{t("console.nav.ebooks")}</span>
            <span className="block truncate text-[11px] text-muted-foreground">
              {storeCfg.ebooksEnabled ? "Live on storefront" : "Off · Click to enable"}
            </span>
          </span>
        </Link>
        <Link
          to={ROUTES.consoleMedia}
          className="flex min-h-[56px] items-center gap-3 rounded-2xl border border-border bg-card p-3 text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Headphones className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="min-w-0">
            <span className="block truncate font-semibold">{t("console.nav.media")}</span>
            <span className="block truncate text-[11px] text-muted-foreground">
              {storeCfg.mediaEnabled ? "Live on storefront" : "Off · Click to enable"}
            </span>
          </span>
        </Link>
      </section>

      <MetricStrip
        items={[
          {
            label: t("console.ext.overview.grossRevenue"),
            value: formatMoney(grossRevenue, storeCurrency),
            icon: DollarSign,
            sub: `${formatNumber(orders.length)} ${t("console.ext.overview.totalOrders")}`,
            to: ROUTES.consoleAnalytics,
          },
          {
            label: t("console.ext.overview.activeProducts"),
            value: formatNumber(products.length),
            icon: Boxes,
            sub: `${formatNumber(activeProductCount)} ${t("common.active")}`,
            to: ROUTES.consoleProducts,
          },
          {
            label: t("console.nav.customers"),
            value: formatNumber(customers.length),
            icon: Users,
            sub: "Total store customers",
            to: ROUTES.consoleCustomers,
          },
          {
            label: "Low Stock Alerts",
            value: formatNumber(lowStock.length),
            icon: ShoppingBag,
            sub: "Ready to restock",
            to: `${ROUTES.consoleProducts}?filter=low_stock`,
            tone: lowStock.length > 0 ? "warning" : "default",
          },
        ]}
      />

      <div className="grid gap-4 md:grid-cols-12">
        <Card className="md:col-span-7 rounded-2xl">
          <CardHeader
            title={t("console.ext.overview.recentOrders")}
            actions={
              <Link
                to={ROUTES.consoleOrders}
                className="rounded text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t("console.ext.common.viewAll")}
              </Link>
            }
          />
          <CardBody className="p-0">
            {orders.length === 0 ? (
              <div className="space-y-2.5 p-6 text-center">
                <p className="text-xs text-muted-foreground">
                  No orders yet. Once shoppers check out on your storefront, orders appear here automatically.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {activeStore.published?.slug ? (
                    <Link
                      to={ROUTES.storeRoot(activeStore.published.slug)}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-full border border-border bg-background px-3.5 text-xs font-semibold text-foreground hover:bg-muted"
                    >
                      {t("console.ext.common.viewOnStorefront")}
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </Link>
                  ) : (
                    <Link
                      to={ROUTES.consoleStorefront}
                      className="inline-flex min-h-[38px] items-center gap-1 rounded-full bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:opacity-90"
                    >
                      {t("console.ext.common.publish")}
                    </Link>
                  )}
                  <Link
                    to={`${ROUTES.consoleMessages}?tab=outreach`}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-full border border-border bg-background px-3.5 text-xs font-semibold text-foreground hover:bg-muted"
                  >
                    {t("console.ext.quickCreate.outreach")}
                  </Link>
                </div>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {orders.slice(0, 6).map((o) => (
                  <Link
                    key={o.order_id}
                    to={ROUTES.consoleOrderDetail(o.order_id)}
                    className="flex min-h-[60px] items-center justify-between gap-2.5 px-4 py-3 text-sm transition-colors hover:bg-muted/40 sm:px-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-mono text-xs font-semibold text-primary">
                        {o.order_id}
                      </div>
                      <div className="truncate text-[11px] text-muted-foreground">
                        {formatDate(o.created_at)} · {o.items.reduce((s, i) => s + i.quantity, 0)} item(s)
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3">
                      <Badge tone={statusTone(o.status)}>{formatStatusLabel(o.status)}</Badge>
                      <span className="font-semibold tabular-nums">
                        {formatMoney(o.total_cents, o.currency || storeCurrency)}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </CardBody>
        </Card>

        <Card className="md:col-span-5 rounded-2xl">
          <CardHeader
            title={t("console.ext.products.inventory")}
            actions={
              <Link
                to={ROUTES.consoleProducts}
                className="rounded text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t("console.ext.common.manage")}
              </Link>
            }
          />
          <CardBody className="p-0">
            {error && !snapshot ? (
              <div className="p-6 text-center text-xs text-muted-foreground">
                Unable to load inventory right now. Use Retry above to refresh.
              </div>
            ) : products.length === 0 ? (
              <div className="space-y-2.5 p-6 text-center">
                <div className="text-xs text-muted-foreground">
                  No products in your catalog yet.
                </div>
                <Link
                  to={ROUTES.consoleProductNew}
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-full border border-border bg-background px-3.5 text-xs font-semibold text-foreground hover:bg-muted"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("console.ext.products.addProduct")}
                </Link>
              </div>
            ) : lowStock.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground">
                All {products.length} product(s) have healthy inventory levels.
              </div>
            ) : (
              <div className="divide-y divide-border">
                {lowStock.slice(0, 6).map((inv) => (
                  <Link
                    key={inv.product_id}
                    to={ROUTES.consoleProductEdit(inv.product_id)}
                    className="flex min-h-[60px] items-center justify-between gap-2.5 px-4 py-3 text-sm transition-colors hover:bg-muted/40 sm:px-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-mono text-xs font-semibold text-foreground">
                        {inv.sku}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        Restock threshold: {inv.reorder_point}
                      </div>
                    </div>
                    <Badge tone={inv.available <= 0 ? "destructive" : "warning"} className="shrink-0">
                      {inv.available} available
                    </Badge>
                  </Link>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
