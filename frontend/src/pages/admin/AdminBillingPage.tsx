// [LAYER: UI]
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Activity, CheckCircle2, CreditCard, RefreshCw, Webhook } from "lucide-react";
import { getTenantQuotas, setTenantTier } from "@/api/admin";
import {
  createBillingCheckoutSession,
  createBillingPortalSession,
  getBillingSummary,
  getStripeLiveStatus,
  listBillingWebhookEvents,
} from "@/api/billing";
import { AdminConnectRiskPanel } from "@/components/admin/AdminConnectRiskPanel";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Field, Select } from "@/components/ui/Input";
import { PageHeader } from "@/components/ui/PageHeader";
import { KpiGridSkeleton } from "@/components/ui/Skeleton";
import { EmptyState, ErrorState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { hasAdminPermission } from "@/lib/admin-access";
import { useAuth } from "@/lib/auth-context";
import { formatCents, formatDateTime } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import type {
  BillingWebhookEventRecord,
  InferenceTierKind,
  StripePlatformStatusResponse,
  TenantBillingSummary,
  TenantQuotaRecord,
} from "@/types/galx";

const TIER_RANK: Record<InferenceTierKind, number> = {
  free: 0,
  global: 1,
  standard: 2,
  pro: 3,
  enterprise: 4,
};

export function AdminBillingPage() {
  const { principal } = useAuth();
  const { toast } = useToast();
  const { t } = useI18n();
  const canWriteTier = hasAdminPermission(principal, "platform:billing:write");
  const [quotas, setQuotas] = useState<TenantQuotaRecord | null>(null);
  const [summary, setSummary] = useState<TenantBillingSummary | null>(null);
  const [stripeStatus, setStripeStatus] = useState<StripePlatformStatusResponse | null>(null);
  const [webhookEvents, setWebhookEvents] = useState<BillingWebhookEventRecord[]>([]);
  const [tier, setTier] = useState<InferenceTierKind>("standard");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [probeBusy, setProbeBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const load = useCallback(async (probe = false) => {
    setLoading(true);
    setError(null);
    try {
      const q = await getTenantQuotas();
      setQuotas(q);
      setTier(q.tier);
      const [sumRes, statusRes, eventsRes] = await Promise.allSettled([
        getBillingSummary(),
        getStripeLiveStatus(probe),
        listBillingWebhookEvents(),
      ]);
      if (sumRes.status === "fulfilled") setSummary(sumRes.value);
      if (statusRes.status === "fulfilled") setStripeStatus(statusRes.value);
      if (eventsRes.status === "fulfilled") setWebhookEvents(eventsRes.value);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load subscription tier");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  const currentRank = quotas ? TIER_RANK[quotas.tier] ?? 0 : 0;
  const targetRank = TIER_RANK[tier] ?? 0;
  const isDowngrade = Boolean(quotas && targetRank < currentRank);

  async function handleProbeLiveStripe() {
    setProbeBusy(true);
    try {
      const res = await getStripeLiveStatus(true);
      setStripeStatus(res);
      if (res.stripe.live_probe_error) {
        toast({
          kind: "error",
          title: "Stripe live probe reported an issue",
          description: res.stripe.live_probe_error,
        });
      } else {
        toast({
          kind: "success",
          title: "Stripe connection verified",
          description: res.stripe.live_account_id
            ? `Account ${res.stripe.live_account_id} (mode=${res.stripe.mode})`
            : `Mode=${res.stripe.mode}`,
        });
      }
    } catch (err) {
      toast({
        kind: "error",
        title: "Stripe probe failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setProbeBusy(false);
    }
  }

  async function handleStripeAction(kind: "growth" | "studio" | "portal") {
    setBusy(true);
    try {
      const origin = window.location.origin;
      const res =
        kind === "portal"
          ? await createBillingPortalSession(window.location.href)
          : await createBillingCheckoutSession({
              plan: kind,
              interval: "monthly",
              success_url: `${origin}/console/billing?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
              cancel_url: `${origin}/console/billing?checkout=canceled`,
            });
      let isStripeHosted = false;
      try {
        const parsed = new URL(res.url);
        isStripeHosted =
          parsed.protocol === "https:" &&
          (parsed.hostname === "checkout.stripe.com" ||
            parsed.hostname === "billing.stripe.com" ||
            parsed.hostname === "connect.stripe.com");
      } catch {
        isStripeHosted = false;
      }
      if (isStripeHosted) {
        window.location.assign(res.url);
      } else {
        toast({ kind: "success", title: "Stripe session ready", description: res.url });
        await load(false);
      }
    } catch (err) {
      toast({
        kind: "error",
        title: "Stripe action failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function executeUpdateTier() {
    setBusy(true);
    try {
      const updated = await setTenantTier(tier);
      setQuotas(updated);
      toast({ kind: "success", title: `Plan tier updated to ${formatStatusLabel(updated.tier)}` });
      await load(false);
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

  function handleUpdateTierSubmit(e: FormEvent) {
    e.preventDefault();
    if (quotas && tier === quotas.tier) {
      toast({ kind: "info", title: "No tier change selected" });
      return;
    }
    setConfirmOpen(true);
  }

  if (loading && !quotas) {
    return (
      <div className="space-y-6">
        <PageHeader
          title={t("admin.page.billing")}
          description={t("admin.ext.billing.desc")}
        />
        <KpiGridSkeleton count={4} />
      </div>
    );
  }
  if (error && !quotas) return <ErrorState message={error} onRetry={() => void load(false)} />;

  const readiness = stripeStatus?.stripe ?? summary?.stripe;
  const rollup = stripeStatus?.platform_rollup;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("admin.page.billing")}
        description={t("admin.ext.billing.desc")}
        actions={
          <>
            <Link
              to={ROUTES.adminTenants}
              className="inline-flex items-center rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted"
            >
              {t("admin.nav.tenants")}
            </Link>
            <Link
              to={ROUTES.adminConfig}
              className="inline-flex items-center rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted"
            >
              {t("admin.nav.config")}
            </Link>
            <Button
              size="sm"
              variant="outline"
              onClick={() => void handleProbeLiveStripe()}
              loading={probeBusy}
            >
              <Activity className="h-3.5 w-3.5" aria-hidden="true" />
              {t("admin.ext.billing.testStripe")}
            </Button>
            <Button size="sm" variant="outline" onClick={() => void load(false)} loading={loading}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {t("console.ext.common.refresh")}
            </Button>
          </>
        }
      />

      {/* Platform Monetization Rollup */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardBody className="space-y-1">
            <div className="text-xs font-medium text-muted-foreground">{t("admin.ext.billing.estimatedMrr")}</div>
            <div className="font-mono text-xl font-bold text-foreground">
              {formatCents(rollup?.estimated_mrr_cents ?? 0)}
            </div>
            <div className="text-xs text-muted-foreground">Across tracked SaaS subscriptions</div>
          </CardBody>
        </Card>
        <Card>
          <CardBody className="space-y-1">
            <div className="text-xs font-medium text-muted-foreground">{t("admin.ext.billing.activePaidTenants")}</div>
            <div className="font-mono text-xl font-bold text-foreground">
              {rollup?.active_paid_tenants ?? 0} / {rollup?.tracked_tenants ?? 0}
            </div>
            <div className="text-xs text-muted-foreground">Entitled Global / Growth / Studio / Enterprise</div>
          </CardBody>
        </Card>
        <Card>
          <CardBody className="space-y-1">
            <div className="text-xs font-medium text-muted-foreground">{t("admin.ext.billing.totalGmv")}</div>
            <div className="font-mono text-xl font-bold text-foreground">
              {formatCents(rollup?.total_gmv_cents ?? 0)}
            </div>
            <div className="text-xs text-muted-foreground">Settled via Stripe PaymentIntents</div>
          </CardBody>
        </Card>
        <Card>
          <CardBody className="space-y-1">
            <div className="text-xs font-medium text-muted-foreground">{t("admin.ext.billing.platformFees")}</div>
            <div className="font-mono text-xl font-bold text-foreground">
              {formatCents(rollup?.total_platform_fees_cents ?? 0)}
            </div>
            <div className="text-xs text-muted-foreground">Stripe Connect application_fee_amount</div>
          </CardBody>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Live Stripe & Webhook Configuration Card */}
        <Card>
          <CardHeader
            title={t("admin.ext.billing.stripeHealthTitle")}
            description={t("admin.ext.billing.desc")}
            actions={
              <Badge tone={readiness?.configured ? "success" : "warning"}>
                {readiness?.mode ?? "unconfigured"}
              </Badge>
            }
          />
          <CardBody className="space-y-3 text-xs">
            <div className="flex flex-wrap gap-2">
              <Badge tone={readiness?.publishable_key_present ? "success" : "warning"}>
                Publishable Key: {readiness?.publishable_key_present ? "Set" : "Missing"}
              </Badge>
              <Badge tone={readiness?.webhook_secret_configured ? "success" : "warning"}>
                Platform Webhook Secret: {readiness?.webhook_secret_configured ? "Set" : "Missing"}
              </Badge>
              <Badge tone={readiness?.connect_webhook_secret_configured ? "success" : "neutral"}>
                Connect Webhook Secret: {readiness?.connect_webhook_secret_configured ? "Set" : "Fallback/Unset"}
              </Badge>
              <Badge tone={readiness?.strict_stripe_billing ? "primary" : "neutral"}>
                Strict Billing: {readiness?.strict_stripe_billing ? "Enforced" : "Optional"}
              </Badge>
            </div>

            {readiness?.live_account_id && (
              <div className="flex items-center gap-2 rounded-lg border border-border bg-background-lighter p-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                <span>
                  Verified Stripe Account <span className="font-mono">{readiness.live_account_id}</span>{" "}
                  (charges={String(readiness.live_charges_enabled)}, livemode={String(readiness.live_livemode)})
                </span>
              </div>
            )}

            {readiness?.live_probe_error && (
              <p className="rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-destructive">
                {readiness.live_probe_error}
              </p>
            )}

            <div className="space-y-1">
              <div className="font-medium text-foreground">Configured Recurring Prices</div>
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(readiness?.prices_configured ?? {}).map(([k, ok]) => (
                  <Badge key={k} tone={ok ? "success" : "neutral"}>
                    {k}: {ok ? "ok" : "unset"}
                  </Badge>
                ))}
              </div>
            </div>

            <div className="space-y-1 text-muted-foreground">
              <div className="font-medium text-foreground">Webhook Receiver Routes</div>
              <div className="font-mono text-[11px]">
                {(readiness?.webhook_endpoints ?? [
                  "/v1/billing/webhooks/stripe",
                  "/v1/billing/webhooks/stripe-connect",
                ]).join("  ·  ")}
              </div>
              <div className="pt-1 font-mono text-[11px]">
                CLI: npm run stripe:setup -- --provision --base-url https://your-domain
              </div>
            </div>
          </CardBody>
        </Card>

        {/* Tenant Plan Tier & Stripe Controls */}
        <Card>
          <CardHeader
            title={t("admin.ext.common.planTier")}
            actions={<Badge tone="primary">{formatStatusLabel(quotas?.tier ?? "unknown")}</Badge>}
          />
          <CardBody className="space-y-4">
            <form onSubmit={handleUpdateTierSubmit} className="space-y-4">
              <Field label={t("admin.ext.common.planTier")} htmlFor="bill-tier">
                <Select
                  id="bill-tier"
                  value={tier}
                  disabled={!canWriteTier}
                  onChange={(e) => setTier(e.target.value as InferenceTierKind)}
                >
                  <option value="free">Free (Starter — $0/mo, 2.0% fee)</option>
                  <option value="standard">Standard (Growth — $29/mo, 0.5% fee)</option>
                  <option value="pro">Pro (Studio — $79/mo, 0% fee)</option>
                  <option value="enterprise" disabled={quotas?.tier !== "enterprise"}>
                    {quotas?.tier === "enterprise"
                      ? "Enterprise ($299/mo, 0% fee)"
                      : "Enterprise ($299/mo · Operator provisioned)"}
                  </option>
                </Select>
              </Field>
              {!canWriteTier && (
                <p className="text-xs text-muted-foreground">
                  {t("admin.ext.common.readOnlyPerm", { permission: "platform:billing:write" })}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button type="submit" loading={busy} disabled={!canWriteTier || busy}>
                  {t("admin.ext.tenants.saveTier")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!canWriteTier || busy}
                  onClick={() => void handleStripeAction("growth")}
                >
                  <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                  Checkout Growth
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!canWriteTier || busy}
                  onClick={() => void handleStripeAction("portal")}
                >
                  {t("console.ext.billing.managePortal")}
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>
      </div>

      {/* Pre-Emptive Stripe Radar & Connect Risk Underwriting Queue */}
      <AdminConnectRiskPanel
        canWrite={
          canWriteTier || hasAdminPermission(principal, "platform:compliance:write")
        }
      />

      {/* Invoices & Webhook Audit Tables */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title={t("admin.ext.billing.invoicesTitle")}
            description={t("console.ext.billing.invoicesTitle")}
          />
          <CardBody>
            {!summary?.invoices.length ? (
              <EmptyState
                title={t("console.ext.billing.noInvoices")}
                description={t("admin.ext.billing.desc")}
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border text-muted-foreground">
                    <tr>
                      <th scope="col" className="py-2 pr-3 font-medium">{t("console.ext.billing.invoice")}</th>
                      <th scope="col" className="py-2 pr-3 font-medium">{t("common.status")}</th>
                      <th scope="col" className="py-2 pr-3 font-medium">{t("console.ext.common.paid")}</th>
                      <th scope="col" className="py-2 font-medium">{t("console.ext.common.created")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {summary.invoices.slice(0, 10).map((inv) => (
                      <tr key={inv.invoice_id}>
                        <td className="py-2 pr-3 font-mono">{inv.invoice_id}</td>
                        <td className="py-2 pr-3">
                          <Badge tone={statusTone(inv.status)}>{formatStatusLabel(inv.status)}</Badge>
                        </td>
                        <td className="py-2 pr-3 font-mono">
                          {formatCents(inv.amount_paid_cents, inv.currency.toUpperCase())}
                        </td>
                        <td className="py-2 text-muted-foreground">
                          {formatDateTime(inv.created_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title={t("admin.ext.billing.webhooksTitle")}
            description="Signature-verified events handled by /v1/billing/webhooks/stripe*."
            actions={<Webhook className="h-4 w-4 text-primary" aria-hidden="true" />}
          />
          <CardBody>
            {!webhookEvents.length ? (
              <EmptyState
                title={t("console.ext.common.noResults")}
                description="Signed platform and Connect webhook events appear here once received."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border text-muted-foreground">
                    <tr>
                      <th scope="col" className="py-2 pr-3 font-medium">{t("admin.ext.common.action")}</th>
                      <th scope="col" className="py-2 pr-3 font-medium">Source</th>
                      <th scope="col" className="py-2 pr-3 font-medium">{t("admin.ext.common.outcome")}</th>
                      <th scope="col" className="py-2 font-medium">{t("admin.ext.common.timestamp")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {webhookEvents.slice(0, 10).map((ev) => (
                      <tr key={ev.event_id}>
                        <td className="py-2 pr-3 font-mono">{ev.event_type}</td>
                        <td className="py-2 pr-3 text-muted-foreground">{ev.source}</td>
                        <td className="py-2 pr-3">
                          <Badge
                            tone={
                              ev.outcome === "applied" || ev.outcome === "processed"
                                ? "success"
                                : "neutral"
                            }
                          >
                            {ev.outcome}
                          </Badge>
                        </td>
                        <td className="py-2 text-muted-foreground">
                          {formatDateTime(ev.received_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={async () => {
          setConfirmOpen(false);
          await executeUpdateTier();
        }}
        tone={isDowngrade ? "warning" : "primary"}
        title={
          isDowngrade
            ? `Downgrade Tenant Plan to "${formatStatusLabel(tier)}"?`
            : `Update Tenant Plan to "${formatStatusLabel(tier)}"?`
        }
        description={
          isDowngrade
            ? "Downgrading reduces storefront, product, staff, and concurrency limits immediately."
            : "This updates runtime quota allocations for the active tenant."
        }
        consequences={
          isDowngrade
            ? [
                `Current tier: ${formatStatusLabel(quotas?.tier ?? "unknown")} -> New tier: ${formatStatusLabel(tier)}`,
                "Requests exceeding the lower tier limits will be throttled.",
              ]
            : undefined
        }
        confirmLabel={isDowngrade ? "Confirm Downgrade" : "Confirm Tier Change"}
        loading={busy}
      />
    </div>
  );
}
