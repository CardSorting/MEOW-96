// [LAYER: UI]
import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { ArrowRight, Search, ShoppingBag, X } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useI18n } from "@/i18n/context";
import { scoreProductQuery } from "@/lib/catalog-search";
import { resolveCdnImageUrl } from "@/lib/cdn";
import { ROUTES, toCollectionSlug } from "@/lib/routes";
import type { CmsProductRecord } from "@/types/galx";

function buildSearchUrl(slug: string, q: string, category: string): string {
  const base = category
    ? ROUTES.storeCollections(slug, category)
    : ROUTES.storeProducts(slug);
  return q ? `${base}?q=${encodeURIComponent(q)}` : base;
}

export function StorefrontDesktopSearch({
  slug,
  catalog = [],
  categories = [],
  enableSlashShortcut = true,
}: {
  slug: string;
  catalog?: CmsProductRecord[];
  categories?: string[];
  enableSlashShortcut?: boolean;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const { t, formatMoney } = useI18n();
  const uid = useId();
  const inputId = `${uid}-store-search-input`;
  const listboxId = `${uid}-store-header-typeahead`;

  const [searchTerm, setSearchTerm] = useState(
    () => new URLSearchParams(location.search).get("q") ?? "",
  );
  const [scopeCategory, setScopeCategory] = useState("");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(-1);
  const containerRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!enableSlashShortcut) return;
    function handleSlashFocus(e: globalThis.KeyboardEvent) {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const inputEl = inputRef.current;
      if (!inputEl || inputEl.offsetParent === null) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        target?.isContentEditable ||
        document.querySelector('[role="dialog"], [role="alertdialog"]')
      ) {
        return;
      }
      e.preventDefault();
      inputEl.focus();
      inputEl.select();
    }
    window.addEventListener("keydown", handleSlashFocus);
    return () => window.removeEventListener("keydown", handleSlashFocus);
  }, [enableSlashShortcut]);

  useEffect(() => {
    setSearchTerm(new URLSearchParams(location.search).get("q") ?? "");
  }, [location.search]);

  useEffect(() => {
    const match = location.pathname.match(/\/collections\/([^/]+)/);
    if (match?.[1]) {
      const slugPart = decodeURIComponent(match[1]);
      const found = categories.find(
        (c) => toCollectionSlug(c) === toCollectionSlug(slugPart),
      );
      setScopeCategory(found ?? "");
    } else if (location.pathname.endsWith("/products")) {
      setScopeCategory("");
    }
  }, [location.pathname, categories]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const suggestions = useMemo<CmsProductRecord[]>(() => {
    const q = searchTerm.trim();
    if (!q) return [];
    const scored: Array<{ product: CmsProductRecord; score: number }> = [];
    for (const prod of catalog) {
      const s = scoreProductQuery(prod, q, scopeCategory || undefined);
      if (s !== null) {
        scored.push({ product: prod, score: s });
      }
    }
    scored.sort(
      (a, b) =>
        b.score - a.score || a.product.title.localeCompare(b.product.title),
    );
    return scored.slice(0, 6).map((x) => x.product);
  }, [catalog, searchTerm, scopeCategory]);

  useEffect(() => {
    setHighlightedIdx(-1);
  }, [searchTerm, scopeCategory]);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (highlightedIdx >= 0 && highlightedIdx < suggestions.length) {
      const chosen = suggestions[highlightedIdx];
      setDropdownOpen(false);
      navigate(ROUTES.storeProductDetail(slug, chosen.slug || chosen.product_id));
      return;
    }
    const q = searchTerm.trim();
    setDropdownOpen(false);
    navigate(buildSearchUrl(slug, q, scopeCategory));
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (!dropdownOpen && e.key === "ArrowDown" && suggestions.length > 0) {
      setDropdownOpen(true);
      setHighlightedIdx(0);
      e.preventDefault();
      return;
    }
    if (!dropdownOpen) {
      if (e.key === "Escape") {
        inputRef.current?.blur();
      }
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightedIdx((prev) => (prev + 1 < suggestions.length ? prev + 1 : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightedIdx((prev) => (prev - 1 >= 0 ? prev - 1 : suggestions.length - 1));
    } else if (e.key === "Escape") {
      setDropdownOpen(false);
      setHighlightedIdx(-1);
    }
  }

  return (
    <form
      ref={containerRef}
      onSubmit={handleSubmit}
      role="search"
      aria-label={t("store.nav.searchLabel")}
      className="relative w-full"
    >
      <div className="flex h-11 w-full items-center overflow-hidden rounded-lg border border-input bg-background shadow-xs sm:h-10 focus-within:ring-2 focus-within:ring-ring">
        {categories.length > 1 && (
          <select
            id={`${uid}-store-search-category`}
            name="category"
            aria-label={t("store.ext.search.filterCategoryAria")}
            value={scopeCategory}
            onChange={(e) => setScopeCategory(e.target.value)}
            className="hidden h-full max-w-[140px] sm:block sm:max-w-[190px] truncate border-e border-border bg-muted/40 px-2.5 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
          >
            <option value="">{t("common.all")}</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        )}
        <div className="relative flex min-w-0 flex-1 items-center">
          <Search
            className="pointer-events-none absolute start-2.5 h-4 w-4 text-muted-foreground"
            aria-hidden="true"
          />
          <label htmlFor={inputId} className="sr-only">
            {t("store.nav.searchLabel")}
          </label>
          <input
            id={inputId}
            name="q"
            ref={inputRef}
            type="search"
            autoComplete="off"
            aria-expanded={dropdownOpen && searchTerm.trim().length > 0}
            aria-controls={listboxId}
            placeholder={
              scopeCategory
                ? t("store.ext.search.inCategory", { category: scopeCategory })
                : t("store.nav.searchPlaceholder")
            }
            value={searchTerm}
            onFocus={() => setDropdownOpen(true)}
            onKeyDown={handleKeyDown}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setDropdownOpen(true);
            }}
            className="h-11 w-full bg-transparent ps-8 pe-10 text-base sm:h-10 sm:pe-14 sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          {searchTerm.length === 0 ? (
            <kbd
              aria-hidden="true"
              className="pointer-events-none absolute end-2.5 hidden items-center rounded border border-border bg-muted/70 px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground md:inline-flex"
            >
              /
            </kbd>
          ) : (
            <button
              type="button"
              aria-label={t("store.kb.clearSearch")}
              onClick={() => {
                setSearchTerm("");
                setDropdownOpen(false);
                inputRef.current?.focus();
              }}
              className="absolute end-1 inline-flex h-8 w-8 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
            >
              <X className="h-4 w-4 sm:h-3.5 sm:w-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
        <button
          type="submit"
          aria-label={t("common.search")}
          className="flex h-full min-w-11 items-center justify-center bg-primary px-3.5 text-primary-foreground hover:opacity-90 sm:px-4 cursor-pointer"
        >
          <Search className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {dropdownOpen && searchTerm.trim().length > 0 && (
        <div
          id={listboxId}
          role="listbox"
          aria-label={t("store.ext.search.suggestionsAria")}
          className="absolute start-0 end-0 top-full z-50 mt-1.5 overflow-hidden rounded-xl border border-border bg-card shadow-lg"
        >
          {suggestions.length === 0 ? (
            <div className="px-3.5 py-3 text-xs text-muted-foreground">
              {scopeCategory
                ? t("store.ext.search.noMatchesIn", { query: searchTerm.trim(), category: scopeCategory })
                : t("store.ext.search.noMatches", { query: searchTerm.trim() })}{" "}
              {scopeCategory && (
                <button
                  type="button"
                  onClick={() => setScopeCategory("")}
                  className="font-semibold text-primary hover:underline cursor-pointer"
                >
                  {t("store.catalog.allProducts")}
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-border/60">
              {suggestions.map((item, idx) => {
                const thumb = item.media?.[0]?.url;
                const active = idx === highlightedIdx;
                return (
                  <Link
                    key={item.product_id}
                    role="option"
                    aria-selected={active}
                    to={ROUTES.storeProductDetail(slug, item.slug || item.product_id)}
                    onClick={() => setDropdownOpen(false)}
                    className={`flex items-center gap-3 px-3 py-2 text-xs transition-colors ${
                      active ? "bg-accent text-accent-foreground" : "hover:bg-muted/60"
                    }`}
                  >
                    <div className="flex h-10 w-8 shrink-0 items-center justify-center overflow-hidden rounded bg-muted/50">
                      {thumb ? (
                        <img
                          src={resolveCdnImageUrl(thumb)}
                          alt=""
                          className="h-full w-full object-contain"
                        />
                      ) : (
                        <ShoppingBag className="h-4 w-4 text-muted-foreground opacity-50" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold text-foreground">{item.title}</div>
                      <div className="truncate text-[11px] text-muted-foreground">
                        {item.category}
                        {item.sku ? ` · ${item.sku}` : ""}
                      </div>
                    </div>
                    <span className="shrink-0 font-semibold text-foreground">
                      {formatMoney(item.price_cents, item.currency)}
                    </span>
                  </Link>
                );
              })}
              <Link
                to={buildSearchUrl(slug, searchTerm.trim(), scopeCategory)}
                onClick={() => setDropdownOpen(false)}
                className="flex items-center justify-between bg-muted/30 px-3.5 py-2 text-xs font-semibold text-primary hover:bg-muted/60"
              >
                <span>
                  {scopeCategory
                    ? t("store.ext.search.viewAllIn", { query: searchTerm.trim(), category: scopeCategory })
                    : t("store.ext.search.viewAll", { query: searchTerm.trim() })}
                </span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          )}
        </div>
      )}
    </form>
  );
}
