// [LAYER: UI]
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { useI18n } from "@/i18n/context";
import { formatFeeRate } from "@/lib/stripe-redirect";
import type {
  BillingInterval,
  ConnectStatusResponse,
  StorefrontMonetizationPlan,
  TenantBillingSummary,
} from "@/types/galx";

interface BillingOverviewStripProps {
  showKpis: boolean;
  activePlan?: StorefrontMonetizationPlan;
  billing?: TenantBillingSummary["billing"];
  connectStatus: ConnectStatusResponse | null;
  connectBadgeLabel: string;
  targetUpgradePlan: StorefrontMonetizationPlan | null;
  hasEntitledStripeSub: boolean;
  interval: BillingInterval;
  busyKey: string | null;
  onActivateUpgrade: (planCode: string) => void;
  onDismissUpgrade: () => void;
}

export function BillingOverviewStrip({
  showKpis,
  activePlan,
  billing,
  connectStatus,
  connectBadgeLabel,
  targetUpgradePlan,
  hasEntitledStripeSub,
  interval,
  busyKey,
  onActivateUpgrade,
  onDismissUpgrade,
}: BillingOverviewStripProps) {
  const { t, formatMoney } = useI18n();
  return (
    <>
      {targetUpgradePlan && (
        <div
          role="status"
          className="flex flex-col gap-3 rounded-xl border border-primary/35 bg-primary/5 px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5 sm:items-center">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary sm:mt-0" aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-semibold text-foreground">
                Ready to {hasEntitledStripeSub ? "switch" : "upgrade"} to {targetUpgradePlan.name} ({interval})
              </p>
              <p className="text-muted-foreground">
                {hasEntitledStripeSub
                  ? `Switch your active plan directly to ${targetUpgradePlan.name} (${formatFeeRate(targetUpgradePlan.platform_fee_bps)} fee) with automatic proration.`
                  : `Activate ${targetUpgradePlan.name} via Stripe Checkout (${formatFeeRate(targetUpgradePlan.platform_fee_bps)} platform fee).`}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              className="min-h-11 flex-1 sm:min-h-0 sm:flex-none"
              loading={
                hasEntitledStripeSub
                  ? busyKey === `switch:${targetUpgradePlan.code}`
                  : busyKey === `checkout:${targetUpgradePlan.code}`
              }
              onClick={() => onActivateUpgrade(targetUpgradePlan.code)}
            >
              {hasEntitledStripeSub
                ? t("console.ext.billing.upgradeTo", { plan: targetUpgradePlan.name })
                : t("console.ext.billing.subscribeTo", { plan: targetUpgradePlan.name })}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="min-h-11 sm:min-h-0"
              onClick={onDismissUpgrade}
            >
              {t("console.ext.common.dismiss")}
            </Button>
          </div>
        </div>
      )}

      {showKpis && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
          <Card>
            <CardBody className="space-y-1">
              <div className="text-xs font-medium text-muted-foreground">{t("console.ext.billing.activePlan")}</div>
              <div className="truncate text-xl font-bold text-foreground">
                {activePlan?.name ?? "Starter"}
              </div>
              <div className="text-xs text-muted-foreground">
                {activePlan?.shopify_comparison_label ?? ""}
              </div>
            </CardBody>
          </Card>
          <Card>
            <CardBody className="space-y-1">
              <div className="text-xs font-medium text-muted-foreground">GALX Platform Fee</div>
              <div className="font-mono text-xl font-bold text-foreground">
                {formatFeeRate(activePlan?.platform_fee_bps ?? 200)}
              </div>
              <div className="text-xs text-muted-foreground">
                Applied via Stripe Connect split
              </div>
            </CardBody>
          </Card>
          <Card>
            <CardBody className="space-y-1">
              <div className="text-xs font-medium text-muted-foreground">Payouts Status</div>
              <div className="truncate text-xl font-bold text-foreground">
                {connectBadgeLabel}
              </div>
              <div className="truncate text-xs text-muted-foreground">
                {connectStatus?.payout_destination_summary ??
                  (connectStatus?.account_id ? connectStatus.account_id : t("console.ext.connect.badgeNotConnected"))}
              </div>
            </CardBody>
          </Card>
          <Card>
            <CardBody className="space-y-1">
              <div className="text-xs font-medium text-muted-foreground">Connected Sales GMV</div>
              <div className="font-mono text-xl font-bold text-foreground">
                {formatMoney(billing?.gross_volume_cents ?? 0)}
              </div>
              <div className="text-xs text-muted-foreground">
                Platform fees: {formatMoney(billing?.platform_fees_cents ?? 0)}
              </div>
            </CardBody>
          </Card>
        </div>
      )}
    </>
  );
}
