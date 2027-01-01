// [LAYER: UI]
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  fetchPublicDiscoverApps,
  fetchPublicDiscoverProducts,
  fetchPublicDiscoverStores,
  invalidateDiscoverClientCache,
  type DiscoverFacetSummary,
} from "@/api/discover";
import type { MicroAppRuntimeEnv } from "@/api/digital";
import { useI18n } from "@/i18n/context";
import type {
  CollectionFacetOption,
  PriceFilter,
  StoreFacetOption,
  TagFacetOption,
} from "./DiscoverFiltersSidebar";
import {
  getCombinedViewerInterestTags,
  loadFollowedStores,
  loadPinnedInterests,
  loadRecentlyViewed,
  loadSavedIds,
  recordTagAffinity,
  toggleSavedId,
} from "./discoverStorage";
import { getCategoryLabel, type DiscoverCategory } from "./discoverCategories";
import type {
  DiscoverFormat,
  DiscoverProduct,
  DiscoverSort,
  DiscoverStore,
  DiscoverStoreSort,
} from "./discoverData";
import {
  getMicroAppGenreLabel,
  type DiscoverMicroApp,
  type MicroAppGenre,
  type MicroAppPriceFilter,
  type MicroAppSort,
} from "./microAppsData";

export type DiscoverViewMode = "products" | "stores" | "microapps";

const PAGE_LIMIT = 24;

interface PageState<T> {
  items: T[];
  total: number;
  hasMore: boolean;
}

const EMPTY_PAGE: PageState<never> = { items: [], total: 0, hasMore: false };

