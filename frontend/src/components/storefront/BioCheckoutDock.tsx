// [LAYER: UI]
import { useMemo } from "react";
import {
  ArrowRight,
  ChevronRight,
  Loader2,
  ShoppingBag,
  Truck,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useI18n } from "@/i18n/context";
import { computeBioCheckoutProgress } from "@/lib/bio-commerce";
import { resolveCdnImageUrl } from "@/lib/cdn";
import type { StoredPromoCode } from "@/lib/checkout-storage";
import { cn } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import type { CartStateRecord, CmsProductRecord } from "@/types/galx";

interface BioCheckoutDockProps {
  slug: string;
  cart: CartStateRecord | null;
  catalog: CmsProductRecord[];
  currency: string;
  checkoutCtaLabel?: string;
  freeShippingThresholdCents?: number;
  appliedPromo: StoredPromoCode | null;
  isSyncing: boolean;
  checkoutBusy: boolean;
  onCheckout: () => void;
}

/**
 * Floating mobile-app express checkout pill anchored flush above the Bio App Tab Bar.
 * Tapping the bag summary navigates to the dedicated `/bio/bag` route (zero overlay/modal debt).
 */
export function BioCheckoutDock({
  slug,
  cart,
  catalog,
  currency,
  checkoutCtaLabel,
  freeShippingThresholdCents = 0,
  appliedPromo,
  isSyncing,
  checkoutBusy,
  onCheckout,
}: BioCheckoutDockProps) {
  const { t, formatMoney } = useI18n();
  const items = cart?.items ?? [];
  const itemCount = items.reduce((sum, i) => sum + i.quantity, 0);

  const catalogById = useMemo(
    () => new Map(catalog.map((p) => [p.product_id, p])),
    [catalog],
  );

  const progress = useMemo(
    () =>
      computeBioCheckoutProgress({
        subtotalCents: cart?.subtotal_cents ?? 0,
        discountCents: appliedPromo?.discount_cents ?? cart?.discount_cents ?? 0,
        freeShippingThresholdCents,
      }),
    [
      cart?.subtotal_cents,
      cart?.discount_cents,
      appliedPromo?.discount_cents,
      freeShippingThresholdCents,
    ],
  );

  if (itemCount === 0) return null;

  const effectiveCurrency = cart?.currency || currency || "USD";
  const thumbItems = items.slice(0, 3).map((item) => {
    const product = catalogById.get(item.product_id);
    const url = product?.media?.[0]?.url ? resolveCdnImageUrl(product.media[0].url) : "";
    return { key: `${item.product_id}-${item.variant_id ?? ""}`, url };
  });

  return (
    <div className="fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-30 px-3">
      <div className="mx-auto w-full max-w-2xl rounded-2xl border border-border bg-card/95 px-3 py-2.5 shadow-lg backdrop-blur sm:px-4">
        {progress.freeShippingThresholdCents > 0 && (
          <div className="mb-2 space-y-1">
            <div className="flex items-center justify-between gap-2 text-[11px] font-medium">
              <span className="inline-flex items-center gap-1 text-foreground">
                <Truck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                {progress.freeShippingUnlocked
                  ? t("store.ext.bio.freeShippingUnlocked")
                  : t("store.ext.bio.freeShippingAway", {
                      amount: formatMoney(
                        progress.remainingForFreeShippingCents,
                        effectiveCurrency,
                      ),
                    })}
              </span>
              <span className="tabular-nums text-muted-foreground">
                {progress.freeShippingProgressPct}%
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className={cn(
                  "h-full rounded-full transition-all duration-300",
                  progress.freeShippingUnlocked ? "bg-success" : "bg-primary",
                )}
                style={{ width: `${progress.freeShippingProgressPct}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-3">
          <Link
            to={ROUTES.storeBioBag(slug)}
            className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-xl px-1.5 text-start transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="flex -space-x-2 rtl:space-x-reverse">
              {thumbItems.map((ti) => (
                <div
                  key={ti.key}
                  className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-lg border-2 border-card bg-muted"
                >
                  {ti.url ? (
                    <img src={ti.url} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <ShoppingBag className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  )}
                </div>
              ))}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-xs font-bold tabular-nums text-foreground">
                <span>{formatMoney(progress.netSubtotalCents, effectiveCurrency)}</span>
                {progress.discountCents > 0 && (
                  <span className="text-[11px] font-medium text-muted-foreground line-through">
                    {formatMoney(progress.subtotalCents, effectiveCurrency)}
                  </span>
                )}
                {isSyncing && (
                  <Loader2 className="h-3 w-3 animate-spin text-primary" aria-hidden="true" />
                )}
              </div>
              <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                <span className="truncate">
                  {t("store.cart.itemCount", { count: itemCount })}
                </span>
                <ChevronRight
                  className="h-3 w-3 shrink-0 rtl:rotate-180"
                  aria-hidden="true"
                />
              </div>
            </div>
          </Link>

          <button
            type="button"
            disabled={checkoutBusy}
            onClick={onCheckout}
            className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-5 sm:text-sm"
          >
            {checkoutBusy && (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            )}
            <span>{checkoutCtaLabel?.trim() || t("store.cart.proceedCheckout")}</span>
            <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
