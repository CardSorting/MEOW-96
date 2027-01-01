// [LAYER: UI]
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useInRouterContext, useLocation } from "react-router-dom";
import {
  formatCents,
  formatDateTime,
  formatNumber as formatLocalizedNumber,
  setActiveFormatLocale,
} from "../lib/format.ts";
import { EN_MESSAGES } from "./packs/en.ts";
import {
  ACTIVE_LOCALE_STORAGE_KEY,
  CUSTOM_LOCALE_STORAGE_KEY,
  DEFAULT_LOCALE,
  clearLocaleOverrides,
  exportLocaleTemplateJson,
  exportLocaleTemplateJsonAsync,
  findLocaleMeta,
  getCachedLocaleCatalog,
  getSupportedLocales,
  importLocalePackJson,
  interpolate,
  invalidateLocaleCache,
  isRegisteredLocale,
  loadLocaleCatalogWithStatus,
  loadStoredLocalePreference,
  negotiateLocale,
  normalizeLocale,
  resolveLocaleOrNull,
  restoreCustomLocalePacksFromStorage,
  saveStoredLocalePreference,
  subscribeLocaleRegistry,
  type LocaleDirection,
  type LocaleMetadata,
  type TranslationCatalog,
  type TranslationKey,
} from "./registry.ts";

interface StoreLocaleScope {
  defaultLocale?: string;
  enabledLocales?: string[];
}

interface I18nContextValue {
  locale: string;
  meta: LocaleMetadata;
  dir: LocaleDirection;
  locales: LocaleMetadata[];
  isLoading: boolean;
  loadError: string | null;
  retryLocaleLoad: () => void;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
  setLocale: (code: string) => void;
  formatMoney: (cents: number, currency?: string) => string;
  formatDate: (iso?: string | null) => string;
  formatNumber: (value: number) => string;
  importPackJson: (jsonText: string) => { code: string; keysApplied: number; totalKeys: number };
  exportTemplateJson: (baseCode?: string) => string;
  exportTemplateJsonAsync: (baseCode?: string) => Promise<string>;
  resetCustomPacks: () => void;
  setStoreLocaleScope: (scope: StoreLocaleScope | null) => void;
}

const I18nContext = createContext<I18nContextValue | null>(null);
const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

function readQueryLang(search?: string): string | null {
  const rawSearch =
    search !== undefined
      ? search
      : typeof window !== "undefined"
        ? window.location.search
        : "";
  if (!rawSearch) return null;
  try {
    return new URLSearchParams(rawSearch).get("lang");
  } catch {
    return null;
  }
}

function getBrowserLanguages(): readonly string[] | undefined {
  if (typeof navigator === "undefined") return undefined;
  if (Array.isArray(navigator.languages) && navigator.languages.length > 0) {
    return navigator.languages;
  }
  if (typeof navigator.language === "string" && navigator.language.trim()) {
    return [navigator.language];
  }
  return undefined;
}

function clearStaleUrlQueryLang(): void {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("lang")) return;
    url.searchParams.delete("lang");
    const nextUrl = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState(window.history.state, "", nextUrl);
  } catch {
    // ignore history errors in restricted environments
  }
}

function syncDocumentLocale(meta: LocaleMetadata): void {
  setActiveFormatLocale(meta.bcp47);
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.lang = meta.bcp47;
  root.dir = meta.dir;
  root.dataset.locale = meta.code;
}

