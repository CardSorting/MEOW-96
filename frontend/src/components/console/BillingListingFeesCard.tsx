// [LAYER: UI]
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { useI18n } from "@/i18n/context";
import type { TenantBillingRecord } from "@/types/galx";

interface BillingListingFeesCardProps {
  billing: TenantBillingRecord;
  busyKey: string | null;
  onSettleListingFees: () => void;
}

export function BillingListingFeesCard({
  billing,
  busyKey,
  onSettleListingFees,
}: BillingListingFeesCardProps) {
  const { t, formatNumber } = useI18n();
  const billedCount = billing.published_listings_billed_count ?? 0;
  const accruedMillicents =
    billing.listing_fees_accrued_millicents ??
    (billing.listing_fees_accrued_cents ?? 0) * 10;
  const settledMillicents = billing.listing_fees_settled_millicents ?? 0;
  const unsettledMillicents = Math.max(0, accruedMillicents - settledMillicents);
  const unsettledCents = Math.floor(unsettledMillicents / 10);
  const bracketLabel =
    billedCount < 100
      ? "$0.15 / item (Bracket 1: 1–100)"
      : billedCount < 1_000
        ? "$0.05 / item (Bracket 2: 101–1,000)"
        : billedCount < 10_000
          ? "$0.015 / item (Bracket 3: 1,001–10,000)"
          : "$0.005 / item (Bracket 4: 10,001+)";
  const formatMilliUsd = (m: number) => `$${(m / 1_000).toFixed(m % 10 !== 0 ? 3 : 2)}`;

  return (
    <Card>
      <CardHeader
        title={t("console.ext.billing.listingFeesTitle")}
        description="Pay only for unique products you publish—never billed as per-item micro-charges. Drafts, edits, retries & republishing are $0.00."
        actions={
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={unsettledCents < 100 || !billing.stripe_customer_id}
            loading={busyKey === "settle-listing-fees"}
            onClick={onSettleListingFees}
          >
            {t("console.ext.billing.settleFees")}
          </Button>
        }
      />
      <CardBody>
        <div className="grid gap-4 sm:grid-cols-4 text-xs tabular-nums">
          <div className="rounded-xl border border-border bg-background-lighter p-3">
            <div className="text-muted-foreground">{t("console.ext.billing.lifetimePublished")}</div>
            <div className="mt-1 font-mono text-lg font-bold text-foreground">
              {formatNumber(billedCount)}
            </div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">{bracketLabel}</div>
          </div>
          <div className="rounded-xl border border-border bg-background-lighter p-3">
            <div className="text-muted-foreground">{t("console.ext.billing.totalAccrued")}</div>
            <div className="mt-1 font-mono text-lg font-bold text-foreground">
              {formatMilliUsd(accruedMillicents)}
            </div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">
              Exact millicent ledger
            </div>
          </div>
          <div className="rounded-xl border border-border bg-background-lighter p-3">
            <div className="text-muted-foreground">{t("console.ext.billing.settledInvoices")}</div>
            <div className="mt-1 font-mono text-lg font-bold text-foreground">
              {formatMilliUsd(settledMillicents)}
            </div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">
              Added to Stripe invoice items
            </div>
          </div>
          <div className="rounded-xl border border-border bg-background-lighter p-3">
            <div className="text-muted-foreground">{t("console.ext.billing.unsettledBalance")}</div>
            <div className="mt-1 font-mono text-lg font-bold text-foreground">
              {formatMilliUsd(unsettledMillicents)}
            </div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">
              {billing.stripe_customer_id
                ? unsettledCents >= 100
                  ? "Ready to settle ($1.00+ min)"
                  : "Batched automatically at $5.00"
                : unsettledCents > 0
                  ? "Billed on your first paid plan invoice"
                  : "No unsettled listing fees"}
            </div>
          </div>
        </div>
      </CardBody>
    </Card>
  );
}
