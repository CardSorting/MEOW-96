// [LAYER: UI]
import { FolderOpen, Gamepad2, Star, Store } from "lucide-react";
import type { MicroAppRuntimeEnv } from "@/api/digital";
import { useI18n } from "@/i18n/context";
import { cn } from "@/lib/format";
import {
  DISCOVER_FORMATS,
  getFormatLabel,
  type DiscoverFormat,
} from "./discoverData";
import {
  MICROAPP_GENRES,
  MICROAPP_RUNTIMES,
  getMicroAppGenreLabel,
  type MicroAppGenre,
  type MicroAppPriceFilter,
} from "./microAppsData";

export type PriceFilter = "all" | "free" | "under_20" | "20_50" | "over_50";

export interface StoreFacetOption {
  slug: string;
  name: string;
  count: number;
}

export interface CollectionFacetOption {
  slug: string;
  name: string;
  count: number;
}

export interface TagFacetOption {
  tag: string;
  count: number;
}

interface DiscoverFiltersSidebarProps {
  viewMode: "products" | "stores" | "microapps";
  hasActiveFilters: boolean;
  onResetAll: () => void;
  // Store & Store-Collection cross-association filters
  selectedStoreSlug: string;
  onSelectStoreSlug: (slug: string) => void;
  storeOptions: StoreFacetOption[];
  selectedCollection: string;
  onSelectCollection: (collectionSlug: string) => void;
  collectionOptions: CollectionFacetOption[];
  // Product / Store filters
  selectedFormats: DiscoverFormat[];
  onToggleFormat: (fmt: DiscoverFormat) => void;
  priceFilter: PriceFilter;
  onPriceFilterChange: (price: PriceFilter) => void;
  minRating: number;
  onMinRatingChange: (rating: number) => void;
  selectedTag: string;
  onSelectTag: (tag: string) => void;
  tagOptions?: TagFacetOption[];
  // Micro-App (itch.io style) filters
  maGenre: MicroAppGenre;
  onMaGenreChange: (g: MicroAppGenre) => void;
  maRuntimes: MicroAppRuntimeEnv[];
  onToggleMaRuntime: (rt: MicroAppRuntimeEnv) => void;
  maPrice: MicroAppPriceFilter;
  onMaPriceChange: (p: MicroAppPriceFilter) => void;
  maPlayInBrowserOnly: boolean;
  onMaPlayInBrowserChange: (v: boolean) => void;
  maMobileFriendlyOnly: boolean;
  onMaMobileFriendlyChange: (v: boolean) => void;
  maTag: string;
  onMaTagChange: (tag: string) => void;
  maTagOptions?: TagFacetOption[];
}

