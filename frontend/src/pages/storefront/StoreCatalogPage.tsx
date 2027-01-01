// [LAYER: UI]
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, ShoppingBag } from "lucide-react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { resolveCdnImageUrl } from "@/lib/cdn";
import { addToStoreCart, queryStoreCatalog } from "@/api/storefront";
import {
  StoreCatalogActiveChips,
  StoreCatalogMobileFilterBar,
  StoreCatalogMobileFilterSheet,
} from "@/components/storefront/StoreCatalogMobileFilterSheet";
import { countActiveCatalogFilters } from "@/components/storefront/storefrontMobileHelpers";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { FilterToolbar } from "@/components/ui/FilterToolbar";
import { Select } from "@/components/ui/Input";
import { EmptyState, LoadingState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useStorefront } from "@/layouts/StorefrontLayout";
import { useAccessibility } from "@/lib/a11y-context";
import { scoreProductQuery } from "@/lib/catalog-search";
import { ROUTES, toCollectionSlug } from "@/lib/routes";
import { usePageSeo } from "@/lib/seo";
import type { CmsProductRecord } from "@/types/galx";

type CatalogSort =
  | "featured"
  | "relevance"
  | "price_asc"
  | "price_desc"
  | "title_asc"
  | "title_desc"
  | "newest"
  | "discount_desc";

type PriceBand = "all" | "under_25" | "25_50" | "50_100" | "100_plus";

const PAGE_SIZE = 24;

const PRICE_BAND_BOUNDS: Record<
  PriceBand,
  { minCents?: number; maxCents?: number }
> = {
  all: {},
  under_25: { maxCents: 2499 },
  "25_50": { minCents: 2500, maxCents: 5000 },
  "50_100": { minCents: 5001, maxCents: 10000 },
  "100_plus": { minCents: 10001 },
};

function normalizeSortParam(raw: string | null, hasQuery: boolean): CatalogSort {
  switch ((raw ?? "").trim().toLowerCase()) {
    case "relevance":
      return "relevance";
    case "featured":
      return "featured";
    case "price_asc":
      return "price_asc";
    case "price_desc":
      return "price_desc";
    case "title_asc":
      return "title_asc";
    case "title_desc":
      return "title_desc";
    case "newest":
      return "newest";
    case "discount_desc":
      return "discount_desc";
    default:
      return hasQuery ? "relevance" : "featured";
  }
}

function normalizePriceBand(raw: string | null): PriceBand {
  if (raw === "under_25" || raw === "25_50" || raw === "50_100" || raw === "100_plus") {
    return raw;
  }
  return "all";
}

