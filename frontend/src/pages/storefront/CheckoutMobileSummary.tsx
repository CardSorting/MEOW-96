// [LAYER: UI]
import { Card, CardBody } from "@/components/ui/Card";
import { useI18n } from "@/i18n/context";
import type { CartStateRecord } from "@/types/galx";

interface CheckoutMobileSummaryProps {
  cart: CartStateRecord;
  open?: boolean;
  onToggle?: () => void;
  subtotalCents: number;
  discountCents: number;
  effectiveShippingLabel: string;
  effectiveShippingCents: number;
  estimatedTaxCents: number;
  estimatedTotalCents: number;
}

export function CheckoutMobileSummary({
  cart,
  subtotalCents,
  discountCents,
  effectiveShippingLabel,
  effectiveShippingCents,
  estimatedTaxCents,
  estimatedTotalCents,
}: CheckoutMobileSummaryProps) {
  const { t, formatMoney } = useI18n();

  return (
    <Card>
      <CardBody className="space-y-2.5 text-xs">
        {cart.items.map((item) => (
          <div
            key={`${item.product_id}-${item.variant_id ?? ""}`}
            className="flex justify-between gap-2"
          >
            <span className="min-w-0 truncate text-muted-foreground">
              {item.title} × {item.quantity}
            </span>
            <span className="shrink-0 font-medium">
              {formatMoney(item.line_total_cents, cart.currency)}
            </span>
          </div>
        ))}
        <div className="space-y-1 border-t border-border pt-2">
          <div className="flex justify-between text-muted-foreground">
            <span>{t("store.cart.subtotal")}</span>
            <span>{formatMoney(subtotalCents, cart.currency)}</span>
          </div>
          {discountCents > 0 && (
            <div className="flex justify-between text-success">
              <span>{t("store.cart.discount")}</span>
              <span>-{formatMoney(discountCents, cart.currency)}</span>
            </div>
          )}
          <div className="flex justify-between text-muted-foreground">
            <span>
              {t("store.cart.shipping")} ({effectiveShippingLabel})
            </span>
            <span>
              {effectiveShippingCents === 0
                ? t("store.checkout.free")
                : formatMoney(effectiveShippingCents, cart.currency)}
            </span>
          </div>
          <div className="flex justify-between text-muted-foreground">
            <span>{t("store.checkout.taxLabel")}</span>
            <span>{formatMoney(estimatedTaxCents, cart.currency)}</span>
          </div>
          <div className="flex justify-between border-t border-border pt-2 text-sm font-bold text-foreground">
            <span>{t("store.cart.total")}</span>
            <span>{formatMoney(estimatedTotalCents, cart.currency)}</span>
          </div>
        </div>
      </CardBody>
    </Card>
  );
}