export function DiscoverFiltersSidebar({
  viewMode,
  hasActiveFilters,
  onResetAll,
  selectedStoreSlug,
  onSelectStoreSlug,
  storeOptions,
  selectedCollection,
  onSelectCollection,
  collectionOptions,
  selectedFormats,
  onToggleFormat,
  priceFilter,
  onPriceFilterChange,
  minRating,
  onMinRatingChange,
  selectedTag,
  onSelectTag,
  tagOptions,
  maGenre,
  onMaGenreChange,
  maRuntimes,
  onToggleMaRuntime,
  maPrice,
  onMaPriceChange,
  maPlayInBrowserOnly,
  onMaPlayInBrowserChange,
  maMobileFriendlyOnly,
  onMaMobileFriendlyChange,
  maTag,
  onMaTagChange,
  maTagOptions = [],
}: DiscoverFiltersSidebarProps) {
  const { t } = useI18n();

  if (viewMode === "microapps") {
    return (
      <div className="space-y-6 rounded-2xl border border-border bg-card p-5">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-foreground">
            <Gamepad2 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            {t("discover.filters")}
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={onResetAll}
              className="text-[11px] font-medium text-primary hover:underline cursor-pointer"
            >
              {t("discover.reset")}
            </button>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="text-xs font-semibold text-foreground">{t("discover.genre")}</div>
          <div className="space-y-1">
            {MICROAPP_GENRES.map((g) => (
              <button
                key={g.id}
                type="button"
                aria-pressed={maGenre === g.id}
                onClick={() => onMaGenreChange(g.id)}
                className={cn(
                  "flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-start text-xs font-medium transition-colors cursor-pointer",
                  maGenre === g.id
                    ? "bg-primary text-primary-foreground"
                    : "text-foreground hover:bg-muted/60",
                )}
              >
                <span>{getMicroAppGenreLabel(g.id, t)}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2 border-t border-border pt-4">
          <div className="text-xs font-semibold text-foreground">{t("discover.platformRuntime")}</div>
          <div className="space-y-1.5">
            {MICROAPP_RUNTIMES.map((rt) => (
              <label
                key={rt.id}
                className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-xs text-foreground hover:bg-muted/60"
              >
                <input
                  type="checkbox"
                  checked={maRuntimes.includes(rt.id)}
                  onChange={() => onToggleMaRuntime(rt.id)}
                  className="h-3.5 w-3.5 rounded accent-primary"
                />
                <span>{rt.label}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="space-y-2 border-t border-border pt-4">
          <div className="text-xs font-semibold text-foreground">{t("discover.price")}</div>
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                ["all", t("common.all")],
                ["free", t("store.checkout.free")],
                ["paid", t("discover.paid")],
                ["under_5", t("discover.priceUnder", { amount: "$5" })],
                ["under_15", t("discover.priceUnder", { amount: "$15" })],
              ] as Array<[MicroAppPriceFilter, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={maPrice === id}
                onClick={() => onMaPriceChange(id)}
                className={cn(
                  "rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer",
                  maPrice === id
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-foreground hover:bg-muted/70",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2 border-t border-border pt-4">
          <div className="text-xs font-semibold text-foreground">{t("discover.playInBrowser")}</div>
          <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-xs text-foreground hover:bg-muted/60">
            <input
              type="checkbox"
              checked={maPlayInBrowserOnly}
              onChange={(e) => onMaPlayInBrowserChange(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-primary"
            />
            <span>{t("discover.playInBrowser")}</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-xs text-foreground hover:bg-muted/60">
            <input
              type="checkbox"
              checked={maMobileFriendlyOnly}
              onChange={(e) => onMaMobileFriendlyChange(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-primary"
            />
            <span>{t("discover.mobileFriendly")}</span>
          </label>
        </div>

        {maTagOptions.length > 0 && (
          <div className="space-y-2 border-t border-border pt-4">
            <div className="text-xs font-semibold text-foreground">{t("discover.tags")}</div>
            <div className="flex flex-wrap gap-1.5">
              {maTagOptions.slice(0, 14).map(({ tag, count }) => {
                const active = maTag.toLowerCase() === tag.toLowerCase();
                return (
                  <button
                    key={tag}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onMaTagChange(active ? "" : tag)}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-medium transition-colors cursor-pointer",
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground",
                    )}
                  >
                    <span>#{tag}</span>
                    {count > 0 && <span className="opacity-65">({count})</span>}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6 rounded-2xl border border-border bg-card p-5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-foreground">
          {t("discover.refineDiscover")}
        </span>
        {hasActiveFilters && (
          <button
            type="button"
            onClick={onResetAll}
            className="text-[11px] font-medium text-primary hover:underline cursor-pointer"
          >
            {t("discover.reset")}
          </button>
        )}
      </div>

      {/* Store Filter (Associates products back to their store) */}
      {viewMode === "products" && storeOptions.length > 0 && (
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
            <Store className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            {t("console.nav.storefront")}
          </div>
          <div className="max-h-44 space-y-1 overflow-y-auto pe-1">
            <button
              type="button"
              aria-pressed={!selectedStoreSlug}
              onClick={() => onSelectStoreSlug("")}
              className={cn(
                "flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-start text-xs font-medium transition-colors cursor-pointer",
                !selectedStoreSlug
                  ? "bg-primary text-primary-foreground"
                  : "text-foreground hover:bg-muted/60",
              )}
            >
              <span>{t("common.all")}</span>
            </button>
            {storeOptions.map((st) => {
              const active = selectedStoreSlug === st.slug;
              return (
                <button
                  key={st.slug}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectStoreSlug(active ? "" : st.slug)}
                  className={cn(
                    "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs font-medium transition-colors cursor-pointer",
                    active
                      ? "bg-primary text-primary-foreground"
                      : "text-foreground hover:bg-muted/60",
                  )}
                >
                  <span className="truncate">{st.name}</span>
                  <span
                    className={cn(
                      "shrink-0 font-mono text-[10px]",
                      active ? "text-primary-foreground/85" : "text-muted-foreground",
                    )}
                  >
                    {st.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Store Collection Filter (Preserves each store's own collections) */}
      {collectionOptions.length > 0 && (
        <div className={cn("space-y-2", viewMode === "products" && storeOptions.length > 0 && "border-t border-border pt-4")}>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
            <FolderOpen className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            {t("store.footer.collections")}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {collectionOptions.slice(0, 10).map((col) => {
              const active = selectedCollection === col.slug;
              return (
                <button
                  key={col.slug}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectCollection(active ? "" : col.slug)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer",
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background text-foreground hover:border-primary/40 hover:bg-muted/60",
                  )}
                >
                  <span className="max-w-[140px] truncate">{col.name}</span>
                  <span
                    className={cn(
                      "font-mono text-[10px]",
                      active ? "text-primary-foreground/85" : "text-muted-foreground",
                    )}
                  >
                    ({col.count})
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {viewMode === "products" && (
        <div className="space-y-2 border-t border-border pt-4">
          <div className="text-xs font-semibold text-foreground">{t("discover.format")}</div>
          <div className="space-y-1.5">
            {DISCOVER_FORMATS.map((fmt) => {
              const checked = selectedFormats.includes(fmt.id);
              return (
                <label
                  key={fmt.id}
                  className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-xs text-foreground hover:bg-muted/60"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onToggleFormat(fmt.id)}
                    className="h-3.5 w-3.5 rounded accent-primary"
                  />
                  <span>{getFormatLabel(fmt.id, t)}</span>
                </label>
              );
            })}
          </div>
        </div>
      )}

      {viewMode === "products" && (
        <div className="space-y-2 border-t border-border pt-4">
          <div className="text-xs font-semibold text-foreground">{t("discover.price")}</div>
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                ["all", t("common.all")],
                ["free", t("store.checkout.free")],
                ["under_20", t("discover.priceUnder", { amount: "$20" })],
                ["20_50", "$20 – $50"],
                ["over_50", "$50+"],
              ] as Array<[PriceFilter, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={priceFilter === id}
                onClick={() => onPriceFilterChange(id)}
                className={cn(
                  "rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer",
                  priceFilter === id
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-foreground hover:bg-muted/70",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-2 border-t border-border pt-4">
        <div className="text-xs font-semibold text-foreground">{t("discover.minRating")}</div>
        <div className="flex flex-wrap gap-1.5">
          {[0, 4.5, 4.8].map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={minRating === r}
              onClick={() => onMinRatingChange(r)}
              className={cn(
                "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer",
                minRating === r
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background text-foreground hover:bg-muted/70",
              )}
            >
              {r === 0 ? (
                t("common.all")
              ) : (
                <>
                  <Star className="h-3 w-3 fill-current" aria-hidden="true" />
                  {r}+
                </>
              )}
            </button>
          ))}
        </div>
      </div>

      {tagOptions && tagOptions.length > 0 && (
        <div className="space-y-2 border-t border-border pt-4">
          <div className="text-xs font-semibold text-foreground">{t("discover.tags")}</div>
          <div className="flex flex-wrap gap-1.5">
            {tagOptions.slice(0, 18).map(({ tag, count }) => {
              const active = selectedTag.toLowerCase() === tag.toLowerCase();
              return (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectTag(active ? "" : tag)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-medium transition-colors cursor-pointer",
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground",
                  )}
                >
                  <span>#{tag}</span>
                  {count > 0 && (
                    <span className={active ? "text-primary-foreground/80" : "opacity-65"}>
                      ({count})
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
