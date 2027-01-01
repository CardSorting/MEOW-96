// [LAYER: UI]
import { useEffect, useRef } from "react";
import { AlertCircle, CreditCard, Lock } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field, Input } from "@/components/ui/Input";
import { useI18n } from "@/i18n/context";
import {
  formatCardNumber,
  formatExpiry,
  type StripeCardBrand,
  type StripeCardElement,
  type StripeConfigStatus,
  type StripeInstance,
} from "@/lib/stripe-checkout";

export function StripeCardSection({
  stripeConfig,
  stripeInstance = null,
  stripeLoading = false,
  stripeLoadError = null,
  onRetryStripeLoad,
  onStripeCardElementReady,
  onStripeElementChange,
  cardBrand,
  cardNumber,
  cardExpiry,
  cardCvc,
  billingSameAsShipping,
  billingLine1 = "",
  billingPostal = "",
  cardError,
  cardErrorField = null,
  onChangeCardNumber,
  onChangeCardExpiry,
  onChangeCardCvc,
  onChangeBillingSame,
  onChangeBillingLine1,
  onChangeBillingPostal,
}: {
  stripeConfig: StripeConfigStatus;
  stripeInstance?: StripeInstance | null;
  stripeLoading?: boolean;
  stripeLoadError?: string | null;
  onRetryStripeLoad?: () => void;
  onStripeCardElementReady?: (el: StripeCardElement | null) => void;
  onStripeElementChange?: (complete: boolean, errorMsg: string | null) => void;
  cardBrand: StripeCardBrand;
  cardNumber: string;
  cardExpiry: string;
  cardCvc: string;
  billingSameAsShipping: boolean;
  billingLine1?: string;
  billingPostal?: string;
  cardError: string | null;
  cardErrorField?: "number" | "expiry" | "cvc" | null;
  onChangeCardNumber: (val: string) => void;
  onChangeCardExpiry: (val: string) => void;
  onChangeCardCvc: (val: string) => void;
  onChangeBillingSame: (val: boolean) => void;
  onChangeBillingLine1?: (val: string) => void;
  onChangeBillingPostal?: (val: string) => void;
}) {
  const { t } = useI18n();
  const stripeMountRef = useRef<HTMLDivElement | null>(null);
  const readyCbRef = useRef(onStripeCardElementReady);
  readyCbRef.current = onStripeCardElementReady;
  const changeCbRef = useRef(onStripeElementChange);
  changeCbRef.current = onStripeElementChange;
  const usingStripeElements = Boolean(stripeConfig.isLiveConfigured && stripeInstance);
  const liveStripePendingOrFailed = Boolean(
    (stripeConfig.isLiveConfigured || stripeLoading || stripeLoadError) && !stripeInstance,
  );
  const invalidNum = Boolean(cardError && (!cardErrorField || cardErrorField === "number"));
  const invalidExp = Boolean(cardError && (!cardErrorField || cardErrorField === "expiry"));
  const invalidCvc = Boolean(cardError && (!cardErrorField || cardErrorField === "cvc"));

  useEffect(() => {
    if (!usingStripeElements || !stripeInstance || !stripeMountRef.current) {
      readyCbRef.current?.(null);
      return;
    }
    const elements = stripeInstance.elements();
    const cardEl = elements.create("card", { hidePostalCode: true });
    cardEl.mount(stripeMountRef.current);
    cardEl.on("change", (ev) => {
      changeCbRef.current?.(ev.complete, ev.error?.message ?? null);
    });
    readyCbRef.current?.(cardEl);
    return () => {
      readyCbRef.current?.(null);
      try {
        cardEl.destroy();
      } catch {
        // ignore unmount cleanup error
      }
    };
  }, [usingStripeElements, stripeInstance]);

  return (
    <Card>
      <CardHeader
        title={t("store.checkout.paymentSection")}
        description={t("store.checkout.paymentDesc")}
        actions={<Lock className="h-4 w-4 text-primary" aria-hidden="true" />}
      />
      <CardBody className="space-y-4">
        {!stripeConfig.isLiveConfigured && (
          <div className="rounded-lg border border-border bg-muted/40 px-3.5 py-2.5 text-xs text-muted-foreground">
            {t("store.checkout.stripeTestMode")}
          </div>
        )}

        <div className="space-y-3 rounded-xl border border-border bg-background p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <CreditCard className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>{t("store.checkout.cardHeading")}</span>
            </div>
            <span className="rounded bg-muted px-2 py-0.5 font-mono text-[11px] uppercase text-muted-foreground">
              {usingStripeElements || liveStripePendingOrFailed
                ? "Stripe Elements"
                : cardBrand === "unknown"
                  ? "Visa · MC · Amex"
                  : cardBrand}
            </span>
          </div>

          {usingStripeElements ? (
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-foreground">
                {t("store.checkout.cardNumber")}
              </div>
              <div
                ref={stripeMountRef}
                id="stripe-card-element"
                aria-label="Encrypted Stripe card input"
                className="min-h-[40px] rounded-lg border border-input bg-background-lightest px-3 py-2.5 focus-within:ring-2 focus-within:ring-ring"
              />
            </div>
          ) : liveStripePendingOrFailed ? (
            <div
              role={stripeLoadError ? "alert" : "status"}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3.5 py-3 text-xs text-foreground"
            >
              <span>
                {stripeLoadError
                  ? stripeLoadError
                  : stripeLoading
                    ? "Loading encrypted Stripe payment field..."
                    : "Encrypted Stripe payment field is unavailable. Retry to continue."}
              </span>
              {onRetryStripeLoad && (stripeLoadError || !stripeLoading) && (
                <button
                  type="button"
                  onClick={onRetryStripeLoad}
                  className="rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium hover:bg-muted cursor-pointer"
                >
                  Retry Stripe
                </button>
              )}
            </div>
          ) : (
            <>
              <Field label={t("store.checkout.cardNumber")} htmlFor="chk-cc-num" required>
                <Input
                  id="chk-cc-num"
                  required
                  aria-invalid={invalidNum || undefined}
                  inputMode="numeric"
                  autoComplete="cc-number"
                  placeholder="4242 4242 4242 4242"
                  value={cardNumber}
                  onChange={(e) => onChangeCardNumber(formatCardNumber(e.target.value))}
                />
              </Field>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t("store.checkout.cardExpiry")} htmlFor="chk-cc-exp" required>
                  <Input
                    id="chk-cc-exp"
                    required
                    aria-invalid={invalidExp || undefined}
                    inputMode="numeric"
                    autoComplete="cc-exp"
                    placeholder="MM / YY"
                    value={cardExpiry}
                    onChange={(e) => onChangeCardExpiry(formatExpiry(e.target.value))}
                  />
                </Field>
                <Field label={t("store.checkout.cardCvc")} htmlFor="chk-cc-cvc" required>
                  <Input
                    id="chk-cc-cvc"
                    required
                    aria-invalid={invalidCvc || undefined}
                    inputMode="numeric"
                    autoComplete="cc-csc"
                    maxLength={4}
                    placeholder={cardBrand === "amex" ? "1234" : "123"}
                    value={cardCvc}
                    onChange={(e) =>
                      onChangeCardCvc(e.target.value.replace(/\D+/g, "").slice(0, 4))
                    }
                  />
                </Field>
              </div>
            </>
          )}

          {cardError && (
            <div
              role="alert"
              className="flex items-center gap-2 text-xs font-medium text-destructive"
            >
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{cardError}</span>
            </div>
          )}

          <label className="inline-flex items-center gap-2 pt-1 text-xs text-muted-foreground cursor-pointer">
            <input
              type="checkbox"
              checked={billingSameAsShipping}
              onChange={(e) => onChangeBillingSame(e.target.checked)}
              className="rounded border-input"
            />
            <span>{t("store.checkout.billingSame")}</span>
          </label>

          {!billingSameAsShipping && (
            <div className="grid gap-3 border-t border-border pt-3 sm:grid-cols-2">
              <Field label="Billing Street Address" htmlFor="chk-bill-line1" required>
                <Input
                  id="chk-bill-line1"
                  required
                  autoComplete="billing address-line1"
                  placeholder="456 Billing Ave"
                  value={billingLine1}
                  onChange={(e) => onChangeBillingLine1?.(e.target.value)}
                />
              </Field>
              <Field label="Billing Postal Code" htmlFor="chk-bill-zip" required>
                <Input
                  id="chk-bill-zip"
                  required
                  autoComplete="billing postal-code"
                  placeholder="10001"
                  value={billingPostal}
                  onChange={(e) => onChangeBillingPostal?.(e.target.value)}
                />
              </Field>
            </div>
          )}
        </div>
      </CardBody>
    </Card>
  );
}
