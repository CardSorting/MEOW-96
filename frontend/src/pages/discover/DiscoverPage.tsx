// [LAYER: UI]
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, RefreshCw, SlidersHorizontal, X } from "lucide-react";
import { FloatingPreferencesBubble } from "@/components/ui/FloatingPreferencesBubble";
import { useI18n } from "@/i18n/context";
import { cn } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import {
  buildCollectionPageJsonLd,
  INDEX_ROBOTS,
  NOINDEX_FOLLOW_ROBOTS,
  usePageSeo,
} from "@/lib/seo";
import { InstantSignupCaptureBar } from "@/components/marketing/InstantSignupCaptureBar";
import { DiscoverFiltersSidebar } from "./DiscoverFiltersSidebar";
import { DiscoverFooter } from "./DiscoverFooter";
import { DiscoverGridCards } from "./DiscoverGridCards";
import { DiscoverHeader } from "./DiscoverHeader";
import {
  DiscoverErrorBanner,
  DiscoverGridSkeleton,
  DiscoverLoadMoreFooter,
  DiscoverQuickFilterBar,
} from "./DiscoverMarketplaceControls";
import { DiscoverMobileFilterDrawer } from "./DiscoverMobileFilterDrawer";
import {
  DiscoverRecentlyViewedSection,
  DiscoverTopRankedSection,
} from "./DiscoverSpotlightSections";
import type { DiscoverSort, DiscoverStoreSort } from "./discoverData";
import type { MicroAppSort } from "./microAppsData";
import { useDiscoverController, type DiscoverViewMode } from "./useDiscoverController";

