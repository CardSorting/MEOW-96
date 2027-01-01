// [LAYER: UI]
import { useId, useMemo, useState, type FormEvent } from "react";
import {
  ArrowRight,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Tag,
  Trash2,
  Truck,
} from "lucide-react";
import { Link } from "react-router-dom";
import { BioCategoryGlyph } from "@/components/storefront/BioProductTile";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { EmptyState } from "@/components/ui/StateViews";
import { useI18n } from "@/i18n/context";
import { useStorefront } from "@/layouts/StorefrontLayout";
import {
  computeBioCheckoutProgress,
  getBioProductPresentation,
} from "@/lib/bio-commerce";
import { buildBioBagJsonLd } from "@/lib/bio-schema";
import { resolveCdnImageUrl } from "@/lib/cdn";
import { cn } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import { NOINDEX_NOFOLLOW_ROBOTS, usePageSeo } from "@/lib/seo";
import type { CartItemRecord } from "@/types/galx";
import { useStoreBioShell } from "./StoreBioShell";

export function StoreBioBagPage() {
  const { cart } = useStorefront();
  const {
    slug,
    bio,
    headline,
    storeCurrency,
    activeCatalog,
    featuredProducts,
    cartItemCount,
    kernel,
    goToBioCheckout,
  } = useStoreBioShell();
  const { t, formatMoney } = useI18n();
  const [promoInput, setPromoInput] = useState("");
  const [lastRemoved, setLastRemoved] = useState<CartItemRecord | null>(null);
  const promoInputId = useId();

  usePageSeo({
    title: `${t("store.cart.drawerTitle")} — ${headline} | GALX`,
    description: `Review your selected items and complete express checkout at ${headline}.`,
    robots: NOINDEX_NOFOLLOW_ROBOTS,
    jsonLd: buildBioBagJsonLd({ slug, storeName: headline, cart }),
  });

  const items = cart?.items ?? [];
  const effectiveCurrency = cart?.currency || storeCurrency || "USD";

  const catalogById = useMemo(
    () => new Map(activeCatalog.map((p) => [p.product_id, p])),
    [activeCatalog],
  );

  const progress = useMemo(
    () =>
      computeBioCheckoutProgress({
        subtotalCents: cart?.subtotal_cents ?? 0,
        discountCents: kernel.appliedPromo?.discount_cents ?? cart?.discount_cents ?? 0,
        freeShippingThresholdCents: bio.freeShippingThresholdCents,
      }),
    [
      cart?.subtotal_cents,
      cart?.discount_cents,
      kernel.appliedPromo?.discount_cents,
      bio.freeShippingThresholdCents,
    ],
  );

  const upsellItems = useMemo(() => {
    const inBagIds = new Set(items.map((i) => i.product_id));
    const pool = featuredProducts.length > 0 ? featuredProducts : activeCatalog;
    return pool
      .filter((p) => !inBagIds.has(p.product_id) && p.available_qty !== 0)
      .slice(0, 4);
  }, [items, featuredProducts, activeCatalog]);

  async function handlePromoSubmit(e: FormEvent) {
    e.preventDefault();
    const ok = await kernel.applyPromo(promoInput);
    if (ok) setPromoInput("");
  }

  async function handleRemoveLine(item: CartItemRecord) {
    const updated = await kernel.setItemQuantity({
      productId: item.product_id,
      variantId: item.variant_id,
      nextQty: 0,
      title: item.title,
    });
    if (updated) {
      setLastRemoved(item);
    }
  }

  async function handleUndoRemove() {
    if (!lastRemoved) return;
    const item = lastRemoved;
    const updated = await kernel.addItem({
      productId: item.product_id,
      variantId: item.variant_id,
      quantity: item.quantity,
      title: item.title,
    });
    if (updated) {
      setLastRemoved(null);
    }
  }

  if (items.length === 0) {
    return (
      <div className="space-y-6">
        {lastRemoved && (
          <div
            role="status"
            className="flex items-center justify-between gap-3 rounded-2xl border border-primary/40 bg-accent/25 px-4 py-3 text-xs"
          >
            <span className="truncate font-medium text-foreground">
              {t("store.cart.removedAnnouncement", { title: lastRemoved.title })}
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              loading={kernel.isKeyPending(lastRemoved.product_id)}
              onClick={() => void handleUndoRemove()}
              className="shrink-0 bg-card"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              {t("store.ext.bio.undoRemove")}
            </Button>
          </div>
        )}
        <EmptyState
          icon={<ShoppingBag className="h-6 w-6" aria-hidden="true" />}
          title={t("store.cart.emptyTitle")}
          description={t("store.cart.emptyDesc")}
          action={
            <Link
              to={ROUTES.storeBio(slug)}
              className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-primary px-5 text-xs font-bold text-primary-foreground"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {t("store.ext.bio.backToBio")}
            </Link>
          }
        />

        {upsellItems.length > 0 && (
          <section className="space-y-2.5" aria-label={t("store.bio.featuredProducts")}>
            <h2 className="text-sm font-bold text-foreground">
              {t("store.bio.featuredProducts")}
            </h2>
            <div className="grid grid-cols-2 gap-2.5">
              {upsellItems.map((p) => {
                const thumb = p.media?.[0]?.url ? resolveCdnImageUrl(p.media[0].url) : "";
                const pres = getBioProductPresentation(p);
                return (
                  <div
                    key={p.product_id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card p-2.5"
                  >
                    <Link
                      to={ROUTES.storeBioItem(slug, p.slug || p.product_id)}
                      className="flex min-w-0 items-center gap-2"
                    >
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted/40">
                        {thumb ? (
                          <img src={thumb} alt={p.title} className="h-full w-full object-cover" />
                        ) : (
                          <BioCategoryGlyph kind={pres.iconKind} className="h-5 w-5 text-primary" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-foreground">{p.title}</div>
                        <div className="text-[11px] font-bold tabular-nums text-muted-foreground">
                          {formatMoney(p.price_cents, p.currency)}
                        </div>
                      </div>
                    </Link>
                    {!pres.hasVariants && (
                      <button
                        type="button"
                        disabled={kernel.isKeyPending(p.product_id)}
                        aria-label={t("store.home.addToCartAria", { title: p.title })}
                        onClick={() =>
                          void kernel.addItem({
                            productId: p.product_id,
                            quantity: 1,
                            title: p.title,
                          })
                        }
                        className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-primary text-primary-foreground"
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-24">
      {lastRemoved && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-2xl border border-primary/40 bg-accent/25 px-4 py-3 text-xs"
        >
          <span className="truncate font-medium text-foreground">
            {t("store.cart.removedAnnouncement", { title: lastRemoved.title })}
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            loading={kernel.isKeyPending(lastRemoved.product_id)}
            onClick={() => void handleUndoRemove()}
            className="shrink-0 bg-card"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            {t("store.ext.bio.undoRemove")}
          </Button>
        </div>
      )}

      {/* Free Shipping Goal Card */}
      {progress.freeShippingThresholdCents > 0 && (
        <div className="space-y-1.5 rounded-2xl border border-border bg-card p-4">
          <div className="flex items-center justify-between gap-2 text-xs font-semibold">
            <span className="inline-flex items-center gap-1.5 text-foreground">
              <Truck className="h-4 w-4 text-primary" aria-hidden="true" />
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
          <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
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

      {/* Line Items */}
      <section className="overflow-hidden rounded-2xl border border-border bg-card" aria-label={t("store.cart.drawerTitle")}>
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h1 className="text-sm font-bold text-foreground">
            {t("store.cart.drawerTitle")} ({cartItemCount})
          </h1>
          <Link
            to={ROUTES.storeCart(slug)}
            className="text-xs font-medium text-primary hover:underline"
          >
            {t("store.cart.viewFullCart")}
          </Link>
        </div>

        <ul className="divide-y divide-border px-4">
          {items.map((item) => {
            const product = catalogById.get(item.product_id);
            const productSlug = product?.slug || item.product_id;
            const thumb = product?.media?.[0]?.url
              ? resolveCdnImageUrl(product.media[0].url)
              : "";
            const variantLabel = item.variant_id
              ? product?.variants?.find((v) => v.variant_id === item.variant_id)?.title
              : null;
            const busy = kernel.isKeyPending(item.product_id);
            const atStockLimit =
              typeof product?.available_qty === "number" &&
              product.available_qty > 0 &&
              item.quantity >= product.available_qty;

            return (
              <li
                key={`${item.product_id}-${item.variant_id ?? ""}`}
                className="flex items-center justify-between gap-3 py-3.5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <Link
                    to={ROUTES.storeBioItem(slug, productSlug, item.variant_id ?? undefined)}
                    className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-muted/35"
                  >
                    {thumb ? (
                      <img src={thumb} alt={item.title} className="h-full w-full object-cover" />
                    ) : (
                      <ShoppingBag className="h-5 w-5 text-muted-foreground opacity-50" aria-hidden="true" />
                    )}
                  </Link>
                  <div className="min-w-0 space-y-0.5">
                    <Link
                      to={ROUTES.storeBioItem(slug, productSlug, item.variant_id ?? undefined)}
                      className="block truncate text-sm font-semibold text-foreground hover:text-primary"
                    >
                      {item.title}
                    </Link>
                    {variantLabel && (
                      <div className="truncate text-xs text-muted-foreground">{variantLabel}</div>
                    )}
                    <div className="text-xs font-bold tabular-nums text-foreground">
                      {formatMoney(item.line_total_cents, effectiveCurrency)}
                      {item.quantity > 1 && (
                        <>
                          {" "}
                          <span className="text-[11px] font-normal text-muted-foreground">
                            ({formatMoney(item.unit_price_cents, effectiveCurrency)} each)
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <div className="inline-flex items-center rounded-xl border border-border bg-background">
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={`${t("store.product.decreaseQty")}: ${item.title}`}
                      onClick={() =>
                        item.quantity <= 1
                          ? void handleRemoveLine(item)
                          : void kernel.setItemQuantity({
                              productId: item.product_id,
                              variantId: item.variant_id,
                              nextQty: item.quantity - 1,
                              title: item.title,
                            })
                      }
                      className="flex h-10 w-9 cursor-pointer items-center justify-center rounded-s-xl text-foreground hover:bg-muted disabled:opacity-40"
                    >
                      <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <span className="w-7 text-center text-xs font-bold tabular-nums text-foreground">
                      {busy ? (
                        <Loader2 className="mx-auto h-3.5 w-3.5 animate-spin text-primary" aria-hidden="true" />
                      ) : (
                        item.quantity
                      )}
                    </span>
                    <button
                      type="button"
                      disabled={busy || atStockLimit}
                      aria-label={`${t("store.product.increaseQty")}: ${item.title}`}
                      onClick={() =>
                        void kernel.setItemQuantity({
                          productId: item.product_id,
                          variantId: item.variant_id,
                          nextQty: item.quantity + 1,
                          maxAvailableQty: product?.available_qty,
                          title: item.title,
                        })
                      }
                      className="flex h-10 w-9 cursor-pointer items-center justify-center rounded-e-xl text-foreground hover:bg-muted disabled:opacity-40"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={`${t("common.remove")}: ${item.title}`}
                    onClick={() => void handleRemoveLine(item)}
                    className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-muted-foreground hover:bg-muted hover:text-destructive disabled:opacity-40"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Promo & Order Totals */}
      <section className="space-y-3 rounded-2xl border border-border bg-card p-4">
        {kernel.appliedPromo ? (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-success/40 bg-success/10 px-3 py-2 text-xs">
            <div className="flex min-w-0 items-center gap-1.5 font-semibold text-foreground">
              <Tag className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
              <span className="truncate font-mono">{kernel.appliedPromo.code}</span>
              {kernel.appliedPromo.discount_cents > 0 && (
                <Badge tone="success">
                  -{formatMoney(kernel.appliedPromo.discount_cents, effectiveCurrency)}
                </Badge>
              )}
            </div>
            <button
              type="button"
              disabled={kernel.promoBusy}
              onClick={() => void kernel.clearPromo()}
              className="cursor-pointer text-xs font-medium text-muted-foreground hover:text-destructive"
            >
              {t("common.remove")}
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            {bio.promoCode && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/35 bg-accent/20 px-3 py-2 text-xs">
                <span className="truncate font-medium text-foreground">
                  <span className="font-mono font-bold text-primary">{bio.promoCode}</span>
                  {bio.promoLabel ? ` · ${bio.promoLabel}` : ""}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  loading={kernel.promoBusy}
                  onClick={() => void kernel.applyPromo(bio.promoCode!)}
                  className="h-8 bg-card"
                >
                  {t("store.cart.applyPromo")}
                </Button>
              </div>
            )}
            <form onSubmit={handlePromoSubmit} className="flex items-center gap-2">
              <label htmlFor={promoInputId} className="sr-only">
                {t("store.cart.promoPlaceholder")}
              </label>
              <Input
                id={promoInputId}
                value={promoInput}
                onChange={(e) => {
                  setPromoInput(e.target.value);
                  if (kernel.promoError) kernel.setPromoError(null);
                }}
                placeholder={t("store.cart.promoPlaceholder")}
                className="h-11 text-base sm:text-sm"
              />
              <Button
                type="submit"
                variant="outline"
                disabled={!promoInput.trim() || kernel.promoBusy}
                loading={kernel.promoBusy}
                className="min-h-11 shrink-0"
              >
                {t("store.cart.applyPromo")}
              </Button>
            </form>
          </div>
        )}
        {kernel.promoError && (
          <p role="alert" className="text-xs text-destructive">
            {kernel.promoError}
          </p>
        )}

        <div className="space-y-1.5 border-t border-border pt-3 text-sm tabular-nums">
          <div className="flex items-center justify-between text-muted-foreground">
            <span>{t("store.cart.subtotal")}</span>
            <span>{formatMoney(progress.subtotalCents, effectiveCurrency)}</span>
          </div>
          {progress.discountCents > 0 && (
            <div className="flex items-center justify-between text-success font-medium">
              <span>{t("store.cart.discount")}</span>
              <span>-{formatMoney(progress.discountCents, effectiveCurrency)}</span>
            </div>
          )}
          <div className="flex items-center justify-between pt-1 text-base font-bold text-foreground">
            <span>{t("store.cart.total")}</span>
            <span>{formatMoney(progress.netSubtotalCents, effectiveCurrency)}</span>
          </div>
          <p className="flex items-center gap-1.5 pt-1 text-xs text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span>{t("store.cart.checkoutShippingNote")}</span>
          </p>
        </div>
      </section>

      {/* Complete Your Drop Upsells */}
      {upsellItems.length > 0 && (
        <section className="space-y-2.5" aria-label={t("store.ext.bio.completeYourDrop")}>
          <h2 className="text-sm font-bold text-foreground">
            {t("store.ext.bio.completeYourDrop")}
          </h2>
          <div className="grid grid-cols-2 gap-2.5">
            {upsellItems.map((p) => {
              const thumb = p.media?.[0]?.url ? resolveCdnImageUrl(p.media[0].url) : "";
              const pres = getBioProductPresentation(p);
              return (
                <div
                  key={p.product_id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card p-2.5"
                >
                  <Link
                    to={ROUTES.storeBioItem(slug, p.slug || p.product_id)}
                    className="flex min-w-0 items-center gap-2"
                  >
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted/40">
                      {thumb ? (
                        <img src={thumb} alt={p.title} className="h-full w-full object-cover" />
                      ) : (
                        <BioCategoryGlyph kind={pres.iconKind} className="h-5 w-5 text-primary" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-foreground">{p.title}</div>
                      <div className="text-[11px] font-bold tabular-nums text-muted-foreground">
                        {formatMoney(p.price_cents, p.currency)}
                      </div>
                    </div>
                  </Link>
                  {pres.hasVariants ? (
                    <Link
                      to={ROUTES.storeBioItem(slug, p.slug || p.product_id)}
                      className="inline-flex h-9 shrink-0 items-center rounded-lg border border-border px-2 text-[11px] font-semibold text-foreground hover:bg-muted"
                    >
                      {t("store.ext.product.selectOptions")}
                    </Link>
                  ) : (
                    <button
                      type="button"
                      disabled={kernel.isKeyPending(p.product_id)}
                      aria-label={t("store.home.addToCartAria", { title: p.title })}
                      onClick={() =>
                        void kernel.addItem({
                          productId: p.product_id,
                          quantity: 1,
                          title: p.title,
                        })
                      }
                      className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-primary text-primary-foreground"
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Dedicated Sticky Express Checkout CTA */}
      <div className="fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-30 px-3">
        <div className="mx-auto flex w-full max-w-2xl items-center justify-between gap-3 rounded-2xl border border-border bg-card/95 px-4 py-2.5 shadow-lg backdrop-blur">
          <div className="min-w-0 tabular-nums">
            <div className="text-sm font-bold text-foreground">
              {formatMoney(progress.netSubtotalCents, effectiveCurrency)}
            </div>
            <div className="text-[11px] text-muted-foreground">
              {t("store.cart.itemCount", { count: cartItemCount })}
            </div>
          </div>
          <Button
            type="button"
            disabled={kernel.checkoutBusy}
            loading={kernel.checkoutBusy}
            onClick={() => void goToBioCheckout()}
            className="min-h-11 px-5"
          >
            <span>{bio.quickCheckoutCta?.trim() || t("store.cart.proceedCheckout")}</span>
            <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
}
