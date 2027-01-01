// [LAYER: UI]
import { Check } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { useI18n } from "@/i18n/context";
import { formatFeeRate, tierOrder } from "@/lib/stripe-redirect";
import { isEntitledSubscriptionStatus } from "@/lib/tenant-access";
import type {
  BillingInterval,
  BillingPortalFlow,
  ShopifySavingsComparison,
  StorefrontMonetizationPlan,
  TenantBillingRecord,
} from "@/types/galx";

export function BillingPlansGridCard({
  plans,
  benchmark,
  billing,
  interval,
  hasEntitledStripeSub,
  busyKey,
  onChangeInterval,
  onSwitchPlan,
  onPortal,
  onCheckout,
  onActivateFree,
  onEnterpriseInfo,
  canManageBilling = true,
}: {
  plans: StorefrontMonetizationPlan[];
  benchmark: ShopifySavingsComparison | null;
  billing?: TenantBillingRecord;
  interval: BillingInterval;
  hasEntitledStripeSub: boolean;
  busyKey: string | null;
  onChangeInterval: (next: BillingInterval) => void;
  onSwitchPlan: (code: string, nextInterval: BillingInterval) => void;
  onPortal: (flow?: BillingPortalFlow) => void;
  onCheckout: (code: string) => void;
  onActivateFree?: () => void;
  onEnterpriseInfo: () => void;
  canManageBilling?: boolean;
}) {
  const { t, formatMoney } = useI18n();
  const isEntitled = isEntitledSubscriptionStatus(billing?.subscription_status);
  return (
    <Card>
      <CardHeader
        title={t("console.ext.billing.plansTitle")}
        description={
          benchmark
            ? `At ${formatMoney(benchmark.monthly_gmv_cents)}/mo GMV, GALX Growth saves ~${formatMoney(benchmark.annual_savings_cents)}/yr compared to ${benchmark.shopify_tier_name}.`
            : "Compare GALX transparent flat pricing and Stripe Connect fee rates."
        }
        actions={
          <div className="inline-flex rounded-lg border border-border bg-background p-0.5">
            <button
              type="button"
              aria-pressed={interval === "monthly"}
              onClick={() => onChangeInterval("monthly")}
              className={`rounded-md px-3 py-1 text-xs font-medium cursor-pointer ${
                interval === "monthly"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {t("console.ext.billing.monthly")}
            </button>
            <button
              type="button"
              aria-pressed={interval === "annual"}
              onClick={() => onChangeInterval("annual")}
              className={`rounded-md px-3 py-1 text-xs font-medium cursor-pointer ${
                interval === "annual"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {t("console.ext.billing.annualSave")}
            </button>
          </div>
        }
      />
      <CardBody className="space-y-4">
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {plans
            .filter((p) => p.self_serve)
            .map((p) => {
              const isCurrent = isEntitled && billing?.plan_tier === p.tier;
              const priceCents =
                interval === "annual" ? p.annual_monthly_price_cents : p.monthly_price_cents;
              return (
                <div
                  key={p.code}
                  className={`flex flex-col justify-between rounded-xl border p-4 ${
                    isCurrent || p.highlighted
                      ? "border-primary bg-background-lighter"
                      : "border-border bg-card"
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-foreground">{p.name}</h3>
                      {isCurrent ? (
                        <Badge tone="primary">{t("console.ext.billing.current")}</Badge>
                      ) : p.highlighted ? (
                        <Badge tone="success">{t("console.ext.billing.popular")}</Badge>
                      ) : null}
                    </div>
                    <div className="flex items-baseline gap-1">
                      <span className="font-mono text-2xl font-bold text-foreground">
                        {formatMoney(priceCents)}
                      </span>
                      <span className="text-xs text-muted-foreground">/mo</span>
                    </div>
                    <div className="text-[11px] font-mono text-primary">
                      {t("console.ext.billing.platformFee", { rate: formatFeeRate(p.platform_fee_bps) })}
                    </div>
                    <p className="text-xs text-muted-foreground">{p.shopify_comparison_label}</p>
                    <ul className="space-y-1.5 border-t border-border pt-3 text-xs text-foreground">
                      {p.features.map((feat) => (
                        <li key={feat} className="flex items-start gap-1.5">
                          <Check
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success"
                            aria-hidden="true"
                          />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-4 pt-2">
                    {isCurrent ? (
                      p.monthly_price_cents > 0 &&
                      hasEntitledStripeSub &&
                      billing?.billing_interval !== interval ? (
                        <Button
                          type="button"
                          size="sm"
                          className="w-full"
                          disabled={!canManageBilling}
                          onClick={() => onSwitchPlan(p.code, interval)}
                          loading={busyKey === `switch:${p.code}`}
                        >
                          {t("console.ext.billing.switchPlan")}
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="w-full"
                          disabled
                        >
                          {t("console.ext.billing.activePlan")}
                        </Button>
                      )
                    ) : p.monthly_price_cents === 0 ? (
                      !isEntitled && onActivateFree ? (
                        <Button
                          type="button"
                          size="sm"
                          className="w-full"
                          disabled={!canManageBilling}
                          onClick={onActivateFree}
                          loading={busyKey === "activate:free"}
                        >
                          {t("console.ext.billing.activateFree")}
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="w-full"
                          onClick={() => onPortal("subscription_cancel")}
                          loading={busyKey === "portal:subscription_cancel"}
                          disabled={!canManageBilling || !billing?.stripe_customer_id}
                        >
                          {hasEntitledStripeSub
                            ? t("console.ext.billing.downgradePortal")
                            : t("console.ext.billing.managePortal")}
                        </Button>
                      )
                    ) : hasEntitledStripeSub ? (
                      <Button
                        type="button"
                        size="sm"
                        className="w-full"
                        disabled={!canManageBilling}
                        onClick={() => onSwitchPlan(p.code, interval)}
                        loading={busyKey === `switch:${p.code}`}
                      >
                        {tierOrder(p.tier) > tierOrder(billing?.plan_tier)
                          ? t("console.ext.billing.upgradePlan")
                          : t("console.ext.billing.switchPlan")}
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        className="w-full"
                        disabled={!canManageBilling}
                        onClick={() => onCheckout(p.code)}
                        loading={busyKey === `checkout:${p.code}`}
                      >
                        {t("console.ext.billing.subscribeTo", { plan: p.name })}
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
        </div>

        {plans
          .filter((p) => !p.self_serve)
          .map((p) => {
            const isCurrent = billing?.plan_tier === p.tier;
            const priceCents =
              interval === "annual" ? p.annual_monthly_price_cents : p.monthly_price_cents;
            return (
              <div
                key={p.code}
                className={`flex flex-col gap-4 rounded-xl border p-4 lg:flex-row lg:items-center lg:justify-between ${
                  isCurrent
                    ? "border-primary bg-background-lighter"
                    : "border-border bg-card"
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-foreground">{p.name}</h3>
                    {isCurrent && <Badge tone="primary">{t("console.ext.billing.current")}</Badge>}
                    <span className="font-mono text-sm font-bold text-foreground">
                      {formatMoney(priceCents)}/mo
                    </span>
                    <span className="text-[11px] font-mono text-primary">
                      {t("console.ext.billing.platformFee", { rate: formatFeeRate(p.platform_fee_bps) })}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {p.shopify_comparison_label}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">{p.tagline}</p>
                  <ul className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-xs text-foreground">
                    {p.features.map((feat) => (
                      <li key={feat} className="inline-flex items-center gap-1.5">
                        <Check className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="shrink-0">
                  {isCurrent ? (
                    <Button type="button" variant="outline" size="sm" disabled>
                      {t("console.ext.billing.activePlan")}
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={onEnterpriseInfo}
                    >
                      {t("console.ext.billing.operatorProvisioned")}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        <p className="text-[11px] text-muted-foreground">
          Direct storefront sales use each plan&apos;s rate above. Orders via GALX Marketplace
          discovery carry a 4.5% transaction fee (excluding sales tax), new items carry a one-time
          $0.15 first-publish listing fee (drafts, edits &amp; retries free), and standard Stripe
          card processing (2.9% + $0.30 US domestic) is separately disclosed.
        </p>
      </CardBody>
    </Card>
  );
}
