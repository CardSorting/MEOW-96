// [LAYER: UI]
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Bookmark,
  Flame,
  FolderOpen,
  Play,
  Star,
} from "lucide-react";
import { useI18n } from "@/i18n/context";
import { cn } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import {
  getCategoryLabel,
  getFormatLabel,
  type DiscoverCategory,
  type DiscoverProduct,
  type DiscoverStore,
} from "./discoverData";
import { DiscoverEmptyState } from "./DiscoverMarketplaceControls";
import { getMicroAppGenreLabel, type DiscoverMicroApp } from "./microAppsData";

interface DiscoverGridCardsProps {
  viewMode: "products" | "stores" | "microapps";
  products: DiscoverProduct[];
  stores: DiscoverStore[];
  microApps: DiscoverMicroApp[];
  savedIds: Record<string, boolean>;
  hasActiveFilters?: boolean;
  onToggleSaved: (id: string) => void;
  onResetFilters: () => void;
  onSelectStoreAndCollection: (storeSlug: string, collectionSlug?: string) => void;
  onSelectCategory: (cat: DiscoverCategory) => void;
}

export function DiscoverGridCards({
  viewMode,
  products,
  stores,
  microApps,
  savedIds,
  hasActiveFilters = false,
  onToggleSaved,
  onResetFilters,
  onSelectStoreAndCollection,
  onSelectCategory,
}: DiscoverGridCardsProps) {
  const { t, formatMoney, formatNumber } = useI18n();

  if (viewMode === "products") {
    if (products.length === 0) {
      return (
        <DiscoverEmptyState
          viewMode="products"
          hasActiveFilters={hasActiveFilters}
          onResetFilters={onResetFilters}
        />
      );
    }

    return (
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {products.map((product) => {
          const isSaved = Boolean(savedIds[product.id]);
          const detailUrl = ROUTES.discoverProductDetail(product.id, product.storeSlug);
          return (
            <article
              key={`${product.storeSlug}:${product.id}`}
              className="galx-card-glow group flex flex-col justify-between overflow-hidden rounded-2xl border border-border bg-card shadow-sm"
            >
              <div>
                <Link
                  to={detailUrl}
                  tabIndex={-1}
                  aria-hidden="true"
                  className="relative block aspect-[16/10] w-full overflow-hidden bg-background-darker"
                >
                  <img
                    src={product.coverImage}
                    alt={product.coverAlt}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                  />
                  <div className="absolute start-2.5 top-2.5 flex flex-wrap gap-1.5">
                    <span className="rounded-md bg-black/65 px-2 py-0.5 font-mono text-[10px] font-semibold text-white backdrop-blur-xs">
                      {getFormatLabel(product.format, t)}
                    </span>
                    {product.isNew && (
                      <span className="rounded-md bg-primary px-2 py-0.5 font-mono text-[10px] font-semibold text-primary-foreground">
                        {t("discover.card.new")}
                      </span>
                    )}
                  </div>
                </Link>
                <div className="relative">
                  <button
                    type="button"
                    aria-label={isSaved ? t("discover.card.unbookmarkAria") : t("discover.card.bookmarkAria")}
                    aria-pressed={isSaved}
                    onClick={() => onToggleSaved(product.id)}
                    className="absolute -top-9 end-2.5 inline-flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-xs transition-colors hover:bg-black/80 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Bookmark
                      className={cn("h-3.5 w-3.5", isSaved && "fill-current text-amber-400")}
                      aria-hidden="true"
                    />
                  </button>
                </div>

                <div className="p-4">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                    <Link
                      to={ROUTES.discoverStoreDetail(product.storeSlug)}
                      className="truncate font-medium text-foreground hover:text-primary hover:underline"
                    >
                      {product.storeName}
                    </Link>
                    {product.reviewCount > 0 ? (
                      <span className="inline-flex shrink-0 items-center gap-1 text-foreground">
                        <Star className="h-3 w-3 fill-amber-400 text-amber-400" aria-hidden="true" />
                        {product.rating.toFixed(1)} ({formatNumber(product.reviewCount)})
                      </span>
                    ) : product.salesCount > 0 ? (
                      <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[10px] text-primary">
                        <Flame className="h-3 w-3" aria-hidden="true" />
                        {t("discover.card.soldCount", { count: formatNumber(product.salesCount) })}
                      </span>
                    ) : null}
                  </div>

                  {/* Store Collection + Auto-Assigned Department Pills */}
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {product.collection && product.collectionSlug && (
                      <button
                        type="button"
                        onClick={() =>
                          onSelectStoreAndCollection(product.storeSlug, product.collectionSlug)
                        }
                        title={`${product.storeName} · ${product.collection}`}
                        className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/60 px-2 py-0.5 text-[10px] font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-accent cursor-pointer"
                      >
                        <FolderOpen className="h-2.5 w-2.5 text-primary" aria-hidden="true" />
                        <span className="max-w-[130px] truncate">{product.collection}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onSelectCategory(product.category)}
                      className="rounded-md bg-primary/10 px-2 py-0.5 font-mono text-[10px] font-medium text-primary transition-colors hover:bg-primary/20 cursor-pointer"
                    >
                      {getCategoryLabel(product.category, t)}
                    </button>
                  </div>

                  <h3 className="mt-2 line-clamp-2 text-sm font-semibold text-foreground">
                    <Link
                      to={detailUrl}
                      className="rounded-sm hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {product.title}
                    </Link>
                  </h3>
                  <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                    {product.summary}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-border bg-background-lighter px-4 py-3">
                <div className="flex items-baseline gap-1.5">
                  <span className="font-mono text-sm font-bold text-foreground">
                    {product.priceCents === 0
                      ? t("store.checkout.free")
                      : formatMoney(product.priceCents, product.currency)}
                  </span>
                  {product.originalPriceCents && (
                    <span className="font-mono text-[11px] text-muted-foreground line-through">
                      {formatMoney(product.originalPriceCents, product.currency)}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <Link
                    to={detailUrl}
                    className="rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-primary/50 hover:bg-accent hover:text-accent-foreground"
                  >
                    {t("discover.card.viewDetails")}
                  </Link>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    );
  }

  if (viewMode === "microapps") {
    if (microApps.length === 0) {
      return (
        <DiscoverEmptyState
          viewMode="microapps"
          hasActiveFilters={hasActiveFilters}
          onResetFilters={onResetFilters}
        />
      );
    }

    return (
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {microApps.map((app) => (
          <article
            key={app.id}
            className="galx-card-glow group flex flex-col justify-between overflow-hidden rounded-2xl border border-border bg-card shadow-sm"
          >
            <div>
              <Link
                to={ROUTES.discoverAppDetail(app.id)}
                tabIndex={-1}
                aria-hidden="true"
                className="relative block aspect-[16/10] w-full overflow-hidden bg-background-darker"
              >
                <img
                  src={app.coverImage}
                  alt={app.coverAlt}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                />
                <div className="absolute start-2.5 top-2.5 flex flex-wrap gap-1.5">
                  {app.playInBrowser && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-success px-2 py-0.5 font-mono text-[10px] font-semibold text-success-foreground">
                      <Play className="h-2.5 w-2.5 fill-current" aria-hidden="true" />
                      {t("discover.playInBrowser")}
                    </span>
                  )}
                  {app.salePercent && (
                    <span className="rounded-md bg-primary px-2 py-0.5 font-mono text-[10px] font-semibold text-primary-foreground">
                      -{app.salePercent}%
                    </span>
                  )}
                </div>
                <span className="absolute bottom-2 start-2.5 rounded-md bg-black/70 px-2 py-0.5 font-mono text-[10px] font-medium text-white backdrop-blur-xs">
                  {app.runtimeLabel}
                </span>
              </Link>

              <div className="p-4">
                <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <span className="truncate font-medium">
                    {getMicroAppGenreLabel(app.genre, t)}
                  </span>
                  {app.ratingCount > 0 ? (
                    <span className="inline-flex shrink-0 items-center gap-1 text-foreground">
                      <Star className="h-3 w-3 fill-amber-400 text-amber-400" aria-hidden="true" />
                      {app.rating.toFixed(1)} ({formatNumber(app.ratingCount)})
                    </span>
                  ) : app.isNew ? (
                    <span className="rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-medium text-primary">
                      {t("discover.card.new")}
                    </span>
                  ) : null}
                </div>
                <h3 className="mt-1.5 line-clamp-1 text-sm font-semibold text-foreground">
                  <Link
                    to={ROUTES.discoverAppDetail(app.id)}
                    className="rounded-sm hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {app.title}
                  </Link>
                </h3>
                <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{app.tagline}</p>
                <div className="mt-2.5 flex items-center justify-between text-[11px] text-muted-foreground">
                  <span className="truncate">
                    {t("discover.card.byAuthor", { author: app.authorName })}
                  </span>
                  <span className="font-mono text-[10px]">{app.runsCount}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-border bg-background-lighter px-4 py-3">
              <span className="font-mono text-sm font-bold text-foreground">
                {app.priceCents === 0 ? t("store.checkout.free") : formatMoney(app.priceCents)}
              </span>
              <Link
                to={ROUTES.discoverAppDetail(app.id)}
                className="galx-cta-glow inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
              >
                <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                {t("discover.playInBrowser")}
              </Link>
            </div>
          </article>
        ))}
      </div>
    );
  }

  if (stores.length === 0) {
    return (
      <DiscoverEmptyState
        viewMode="stores"
        hasActiveFilters={hasActiveFilters}
        onResetFilters={onResetFilters}
      />
    );
  }

  return (
    <div className="grid gap-5 sm:grid-cols-2">
      {stores.map((store) => {
        const storeDepts =
          store.categories && store.categories.length > 0 ? store.categories : [store.category];
        return (
          <article
            key={store.slug}
            className="galx-card-glow group flex flex-col justify-between overflow-hidden rounded-2xl border border-border bg-card shadow-sm"
          >
            <div>
              <Link
                to={ROUTES.discoverStoreDetail(store.slug)}
                className="relative block aspect-[16/9] w-full overflow-hidden bg-background-darker focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              >
                <img
                  src={store.coverImage}
                  alt={store.coverAlt}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent"
                />
                <div className="absolute start-3 top-3 flex flex-wrap gap-1.5">
                  {store.badges.map((b) => (
                    <span
                      key={b}
                      className={cn(
                        "rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold backdrop-blur-xs",
                        store.isLiveTenant
                          ? "bg-success text-success-foreground"
                          : "bg-black/65 text-white",
                      )}
                    >
                      {b}
                    </span>
                  ))}
                </div>
                <div className="absolute inset-x-4 bottom-3 flex items-end justify-between gap-2 text-white">
                  <div>
                    <div className="font-mono text-[11px] text-white/80">galx.ai/{store.slug}</div>
                    <h3 className="text-base font-bold group-hover:underline">{store.name}</h3>
                  </div>
                  {store.reviewCount > 0 ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold">
                      <Star className="h-3 w-3 fill-amber-400 text-amber-400" aria-hidden="true" />
                      {store.rating.toFixed(1)} ({formatNumber(store.reviewCount)})
                    </span>
                  ) : (
                    <span className="rounded-full bg-black/60 px-2 py-0.5 font-mono text-[10px] font-semibold">
                      {t("discover.card.itemCount", { count: formatNumber(store.productCount) })}
                    </span>
                  )}
                </div>
              </Link>

              <div className="space-y-3 p-4">
                <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                  {store.tagline}
                </p>

                {/* Auto-Associated Departments + Store Collections */}
                <div className="flex flex-wrap gap-1.5">
                  {storeDepts.map((dept) => (
                    <span
                      key={dept}
                      className="rounded-md bg-primary/10 px-2 py-0.5 font-mono text-[10px] font-medium text-primary"
                    >
                      {getCategoryLabel(dept, t)}
                    </span>
                  ))}
                  {store.collections?.slice(0, 3).map((col) => (
                    <Link
                      key={col.slug}
                      to={`${ROUTES.discover}?store=${encodeURIComponent(store.slug)}&collection=${encodeURIComponent(col.slug)}`}
                      className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/60 px-2 py-0.5 text-[10px] font-medium text-foreground hover:border-primary/40 hover:bg-accent"
                    >
                      <FolderOpen className="h-2.5 w-2.5 text-primary" aria-hidden="true" />
                      <span>
                        {col.name} ({formatNumber(col.productCount)})
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-border px-4 py-3 text-xs">
              <span className="font-mono text-[11px] text-muted-foreground">
                {store.followers} · {t("discover.card.itemCount", { count: formatNumber(store.productCount) })}
              </span>
              <div className="flex items-center gap-2">
                <Link
                  to={ROUTES.discoverStoreDetail(store.slug)}
                  className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground hover:border-primary/50 hover:bg-accent"
                >
                  {t("store.nav.catalog")}
                </Link>
                {store.isLiveTenant && (
                  <Link
                    to={ROUTES.storeRoot(store.slug)}
                    className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"
                  >
                    {t("console.openStorefront")}
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                )}
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