export function useDiscoverController(viewMode: DiscoverViewMode) {
  const { t } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();

  const category = (searchParams.get("category") as DiscoverCategory) || "all";
  const selectedStoreSlug = searchParams.get("store") || "";
  const selectedCollection = searchParams.get("collection") || "";
  const searchQuery = searchParams.get("q") || "";
  const savedOnly = searchParams.get("saved") === "1";
  const formatParam = searchParams.get("format") || "";
  const selectedFormats = useMemo(
    () => formatParam.split(",").filter(Boolean) as DiscoverFormat[],
    [formatParam],
  );
  const priceFilter = (searchParams.get("price") as PriceFilter) || "all";
  const minRating = Number(searchParams.get("rating") || "0") || 0;
  const selectedTag = searchParams.get("tag") || "";
  const sortBy = (searchParams.get("sort") as DiscoverSort) || "trending";
  const storeSort = (searchParams.get("sort") as DiscoverStoreSort) || "featured";

  const maGenre = (searchParams.get("genre") as MicroAppGenre) || "all";
  const maRuntimeParam = searchParams.get("runtime") || "";
  const maRuntimes = useMemo(
    () => maRuntimeParam.split(",").filter(Boolean) as MicroAppRuntimeEnv[],
    [maRuntimeParam],
  );
  const maPrice = (searchParams.get("price") as MicroAppPriceFilter) || "all";
  const maTag = searchParams.get("tag") || "";
  const maPlayInBrowserOnly = searchParams.get("browser") === "1";
  const maMobileFriendlyOnly = searchParams.get("mobile") === "1";
  const maSort = (searchParams.get("sort") as MicroAppSort) || "popular";

  const [filtersOpenMobile, setFiltersOpenMobile] = useState(false);
  const [savedIds, setSavedIds] = useState<Record<string, boolean>>(() => loadSavedIds());
  const recentItems = useMemo(() => loadRecentlyViewed(), []);
  const [debouncedQuery, setDebouncedQuery] = useState(searchQuery);
  const [refreshNonce, setRefreshNonce] = useState(0);

  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [facets, setFacets] = useState<DiscoverFacetSummary | null>(null);
  const [productsPage, setProductsPage] = useState<PageState<DiscoverProduct>>(EMPTY_PAGE);
  const [storesPage, setStoresPage] = useState<PageState<DiscoverStore>>(EMPTY_PAGE);
  const [appsPage, setAppsPage] = useState<PageState<DiscoverMicroApp>>(EMPTY_PAGE);

  useEffect(() => {
    setFiltersOpenMobile(false);
  }, [viewMode]);

  useEffect(() => {
    if (!searchQuery.trim()) {
      setDebouncedQuery("");
      return;
    }
    const timer = window.setTimeout(() => setDebouncedQuery(searchQuery.trim()), 220);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  const viewerInterests = useMemo(
    () => getCombinedViewerInterestTags(loadPinnedInterests(), [], 16),
    [],
  );
  const followedSlugs = useMemo(() => {
    const map = loadFollowedStores();
    return Object.keys(map).filter((k) => map[k]);
  }, []);

  const loadMoreAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    loadMoreAbortRef.current?.abort();
    loadMoreAbortRef.current = null;
    setLoadingMore(false);
    const controller = new AbortController();
    setLoading(true);
    setLoadError(null);

    if (viewMode === "products") {
      fetchPublicDiscoverProducts(
        {
          q: debouncedQuery || undefined,
          category,
          storeSlug: selectedStoreSlug || undefined,
          collection: selectedCollection || undefined,
          format: formatParam || undefined,
          price: priceFilter,
          minRating: minRating > 0 ? minRating : undefined,
          tag: selectedTag || undefined,
          sort: sortBy,
          interests: sortBy === "recommended" ? viewerInterests : undefined,
          following: sortBy === "recommended" ? followedSlugs : undefined,
          limit: PAGE_LIMIT,
          offset: 0,
        },
        controller.signal,
      )
        .then((res) => {
          if (controller.signal.aborted) return;
          setProductsPage({ items: res.items, total: res.total, hasMore: res.hasMore });
          if (res.facets) setFacets(res.facets);
          setLoading(false);
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) return;
          setLoadError(err instanceof Error ? err.message : t("common.errorTitle"));
          setLoading(false);
        });
    } else if (viewMode === "stores") {
      fetchPublicDiscoverStores(
        {
          q: debouncedQuery || undefined,
          category,
          collection: selectedCollection || undefined,
          tag: selectedTag || undefined,
          minRating: minRating > 0 ? minRating : undefined,
          sort: storeSort,
          limit: PAGE_LIMIT,
          offset: 0,
        },
        controller.signal,
      )
        .then((res) => {
          if (controller.signal.aborted) return;
          setStoresPage({ items: res.items, total: res.total, hasMore: res.hasMore });
          if (res.facets) setFacets(res.facets);
          setLoading(false);
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) return;
          setLoadError(err instanceof Error ? err.message : t("common.errorTitle"));
          setLoading(false);
        });
    } else {
      fetchPublicDiscoverApps(
        {
          q: debouncedQuery || undefined,
          genre: maGenre,
          runtime: maRuntimeParam || undefined,
          price: maPrice,
          tag: maTag || undefined,
          playInBrowser: maPlayInBrowserOnly || undefined,
          mobileFriendly: maMobileFriendlyOnly || undefined,
          sort: maSort,
          limit: PAGE_LIMIT,
          offset: 0,
        },
        controller.signal,
      )
        .then((res) => {
          if (controller.signal.aborted) return;
          setAppsPage({ items: res.items, total: res.total, hasMore: res.hasMore });
          setLoading(false);
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) return;
          setLoadError(err instanceof Error ? err.message : t("common.errorTitle"));
          setLoading(false);
        });
    }

    return () => {
      controller.abort();
      loadMoreAbortRef.current?.abort();
      loadMoreAbortRef.current = null;
    };
  }, [
    viewMode,
    debouncedQuery,
    category,
    selectedStoreSlug,
    selectedCollection,
    formatParam,
    priceFilter,
    minRating,
    selectedTag,
    sortBy,
    storeSort,
    maGenre,
    maRuntimeParam,
    maPrice,
    maTag,
    maPlayInBrowserOnly,
    maMobileFriendlyOnly,
    maSort,
    viewerInterests,
    followedSlugs,
    refreshNonce,
  ]);

  const handleLoadMore = useCallback(async () => {
    if (loadingMore || loading) return;
    loadMoreAbortRef.current?.abort();
    const controller = new AbortController();
    loadMoreAbortRef.current = controller;
    setLoadingMore(true);
    setLoadError(null);
    try {
      if (viewMode === "products" && productsPage.hasMore) {
        const res = await fetchPublicDiscoverProducts(
          {
            q: debouncedQuery || undefined,
            category,
            storeSlug: selectedStoreSlug || undefined,
            collection: selectedCollection || undefined,
            format: formatParam || undefined,
            price: priceFilter,
            minRating: minRating > 0 ? minRating : undefined,
            tag: selectedTag || undefined,
            sort: sortBy,
            interests: sortBy === "recommended" ? viewerInterests : undefined,
            following: sortBy === "recommended" ? followedSlugs : undefined,
            limit: PAGE_LIMIT,
            offset: productsPage.items.length,
          },
          controller.signal,
        );
        if (controller.signal.aborted) return;
        setProductsPage((prev) => {
          const seen = new Set(prev.items.map((e) => e.id));
          return {
            items: [...prev.items, ...res.items.filter((i) => !seen.has(i.id))],
            total: res.total,
            hasMore: res.hasMore,
          };
        });
      } else if (viewMode === "stores" && storesPage.hasMore) {
        const res = await fetchPublicDiscoverStores(
          {
            q: debouncedQuery || undefined,
            category,
            collection: selectedCollection || undefined,
            tag: selectedTag || undefined,
            minRating: minRating > 0 ? minRating : undefined,
            sort: storeSort,
            limit: PAGE_LIMIT,
            offset: storesPage.items.length,
          },
          controller.signal,
        );
        if (controller.signal.aborted) return;
        setStoresPage((prev) => {
          const seen = new Set(prev.items.map((e) => e.slug));
          return {
            items: [...prev.items, ...res.items.filter((i) => !seen.has(i.slug))],
            total: res.total,
            hasMore: res.hasMore,
          };
        });
      } else if (viewMode === "microapps" && appsPage.hasMore) {
        const res = await fetchPublicDiscoverApps(
          {
            q: debouncedQuery || undefined,
            genre: maGenre,
            runtime: maRuntimeParam || undefined,
            price: maPrice,
            tag: maTag || undefined,
            playInBrowser: maPlayInBrowserOnly || undefined,
            mobileFriendly: maMobileFriendlyOnly || undefined,
            sort: maSort,
            limit: PAGE_LIMIT,
            offset: appsPage.items.length,
          },
          controller.signal,
        );
        if (controller.signal.aborted) return;
        setAppsPage((prev) => {
          const seen = new Set(prev.items.map((e) => e.id));
          return {
            items: [...prev.items, ...res.items.filter((i) => !seen.has(i.id))],
            total: res.total,
            hasMore: res.hasMore,
          };
        });
      }
    } catch (err: unknown) {
      if (controller.signal.aborted) return;
      setLoadError(err instanceof Error ? err.message : t("common.errorTitle"));
    } finally {
      if (loadMoreAbortRef.current === controller) {
        loadMoreAbortRef.current = null;
        setLoadingMore(false);
      }
    }
  }, [
    loadingMore,
    loading,
    viewMode,
    productsPage.hasMore,
    productsPage.items.length,
    storesPage.hasMore,
    storesPage.items.length,
    appsPage.hasMore,
    appsPage.items.length,
    debouncedQuery,
    category,
    selectedStoreSlug,
    selectedCollection,
    formatParam,
    priceFilter,
    minRating,
    selectedTag,
    sortBy,
    storeSort,
    maGenre,
    maRuntimeParam,
    maPrice,
    maTag,
    maPlayInBrowserOnly,
    maMobileFriendlyOnly,
    maSort,
    viewerInterests,
    followedSlugs,
  ]);

  const handleRefresh = useCallback(() => {
    invalidateDiscoverClientCache();
    setRefreshNonce((n) => n + 1);
  }, []);

  const setParam = useCallback(
    (key: string, value: string | null) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (!value || value === "all" || value === "0") next.delete(key);
          else next.set(key, value);
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const setCategory = (val: DiscoverCategory) => setParam("category", val);
  const setSelectedStoreSlug = (val: string) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (!val) next.delete("store");
        else next.set("store", val);
        next.delete("collection");
        return next;
      },
      { replace: true },
    );
  };
  const setSelectedCollection = (val: string) => setParam("collection", val || null);
  const setStoreAndCollection = (storeSlug: string, collectionSlug?: string) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (storeSlug) next.set("store", storeSlug);
        else next.delete("store");
        if (collectionSlug) next.set("collection", collectionSlug);
        else next.delete("collection");
        return next;
      },
      { replace: true },
    );
  };
  const setSearchQuery = (val: string) => setParam("q", val.trim() ? val : null);
  const setPriceFilter = (val: PriceFilter) => setParam("price", val);
  const setMinRating = (val: number) => setParam("rating", val > 0 ? String(val) : null);
  const setSelectedTag = (val: string) => {
    if (val) recordTagAffinity([val], 2);
    setParam("tag", val || null);
  };
  const setSortBy = (val: DiscoverSort) => setParam("sort", val === "trending" ? null : val);
  const setStoreSort = (val: DiscoverStoreSort) =>
    setParam("sort", val === "featured" ? null : val);

  const setMaGenre = (val: MicroAppGenre) => setParam("genre", val);
  const setMaPrice = (val: MicroAppPriceFilter) => setParam("price", val);
  const setMaTag = (val: string) => setParam("tag", val || null);
  const setMaPlayInBrowserOnly = (val: boolean) => setParam("browser", val ? "1" : null);
  const setMaMobileFriendlyOnly = (val: boolean) => setParam("mobile", val ? "1" : null);
  const setMaSort = (val: MicroAppSort) => setParam("sort", val === "popular" ? null : val);

  const applyQuickPreset = (preset: {
    sort?: DiscoverSort;
    price?: PriceFilter;
    format?: DiscoverFormat | null;
  }) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (preset.sort !== undefined) {
          if (preset.sort === "trending") next.delete("sort");
          else next.set("sort", preset.sort);
        }
        if (preset.price !== undefined) {
          if (preset.price === "all") next.delete("price");
          else next.set("price", preset.price);
        }
        if (preset.format !== undefined) {
          if (!preset.format) next.delete("format");
          else next.set("format", preset.format);
        }
        return next;
      },
      { replace: true },
    );
  };

  function toggleMaRuntime(rt: MicroAppRuntimeEnv) {
    const next = maRuntimes.includes(rt)
      ? maRuntimes.filter((item) => item !== rt)
      : [...maRuntimes, rt];
    setParam("runtime", next.length > 0 ? next.join(",") : null);
  }

  function toggleFormat(fmt: DiscoverFormat) {
    const next = selectedFormats.includes(fmt)
      ? selectedFormats.filter((f) => f !== fmt)
      : [...selectedFormats, fmt];
    setParam("format", next.length > 0 ? next.join(",") : null);
  }

  function resetAllFilters() {
    setSearchParams({}, { replace: true });
  }

  const displayedProducts = useMemo(
    () => (savedOnly ? productsPage.items.filter((p) => savedIds[p.id]) : productsPage.items),
    [productsPage.items, savedIds, savedOnly],
  );
  const displayedStores = useMemo(
    () => (savedOnly ? storesPage.items.filter((s) => savedIds[s.slug]) : storesPage.items),
    [savedIds, savedOnly, storesPage.items],
  );
  const displayedApps = useMemo(
    () => (savedOnly ? appsPage.items.filter((a) => savedIds[a.id]) : appsPage.items),
    [appsPage.items, savedIds, savedOnly],
  );

  const storeOptions = useMemo<StoreFacetOption[]>(() => {
    if (!facets?.stores) return [];
    return facets.stores
      .filter(
        (s) =>
          category === "all" || s.primaryCategory === category || s.categories.includes(category),
      )
      .map((s) => ({ slug: s.slug, name: s.name, count: s.productCount }));
  }, [category, facets?.stores]);

  const collectionOptions = useMemo<CollectionFacetOption[]>(() => {
    if (!facets?.collections) return [];
    return facets.collections
      .filter((c) => {
        if (category !== "all" && c.category !== category) return false;
        if (selectedStoreSlug && !c.storeSlugs.includes(selectedStoreSlug)) return false;
        return true;
      })
      .map((c) => ({ slug: c.slug, name: c.name, count: c.productCount }));
  }, [category, facets?.collections, selectedStoreSlug]);

  const tagOptions = useMemo<TagFacetOption[]>(() => {
    if (!facets?.tags) return [];
    return facets.tags.map((t) => ({ tag: t.tag, count: t.totalCount }));
  }, [facets?.tags]);

  const maTagOptions = useMemo<TagFacetOption[]>(() => {
    const counts = new Map<string, number>();
    for (const app of appsPage.items) {
      for (const raw of app.tags) {
        const tag = raw.toLowerCase();
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
  }, [appsPage.items]);

  const bestSellersTopThree = useMemo(() => {
    if (viewMode !== "products") return [];
    return [...productsPage.items]
      .filter((p) => p.salesCount > 0)
      .sort((a, b) => b.salesCount - a.salesCount)
      .slice(0, 3);
  }, [productsPage.items, viewMode]);

  const hasActiveFilters =
    savedOnly ||
    category !== "all" ||
    selectedStoreSlug !== "" ||
    selectedCollection !== "" ||
    searchQuery.trim() !== "" ||
    selectedFormats.length > 0 ||
    priceFilter !== "all" ||
    minRating > 0 ||
    selectedTag !== "" ||
    maGenre !== "all" ||
    maRuntimes.length > 0 ||
    maPrice !== "all" ||
    maTag !== "" ||
    maPlayInBrowserOnly ||
    maMobileFriendlyOnly;

  const savedCount = Object.keys(savedIds).length;
  const selectedStoreName =
    storeOptions.find((s) => s.slug === selectedStoreSlug)?.name ??
    storesPage.items.find((s) => s.slug === selectedStoreSlug)?.name ??
    selectedStoreSlug;
  const selectedCollectionName =
    collectionOptions.find((c) => c.slug === selectedCollection)?.name ?? selectedCollection;

  const activeChips: Array<{ key: string; label: string; onClear: () => void }> = [];
  const pushChip = (key: string, label: string, onClear: () => void) =>
    activeChips.push({ key, label, onClear });
  if (savedOnly) pushChip("saved", t("discover.chip.savedOnly"), () => setParam("saved", null));
  if (searchQuery) {
    pushChip("search", t("store.catalog.searchTitle", { query: searchQuery }), () => setSearchQuery(""));
  }
  const priceLabelMap: Record<string, string> = {
    free: t("store.checkout.free"),
    paid: t("discover.paid"),
    under_5: t("discover.priceUnder", { amount: "$5" }),
    under_15: t("discover.priceUnder", { amount: "$15" }),
    under_20: t("discover.priceUnder", { amount: "$20" }),
    "20_50": "$20 – $50",
    over_50: "$50+",
  };
  if (viewMode === "microapps") {
    if (maGenre !== "all") {
      pushChip(
        "ma-genre",
        t("discover.chip.labeled", { label: t("discover.genre"), value: getMicroAppGenreLabel(maGenre, t) }),
        () => setMaGenre("all"),
      );
    }
    if (maPrice !== "all") {
      pushChip(
        "ma-price",
        t("discover.chip.labeled", { label: t("discover.price"), value: priceLabelMap[maPrice] ?? maPrice }),
        () => setMaPrice("all"),
      );
    }
    if (maTag) pushChip("ma-tag", `#${maTag}`, () => setMaTag(""));
    if (maPlayInBrowserOnly) {
      pushChip("ma-browser", t("discover.playInBrowser"), () => setMaPlayInBrowserOnly(false));
    }
    if (maMobileFriendlyOnly) {
      pushChip("ma-mobile", t("discover.mobileFriendly"), () => setMaMobileFriendlyOnly(false));
    }
  } else {
    if (category !== "all") {
      pushChip(
        "category",
        t("discover.chip.labeled", { label: t("discover.categories"), value: getCategoryLabel(category, t) }),
        () => setCategory("all"),
      );
    }
    if (selectedStoreSlug) {
      pushChip(
        "store",
        t("discover.chip.labeled", { label: t("console.nav.storefront"), value: selectedStoreName }),
        () => setSelectedStoreSlug(""),
      );
    }
    if (selectedCollection) {
      pushChip(
        "collection",
        t("discover.chip.labeled", { label: t("store.footer.collections"), value: selectedCollectionName }),
        () => setSelectedCollection(""),
      );
    }
    if (priceFilter !== "all") {
      pushChip(
        "price",
        t("discover.chip.labeled", { label: t("discover.price"), value: priceLabelMap[priceFilter] ?? priceFilter }),
        () => setPriceFilter("all"),
      );
    }
    if (minRating > 0) {
      pushChip("rating", t("discover.chip.stars", { rating: minRating }), () => setMinRating(0));
    }
    if (selectedTag) pushChip("tag", `#${selectedTag}`, () => setSelectedTag(""));
  }

  const activePage =
    viewMode === "stores"
      ? { shown: displayedStores.length, total: savedOnly ? displayedStores.length : storesPage.total, hasMore: !savedOnly && storesPage.hasMore }
      : viewMode === "microapps"
        ? { shown: displayedApps.length, total: savedOnly ? displayedApps.length : appsPage.total, hasMore: !savedOnly && appsPage.hasMore }
        : { shown: displayedProducts.length, total: savedOnly ? displayedProducts.length : productsPage.total, hasMore: !savedOnly && productsPage.hasMore };

  const activeCategoryLabel =
    category === "all" ? t("store.catalog.allProducts") : getCategoryLabel(category, t);
  const pageHeading =
    viewMode === "stores"
      ? t("discover.stores")
      : viewMode === "microapps"
        ? t("landing.shopper.interactiveApps")
        : selectedStoreSlug && selectedCollection
          ? `${selectedStoreName} · ${selectedCollectionName}`
          : selectedStoreSlug
            ? t("discover.productsFrom", { store: selectedStoreName })
            : sortBy === "best_selling" && category === "all"
              ? t("discover.bestSellers")
              : priceFilter === "free" && category === "all"
                ? t("store.checkout.free")
                : category === "all"
                  ? t("store.catalog.allProducts")
                  : activeCategoryLabel;

  return {
    viewMode,
    category,
    selectedStoreSlug,
    selectedCollection,
    searchQuery,
    savedOnly,
    selectedFormats,
    priceFilter,
    minRating,
    selectedTag,
    sortBy,
    storeSort,
    maGenre,
    maRuntimes,
    maPrice,
    maTag,
    maPlayInBrowserOnly,
    maMobileFriendlyOnly,
    maSort,
    filtersOpenMobile,
    setFiltersOpenMobile,
    savedIds,
    toggleSaved: (id: string) => setSavedIds(toggleSavedId(id)),
    savedCount,
    recentItems,
    loading,
    loadingMore,
    loadError,
    facets,
    displayedProducts,
    displayedStores,
    displayedApps,
    storeOptions,
    collectionOptions,
    tagOptions,
    maTagOptions,
    bestSellersTopThree,
    hasActiveFilters,
    activeChips,
    activePage,
    activeCategoryLabel,
    pageHeading,
    setParam,
    setCategory,
    setSelectedStoreSlug,
    setSelectedCollection,
    setStoreAndCollection,
    setSearchQuery,
    setPriceFilter,
    setMinRating,
    setSelectedTag,
    setSortBy,
    setStoreSort,
    setMaGenre,
    setMaPrice,
    setMaTag,
    setMaPlayInBrowserOnly,
    setMaMobileFriendlyOnly,
    setMaSort,
    applyQuickPreset,
    toggleMaRuntime,
    toggleFormat,
    resetAllFilters,
    handleLoadMore,
    handleRefresh,
  };
}
