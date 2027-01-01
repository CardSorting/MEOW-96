// [LAYER: UI]
import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { Crown, Lock, Sparkles } from "lucide-react";
import {
  createCreatorStripeIntent,
  sendCreatorTip,
  subscribeCreatorTier,
  unlockCreatorMessage,
  type PublicDirectMessageView,
} from "@/api/compliance";
import { getStripePublicConfig } from "@/api/storefront";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { StripeCardSection } from "@/components/ui/StripeCardSection";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { computeBundlePricing } from "@/lib/creator-commerce";
import { cn } from "@/lib/format";
import {
  getStripeConfigStatus,
  loadStripeJs,
  type StripeCardBrand,
  type StripeCardElement,
  type StripeInstance,
} from "@/lib/stripe-checkout";
import type { SubscriptionTierRecord } from "@/types/galx";

export type StoreCreatorCheckoutTarget =
  | {
      kind: "ppv_dm";
      message: { id: string; priceCents: number; senderName?: string; isBroadcast?: boolean };
    }
  | { kind: "subscribe"; tier: SubscriptionTierRecord; initialMonths?: 1 | 3 | 6 | 12 }
  | { kind: "tip"; presetCents?: number };

const TIP_PRESETS = [500, 1000, 2500, 5000] as const;