export function StoreCatalogPage() {
  const { slug, branding, catalog, categories, setCartDirect, openCartDrawer } = useStorefront();
  const { categoryId } = useParams<{ categoryId?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const query = searchParams.get("q") ?? "";
  const selectedTag = (searchParams.get("tag") ?? "").trim().toLowerCase();
  const sortParam = searchParams.get("sort");
  const sortBy = normalizeSortParam(sortParam, Boolean(query.trim()));
  const priceBand = normalizePriceBand(searchParams.get("price"));
  const inStockOnly = searchParams.get("in_stock") === "1";
  const currentPage = Math.max(1, Number.parseInt(searchParams.get("page") ?? "1", 10) || 1);

  const activeCategoryLabel = useMemo(() => {
    if (!categoryId) return null;
    const targetSlug = toCollectionSlug(categoryId);
    return categories.find((cat) => toCollectionSlug(cat) === targetSlug) ?? categoryId;
  }, [categories, categoryId]);

  usePageSeo({
    title: `${activeCategoryLabel ? `${activeCategoryLabel} — ` : "Products — "}${branding.storeName || slug} | GALX`,
    description: `Browse ${activeCategoryLabel ? `${activeCategoryLabel} products` : "all products"} from ${branding.storeName || slug} on GALX.`,
    jsonLd: {
      "@type": "CollectionPage",
      name: `${branding.storeName || slug} Catalog`,
      url: `https://galx.ai/store/${encodeURIComponent(slug)}/products`,
    },
  });

  const { toast } = useToast();
  const { t, formatMoney } = useI18n();
  const { announce } = useAccessibility();

  const [items, setItems] = useState<CmsProductRecord[]>(catalog);
  const [totalCount, setTotalCount] = useState<number>(catalog.length);
  const [facetCounts, setFacetCounts] = useState<Record<string, number>>({});
  const [searchDraft, setSearchDraft] = useState(query);
  const [debouncedQuery, setDebouncedQuery] = useState(query);
  const [loading, setLoading] = useState(false);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  useEffect(() => {
    setSearchDraft(query);
    setDebouncedQuery(query);
  }, [query]);

  useEffect(() => {
    if (searchDraft === query) return;
    const timer = window.setTimeout(() => {
      updateQuery(searchDraft);
    }, 220);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchDraft]);

  const catalogById = useMemo(
    () => new Map(catalog.map((p) => [p.product_id, p])),
    [catalog],
  );

  const localCategoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of catalog) {
      counts[p.category] = (counts[p.category] ?? 0) + 1;
    }
    return counts;
  }, [catalog]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const bounds = PRICE_BAND_BOUNDS[priceBand];
    const isDefaultPage1 =
      !debouncedQuery.trim() && !categoryId && !selectedTag &&
      priceBand === "all" && !inStockOnly && sortBy === "featured" && currentPage === 1;
    if (isDefaultPage1 && catalog.length > 0) {
      setItems(catalog.slice(0, PAGE_SIZE));
      setTotalCount(catalog.length);
      setLoading(false);
      return;
    }

    async function loadFiltered() {
      setLoading(true);
      try {
        const res = await queryStoreCatalog(
          slug,
          {
            q: debouncedQuery.trim() || undefined,
            category: categoryId || undefined,
            tag: selectedTag || undefined,
            sort: sortBy,
            minPriceCents: bounds.minCents,
            maxPriceCents: bounds.maxCents,
            inStock: inStockOnly || undefined,
            page: currentPage,
            pageSize: PAGE_SIZE,
          },
          controller.signal,
        );
        if (active && !controller.signal.aborted) {
          setItems(
            res.items.map((item) => {
              const full = catalogById.get(item.product_id);
              return full ? { ...item, ...full, available_qty: item.available_qty ?? full.available_qty } : item;
            }),
          );
          setTotalCount(res.total);
          if (Object.keys(res.categories).length > 0) setFacetCounts(res.categories);
        }
      } catch {
        if (active && !controller.signal.aborted) {
          const targetSlug = categoryId ? toCollectionSlug(categoryId) : "";
          let filtered = catalog.filter((p) => {
            if (targetSlug && toCollectionSlug(p.category) !== targetSlug) return false;
            if (debouncedQuery.trim() && scoreProductQuery(p, debouncedQuery) === null) return false;
            if (selectedTag && !(p.tags ?? []).some((tg) => tg.toLowerCase() === selectedTag)) return false;
            if (bounds.minCents !== undefined && p.price_cents < bounds.minCents) return false;
            if (bounds.maxCents !== undefined && p.price_cents > bounds.maxCents) return false;
            return !(inStockOnly && p.available_qty !== undefined && p.available_qty <= 0);
          });
          if (sortBy === "price_asc") filtered = [...filtered].sort((a, b) => a.price_cents - b.price_cents);
          else if (sortBy === "price_desc") filtered = [...filtered].sort((a, b) => b.price_cents - a.price_cents);
          else if (sortBy === "title_asc") filtered = [...filtered].sort((a, b) => a.title.localeCompare(b.title));
          else if (sortBy === "title_desc") filtered = [...filtered].sort((a, b) => b.title.localeCompare(a.title));
          setTotalCount(filtered.length);
          const start = (currentPage - 1) * PAGE_SIZE;
          setItems(filtered.slice(start, start + PAGE_SIZE));
        }
      } finally {
        if (active && !controller.signal.aborted) setLoading(false);
      }
    }

    void loadFiltered();
    return () => {
      active = false;
      controller.abort();
    };
  }, [
    slug,
    debouncedQuery,
    categoryId,
    selectedTag,
    sortBy,
    priceBand,
    inStockOnly,
    currentPage,
    catalog,
    catalogById,
  ]);

  const storeTags = useMemo(() => {
    const scope = categoryId
      ? catalog.filter((p) => toCollectionSlug(p.category) === toCollectionSlug(categoryId))
      : catalog;
    const counts = new Map<string, number>();
    for (const prod of scope) {
      for (const tg of prod.tags ?? []) {
        const clean = tg.trim().toLowerCase();
        if (clean) counts.set(clean, (counts.get(clean) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
  }, [catalog, categoryId]);

  function setParamUpdates(mutate: (params: URLSearchParams) => void) {
    const nextParams = new URLSearchParams(searchParams);
    mutate(nextParams);
    setSearchParams(nextParams, { replace: true });
  }

  function updateQuery(next: string) {
    setParamUpdates((p) => {
      if (next.trim()) p.set("q", next);
      else p.delete("q");
      p.delete("page");
    });
  }

  function updateTag(nextTag: string) {
    setParamUpdates((p) => {
      if (nextTag && nextTag !== selectedTag) p.set("tag", nextTag);
      else p.delete("tag");
      p.delete("page");
    });
  }

  function updateSort(nextSort: CatalogSort) {
    setParamUpdates((p) => {
      if (nextSort === "featured" && !query.trim()) p.delete("sort");
      else if (nextSort === "relevance" && query.trim()) p.delete("sort");
      else p.set("sort", nextSort);
      p.delete("page");
    });
  }

  function updatePriceBand(nextBand: PriceBand) {
    setParamUpdates((p) => {
      if (nextBand === "all") p.delete("price");
      else p.set("price", nextBand);
      p.delete("page");
    });
  }

  function toggleInStock() {
    setParamUpdates((p) => {
      if (inStockOnly) p.delete("in_stock");
      else p.set("in_stock", "1");
      p.delete("page");
    });
  }

  function goToPage(page: number) {
    setParamUpdates((p) => {
      if (page <= 1) p.delete("page");
      else p.set("page", String(page));
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function clearFilters() {
    if (categoryId) {
      navigate(ROUTES.storeProducts(slug));
      return;
    }
    setSearchParams(new URLSearchParams(), { replace: true });
  }

  async function handleAdd(productId: string, title?: string) {
    setAddingId(productId);
    try {
      const nextCart = await addToStoreCart(slug, { product_id: productId, quantity: 1 });
      setCartDirect(nextCart);
      openCartDrawer();
      announce(
        title
          ? `${t("store.home.addToCart")}: ${title}`
          : t("store.cart.updatedAnnouncement"),
      );
    } catch (err) {
      toast({
        kind: "error",
        title: t("store.home.addError"),
        description: err instanceof Error ? err.message : t("common.errorTitle"),
      });
    } finally {
      setAddingId(null);
    }
  }

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const rangeStart = totalCount === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(totalCount, currentPage * PAGE_SIZE);
  const activeFilterCount = countActiveCatalogFilters({
    categoryId,
    query,
    selectedTag,
    priceBand,
    inStockOnly,
  });
  const hasActiveFilters = activeFilterCount > 0 || Boolean(sortParam);
  const priceBandLabel = (band: PriceBand): string => {
    const cur = branding.currency || "USD";
    if (band === "under_25") return t("store.ext.catalog.priceUnder", { amount: formatMoney(2500, cur) });
    if (band === "25_50") return t("store.ext.catalog.priceRange", { min: formatMoney(2500, cur), max: formatMoney(5000, cur) });
    if (band === "50_100") return t("store.ext.catalog.priceRange", { min: formatMoney(5000, cur), max: formatMoney(10000, cur) });
    if (band === "100_plus") return t("store.ext.catalog.priceOver", { amount: formatMoney(10000, cur) });
    return t("common.all");
  };
  const sortOptions = useMemo(() => {
    const opts: Array<{ value: CatalogSort; label: string }> = [
      { value: "featured", label: t("events.ext.featured") },
      { value: "price_asc", label: t("store.ext.catalog.sortPriceAsc") },
      { value: "price_desc", label: t("store.ext.catalog.sortPriceDesc") },
      { value: "title_asc", label: t("store.ext.catalog.sortAZ") },
      { value: "title_desc", label: t("store.ext.catalog.sortZA") },
      { value: "newest", label: t("store.ext.media.sortNewest") },
      { value: "discount_desc", label: t("store.ext.catalog.sortSavings") },
    ];
    return query.trim()
      ? [{ value: "relevance" as CatalogSort, label: t("store.ext.catalog.sortBestMatch") }, ...opts]
      : opts;
  }, [query, t]);
  const priceBandOptions = useMemo(
    () => (Object.keys(PRICE_BAND_BOUNDS) as PriceBand[]).map((value) => ({ value, label: priceBandLabel(value) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, formatMoney, branding.currency],
  );

  const countForCategory = (cat: string) =>
    facetCounts[cat] ?? localCategoryCounts[cat] ?? undefined;

  return (
    <div className="space-y-5">
      <nav aria-label={t("store.nav.breadcrumbAria")}>
        <ol className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <li>
            <Link
              to={ROUTES.storeRoot(slug)}
              className="rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {branding.storeName || slug}
            </Link>
          </li>
          <ChevronRight className="h-3.5 w-3.5 shrink-0 rtl:rotate-180" aria-hidden="true" />
          {activeCategoryLabel ? (
            <>
              <li>
                <Link
                  to={ROUTES.storeProducts(slug)}
                  className="rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {t("store.catalog.allProducts")}
                </Link>
              </li>
              <ChevronRight className="h-3.5 w-3.5 shrink-0 rtl:rotate-180" aria-hidden="true" />
              <li>
                <span className="font-medium text-foreground" aria-current="page">
                  {activeCategoryLabel}
                </span>
              </li>
            </>
          ) : (
            <li>
              <span className="font-medium text-foreground" aria-current="page">
                {t("store.catalog.allProducts")}
              </span>
            </li>
          )}
        </ol>
      </nav>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            {activeCategoryLabel
              ? activeCategoryLabel
              : query.trim()
                ? t("store.catalog.searchTitle", { query: query.trim() })
                : t("store.catalog.allProducts")}
          </h1>
          <p className="text-xs text-muted-foreground">
            {totalCount > 0
              ? t("store.ext.catalog.showingRange", { start: rangeStart, end: rangeEnd, total: totalCount })
              : t("store.catalog.emptyTitle")}
          </p>
        </div>

        <div
          className="flex w-full flex-nowrap gap-2 overflow-x-auto pb-1 sm:w-auto sm:flex-wrap sm:pb-0"
          role="navigation"
          aria-label={t("store.footer.collections")}
        >
          <Link
            to={ROUTES.storeProducts(slug)}
            aria-current={!categoryId && !query ? "page" : undefined}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              !categoryId && !query
                ? "border-primary bg-accent text-accent-foreground"
                : "border-border hover:bg-muted"
            }`}
          >
            {t("common.all")} ({catalog.length})
          </Link>
          {categories.map((cat) => {
            const isCurrent =
              Boolean(categoryId) &&
              toCollectionSlug(categoryId!) === toCollectionSlug(cat) &&
              !query;
            const catCount = countForCategory(cat);
            return (
              <Link
                key={cat}
                to={ROUTES.storeCollections(slug, cat)}
                aria-current={isCurrent ? "page" : undefined}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  isCurrent
                    ? "border-primary bg-accent text-accent-foreground"
                    : "border-border hover:bg-muted"
                }`}
              >
                {cat}
                {catCount !== undefined ? ` (${catCount})` : ""}
              </Link>
            );
          })}
        </div>
      </div>

      {/* Mobile Sticky Filter & Sort Pill Bar */}
      <StoreCatalogMobileFilterBar
        open={mobileFiltersOpen}
        onOpen={() => setMobileFiltersOpen(true)}
        activeFilterCount={activeFilterCount}
        inStockOnly={inStockOnly}
        onToggleInStock={toggleInStock}
        sortBy={sortBy}
        sortOptions={sortOptions}
        onSelectSort={(val) => updateSort(val as CatalogSort)}
      />

      {/* Desktop Shopify / Amazon Search, Price Band, Availability & Sort Toolbar */}
      <div className="hidden lg:block">
      <FilterToolbar
        searchValue={searchDraft}
        onSearchChange={setSearchDraft}
        searchPlaceholder={
          activeCategoryLabel
            ? t("store.ext.search.inCategory", { category: activeCategoryLabel })
            : t("store.nav.searchPlaceholder")
        }
        searchAriaLabel={t("store.nav.searchLabel")}
        totalCount={catalog.length}
        filteredCount={totalCount}
        hasActiveFilters={false}
      >
        <Select
          aria-label={t("store.ext.catalog.filterPriceAria")}
          value={priceBand}
          onChange={(e) => updatePriceBand(e.target.value as PriceBand)}
          className="h-9 w-auto text-xs"
        >
          {priceBandOptions.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </Select>

        <button
          type="button"
          aria-pressed={inStockOnly}
          onClick={toggleInStock}
          className={`inline-flex h-9 shrink-0 items-center rounded-lg border px-3 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
            inStockOnly
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border bg-background text-foreground hover:bg-muted"
          }`}
        >
          {t("store.ext.catalog.inStockOnly")}
        </button>

        <Select
          aria-label={t("store.ext.catalog.sortAria")}
          value={sortBy}
          onChange={(e) => updateSort(e.target.value as CatalogSort)}
          className="h-9 w-auto text-xs"
        >
          {sortOptions.map((opt) => (
            <option key={opt.value} value={opt.value}>{opt.label}</option>
          ))}
        </Select>
      </FilterToolbar>
      </div>

      <StoreCatalogActiveChips
        slug={slug}
        activeCategoryLabel={activeCategoryLabel}
        query={query}
        priceBand={priceBand}
        priceBandLabel={priceBandLabel(priceBand)}
        inStockOnly={inStockOnly}
        selectedTag={selectedTag}
        onClearQuery={() => updateQuery("")}
        onClearPrice={() => updatePriceBand("all")}
        onToggleInStock={toggleInStock}
        onClearTag={() => updateTag("")}
        onClearAll={clearFilters}
      />

      {storeTags.length > 0 && (
        <div className="hidden flex-wrap items-center gap-1.5 lg:flex" aria-label={t("store.ext.catalog.topics")}>
          <span className="text-[11px] font-medium text-muted-foreground me-1">{t("store.ext.catalog.topics")}:</span>
          {storeTags.slice(0, 14).map(({ tag, count }) => {
            const active = selectedTag === tag;
            return (
              <button
                key={tag}
                type="button"
                aria-pressed={active}
                onClick={() => updateTag(tag)}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground"
                }`}
              >
                #{tag}
                <span className="opacity-70">({count})</span>
              </button>
            );
          })}
        </div>
      )}

      {loading ? (
        <LoadingState label={t("store.catalog.searching")} />
      ) : items.length === 0 ? (
        <EmptyState
          title={t("store.catalog.emptyTitle")}
          description={t("store.catalog.emptyDesc")}
          action={
            hasActiveFilters ? (
              <div className="flex flex-wrap items-center justify-center gap-2">
                {categoryId && query.trim() && (
                  <Link
                    to={`${ROUTES.storeProducts(slug)}?q=${encodeURIComponent(query.trim())}`}
                    className="inline-flex h-8 items-center rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90"
                  >
                    {t("store.ext.search.viewAll", { query: query.trim() })}
                  </Link>
                )}
                <Button size="sm" variant="outline" onClick={clearFilters}>
                  {t("store.ext.catalog.clearFilters")}
                </Button>
              </div>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {items.map((product) => {
              const hasVariants = Boolean(product.variants && product.variants.length > 0);
              const outOfStock =
                product.available_qty !== undefined && product.available_qty <= 0;
              const lowStock =
                product.available_qty !== undefined &&
                product.available_qty > 0 &&
                product.available_qty <= 5;
              const compareAt = product.compare_at_price_cents ?? 0;
              const onSale = compareAt > product.price_cents;
              const discountPct = onSale
                ? Math.round(((compareAt - product.price_cents) / compareAt) * 100)
                : 0;
              return (
                <Card key={product.product_id} className="flex flex-col justify-between overflow-hidden">
                  <CardBody className="space-y-2.5 p-3 sm:space-y-3 sm:p-5">
                    <div className="relative">
                      <Link
                        to={ROUTES.storeProductDetail(slug, product.slug || product.product_id)}
                        tabIndex={-1}
                        aria-hidden="true"
                        className="flex aspect-4/3 items-center justify-center overflow-hidden rounded-lg bg-muted/60 text-muted-foreground"
                      >
                        {product.media?.[0]?.url ? (
                          <img
                            src={resolveCdnImageUrl(product.media[0].url)}
                            alt={product.media[0].alt_text || product.title}
                            className="h-full w-full rounded-lg object-contain p-2 transition-transform duration-200 hover:scale-[1.03]"
                          />
                        ) : (
                          <ShoppingBag className="h-8 w-8 opacity-40" aria-hidden="true" />
                        )}
                      </Link>
                      <div className="pointer-events-none absolute start-2 top-2 flex flex-wrap gap-1">
                        {onSale && discountPct > 0 && (
                          <Badge tone="success">{t("store.ext.product.savePct", { pct: discountPct })}</Badge>
                        )}
                        {outOfStock && <Badge tone="destructive">{t("store.ext.product.outOfStock")}</Badge>}
                        {lowStock && (
                          <Badge tone="warning">{t("store.ext.product.onlyLeft", { count: product.available_qty ?? 0 })}</Badge>
                        )}
                      </div>
                    </div>
                    <div>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                        <span>{product.category}</span>
                        {product.sku && (
                          <span className="truncate font-mono text-[10px] opacity-80">
                            {product.sku}
                          </span>
                        )}
                      </div>
                      <Link
                        to={ROUTES.storeProductDetail(slug, product.slug || product.product_id)}
                        className="mt-0.5 block rounded-sm font-semibold hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {product.title}
                      </Link>
                      <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                        {product.summary}
                      </p>
                      {product.tags && product.tags.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {product.tags.slice(0, 3).map((tag) => (
                            <button
                              key={tag}
                              type="button"
                              onClick={() => updateTag(tag)}
                              className="rounded-full border border-border bg-muted/40 px-2 py-0.5 font-mono text-[10px] text-muted-foreground hover:border-primary/40 hover:text-foreground cursor-pointer"
                            >
                              #{tag}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </CardBody>
                  <div className="flex flex-col gap-2 border-t border-border px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:py-3">
                    <div className="flex items-baseline gap-1.5">
                      <span className="font-semibold">
                        {formatMoney(product.price_cents, product.currency)}
                      </span>
                      {onSale && (
                        <span className="text-[11px] text-muted-foreground line-through">
                          {formatMoney(compareAt, product.currency)}
                        </span>
                      )}
                    </div>
                    {outOfStock ? (
                      <span className="text-xs font-medium text-muted-foreground">{t("store.ext.product.outOfStock")}</span>
                    ) : hasVariants ? (
                      <Link
                        to={ROUTES.storeProductDetail(slug, product.slug || product.product_id)}
                        className="inline-flex h-8 items-center rounded-lg border border-border bg-background px-3 text-xs font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {t("store.ext.product.selectOptions")}
                      </Link>
                    ) : (
                      <Button
                        size="sm"
                        loading={addingId === product.product_id}
                        aria-label={t("store.home.addToCartAria", { title: product.title })}
                        onClick={() => void handleAdd(product.product_id, product.title)}
                      >
                        {t("store.home.addToCart")}
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>

          {totalPages > 1 && (
            <nav
              aria-label={t("store.ext.catalog.paginationAria")}
              className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-xs"
            >
              <span className="text-muted-foreground">
                {t("store.ext.catalog.pageSummary", { page: currentPage, totalPages, count: totalCount })}
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={currentPage <= 1}
                  onClick={() => goToPage(currentPage - 1)}
                >
                  <ChevronLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
                  {t("common.previous")}
                </Button>
                {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((pageNum) => (
                  <Button
                    key={pageNum}
                    size="sm"
                    variant={pageNum === currentPage ? "primary" : "outline"}
                    aria-current={pageNum === currentPage ? "page" : undefined}
                    onClick={() => goToPage(pageNum)}
                  >
                    {pageNum}
                  </Button>
                ))}
                <Button
                  size="sm"
                  variant="outline"
                  disabled={currentPage >= totalPages}
                  onClick={() => goToPage(currentPage + 1)}
                >
                  {t("common.next")}
                  <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
                </Button>
              </div>
            </nav>
          )}
        </>
      )}
      <StoreCatalogMobileFilterSheet
        open={mobileFiltersOpen}
        onClose={() => setMobileFiltersOpen(false)}
        searchDraft={searchDraft}
        onSearchChange={setSearchDraft}
        searchPlaceholder={activeCategoryLabel ? t("store.ext.search.inCategory", { category: activeCategoryLabel }) : t("store.nav.searchPlaceholder")}
        priceBand={priceBand}
        priceBandOptions={priceBandOptions}
        onSelectPriceBand={updatePriceBand}
        inStockOnly={inStockOnly}
        onToggleInStock={toggleInStock}
        sortBy={sortBy}
        sortOptions={sortOptions}
        onSelectSort={(val) => updateSort(val as CatalogSort)}
        storeTags={storeTags}
        selectedTag={selectedTag}
        onSelectTag={updateTag}
        totalCount={totalCount}
        hasActiveFilters={hasActiveFilters}
        onClearAll={clearFilters}
      />
    </div>
  );
}
