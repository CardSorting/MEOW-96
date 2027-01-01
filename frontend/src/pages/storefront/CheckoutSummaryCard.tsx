// [LAYER: UI]
import { useState } from "react";
import { AlertCircle, Check, Clock, Copy, Lock, ShieldCheck, ShoppingBag } from "lucide-react";
import { Link } from "react-router-dom";
import { resolveCdnImageUrl } from "@/lib/cdn";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { useI18n } from "@/i18n/context";
import { useStorefront } from "@/layouts/StorefrontLayout";
import type { CheckoutErrorGuidance, StoredPromoCode } from "@/lib/checkout-storage";
import { ROUTES } from "@/lib/routes";
import { PromoCodeSection } from "./PromoCodeSection";
import type { CartStateRecord, CmsProductRecord } from "@/types/galx";

interface CheckoutSummaryCardProps {
  slug: string;
  cart: CartStateRecord;
  itemCount: number;
  catalogById: Map<string, CmsProductRecord>;
  promoCode: string;
  onChangePromoCode: (val: string) => void;
  appliedPromo?: StoredPromoCode | null;
  promoError?: string | null;
  onClearPromoError?: () => void;
  promoBusy: boolean;
  onApplyPromo: () => Promise<void> | void;
  onClearPromo: () => Promise<void> | void;
  shippingLabel: string;
  shippingCents: number;
  pickupSummaryNote?: string | null;
  subtotalCents: number;
  discountCents: number;
  estimatedTaxCents: number;
  estimatedTotalCents: number;
  checkoutError: CheckoutErrorGuidance | null;
  retryRemainingSecs: number;
  submitting: boolean;
}

