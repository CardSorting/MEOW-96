// [LAYER: UI]
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  Bookmark,
  ChevronDown,
  Cpu,
  Flame,
  Layers,
  LayoutGrid,
  Moon,
  Search,
  ShoppingBag,
  Sparkles,
  Store,
  Sun,
  X,
} from "lucide-react";
import { CommandTriggerButton } from "@/components/ui/CommandTriggerButton";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/format";
import { resolveMerchantPortalRoute } from "@/lib/onboarding-routing";
import { ROUTES } from "@/lib/routes";
import {
  DISCOVER_CATEGORIES,
  getCategoryLabel,
  type DiscoverCategory,
} from "./discoverCategories";

type SearchScope = "products" | "stores" | "microapps";

interface DiscoverHeaderProps {
  currentScope: SearchScope;
  searchQuery: string;
  onSearchChange?: (q: string) => void;
  activeCategory?: DiscoverCategory;
  onSelectCategory?: (cat: DiscoverCategory) => void;
  categoryCounts?: Record<string, number>;
  savedCount: number;
  savedOnly?: boolean;
  onToggleSavedOnly?: () => void;
}

export function DiscoverHeader({
  currentScope,
  searchQuery,
  onSearchChange,
  activeCategory = "all",
  onSelectCategory,
  categoryCounts,
  savedCount,
  savedOnly = false,
  onToggleSavedOnly,
}: DiscoverHeaderProps) {
  const { settings, principal, stores, updateSettings } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const isDark = settings.themeMode === "dark";
  const [searchParams] = useSearchParams();
  const isBestSellersActive =
    currentScope === "products" && searchParams.get("sort") === "best_selling";
  const isFreebiesActive =
    currentScope === "products" && searchParams.get("price") === "free";
  const [scope, setScope] = useState<SearchScope>(currentScope);
  const [localSearch, setLocalSearch] = useState(searchQuery);
  const [deptOpen, setDeptOpen] = useState(false);
  const deptRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const isSameScope = Boolean(onSearchChange) && scope === currentScope;
  const displayQuery = isSameScope ? searchQuery : localSearch;

  useEffect(() => {
    setScope(currentScope);
  }, [currentScope]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setDeptOpen(false);
        return;
      }
      if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName?.toLowerCase();
        if (tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable) {
          return;
        }
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    }
    function onPointerDown(e: MouseEvent) {
      if (deptRef.current && !deptRef.current.contains(e.target as Node)) {
        setDeptOpen(false);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, []);

  function handleSearchSubmit(e: FormEvent) {
    e.preventDefault();
    const targetRoute =
      scope === "stores"
        ? ROUTES.discoverStores
        : scope === "microapps"
          ? ROUTES.discoverApps
          : ROUTES.discover;
    const trimmed = displayQuery.trim();
    if (isSameScope && onSearchChange) {
      onSearchChange(displayQuery);
      return;
    }
    navigate(trimmed ? `${targetRoute}?q=${encodeURIComponent(trimmed)}` : targetRoute);
  }

  function handlePickCategory(cat: DiscoverCategory) {
    setDeptOpen(false);
    if (onSelectCategory && currentScope !== "microapps") {
      onSelectCategory(cat);
      return;
    }
    const base = ROUTES.discover;
    navigate(cat === "all" ? base : `${base}?category=${encodeURIComponent(cat)}`);
  }

  const activeCategoryLabel =
    activeCategory === "all" ? t("discover.categories") : getCategoryLabel(activeCategory, t);

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur-md">
      {/* Row 1: Amazon/Shopify Primary Marketplace Bar */}
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2.5 px-4 sm:px-6">
        <div className="flex shrink-0 items-center gap-2.5">
          <Link
            to={ROUTES.home}
            className="flex items-center gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-xs">
              <Layers className="h-4 w-4" aria-hidden="true" />
            </div>
            <span className="hidden text-base font-bold tracking-tight sm:inline">GALX</span>
          </Link>
          <Link
            to={ROUTES.discover}
            className="rounded-md bg-accent px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-accent-foreground hover:opacity-85"
          >
            {t("landing.nav.marketplace")}
          </Link>
        </div>

        {/* Scoped Search Bar */}
        <form
          onSubmit={handleSearchSubmit}
          className="flex min-w-0 flex-1 max-w-xl items-center overflow-hidden rounded-xl border border-input bg-card shadow-2xs focus-within:border-primary focus-within:ring-2 focus-within:ring-ring/40"
        >
          <select
            id="discover-search-scope"
            name="scope"
            aria-label={t("discover.categories")}
            value={scope}
            onChange={(e) => {
              const nextScope = e.target.value as SearchScope;
              setScope(nextScope);
              if (nextScope !== currentScope) {
                setLocalSearch(displayQuery);
              }
            }}
            className="hidden h-9 border-e border-border bg-background-lighter px-2.5 text-[11px] font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:block cursor-pointer"
          >
            <option value="products">{t("console.nav.products")}</option>
            <option value="stores">{t("discover.stores")}</option>
            <option value="microapps">{t("landing.shopper.interactiveApps")}</option>
          </select>
          <div className="flex min-w-0 flex-1 items-center px-2.5">
            <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <input
              ref={searchInputRef}
              id="discover-search"
              name="q"
              type="search"
              aria-label={t("common.search")}
              placeholder={t("discover.searchPlaceholder")}
              value={displayQuery}
              onChange={(e) => {
                if (isSameScope && onSearchChange) {
                  onSearchChange(e.target.value);
                } else {
                  setLocalSearch(e.target.value);
                }
              }}
              className="h-9 min-w-0 w-full bg-transparent px-2 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-0"
            />
            {!displayQuery && (
              <kbd className="hidden rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground md:inline-block">
                /
              </kbd>
            )}
            {displayQuery && (
              <button
                type="button"
                aria-label={t("store.kb.clearSearch")}
                onClick={() => {
                  if (onSearchChange) onSearchChange("");
                  setLocalSearch("");
                }}
                className="text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
          <button
            type="submit"
            aria-label={t("common.search")}
            className="inline-flex h-9 shrink-0 items-center bg-primary px-2.5 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90 sm:px-3.5 cursor-pointer"
          >
            <span className="hidden sm:inline">{t("common.search")}</span>
            <Search className="h-3.5 w-3.5 sm:hidden" aria-hidden="true" />
          </button>
        </form>

        {/* Saved Items + Utility Controls + Seller CTA */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {onToggleSavedOnly ? (
            <button
              type="button"
              aria-pressed={savedOnly}
              onClick={onToggleSavedOnly}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors cursor-pointer",
                savedOnly
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-foreground hover:bg-muted/70",
              )}
            >
              <Bookmark className={cn("h-3.5 w-3.5", savedCount > 0 && "fill-current")} aria-hidden="true" />
              <span className="hidden md:inline">{t("store.feed.filterSaved")}</span>
              <span className="font-mono text-[11px]">({savedCount})</span>
            </button>
          ) : (
            <Link
              to={`${ROUTES.discover}?saved=1`}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-foreground hover:bg-muted/70"
            >
              <Bookmark className={cn("h-3.5 w-3.5", savedCount > 0 && "fill-current")} aria-hidden="true" />
              <span className="hidden md:inline">{t("store.feed.filterSaved")}</span>
              <span className="font-mono text-[11px]">({savedCount})</span>
            </Link>
          )}

          <CommandTriggerButton compact className="hidden lg:inline-flex" />
          <button
            type="button"
            aria-label={t("console.toggleThemeAria")}
            onClick={() => updateSettings({ themeMode: isDark ? "light" : "dark" })}
            className="hidden h-8 w-8 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground hover:bg-muted/70 hover:text-foreground md:inline-flex cursor-pointer"
          >
            {isDark ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
          </button>
          <Link
            to={principal ? resolveMerchantPortalRoute(principal, stores) : ROUTES.consoleAuth}
            className="galx-cta-glow inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground"
          >
            <span className="hidden sm:inline">
              {principal ? t("discover.console") : t("landing.cta.startSellingFree")}
            </span>
            <span className="sm:hidden">
              {principal ? t("discover.console") : t("landing.nav.signIn")}
            </span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* Row 2: Unified Amazon-Style Sub-Navigation Bar (Departments + Primary Channels) */}
      <div className="border-t border-border bg-background-lighter/90">
        <nav
          aria-label={t("discover.categories")}
          className="mx-auto flex h-11 max-w-7xl items-center gap-1.5 px-4 sm:px-6"
        >
          {/* All Categories Dropdown */}
          <div ref={deptRef} className="relative shrink-0">
            <button
              type="button"
              aria-expanded={deptOpen}
              aria-haspopup="true"
              onClick={() => setDeptOpen((v) => !v)}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                deptOpen || activeCategory !== "all"
                  ? "border-primary/40 bg-accent text-accent-foreground"
                  : "border-border bg-card text-foreground hover:bg-muted/70",
              )}
            >
              <LayoutGrid className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>{activeCategoryLabel}</span>
              <ChevronDown
                className={cn("h-3.5 w-3.5 transition-transform", deptOpen && "rotate-180")}
                aria-hidden="true"
              />
            </button>

            {deptOpen && (
              <div className="galx-panel-enter absolute start-0 top-full z-50 mt-1.5 w-72 rounded-2xl border border-border bg-popover p-2 shadow-xl">
                <div className="mb-1 px-2.5 pt-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {t("discover.categories")}
                </div>
                <div className="grid gap-0.5">
                  {DISCOVER_CATEGORIES.map((cat) => {
                    const active = activeCategory === cat.id;
                    const count =
                      cat.id === "all"
                        ? Object.values(categoryCounts ?? {}).reduce((a, b) => a + b, 0)
                        : (categoryCounts?.[cat.id] ?? 0);
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => handlePickCategory(cat.id)}
                        className={cn(
                          "flex w-full items-center justify-between rounded-xl px-3 py-2 text-start transition-colors cursor-pointer",
                          active
                            ? "bg-accent text-accent-foreground"
                            : "text-foreground hover:bg-muted/70",
                        )}
                      >
                        <div className="text-xs font-semibold">{getCategoryLabel(cat.id, t)}</div>
                        {categoryCounts && count > 0 && (
                          <span className="font-mono text-[10px] text-muted-foreground">
                            {count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <span className="h-4 w-px shrink-0 bg-border" aria-hidden="true" />

          {/* Clean Scrollable Primary Shopper Channels */}
          <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
            <Link
              to={ROUTES.discover}
              aria-current={
                currentScope === "products" && !isBestSellersActive && !isFreebiesActive
                  ? "page"
                  : undefined
              }
              className={cn(
                "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors",
                currentScope === "products" && !isBestSellersActive && !isFreebiesActive
                  ? "bg-primary text-primary-foreground font-semibold"
                  : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
              )}
            >
              <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
              {t("store.footer.shop")}
            </Link>
            <Link
              to={ROUTES.discoverStores}
              aria-current={currentScope === "stores" ? "page" : undefined}
              className={cn(
                "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors",
                currentScope === "stores"
                  ? "bg-primary text-primary-foreground font-semibold"
                  : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
              )}
            >
              <Store className="h-3.5 w-3.5" aria-hidden="true" />
              {t("discover.stores")}
            </Link>
            <Link
              to={`${ROUTES.discover}?sort=best_selling`}
              aria-current={isBestSellersActive ? "page" : undefined}
              className={cn(
                "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors",
                isBestSellersActive
                  ? "bg-primary text-primary-foreground font-semibold"
                  : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
              )}
            >
              <Flame
                className={cn("h-3.5 w-3.5", !isBestSellersActive && "text-primary")}
                aria-hidden="true"
              />
              {t("discover.bestSellers")}
            </Link>
            <Link
              to={`${ROUTES.discover}?price=free`}
              aria-current={isFreebiesActive ? "page" : undefined}
              className={cn(
                "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors",
                isFreebiesActive
                  ? "bg-primary text-primary-foreground font-semibold"
                  : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
              )}
            >
              <Sparkles
                className={cn("h-3.5 w-3.5", !isFreebiesActive && "text-primary")}
                aria-hidden="true"
              />
              {t("store.checkout.free")}
            </Link>
            <Link
              to={ROUTES.discoverApps}
              aria-current={currentScope === "microapps" ? "page" : undefined}
              className={cn(
                "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors",
                currentScope === "microapps"
                  ? "bg-primary text-primary-foreground font-semibold"
                  : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
              )}
            >
              <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
              {t("landing.shopper.interactiveApps")}
            </Link>
          </div>
        </nav>
      </div>
    </header>
  );
}
