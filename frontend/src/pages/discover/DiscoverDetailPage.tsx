// [LAYER: UI]
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft, ArrowRight, Bookmark, Check, ChevronRight, ExternalLink,
  FolderOpen, Play, ShieldCheck, Sparkles, Star, Store, Truck,
} from "lucide-react";
import {
  fetchPublicDiscoverApp, fetchPublicDiscoverProduct, fetchPublicDiscoverStore,
  type ProductDetailResponse, type StoreDetailResponse,
} from "@/api/discover";
const ClientMicroAppSandbox = lazy(() =>
  import("@/components/ClientMicroAppSandbox").then((m) => ({ default: m.ClientMicroAppSandbox })),
);
import { FloatingPreferencesBubble } from "@/components/ui/FloatingPreferencesBubble";
import { useI18n } from "@/i18n/context";
import { cn } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import { buildDiscoverDetailSeo, NOT_FOUND_SEO_META, usePageSeo } from "@/lib/seo";
import {
  buildAttributedSignupUrl,
  trackSeoConversionClick,
} from "@/lib/seo-attribution";
import { DiscoverDetailRelatedSections } from "./DiscoverDetailRelatedSections";
import { recordTagAffinity } from "./discoverStorage";
import { DiscoverFooter } from "./DiscoverFooter";
import { DiscoverHeader } from "./DiscoverHeader";
import { getCategoryLabel } from "./discoverCategories";
import { getFormatLabel, type DiscoverStore } from "./discoverData";
import {
  computeRatingHistogram, loadSavedIds, recordRecentlyViewed, toggleSavedId,
} from "./discoverStorage";
import { getMicroAppGenreLabel, type DiscoverMicroApp } from "./microAppsData";

