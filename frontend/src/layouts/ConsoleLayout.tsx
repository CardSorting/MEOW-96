// [LAYER: UI]
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { lazyWithRetry as lazy } from "@/lib/lazy-import";
import {
  ExternalLink,
  Menu,
  PanelRight,
  RefreshCw,
  Rocket,
  WifiOff,
} from "lucide-react";
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import { ConsoleQuickCreateMenu } from "@/components/console/ConsoleQuickCreateMenu";
import { Button } from "@/components/ui/Button";
import { CommandTriggerButton } from "@/components/ui/CommandTriggerButton";
import { ErrorState, LoadingState } from "@/components/ui/StateViews";
import { StoreSwitcherPopover } from "@/components/ui/StoreSwitcherPopover";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import { ConsoleMetricsProvider, useConsoleMetrics } from "@/lib/console-metrics-context";
import { cn } from "@/lib/format";
import {
  ALL_CONSOLE_NAV_ITEMS,
  CONSOLE_SECTION_SUBNAV,
  resolveRouteBreadcrumb,
} from "@/lib/navigation";
import { ROUTES } from "@/lib/routes";
import { canCreateStore } from "@/lib/tenant-access";
import { resolveMerchantPortalRoute } from "@/lib/onboarding-routing";
import { useFocusTrap } from "@/lib/use-focus-trap";
import type { StoreArchetype } from "@/types/galx";
import {
  CONSOLE_MOBILE_PRIMARY_TABS,
  computeMobileNavBadges,
  resolveActiveConsoleMobileTab,
} from "./console-mobile-nav-helpers";
import { ConsoleMobileBottomNav } from "./ConsoleMobileBottomNav";
import { ConsoleRightSidebar } from "./ConsoleRightSidebar";
import { ConsoleSidebarRail } from "./ConsoleSidebarRail";

const CreateStoreModal = lazy(() =>
  import("@/pages/console/CreateStoreModal").then((m) => ({
    default: m.CreateStoreModal,
  })),
);

const COLLAPSE_STORAGE_KEY = "galx:console:nav-collapsed";
const PINNED_NAV_KEY = "galx:console:pinned-nav";
const DEFAULT_PINNED_ROUTES = [
  ROUTES.consoleOverview,
  ROUTES.consoleOrders,
  ROUTES.consoleProducts,
];
const VALID_PINNED_SET = new Set(ALL_CONSOLE_NAV_ITEMS.map((i) => i.to));

const CONSOLE_ROUTE_PREFETCHERS: Record<string, () => Promise<unknown>> = {
  [ROUTES.consoleOverview]: () => import("@/pages/console/OverviewPage"),
  [ROUTES.consoleProducts]: () => import("@/pages/console/ProductsPage"),
  [ROUTES.consoleOrders]: () => import("@/pages/console/OrdersPage"),
  [ROUTES.consoleCustomers]: () => import("@/pages/console/CustomersPage"),
  [ROUTES.consoleAnalytics]: () => import("@/pages/console/AnalyticsPage"),
  [ROUTES.consoleBilling]: () => import("@/pages/console/BillingPayoutsPage"),
  [ROUTES.consoleSettings]: () => import("@/pages/console/SettingsPage"),
  [ROUTES.consoleStorefront]: () => import("@/pages/console/StorefrontConfigPage"),
};

