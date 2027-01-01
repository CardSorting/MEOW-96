// [LAYER: UI]
import { useRef } from "react";
import { Check, Search, SlidersHorizontal, X } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { useI18n } from "@/i18n/context";
import { ROUTES } from "@/lib/routes";
import { useFocusTrap } from "@/lib/use-focus-trap";
import type { MobilePriceBand } from "./storefrontMobileHelpers";

interface MobileCatalogSortOption {
  value: string;
  label: string;
}

interface MobilePriceBandOption {
  value: MobilePriceBand;
  label: string;
}

interface StoreCatalogMobileFilterSheetProps {
  open: boolean;
  onClose: () => void;
  searchDraft: string;
  onSearchChange: (next: string) => void;
  searchPlaceholder: string;
  priceBand: MobilePriceBand;
  priceBandOptions: MobilePriceBandOption[];
  onSelectPriceBand: (next: MobilePriceBand) => void;
  inStockOnly: boolean;
  onToggleInStock: () => void;
  sortBy: string;
  sortOptions: MobileCatalogSortOption[];
  onSelectSort: (next: string) => void;
  storeTags: Array<{ tag: string; count: number }>;
  selectedTag: string;
  onSelectTag: (tag: string) => void;
  totalCount: number;
  hasActiveFilters: boolean;
  onClearAll: () => void;
}

interface StoreCatalogMobileFilterBarProps {
  open: boolean;
  onOpen: () => void;
  activeFilterCount: number;
  inStockOnly: boolean;
  onToggleInStock: () => void;
  sortBy: string;
  sortOptions: MobileCatalogSortOption[];
  onSelectSort: (next: string) => void;
}