export function StoreCreatorUnlockModal({
  open,
  onClose,
  slug,
  storeName,
  currency,
  target,
  onUnlockedMessage,
  onSubscribed,
  onTipped,
}: {
  open: boolean;
  onClose: () => void;
  slug: string;
  storeName: string;
  currency: string;
  target: StoreCreatorCheckoutTarget | null;
  onUnlockedMessage?: (message: PublicDirectMessageView) => void;
  onSubscribed?: () => Promise<void> | void;
  onTipped?: (amountCents: number) => Promise<void> | void;
}) {
  const { toast } = useToast();
  const { t, formatMoney } = useI18n();
  const baseId = useId();
  const [months, setMonths] = useState<1 | 3 | 6 | 12>(1);
  const [tipDollars, setTipDollars] = useState("10.00");
  const [senderName, setSenderName] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [serverStripeCfg, setServerStripeCfg] = useState<{
    configured: boolean;
    publishable_key?: string | null;
  } | null>(null);
  const [stripeInstance, setStripeInstance] = useState<StripeInstance | null>(null);
  const cardElRef = useRef<StripeCardElement | null>(null);
  const [stripeComplete, setStripeComplete] = useState(false);
  const [cardBrand] = useState<StripeCardBrand>("visa");
  const [cardNum, setCardNum] = useState("");
  const [cardExp, setCardExp] = useState("");
  const [cardCvc, setCardCvc] = useState("");
  const [billingSame, setBillingSame] = useState(true);
  const [billingLine1, setBillingLine1] = useState("");
  const [billingPostal, setBillingPostal] = useState("");
  const [cardErr, setCardErr] = useState<string | null>(null);
  const [stripeLoading, setStripeLoading] = useState(false);
  const [stripeLoadError, setStripeLoadError] = useState<string | null>(null);
  const [stripeRetryNonce, setStripeRetryNonce] = useState(0);

  const handleStripeCardElementReady = useCallback((el: StripeCardElement | null) => {
    cardElRef.current = el;
  }, []);

  const handleStripeElementChange = useCallback((complete: boolean, msg: string | null) => {
    setStripeComplete(complete);
    setCardErr(msg);
  }, []);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setCardErr(null);
    setStripeLoadError(null);
    setMonths(target?.kind === "subscribe" ? (target.initialMonths ?? 1) : 1);
    if (target?.kind === "tip" && target.presetCents && target.presetCents >= 100) {
      setTipDollars((target.presetCents / 100).toFixed(2));
    }
    const controller = new AbortController();
    setStripeLoading(true);
    void getStripePublicConfig(slug, controller.signal)
      .then(async (cfg) => {
        if (controller.signal.aborted) return;
        setServerStripeCfg(cfg);
        if (cfg.configured && cfg.publishable_key) {
          const inst = await loadStripeJs(cfg.publishable_key);
          if (!controller.signal.aborted) {
            setStripeInstance(inst);
            if (!inst) {
              setStripeLoadError(t("common.errorTitle"));
            }
          }
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setServerStripeCfg(null);
          setStripeLoadError(t("common.errorTitle"));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setStripeLoading(false);
        }
      });
    return () => controller.abort();
  }, [open, slug, stripeRetryNonce, target, t]);

  const stripeConfig = useMemo(() => getStripeConfigStatus(serverStripeCfg), [serverStripeCfg]);
  const usingStripeElements = Boolean(stripeConfig.isLiveConfigured && stripeInstance);

  const tipCents = useMemo(() => {
    const n = Math.round(Number.parseFloat(tipDollars || "0") * 100);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }, [tipDollars]);

  if (!target) return null;

  const modalTitle =
    target.kind === "ppv_dm"
      ? t("store.ext.feed.unlockTarget", {
          name: target.message.isBroadcast
            ? t("store.ext.msg.fromShop")
            : target.message.senderName || storeName,
        })
      : target.kind === "subscribe"
        ? `${target.tier.name} · ${storeName}`
        : `${t("store.feed.sendTip")} · ${storeName}`;

  const totalChargeCents =
    target.kind === "ppv_dm"
      ? target.message.priceCents
      : target.kind === "subscribe"
        ? computeBundlePricing(target.tier, months).totalCents
        : tipCents;

  async function handleConfirm(e: FormEvent) {
    e.preventDefault();
    if (!target) return;
    setErrorMsg(null);
    setCardErr(null);

    if (target.kind === "tip" && tipCents < 100) {
      setErrorMsg(`${t("store.feed.sendTip")} (${formatMoney(100, currency)}+)`);
      return;
    }

    if (stripeConfig.isLiveConfigured && (!stripeInstance || !cardElRef.current)) {
      setCardErr(t("common.errorTitle"));
      return;
    }

    if (!billingSame) {
      if (!billingLine1.trim()) {
        setCardErr(`${t("store.checkout.address1")} (${t("common.required")})`);
        return;
      }
      if (!billingPostal.trim()) {
        setCardErr(`${t("store.checkout.postalCode")} (${t("common.required")})`);
        return;
      }
    }

    setBusy(true);
    try {
      let paymentIntentId: string | undefined;
      if (usingStripeElements && stripeInstance && cardElRef.current) {
        if (!stripeComplete) {
          setCardErr(t("store.checkout.errCardNum"));
          setBusy(false);
          return;
        }
        const intent = await createCreatorStripeIntent(slug, {
          kind:
            target.kind === "ppv_dm"
              ? "ppv_dm"
              : target.kind === "subscribe"
                ? "subscription"
                : "tip",
          targetId:
            target.kind === "ppv_dm"
              ? target.message.id
              : target.kind === "subscribe"
                ? target.tier.id
                : undefined,
          months: target.kind === "subscribe" ? months : undefined,
          amountCents: target.kind === "tip" ? tipCents : undefined,
        });
        if (!intent.client_secret) {
          throw new Error(t("common.errorTitle"));
        }
        const confirmed = await stripeInstance.confirmCardPayment(intent.client_secret, {
          payment_method: {
            card: cardElRef.current,
            billing_details: {
              ...(senderName.trim() ? { name: senderName.trim() } : {}),
              ...(!billingSame
                ? {
                    address: {
                      line1: billingLine1.trim(),
                      postal_code: billingPostal.trim(),
                    },
                  }
                : {}),
            },
          },
        });
        if (confirmed.error) {
          throw new Error(confirmed.error.message || t("common.errorTitle"));
        }
        paymentIntentId = confirmed.paymentIntent?.id ?? intent.payment_intent_id ?? undefined;
      }

      if (target.kind === "ppv_dm") {
        const res = await unlockCreatorMessage(slug, target.message.id, paymentIntentId);
        onUnlockedMessage?.(res.message);
        toast({ kind: "success", title: t("store.ext.feed.unlocked") });
      } else if (target.kind === "subscribe") {
        await subscribeCreatorTier(slug, target.tier.id, months, paymentIntentId);
        await onSubscribed?.();
        toast({ kind: "success", title: `${t("common.active")} · ${target.tier.name}` });
      } else {
        await sendCreatorTip(slug, tipCents, senderName.trim() || undefined, paymentIntentId);
        await onTipped?.(tipCents);
        toast({
          kind: "success",
          title: `${t("store.feed.sendTip")} · ${formatMoney(tipCents, currency)}`,
        });
      }
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : t("common.errorTitle");
      setErrorMsg(msg);
      toast({ kind: "error", title: t("common.errorTitle"), description: msg });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={modalTitle}
      description={t("store.messages.subtitle")}
      size="md"
    >
      <form onSubmit={handleConfirm} className="space-y-4 text-xs">
        {target.kind === "subscribe" && (
          <div className="space-y-2">
            <div className="font-medium text-foreground">{t("store.ext.feed.tiersHeading")}</div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {([1, 3, 6, 12] as const).map((m) => {
                const { totalCents, discountPct } = computeBundlePricing(target.tier, m);
                const selected = months === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMonths(m)}
                    className={cn(
                      "rounded-xl border p-2.5 text-start transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      selected ? "border-primary bg-primary/10" : "border-border bg-card hover:bg-muted",
                    )}
                  >
                    <div className="font-semibold text-foreground">
                      {t("store.ext.feed.monthsShort", { count: m })}
                    </div>
                    <div className="text-[11px] font-medium text-primary">
                      {formatMoney(totalCents, target.tier.currency || currency)}
                    </div>
                    {discountPct > 0 && (
                      <div className="text-[10px] font-medium text-success">-{discountPct}%</div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {target.kind === "ppv_dm" && (
          <div className="flex items-start gap-2.5 rounded-xl border border-border bg-muted/30 p-3">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <div className="space-y-1">
              <div className="font-semibold text-foreground">
                {t("store.feed.unlockPost", {
                  price: formatMoney(target.message.priceCents, currency),
                })}
              </div>
              <p className="text-muted-foreground">{t("store.messages.subtitle")}</p>
            </div>
          </div>
        )}

        {target.kind === "tip" && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {TIP_PRESETS.map((cents) => (
                <button
                  key={cents}
                  type="button"
                  onClick={() => setTipDollars((cents / 100).toFixed(2))}
                  className={cn(
                    "rounded-lg border px-3 py-1.5 font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    tipCents === cents
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card hover:bg-muted",
                  )}
                >
                  {formatMoney(cents, currency)}
                </button>
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={`${t("store.feed.sendTip")} (${currency})`} htmlFor={`${baseId}-tip-amt`}>
                <Input
                  id={`${baseId}-tip-amt`}
                  type="number"
                  min="1.00"
                  step="0.50"
                  value={tipDollars}
                  onChange={(e) => setTipDollars(e.target.value)}
                  required
                />
              </Field>
              <Field label={t("report.nameLabel")} htmlFor={`${baseId}-tip-name`}>
                <Input
                  id={`${baseId}-tip-name`}
                  value={senderName}
                  onChange={(e) => setSenderName(e.target.value)}
                  placeholder={t("store.messages.yourName")}
                />
              </Field>
            </div>
          </div>
        )}

        {usingStripeElements || stripeConfig.isLiveConfigured ? (
          <StripeCardSection
            stripeConfig={stripeConfig}
            stripeInstance={stripeInstance}
            stripeLoading={stripeLoading}
            stripeLoadError={stripeLoadError}
            onRetryStripeLoad={() => setStripeRetryNonce((n) => n + 1)}
            onStripeCardElementReady={handleStripeCardElementReady}
            onStripeElementChange={handleStripeElementChange}
            cardBrand={cardBrand}
            cardNumber={cardNum}
            cardExpiry={cardExp}
            cardCvc={cardCvc}
            billingSameAsShipping={billingSame}
            billingLine1={billingLine1}
            billingPostal={billingPostal}
            cardError={cardErr}
            onChangeCardNumber={setCardNum}
            onChangeCardExpiry={setCardExp}
            onChangeCardCvc={setCardCvc}
            onChangeBillingSame={setBillingSame}
            onChangeBillingLine1={setBillingLine1}
            onChangeBillingPostal={setBillingPostal}
          />
        ) : (
          <div className="rounded-xl border border-dashed border-border bg-muted/25 p-3 text-[11px] text-muted-foreground">
            {t("store.checkout.stripeTestMode")}
          </div>
        )}

        {errorMsg && (
          <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-destructive">
            {errorMsg}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" disabled={busy}>
            {target.kind === "subscribe" ? (
              <Crown className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {busy
              ? t("common.loading")
              : t("store.ext.feed.confirmPay", { amount: formatMoney(totalChargeCents, currency) })}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
