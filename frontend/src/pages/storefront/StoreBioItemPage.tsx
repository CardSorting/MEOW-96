// [LAYER: UI]
import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Check,
  ExternalLink,
  Minus,
  Plus,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Zap,
} from "lucide-react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { getStoreProductDetail } from "@/api/storefront";
import { BioCategoryGlyph } from "@/components/storefront/BioProductTile";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState, LoadingState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useStorefront } from "@/layouts/StorefrontLayout";
import {
  clampBioQuantity,
  getActiveProductVariants,
  getBioProductPresentation,
} from "@/lib/bio-commerce";
import { buildBioItemJsonLd } from "@/lib/bio-schema";
import { resolveCdnImageUrl } from "@/lib/cdn";
import { cn, copyTextToClipboard } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import { usePageSeo } from "@/lib/seo";
import type { CmsProductRecord } from "@/types/galx";
import { useStoreBioShell } from "./StoreBioShell";

export function StoreBioItemPage() {
  const { productId = "" } = useParams<{ productId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { cart, openCartDrawer } = useStorefront();
  const {
    slug,
    bio,
    headline,
    activeCatalog,
    featuredProducts,
    cartQtyByProduct,
    kernel,
    goToBioCheckout,
  } = useStoreBioShell();
  const { t, formatMoney } = useI18n();
  const { toast } = useToast();

  const decodedRef = useMemo(() => {
    try {
      return decodeURIComponent(productId);
    } catch {
      return productId;
    }
  }, [productId]);

  const catalogMatch = useMemo(
    () =>
      activeCatalog.find(
        (p) =>
          p.product_id === decodedRef ||
          (p.slug && p.slug.toLowerCase() === decodedRef.toLowerCase()),
      ) ?? null,
    [activeCatalog, decodedRef],
  );

  const [fetchedProduct, setFetchedProduct] = useState<CmsProductRecord | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  useEffect(() => {
    if (catalogMatch || !slug || !decodedRef) {
      setFetchedProduct(null);
      setLoadingDetail(false);
      return;
    }
    const controller = new AbortController();
    setLoadingDetail(true);
    void getStoreProductDetail(slug, decodedRef, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) setFetchedProduct(res);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFetchedProduct(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingDetail(false);
      });
    return () => controller.abort();
  }, [slug, decodedRef, catalogMatch]);

  const product = catalogMatch ?? fetchedProduct;
  const variants = useMemo(
    () => (product ? getActiveProductVariants(product) : []),
    [product],
  );

  const requestedVariant = searchParams.get("variant") || "";
  const [selectedVariantId, setSelectedVariantId] = useState<string>("");
  const [quantity, setQuantity] = useState<number>(1);
  const [activeImageIdx, setActiveImageIdx] = useState<number>(0);
  const [submitMode, setSubmitMode] = useState<"add" | "buy" | null>(null);

  useEffect(() => {
    setActiveImageIdx(0);
    setQuantity(1);
    setSubmitMode(null);
    if (!product) {
      setSelectedVariantId("");
      return;
    }
    const active = getActiveProductVariants(product);
    const matched = active.find(
      (v) => v.variant_id === requestedVariant || v.sku === requestedVariant,
    );
    setSelectedVariantId(matched?.variant_id ?? active[0]?.variant_id ?? "");
  }, [product?.product_id, requestedVariant]); // eslint-disable-line react-hooks/exhaustive-deps

  const selectedVariant =
    variants.find((v) => v.variant_id === selectedVariantId) ?? variants[0] ?? null;
  const unitPrice = selectedVariant?.price_cents ?? product?.price_cents ?? 0;

  usePageSeo(
    product
      ? {
          title: `${product.title} — ${headline} | GALX`,
          description: product.summary || product.description || product.title,
          ogType: "product",
          image: product.media?.[0]?.url,
          priceAmount: (Math.max(0, unitPrice) / 100).toFixed(2),
          priceCurrency: product.currency || "USD",
          jsonLd: buildBioItemJsonLd({
            slug,
            storeName: headline,
            product,
            selectedVariantId: selectedVariant?.variant_id,
          }),
        }
      : {
          title: `${headline} — Link in Bio | GALX`,
          description: `Item details at ${headline} on GALX.`,
        },
  );

  const cartQtyByVariant = useMemo(() => {
    const map = new Map<string, number>();
    if (!product) return map;
    for (const item of cart?.items ?? []) {
      if (item.product_id !== product.product_id) continue;
      const key = item.variant_id ?? "__base__";
      map.set(key, (map.get(key) ?? 0) + item.quantity);
    }
    return map;
  }, [cart, product]);

  const selectedVariantQtyInCart = selectedVariant
    ? (cartQtyByVariant.get(selectedVariant.variant_id) ?? 0)
    : (cartQtyByVariant.get("__base__") ?? 0);

  const relatedItems = useMemo(() => {
    const pool = featuredProducts.length > 1 ? featuredProducts : activeCatalog;
    return pool.filter((p) => p.product_id !== product?.product_id).slice(0, 4);
  }, [featuredProducts, activeCatalog, product?.product_id]);

  if (loadingDetail) {
    return <LoadingState label={t("store.nav.loading")} />;
  }

  if (!product) {
    return (
      <EmptyState
        icon={<ShoppingBag className="h-6 w-6" aria-hidden="true" />}
        title={t("store.ext.bio.itemNotFoundTitle")}
        description={t("store.ext.bio.itemNotFoundDesc")}
        action={
          <Link
            to={ROUTES.storeBio(slug)}
            className="inline-flex h-10 items-center rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground"
          >
            {t("store.ext.bio.backToBio")}
          </Link>
        }
      />
    );
  }

  const info = getBioProductPresentation(product);
  const mediaList = (product.media ?? []).filter((m) => Boolean(m.url));
  const activeImg = mediaList[activeImageIdx]?.url
    ? resolveCdnImageUrl(mediaList[activeImageIdx].url)
    : "";
  const compareAt =
    selectedVariant?.compare_at_price_cents ?? product.compare_at_price_cents;
  const onSale = typeof compareAt === "number" && compareAt > unitPrice;
  const qtyInCart = cartQtyByProduct.get(product.product_id) ?? 0;
  const maxSelectableQty =
    typeof product.available_qty === "number" && product.available_qty > 0
      ? Math.max(1, Math.min(product.available_qty, 20))
      : 20;
  const busy = kernel.isKeyPending(product.product_id) || submitMode !== null;

  function handleSelectVariant(variantId: string) {
    setSelectedVariantId(variantId);
    const next = new URLSearchParams(searchParams);
    next.set("variant", variantId);
    setSearchParams(next, { replace: true });
  }

  async function handleAction(goToCheckout: boolean) {
    if (!product || info.outOfStock || busy) return;
    if (variants.length > 0 && !selectedVariant) return;
    setSubmitMode(goToCheckout ? "buy" : "add");
    try {
      const safeQty = clampBioQuantity(quantity, product.available_qty);
      if (safeQty <= 0) return;
      const updated = await kernel.addItem({
        productId: product.product_id,
        variantId: selectedVariant?.variant_id ?? null,
        quantity: safeQty,
        title: selectedVariant ? `${product.title} (${selectedVariant.title})` : product.title,
      });
      if (!updated) return;
      if (goToCheckout || bio.tapBehavior === "express_checkout") {
        await goToBioCheckout();
        return;
      }
      if (bio.tapBehavior === "open_drawer") {
        openCartDrawer();
        return;
      }
      toast({
        kind: "success",
        title: t("store.ext.cart.addedToCart"),
        description: `${safeQty}× ${product.title}`,
      });
    } finally {
      setSubmitMode(null);
    }
  }

  async function handleCopyItemLink() {
    if (!product) return;
    const path = ROUTES.storeBioItem(
      slug,
      product.slug || product.product_id,
      selectedVariant?.variant_id,
    );
    const url =
      typeof window !== "undefined" ? `${window.location.origin}${path}` : `https://galx.ai${path}`;
    const ok = await copyTextToClipboard(url);
    toast({
      kind: ok ? "success" : "error",
      title: ok ? t("common.copied") : t("common.errorTitle"),
    });
  }

  return (
    <div className="space-y-5 pb-20">
      {/* Visual Hero Stage */}
      <section className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="relative flex aspect-square w-full items-center justify-center bg-muted/30 sm:aspect-[4/3]">
          {activeImg ? (
            <img
              src={activeImg}
              alt={mediaList[activeImageIdx]?.alt_text || product.title}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-24 w-24 items-center justify-center rounded-3xl border border-primary/20 bg-card text-primary">
              <BioCategoryGlyph kind={info.iconKind} className="h-12 w-12" />
            </div>
          )}

          <div className="absolute inset-x-3 top-3 flex items-start justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {info.onSale && (
                <Badge tone="success">
                  {t("store.ext.product.savePct", { pct: info.savePct })}
                </Badge>
              )}
              {info.isDigitalHint && (
                <Badge tone="primary">
                  <Zap className="me-1 h-3 w-3" aria-hidden="true" />
                  {t("store.ext.bio.instantBadge")}
                </Badge>
              )}
              {info.lowStockQty !== null && (
                <Badge tone="warning">
                  {t("store.ext.bio.lowStock", { count: info.lowStockQty })}
                </Badge>
              )}
            </div>
            <button
              type="button"
              aria-label={t("common.copy")}
              onClick={() => void handleCopyItemLink()}
              className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-border bg-card/90 text-foreground hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Share2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {mediaList.length > 1 && (
          <div className="no-scrollbar flex gap-2 overflow-x-auto border-t border-border bg-muted/20 p-3">
            {mediaList.map((m, idx) => (
              <button
                key={m.media_id || idx}
                type="button"
                aria-label={`${product.title} image ${idx + 1}`}
                aria-current={idx === activeImageIdx ? "true" : undefined}
                onClick={() => setActiveImageIdx(idx)}
                className={cn(
                  "h-14 w-14 shrink-0 cursor-pointer overflow-hidden rounded-xl border-2 bg-card transition-colors",
                  idx === activeImageIdx ? "border-primary" : "border-border opacity-75 hover:opacity-100",
                )}
              >
                <img
                  src={resolveCdnImageUrl(m.url)}
                  alt=""
                  className="h-full w-full object-cover"
                />
              </button>
            ))}
          </div>
        )}

        {/* Item Info & Variant Selector */}
        <div className="space-y-4 p-4 sm:p-5">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h1 className="text-lg font-bold tracking-tight text-foreground sm:text-xl">
                {product.title}
              </h1>
              {qtyInCart > 0 && (
                <Badge tone="primary">{t("store.nav.cart", { count: qtyInCart })}</Badge>
              )}
            </div>
            <div className="flex flex-wrap items-baseline gap-2 tabular-nums">
              <span className="text-xl font-bold text-foreground">
                {formatMoney(unitPrice, product.currency)}
              </span>
              {onSale && (
                <span className="text-sm text-muted-foreground line-through">
                  {formatMoney(compareAt!, product.currency)}
                </span>
              )}
              {product.category && (
                <span className="text-xs text-muted-foreground">· {product.category}</span>
              )}
            </div>
            {(product.summary || product.description) && (
              <p className="text-sm leading-relaxed text-muted-foreground">
                {product.summary || product.description}
              </p>
            )}
          </div>

          {variants.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-foreground">
                {t("store.ext.product.selectOptions")}
              </div>
              <div
                className="grid grid-cols-1 gap-2 sm:grid-cols-2"
                role="radiogroup"
                aria-label={t("store.ext.product.selectOptions")}
              >
                {variants.map((variant) => {
                  const selected = variant.variant_id === selectedVariant?.variant_id;
                  const varQty = cartQtyByVariant.get(variant.variant_id) ?? 0;
                  const optionSummary = Object.entries(variant.options ?? {})
                    .map(([k, v]) => `${k}: ${v}`)
                    .join(" · ");
                  return (
                    <button
                      key={variant.variant_id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => handleSelectVariant(variant.variant_id)}
                      className={cn(
                        "flex min-h-12 cursor-pointer items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        selected
                          ? "border-primary bg-accent/35 text-foreground"
                          : "border-border bg-background text-foreground hover:border-primary/40",
                      )}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-semibold">
                          {selected && (
                            <Check className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                          )}
                          <span className="truncate">{variant.title}</span>
                          {varQty > 0 && (
                            <span className="inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold tabular-nums text-primary-foreground">
                              ×{varQty}
                            </span>
                          )}
                        </div>
                        {optionSummary && (
                          <div className="truncate text-[11px] text-muted-foreground">
                            {optionSummary}
                          </div>
                        )}
                      </div>
                      <span className="shrink-0 text-xs font-bold tabular-nums">
                        {formatMoney(variant.price_cents, product.currency)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Quantity Stepper */}
          <div className="flex items-center justify-between rounded-xl border border-border bg-muted/25 px-3.5 py-2.5">
            <span className="text-xs font-semibold text-foreground">
              {t("store.product.quantity")}
            </span>
            <div className="inline-flex items-center rounded-xl border border-border bg-card">
              <button
                type="button"
                disabled={quantity <= 1 || busy}
                aria-label={`${t("store.product.decreaseQty")}: ${product.title}`}
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-s-xl text-foreground hover:bg-muted disabled:opacity-40"
              >
                <Minus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <span className="w-9 text-center text-xs font-bold tabular-nums text-foreground">
                {quantity}
              </span>
              <button
                type="button"
                disabled={quantity >= maxSelectableQty || busy}
                aria-label={`${t("store.product.increaseQty")}: ${product.title}`}
                onClick={() => setQuantity((q) => Math.min(maxSelectableQty, q + 1))}
                className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-e-xl text-foreground hover:bg-muted disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {selectedVariantQtyInCart > 0 && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-primary/40 bg-accent/20 px-3.5 py-2 text-xs">
              <span className="font-semibold text-foreground tabular-nums">
                {t("store.ext.bio.selectedInBag", { count: selectedVariantQtyInCart })}
              </span>
              <Link
                to={ROUTES.storeBioBag(slug)}
                className="font-bold text-primary hover:underline"
              >
                {t("store.cart.drawerTitle")} →
              </Link>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              {t("store.cart.secureNote")}
            </span>
            <Link
              to={ROUTES.storeProductDetail(slug, product.slug || product.product_id)}
              className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
            >
              <span>{t("store.ext.bio.viewFullDetails")}</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {/* More from Bio Shop */}
      {relatedItems.length > 0 && (
        <section className="space-y-2.5" aria-label={t("store.ext.bio.moreFromBio")}>
          <h2 className="text-sm font-bold text-foreground">
            {t("store.ext.bio.moreFromBio")}
          </h2>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {relatedItems.map((item) => {
              const thumb = item.media?.[0]?.url ? resolveCdnImageUrl(item.media[0].url) : "";
              const pres = getBioProductPresentation(item);
              return (
                <Link
                  key={item.product_id}
                  to={ROUTES.storeBioItem(slug, item.slug || item.product_id)}
                  className="flex flex-col overflow-hidden rounded-xl border border-border bg-card transition-colors hover:border-primary/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <div className="flex aspect-square items-center justify-center bg-muted/35">
                    {thumb ? (
                      <img src={thumb} alt={item.title} loading="lazy" className="h-full w-full object-cover" />
                    ) : (
                      <BioCategoryGlyph kind={pres.iconKind} className="h-7 w-7 text-primary/75" />
                    )}
                  </div>
                  <div className="p-2 space-y-0.5">
                    <div className="truncate text-xs font-semibold text-foreground">{item.title}</div>
                    <div className="text-[11px] font-bold tabular-nums text-muted-foreground">
                      {formatMoney(item.price_cents, item.currency)}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Sticky Native-App Purchase Bar */}
      <div className="fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-30 px-3">
        <div className="mx-auto grid w-full max-w-2xl grid-cols-2 gap-2 rounded-2xl border border-border bg-card/95 p-2.5 shadow-lg backdrop-blur">
          <Button
            type="button"
            variant="outline"
            disabled={info.outOfStock || busy}
            loading={submitMode === "add"}
            className="min-h-11 w-full bg-background"
            onClick={() => void handleAction(false)}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {info.outOfStock ? t("store.ext.product.outOfStock") : t("store.home.addToCart")}
          </Button>
          <Button
            type="button"
            disabled={info.outOfStock || busy}
            loading={submitMode === "buy"}
            className="min-h-11 w-full"
            onClick={() => void handleAction(true)}
          >
            <span className="truncate tabular-nums">
              {t("store.ext.bio.buyNow")} · {formatMoney(unitPrice * quantity, product.currency)}
            </span>
            <ArrowRight className="h-4 w-4 shrink-0 rtl:rotate-180" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
}