function loadCollapsedGroups(): Record<string, boolean> {
  try {
    const raw = window.localStorage.getItem(COLLAPSE_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

function loadPinnedRoutes(): string[] {
  try {
    const raw = window.localStorage.getItem(PINNED_NAV_KEY);
    if (!raw) return DEFAULT_PINNED_ROUTES;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === "string").slice(0, 6)
      : DEFAULT_PINNED_ROUTES;
  } catch {
    return DEFAULT_PINNED_ROUTES;
  }
}

function ConsoleShell() {
  const {
    settings,
    principal,
    authChecked,
    connectionDegraded,
    sessionExpired,
    stores,
    activeStore,
    storesLoading,
    storesLoaded,
    storesError,
    ensureStoresLoaded,
    refreshStores,
    refreshSession,
    updateSettings,
    signOut,
  } = useAuth();
  const { t } = useI18n();
  const location = useLocation();
  const navigate = useNavigate();
  const metrics = useConsoleMetrics();
  const activePrimaryTab = resolveActiveConsoleMobileTab(location.pathname, false);
  const desktopNavBadges = useMemo(
    () =>
      computeMobileNavBadges({
        unfulfilledOrders: metrics.unfulfilledOrders,
        lowStockCount: metrics.lowStockCount,
        unreadMessages: metrics.unreadMessages,
        openTickets: metrics.openTickets,
      }),
    [metrics.lowStockCount, metrics.openTickets, metrics.unfulfilledOrders, metrics.unreadMessages],
  );

  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileDrawerRef = useRef<HTMLElement>(null);
  const [rightDrawerOpen, setRightDrawerOpen] = useState(false);
  const rightDrawerRef = useRef<HTMLElement>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [createPreset, setCreatePreset] = useState<
    | {
        archetype?: StoreArchetype;
        name?: string;
        handle?: string;
        themeId?: string;
        currency?: string;
      }
    | undefined
  >(undefined);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>(loadCollapsedGroups);
  const [pinnedRoutes, setPinnedRoutes] = useState<string[]>(loadPinnedRoutes);
  const [goChordArmed, setGoChordArmed] = useState(false);

  const breadcrumb = useMemo(
    () => resolveRouteBreadcrumb(location.pathname),
    [location.pathname],
  );

  const activePinnedRoutes = useMemo(
    () => pinnedRoutes.filter((r) => VALID_PINNED_SET.has(r)),
    [pinnedRoutes],
  );

  const isFocusedProductEditor =
    location.pathname === ROUTES.consoleProductNew ||
    location.pathname === ROUTES.consoleMicroapps ||
    location.pathname.startsWith(`${ROUTES.consoleMicroapps}/`) ||
    (location.pathname.startsWith(`${ROUTES.consoleProducts}/`) &&
      location.pathname.endsWith("/edit"));

  const activeSectionSubnav = useMemo(() => {
    if (location.pathname.startsWith(`${ROUTES.consoleOrders}/`)) {
      return null;
    }
    for (const [sectionRoute, items] of Object.entries(CONSOLE_SECTION_SUBNAV)) {
      if (
        location.pathname === sectionRoute ||
        location.pathname.startsWith(`${sectionRoute}/`)
      ) {
        return items;
      }
    }
    return null;
  }, [location.pathname]);

  useEffect(() => {
    setMobileOpen(false);
    setRightDrawerOpen(false);
  }, [location.pathname, location.search]);

  useFocusTrap(mobileDrawerRef, {
    active: mobileOpen,
    onEscape: () => setMobileOpen(false),
  });

  useFocusTrap(rightDrawerRef, {
    active: rightDrawerOpen,
    onEscape: () => setRightDrawerOpen(false),
  });

  const allowCreateStore = canCreateStore(principal);

  useEffect(() => {
    function handleOpenCreate(ev: Event) {
      if (!allowCreateStore) return;
      const detail = (
        ev as CustomEvent<
          | {
              archetype?: StoreArchetype;
              name?: string;
              handle?: string;
              themeId?: string;
              currency?: string;
            }
          | undefined
        >
      ).detail;
      setCreatePreset(detail);
      setCreateOpen(true);
    }
    window.addEventListener("galx:open-create-store", handleOpenCreate);
    return () => window.removeEventListener("galx:open-create-store", handleOpenCreate);
  }, [allowCreateStore]);

  useEffect(() => {
    let chordArmed = false;
    let chordTimer: number | null = null;
    const clearChord = () => {
      chordArmed = false;
      setGoChordArmed(false);
      if (chordTimer !== null) {
        window.clearTimeout(chordTimer);
        chordTimer = null;
      }
    };
    const CONSOLE_GO_CHORDS: Record<string, string> = {
      o: ROUTES.consoleOverview,
      p: ROUTES.consoleProducts,
      c: ROUTES.consoleCollections,
      d: ROUTES.consoleOrders,
      a: ROUTES.consoleAnalytics,
      z: ROUTES.consoleZenith,
      m: ROUTES.consoleMessages,
      u: ROUTES.consoleCustomers,
      l: ROUTES.consoleLinks,
      s: ROUTES.consoleStorefront,
      b: ROUTES.consoleBilling,
      ",": ROUTES.consoleSettings,
    };

    function handleKeyDown(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey || isFocusedProductEditor) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        target?.isContentEditable ||
        document.querySelector('[role="dialog"], [role="alertdialog"]')
      ) {
        clearChord();
        return;
      }
      if (chordArmed) {
        const dest = CONSOLE_GO_CHORDS[e.key.toLowerCase()] ?? CONSOLE_GO_CHORDS[e.key];
        clearChord();
        if (dest) {
          e.preventDefault();
          navigate(dest);
          return;
        }
      }
      if (e.key === "g") {
        chordArmed = true;
        setGoChordArmed(true);
        chordTimer = window.setTimeout(clearChord, 900);
        return;
      }
      if (e.key === "[") {
        e.preventDefault();
        setMobileOpen((prev) => !prev);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      clearChord();
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isFocusedProductEditor, navigate]);

  useEffect(() => {
    const activeLabel = breadcrumb?.pageLabelKey
      ? t(breadcrumb.pageLabelKey)
      : breadcrumb?.pageLabel;
    document.title = activeLabel
      ? `${activeLabel} · ${activeStore?.name || t("console.title")}`
      : `${t("console.title")} · MEOW96`;
  }, [activeStore?.name, breadcrumb, t]);

  useEffect(() => {
    const loader = CONSOLE_ROUTE_PREFETCHERS[location.pathname];
    if (loader) {
      void loader().catch(() => undefined);
    }
  }, [location.pathname]);

  useEffect(() => {
    if (principal && !storesLoaded && !storesLoading && !storesError) {
      void ensureStoresLoaded();
    }
  }, [principal, storesLoaded, storesLoading, storesError, ensureStoresLoaded]);

  function toggleGroup(groupId: string) {
    setCollapsedGroups((prev) => {
      const next = { ...prev, [groupId]: !prev[groupId] };
      try {
        window.localStorage.setItem(COLLAPSE_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
      return next;
    });
  }

  function togglePinned(route: string) {
    setPinnedRoutes((prev) => {
      const next = prev.includes(route)
        ? prev.filter((r) => r !== route)
        : [...prev, route].slice(0, 6);
      try {
        window.localStorage.setItem(PINNED_NAV_KEY, JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
      return next;
    });
  }

  if (!authChecked) {
    return (
      <div className="console-dispatch-shell flex min-h-screen items-center justify-center bg-background text-foreground">
        <LoadingState label={t("common.loading")} />
      </div>
    );
  }

  if (!principal && connectionDegraded && settings.sessionActive) {
    return (
      <div className="console-dispatch-shell flex min-h-screen items-center justify-center bg-background p-6 text-foreground">
        <div className="w-full max-w-md space-y-4 rounded-2xl border border-border bg-card p-6 text-center shadow-sm">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
            <WifiOff className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h1 className="text-base font-semibold text-foreground">
              {t("chrome.reconnectingTitle")}
            </h1>
            <p className="text-xs text-muted-foreground">
              {t("chrome.reconnectingDesc")}
            </p>
          </div>
          <div className="flex items-center justify-center gap-2 pt-1">
            <Button type="button" onClick={() => void refreshSession()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {t("common.retry")}
            </Button>
            <Button type="button" variant="outline" onClick={() => void signOut()}>
              {t("store.account.signOutBtn")}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (!principal) {
    const target = sessionExpired
      ? `${ROUTES.consoleAuth}?reason=session_expired`
      : ROUTES.consoleAuth;
    return <Navigate to={target} state={{ from: `${location.pathname}${location.search}` }} replace />;
  }

  if (!storesLoaded && !storesLoading && storesError) {
    return (
      <div className="console-dispatch-shell flex min-h-screen items-center justify-center bg-background p-6 text-foreground">
        <div className="w-full max-w-md">
          <ErrorState message={storesError} onRetry={() => void refreshStores()} />
        </div>
      </div>
    );
  }

  if (!storesLoaded || storesLoading) {
    return (
      <div className="console-dispatch-shell flex min-h-screen items-center justify-center bg-background p-6 text-foreground">
        <LoadingState
          label={principal ? "Loading your workspace…" : t("common.loading")}
          detail={principal?.email || principal?.display_name || undefined}
          slowHint="Waking up your workspace server — this can take a few seconds on first load."
          onRetry={() => void refreshStores()}
          secondaryAction={
            <Button type="button" size="sm" variant="ghost" onClick={() => void signOut()}>
              {t("store.account.signOutBtn")}
            </Button>
          }
        />
      </div>
    );
  }

  const onboardingGateRoute = resolveMerchantPortalRoute(principal, stores);
  if (onboardingGateRoute !== ROUTES.consoleOverview) {
    return <Navigate to={onboardingGateRoute} replace />;
  }

  const merchantDisplayName =
    principal.display_name?.trim() || principal.email?.split("@")[0] || "Merchant";
  const merchantInitial = merchantDisplayName.slice(0, 1).toUpperCase();
  const liveSlug = activeStore?.published?.slug;
  const pageTitle = breadcrumb?.pageLabelKey
    ? t(breadcrumb.pageLabelKey)
    : breadcrumb?.pageLabel;

  return (
    <div className="console-dispatch-shell flex min-h-screen flex-col bg-background text-foreground">
      <nav aria-label={t("a11y.skipLinksAria")} className="skip-links">
        <a href="#main-content" className="skip-link">
          {t("a11y.skipToMain")}
        </a>
        <a href="#console-nav" className="skip-link">
          {t("a11y.skipToNav")}
        </a>
      </nav>

      {!isFocusedProductEditor && (
        <header className="sticky top-0 z-20 border-b border-border/80 bg-background/95 backdrop-blur-md">
          <div className="mx-auto flex h-14 w-full max-w-[1040px] items-center justify-between gap-2 px-3.5 sm:gap-3 sm:px-6">
            <div className="flex min-w-0 flex-1 items-center gap-2 md:flex-none">
              <button
                type="button"
                id="console-nav"
                className="dispatch-tap inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-card text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                onClick={() => setMobileOpen(true)}
                aria-expanded={mobileOpen}
                aria-controls="console-mobile-nav"
                aria-label={t("console.openNavAria")}
              >
                <Menu className="h-4 w-4" aria-hidden="true" />
              </button>

              <StoreSwitcherPopover compact onCreateStore={() => setCreateOpen(true)} />
            </div>

            <nav
              aria-label="Primary console navigation"
              className="hidden items-center gap-1 lg:flex"
            >
              {CONSOLE_MOBILE_PRIMARY_TABS.map((tab) => {
                const isActive = activePrimaryTab === tab.id;
                const badge = tab.id === "orders" || tab.id === "inbox" ? desktopNavBadges[tab.id] : undefined;
                const label =
                  tab.id === "home"
                    ? t("store.nav.home")
                    : tab.id === "orders"
                      ? t("console.nav.orders")
                      : tab.id === "products"
                        ? t("console.nav.products")
                        : t("console.nav.messages");
                return (
                  <NavLink
                    key={tab.id}
                    to={tab.to}
                    aria-current={isActive ? "page" : undefined}
                    className={cn(
                      "inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      isActive
                        ? "bg-foreground text-background font-semibold"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    <span>{label}</span>
                    {badge && (
                      <span
                        className={cn(
                          "inline-flex min-w-[18px] items-center justify-center rounded-full px-1.5 text-[10px] font-semibold leading-4 tabular-nums",
                          isActive
                            ? "bg-background/20 text-background"
                            : "bg-primary/15 text-primary",
                        )}
                      >
                        {badge.text}
                      </span>
                    )}
                  </NavLink>
                );
              })}
            </nav>

            <div className="hidden flex-1 justify-center px-2 md:flex lg:hidden">
              <CommandTriggerButton className="w-full max-w-[260px] justify-between rounded-full bg-card" />
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <span className="md:hidden lg:inline-flex">
                <CommandTriggerButton compact />
              </span>
              {activeStore && <ConsoleQuickCreateMenu onCreateStore={() => setCreateOpen(true)} />}
              {activeStore &&
                (liveSlug ? (
                  <Link
                    to={ROUTES.storeRoot(liveSlug)}
                    className="hidden h-9 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted sm:inline-flex focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span>{t("console.openStorefront")}</span>
                    <ExternalLink className="h-3 w-3 opacity-70" aria-hidden="true" />
                  </Link>
                ) : (
                  <Link
                    to={ROUTES.consoleStorefront}
                    className="hidden h-9 items-center gap-1.5 rounded-full border border-amber-400/70 bg-amber-50 px-3 text-xs font-medium text-amber-950 transition-colors hover:bg-amber-100 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200 sm:inline-flex focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Rocket className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t("chrome.publish")}</span>
                  </Link>
                ))}
              <button
                type="button"
                className="dispatch-tap inline-flex h-9 w-9 items-center justify-center rounded-full border border-border bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                onClick={() => setRightDrawerOpen(true)}
                aria-expanded={rightDrawerOpen}
                aria-controls="console-quick-guide-drawer"
                aria-label={t("chrome.openGuideAria")}
                title={t("chrome.guide")}
              >
                <PanelRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
          {activeSectionSubnav && activeSectionSubnav.length > 1 && (
            <nav
              aria-label={pageTitle ? `${pageTitle} sections` : "Section navigation"}
              className="mx-auto flex w-full max-w-[1040px] items-center gap-1 overflow-x-auto [scrollbar-width:none] border-t border-border/50 px-3.5 sm:px-6"
            >
              {activeSectionSubnav.map((sub) => {
                const currentFull = `${location.pathname}${location.search}`;
                const subActive = sub.to.includes("?")
                  ? currentFull === sub.to
                  : sub.exact
                    ? location.pathname === sub.to && !location.search
                    : location.pathname === sub.to;
                return (
                  <Link
                    key={sub.to}
                    to={sub.to}
                    aria-current={subActive ? "page" : undefined}
                    className={cn(
                      "relative inline-flex h-10 shrink-0 items-center px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      subActive
                        ? "font-semibold text-foreground after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full after:bg-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {sub.labelKey ? t(sub.labelKey) || sub.label : sub.label}
                  </Link>
                );
              })}
            </nav>
          )}
        </header>
      )}

      <main
        id="main-content"
        tabIndex={-1}
        className={cn(
          "mx-auto w-full flex-1",
          isFocusedProductEditor
            ? "max-w-[1280px] p-4 pb-32 sm:p-6 sm:pb-40"
            : "max-w-[1040px] px-3.5 pt-4 pb-[calc(14rem+env(safe-area-inset-bottom))] sm:px-6 sm:pt-6 lg:pb-40",
        )}
      >
        <div key={activeStore?.app_id ?? "no-store"} className="w-full space-y-5">
          {connectionDegraded && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300/60 bg-amber-50/90 px-4 py-2.5 text-xs text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200"
            >
              <span>{t("chrome.connectionDegraded")}</span>
              <Button type="button" size="sm" variant="outline" onClick={() => void refreshSession()}>
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                {t("common.retry")}
              </Button>
            </div>
          )}
          <Outlet />
          <div className="h-20 shrink-0 sm:h-28" aria-hidden="true" />
        </div>
      </main>

      {!isFocusedProductEditor && mobileOpen && (
        <div className="fixed inset-0 z-40 flex sm:p-3">
          <div
            className="fixed inset-0 bg-black/45 backdrop-blur-[2px]"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside
            id="console-mobile-nav"
            ref={mobileDrawerRef}
            role="dialog"
            aria-modal="true"
            aria-label={t("console.navAria")}
            tabIndex={-1}
            className="relative z-10 w-[88vw] max-w-sm overflow-hidden border-e border-sidebar-border bg-sidebar shadow-2xl sm:rounded-3xl sm:border focus-visible:outline-none"
          >
            <ConsoleSidebarRail
              navId="console-mobile-nav-list"
              compactRail={false}
              storesCount={stores.length}
              pinnedRoutes={activePinnedRoutes}
              collapsedGroups={collapsedGroups}
              merchantDisplayName={merchantDisplayName}
              merchantInitial={merchantInitial}
              principalEmail={principal?.email ?? undefined}
              planTier={principal?.plan_tier}
              themeMode={settings.themeMode}
              onToggleCollapsedRail={() => setMobileOpen(false)}
              onCloseMobile={() => setMobileOpen(false)}
              onCreateStore={() => setCreateOpen(true)}
              onToggleGroup={toggleGroup}
              onTogglePinned={togglePinned}
              onToggleTheme={() =>
                updateSettings({
                  themeMode: settings.themeMode === "dark" ? "light" : "dark",
                })
              }
              onSignOut={() => void signOut()}
            />
          </aside>
        </div>
      )}

      {!isFocusedProductEditor && rightDrawerOpen && (
        <div className="fixed inset-0 z-40 flex justify-end sm:p-3">
          <div
            className="fixed inset-0 bg-black/45 backdrop-blur-[2px]"
            onClick={() => setRightDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside
            id="console-quick-guide-drawer"
            ref={rightDrawerRef}
            role="dialog"
            aria-modal="true"
            aria-label={t("chrome.guideDrawerAria")}
            tabIndex={-1}
            className="relative z-10 w-80 max-w-full overflow-hidden border-s border-sidebar-border bg-sidebar shadow-2xl sm:rounded-3xl sm:border focus-visible:outline-none"
          >
            <ConsoleRightSidebar
              activeStore={activeStore}
              onCreateStore={() => setCreateOpen(true)}
              onCloseDrawer={() => setRightDrawerOpen(false)}
            />
          </aside>
        </div>
      )}

      {!isFocusedProductEditor && (
        <ConsoleMobileBottomNav
          moreOpen={mobileOpen}
          onOpenMore={() => setMobileOpen(true)}
          drawerId="console-mobile-nav"
        />
      )}

      {goChordArmed && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-24 end-4 z-40 hidden items-center gap-2 rounded-2xl border border-border bg-card/95 px-3.5 py-2 text-[11px] text-muted-foreground shadow-lg backdrop-blur sm:flex"
        >
          <span className="font-semibold text-foreground">{t("chrome.goTo")}</span>
          <span>
            <kbd className="rounded border border-border bg-muted px-1 font-mono text-[10px]">O</kbd> {t("console.nav.overview")} ·{" "}
            <kbd className="rounded border border-border bg-muted px-1 font-mono text-[10px]">P</kbd> {t("console.nav.products")} ·{" "}
            <kbd className="rounded border border-border bg-muted px-1 font-mono text-[10px]">C</kbd> {t("console.nav.collections")} ·{" "}
            <kbd className="rounded border border-border bg-muted px-1 font-mono text-[10px]">D</kbd> {t("console.nav.orders")} ·{" "}
            <kbd className="rounded border border-border bg-muted px-1 font-mono text-[10px]">A</kbd> {t("console.nav.analytics")} ·{" "}
            <kbd className="rounded border border-border bg-muted px-1 font-mono text-[10px]">M</kbd> {t("console.nav.messages")} ·{" "}
            <kbd className="rounded border border-border bg-muted px-1 font-mono text-[10px]">S</kbd> {t("console.nav.storefront")} ·{" "}
            <kbd className="rounded border border-border bg-muted px-1 font-mono text-[10px]">B</kbd> {t("console.nav.billing")} ·{" "}
            <kbd className="rounded border border-border bg-muted px-1 font-mono text-[10px]">,</kbd> {t("console.nav.settings")}
          </span>
        </div>
      )}

      {createOpen && (
        <Suspense fallback={null}>
          <CreateStoreModal
            open={createOpen}
            initialPreset={createPreset}
            onClose={() => setCreateOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
}

export function ConsoleLayout() {
  return (
    <ConsoleMetricsProvider>
      <ConsoleShell />
    </ConsoleMetricsProvider>
  );
}