export function DiscoverPage({ mode = "products" }: { mode?: DiscoverViewMode }) {
  const { t, formatNumber } = useI18n();
  const c = useDiscoverController(mode);

  usePageSeo(
    useMemo(() => {
      const isStores = c.viewMode === "stores";
      const isApps = c.viewMode === "microapps";
      const canonicalPath = isStores
        ? "/discover/stores"
        : isApps
          ? "/discover/apps"
          : "/discover";
      const title = isStores
        ? "Discover Independent Storefronts — GALX"
        : isApps
          ? "Discover Storefront Micro-Apps — GALX"
          : "Discover Creators, Stores & Digital Products — GALX";
      const description = isStores
        ? "Explore independent shops, local makers, artists, and publishers running their own storefronts on GALX."
        : isApps
          ? "Browse interactive browser-based storefront apps and digital tools published by independent creators on GALX."
          : "Browse independent creator storefronts, digital downloads, eBooks, music, and micro-apps on GALX.";
      const listItems = isStores
        ? c.displayedStores.slice(0, 12).map((s) => ({
            name: s.name,
            url: `https://galx.ai/discover/stores/${encodeURIComponent(s.slug)}`,
          }))
        : isApps
          ? c.displayedApps.slice(0, 12).map((a) => ({
              name: a.title,
              url: `https://galx.ai/discover/apps/${encodeURIComponent(a.id)}`,
            }))
          : c.displayedProducts.slice(0, 12).map((p) => ({
              name: p.title,
              url: `https://galx.ai/discover/products/${encodeURIComponent(p.id)}`,
            }));
      const hasNonTagFilter = Boolean(
        c.searchQuery?.trim() ||
          c.priceFilter !== "all" ||
          c.selectedStoreSlug ||
          c.selectedCollection ||
          c.selectedFormats.length > 0 ||
          c.minRating > 0,
      );
      return {
        title,
        description,
        canonicalPath,
        robots: hasNonTagFilter ? NOINDEX_FOLLOW_ROBOTS : INDEX_ROBOTS,
        ogType: "website" as const,
        jsonLd: buildCollectionPageJsonLd({
          name: title,
          description,
          url: `https://galx.ai${canonicalPath}`,
          items: listItems,
        }),
      };
    }, [
      c.displayedApps,
      c.displayedProducts,
      c.displayedStores,
      c.minRating,
      c.priceFilter,
      c.searchQuery,
      c.selectedCollection,
      c.selectedFormats.length,
      c.selectedStoreSlug,
      c.viewMode,
    ]),
  );

  const filterSidebar = (
    <DiscoverFiltersSidebar
      viewMode={c.viewMode}
      hasActiveFilters={c.hasActiveFilters}
      onResetAll={c.resetAllFilters}
      selectedStoreSlug={c.selectedStoreSlug}
      onSelectStoreSlug={c.setSelectedStoreSlug}
      storeOptions={c.storeOptions}
      selectedCollection={c.selectedCollection}
      onSelectCollection={c.setSelectedCollection}
      collectionOptions={c.collectionOptions}
      selectedFormats={c.selectedFormats}
      onToggleFormat={c.toggleFormat}
      priceFilter={c.priceFilter}
      onPriceFilterChange={c.setPriceFilter}
      minRating={c.minRating}
      onMinRatingChange={c.setMinRating}
      selectedTag={c.selectedTag}
      onSelectTag={c.setSelectedTag}
      tagOptions={c.tagOptions}
      maGenre={c.maGenre}
      onMaGenreChange={c.setMaGenre}
      maRuntimes={c.maRuntimes}
      onToggleMaRuntime={c.toggleMaRuntime}
      maPrice={c.maPrice}
      onMaPriceChange={c.setMaPrice}
      maPlayInBrowserOnly={c.maPlayInBrowserOnly}
      onMaPlayInBrowserChange={c.setMaPlayInBrowserOnly}
      maMobileFriendlyOnly={c.maMobileFriendlyOnly}
      onMaMobileFriendlyChange={c.setMaMobileFriendlyOnly}
      maTag={c.maTag}
      onMaTagChange={c.setMaTag}
      maTagOptions={c.maTagOptions}
    />
  );

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="skip-links">
        <a href="#main-content" className="skip-link">
          {t("a11y.skipToMain")}
        </a>
      </div>

      <DiscoverHeader
        currentScope={c.viewMode}
        searchQuery={c.searchQuery}
        onSearchChange={c.setSearchQuery}
        activeCategory={c.category}
        onSelectCategory={c.setCategory}
        categoryCounts={c.facets?.categories}
        savedCount={c.savedCount}
        savedOnly={c.savedOnly}
        onToggleSavedOnly={() => c.setParam("saved", c.savedOnly ? null : "1")}
      />

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <div className="flex flex-col justify-between gap-4 border-b border-border pb-5 md:flex-row md:items-end">
          <div>
            <nav aria-label={t("store.nav.breadcrumbAria")} className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Link to={ROUTES.discover} className="hover:text-foreground">
                {t("landing.nav.marketplace")}
              </Link>
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="font-medium text-foreground">
                {c.viewMode === "stores"
                  ? t("discover.stores")
                  : c.viewMode === "microapps"
                    ? t("landing.shopper.interactiveApps")
                    : c.activeCategoryLabel}
              </span>
            </nav>
            <div className="mt-1.5 flex flex-wrap items-baseline gap-2.5">
              <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                {c.pageHeading}
              </h1>
              <span className="font-mono text-xs text-muted-foreground">
                {c.loading
                  ? t("common.loading")
                  : t("discover.liveResultsCount", { count: formatNumber(c.activePage.total) })}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {c.viewMode === "products" && (
              <div className="flex items-center gap-2">
                <label htmlFor="discover-sort-products" className="text-xs text-muted-foreground">
                  {t("discover.sortBy")}
                </label>
                <select
                  id="discover-sort-products"
                  value={c.sortBy}
                  onChange={(e) => c.setSortBy(e.target.value as DiscoverSort)}
                  className="h-9 rounded-xl border border-input bg-card px-3 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="trending">{t("discover.sort.featured")}</option>
                  <option value="best_selling">{t("discover.bestSellers")}</option>
                  <option value="newest">{t("discover.sort.newest")}</option>
                  <option value="price_asc">{t("discover.sort.priceAsc")}</option>
                  <option value="price_desc">{t("discover.sort.priceDesc")}</option>
                  <option value="top_rated">{t("discover.sort.topRated")}</option>
                  <option value="recommended">{t("discover.sort.recommended")}</option>
                </select>
              </div>
            )}

            {c.viewMode === "stores" && (
              <div className="flex items-center gap-2">
                <label htmlFor="discover-sort-stores" className="text-xs text-muted-foreground">
                  {t("discover.sortBy")}
                </label>
                <select
                  id="discover-sort-stores"
                  value={c.storeSort}
                  onChange={(e) => c.setStoreSort(e.target.value as DiscoverStoreSort)}
                  className="h-9 rounded-xl border border-input bg-card px-3 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="featured">{t("discover.sort.featured")}</option>
                  <option value="newest">{t("discover.sort.newest")}</option>
                  <option value="most_products">{t("console.nav.products")}</option>
                  <option value="top_rated">{t("discover.sort.topRated")}</option>
                  <option value="name_asc">A–Z</option>
                </select>
              </div>
            )}

            {c.viewMode === "microapps" && (
              <div className="flex items-center gap-2">
                <label htmlFor="discover-sort-apps" className="text-xs text-muted-foreground">
                  {t("discover.sortBy")}
                </label>
                <select
                  id="discover-sort-apps"
                  value={c.maSort}
                  onChange={(e) => c.setMaSort(e.target.value as MicroAppSort)}
                  className="h-9 rounded-xl border border-input bg-card px-3 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="popular">{t("discover.sort.featured")}</option>
                  <option value="new_and_popular">{t("discover.sort.newest")}</option>
                  <option value="top_sellers">{t("discover.bestSellers")}</option>
                  <option value="top_rated">{t("discover.sort.topRated")}</option>
                  <option value="most_recent">{t("discover.sort.newest")}</option>
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={c.handleRefresh}
              aria-label={t("discover.refresh")}
              title={t("discover.refresh")}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted/60 cursor-pointer"
            >
              <RefreshCw className={cn("h-3.5 w-3.5", c.loading && "animate-spin")} aria-hidden="true" />
              <span className="hidden sm:inline">{t("discover.refresh")}</span>
            </button>

            <button
              type="button"
              onClick={() => c.setFiltersOpenMobile((v) => !v)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-border bg-card px-3 text-xs font-medium text-foreground lg:hidden cursor-pointer"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              {t("discover.filters")}
            </button>
          </div>
        </div>

        {c.viewMode === "products" && (
          <DiscoverQuickFilterBar
            sortBy={c.sortBy}
            priceFilter={c.priceFilter}
            selectedFormats={c.selectedFormats}
            savedOnly={c.savedOnly}
            onSelectPreset={c.applyQuickPreset}
            onClearAll={c.resetAllFilters}
          />
        )}

        {c.viewMode === "products" && !c.hasActiveFilters && !c.savedOnly && c.bestSellersTopThree.length > 0 && (
          <DiscoverTopRankedSection items={c.bestSellersTopThree} />
        )}

        <DiscoverMobileFilterDrawer
          open={c.filtersOpenMobile}
          onClose={() => c.setFiltersOpenMobile(false)}
        >
          {filterSidebar}
        </DiscoverMobileFilterDrawer>

        <div className="mt-7 grid gap-7 lg:grid-cols-[250px_1fr]">
          <aside className="hidden lg:block">{filterSidebar}</aside>

          <div className="min-w-0">
            {c.loadError && <DiscoverErrorBanner message={c.loadError} onRetry={c.handleRefresh} />}

            {c.activeChips.length > 0 && (
              <div className="mb-5 flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-medium text-muted-foreground">
                  {t("discover.activeFilters")}
                </span>
                {c.activeChips.map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    onClick={chip.onClear}
                    className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-accent px-2.5 py-1 text-[11px] font-medium text-accent-foreground hover:bg-accent/80 cursor-pointer"
                  >
                    <span>{chip.label}</span>
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                ))}
                <button
                  type="button"
                  onClick={c.resetAllFilters}
                  className="text-[11px] font-medium text-primary hover:underline cursor-pointer"
                >
                  {t("discover.reset")}
                </button>
              </div>
            )}

            {c.loading ? (
              <DiscoverGridSkeleton viewMode={c.viewMode} />
            ) : (
              <>
                <DiscoverGridCards
                  viewMode={c.viewMode}
                  products={c.displayedProducts}
                  stores={c.displayedStores}
                  microApps={c.displayedApps}
                  savedIds={c.savedIds}
                  hasActiveFilters={c.hasActiveFilters}
                  onToggleSaved={c.toggleSaved}
                  onResetFilters={c.resetAllFilters}
                  onSelectStoreAndCollection={c.setStoreAndCollection}
                  onSelectCategory={c.setCategory}
                />
                <DiscoverLoadMoreFooter
                  shownCount={c.activePage.shown}
                  totalCount={c.activePage.total}
                  hasMore={c.activePage.hasMore}
                  loadingMore={c.loadingMore}
                  onLoadMore={() => void c.handleLoadMore()}
                />
              </>
            )}
          </div>
        </div>

        <DiscoverRecentlyViewedSection items={c.recentItems} />

        <InstantSignupCaptureBar
          className="mt-10"
          eyebrow={c.viewMode === "microapps" ? "FOR PLAYERS & GAME / APP DEVELOPERS" : "LAUNCH YOUR OWN STOREFRONT FREE"}
          headline={
            c.viewMode === "microapps"
              ? "Publish playable HTML5, WASM & Three.js games or micro-apps free"
              : "Sell physical goods, digital drops, music & micro-apps — keep 98%–100%"
          }
          subheadline={
            c.viewMode === "microapps"
              ? "Let players sign up, unlock via Stripe, and play instantly in-browser with signed entitlements and 0%–2% direct fees instead of 30% app-store cuts."
              : "Claim your own galx.ai/store handle in 60 seconds with direct Stripe Connect payouts, 0%–2% direct fees, and automatic discovery on /discover."
          }
          ctaLabel={c.viewMode === "microapps" ? "Publish Your App Free" : "Claim Free Storefront"}
          defaultArchetype={c.viewMode === "microapps" ? "artist" : "creator"}
          source={c.viewMode === "microapps" ? "discover_apps" : "discover_marketplace"}
          campaign={c.viewMode === "microapps" ? "discover-apps-capture" : "discover-capture"}
        />
      </main>
      <DiscoverFooter />
      <FloatingPreferencesBubble />
    </div>
  );
}