export function DiscoverDetailPage({
  kind,
}: {
  kind: "product" | "store" | "app";
}) {
  const { t, formatMoney, formatNumber } = useI18n();
  const { productId, storeSlug, appId } = useParams<{
    productId?: string;
    storeSlug?: string;
    appId?: string;
  }>();
  const [searchParams] = useSearchParams();
  const requestedStore = searchParams.get("store")?.trim() || undefined;
  const [savedIds, setSavedIds] = useState<Record<string, boolean>>(() => loadSavedIds());
  const savedCount = Object.keys(savedIds).length;
  const [remoteStoreData, setRemoteStoreData] = useState<StoreDetailResponse | null>(null);
  const [remoteProductData, setRemoteProductData] = useState<ProductDetailResponse | null>(null);
  const [remoteApp, setRemoteApp] = useState<DiscoverMicroApp | null>(null);
  const [remoteLoading, setRemoteLoading] = useState(true);
  const [activeStoreCollection, setActiveStoreCollection] = useState<string>("all");

  useEffect(() => {
    const controller = new AbortController();
    setRemoteStoreData(null);
    setRemoteProductData(null);
    setRemoteApp(null);
    setActiveStoreCollection("all");
    let req: Promise<void> | null = null;
    if (kind === "store" && storeSlug) {
      setRemoteLoading(true);
      req = fetchPublicDiscoverStore(storeSlug, controller.signal)
        .then((res) => {
          if (!controller.signal.aborted) setRemoteStoreData(res);
        })
        .catch(() => undefined);
    } else if (kind === "product" && productId) {
      setRemoteLoading(true);
      req = fetchPublicDiscoverProduct(productId, controller.signal, requestedStore)
        .then((res) => {
          if (!controller.signal.aborted) setRemoteProductData(res);
        })
        .catch(() => undefined);
    } else if (kind === "app" && appId) {
      setRemoteLoading(true);
      req = fetchPublicDiscoverApp(appId, controller.signal)
        .then((res) => {
          if (!controller.signal.aborted) setRemoteApp(res);
        })
        .catch(() => undefined);
    } else {
      setRemoteLoading(false);
    }
    req?.finally(() => {
      if (!controller.signal.aborted) setRemoteLoading(false);
    });
    return () => controller.abort();
  }, [kind, storeSlug, productId, appId, requestedStore]);

  const resolvedStore = useMemo<DiscoverStore | undefined>(() => {
    if (kind !== "store" || !storeSlug) return undefined;
    return remoteStoreData?.store;
  }, [kind, remoteStoreData, storeSlug]);

  const product = useMemo(
    () => (kind === "product" ? remoteProductData?.product : undefined),
    [kind, remoteProductData],
  );

  const microApp = useMemo(
    () => (kind === "app" ? remoteApp ?? undefined : undefined),
    [kind, remoteApp],
  );

  const missing =
    (kind === "product" && !product) ||
    (kind === "store" && !resolvedStore) ||
    (kind === "app" && !microApp);

  usePageSeo(
    useMemo(() => {
      if (!remoteLoading && missing) return NOT_FOUND_SEO_META;
      return buildDiscoverDetailSeo({ kind, store: resolvedStore, product, microApp });
    }, [kind, microApp, missing, product, remoteLoading, resolvedStore]),
  );

  const backRoute =
    kind === "app"
      ? ROUTES.discoverApps
      : kind === "store"
        ? ROUTES.discoverStores
        : ROUTES.discover;
  const sectionLabel =
    kind === "app"
      ? t("discover.microApps")
      : kind === "store"
        ? t("discover.stores")
        : t("console.nav.products");

  const activeTitle =
    kind === "product"
      ? product?.title
      : kind === "store"
        ? resolvedStore?.name
        : microApp?.title;

  useEffect(() => {
    if (kind === "product" && product) {
      if (product.tags.length > 0) recordTagAffinity(product.tags, 1);
      recordRecentlyViewed({
        kind: "product",
        id: product.id,
        title: product.title,
        subtitle: product.storeName,
        coverImage: product.coverImage,
        to: ROUTES.discoverProductDetail(product.id, product.storeSlug),
      });
    } else if (kind === "store" && resolvedStore) {
      recordRecentlyViewed({
        kind: "store",
        id: resolvedStore.slug,
        title: resolvedStore.name,
        subtitle: resolvedStore.location,
        coverImage: resolvedStore.coverImage,
        to: ROUTES.discoverStoreDetail(resolvedStore.slug),
      });
    } else if (kind === "app" && microApp) {
      recordRecentlyViewed({
        kind: "app",
        id: microApp.id,
        title: microApp.title,
        subtitle: microApp.runtimeLabel,
        coverImage: microApp.coverImage,
        to: ROUTES.discoverAppDetail(microApp.id),
      });
    }
  }, [kind, microApp, product, resolvedStore]);

  const allStoreProducts = useMemo(() => {
    if (kind === "store" && resolvedStore) {
      return remoteStoreData?.products ?? [];
    }
    if (kind === "product" && product) {
      const related = remoteProductData?.relatedProducts ?? [];
      const siblings = remoteProductData?.storeProducts ?? [];
      const seen = new Set<string>([`${product.storeSlug}:${product.id}`]);
      const out = [];
      for (const item of [...related, ...siblings]) {
        const key = `${item.storeSlug}:${item.id}`;
        if (!seen.has(key)) {
          seen.add(key);
          out.push(item);
        }
      }
      return out.slice(0, 6);
    }
    return [];
  }, [kind, product, remoteProductData, remoteStoreData, resolvedStore]);

  const studioProducts = useMemo(() => {
    if (kind === "store" && activeStoreCollection !== "all") {
      return allStoreProducts.filter((p) => p.collectionSlug === activeStoreCollection);
    }
    return allStoreProducts;
  }, [activeStoreCollection, allStoreProducts, kind]);

  const storeCollectionTabs = useMemo(() => {
    if (kind !== "store" || !resolvedStore) return [];
    if (resolvedStore.collections && resolvedStore.collections.length > 0) {
      return resolvedStore.collections;
    }
    const groups = new Map<string, { slug: string; name: string; productCount: number }>();
    for (const p of allStoreProducts) {
      if (!p.collectionSlug || !p.collection) continue;
      const cur = groups.get(p.collectionSlug);
      groups.set(p.collectionSlug, {
        slug: p.collectionSlug,
        name: p.collection,
        productCount: (cur?.productCount ?? 0) + 1,
      });
    }
    return Array.from(groups.values());
  }, [allStoreProducts, kind, resolvedStore]);

  const studioApps = useMemo(() => {
    if (kind === "store" && resolvedStore) {
      return remoteStoreData?.apps ?? [];
    }
    return [];
  }, [kind, remoteStoreData, resolvedStore]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="skip-links">
        <a href="#main-content" className="skip-link">
          {t("a11y.skipToMain")}
        </a>
      </div>

      <DiscoverHeader
        currentScope={kind === "app" ? "microapps" : kind === "store" ? "stores" : "products"}
        searchQuery=""
        savedCount={savedCount}
      />

      {/* Breadcrumb Bar */}
      <div className="border-b border-border bg-background-lighter/80">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <nav aria-label={t("store.nav.breadcrumbAria")} className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            <Link to={ROUTES.discover} className="hover:text-foreground">
              {t("discover.title")}
            </Link>
            <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <Link to={backRoute} className="shrink-0 hover:text-foreground">
              {sectionLabel}
            </Link>
            {kind === "product" && product && (
              <>
                <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <Link
                  to={`${ROUTES.discover}?category=${encodeURIComponent(product.category)}`}
                  className="shrink-0 hover:text-foreground"
                >
                  {getCategoryLabel(product.category, t)}
                </Link>
              </>
            )}
            {activeTitle && (
              <>
                <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate font-medium text-foreground">
                  {activeTitle}
                </span>
              </>
            )}
          </nav>
          <Link
            to={backRoute}
            className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            {t("discover.detail.backTo", { section: sectionLabel })}
          </Link>
        </div>
      </div>

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {missing && remoteLoading ? (
          <div className="space-y-4" aria-busy="true" aria-label={t("common.loading")}>
            <div className="h-64 animate-pulse rounded-2xl bg-muted/60" />
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="h-32 animate-pulse rounded-2xl bg-muted/60" />
              <div className="h-32 animate-pulse rounded-2xl bg-muted/60" />
            </div>
          </div>
        ) : missing ? (
          <div className="rounded-2xl border border-dashed border-border bg-card p-12 text-center">
            <h1 className="text-lg font-bold text-foreground">{t("store.product.notFound")}</h1>
            <p className="mt-1 text-xs text-muted-foreground">
              {t("common.notFoundDesc")}
            </p>
            <Link
              to={backRoute}
              className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              {t("discover.detail.backTo", { section: sectionLabel })}
            </Link>
          </div>
        ) : (
          <div className="space-y-12">
            {/* PRODUCT DETAIL PAGE (Amazon 3-Column Buy-Box Pattern) */}
            {kind === "product" && product && (
              <div className="grid items-start gap-8 lg:grid-cols-[1.15fr_1fr_320px]">
                <div className="space-y-3">
                  <div className="overflow-hidden rounded-2xl border border-border bg-background-darker shadow-sm">
                    <img
                      src={product.coverImage}
                      alt={product.coverAlt}
                      className="aspect-[4/3] w-full object-cover"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className="flex items-center gap-2 rounded-xl border border-border bg-card p-3">
                      <ShieldCheck className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                      <span className="text-muted-foreground">{t("landing.hero.trustPayouts")}</span>
                    </div>
                    <div className="flex items-center gap-2 rounded-xl border border-border bg-card p-3">
                      <Truck className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                      <span className="text-muted-foreground">
                        {product.format === "physical"
                          ? t("store.product.trackedShipping")
                          : t("discover.detail.instantDelivery")}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="space-y-5">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-accent px-2.5 py-0.5 font-mono text-[11px] font-semibold text-accent-foreground">
                        {getFormatLabel(product.format, t)}
                      </span>
                      <Link
                        to={`${ROUTES.discover}?category=${encodeURIComponent(product.category)}`}
                        className="rounded-full bg-primary/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-primary hover:bg-primary/20"
                      >
                        {getCategoryLabel(product.category, t)}
                      </Link>
                      {product.collection && product.collectionSlug && (
                        <Link
                          to={`${ROUTES.discover}?store=${encodeURIComponent(product.storeSlug)}&collection=${encodeURIComponent(product.collectionSlug)}`}
                          className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/60 px-2.5 py-0.5 text-[11px] font-medium text-foreground hover:border-primary/40"
                        >
                          <FolderOpen className="h-3 w-3 text-primary" aria-hidden="true" />
                          {product.collection}
                        </Link>
                      )}
                    </div>
                    <div className="mt-2">
                      <Link
                        to={ROUTES.discoverStoreDetail(product.storeSlug)}
                        className="text-xs font-medium text-primary hover:underline"
                      >
                        {t("discover.detail.soldBy", { store: product.storeName })}
                      </Link>
                    </div>
                    <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                      {product.title}
                    </h1>
                    <div className="mt-2 flex items-center gap-2 text-xs">
                      {product.reviewCount > 0 && (
                        <span className="inline-flex items-center gap-1 font-semibold text-foreground">
                          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
                          {product.rating.toFixed(1)}
                        </span>
                      )}
                      <span className="text-muted-foreground">
                        {product.reviewCount > 0
                          ? `(${formatNumber(product.reviewCount)}) · ${t("discover.card.soldCount", { count: formatNumber(product.salesCount) })}`
                          : `${t("discover.card.soldCount", { count: formatNumber(product.salesCount) })} · ${t("discover.detail.noReviewsYet")}`}
                      </span>
                    </div>
                    <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
                      {product.description?.trim() || product.summary}
                    </p>
                  </div>

                  <div className="rounded-2xl border border-border bg-card p-4">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-foreground">
                      {t("discover.detail.whatsIncluded")}
                    </h2>
                    <ul className="mt-3 space-y-2">
                      {product.includedSpecs.map((spec) => (
                        <li key={spec} className="flex items-center gap-2 text-xs text-foreground">
                          <Check className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
                          <span>{spec}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {product.reviewCount > 0 ? (
                    <div className="rounded-2xl border border-border bg-card p-4">
                      <div className="flex items-center justify-between text-xs font-semibold text-foreground">
                        <span>{t("discover.detail.ratingBreakdown")}</span>
                        <span className="font-mono text-primary">{product.rating.toFixed(1)} / 5.0</span>
                      </div>
                      <div className="mt-3 space-y-1.5">
                        {computeRatingHistogram(product.rating).map((row) => (
                          <div key={row.stars} className="flex items-center gap-2 text-[11px]">
                            <span className="w-8 font-mono text-muted-foreground">{row.stars}★</span>
                            <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                              <div
                                className="h-full rounded-full bg-amber-400"
                                style={{ width: `${row.pct}%` }}
                              />
                            </div>
                            <span className="w-8 text-end font-mono text-muted-foreground">{row.pct}%</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-border bg-card p-4 text-xs text-muted-foreground">
                      {t("discover.detail.noReviewsYet")}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-1.5">
                    {product.tags.map((tag) => (
                      <Link
                        key={tag}
                        to={`${ROUTES.discover}?tag=${encodeURIComponent(tag)}`}
                        className="rounded-full border border-border bg-card px-2.5 py-0.5 font-mono text-[11px] text-muted-foreground hover:border-primary/40 hover:text-foreground"
                      >
                        #{tag}
                      </Link>
                    ))}
                  </div>
                </div>

                <aside className="rounded-2xl border border-border bg-card p-5 shadow-sm lg:sticky lg:top-[7.5rem]">
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono text-3xl font-bold text-foreground">
                      {product.priceCents === 0
                        ? t("store.checkout.free")
                        : formatMoney(product.priceCents, product.currency)}
                    </span>
                    {product.originalPriceCents && (
                      <>
                        <span className="font-mono text-xs text-muted-foreground line-through">
                          {formatMoney(product.originalPriceCents, product.currency)}
                        </span>
                        <span className="rounded-md bg-primary/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-primary">
                          -{Math.round(((product.originalPriceCents - product.priceCents) / product.originalPriceCents) * 100)}%
                        </span>
                      </>
                    )}
                  </div>

                  <div className="mt-2 text-xs font-medium text-success">
                    {t("common.active")} ·{" "}
                    {product.format === "physical"
                      ? t("store.product.trackedShipping")
                      : t("discover.detail.instantDelivery")}
                  </div>

                  <div className="mt-5 space-y-2.5">
                    {product.isLiveTenant ? (
                      <Link
                        to={ROUTES.storeProductDetail(product.storeSlug, product.id)}
                        className="galx-cta-glow inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-primary text-xs font-semibold text-primary-foreground"
                      >
                        {t("discover.detail.buyOn", { store: product.storeName })}
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    ) : (
                      <Link
                        to={`${ROUTES.consoleAuth}?tab=signup&archetype=${
                          product.format === "ebook"
                            ? "publisher"
                            : product.format === "physical"
                              ? "business"
                              : "creator"
                        }&inspiredBy=${encodeURIComponent(product.storeName)}`}
                        className="galx-cta-glow inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-primary text-xs font-semibold text-primary-foreground"
                      >
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        {t("console.auth.submitSignup")}
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => setSavedIds(toggleSavedId(product.id))}
                      aria-pressed={Boolean(savedIds[product.id])}
                      className={cn(
                        "inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer",
                        savedIds[product.id]
                          ? "border-primary bg-accent text-accent-foreground"
                          : "border-border bg-background text-foreground hover:bg-muted/70",
                      )}
                    >
                      <Bookmark className={cn("h-3.5 w-3.5", savedIds[product.id] && "fill-current")} aria-hidden="true" />
                      {savedIds[product.id]
                        ? t("store.ebooks.bookmarked")
                        : t("store.cart.saveForLater")}
                    </button>
                    <Link
                      to={ROUTES.discoverStoreDetail(product.storeSlug)}
                      className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl text-xs font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                    >
                      <Store className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      {product.storeName}
                    </Link>
                  </div>
                </aside>
              </div>
            )}

            {/* SANDBOXED MICRO-APP RUNNER PAGE */}
            {kind === "app" && microApp && (
              <div className="space-y-8">
                <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-success px-2.5 py-0.5 font-mono text-[11px] font-semibold text-success-foreground">
                        <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                        {t("discover.playInBrowser")}
                      </span>
                      <span className="rounded-full bg-accent px-2.5 py-0.5 font-mono text-[11px] font-semibold text-accent-foreground">
                        {microApp.runtimeLabel}
                      </span>
                      {microApp.ratingCount > 0 && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-foreground">
                          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
                          {microApp.rating.toFixed(1)} ({formatNumber(microApp.ratingCount)})
                        </span>
                      )}
                    </div>
                    <h1 className="mt-2.5 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                      {microApp.title}
                    </h1>
                    <p className="mt-1.5 max-w-2xl text-sm text-muted-foreground">
                      {microApp.tagline}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <Link
                      to={ROUTES.discoverStoreDetail(microApp.authorHandle)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3.5 text-xs font-semibold text-foreground hover:bg-muted/70"
                    >
                      <Store className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      {microApp.authorName}
                    </Link>
                    <Link
                      to={`${ROUTES.consoleAuth}?tab=signup&archetype=creator&inspiredBy=${encodeURIComponent(microApp.title)}`}
                      className="galx-cta-glow inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground"
                    >
                      {t("console.auth.submitSignup")}
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </div>

                <div className={microApp.requiresEntitlement ? "rounded-2xl border border-border bg-card p-5 shadow-md" : "w-full"}>
                  {microApp.requiresEntitlement ? (
                    <div className="flex flex-col items-start justify-between gap-4 rounded-xl border border-border bg-background-lighter p-6 sm:flex-row sm:items-center">
                      <div className="space-y-1">
                        <div className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-primary">
                          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                          {t("social.card.subscribersOnly")}
                        </div>
                        <h2 className="text-base font-bold text-foreground">
                          {microApp.title} · {microApp.authorName}
                        </h2>
                        <p className="text-xs text-muted-foreground">
                          {t("discover.detail.unlockAppDesc", {
                            price:
                              microApp.priceCents === 0
                                ? t("store.checkout.free")
                                : formatMoney(microApp.priceCents),
                          })}
                        </p>
                      </div>
                      <Link
                        to={ROUTES.storeApps(microApp.storeSlug || microApp.authorHandle)}
                        className="galx-cta-glow inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground"
                      >
                        {t("console.openStorefront")}
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  ) : (
                    <Suspense fallback={null}>
                      <ClientMicroAppSandbox bundle={microApp.sandboxBundle} title={microApp.title} />
                    </Suspense>
                  )}
                </div>

                <div className="grid gap-4 sm:grid-cols-4">
                  <div className="rounded-xl border border-border bg-card p-4">
                    <div className="text-[11px] text-muted-foreground">{t("discover.genre")}</div>
                    <div className="mt-1 text-xs font-semibold text-foreground">
                      {getMicroAppGenreLabel(microApp.genre, t)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-4">
                    <div className="text-[11px] text-muted-foreground">{t("discover.price")}</div>
                    <div className="mt-1 font-mono text-xs font-semibold text-foreground">
                      {microApp.priceCents === 0
                        ? t("store.checkout.free")
                        : formatMoney(microApp.priceCents)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-4">
                    <div className="text-[11px] text-muted-foreground">{t("discover.detail.inputs")}</div>
                    <div className="mt-1 text-xs font-semibold text-foreground">{microApp.inputs.join(", ")}</div>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-4">
                    <div className="text-[11px] text-muted-foreground">{t("discover.detail.activity")}</div>
                    <div className="mt-1 font-mono text-xs font-semibold text-foreground">{microApp.runsCount}</div>
                  </div>
                </div>

                {/* Peak-engagement Play-to-Signup Conversion Strip */}
                <section
                  aria-label="Play more games or publish your own"
                  className="flex flex-col justify-between gap-4 rounded-2xl border border-primary/30 bg-gradient-to-r from-card via-card to-accent/35 p-5 sm:flex-row sm:items-center"
                >
                  <div>
                    <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-primary">
                      PLAY &amp; PUBLISH ON GALX
                    </p>
                    <h2 className="mt-1 text-base font-bold text-foreground">
                      Enjoying {microApp.title}? Unlock full editions or ship your own HTML5/WASM build.
                    </h2>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Create a free player &amp; studio account to unlock apps across GALX or host your own browser games at 0%–2% direct fees.
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Link
                      to={buildAttributedSignupUrl({
                        intent: "player",
                        archetype: "artist",
                        theme: "cine-noir",
                        plan: "starter",
                        returnTo: ROUTES.discoverAppDetail(microApp.id),
                        source: "discover_app_detail",
                        medium: "player_cta",
                        campaign: `app-${microApp.id}`,
                      })}
                      onClick={() =>
                        trackSeoConversionClick({
                          surface: "discover_app_detail",
                          campaign: `app-${microApp.id}`,
                          ctaLabel: "Sign Up Free to Play & Publish",
                          archetype: "artist",
                          plan: "starter",
                        })
                      }
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-xs hover:opacity-90"
                    >
                      Sign Up Free
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                    <Link
                      to={ROUTES.play}
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-background px-3.5 text-xs font-medium text-foreground hover:bg-muted"
                    >
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      More Browser Games
                    </Link>
                  </div>
                </section>
              </div>
            )}

            {/* STORE / STUDIO PROFILE PAGE */}
            {kind === "store" && resolvedStore && (
              <div className="space-y-6">
                <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
                  <div className="relative h-56 w-full overflow-hidden bg-background-darker sm:h-72">
                    <img
                      src={resolvedStore.coverImage}
                      alt={resolvedStore.coverAlt}
                      className="h-full w-full object-cover"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent"
                    />
                    <div className="absolute inset-x-6 bottom-6 flex flex-wrap items-end justify-between gap-4 text-white">
                      <div>
                        <div className="font-mono text-xs text-white/80">
                          galx.ai/{resolvedStore.slug} · {resolvedStore.location}
                        </div>
                        <h1 className="mt-1 text-2xl font-bold sm:text-4xl">
                          {resolvedStore.name}
                        </h1>
                        <p className="mt-1.5 max-w-2xl text-xs text-white/85 sm:text-sm">
                          {resolvedStore.tagline}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {resolvedStore.isLiveTenant ? (
                          <Link
                            to={ROUTES.storeRoot(resolvedStore.slug)}
                            className="galx-cta-glow inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground"
                          >
                            {t("console.openStorefront")}
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                        ) : (
                          <Link
                            to={`${ROUTES.consoleAuth}?tab=signup&archetype=business&inspiredBy=${encodeURIComponent(resolvedStore.name)}`}
                            className="galx-cta-glow inline-flex h-10 items-center gap-1.5 rounded-xl bg-white px-4 text-xs font-semibold text-slate-900"
                          >
                            {t("console.auth.submitSignup")}
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Store's Auto-Associated Departments & Native Collection Filter Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-card px-6 py-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-muted-foreground">
                        {t("discover.categories")}:
                      </span>
                      {(resolvedStore.categories && resolvedStore.categories.length > 0
                        ? resolvedStore.categories
                        : [resolvedStore.category]
                      ).map((cat) => (
                        <Link
                          key={cat}
                          to={`${ROUTES.discover}?category=${encodeURIComponent(cat)}`}
                          className="rounded-full bg-primary/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-primary hover:bg-primary/20"
                        >
                          {getCategoryLabel(cat, t)}
                        </Link>
                      ))}
                    </div>

                    {storeCollectionTabs.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t("store.footer.collections")}>
                        <button
                          type="button"
                          aria-pressed={activeStoreCollection === "all"}
                          onClick={() => setActiveStoreCollection("all")}
                          className={cn(
                            "rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer",
                            activeStoreCollection === "all"
                              ? "bg-primary text-primary-foreground"
                              : "bg-muted/60 text-foreground hover:bg-muted",
                          )}
                        >
                          {t("common.all")} ({formatNumber(allStoreProducts.length)})
                        </button>
                        {storeCollectionTabs.map((col) => (
                          <button
                            key={col.slug}
                            type="button"
                            aria-pressed={activeStoreCollection === col.slug}
                            onClick={() => setActiveStoreCollection(col.slug)}
                            className={cn(
                              "inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer",
                              activeStoreCollection === col.slug
                                ? "bg-primary text-primary-foreground"
                                : "bg-muted/60 text-foreground hover:bg-muted",
                            )}
                          >
                            <FolderOpen className="h-3 w-3" aria-hidden="true" />
                            <span>
                              {col.name} ({formatNumber(col.productCount)})
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            <DiscoverDetailRelatedSections
              kind={kind}
              studioProducts={studioProducts}
              studioApps={studioApps}
            />
          </div>
        )}
      </main>
      <DiscoverFooter />
      <FloatingPreferencesBubble />
    </div>
  );
}
