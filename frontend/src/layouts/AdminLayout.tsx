// [LAYER: UI]
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Building2,
  ChevronRight,
  Layers,
  Menu,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import { getAdminOverview, getAdminSession } from "@/api/admin";
import { ApiError } from "@/api/http";
import {
  AdminAccessDeniedView,
  AdminSectionRestrictedCard,
} from "@/components/admin/AdminAccessDeniedView";
import { AccessibilityMenu } from "@/components/ui/AccessibilityMenu";
import { CommandTriggerButton } from "@/components/ui/CommandTriggerButton";
import { LanguageSwitcher } from "@/components/ui/LanguageSwitcher";
import { LoadingState } from "@/components/ui/StateViews";
import { useI18n } from "@/i18n/context";
import { AdminSidebarRail } from "@/layouts/AdminSidebarRail";
import {
  canAccessAdminRoute,
  hasAdminSurfaceAccess,
  resolveAdminRoleMeta,
} from "@/lib/admin-access";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/format";
import { resolveRouteBreadcrumb } from "@/lib/navigation";
import { ROUTES } from "@/lib/routes";
import { useFocusTrap } from "@/lib/use-focus-trap";
import type {
  AdminOverviewResponse,
  AdminSessionResponse,
  PlatformPrincipal,
} from "@/types/galx";

const COLLAPSE_STORAGE_KEY = "galx:admin:railCollapsed";