export function CheckoutSummaryCard({
  slug,
  cart,
  itemCount,
  catalogById,
  promoCode,
  onChangePromoCode,
  appliedPromo,
  promoError,
  onClearPromoError,
  promoBusy,
  onApplyPromo,
  onClearPromo,
  shippingLabel,
  shippingCents,
  pickupSummaryNote,
  subtotalCents,
  discountCents,
  estimatedTaxCents,
  estimatedTotalCents,
  checkoutError,
  retryRemainingSecs,
  submitting,
}: CheckoutSummaryCardProps) {
  const { compliancePolicy } = useStorefront();
  const { t, formatMoney } = useI18n();
  const [copiedReqId, setCopiedReqId] = useState(false);
  return (
    <div className="lg:sticky lg:top-24 lg:col-span-5">
      <Card>
        <CardHeader
          title={t("store.cart.summaryTitle")}
          description={t("store.cart.itemCount", { count: itemCount })}
        />
        <CardBody className="space-y-5">
          <ul
            className="max-h-64 divide-y divide-border overflow-y-auto pe-1"
            aria-label={t("store.cart.summaryTitle")}
          >
            {cart.items.map((item) => {
              const product = catalogById.get(item.product_id);
              const thumb = resolveCdnImageUrl(product?.media?.[0]?.url);
              return (
                <li
                  key={`${item.product_id}-${item.variant_id ?? ""}`}
                  className="flex items-center gap-3 py-3 text-sm"
                >
                  <div className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted/40">
                    {thumb ? (
                      <img src={thumb} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <ShoppingBag
                        className="h-4 w-4 text-muted-foreground opacity-40"
                        aria-hidden="true"
                      />
                    )}
                    <span className="absolute -top-1 -end-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-foreground px-1 text-[10px] font-bold text-background">
                      {item.quantity}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-foreground">{item.title}</div>
                    <div className="font-mono text-[11px] text-muted-foreground">{item.sku}</div>
                  </div>
                  <span className="shrink-0 font-semibold">
                    {formatMoney(item.line_total_cents, cart.currency)}
                  </span>
                </li>
              );
            })}
          </ul>

          <div className="border-t border-border pt-4">
            <PromoCodeSection
              promoCode={promoCode}
              onChangePromoCode={onChangePromoCode}
              appliedPromo={
                appliedPromo ??
                (cart.promo_code
                  ? { code: cart.promo_code, discount_cents: discountCents }
                  : null)
              }
              currency={cart.currency}
              promoBusy={promoBusy}
              promoError={promoError}
              onClearError={onClearPromoError}
              onApplyPromo={onApplyPromo}
              onClearPromo={onClearPromo}
            />
          </div>

          <div className="space-y-2 border-t border-border pt-4 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">{t("store.cart.subtotal")}</span>
              <span>{formatMoney(subtotalCents, cart.currency)}</span>
            </div>
            {discountCents > 0 && (
              <div className="flex justify-between text-success">
                <span>{t("store.cart.discount")}</span>
                <span>-{formatMoney(discountCents, cart.currency)}</span>
              </div>
            )}
            <div className="flex justify-between gap-2">
              <span className="text-muted-foreground">{shippingLabel}</span>
              <span className="shrink-0">
                {shippingCents === 0 ? t("store.checkout.free") : formatMoney(shippingCents, cart.currency)}
              </span>
            </div>
            {pickupSummaryNote && (
              <div className="rounded-lg border border-primary/20 bg-primary/5 px-2.5 py-1.5 text-xs text-foreground">
                {pickupSummaryNote}
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-muted-foreground">{t("store.checkout.taxLabel")}</span>
              <span>{formatMoney(estimatedTaxCents, cart.currency)}</span>
            </div>
            <div className="flex justify-between border-t border-border pt-3 text-base font-bold">
              <span>{t("store.order.total")}</span>
              <span>{formatMoney(estimatedTotalCents, cart.currency)}</span>
            </div>
          </div>

          {checkoutError && (
            <div
              role="alert"
              className={
                checkoutError.classification === "error"
                  ? "space-y-1.5 rounded-lg border border-destructive/40 bg-red-50/70 p-3 text-xs text-destructive dark:bg-red-950/30"
                  : "space-y-1.5 rounded-lg border border-amber-500/40 bg-amber-50/80 p-3 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200"
              }
            >
              <div className="flex items-start gap-2">
                {checkoutError.classification === "error" ? (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <Clock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{checkoutError.title}</div>
                  <p className="mt-0.5 leading-relaxed">{checkoutError.message}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 ps-6 text-[11px]">
                {retryRemainingSecs > 0 ? (
                  <span className="font-mono font-medium">
                    {t("store.ext.checkout.retryIn", { seconds: retryRemainingSecs })}
                  </span>
                ) : (
                  <span className="font-medium">{t("common.retry")}</span>
                )}
                {checkoutError.requestId && (
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(checkoutError.requestId ?? "");
                      setCopiedReqId(true);
                      window.setTimeout(() => setCopiedReqId(false), 1800);
                    }}
                    className="inline-flex items-center gap-1 rounded border border-current/25 px-1.5 py-0.5 font-mono text-[10px] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                  >
                    {copiedReqId ? (
                      <>
                        <Check className="h-3 w-3" aria-hidden="true" />
                        {t("common.copied")}
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" aria-hidden="true" />
                        {checkoutError.requestId}
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          )}

          <Button
            type="submit"
            size="lg"
            className="w-full"
            loading={submitting}
            disabled={retryRemainingSecs > 0}
          >
            <Lock className="h-4 w-4" aria-hidden="true" />
            {retryRemainingSecs > 0
              ? t("store.ext.checkout.retryIn", { seconds: retryRemainingSecs })
              : estimatedTotalCents <= 0
                ? t("store.ext.checkout.claimFreeOrder")
                : t("store.checkout.placeOrder", { total: formatMoney(estimatedTotalCents, cart.currency) })}
          </Button>

          <div className="space-y-2 text-center text-[11px] leading-relaxed text-muted-foreground">
            <p>
              {t("store.ext.checkout.agreePrefix")}{" "}
              <Link
                to={ROUTES.storePage(slug, "terms")}
                className="underline hover:text-foreground"
              >
                {t("store.footer.termsOfService")}
              </Link>{" "}
              ·{" "}
              <Link
                to={ROUTES.storePage(slug, "returns")}
                className="underline hover:text-foreground"
              >
                {t("store.footer.purchaseReturns")}
              </Link>
            </p>
            <div className="flex items-center justify-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>{t("store.cart.secureNote")}</span>
            </div>
            {compliancePolicy?.r18Disclosed && (
              <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                <span>{t("store.ext.checkout.ageVerified", { age: compliancePolicy.r18MinimumAge ?? 18 })}</span>
              </div>
            )}
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