export function StoreCatalogMobileFilterBar({
  open,
  onOpen,
  activeFilterCount,
  inStockOnly,
  onToggleInStock,
  sortBy,
  sortOptions,
  onSelectSort,
}: StoreCatalogMobileFilterBarProps) {
  const { t } = useI18n();
  return (
    <div className="sticky top-[9.125rem] z-10 -mx-4 flex items-center gap-2 border-y border-border/70 bg-background/95 px-4 py-2 backdrop-blur sm:top-[9.625rem] sm:-mx-6 sm:px-6 md:top-[6rem] lg:hidden">
      <button
        type="button"
        onClick={onOpen}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-xs font-semibold text-foreground shadow-2xs hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <SlidersHorizontal className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
        <span>{t("store.ext.catalog.filterSort")}</span>
        {activeFilterCount > 0 && (
          <span className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-bold leading-none text-primary-foreground">
            {activeFilterCount}
          </span>
        )}
      </button>

      <button
        type="button"
        aria-pressed={inStockOnly}
        onClick={onToggleInStock}
        className={`inline-flex min-h-[40px] shrink-0 cursor-pointer items-center rounded-full border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
          inStockOnly
            ? "border-primary bg-primary text-primary-foreground"
            : "border-border bg-card text-foreground hover:bg-muted"
        }`}
      >
        {t("store.ext.product.inStock")}
      </button>

      <div className="ms-auto min-w-0">
        <select
          aria-label={t("store.ext.catalog.sortAria")}
          value={sortBy}
          onChange={(e) => onSelectSort(e.target.value)}
          className="h-10 max-w-[140px] truncate rounded-full border border-border bg-card px-3 text-base font-medium text-foreground sm:text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {sortOptions.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

export function StoreCatalogActiveChips({
  slug,
  activeCategoryLabel,
  query,
  priceBand,
  priceBandLabel,
  inStockOnly,
  selectedTag,
  onClearQuery,
  onClearPrice,
  onToggleInStock,
  onClearTag,
  onClearAll,
}: {
  slug: string;
  activeCategoryLabel: string | null;
  query: string;
  priceBand: MobilePriceBand;
  priceBandLabel: string;
  inStockOnly: boolean;
  selectedTag: string;
  onClearQuery: () => void;
  onClearPrice: () => void;
  onToggleInStock: () => void;
  onClearTag: () => void;
  onClearAll: () => void;
}) {
  const { t } = useI18n();
  if (!query.trim() && !selectedTag && priceBand === "all" && !inStockOnly && !activeCategoryLabel) {
    return null;
  }
  const chipCls =
    "inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-full border border-border bg-muted/50 px-2.5 py-0.5 text-[11px] font-medium hover:bg-muted cursor-pointer";
  return (
    <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 text-xs sm:flex-wrap sm:pb-0" aria-label={t("store.ext.catalog.filterSort")}>
      {activeCategoryLabel && (
        <Link
          to={`${ROUTES.storeProducts(slug)}${query.trim() ? `?q=${encodeURIComponent(query.trim())}` : ""}`}
          className={chipCls}
        >
          {activeCategoryLabel}
          <X className="h-3 w-3" aria-hidden="true" />
        </Link>
      )}
      {query.trim() && (
        <button type="button" onClick={onClearQuery} className={chipCls}>
          &ldquo;{query.trim()}&rdquo;
          <X className="h-3 w-3" aria-hidden="true" />
        </button>
      )}
      {priceBand !== "all" && (
        <button type="button" onClick={onClearPrice} className={chipCls}>
          {priceBandLabel}
          <X className="h-3 w-3" aria-hidden="true" />
        </button>
      )}
      {inStockOnly && (
        <button type="button" onClick={onToggleInStock} className={chipCls}>
          {t("store.ext.catalog.inStockOnly")}
          <X className="h-3 w-3" aria-hidden="true" />
        </button>
      )}
      {selectedTag && (
        <button type="button" onClick={onClearTag} className={`${chipCls} font-mono`}>
          #{selectedTag}
          <X className="h-3 w-3" aria-hidden="true" />
        </button>
      )}
      <button
        type="button"
        onClick={onClearAll}
        className="ms-1 shrink-0 text-[11px] font-semibold text-primary hover:underline cursor-pointer"
      >
        {t("store.ext.catalog.clearFilters")}
      </button>
    </div>
  );
}

export function StoreCatalogMobileFilterSheet({
  open,
  onClose,
  searchDraft,
  onSearchChange,
  searchPlaceholder,
  priceBand,
  priceBandOptions,
  onSelectPriceBand,
  inStockOnly,
  onToggleInStock,
  sortBy,
  sortOptions,
  onSelectSort,
  storeTags,
  selectedTag,
  onSelectTag,
  totalCount,
  hasActiveFilters,
  onClearAll,
}: StoreCatalogMobileFilterSheetProps) {
  const { t } = useI18n();
  const sheetRef = useRef<HTMLDivElement>(null);

  useFocusTrap(sheetRef, {
    active: open,
    onEscape: onClose,
    lockScroll: true,
  });

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end lg:hidden">
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-black/45 backdrop-blur-[1px]"
      />
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-label={t("store.ext.catalog.filterSort")}
        className="relative z-10 flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-2xl border-t border-border bg-card shadow-2xl"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-border px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <SlidersHorizontal className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>{t("store.ext.catalog.filterSort")}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("common.close")}
            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4">
          <div className="space-y-1.5">
            <label htmlFor="mobile-catalog-search" className="text-xs font-semibold text-foreground">
              {t("common.search")}
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                id="mobile-catalog-search"
                type="search"
                value={searchDraft}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={searchPlaceholder}
                className="h-11 w-full rounded-lg border border-input bg-background ps-9 pe-9 text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              {searchDraft && (
                <button
                  type="button"
                  aria-label={t("store.kb.clearSearch")}
                  onClick={() => onSearchChange("")}
                  className="absolute end-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-muted"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold text-foreground">{t("store.ext.catalog.sortAria")}</div>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t("store.ext.catalog.sortAria")}>
              {sortOptions.map((opt) => {
                const active = sortBy === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onSelectSort(opt.value)}
                    className={`flex min-h-[44px] cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-start text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      active
                        ? "border-primary bg-primary/10 text-primary font-semibold"
                        : "border-border bg-background text-foreground hover:bg-muted/60"
                    }`}
                  >
                    <span className="truncate">{opt.label}</span>
                    {active && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-semibold text-foreground">{t("store.ext.catalog.filterPriceAria")}</div>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("store.ext.catalog.filterPriceAria")}>
              {priceBandOptions.map((band) => {
                const active = priceBand === band.value;
                return (
                  <button
                    key={band.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onSelectPriceBand(band.value)}
                    className={`min-h-[40px] cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background text-foreground hover:bg-muted"
                    }`}
                  >
                    {band.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-border bg-muted/20 px-3.5 py-3">
            <div>
              <div className="text-xs font-semibold text-foreground">{t("store.ext.catalog.inStockOnly")}</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={inStockOnly}
              onClick={onToggleInStock}
              className={`inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                inStockOnly ? "bg-primary justify-end" : "bg-muted-foreground/30 justify-start"
              }`}
            >
              <span className="h-6 w-6 rounded-full bg-background shadow-sm" />
            </button>
          </div>

          {storeTags.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-foreground">{t("store.ext.catalog.topics")}</div>
              <div className="flex flex-wrap gap-2">
                {storeTags.slice(0, 14).map(({ tag, count }) => {
                  const active = selectedTag === tag;
                  return (
                    <button
                      key={tag}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onSelectTag(tag)}
                      className={`inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-full border px-3 py-1 font-mono text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground"
                      }`}
                    >
                      #{tag}
                      <span className="opacity-70">({count})</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2.5 border-t border-border bg-card px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          {hasActiveFilters && (
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={() => {
                onClearAll();
                onClose();
              }}
              className="shrink-0"
            >
              {t("store.ext.catalog.clearFilters")}
            </Button>
          )}
          <Button type="button" size="lg" onClick={onClose} className="flex-1">
            {t("store.catalog.count", { count: totalCount })}
          </Button>
        </div>
      </div>
    </div>
  );
}
