// [LAYER: UI]
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Minus,
  Plus,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import { resolveCdnImageUrl } from "@/lib/cdn";
import { Link, useNavigate } from "react-router-dom";
import { addToStoreCart } from "@/api/storefront";
import { computeBioCheckoutProgress } from "@/lib/bio-commerce";
import { isDigitalOnlyCart } from "@/lib/digital-listing";
import {
  cartLineKey,
  MAX_SAVED_FOR_LATER_ITEMS,
  useStorefrontCartKernel,
} from "@/lib/use-storefront-cart-kernel";
import {
  computeCartEstimatedTotalCents,
  STICKY_MOBILE_ACTION_BAR_CLASS,
} from "@/components/storefront/storefrontMobileHelpers";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useStorefront } from "@/layouts/StorefrontLayout";
import { ROUTES } from "@/lib/routes";
import { PromoCodeSection, useStorefrontPromo } from "./PromoCodeSection";
import { StoreCartShelves, type SavedCartItem } from "./StoreCartShelves";
import type { CartItemRecord } from "@/types/galx";

type SavedItem = SavedCartItem;

const SAVED_KEY_PREFIX = "galx_saved_for_later:";

function loadSavedItems(slug: string): SavedItem[] {
  try {
    const raw = localStorage.getItem(`${SAVED_KEY_PREFIX}${slug}`);
    return raw ? (JSON.parse(raw) as SavedItem[]) : [];
  } catch {
    return [];
  }
}

function persistSavedItems(slug: string, items: SavedItem[]): void {
  try {
    localStorage.setItem(
      `${SAVED_KEY_PREFIX}${slug}`,
      JSON.stringify(items.slice(0, MAX_SAVED_FOR_LATER_ITEMS)),
    );
  } catch {
    // ignore storage errors
  }
}