function RouterQueryLangSync({
  onSearchChange,
}: {
  onSearchChange: (search: string) => void;
}) {
  const location = useLocation();
  useEffect(() => {
    onSearchChange(location.search);
  }, [location.search, onSearchChange]);
  return null;
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const inRouter = useInRouterContext();
  const [registryRev, setRegistryRev] = useState(0);
  const [scope, setScope] = useState<StoreLocaleScope | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const [locale, setLocaleState] = useState<string>(() => {
    restoreCustomLocalePacksFromStorage();
    const initial = negotiateLocale({
      queryLang: readQueryLang(),
      storedLang: loadStoredLocalePreference(),
      browserLanguages: getBrowserLanguages(),
    });
    syncDocumentLocale(findLocaleMeta(initial));
    return initial;
  });

  const [catalog, setCatalog] = useState<TranslationCatalog>(
    () => getCachedLocaleCatalog(locale) ?? EN_MESSAGES,
  );
  const [isLoading, setIsLoading] = useState<boolean>(
    () => getCachedLocaleCatalog(locale) === null,
  );
  const [loadError, setLoadError] = useState<string | null>(null);

  const scopeRef = useRef<StoreLocaleScope | null>(scope);
  scopeRef.current = scope;
  const hadScopeRef = useRef(false);
  const lastRouterQueryLangRef = useRef<string | null>(readQueryLang());
  const pendingAnnouncementRef = useRef<{ code: string; nativeName: string } | null>(null);

  useEffect(() => {
    return subscribeLocaleRegistry(() => {
      setRegistryRev((r) => r + 1);
    });
  }, []);

  // Cross-tab synchronization via localStorage events
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onStorage = (ev: StorageEvent) => {
      if (ev.key === ACTIVE_LOCALE_STORAGE_KEY && ev.newValue) {
        const resolved = resolveLocaleOrNull(ev.newValue);
        if (resolved) {
          setLocaleState((prev) => (prev === resolved ? prev : resolved));
        }
      } else if (ev.key === CUSTOM_LOCALE_STORAGE_KEY) {
        restoreCustomLocalePacksFromStorage();
        setRegistryRev((r) => r + 1);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  // React to ?lang= query changes during client-side React Router navigations
  const handleRouterSearchChange = useCallback((search: string) => {
    const queryLang = readQueryLang(search);
    if (queryLang === lastRouterQueryLangRef.current) return;
    lastRouterQueryLangRef.current = queryLang;
    if (!queryLang || !queryLang.trim()) return;
    const resolved = resolveLocaleOrNull(queryLang);
    if (!resolved) return;
    const activeScope = scopeRef.current;
    if (activeScope?.enabledLocales && activeScope.enabledLocales.length > 0) {
      const allowed = new Set(
        activeScope.enabledLocales
          .map((c) => resolveLocaleOrNull(c))
          .filter((c): c is string => Boolean(c)),
      );
      if (allowed.size > 0 && !allowed.has(resolved)) return;
    }
    setLocaleState((prev) => (prev === resolved ? prev : resolved));
  }, []);

  // Re-negotiate when entering a storefront scope OR restoring user preference upon leaving one
  useEffect(() => {
    if (scope) {
      hadScopeRef.current = true;
      const negotiated = negotiateLocale({
        queryLang: readQueryLang(),
        storedLang: loadStoredLocalePreference(),
        storeDefaultLang: scope.defaultLocale,
        browserLanguages: getBrowserLanguages(),
        enabledLocales: scope.enabledLocales,
      });
      setLocaleState((prev) => (prev === negotiated ? prev : negotiated));
      return;
    }
    if (!hadScopeRef.current) return;
    hadScopeRef.current = false;
    const restored = negotiateLocale({
      queryLang: readQueryLang(),
      storedLang: loadStoredLocalePreference(),
      browserLanguages: getBrowserLanguages(),
    });
    setLocaleState((prev) => (prev === restored ? prev : restored));
  }, [scope]);

  const meta = useMemo(() => findLocaleMeta(locale), [locale, registryRev]);
  const locales = useMemo(
    () => getSupportedLocales(scope?.enabledLocales),
    [scope?.enabledLocales, registryRev],
  );

  // Update synchronous format locale before children render so formatCents/formatDateTime never read stale lang
  setActiveFormatLocale(meta.bcp47);

  // Sync <html lang>, <html dir>, and data-locale synchronously before paint
  useIsomorphicLayoutEffect(() => {
    syncDocumentLocale(meta);
  }, [meta]);

  // Load translation catalog whenever active locale, registry, or retry token changes
  useEffect(() => {
    const announceIfPending = (loadedCatalog: TranslationCatalog) => {
      const pending = pendingAnnouncementRef.current;
      if (!pending || pending.code !== locale) return;
      pendingAnnouncementRef.current = null;
      if (typeof window !== "undefined") {
        const msg = interpolate(loadedCatalog["a11y.languageChanged"], {
          language: pending.nativeName,
        });
        window.dispatchEvent(
          new CustomEvent("galx:a11y-announce", {
            detail: { message: msg, politeness: "polite" },
          }),
        );
      }
    };

    const cached = getCachedLocaleCatalog(locale);
    if (cached) {
      setCatalog((prev) => (prev === cached ? prev : cached));
      setIsLoading(false);
      setLoadError(null);
      announceIfPending(cached);
      return;
    }

    let active = true;
    setIsLoading(true);
    setLoadError(null);

    void loadLocaleCatalogWithStatus(locale).then((result) => {
      if (!active) return;
      setCatalog((prev) => (prev === result.catalog ? prev : result.catalog));
      setIsLoading(false);
      setLoadError(result.failed ? (result.error ?? `Failed to load language pack "${locale}"`) : null);
      announceIfPending(result.catalog);
    });

    return () => {
      active = false;
    };
  }, [locale, registryRev, reloadToken]);

  const setLocale = useCallback((rawCode: string) => {
    const nextCode = normalizeLocale(rawCode);
    const nextMeta = findLocaleMeta(nextCode);
    clearStaleUrlQueryLang();
    lastRouterQueryLangRef.current = null;
    saveStoredLocalePreference(nextCode);
    syncDocumentLocale(nextMeta);
    pendingAnnouncementRef.current = { code: nextCode, nativeName: nextMeta.nativeName };
    setLocaleState(nextCode);
  }, []);

  const retryLocaleLoad = useCallback(() => {
    invalidateLocaleCache(locale);
    setReloadToken((n) => n + 1);
  }, [locale]);

  const t = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>): string => {
      const template = catalog[key] ?? EN_MESSAGES[key] ?? key;
      return interpolate(template, params);
    },
    [catalog],
  );

  const formatMoney = useCallback(
    (cents: number, currency = "USD") => formatCents(cents, currency, meta.bcp47),
    [meta.bcp47],
  );

  const formatDate = useCallback(
    (iso?: string | null) => formatDateTime(iso, meta.bcp47),
    [meta.bcp47],
  );

  const formatNumber = useCallback(
    (value: number) => formatLocalizedNumber(value, meta.bcp47),
    [meta.bcp47],
  );

  const importPackJson = useCallback((jsonText: string) => {
    const res = importLocalePackJson(jsonText);
    clearStaleUrlQueryLang();
    lastRouterQueryLangRef.current = null;
    saveStoredLocalePreference(res.code);
    syncDocumentLocale(findLocaleMeta(res.code));
    setLocaleState(res.code);
    return res;
  }, []);

  const exportTemplateJson = useCallback(
    (baseCode?: string) => exportLocaleTemplateJson(baseCode ?? meta.code),
    [meta.code],
  );

  const exportTemplateJsonAsync = useCallback(
    (baseCode?: string) => exportLocaleTemplateJsonAsync(baseCode ?? meta.code),
    [meta.code],
  );

  const resetCustomPacks = useCallback(() => {
    clearLocaleOverrides();
    setLocaleState((current) => {
      if (isRegisteredLocale(current)) return current;
      saveStoredLocalePreference(DEFAULT_LOCALE);
      syncDocumentLocale(findLocaleMeta(DEFAULT_LOCALE));
      return DEFAULT_LOCALE;
    });
  }, []);

  const setStoreLocaleScope = useCallback((next: StoreLocaleScope | null) => {
    setScope((prev) => {
      if (prev === next) return prev;
      if (!prev || !next) return next;
      const prevList = prev.enabledLocales ?? [];
      const nextList = next.enabledLocales ?? [];
      if (
        prev.defaultLocale === next.defaultLocale &&
        prevList.length === nextList.length &&
        prevList.every((v, i) => v === nextList[i])
      ) {
        return prev;
      }
      return next;
    });
  }, []);

  const value = useMemo<I18nContextValue>(
    () => ({
      locale: meta.code,
      meta,
      dir: meta.dir,
      locales,
      isLoading,
      loadError,
      retryLocaleLoad,
      t,
      setLocale,
      formatMoney,
      formatDate,
      formatNumber,
      importPackJson,
      exportTemplateJson,
      exportTemplateJsonAsync,
      resetCustomPacks,
      setStoreLocaleScope,
    }),
    [
      meta,
      locales,
      isLoading,
      loadError,
      retryLocaleLoad,
      t,
      setLocale,
      formatMoney,
      formatDate,
      formatNumber,
      importPackJson,
      exportTemplateJson,
      exportTemplateJsonAsync,
      resetCustomPacks,
      setStoreLocaleScope,
    ],
  );

  return (
    <I18nContext.Provider value={value}>
      {inRouter && <RouterQueryLangSync onSearchChange={handleRouterSearchChange} />}
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (ctx) return ctx;
  // Safe fallback if rendered outside provider (e.g. isolated component smoke test)
  const fallbackMeta = findLocaleMeta("en");
  return {
    locale: "en",
    meta: fallbackMeta,
    dir: "ltr",
    locales: getSupportedLocales(),
    isLoading: false,
    loadError: null,
    retryLocaleLoad: () => {},
    t: (key, params) => interpolate(EN_MESSAGES[key] ?? key, params),
    setLocale: () => {},
    formatMoney: (cents, currency = "USD") => formatCents(cents, currency, "en-US"),
    formatDate: (iso) => formatDateTime(iso, "en-US"),
    formatNumber: (value) => formatLocalizedNumber(value, "en-US"),
    importPackJson: importLocalePackJson,
    exportTemplateJson: exportLocaleTemplateJson,
    exportTemplateJsonAsync: exportLocaleTemplateJsonAsync,
    resetCustomPacks: () => clearLocaleOverrides(),
    setStoreLocaleScope: () => {},
  };
}
