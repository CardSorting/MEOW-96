// [LAYER: UI]
import {
  createContext,
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRequiredContext } from "@/lib/react-context";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Link, Navigate, Outlet, useLocation, useParams } from "react-router-dom";
import { AccessibilityMenu } from "@/components/ui/AccessibilityMenu";
import { LanguageSwitcher } from "@/components/ui/LanguageSwitcher";
import { ApiError, PORTAL_SESSION_EXPIRED_EVENT } from "@/api/http";
import { onCacheInvalidation } from "@/api/cache-bus";
import { getPublicComplianceState, invalidatePublicComplianceCache } from "@/api/compliance";
import type { EbookCatalogResponse } from "@/api/ebooks";
import type { MediaCatalogResponse } from "@/api/media";
import {
  getPublishedStore,
  getStoreCart,
  getStoreCatalog,
  subscribeCrossTabCartUpdates,
} from "@/api/storefront";
import { ErrorState, LoadingState } from "@/components/ui/StateViews";
import { useI18n } from "@/i18n/context";
import { loadLocalAgeVerification } from "@/lib/age-gate";
import { loadStorefrontCartId, loadStorefrontToken, saveStorefrontToken } from "@/lib/storage";
import { useAuth } from "@/lib/auth-context";
import { hasPendingCheckoutRecovery } from "@/lib/checkout-storage";
import { hasSavedCookieConsent } from "@/lib/cookie-consent";
import { cn } from "@/lib/format";
import { resolveStorefrontBreadcrumb } from "@/lib/navigation";
import { ROUTES } from "@/lib/routes";
import { parseStorefrontConfig } from "@/lib/storefront-config";
import type { ReportPreset } from "@/lib/storefront-policies";
import type {
  CartStateRecord,
  CmsAppRecord,
  CmsProductRecord,
  DmSafetyPolicy,
  PublicComplianceState,
  StorefrontBrandingConfig,
} from "@/types/galx";
import {
  getStorefrontMainBottomPaddingClass,
} from "@/components/storefront/storefrontMobileHelpers";
import { StorefrontFooter } from "./StorefrontFooter";
import {
  StorefrontHeader,
  StorefrontMobileBottomNav,
  type StorefrontNavItem,
} from "./StorefrontHeader";
import { StorefrontOverlays } from "./StorefrontOverlays";

interface StorefrontContextValue {
  slug: string;
  store: CmsAppRecord | null;
  branding: StorefrontBrandingConfig;
  catalog: CmsProductRecord[];
  cart: CartStateRecord | null;
  categories: string[];
  loading: boolean;
  error: string | null;
  compliancePolicy: DmSafetyPolicy | null;
  complianceState: PublicComplianceState | null;
  ebookCatalog: EbookCatalogResponse | null;
  mediaCatalog: MediaCatalogResponse | null;
  refreshCart: () => Promise<void>;
  setCartDirect: (next: CartStateRecord) => void;
  openCartDrawer: () => void;
  refreshStore: () => Promise<void>;
  refreshCompliance: () => Promise<void>;
  openReportModal: (preset?: ReportPreset) => void;
}

const StorefrontContext = createContext<StorefrontContextValue | null>(null);

export function useStorefront(): StorefrontContextValue {
  return useRequiredContext(StorefrontContext, "useStorefront must be used inside StorefrontLayout");
}

