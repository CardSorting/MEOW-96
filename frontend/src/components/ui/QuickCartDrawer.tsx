// [LAYER: UI]
import { useId, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Minus,
  Plus,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { addToStoreCart } from "@/api/storefront";
import { resolveCdnImageUrl } from "@/lib/cdn";
import { useI18n } from "@/i18n/context";
import { useAccessibility } from "@/lib/a11y-context";
import { computeBioCheckoutProgress } from "@/lib/bio-commerce";
import { isDigitalOnlyCart } from "@/lib/digital-listing";
import { ROUTES } from "@/lib/routes";
import { useFocusTrap } from "@/lib/use-focus-trap";
import {
  cartLineKey,
  useStorefrontCartKernel,
} from "@/lib/use-storefront-cart-kernel";
import type { CartStateRecord, CmsProductRecord } from "@/types/galx";
import { useToast } from "./Toast";

export function QuickCartDrawer({
  open,
  onClose,
  slug,
  cart,
  catalog,
  freeShippingThresholdCents = 0,
  onCartUpdated,
}: {
  open: boolean;
  onClose: () => void;
  slug: string;
  cart: CartStateRecord | null;
  catalog: CmsProductRecord[];
  freeShippingThresholdCents?: number;
  onCartUpdated: (next: CartStateRecord) => void;
}) {
  const { toast } = useToast();
  const { t, formatMoney } = useI18n();
  const { announce } = useAccessibility();
  const navigate = useNavigate();
  const [navigatingCheckout, setNavigatingCheckout] = useState(false);
  const [quickAddBusyId, setQuickAddBusyId] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();

  useFocusTrap(panelRef, { active: open, onEscape: onClose });

  const {
    displayCart,
    catalogById,
    setItemQty,
    removeItem,
    undoRemove,
    undoBusy,
    batchBusy,
    lastRemoved,
    dismissUndo,
    flushPending,
    adjustStockIssues,
    isLineSyncing,
    isSyncingAny,
    getStockCap,
    stockIssues,
  } = useStorefrontCartKernel({
    slug,
    cart,
    catalog,
    onCartUpdated,
    onError: (err) => {
      toast({
        kind: "error",
        title: t("common.errorTitle"),
        description: err instanceof Error ? err.message : "Error",
      });
    },
    onAnnounce: (title) => {
      announce(t("store.cart.restoredAnnouncement", { title }));
    },
  });

  const items = displayCart?.items ?? [];
  const itemCount = items.reduce((sum, i) => sum + i.quantity, 0);
  const digitalOnly = useMemo(
    () => isDigitalOnlyCart(items, catalogById),
    [items, catalogById],
  );
  const emptyQuickPicks = useMemo(
    () =>
      catalog
        .filter(
          (p) =>
            p.active &&
            (!p.variants || p.variants.length === 0) &&
            (p.available_qty === undefined || p.available_qty > 0),
        )
        .slice(0, 3),
    [catalog],
  );
  const shippingProgress = useMemo(
    () =>
      computeBioCheckoutProgress({
        subtotalCents: displayCart?.subtotal_cents ?? 0,
        discountCents: displayCart?.discount_cents ?? 0,
        freeShippingThresholdCents: digitalOnly ? 0 : freeShippingThresholdCents,
      }),
    [displayCart?.subtotal_cents, displayCart?.discount_cents, freeShippingThresholdCents, digitalOnly],
  );

  if (!open) return null;

  async function handleQuickAddFromEmpty(product: CmsProductRecord) {
    setQuickAddBusyId(product.product_id);
    try {
      const updated = await addToStoreCart(slug, { product_id: product.product_id, quantity: 1 });
      onCartUpdated(updated);
      announce(`${product.title} — ${t("store.ext.cart.addedToCart")}`);
    } catch (err) {
      toast({
        kind: "error",
        title: t("store.home.addError"),
        description: err instanceof Error ? err.message : t("common.errorTitle"),
      });
    } finally {
      setQuickAddBusyId(null);
    }
  }

  async function handleProceedCheckout() {
    setNavigatingCheckout(true);
    try {
      await flushPending();
      onClose();
      navigate(ROUTES.storeCheckout(slug));
    } finally {
      setNavigatingCheckout(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[1px]">
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="relative z-10 flex h-full w-full max-w-md flex-col border-s border-border bg-card shadow-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div className="flex items-center gap-2">
            <h2 id={titleId} className="text-base font-semibold text-foreground">
              {t("store.cart.drawerTitle")}
            </h2>
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
              {itemCount}
            </span>
            {isSyncingAny && (
              <span className="text-[11px] font-medium text-muted-foreground" aria-live="polite">
                Syncing…
              </span>
            )}
          </div>
          <button
            type="button"
            aria-label={t("store.cart.closeDrawerAria")}
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
          {lastRemoved && (
            <div
              role="status"
              className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs"
            >
              <span className="truncate text-foreground">
                {t("store.cart.undoMessage", { title: lastRemoved.title })}
              </span>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  disabled={undoBusy}
                  onClick={() => void undoRemove()}
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-background px-2.5 text-[11px] font-semibold text-foreground hover:bg-muted disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>{t("store.cart.undoBtn")}</span>
                </button>
                <button
                  type="button"
                  aria-label={t("a11y.dismissNotification")}
                  onClick={dismissUndo}
                  className="inline-flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {stockIssues.length > 0 && (
            <div
              role="alert"
              className="flex items-start justify-between gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden="true" />
                <span className="text-foreground">
                  {stockIssues.length} item{stockIssues.length === 1 ? "" : "s"} exceed current stock.
                </span>
              </div>
              <button
                type="button"
                disabled={batchBusy}
                onClick={() => void adjustStockIssues()}
                className="shrink-0 rounded-md border border-amber-500/40 bg-background px-2 py-1 text-[11px] font-semibold text-foreground hover:bg-muted disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
              >
                {batchBusy ? "Adjusting…" : "Adjust"}
              </button>
            </div>
          )}

          {items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center space-y-3 text-center py-12">
              <ShoppingBag className="h-10 w-10 text-muted-foreground opacity-35" aria-hidden="true" />
              <div className="text-sm font-semibold text-foreground">
                {t("store.cart.emptyTitle")}
              </div>
              <p className="max-w-xs text-xs text-muted-foreground">
                {t("store.cart.emptyDesc")}
              </p>
              <Link
                to={ROUTES.storeProducts(slug)}
                onClick={onClose}
                className="inline-flex h-9 items-center rounded-lg bg-primary px-4 text-xs font-medium text-primary-foreground hover:opacity-90"
              >
                {t("store.cart.browseCatalog")}
              </Link>
              {emptyQuickPicks.length > 0 && (
                <div className="w-full pt-4 text-start space-y-2 border-t border-border mt-4">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Quick add
                  </div>
                  <div className="space-y-2">
                    {emptyQuickPicks.map((p) => {
                      const pThumb = resolveCdnImageUrl(p.media?.[0]?.url);
                      return (
                        <div
                          key={p.product_id}
                          className="flex items-center justify-between gap-2.5 rounded-lg border border-border bg-muted/20 p-2"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted/50">
                              {pThumb ? (
                                <img src={pThumb} alt="" className="h-full w-full object-contain" />
                              ) : (
                                <ShoppingBag className="h-4 w-4 text-muted-foreground opacity-40" aria-hidden="true" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="truncate text-xs font-medium text-foreground">{p.title}</div>
                              <div className="font-mono text-[11px] text-muted-foreground">
                                {formatMoney(p.price_cents, p.currency)}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={quickAddBusyId === p.product_id}
                            onClick={() => void handleQuickAddFromEmpty(p)}
                            className="shrink-0 rounded-md border border-border bg-background px-2.5 py-1.5 text-[11px] font-semibold text-foreground hover:bg-muted disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                          >
                            {quickAddBusyId === p.product_id ? "Adding…" : "Add"}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <ul className="divide-y divide-border" aria-label={t("store.cart.drawerTitle")}>
              {items.map((item) => {
                const product = catalogById.get(item.product_id);
                const productSlug = product?.slug || item.product_id;
                const thumb = resolveCdnImageUrl(product?.media?.[0]?.url);
                const key = cartLineKey(item.product_id, item.variant_id);
                const syncing = isLineSyncing(key);
                const stockCap = getStockCap(item.product_id, item.variant_id);
                const atStockCap = stockCap !== undefined && item.quantity >= stockCap;
                return (
                  <li key={key} className="flex gap-3.5 py-4">
                    <Link
                      to={ROUTES.storeProductDetail(slug, productSlug)}
                      onClick={onClose}
                      tabIndex={-1}
                      aria-hidden="true"
                      className="flex h-16 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted/40 p-1"
                    >
                      {thumb ? (
                        <img src={thumb} alt="" className="h-full w-full object-contain" />
                      ) : (
                        <ShoppingBag className="h-5 w-5 text-muted-foreground opacity-40" aria-hidden="true" />
                      )}
                    </Link>

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          to={ROUTES.storeProductDetail(slug, productSlug)}
                          onClick={onClose}
                          className="truncate text-sm font-semibold text-foreground hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          {item.title}
                        </Link>
                        <span className="shrink-0 text-sm font-semibold text-foreground">
                          {formatMoney(item.line_total_cents, displayCart?.currency)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
                        <span>
                          {t("store.cart.each", {
                            price: formatMoney(item.unit_price_cents, displayCart?.currency),
                          })}
                        </span>
                        {item.variant_id && (
                          <span>
                            ·{" "}
                            {product?.variants?.find((v) => v.variant_id === item.variant_id)
                              ?.title || "Selected option"}
                          </span>
                        )}
                        {stockCap !== undefined && stockCap <= 5 && stockCap > 0 && (
                          <span className="font-sans font-medium text-amber-600 dark:text-amber-400">
                            · Only {stockCap} left
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <div className="inline-flex items-center rounded-md border border-input bg-background">
                          <button
                            type="button"
                            aria-label={`${t("store.product.decreaseQty")}: ${item.title}`}
                            onClick={() => {
                              setItemQty(item, item.quantity - 1);
                              announce(
                                item.quantity - 1 <= 0
                                  ? t("store.cart.removedAnnouncement", { title: item.title })
                                  : t("store.cart.updatedAnnouncement"),
                              );
                            }}
                            className="flex h-9 w-9 items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-s-md"
                          >
                            <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <span
                            className={`w-8 text-center text-xs font-medium ${syncing ? "opacity-70" : ""}`}
                            aria-label={`${t("store.product.quantity")}: ${item.quantity}`}
                          >
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            disabled={atStockCap}
                            aria-label={`${t("store.product.increaseQty")}: ${item.title}`}
                            title={atStockCap ? `Maximum available stock (${stockCap})` : undefined}
                            onClick={() => {
                              setItemQty(item, item.quantity + 1);
                              announce(t("store.cart.updatedAnnouncement"));
                            }}
                            className="flex h-9 w-9 items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-e-md"
                          >
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>

                        <button
                          type="button"
                          aria-label={`${t("common.remove")}: ${item.title}`}
                          onClick={() => {
                            removeItem(item);
                            announce(t("store.cart.removedAnnouncement", { title: item.title }));
                          }}
                          className="inline-flex h-9 items-center gap-1 rounded px-2.5 text-xs text-muted-foreground hover:bg-muted hover:text-destructive cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t("common.remove")}</span>
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {items.length > 0 && (
          <div className="space-y-3 border-t border-border bg-muted/20 px-5 py-4">
            {shippingProgress.freeShippingThresholdCents > 0 && (
              <div className="space-y-1.5 rounded-lg border border-border bg-card px-3 py-2 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                    <Truck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    {shippingProgress.freeShippingUnlocked
                      ? t("store.ext.bio.freeShippingUnlocked")
                      : t("store.ext.bio.freeShippingAway", {
                          amount: formatMoney(
                            shippingProgress.remainingForFreeShippingCents,
                            displayCart?.currency,
                          ),
                        })}
                  </span>
                  <span className="font-mono text-muted-foreground">
                    {shippingProgress.freeShippingProgressPct}%
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className={`h-full rounded-full transition-all ${
                      shippingProgress.freeShippingUnlocked ? "bg-success" : "bg-primary"
                    }`}
                    style={{ width: `${shippingProgress.freeShippingProgressPct}%` }}
                  />
                </div>
              </div>
            )}
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">{t("store.cart.subtotal")}</span>
              <span className="text-base font-bold text-foreground">
                {formatMoney(displayCart?.subtotal_cents ?? 0, displayCart?.currency)}
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {digitalOnly
                ? "Instant digital delivery — no shipping required."
                : t("store.cart.checkoutShippingNote")}
            </p>
            <div className="grid gap-2">
              <button
                type="button"
                disabled={navigatingCheckout}
                onClick={() => void handleProceedCheckout()}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-primary text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
              >
                {navigatingCheckout ? "Syncing cart…" : t("store.cart.proceedCheckout")}
                <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
              </button>
              <Link
                to={ROUTES.storeCart(slug)}
                onClick={onClose}
                className="inline-flex h-9 w-full items-center justify-center rounded-lg border border-border bg-card text-xs font-medium text-foreground hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t("store.cart.viewFullCart")}
              </Link>
            </div>
            <div className="flex items-center justify-center gap-1.5 pt-1 text-[11px] text-muted-foreground">
              <ShieldCheck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>{t("store.cart.secureNote")}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