function readCollapsedPref(): boolean {
  try {
    return window.localStorage.getItem(COLLAPSE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function AdminLayout() {
  const {
    settings,
    principal,
    authChecked,
    updateSettings,
    refreshSession,
    syncVerifiedAdminSession,
    signOut,
  } = useAuth();
  const { t } = useI18n();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(readCollapsedPref);
  const [goChordArmed, setGoChordArmed] = useState(false);
  const mobileDrawerRef = useRef<HTMLElement>(null);

  const [verifyState, setVerifyState] = useState<
    "idle" | "verifying" | "verified" | "denied" | "error"
  >("idle");
  const [verifiedSession, setVerifiedSession] = useState<AdminSessionResponse | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);

  const clientHasAccess = hasAdminSurfaceAccess(principal);

  const breadcrumb = useMemo(
    () => resolveRouteBreadcrumb(location.pathname),
    [location.pathname],
  );

  useFocusTrap(mobileDrawerRef, {
    active: mobileOpen,
    onEscape: () => setMobileOpen(false),
  });

  const toggleCollapse = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(COLLAPSE_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const activeLabel = breadcrumb?.pageLabelKey
      ? t(breadcrumb.pageLabelKey)
      : breadcrumb?.pageLabel;
    document.title = activeLabel
      ? `${activeLabel} · ${t("admin.title")}`
      : `${t("admin.headerTitle")} · GALX`;
  }, [breadcrumb, t]);

  useEffect(() => {
    if (!clientHasAccess) return;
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
    const ADMIN_GO_CHORDS: Record<string, string> = {
      o: ROUTES.adminRoot,
      t: ROUTES.adminTenants,
      u: ROUTES.adminUsers,
      p: ROUTES.adminOperations,
      c: ROUTES.adminCompliance,
      g: ROUTES.adminConfig,
      b: ROUTES.adminBilling,
      a: ROUTES.adminAudit,
    };

    function onKeyDown(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        (target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.tagName === "SELECT" ||
            target.isContentEditable)) ||
        document.querySelector('[role="dialog"], [role="alertdialog"]')
      ) {
        clearChord();
        return;
      }
      if (chordArmed) {
        const dest = ADMIN_GO_CHORDS[e.key.toLowerCase()];
        clearChord();
        if (dest && canAccessAdminRoute(principal, dest)) {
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
        toggleCollapse();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      clearChord();
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [clientHasAccess, navigate, principal, toggleCollapse]);

  const verifyReqIdRef = useRef(0);
  const hasPrincipal = Boolean(principal);

  const verifyServerSession = useCallback(async () => {
    const reqId = ++verifyReqIdRef.current;
    if (!hasPrincipal || !clientHasAccess) {
      setVerifyState("idle");
      setVerifiedSession(null);
      return;
    }
    setVerifyState("verifying");
    setVerifyError(null);
    try {
      const session = await getAdminSession();
      if (reqId !== verifyReqIdRef.current) return;
      if (!session.authenticated || !session.is_platform_admin) {
        setVerifiedSession(null);
        setVerifyState("denied");
        void refreshSession();
        return;
      }
      setVerifiedSession(session);
      syncVerifiedAdminSession(session);
      setVerifyState("verified");
      try {
        const ov = await getAdminOverview();
        if (reqId === verifyReqIdRef.current) setOverview(ov);
      } catch {
        // non-fatal sidebar attention badges
      }
    } catch (err) {
      if (reqId !== verifyReqIdRef.current) return;
      setVerifiedSession(null);
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setVerifyState("denied");
        void refreshSession();
      } else {
        setVerifyState("error");
        setVerifyError(
          err instanceof Error ? err.message : "Failed to verify admin session",
        );
      }
    }
  }, [
    clientHasAccess,
    hasPrincipal,
    principal?.account_id,
    principal?.tenant_id,
    principal?.platform_role,
    refreshSession,
    syncVerifiedAdminSession,
  ]);

  useEffect(() => {
    if (!authChecked || !hasPrincipal || !clientHasAccess) {
      verifyReqIdRef.current += 1;
      setVerifyState("idle");
      setVerifiedSession(null);
      return;
    }
    void verifyServerSession();
  }, [authChecked, hasPrincipal, clientHasAccess, verifyServerSession]);

  if (!authChecked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <LoadingState label={t("common.loading")} />
      </div>
    );
  }

  if (!principal) {
    const returnTo = `${location.pathname}${location.search}`;
    return (
      <Navigate
        to={`${ROUTES.consoleAuth}?returnTo=${encodeURIComponent(returnTo)}&reason=admin_auth_required`}
        replace
      />
    );
  }

  if (!clientHasAccess || verifyState === "denied") {
    return (
      <AdminAccessDeniedView
        principal={principal}
        onSignOut={signOut}
        reason={
          verifyState === "denied"
            ? t("chrome.adminVerifyDenied")
            : undefined
        }
      />
    );
  }

  if (verifyState === "idle" || verifyState === "verifying") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <LoadingState label={t("chrome.adminVerifying")} />
      </div>
    );
  }

  if (verifyState === "error" || !verifiedSession) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 text-center shadow-xs">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="mt-3 text-base font-semibold text-foreground">
            {t("chrome.adminVerifyErrorTitle")}
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">
            {verifyError || t("chrome.adminVerifyErrorDesc")}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => void verifyServerSession()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t("common.retry")}</span>
            </button>
            <Link
              to={ROUTES.consoleOverview}
              className="inline-flex items-center rounded-lg border border-border bg-background px-3.5 py-2 text-xs font-medium hover:bg-muted"
            >
              {t("common.openConsole")}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const effectivePrincipal: PlatformPrincipal = {
    ...principal,
    is_platform_admin: verifiedSession.is_platform_admin,
    platform_role: verifiedSession.platform_role,
    permissions: verifiedSession.permissions,
  };

  const roleMeta = resolveAdminRoleMeta(effectivePrincipal.platform_role);
  const routeAllowed = canAccessAdminRoute(effectivePrincipal, location.pathname);

  const mobileTabs = [
    { to: ROUTES.adminRoot, label: t("admin.nav.overview"), icon: Activity, end: true },
    { to: ROUTES.adminTenants, label: t("admin.nav.tenants"), icon: Building2 },
    { to: ROUTES.adminOperations, label: t("nav.mobile.ops"), icon: Layers },
    { to: ROUTES.adminCompliance, label: t("admin.nav.compliance"), icon: ShieldAlert },
  ].filter((tab) => canAccessAdminRoute(effectivePrincipal, tab.to));

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <nav aria-label={t("a11y.skipLinksAria")} className="skip-links">
        <a href="#main-content" className="skip-link">
          {t("a11y.skipToMain")}
        </a>
        <a href="#admin-nav" className="skip-link">
          {t("a11y.skipToNav")}
        </a>
      </nav>

      <aside
        className={cn(
          "hidden shrink-0 border-e border-sidebar-border transition-[width] duration-150 lg:block",
          collapsed ? "w-[68px]" : "w-64",
        )}
      >
        <div className="sticky top-0 h-screen">
          <AdminSidebarRail
            navId="admin-nav"
            principal={effectivePrincipal}
            overview={overview}
            collapsed={collapsed}
            themeMode={settings.themeMode}
            onToggleCollapse={toggleCollapse}
            onCloseMobile={() => setMobileOpen(false)}
            onToggleTheme={() =>
              updateSettings({
                themeMode: settings.themeMode === "dark" ? "light" : "dark",
              })
            }
            onSignOut={() => void signOut()}
          />
        </div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside
            id="admin-mobile-nav"
            ref={mobileDrawerRef}
            role="dialog"
            aria-modal="true"
            aria-label={t("admin.navAria")}
            tabIndex={-1}
            className="relative z-10 w-64 border-e border-sidebar-border focus-visible:outline-none"
          >
            <AdminSidebarRail
              navId="admin-mobile-nav-list"
              principal={effectivePrincipal}
              overview={overview}
              collapsed={false}
              isMobile
              themeMode={settings.themeMode}
              onToggleCollapse={toggleCollapse}
              onCloseMobile={() => setMobileOpen(false)}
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

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b border-border bg-card/90 px-4 backdrop-blur lg:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              className="rounded-md p-1.5 text-muted-foreground hover:bg-muted lg:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
              onClick={() => setMobileOpen(true)}
              aria-expanded={mobileOpen}
              aria-controls="admin-mobile-nav"
              aria-label={t("console.openNavAria")}
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <nav aria-label={t("store.nav.breadcrumbAria")} className="min-w-0">
              <ol className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                <li className="min-w-0 truncate">
                  <Link
                    to={ROUTES.adminRoot}
                    className="truncate font-semibold uppercase tracking-wider text-foreground hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
                  >
                    {t("admin.headerTitle")}
                  </Link>
                </li>
                {breadcrumb?.groupLabel && (
                  <>
                    <li aria-hidden="true" className="hidden sm:inline">
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 rtl:rotate-180" />
                    </li>
                    <li className="hidden min-w-0 truncate sm:inline">
                      {breadcrumb.groupTo ? (
                        <Link
                          to={breadcrumb.groupTo}
                          className="truncate hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
                        >
                          {breadcrumb.groupLabelKey ? t(breadcrumb.groupLabelKey) : breadcrumb.groupLabel}
                        </Link>
                      ) : (
                        <span className="truncate">
                          {breadcrumb.groupLabelKey ? t(breadcrumb.groupLabelKey) : breadcrumb.groupLabel}
                        </span>
                      )}
                    </li>
                  </>
                )}
                {breadcrumb && (
                  <>
                    <li aria-hidden="true">
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 rtl:rotate-180" />
                    </li>
                    <li className="min-w-0 truncate">
                      <span aria-current="page" className="truncate font-medium text-primary">
                        {breadcrumb.pageLabelKey ? t(breadcrumb.pageLabelKey) : breadcrumb.pageLabel}
                      </span>
                    </li>
                  </>
                )}
              </ol>
            </nav>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span
              className="hidden items-center gap-1 rounded-full border border-border bg-muted/60 px-2.5 py-0.5 text-[11px] font-medium text-foreground sm:inline-flex"
              title={roleMeta.description}
            >
              <ShieldCheck className="h-3 w-3 text-primary" aria-hidden="true" />
              <span>{roleMeta.shortLabel}</span>
            </span>
            <CommandTriggerButton />
            <LanguageSwitcher compact align="end" />
            <AccessibilityMenu compact />
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="flex-1 p-4 pb-20 lg:p-6 lg:pb-6">
          <div className="mx-auto max-w-7xl">
            {routeAllowed ? (
              <Outlet />
            ) : (
              <AdminSectionRestrictedCard
                route={location.pathname}
                platformRole={effectivePrincipal.platform_role}
              />
            )}
          </div>
        </main>

        {mobileTabs.length > 0 && (
          <nav
            aria-label={t("nav.mobile.adminAria")}
            className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-around border-t border-border bg-card/95 px-2 py-1.5 backdrop-blur lg:hidden"
          >
            {mobileTabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <NavLink
                  key={tab.to}
                  to={tab.to}
                  end={tab.end}
                  className={({ isActive }) =>
                    cn(
                      "flex flex-col items-center gap-0.5 rounded-md px-2 py-1 text-[10px] font-medium",
                      isActive ? "text-primary" : "text-muted-foreground",
                    )
                  }
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{tab.label}</span>
                </NavLink>
              );
            })}
          </nav>
        )}
      </div>
      {goChordArmed && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 end-4 z-40 hidden items-center gap-2 rounded-xl border border-border bg-card/95 px-3 py-2 text-[11px] text-muted-foreground shadow-lg backdrop-blur sm:flex lg:bottom-4"
        >
          <span className="font-semibold text-foreground">{t("chrome.goTo")}</span>
          <span>
            <kbd className="rounded border border-border bg-muted px-1 font-mono text-[10px]">O</kbd> {t("admin.nav.overview")} ·{" "}
            <kbd className="rounded border border-border bg-muted px-1 font-mono text-[10px]">T</kbd> {t("admin.nav.tenants")} ·{" "}
            <kbd className="rounded border border-border bg-muted px-1 font-mono text-[10px]">U</kbd> {t("admin.nav.users")} ·{" "}
            <kbd className="rounded border border-border bg-muted px-1 font-mono text-[10px]">P</kbd> {t("nav.mobile.ops")} ·{" "}
            <kbd className="rounded border border-border bg-muted px-1 font-mono text-[10px]">C</kbd> {t("admin.nav.compliance")} ·{" "}
            <kbd className="rounded border border-border bg-muted px-1 font-mono text-[10px]">B</kbd> {t("admin.nav.billing")}
          </span>
        </div>
      )}
    </div>
  );
}
