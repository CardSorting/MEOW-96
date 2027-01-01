// [LAYER: UI]
import { Coins, CreditCard } from "lucide-react";
import type { NowPaymentsPublicConfig } from "@/api/storefront";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { StripeCardSection } from "@/components/ui/StripeCardSection";
import { useI18n } from "@/i18n/context";
import type {
  StripeCardBrand,
  StripeCardElement,
  StripeConfigStatus,
  StripeInstance,
} from "@/lib/stripe-checkout";

interface CheckoutPaymentSectionProps {
  isFreeOrder: boolean;
  nowPaymentsCfg: NowPaymentsPublicConfig | null;
  paymentRail: "stripe" | "nowpayments";
  onChangePaymentRail: (rail: "stripe" | "nowpayments") => void;
  stripeConfig: StripeConfigStatus;
  stripeInstance: StripeInstance | null;
  stripeLoading: boolean;
  stripeLoadError: string | null;
  onRetryStripeLoad: () => void;
  onStripeCardElementReady: (el: StripeCardElement | null) => void;
  onStripeElementChange: (complete: boolean, errorMsg: string | null) => void;
  cardBrand: StripeCardBrand;
  cardNumber: string;
  cardExpiry: string;
  cardCvc: string;
  billingSameAsShipping: boolean;
  billingLine1: string;
  billingPostal: string;
  cardError: string | null;
  cardErrorField: "number" | "expiry" | "cvc" | null;
  onChangeCardNumber: (v: string) => void;
  onChangeCardExpiry: (v: string) => void;
  onChangeCardCvc: (v: string) => void;
  onChangeBillingSame: (v: boolean) => void;
  onChangeBillingLine1: (v: string) => void;
  onChangeBillingPostal: (v: string) => void;
}

export function CheckoutPaymentSection({
  isFreeOrder,
  nowPaymentsCfg,
  paymentRail,
  onChangePaymentRail,
  stripeConfig,
  stripeInstance,
  stripeLoading,
  stripeLoadError,
  onRetryStripeLoad,
  onStripeCardElementReady,
  onStripeElementChange,
  cardBrand,
  cardNumber,
  cardExpiry,
  cardCvc,
  billingSameAsShipping,
  billingLine1,
  billingPostal,
  cardError,
  cardErrorField,
  onChangeCardNumber,
  onChangeCardExpiry,
  onChangeCardCvc,
  onChangeBillingSame,
  onChangeBillingLine1,
  onChangeBillingPostal,
}: CheckoutPaymentSectionProps) {
  const { t } = useI18n();

  if (isFreeOrder) {
    return (
      <Card>
        <CardHeader
          title={t("store.ext.checkout.freePaymentTitle")}
          description={t("store.ext.checkout.freePaymentDesc")}
        />
        <CardBody className="text-xs text-emerald-700 dark:text-emerald-300">
          {t("store.ext.checkout.freePaymentNote")}
        </CardBody>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {nowPaymentsCfg?.enabled && (
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Payment method">
          <button
            type="button"
            role="radio"
            aria-checked={paymentRail === "stripe"}
            onClick={() => onChangePaymentRail("stripe")}
            className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              paymentRail === "stripe"
                ? "border-primary bg-primary/10 text-primary"
                : "border-border bg-card text-muted-foreground hover:text-foreground"
            }`}
          >
            <CreditCard className="h-4 w-4" aria-hidden="true" />
            Card (Stripe)
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={paymentRail === "nowpayments"}
            onClick={() => onChangePaymentRail("nowpayments")}
            className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              paymentRail === "nowpayments"
                ? "border-primary bg-primary/10 text-primary"
                : "border-border bg-card text-muted-foreground hover:text-foreground"
            }`}
          >
            <Coins className="h-4 w-4" aria-hidden="true" />
            Crypto (NOWPayments)
          </button>
        </div>
      )}
      {paymentRail === "nowpayments" && nowPaymentsCfg?.enabled ? (
        <Card>
          <CardHeader
            title="Pay with Crypto (NOWPayments)"
            description="You will be redirected to NOWPayments hosted checkout to pay with BTC, ETH, USDC, USDT, or 350+ supported coins."
          />
          <CardBody className="text-xs text-muted-foreground space-y-1">
            <p>
              Your order is created in pending status and automatically confirmed once NOWPayments
              verifies the on-chain payment.
            </p>
            {nowPaymentsCfg.sandbox && (
              <p className="text-amber-600 dark:text-amber-400 font-medium">
                Sandbox mode active (no real crypto transferred).
              </p>
            )}
          </CardBody>
        </Card>
      ) : (
        <StripeCardSection
          stripeConfig={stripeConfig}
          stripeInstance={stripeInstance}
          stripeLoading={stripeLoading}
          stripeLoadError={stripeLoadError}
          onRetryStripeLoad={onRetryStripeLoad}
          onStripeCardElementReady={onStripeCardElementReady}
          onStripeElementChange={onStripeElementChange}
          cardBrand={cardBrand}
          cardNumber={cardNumber}
          cardExpiry={cardExpiry}
          cardCvc={cardCvc}
          billingSameAsShipping={billingSameAsShipping}
          billingLine1={billingLine1}
          billingPostal={billingPostal}
          cardError={cardError}
          cardErrorField={cardErrorField}
          onChangeCardNumber={onChangeCardNumber}
          onChangeCardExpiry={onChangeCardExpiry}
          onChangeCardCvc={onChangeCardCvc}
          onChangeBillingSame={onChangeBillingSame}
          onChangeBillingLine1={onChangeBillingLine1}
          onChangeBillingPostal={onChangeBillingPostal}
        />
      )}
    </div>
  );
}
