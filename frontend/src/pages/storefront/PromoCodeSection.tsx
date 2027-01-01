// [LAYER: UI]
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, ChevronDown, ChevronUp, Tag, X } from "lucide-react";
import { revalidateStoreCart, validatePromoCode } from "@/api/storefront";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import {
  clearSavedPromo,
  formatFriendlyPromoError,
  formatPromoOfferLabel,
  loadSavedPromo,
  savePromo,
  type StoredPromoCode,
} from "@/lib/checkout-storage";

export function useStorefrontPromo({
  slug,
  cartId,
  cartPromoCode,
  cartDiscountCents,
  subtotalCents,
  currency,
  pauseRevalidation = false,
}: {
  slug: string;
  cartId?: string | null;
  cartPromoCode?: string | null;
  cartDiscountCents?: number | null;
  subtotalCents: number;
  currency?: string;
  pauseRevalidation?: boolean;
}) {
  const { toast } = useToast();
  const { t } = useI18n();

  const initialPromo =
    loadSavedPromo(slug, cartId) ??
    (cartPromoCode
      ? { code: cartPromoCode, discount_cents: cartDiscountCents ?? 0 }
      : null);

  const [promoCode, setPromoCode] = useState(initialPromo?.code ?? "");
  const [appliedPromo, setAppliedPromo] = useState<StoredPromoCode | null>(initialPromo);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [promoBusy, setPromoBusy] = useState(false);
  const lastValidatedSubtotalRef = useRef<number | null>(subtotalCents);

  useEffect(() => {
    const saved =
      loadSavedPromo(slug, cartId) ??
      (cartPromoCode
        ? { code: cartPromoCode, discount_cents: cartDiscountCents ?? 0 }
        : null);
    if (saved && !appliedPromo) {
      setAppliedPromo(saved);
      setPromoCode(saved.code);
    }
  }, [slug, cartId, cartPromoCode, cartDiscountCents]);

  useEffect(() => {
    if (pauseRevalidation) return;
    if (!appliedPromo?.code || subtotalCents <= 0) {
      lastValidatedSubtotalRef.current = subtotalCents;
      return;
    }
    if (lastValidatedSubtotalRef.current === subtotalCents) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      lastValidatedSubtotalRef.current = subtotalCents;
      void (async () => {
        try {
          const check = await validatePromoCode(slug, appliedPromo.code, subtotalCents);
          if (cancelled) return;
          if (!check.valid) {
            setAppliedPromo(null);
            clearSavedPromo(slug, cartId);
            setPromoError(formatFriendlyPromoError(check.message ?? "", currency));
            return;
          }
          const nextPromo: StoredPromoCode = {
            code: check.code ?? appliedPromo.code,
            discount_cents: check.discount_cents ?? 0,
            kind: check.kind ?? appliedPromo.kind,
            value: check.value ?? appliedPromo.value,
            min_order_cents: check.min_order_cents ?? appliedPromo.min_order_cents,
            max_discount_cents: check.max_discount_cents ?? appliedPromo.max_discount_cents,
          };
          setAppliedPromo(nextPromo);
          savePromo(slug, nextPromo, cartId);
        } catch (err) {
          if (cancelled) return;
          setAppliedPromo(null);
          clearSavedPromo(slug, cartId);
          setPromoError(formatFriendlyPromoError(err instanceof Error ? err.message : "", currency));
        }
      })();
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [slug, cartId, subtotalCents, currency, appliedPromo?.code, pauseRevalidation]);

  const handleApplyPromo = useCallback(async () => {
    if (!promoCode.trim()) return;
    setPromoBusy(true);
    setPromoError(null);
    try {
      const code = promoCode.trim().toUpperCase();
      const check = await validatePromoCode(slug, code, subtotalCents);
      if (!check.valid) {
        const friendly = formatFriendlyPromoError(
          check.message || t("store.ext.cart.promoInvalid"),
          currency,
        );
        setPromoError(friendly);
        toast({ kind: "error", title: friendly });
        return;
      }
      await revalidateStoreCart(slug, code);
      const nextPromo: StoredPromoCode = {
        code: check.code ?? code,
        discount_cents: check.discount_cents ?? 0,
        kind: check.kind,
        value: check.value,
        min_order_cents: check.min_order_cents,
        max_discount_cents: check.max_discount_cents,
      };
      lastValidatedSubtotalRef.current = subtotalCents;
      setAppliedPromo(nextPromo);
      savePromo(slug, nextPromo, cartId);
      toast({ kind: "success", title: t("store.ext.cart.promoApplied", { code: nextPromo.code }) });
    } catch (err) {
      const friendly = formatFriendlyPromoError(
        err instanceof Error ? err.message : t("common.errorTitle"),
        currency,
      );
      setPromoError(friendly);
      toast({ kind: "error", title: t("store.ext.cart.promoInvalid"), description: friendly });
    } finally {
      setPromoBusy(false);
    }
  }, [slug, cartId, promoCode, subtotalCents, currency, t, toast]);

  const handleClearPromo = useCallback(async () => {
    setPromoBusy(true);
    setPromoError(null);
    try {
      await revalidateStoreCart(slug, "");
      setAppliedPromo(null);
      setPromoCode("");
      clearSavedPromo(slug, cartId);
      toast({ kind: "info", title: t("store.ext.cart.promoRemoved") });
    } catch {
      setAppliedPromo(null);
      setPromoCode("");
      clearSavedPromo(slug, cartId);
    } finally {
      setPromoBusy(false);
    }
  }, [slug, cartId, t, toast]);

  return {
    promoCode,
    setPromoCode,
    appliedPromo,
    promoError,
    setPromoError,
    promoBusy,
    handleApplyPromo,
    handleClearPromo,
  };
}

interface PromoCodeSectionProps {
  promoCode: string;
  onChangePromoCode: (value: string) => void;
  appliedPromo: StoredPromoCode | null;
  currency?: string;
  promoBusy: boolean;
  promoError?: string | null;
  onClearError?: () => void;
  onApplyPromo: () => void | Promise<void>;
  onClearPromo: () => void | Promise<void>;
  defaultExpanded?: boolean;
}

export function PromoCodeSection({
  promoCode,
  onChangePromoCode,
  appliedPromo,
  currency = "USD",
  promoBusy,
  promoError,
  onClearError,
  onApplyPromo,
  onClearPromo,
  defaultExpanded = false,
}: PromoCodeSectionProps) {
  const { t, formatMoney } = useI18n();
  const inputId = useId();
  const [expanded, setExpanded] = useState(
    defaultExpanded || Boolean(promoError) || Boolean(promoCode.trim()) || Boolean(appliedPromo?.code),
  );

  useEffect(() => {
    if (promoError || appliedPromo?.code) {
      setExpanded(true);
    }
  }, [promoError, appliedPromo?.code]);

  const offerLabel = appliedPromo ? formatPromoOfferLabel(appliedPromo, currency) : null;
  const activeCode = appliedPromo?.code ?? "";
  const discountCents = appliedPromo?.discount_cents ?? 0;

  return (
    <div className="space-y-2.5">
      {activeCode ? (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono font-semibold tracking-wide text-foreground">{activeCode}</span>
                {offerLabel && (
                  <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                    {offerLabel}
                  </span>
                )}
              </div>
              {discountCents > 0 && (
                <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                  Saving {formatMoney(discountCents, currency)} on this order
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            aria-label={t("store.cart.removePromo")}
            disabled={promoBusy}
            onClick={() => void onClearPromo()}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-background/60 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      ) : (
        <>
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm cursor-pointer"
          >
            <Tag className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t("store.cart.promoLabel")}</span>
            {expanded ? (
              <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
            )}
          </button>

          {expanded && (
            <div className="space-y-1.5">
              <div className="flex gap-2">
                <label htmlFor={inputId} className="sr-only">
                  {t("store.cart.promoLabel")}
                </label>
                <Input
                  id={inputId}
                  placeholder={t("store.cart.promoPlaceholder")}
                  value={promoCode}
                  onChange={(e) => {
                    if (promoError) onClearError?.();
                    onChangePromoCode(e.target.value.toUpperCase());
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      if (promoCode.trim() && !promoBusy) {
                        void onApplyPromo();
                      }
                    }
                  }}
                  aria-invalid={Boolean(promoError)}
                  className="min-h-11 font-mono text-base uppercase tracking-wide sm:text-sm"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  loading={promoBusy}
                  disabled={!promoCode.trim() || promoBusy}
                  onClick={() => void onApplyPromo()}
                  className="min-h-11 shrink-0"
                >
                  {t("store.cart.applyPromo")}
                </Button>
              </div>
              {promoError && (
                <p
                  role="alert"
                  className="flex items-start gap-1.5 text-xs text-destructive"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{promoError}</span>
                </p>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
