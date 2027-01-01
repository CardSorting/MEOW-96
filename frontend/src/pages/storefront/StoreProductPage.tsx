// [LAYER: UI]
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Flag,
  Minus,
  Plus,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Truck,
  Zap,
} from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { resolveCdnImageUrl } from "@/lib/cdn";
import { getPublicMediaCatalog, type MediaRecord } from "@/api/media";
import {
  addToStoreCart,
  getProductRecommendations,
  getStoreProductDetail,
} from "@/api/storefront";
import { Badge } from "@/components/ui/Badge";

const MediaPlayer = lazy(() =>
  import("@/components/MediaPlayer").then((m) => ({ default: m.MediaPlayer })),
);
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { ErrorState, LoadingState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useStorefront } from "@/layouts/StorefrontLayout";
import { usePageSeo } from "@/lib/seo";
import { ROUTES } from "@/lib/routes";
import type { CmsProductRecord } from "@/types/galx";
import { STICKY_MOBILE_ACTION_BAR_CLASS } from "@/components/storefront/storefrontMobileHelpers";
import { StoreProductRecommendationsSection } from "./StoreProductRecommendationsSection";
import { StoreProductTrustSections } from "./StoreProductTrustSections";

export function StoreProductPage() {
  const { productId = "" } = useParams<{ productId: string }>();
  const navigate = useNavigate();
  const { slug, branding, catalog, mediaCatalog, setCartDirect, openCartDrawer, openReportModal } = useStorefront();
  const { toast } = useToast();
  const { t, formatMoney } = useI18n();

  const initialSeedProduct = useMemo(
    () => catalog.find((p) => p.product_id === productId || p.slug === productId) ?? null,
    [catalog, productId],
  );
  const [product, setProduct] = useState<CmsProductRecord | null>(() => initialSeedProduct);
  const [recs, setRecs] = useState<CmsProductRecord[]>([]);
  const [mediaItems, setMediaItems] = useState<MediaRecord[]>([]);
  const [unlockedMediaIds, setUnlockedMediaIds] = useState<Set<string>>(new Set());
  const [selectedMediaIdx, setSelectedMediaIdx] = useState(0);
  const [variantId, setVariantId] = useState<string>(
    () => initialSeedProduct?.variants?.[0]?.variant_id ?? "",
  );
  const [qty, setQty] = useState(1);
  const [descExpanded, setDescExpanded] = useState(false);
  const [loading, setLoading] = useState(() => !initialSeedProduct);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [buyingNow, setBuyingNow] = useState(false);

  usePageSeo(
    product
      ? {
          title: `${product.title} — ${branding.storeName || slug} | GALX`,
          description:
            product.summary ||
            product.description ||
            `Buy ${product.title} from ${branding.storeName || slug} on GALX.`,
          ogType: "product",
          image: product.media?.[0]?.url
            ? resolveCdnImageUrl(product.media[0].url)
            : undefined,
          priceAmount: (product.price_cents / 100).toFixed(2),
          priceCurrency: (product.currency || "USD").toUpperCase(),
          keywords: product.tags,
          jsonLd: {
            "@type": "Product",
            name: product.title,
            description: product.summary || product.description || undefined,
            sku: product.sku || undefined,
            category: product.category || undefined,
            brand: { "@type": "Brand", name: branding.storeName || slug },
            image: product.media?.[0]?.url
              ? resolveCdnImageUrl(product.media[0].url)
              : undefined,
            offers: {
              "@type": "Offer",
              price: (product.price_cents / 100).toFixed(2),
              priceCurrency: (product.currency || "USD").toUpperCase(),
              availability:
                product.active === false
                  ? "https://schema.org/OutOfStock"
                  : "https://schema.org/InStock",
            },
          },
        }
      : null,
  );

  const variantRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const catalogRef = useRef(catalog);
  catalogRef.current = catalog;

  useEffect(() => {
    let active = true;
    if (mediaCatalog) {
      if (mediaCatalog.enabled) {
        setMediaItems(mediaCatalog.media ?? []);
        setUnlockedMediaIds(new Set(mediaCatalog.unlockedMediaIds ?? []));
      } else {
        setMediaItems([]);
        setUnlockedMediaIds(new Set());
      }
      return;
    }
    if (branding.mediaEnabled !== true || !slug) {
      setMediaItems([]);
      setUnlockedMediaIds(new Set());
      return;
    }
    getPublicMediaCatalog(slug)
      .then((res) => {
        if (!active) return;
        if (res.enabled) {
          setMediaItems(res.media ?? []);
          setUnlockedMediaIds(new Set(res.unlockedMediaIds ?? []));
        } else {
          setMediaItems([]);
          setUnlockedMediaIds(new Set());
        }
      })
      .catch(() => {
        if (!active) return;
        setMediaItems([]);
        setUnlockedMediaIds(new Set());
      });
    return () => {
      active = false;
    };
  }, [slug, mediaCatalog, branding.mediaEnabled]);

  const load = useCallback(async (signal?: AbortSignal) => {
    const seeded =
      catalogRef.current.find((p) => p.product_id === productId || p.slug === productId) ?? null;
    if (seeded) {
      setProduct(seeded);
      setVariantId((prev) =>
        seeded.variants?.some((v) => v.variant_id === prev)
          ? prev
          : seeded.variants?.[0]?.variant_id ?? "",
      );
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    setSelectedMediaIdx(0);
    setDescExpanded(false);
    setQty(1);

    // Decouple below-the-fold recommendations so they never block above-the-fold product paint.
    const recPromise = getProductRecommendations(slug, productId, signal).catch(() => []);

    try {
      const detail = await getStoreProductDetail(slug, productId, signal).catch((err) => {
        if (signal?.aborted) throw err;
        const fallback = catalogRef.current.find(
          (p) => p.product_id === productId || p.slug === productId,
        );
        if (!fallback) throw new Error("Product not found");
        return fallback;
      });
      if (signal?.aborted) return;
      setProduct(detail);
      setVariantId((prev) =>
        detail.variants?.some((v) => v.variant_id === prev)
          ? prev
          : detail.variants?.[0]?.variant_id ?? "",
      );
      setLoading(false);

      const recList = await recPromise;
      if (signal?.aborted) return;
      const catalogById = new Map(catalogRef.current.map((p) => [p.product_id, p]));
      const enrichedRecs = recList.map((r) => {
        const full = catalogById.get(r.product_id);
        if (!full) return r;
        return {
          ...r,
          ...full,
          available_qty: r.available_qty ?? full.available_qty,
        };
      });
      const fallbackRecs =
        enrichedRecs.length > 0
          ? enrichedRecs
          : [
              ...catalogRef.current.filter(
                (p) => p.product_id !== detail.product_id && p.category === detail.category,
              ),
              ...catalogRef.current.filter(
                (p) => p.product_id !== detail.product_id && p.category !== detail.category,
              ),
            ].slice(0, 4);
      setRecs(fallbackRecs);
    } catch (err) {
      if (signal?.aborted) return;
      setError(err instanceof Error ? err.message : "Product not found");
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, [slug, productId]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function handleAdd(goToCheckout = false) {
    if (!product) return;
    if (goToCheckout) setBuyingNow(true);
    else setAdding(true);
    try {
      const nextCart = await addToStoreCart(slug, {
        product_id: product.product_id,
        variant_id: variantId || null,
        quantity: Math.max(1, qty),
      });
      setCartDirect(nextCart);
      if (goToCheckout) {
        navigate(ROUTES.storeCheckout(slug));
      } else {
        openCartDrawer();
      }
    } catch (err) {
      const raw = err instanceof Error ? err.message : t("common.errorTitle");
      let friendly = raw.replace(/^(?:bad request|conflict|forbidden):\s*/i, "").trim();
      const availMatch = /available\s+(\d+)/i.exec(raw);
      if (/insufficient available inventory/i.test(raw)) {
        const avail = availMatch ? Number.parseInt(availMatch[1], 10) : product.available_qty;
        friendly =
          typeof avail === "number" && avail > 0
            ? `Only ${avail} left in stock. Lower your quantity and try again.`
            : "This item is currently out of stock.";
      }
      toast({
        kind: "error",
        title: t("store.home.addError"),
        description: friendly || t("common.errorTitle"),
      });
    } finally {
      setAdding(false);
      setBuyingNow(false);
    }
  }

  if (loading) return <LoadingState label={t("store.product.loading")} />;
  if (error || !product) {
    return (
      <ErrorState
        message={error || t("store.product.notFound")}
        onRetry={() => void load()}
        secondaryAction={
          <Link
            to={ROUTES.storeProducts(slug)}
            className="inline-flex h-8 items-center rounded-lg border border-border bg-background px-3 text-xs font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {t("store.cart.browseCatalog")}
          </Link>
        }
      />
    );
  }

  const selectedVariant = product.variants?.find((v) => v.variant_id === variantId);
  const activePrice = selectedVariant?.price_cents ?? product.price_cents;
  const compareAtPrice =
    selectedVariant?.compare_at_price_cents ?? product.compare_at_price_cents;
  const isOutOfStock = product.available_qty !== undefined && product.available_qty <= 0;
  const maxPurchasableQty =
    typeof product.available_qty === "number" && product.available_qty > 0
      ? product.available_qty
      : undefined;
  const savingsPct =
    compareAtPrice && compareAtPrice > activePrice
      ? Math.round(((compareAtPrice - activePrice) / compareAtPrice) * 100)
      : 0;
  const media = product.media ?? [];
  const activeMedia = media[selectedMediaIdx] ?? media[0];
  const fullDescription =
    product.description && product.description !== product.summary
      ? product.description
      : "";
  const isLongDesc = fullDescription.length > 260;
  const categoryName = product.category?.trim() ?? "";

  return (
    <div className="space-y-12">
      <nav aria-label={t("store.nav.breadcrumbAria")}>
        <ol className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <li className="inline-flex items-center gap-1.5">
            <Link
              to={ROUTES.storeRoot(slug)}
              className="rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {branding.storeName || slug}
            </Link>
          </li>
          <li className="inline-flex items-center gap-1.5">
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            <Link
              to={
                categoryName
                  ? ROUTES.storeCollections(slug, categoryName)
                  : ROUTES.storeProducts(slug)
              }
              className="rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {categoryName || t("store.catalog.allProducts")}
            </Link>
          </li>
          <li className="inline-flex items-center gap-1.5">
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="font-medium text-foreground" aria-current="page">
              {product.title}
            </span>
          </li>
        </ol>
      </nav>

      {/* Responsive Grid: Gallery + Sticky Buy Box first in DOM (so mobile Buy Box & h1 precede H2 sections), positioned side-by-side on desktop */}
      <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
        {/* Media Showcase */}
        <div className="lg:col-span-7 lg:col-start-1 lg:row-start-1">
          <div className="flex flex-col-reverse gap-3 sm:flex-row">
            {media.length > 1 && (
              <div
                className="flex gap-2 overflow-x-auto sm:w-20 sm:flex-col"
                role="group"
                aria-label={t("store.ext.product.thumbnailsAria")}
              >
                {media.map((m, idx) => (
                  <button
                    key={m.media_id || m.url}
                    type="button"
                    aria-label={t("store.ext.product.viewImage", { index: idx + 1, total: media.length })}
                    aria-pressed={idx === selectedMediaIdx}
                    onClick={() => setSelectedMediaIdx(idx)}
                    className={`h-16 w-16 shrink-0 overflow-hidden rounded-lg border-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-20 sm:w-20 cursor-pointer ${
                      idx === selectedMediaIdx
                        ? "border-primary"
                        : "border-border opacity-75 hover:opacity-100"
                    }`}
                  >
                    <img
                      src={resolveCdnImageUrl(m.url)}
                      alt={m.alt_text || `${product.title} view ${idx + 1}`}
                      className="h-full w-full object-contain p-1"
                    />
                  </button>
                ))}
              </div>
            )}

            <div className="flex aspect-4/3 max-h-[540px] flex-1 items-center justify-center overflow-hidden rounded-2xl border border-border bg-muted/30 p-3">
              {activeMedia?.url ? (
                <img
                  src={resolveCdnImageUrl(activeMedia.url)}
                  alt={activeMedia.alt_text || product.title}
                  className="max-h-full max-w-full rounded-lg object-contain"
                />
              ) : (
                <ShoppingBag
                  className="h-16 w-16 text-muted-foreground opacity-25"
                  aria-hidden="true"
                />
              )}
            </div>
          </div>
        </div>

        {/* Sticky Purchase Panel — placed directly after gallery in DOM so Mobile Buy Box + H1 render before H2 sections */}
        <div className="lg:sticky lg:top-24 lg:col-span-5 lg:col-start-8 lg:row-start-1 lg:row-span-4">
          <Card>
            <CardBody className="space-y-5">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <Link
                    to={ROUTES.storeRoot(slug)}
                    className="font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {branding.storeName || slug}
                  </Link>
                  <Badge
                    tone={
                      product.available_qty !== undefined && product.available_qty <= 0
                        ? "destructive"
                        : "success"
                    }
                  >
                    {product.available_qty !== undefined && product.available_qty <= 0
                      ? t("store.ext.product.outOfStock")
                      : product.available_qty !== undefined && product.available_qty <= 5
                        ? t("store.ext.product.onlyLeft", { count: product.available_qty })
                        : t("store.ext.product.inStock")}
                  </Badge>
                </div>

                <div className="flex flex-wrap items-baseline gap-2.5 pt-1">
                  <span className="text-3xl font-bold tracking-tight text-foreground">
                    {formatMoney(activePrice, product.currency)}
                  </span>
                  {compareAtPrice && compareAtPrice > activePrice && (
                    <>
                      <span className="text-sm text-muted-foreground line-through">
                        {formatMoney(compareAtPrice, product.currency)}
                      </span>
                      {savingsPct > 0 && <Badge tone="success">{t("store.ext.product.savePct", { pct: savingsPct })}</Badge>}
                    </>
                  )}
                </div>

                <h1 className="text-xl font-semibold leading-snug text-foreground">
                  {product.title}
                </h1>
                {product.tags && product.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1" aria-label={t("store.ext.catalog.topics")}>
                    {product.tags.map((tag) => (
                      <Link
                        key={tag}
                        to={`${ROUTES.storeProducts(slug)}?tag=${encodeURIComponent(tag)}`}
                        className="rounded-full border border-border bg-muted/40 px-2.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        #{tag}
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              {product.variants && product.variants.length > 0 && (
                <div className="space-y-2.5 border-t border-border pt-4">
                  <div id="variant-group-label" className="text-xs font-semibold text-foreground">
                    {t("store.product.options")}
                  </div>
                  <div
                    role="radiogroup"
                    aria-labelledby="variant-group-label"
                    className="flex flex-wrap gap-2"
                  >
                    {product.variants.map((v, idx) => {
                      const variantsList = product.variants ?? [];
                      const isSelected = variantId === v.variant_id;
                      return (
                        <button
                          key={v.variant_id}
                          ref={(el) => {
                            variantRefs.current[idx] = el;
                          }}
                          type="button"
                          role="radio"
                          tabIndex={isSelected || (!variantId && idx === 0) ? 0 : -1}
                          aria-checked={isSelected}
                          onClick={() => setVariantId(v.variant_id)}
                          onKeyDown={(e) => {
                            if (variantsList.length === 0) return;
                            let nextIdx = idx;
                            if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                              nextIdx = (idx + 1) % variantsList.length;
                            } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                              nextIdx = (idx - 1 + variantsList.length) % variantsList.length;
                            } else {
                              return;
                            }
                            e.preventDefault();
                            const target = variantsList[nextIdx];
                            if (target) {
                              setVariantId(target.variant_id);
                              variantRefs.current[nextIdx]?.focus();
                            }
                          }}
                          className={`rounded-lg border px-3.5 py-2 text-xs font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                            isSelected
                              ? "border-primary bg-accent text-accent-foreground"
                              : "border-border bg-background hover:bg-muted/60"
                          }`}
                        >
                          {v.title}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-4 border-t border-border pt-4">
                <div className="flex items-center justify-between">
                  <label htmlFor="prod-qty" className="text-xs font-semibold text-foreground">
                    {t("store.product.quantity")}
                  </label>
                  <div className="inline-flex items-center rounded-lg border border-input bg-background">
                    <button
                      type="button"
                      aria-label={t("store.product.decreaseQty")}
                      disabled={isOutOfStock || qty <= 1}
                      onClick={() => setQty((q) => Math.max(1, q - 1))}
                      className="flex h-9 w-9 items-center justify-center text-muted-foreground hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                    >
                      <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <input
                      id="prod-qty"
                      name="quantity"
                      type="number"
                      min={1}
                      max={maxPurchasableQty}
                      disabled={isOutOfStock}
                      value={maxPurchasableQty !== undefined ? Math.min(qty, maxPurchasableQty) : qty}
                      onChange={(e) => {
                        const parsed = Math.max(1, Number.parseInt(e.target.value || "1", 10) || 1);
                        setQty(
                          maxPurchasableQty !== undefined
                            ? Math.min(parsed, maxPurchasableQty)
                            : parsed,
                        );
                      }}
                      className="h-9 w-12 border-x border-input bg-transparent text-center text-base font-medium disabled:opacity-40 sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                    />
                    <button
                      type="button"
                      aria-label={t("store.product.increaseQty")}
                      disabled={
                        isOutOfStock ||
                        (maxPurchasableQty !== undefined && qty >= maxPurchasableQty)
                      }
                      onClick={() =>
                        setQty((q) =>
                          maxPurchasableQty !== undefined
                            ? Math.min(maxPurchasableQty, q + 1)
                            : q + 1,
                        )
                      }
                      className="flex h-9 w-9 items-center justify-center text-muted-foreground hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <Button
                    size="lg"
                    className="w-full"
                    loading={adding}
                    disabled={isOutOfStock || buyingNow}
                    onClick={() => void handleAdd(false)}
                  >
                    {isOutOfStock ? t("store.ext.product.outOfStock") : t("store.product.addToCart")}
                  </Button>
                  {!isOutOfStock && (
                    <Button
                      size="lg"
                      variant="outline"
                      className="w-full"
                      loading={buyingNow}
                      disabled={adding}
                      onClick={() => void handleAdd(true)}
                    >
                      <Zap className="h-4 w-4 text-primary" aria-hidden="true" />
                      {t("store.ext.apps.buyNow")}
                    </Button>
                  )}
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-border bg-muted/40 p-3.5 text-xs">
                <div className="flex items-start gap-2.5 text-muted-foreground">
                  <Truck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  <span>{t("store.product.trackedShipping")}</span>
                </div>
                <div className="flex items-start gap-2.5 text-muted-foreground">
                  <RotateCcw className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  <span>
                    <strong className="font-medium text-foreground">{t("store.product.thirtyDayReturns")}</strong>{" "}
                    <Link
                      to={ROUTES.storePage(slug, "returns")}
                      className="underline underline-offset-2 hover:text-foreground"
                    >
                      {t("store.footer.purchaseReturns")}
                    </Link>
                  </span>
                </div>
                <div className="flex items-start gap-2.5 text-muted-foreground">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  <span>{t("store.ext.product.purchaseProtection", { storeName: branding.storeName || slug })}</span>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-border pt-3 text-[11px] text-muted-foreground">
                <Link
                  to={ROUTES.storePage(slug, "copyright")}
                  className="underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {t("store.footer.copyrightDmca")}
                </Link>
                <button
                  type="button"
                  onClick={() =>
                    openReportModal({
                      targetKind: "product",
                      targetId: product.product_id,
                      targetLabel: product.title,
                    })
                  }
                  className="inline-flex cursor-pointer items-center gap-1 font-medium text-muted-foreground hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Flag className="h-3 w-3" aria-hidden="true" />
                  {t("store.product.reportListing")}
                </button>
              </div>
            </CardBody>
          </Card>
        </div>

        {/* Left Column Details: Audio/Video, Description, Reviews, Policies */}
        <div className="space-y-10 lg:col-span-7 lg:col-start-1">
          {mediaItems.some((m) => m.productId === product.product_id) && (
            <section className="space-y-4 border-t border-border pt-6" aria-label={t("store.product.includedMedia")}>
              <h2 className="text-lg font-semibold tracking-tight text-foreground">
                {t("store.product.includedMedia")}
              </h2>
              <div className="space-y-4">
                {mediaItems
                  .filter((m) => m.productId === product.product_id)
                  .map((m) => (
                    <Suspense
                      key={m.mediaId}
                      fallback={<div className="h-14 animate-pulse rounded-xl bg-muted/50" />}
                    >
                      <MediaPlayer
                        slug={slug}
                        mediaId={m.mediaId}
                        kind={m.kind}
                        title={m.title}
                        artist={m.artist}
                        coverUrl={m.coverUrl}
                        posterUrl={m.posterCdnPath}
                        previewUrl={m.previewCdnPath}
                        durationSecs={m.durationSecs}
                        previewDurationSecs={m.previewDurationSecs}
                        waveformPeaks={m.waveformPeaks}
                        unlocked={m.isFree || unlockedMediaIds.has(m.mediaId)}
                        allowDownload={m.allowDownload}
                        priceLabel={formatMoney(product.price_cents, product.currency)}
                        onRequestUnlock={() => void handleAdd()}
                      />
                    </Suspense>
                  ))}
              </div>
            </section>
          )}

          <section className="space-y-5 border-t border-border pt-8" aria-labelledby="prod-desc-heading">
            <h2 id="prod-desc-heading" className="text-lg font-semibold tracking-tight text-foreground">
              {t("store.ext.product.aboutItem")}
            </h2>

            <Card>
              <CardBody className="space-y-4">
                {product.summary && (
                  <p className="text-sm font-medium leading-relaxed text-foreground">
                    {product.summary}
                  </p>
                )}

                {fullDescription && (
                  <div className="space-y-2">
                    <p
                      className={`whitespace-pre-line text-sm leading-relaxed text-muted-foreground ${
                        isLongDesc && !descExpanded ? "line-clamp-4" : ""
                      }`}
                    >
                      {fullDescription}
                    </p>
                    {isLongDesc && (
                      <button
                        type="button"
                        aria-expanded={descExpanded}
                        onClick={() => setDescExpanded((v) => !v)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                      >
                        {descExpanded ? (
                          <>
                            {t("store.product.showLess")} <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                          </>
                        ) : (
                          <>
                            {t("store.product.readMore")} <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                          </>
                        )}
                      </button>
                    )}
                  </div>
                )}

                {product.tags && product.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1" aria-label={t("store.ext.catalog.topics")}>
                    {product.tags.map((tag) => (
                      <Badge key={tag}>{tag}</Badge>
                    ))}
                  </div>
                )}

                <dl className="divide-y divide-border border-t border-border pt-2 text-xs">
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="text-muted-foreground">{t("store.ext.product.skuLabel")}</dt>
                    <dd className="font-mono font-medium text-foreground">
                      {selectedVariant?.sku || product.sku}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="text-muted-foreground">{t("store.ext.product.collectionLabel")}</dt>
                    <dd className="font-medium text-foreground">
                      <Link
                        to={
                          categoryName
                            ? ROUTES.storeCollections(slug, categoryName)
                            : ROUTES.storeProducts(slug)
                        }
                        className="hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {categoryName || t("store.catalog.allProducts")}
                      </Link>
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-2.5">
                    <dt className="text-muted-foreground">{t("store.ext.product.currencyLabel")}</dt>
                    <dd className="font-medium text-foreground">{product.currency || "USD"}</dd>
                  </div>
                </dl>
              </CardBody>
            </Card>
          </section>

          <StoreProductTrustSections
            slug={slug}
            storeName={branding.storeName || slug}
            productTitle={product.title}
          />
        </div>
      </div>

      <StoreProductRecommendationsSection slug={slug} storeName={branding.storeName || slug} recs={recs} />

      {!isOutOfStock && (
        <div role="region" aria-label={t("store.ext.apps.buyNow")} className={STICKY_MOBILE_ACTION_BAR_CLASS}>
          <div className="min-w-0">
            <div className="truncate text-xs font-medium text-muted-foreground">{product.title}</div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-base font-bold text-foreground">{formatMoney(activePrice, product.currency)}</span>
              {compareAtPrice && compareAtPrice > activePrice && (
                <span className="text-[11px] text-muted-foreground line-through">{formatMoney(compareAtPrice, product.currency)}</span>
              )}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Button size="md" variant="outline" loading={buyingNow} disabled={adding} onClick={() => void handleAdd(true)} className="min-h-[44px] px-3">{t("store.ext.apps.buyNow")}</Button>
            <Button size="md" loading={adding} disabled={buyingNow} onClick={() => void handleAdd(false)} className="min-h-[44px] shrink-0">
              {t("store.product.addToCart")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