export function StorefrontLayout() {
  const { tenantSlug = "" } = useParams<{ tenantSlug: string }>();
  const location = useLocation();
  const { principal } = useAuth();
  const { t, setStoreLocaleScope } = useI18n();
  const [store, setStore] = useState<CmsAppRecord | null>(null);
  const [catalog, setCatalog] = useState<CmsProductRecord[]>([]);
  const [cart, setCart] = useState<CartStateRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbiddenRedirect, setForbiddenRedirect] = useState(false);
  const [cookiePrefsOpen, setCookiePrefsOpen] = useState(false);
  const [needsCookieBanner, setNeedsCookieBanner] = useState(
    () => !hasSavedCookieConsent(tenantSlug),
  );
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);
  const [complianceState, setComplianceState] = useState<PublicComplianceState | null>(null);
  const [ageVerifiedLocal, setAgeVerifiedLocal] = useState(() =>
    loadLocalAgeVerification(tenantSlug, 18),
  );
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportPreset, setReportPreset] = useState<ReportPreset | null>(null);
  const [sessionExpiredNotice, setSessionExpiredNotice] = useState(false);

  const cartReqSeqRef = useRef(0);
  const openCartDrawer = useCallback(() => setCartDrawerOpen(true), []);
  const setCartDirect = useCallback((next: CartStateRecord) => {
    cartReqSeqRef.current += 1;
    setCart(next);
  }, []);
  const openReportModal = useCallback((preset?: ReportPreset) => {
    setReportPreset(preset ?? { targetKind: "storefront" });
    setReportModalOpen(true);
  }, []);

  useEffect(() => {
    const minAge = complianceState?.policy?.r18MinimumAge ?? 18;
    setAgeVerifiedLocal(loadLocalAgeVerification(tenantSlug, minAge));
  }, [tenantSlug, complianceState?.policy?.r18MinimumAge]);

  const r18Active = Boolean(complianceState?.policy?.r18Disclosed);
  const r18MinAge = complianceState?.policy?.r18MinimumAge ?? 18;
  const isAgeGated =
    r18Active && !complianceState?.viewer?.ageVerified && !ageVerifiedLocal;

  const refreshCompliance = useCallback(async () => {
    if (!tenantSlug) return;
    invalidatePublicComplianceCache(tenantSlug);
    try {
      const next = await getPublicComplianceState(tenantSlug);
      setComplianceState(next);
    } catch {
      // compliance endpoint may be unavailable during partial boot
    }
  }, [tenantSlug]);

  const refreshCart = useCallback(async () => {
    if (!tenantSlug) return;
    const seq = ++cartReqSeqRef.current;
    try {
      const nextCart = await getStoreCart(tenantSlug);
      if (seq === cartReqSeqRef.current) {
        setCart(nextCart);
      }
    } catch {
      // cart may not be initialized yet
    }
  }, [tenantSlug]);

  const storeReqIdRef = useRef(0);
  const tRef = useRef(t);
  tRef.current = t;
  const loadedSlugRef = useRef<string>("");
  const refreshStore = useCallback(async () => {
    if (!tenantSlug) return;
    const reqId = ++storeReqIdRef.current;
    const cartSeq = ++cartReqSeqRef.current;
    if (loadedSlugRef.current !== tenantSlug) {
      setLoading(true);
    }
    setError(null);
    setForbiddenRedirect(false);
    try {
      const hasExistingCartOrCustomer = Boolean(
        loadStorefrontCartId(tenantSlug) || loadStorefrontToken(tenantSlug),
      );
      const [siteRes, catalogRes, cartRes, complianceRes] = await Promise.allSettled([
        getPublishedStore(tenantSlug),
        getStoreCatalog(tenantSlug),
        hasExistingCartOrCustomer ? getStoreCart(tenantSlug) : Promise.resolve(null),
        getPublicComplianceState(tenantSlug),
      ]);
      if (reqId !== storeReqIdRef.current) return;

      if (siteRes.status === "rejected") {
        const siteErr = siteRes.reason;
        loadedSlugRef.current = "";
        setStore(null);
        setCatalog([]);
        if (siteErr instanceof ApiError && siteErr.status === 403) {
          setForbiddenRedirect(true);
          return;
        }
        setError(tRef.current("store.nav.loadError", { slug: tenantSlug }));
        return;
      }

      loadedSlugRef.current = tenantSlug;
      setStore(siteRes.value);

      if (catalogRes.status === "fulfilled") setCatalog(catalogRes.value.filter((p) => p.active));
      else setCatalog([]);

      if (
        cartRes.status === "fulfilled" &&
        cartRes.value !== null &&
        cartSeq === cartReqSeqRef.current
      ) {
        setCart(cartRes.value);
      }
      if (complianceRes.status === "fulfilled") setComplianceState(complianceRes.value);
    } catch (err) {
      if (reqId === storeReqIdRef.current) {
        setError(err instanceof Error ? err.message : tRef.current("store.nav.loadError", { slug: tenantSlug }));
      }
    } finally {
      if (reqId === storeReqIdRef.current) {
        setLoading(false);
      }
    }
  }, [tenantSlug]);

  useEffect(() => {
    return subscribeCrossTabCartUpdates(tenantSlug, setCartDirect);
  }, [tenantSlug, setCartDirect]);

  useEffect(() => {
    void refreshStore();
  }, [refreshStore]);

  useEffect(() => {
    const onPortalExpired = () => {
      if (!tenantSlug) return;
      if (!loadStorefrontToken(tenantSlug)) return;
      saveStorefrontToken(tenantSlug, "");
      setSessionExpiredNotice(true);
      if (location.pathname.endsWith("/checkout") && hasPendingCheckoutRecovery(tenantSlug)) {
        return;
      }
      void refreshCart();
    };
    const onCrossTabStorage = (ev: StorageEvent) => {
      if (!tenantSlug || !ev.key) return;
      if (ev.key.includes(`:${tenantSlug}`) || ev.key === "galx_storefront_cart_id" || ev.key === "galx_storefront_token") {
        void refreshCart();
      }
    };
    window.addEventListener(PORTAL_SESSION_EXPIRED_EVENT, onPortalExpired);
    window.addEventListener("storage", onCrossTabStorage);
    return () => {
      window.removeEventListener(PORTAL_SESSION_EXPIRED_EVENT, onPortalExpired);
      window.removeEventListener("storage", onCrossTabStorage);
    };
  }, [tenantSlug, refreshCart, location.pathname]);

  const branding = useMemo(() => parseStorefrontConfig(store), [store]);
  const [ebookCatalog, setEbookCatalog] = useState<EbookCatalogResponse | null>(null);
  const [mediaCatalog, setMediaCatalog] = useState<MediaCatalogResponse | null>(null);
  const [ebooksNavEnabled, setEbooksNavEnabled] = useState(false);
  const [mediaCatalogHasItems, setMediaCatalogHasItems] = useState(false);
  const fetchedEbooksSlugRef = useRef<string>("");
  const fetchedMediaSlugRef = useRef<string>("");
  const ebooksReqIdRef = useRef(0);
  const mediaReqIdRef = useRef(0);
  const [ebooksEpoch, setEbooksEpoch] = useState(0);
  const [mediaEpoch, setMediaEpoch] = useState(0);

  useEffect(() => {
    setCart(null);
    setComplianceState(null);
    setEbookCatalog(null);
    setMediaCatalog(null);
    setEbooksNavEnabled(false);
    setMediaCatalogHasItems(false);
    fetchedEbooksSlugRef.current = "";
    fetchedMediaSlugRef.current = "";
    ebooksReqIdRef.current += 1;
    mediaReqIdRef.current += 1;
    setNeedsCookieBanner(!hasSavedCookieConsent(tenantSlug));
  }, [tenantSlug]);

  useEffect(() => {
    const resetEbooks = (targetSlug?: string) => {
      if (targetSlug && targetSlug !== tenantSlug) return;
      setEbookCatalog(null);
      fetchedEbooksSlugRef.current = "";
      ebooksReqIdRef.current += 1;
      setEbooksEpoch((e) => e + 1);
    };
    const resetMedia = (targetSlug?: string) => {
      if (targetSlug && targetSlug !== tenantSlug) return;
      setMediaCatalog(null);
      fetchedMediaSlugRef.current = "";
      mediaReqIdRef.current += 1;
      setMediaEpoch((e) => e + 1);
    };
    const offEbooks = onCacheInvalidation("ebooks", resetEbooks);
    const offMedia = onCacheInvalidation("media", resetMedia);
    const offSession = onCacheInvalidation("session", () => {
      resetEbooks();
      resetMedia();
    });
    return () => {
      offEbooks();
      offMedia();
      offSession();
    };
  }, [tenantSlug]);

  const onEbooksRoute = location.pathname.endsWith("/ebooks");
  const onMediaRoute = location.pathname.endsWith("/media");

  useEffect(() => {
    if (!tenantSlug) return;
    if (fetchedEbooksSlugRef.current === tenantSlug) return;
    const shouldFetchEbooks = onEbooksRoute || (store !== null && branding.ebooksEnabled === true);
    if (!shouldFetchEbooks) {
      if (store !== null && !branding.ebooksEnabled) {
        setEbookCatalog(null);
        setEbooksNavEnabled(false);
      }
      return;
    }
    const reqId = ++ebooksReqIdRef.current;
    void import("@/api/ebooks")
      .then(({ getPublicEbookCatalog }) => getPublicEbookCatalog(tenantSlug))
      .then((res) => {
        if (reqId === ebooksReqIdRef.current) {
          fetchedEbooksSlugRef.current = tenantSlug;
          setEbookCatalog(res);
          setEbooksNavEnabled(Boolean(res.enabled && res.settings?.showInNav !== false));
        }
      })
      .catch(() => {
        if (reqId === ebooksReqIdRef.current) {
          setEbookCatalog(null);
          setEbooksNavEnabled(false);
        }
      });
  }, [tenantSlug, store, branding.ebooksEnabled, onEbooksRoute, ebooksEpoch]);

  useEffect(() => {
    if (!tenantSlug) return;
    if (fetchedMediaSlugRef.current === tenantSlug) return;
    const shouldFetchMedia = onMediaRoute || (store !== null && branding.mediaEnabled === true);
    if (!shouldFetchMedia) {
      if (store !== null && !branding.mediaEnabled) {
        setMediaCatalog(null);
        setMediaCatalogHasItems(false);
      }
      return;
    }
    const reqId = ++mediaReqIdRef.current;
    void import("@/api/media")
      .then(({ getPublicMediaCatalog }) => getPublicMediaCatalog(tenantSlug))
      .then((res) => {
        if (reqId === mediaReqIdRef.current) {
          fetchedMediaSlugRef.current = tenantSlug;
          setMediaCatalog(res);
          setMediaCatalogHasItems(
            Boolean(
              res.enabled &&
              res.settings?.showInNav !== false &&
              (res.media?.length ?? 0) > 0,
            ),
          );
        }
      })
      .catch(() => {
        if (reqId === mediaReqIdRef.current) {
          setMediaCatalog(null);
          setMediaCatalogHasItems(false);
        }
      });
  }, [tenantSlug, store, branding.mediaEnabled, onMediaRoute, mediaEpoch]);

  const showEbooksNav = ebooksNavEnabled || Boolean(branding.ebooksEnabled);
  const showMediaNav = mediaCatalogHasItems || Boolean(branding.mediaEnabled);
  const displayStoreName = branding.storeName || tenantSlug;

  const autoBreadcrumbs = useMemo(
    () => resolveStorefrontBreadcrumb(location.pathname, tenantSlug, displayStoreName),
    [location.pathname, tenantSlug, displayStoreName],
  );

  useEffect(() => {
    const subLabel = autoBreadcrumbs?.[autoBreadcrumbs.length - 1]?.label;
    const fallbackTitle = displayStoreName || t("store.ext.storefront");
    document.title = subLabel
      ? `${subLabel} · ${fallbackTitle}`
      : displayStoreName
        ? `${displayStoreName} — ${t("store.ext.storefront")}`
        : t("store.ext.storefront");
  }, [autoBreadcrumbs, displayStoreName, t]);

  useEffect(() => {
    setStoreLocaleScope({
      defaultLocale: branding.defaultLocale,
      enabledLocales: branding.enabledLocales,
    });
    return () => setStoreLocaleScope(null);
  }, [branding.defaultLocale, branding.enabledLocales, setStoreLocaleScope]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of catalog) {
      if (p.category?.trim()) set.add(p.category.trim());
    }
    return Array.from(set).sort();
  }, [catalog]);

  const cartCount = useMemo(
    () => (cart?.items ?? []).reduce((sum, item) => sum + item.quantity, 0),
    [cart],
  );

  const navItems = useMemo<StorefrontNavItem[]>(() => {
    const items: StorefrontNavItem[] = [
      { to: ROUTES.storeRoot(tenantSlug), label: t("store.nav.home"), end: true },
      { to: ROUTES.storeProducts(tenantSlug), label: t("store.footer.shop") },
    ];
    items.push(
      { to: ROUTES.storeMessages(tenantSlug), label: t("store.nav.messages") },
      { to: ROUTES.storeApps(tenantSlug), label: t("store.nav.apps") },
    );
    if (showEbooksNav) {
      items.push({ to: ROUTES.storeEbooks(tenantSlug), label: t("store.nav.ebooks") });
    }
    if (showMediaNav) {
      items.push({ to: ROUTES.storeMedia(tenantSlug), label: t("store.nav.media") });
    }
    items.push({ to: ROUTES.storeBio(tenantSlug), label: t("store.nav.bio") });
    return items;
  }, [tenantSlug, showEbooksNav, showMediaNav, t]);

  const value = useMemo<StorefrontContextValue>(
    () => ({
      slug: tenantSlug,
      store,
      branding,
      catalog,
      cart,
      categories,
      loading,
      error,
      compliancePolicy: complianceState?.policy ?? null,
      complianceState,
      ebookCatalog,
      mediaCatalog,
      refreshCart,
      setCartDirect,
      openCartDrawer,
      refreshStore,
      refreshCompliance,
      openReportModal,
    }),
    [
      tenantSlug,
      store,
      branding,
      catalog,
      cart,
      categories,
      loading,
      error,
      complianceState,
      ebookCatalog,
      mediaCatalog,
      refreshCart,
      setCartDirect,
      openCartDrawer,
      refreshStore,
      refreshCompliance,
      openReportModal,
    ],
  );

  const isBioAppMode = /\/bio(\/|$)/.test(location.pathname);
  const isDedicatedAppMode =
    isBioAppMode ||
    /\/(messages|apps(\/[^/]+)?|pages\/[^/]+)\/?$/.test(location.pathname);

  if (forbiddenRedirect) {
    return <Navigate to={ROUTES.home} replace />;
  }

  return (
    <StorefrontContext.Provider value={value}>
      <div
        className={cn(
          "flex flex-col bg-background text-foreground",
          isDedicatedAppMode
            ? "h-dvh overflow-hidden"
            : cn("min-h-screen", !isAgeGated && "pb-[calc(3.5rem+env(safe-area-inset-bottom))] lg:pb-0"),
        )}
      >
        <nav aria-label={t("a11y.skipLinksAria")} className="skip-links">
          <a href="#main-content" className="skip-link">
            {t("a11y.skipToMain")}
          </a>
          {!isDedicatedAppMode && (
            <>
              <a href="#store-primary-nav" className="skip-link">
                {t("a11y.skipToNav")}
              </a>
              <a href="#store-footer" className="skip-link">
                {t("a11y.skipToFooter")}
              </a>
            </>
          )}
        </nav>

        {!isDedicatedAppMode && branding.announcementText && (
          <div className="bg-primary px-4 py-1.5 text-center text-xs font-medium text-primary-foreground">
            {branding.announcementText}
          </div>
        )}

        {isDedicatedAppMode && !isBioAppMode && (
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-card/95 px-3 py-1.5 backdrop-blur sm:px-4">
            <Link
              to={ROUTES.storeRoot(tenantSlug)}
              className="inline-flex min-w-0 items-center gap-1.5 rounded-md text-xs font-semibold text-foreground hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ChevronLeft className="h-3.5 w-3.5 shrink-0 rtl:rotate-180" aria-hidden="true" />
              <span className="truncate">{displayStoreName}</span>
            </Link>
            <div className="flex shrink-0 items-center gap-1.5">
              <LanguageSwitcher compact align="end" />
              <AccessibilityMenu
                compact
                statementHref={ROUTES.storePage(tenantSlug, "accessibility")}
              />
            </div>
          </div>
        )}

        {!isDedicatedAppMode && !(error && !store) && (
          <StorefrontHeader
            slug={tenantSlug}
            displayStoreName={displayStoreName}
            branding={branding}
            catalog={catalog}
            categories={categories}
            cartCount={cartCount}
            navItems={navItems}
            r18Active={r18Active}
            r18MinAge={r18MinAge}
            isAgeGated={isAgeGated}
            onOpenCartDrawer={openCartDrawer}
          />
        )}

        <main
          id="main-content"
          tabIndex={-1}
          aria-hidden={isAgeGated || undefined}
          className={cn(
            isDedicatedAppMode
              ? "flex min-h-0 w-full flex-1 flex-col overflow-hidden"
              : cn(
                  "mx-auto w-full max-w-7xl flex-1 px-4 py-5 sm:px-6 sm:py-8",
                  getStorefrontMainBottomPaddingClass({
                    pagePath: location.pathname,
                    cartItemCount: cartCount,
                  }),
                ),
            isAgeGated && "pointer-events-none select-none blur-md",
          )}
        >
          {loading ? (
            <LoadingState label={t("store.nav.loading")} />
          ) : error ? (
            <div className="mx-auto max-w-xl space-y-4 py-6">
              <ErrorState
                message={
                  tenantSlug.startsWith("cms_")
                    ? principal
                      ? t("store.ext.draftStoreNotice", { slug: tenantSlug })
                      : t("store.ext.storeNotLive")
                    : error
                }
                onRetry={() => void refreshStore()}
              />
              <div className="flex flex-wrap items-center gap-2">
                {principal && (
                  <>
                    <Link
                      to={ROUTES.consoleStorefront}
                      className="inline-flex h-8 items-center rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {t("store.ext.publishStorefront")}
                    </Link>
                    <Link
                      to={ROUTES.consoleOverview}
                      className="inline-flex h-8 items-center rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {t("landing.nav.openConsole")}
                    </Link>
                  </>
                )}
                <Link
                  to={ROUTES.home}
                  className="inline-flex h-8 items-center rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {t("store.ext.returnHome")}
                </Link>
              </div>
            </div>
          ) : (
            <div
              className={
                isDedicatedAppMode
                  ? "flex min-h-0 flex-1 flex-col overflow-hidden"
                  : "space-y-4"
              }
            >
              {!isDedicatedAppMode && autoBreadcrumbs && (
                <nav aria-label={t("store.nav.breadcrumbAria")}>
                  <ol className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    {autoBreadcrumbs.map((crumb, idx) => {
                      const isLast = idx === autoBreadcrumbs.length - 1;
                      return (
                        <Fragment key={`${crumb.label}-${idx}`}>
                          {idx > 0 && (
                            <ChevronRight
                              className="h-3.5 w-3.5 shrink-0 rtl:rotate-180"
                              aria-hidden="true"
                            />
                          )}
                          <li>
                            {crumb.to && !isLast ? (
                              <Link
                                to={crumb.to}
                                className="rounded hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                {crumb.label}
                              </Link>
                            ) : (
                              <span
                                aria-current={isLast ? "page" : undefined}
                                className={isLast ? "font-medium text-foreground" : undefined}
                              >
                                {crumb.label}
                              </span>
                            )}
                          </li>
                        </Fragment>
                      );
                    })}
                  </ol>
                </nav>
              )}
              {sessionExpiredNotice && (
                <div
                  role="alert"
                  className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200"
                >
                  <span>{t("store.ext.sessionExpired")}</span>
                  <button
                    type="button"
                    onClick={() => setSessionExpiredNotice(false)}
                    className="font-medium underline"
                  >
                    {t("common.close")}
                  </button>
                </div>
              )}
              <Outlet key={tenantSlug} />
            </div>
          )}
        </main>

        {!isDedicatedAppMode && !(error && !store) && (
          <StorefrontFooter
            slug={tenantSlug}
            branding={branding}
            complianceState={complianceState}
            showEbooksNav={showEbooksNav}
            showMediaNav={showMediaNav}
            onReportStorefront={() => openReportModal({ targetKind: "storefront" })}
            onOpenCookiePrefs={() => setCookiePrefsOpen(true)}
          />
        )}

        {!isDedicatedAppMode && !isAgeGated && !(error && !store) && (
          <StorefrontMobileBottomNav
            slug={tenantSlug}
            cartCount={cartCount}
            onOpenCartDrawer={openCartDrawer}
          />
        )}

        {!(error && !store) && (
          <StorefrontOverlays
            slug={tenantSlug}
            displayStoreName={displayStoreName}
            branding={branding}
            pagePath={location.pathname}
            hideMessenger={location.pathname.endsWith("/messages") || isBioAppMode}
            cart={cart}
            catalog={catalog}
            cartDrawerOpen={cartDrawerOpen}
            onCloseCartDrawer={() => setCartDrawerOpen(false)}
            onCartUpdated={setCartDirect}
            needsCookieBanner={needsCookieBanner}
            cookiePrefsOpen={cookiePrefsOpen}
            onOpenCookiePrefs={() => setCookiePrefsOpen(true)}
            onCloseCookiePrefs={() => setCookiePrefsOpen(false)}
            onConsentSaved={() => setNeedsCookieBanner(false)}
            reportModalOpen={reportModalOpen}
            reportPreset={reportPreset}
            onCloseReportModal={() => setReportModalOpen(false)}
            onRefreshCompliance={() => void refreshCompliance()}
            isAgeGated={isAgeGated}
            r18MinAge={r18MinAge}
            complianceState={complianceState}
            onAgeVerified={() => {
              setAgeVerifiedLocal(true);
              void refreshCompliance();
            }}
          />
        )}
      </div>
    </StorefrontContext.Provider>
  );
}