export function StoreCartPage() {
  const { slug, branding, cart, catalog, setCartDirect } = useStorefront();
  const { toast } = useToast();
  const { t, formatMoney } = useI18n();
  const navigate = useNavigate();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [navigatingCheckout, setNavigatingCheckout] = useState(false);
  const [savedItems, setSavedItems] = useState<SavedItem[]>(() => loadSavedItems(slug));
  const [announcement, setAnnouncement] = useState("");

  useEffect(() => {
    setSavedItems(loadSavedItems(slug));
  }, [slug]);

  const {
    displayCart,
    catalogById,
    setItemQty,
    removeItem,
    undoRemove,
    undoBusy,
    batchBusy,
    lastRemoved,
    lastClearedItems,
    dismissUndo,
    dismissClearedUndo,
    flushPending,
    adjustStockIssues,
    clearCart,
    undoClearCart,
    isLineSyncing,
    isSyncingAny,
    getStockCap,
    stockIssues,
  } = useStorefrontCartKernel({
    slug,
    cart,
    catalog,
    onCartUpdated: setCartDirect,
    onError: (err) => {
      toast({
        kind: "error",
        title: t("store.ext.cart.updateError"),
        description: err instanceof Error ? err.message : t("common.errorTitle"),
      });
    },
    onAnnounce: (title) => {
      setAnnouncement(t("store.cart.restoredAnnouncement", { title }));
    },
  });

  const {
    promoCode,
    setPromoCode,
    appliedPromo,
    promoError,
    setPromoError,
    promoBusy,
    handleApplyPromo,
    handleClearPromo,
  } = useStorefrontPromo({
    slug,
    cartId: displayCart?.cart_id,
    cartPromoCode: displayCart?.promo_code,
    cartDiscountCents: displayCart?.discount_cents,
    subtotalCents: displayCart?.subtotal_cents ?? 0,
    currency: displayCart?.currency,
    pauseRevalidation: isSyncingAny,
  });

  const items = displayCart?.items ?? [];
  const itemCount = items.reduce((s, i) => s + i.quantity, 0);
  const digitalOnly = useMemo(
    () => isDigitalOnlyCart(items, catalogById),
    [items, catalogById],
  );
  const estimatedTotalCents = computeCartEstimatedTotalCents({
    subtotalCents: displayCart?.subtotal_cents,
    shippingCents: displayCart?.shipping_cents,
    taxCents: displayCart?.tax_cents,
    totalCents: displayCart?.total_cents,
    appliedPromoDiscountCents: appliedPromo ? appliedPromo.discount_cents : null,
  });
  const shippingProgress = useMemo(
    () =>
      computeBioCheckoutProgress({
        subtotalCents: displayCart?.subtotal_cents ?? 0,
        discountCents: appliedPromo?.discount_cents ?? displayCart?.discount_cents ?? 0,
        freeShippingThresholdCents: digitalOnly
          ? 0
          : (branding?.bio?.freeShippingThresholdCents ?? 0),
      }),
    [
      displayCart?.subtotal_cents,
      displayCart?.discount_cents,
      appliedPromo?.discount_cents,
      branding?.bio?.freeShippingThresholdCents,
      digitalOnly,
    ],
  );

  async function handleProceedCheckout() {
    setNavigatingCheckout(true);
    try {
      await flushPending();
      navigate(ROUTES.storeCheckout(slug));
    } finally {
      setNavigatingCheckout(false);
    }
  }

  const crossSell = useMemo(() => {
    const inCart = new Set(items.map((i) => i.product_id));
    return catalog.filter((p) => !inCart.has(p.product_id)).slice(0, 4);
  }, [catalog, items]);

  const itemKey = cartLineKey;

  function handleSaveForLater(item: CartItemRecord) {
    removeItem(item);
    const keyToRemove = itemKey(item.product_id, item.variant_id);
    const nextSaved = [
      {
        product_id: item.product_id,
        variant_id: item.variant_id,
        sku: item.sku,
        title: item.title,
        unit_price_cents: item.unit_price_cents,
      },
      ...savedItems.filter((s) => itemKey(s.product_id, s.variant_id) !== keyToRemove),
    ].slice(0, MAX_SAVED_FOR_LATER_ITEMS);
    setSavedItems(nextSaved);
    persistSavedItems(slug, nextSaved);
    setAnnouncement(t("store.cart.saveForLater"));
    toast({ kind: "info", title: t("store.cart.saveForLater"), description: item.title });
  }

  async function handleMoveToCart(saved: SavedItem) {
    setBusyId(itemKey(saved.product_id, saved.variant_id));
    try {
      const updated = await addToStoreCart(slug, {
        product_id: saved.product_id,
        variant_id: saved.variant_id,
        quantity: 1,
      });
      setCartDirect(updated);
      const nextSaved = savedItems.filter(
        (s) => itemKey(s.product_id, s.variant_id) !== itemKey(saved.product_id, saved.variant_id),
      );
      setSavedItems(nextSaved);
      persistSavedItems(slug, nextSaved);
      setAnnouncement(t("store.cart.restoredAnnouncement", { title: saved.title }));
    } catch (err) {
      toast({
        kind: "error",
        title: t("store.home.addError"),
        description: err instanceof Error ? err.message : t("common.errorTitle"),
      });
    } finally {
      setBusyId(null);
    }
  }

  function handleDeleteSaved(productId: string, variantId?: string | null) {
    const key = itemKey(productId, variantId);
    const nextSaved = savedItems.filter((s) => itemKey(s.product_id, s.variant_id) !== key);
    setSavedItems(nextSaved);
    persistSavedItems(slug, nextSaved);
  }

  async function handleQuickCrossSell(productId: string) {
    setBusyId(itemKey(productId, null));
    try {
      const updated = await addToStoreCart(slug, { product_id: productId, quantity: 1 });
      setCartDirect(updated);
      toast({ kind: "success", title: t("store.ext.cart.addedToCart") });
    } catch (err) {
      toast({
        kind: "error",
        title: t("store.home.addError"),
        description: err instanceof Error ? err.message : t("common.errorTitle"),
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-8">
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      {/* Stepper & Continue Shopping */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <Link
          to={ROUTES.storeProducts(slug)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
          {t("store.cart.continueShopping")}
        </Link>

        <nav aria-label={t("store.checkout.stepsAria")} className="flex flex-wrap items-center gap-x-2 gap-y-2 text-xs">
          <span
            aria-current="step"
            className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3 py-1 font-semibold text-primary-foreground"
          >
            {t("store.checkout.stepCart")}
          </span>
          <span className="text-muted-foreground" aria-hidden="true">→</span>
          <span className="rounded-full bg-muted px-3 py-1 font-medium text-muted-foreground">
            {t("store.checkout.stepCheckout")}
          </span>
          <span className="text-muted-foreground" aria-hidden="true">→</span>
          <span className="rounded-full bg-muted px-3 py-1 font-medium text-muted-foreground">
            {t("store.checkout.stepConfirm")}
          </span>
        </nav>
      </div>

      {lastRemoved && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-xs"
        >
          <span>{t("store.cart.undoMessage", { title: lastRemoved.title })}</span>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              loading={undoBusy}
              onClick={() => void undoRemove()}
            >
              {t("store.cart.undoBtn")}
            </Button>
            <button
              type="button"
              aria-label={t("a11y.dismissNotification")}
              onClick={dismissUndo}
              className="inline-flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {lastClearedItems && lastClearedItems.length > 0 && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-xs"
        >
          <span>
            Cleared {lastClearedItems.length} item{lastClearedItems.length === 1 ? "" : "s"} from
            your cart.
          </span>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              loading={undoBusy}
              onClick={() => void undoClearCart()}
            >
              {t("store.cart.undoBtn")}
            </Button>
            <button
              type="button"
              aria-label={t("a11y.dismissNotification")}
              onClick={dismissClearedUndo}
              className="inline-flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {stockIssues.length > 0 && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs"
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
            <span>
              {stockIssues.length} item{stockIssues.length === 1 ? "" : "s"} in your cart exceed
              current available stock.
            </span>
          </div>
          <Button
            size="sm"
            variant="outline"
            loading={batchBusy}
            onClick={() => void adjustStockIssues()}
          >
            Adjust to available
          </Button>
        </div>
      )}

      {items.length === 0 ? (
        <div className="space-y-4">
          <h1 className="text-2xl font-bold tracking-tight">{t("store.cart.title")}</h1>
          <EmptyState
            title={t("store.cart.emptyTitle")}
            description={t("store.cart.emptyDesc")}
            action={
              <Link
                to={ROUTES.storeProducts(slug)}
                className="inline-flex h-10 items-center rounded-lg bg-primary px-5 text-xs font-medium text-primary-foreground hover:opacity-90"
              >
                {t("store.cart.browseCatalog")}
              </Link>
            }
          />
        </div>
      ) : (
        <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
          {/* Left: Cart Items */}
          <div className="space-y-4 lg:col-span-8">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-bold tracking-tight">{t("store.cart.title")}</h1>
                {isSyncingAny && (
                  <span className="text-xs font-medium text-muted-foreground">Syncing…</span>
                )}
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs text-muted-foreground">
                  {t("store.cart.itemCount", { count: itemCount })}
                </span>
                <button
                  type="button"
                  disabled={batchBusy}
                  onClick={() => void clearCart()}
                  className="text-xs font-medium text-muted-foreground hover:text-destructive disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded px-1.5 py-0.5 cursor-pointer"
                >
                  Clear cart
                </button>
              </div>
            </div>

            {shippingProgress.freeShippingThresholdCents > 0 && (
              <div className="space-y-2 rounded-xl border border-border bg-card px-4 py-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 font-medium text-foreground">
                    <Truck className="h-4 w-4 text-primary" aria-hidden="true" />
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
                <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className={`h-full rounded-full transition-all ${
                      shippingProgress.freeShippingUnlocked ? "bg-success" : "bg-primary"
                    }`}
                    style={{ width: `${shippingProgress.freeShippingProgressPct}%` }}
                  />
                </div>
              </div>
            )}

            <Card>
              <CardBody className="divide-y divide-border p-0">
                {items.map((item) => {
                  const product = catalogById.get(item.product_id);
                  const productSlug = product?.slug || item.product_id;
                  const thumb = resolveCdnImageUrl(product?.media?.[0]?.url);
                  const key = itemKey(item.product_id, item.variant_id);
                  const syncing = isLineSyncing(key);
                  const stockCap = getStockCap(item.product_id, item.variant_id);
                  const atStockCap = stockCap !== undefined && item.quantity >= stockCap;

                  return (
                    <div
                      key={key}
                      className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start"
                    >
                      <Link
                        to={ROUTES.storeProductDetail(slug, productSlug)}
                        tabIndex={-1}
                        aria-hidden="true"
                        className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-muted/40"
                      >
                        {thumb ? (
                          <img src={thumb} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <ShoppingBag className="h-7 w-7 text-muted-foreground opacity-35" />
                        )}
                      </Link>

                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <Link
                              to={ROUTES.storeProductDetail(slug, productSlug)}
                              className="text-base font-semibold text-foreground hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              {item.title}
                            </Link>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                              <span className="font-mono">{item.sku}</span>
                              {product?.category && <span>· {product.category}</span>}
                              {stockCap === 0 ? (
                                <Badge tone="destructive">{t("store.ext.product.outOfStock")}</Badge>
                              ) : stockCap !== undefined && stockCap <= 5 ? (
                                <Badge tone="warning">Only {stockCap} left</Badge>
                              ) : (
                                <Badge tone="success">{t("store.ext.product.inStock")}</Badge>
                              )}
                            </div>
                          </div>

                          <div className="text-end">
                            <div className="text-base font-bold text-foreground">
                              {formatMoney(item.line_total_cents, displayCart?.currency)}
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              {t("store.cart.each", { price: formatMoney(item.unit_price_cents, displayCart?.currency) })}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-4 pt-2">
                          <div className="inline-flex items-center rounded-lg border border-input bg-background">
                            <button
                              type="button"
                              aria-label={t("store.product.decreaseQty")}
                              onClick={() => {
                                setItemQty(item, item.quantity - 1);
                                setAnnouncement(
                                  item.quantity - 1 <= 0
                                    ? t("store.cart.removedAnnouncement", { title: item.title })
                                    : t("store.cart.updatedAnnouncement"),
                                );
                              }}
                              className="flex h-9 w-9 items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-40 cursor-pointer"
                            >
                              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <input
                              type="number"
                              inputMode="numeric"
                              min={1}
                              max={stockCap ?? 999}
                              value={item.quantity}
                              aria-label={`${t("store.product.quantity")}: ${item.title}`}
                              onChange={(e) => {
                                const parsed = Number.parseInt(e.target.value, 10);
                                if (Number.isFinite(parsed) && parsed >= 1) {
                                  setItemQty(item, parsed);
                                  setAnnouncement(t("store.cart.updatedAnnouncement"));
                                }
                              }}
                              className={`h-9 w-12 border-x border-input bg-transparent text-center text-xs font-semibold [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${syncing ? "opacity-70" : ""}`}
                            />
                            <button
                              type="button"
                              disabled={atStockCap}
                              aria-label={t("store.product.increaseQty")}
                              title={atStockCap ? `Maximum available stock (${stockCap})` : undefined}
                              onClick={() => {
                                setItemQty(item, item.quantity + 1);
                                setAnnouncement(t("store.cart.updatedAnnouncement"));
                              }}
                              className="flex h-9 w-9 items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-40 cursor-pointer"
                            >
                              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleSaveForLater(item)}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer"
                          >
                            <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                            {t("store.cart.saveForLater")}
                          </button>

                          <button
                            type="button"
                            aria-label={`${t("common.remove")} ${item.title}`}
                            onClick={() => {
                              removeItem(item);
                              setAnnouncement(t("store.cart.removedAnnouncement", { title: item.title }));
                            }}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-destructive cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            {t("common.remove")}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </CardBody>
            </Card>
          </div>

          <div className="lg:sticky lg:top-24 lg:col-span-4">
            <Card>
              <CardHeader
                title={t("store.cart.summaryTitle")}
                description={t("store.cart.itemCount", { count: itemCount })}
              />
              <CardBody className="space-y-4">
                <PromoCodeSection
                  promoCode={promoCode}
                  onChangePromoCode={setPromoCode}
                  appliedPromo={appliedPromo}
                  currency={cart?.currency}
                  promoBusy={promoBusy}
                  promoError={promoError}
                  onClearError={() => setPromoError(null)}
                  onApplyPromo={handleApplyPromo}
                  onClearPromo={handleClearPromo}
                />

                <div className="space-y-2 border-t border-border pt-4 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{t("store.cart.subtotal")}</span>
                    <span>{formatMoney(displayCart?.subtotal_cents ?? 0, displayCart?.currency)}</span>
                  </div>
                  {(appliedPromo?.discount_cents ?? displayCart?.discount_cents ?? 0) > 0 && (
                    <div className="flex justify-between text-success">
                      <span>{t("store.cart.discount")}</span>
                      <span>
                        -{formatMoney(appliedPromo?.discount_cents ?? displayCart?.discount_cents ?? 0, displayCart?.currency)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{t("store.cart.shipping")}</span>
                    <span>
                      {digitalOnly
                        ? "Instant digital (Free)"
                        : (displayCart?.shipping_cents ?? 0) === 0
                          ? t("store.cart.calculatedNext")
                          : formatMoney(displayCart?.shipping_cents ?? 0, displayCart?.currency)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">{t("store.checkout.taxLabel")}</span>
                    <span>{formatMoney(displayCart?.tax_cents ?? 0, displayCart?.currency)}</span>
                  </div>
                  <div className="flex justify-between border-t border-border pt-3 text-base font-bold">
                    <span>{t("store.cart.total")}</span>
                    <span>{formatMoney(estimatedTotalCents, displayCart?.currency)}</span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={navigatingCheckout}
                  onClick={() => void handleProceedCheckout()}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                >
                  {navigatingCheckout ? "Syncing cart…" : t("store.cart.proceedCheckout")}
                  <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
                </button>

                <div className="space-y-2 border-t border-border pt-3 text-[11px] text-muted-foreground">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                    <span>{t("store.cart.secureNote")}</span>
                  </div>
                  {!digitalOnly && (
                    <div className="flex items-center gap-2">
                      <Truck className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                      <span>{t("store.product.trackedShipping")}</span>
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    <RotateCcw className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                    <Link
                      to={ROUTES.storePage(slug, "returns")}
                      className="underline hover:text-foreground"
                    >
                      {t("store.product.thirtyDayReturns")}
                    </Link>
                  </div>
                </div>
              </CardBody>
            </Card>
          </div>
        </div>
      )}

      <StoreCartShelves
        slug={slug}
        currency={displayCart?.currency}
        savedItems={savedItems}
        crossSell={crossSell}
        busyId={busyId}
        onMoveToCart={(saved) => void handleMoveToCart(saved)}
        onDeleteSaved={handleDeleteSaved}
        onQuickCrossSell={(productId) => void handleQuickCrossSell(productId)}
      />
      {items.length > 0 && (
        <div role="region" aria-label={t("store.cart.summaryTitle")} className={STICKY_MOBILE_ACTION_BAR_CLASS}>
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-muted-foreground">
              {t("store.cart.itemCount", { count: itemCount })} · {t("store.cart.total")}
            </div>
            <div className="text-base font-bold text-foreground">
              {formatMoney(estimatedTotalCents, cart?.currency)}
            </div>
          </div>
          <button
            type="button"
            disabled={navigatingCheckout}
            onClick={() => void handleProceedCheckout()}
            className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm hover:opacity-90 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
          >
            <span>{navigatingCheckout ? "Syncing…" : t("store.checkout.title")}</span>
            <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
