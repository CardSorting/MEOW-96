// [LAYER: UI]
import {
  AlertCircle,
  ArrowRight,
  Layers,
  Loader2,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Store,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useI18n } from "@/i18n/context";
import { cn } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import type { DiscoverFormat, DiscoverSort } from "./discoverData";
import type { PriceFilter } from "./DiscoverFiltersSidebar";

interface QuickFilterOption {
  id: string;
  label: string;
  active: boolean;
  onClick: () => void;
}

export function DiscoverQuickFilterBar({
  sortBy,
  priceFilter,
  selectedFormats,
  savedOnly,
  onSelectPreset,
  onClearAll,
}: {
  sortBy: DiscoverSort;
  priceFilter: PriceFilter;
  selectedFormats: DiscoverFormat[];
  savedOnly: boolean;
  onSelectPreset: (preset: {
    sort?: DiscoverSort;
    price?: PriceFilter;
    format?: DiscoverFormat | null;
  }) => void;
  onClearAll: () => void;
}) {
  const { t } = useI18n();
  const isAll =
    !savedOnly &&
    sortBy === "trending" &&
    priceFilter === "all" &&
    selectedFormats.length === 0;

  const options: QuickFilterOption[] = [
    { id: "all", label: t("common.all"), active: isAll, onClick: onClearAll },
    {
      id: "best_selling",
      label: t("discover.bestSellers"),
      active: sortBy === "best_selling",
      onClick: () =>
        onSelectPreset({
          sort: sortBy === "best_selling" ? "trending" : "best_selling",
        }),
    },
    {
      id: "free",
      label: t("store.checkout.free"),
      active: priceFilter === "free",
      onClick: () => onSelectPreset({ price: priceFilter === "free" ? "all" : "free" }),
    },
    {
      id: "under_20",
      label: t("discover.priceUnder", { amount: "$20" }),
      active: priceFilter === "under_20",
      onClick: () => onSelectPreset({ price: priceFilter === "under_20" ? "all" : "under_20" }),
    },
    {
      id: "newest",
      label: t("discover.sort.newest"),
      active: sortBy === "newest",
      onClick: () => onSelectPreset({ sort: sortBy === "newest" ? "trending" : "newest" }),
    },
    {
      id: "digital",
      label: t("discover.fmt.digital"),
      active: selectedFormats.includes("digital"),
      onClick: () =>
        onSelectPreset({ format: selectedFormats.includes("digital") ? null : "digital" }),
    },
    {
      id: "physical",
      label: t("discover.fmt.physical"),
      active: selectedFormats.includes("physical"),
      onClick: () =>
        onSelectPreset({ format: selectedFormats.includes("physical") ? null : "physical" }),
    },
    {
      id: "membership",
      label: t("discover.fmt.membership"),
      active: selectedFormats.includes("membership"),
      onClick: () =>
        onSelectPreset({ format: selectedFormats.includes("membership") ? null : "membership" }),
    },
  ];

  return (
    <div
      role="region"
      aria-label={t("discover.filters")}
      className="mt-4 flex items-center gap-2 overflow-x-auto pb-1"
    >
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          aria-pressed={opt.active}
          onClick={opt.onClick}
          className={cn(
            "shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            opt.active
              ? "border-primary bg-primary text-primary-foreground shadow-2xs"
              : "border-border bg-card text-foreground hover:border-primary/40 hover:bg-muted/60",
          )}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export function DiscoverGridSkeleton({ viewMode }: { viewMode: "products" | "stores" | "microapps" }) {
  const { t } = useI18n();
  const cols = viewMode === "stores" ? "sm:grid-cols-2" : "sm:grid-cols-2 xl:grid-cols-3";
  const count = viewMode === "stores" ? 4 : 6;
  return (
    <div className={cn("grid gap-5", cols)} aria-busy="true" aria-label={t("common.loading")}>
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm"
        >
          <div className="aspect-[16/10] w-full animate-pulse bg-muted/60" />
          <div className="space-y-2.5 p-4">
            <div className="h-3 w-1/3 animate-pulse rounded bg-muted/70" />
            <div className="h-4 w-4/5 animate-pulse rounded bg-muted/80" />
            <div className="h-3 w-full animate-pulse rounded bg-muted/50" />
            <div className="mt-3 flex items-center justify-between pt-2">
              <div className="h-4 w-16 animate-pulse rounded bg-muted/70" />
              <div className="h-7 w-24 animate-pulse rounded-lg bg-muted/60" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export function DiscoverErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  const { t } = useI18n();
  return (
    <div
      role="alert"
      className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-xs text-foreground"
    >
      <div className="flex items-center gap-2.5">
        <AlertCircle className="h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
        <span>{message}</span>
      </div>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer"
      >
        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
        {t("common.retry")}
      </button>
    </div>
  );
}

export function DiscoverEmptyState({
  viewMode,
  hasActiveFilters,
  onResetFilters,
}: {
  viewMode: "products" | "stores" | "microapps";
  hasActiveFilters: boolean;
  onResetFilters: () => void;
}) {
  const { t } = useI18n();
  const noun =
    viewMode === "stores"
      ? t("discover.stores")
      : viewMode === "microapps"
        ? t("landing.shopper.interactiveApps")
        : t("console.nav.products");

  if (hasActiveFilters) {
    return (
      <div className="rounded-2xl border border-dashed border-border bg-card/60 p-12 text-center">
        <SlidersHorizontal className="mx-auto h-6 w-6 text-primary" aria-hidden="true" />
        <h2 className="mt-3 text-sm font-semibold text-foreground">
          {t("discover.empty.noMatching", { items: noun })}
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          {t("discover.empty.noMatchingDesc")}
        </p>
        <button
          type="button"
          onClick={onResetFilters}
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground cursor-pointer"
        >
          {t("discover.reset")}
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-border bg-card p-10 text-center shadow-xs">
      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-accent text-accent-foreground">
        <Store className="h-5 w-5" aria-hidden="true" />
      </div>
      <h2 className="mt-4 text-base font-bold text-foreground">
        {t("discover.empty.noLiveYet", { items: noun })}
      </h2>
      <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-muted-foreground">
        {t("discover.empty.noLiveYetDesc")}
      </p>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
        <Link
          to={`${ROUTES.consoleAuth}?tab=signup`}
          className="galx-cta-glow inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground"
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          {t("console.auth.submitSignup")}
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
        {viewMode !== "stores" && (
          <Link
            to={ROUTES.discoverStores}
            className="inline-flex h-9 items-center rounded-xl border border-border bg-background px-4 text-xs font-semibold text-foreground hover:bg-muted/70"
          >
            {t("landing.shopper.exploreStores")}
          </Link>
        )}
        {viewMode !== "products" && (
          <Link
            to={ROUTES.discover}
            className="inline-flex h-9 items-center rounded-xl border border-border bg-background px-4 text-xs font-semibold text-foreground hover:bg-muted/70"
          >
            {t("landing.shopper.browseProducts")}
          </Link>
        )}
      </div>
    </div>
  );
}

export function DiscoverLoadMoreFooter({
  shownCount,
  totalCount,
  hasMore,
  loadingMore,
  onLoadMore,
}: {
  shownCount: number;
  totalCount: number;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
}) {
  const { t, formatNumber } = useI18n();
  if (shownCount === 0) return null;
  return (
    <div className="mt-8 flex flex-col items-center gap-3 border-t border-border pt-6">
      <div className="font-mono text-xs text-muted-foreground">
        {t("discover.showingOfResults", {
          shown: formatNumber(shownCount),
          total: formatNumber(totalCount),
        })}
      </div>
      {hasMore && (
        <button
          type="button"
          onClick={onLoadMore}
          disabled={loadingMore}
          className="inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-card px-5 text-xs font-semibold text-foreground shadow-xs hover:border-primary/40 hover:bg-muted/60 disabled:opacity-60 cursor-pointer"
        >
          {loadingMore ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" aria-hidden="true" />
          ) : (
            <Layers className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          )}
          {loadingMore ? t("common.loading") : t("discover.loadMore")}
        </button>
      )}
    </div>
  );
}
