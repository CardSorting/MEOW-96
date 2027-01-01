// [LAYER: UI]
import { useMemo, useState } from "react";
import {
  BarChart3,
  BookOpen,
  Boxes,
  ChevronDown,
  ChevronRight,
  CloudUpload,
  CreditCard,
  Cpu,
  Film,
  FolderKanban,
  LayoutDashboard,
  LayoutGrid,
  Link2,
  LogOut,
  MessageSquare,
  Moon,
  Navigation,
  Pin,
  Scissors,
  Search,
  Send,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  Sun,
  Truck,
  Users,
  X,
} from "lucide-react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { AccessibilityMenu } from "@/components/ui/AccessibilityMenu";
import { LanguageSwitcher } from "@/components/ui/LanguageSwitcher";
import { StoreSwitcherPopover } from "@/components/ui/StoreSwitcherPopover";
import { useI18n } from "@/i18n/context";
import { hasAdminSurfaceAccess } from "@/lib/admin-access";
import { useAuth } from "@/lib/auth-context";
import { isConsoleRouteEnabled } from "@/lib/console-apps";
import { useConsoleMetrics } from "@/lib/console-metrics-context";
import { cn } from "@/lib/format";
import {
  ALL_CONSOLE_NAV_ITEMS,
  CONSOLE_NAV_GROUPS,
  CONSOLE_SECTION_SUBNAV,
} from "@/lib/navigation";
import { ROUTES } from "@/lib/routes";
import { parseStorefrontConfig } from "@/lib/storefront-config";

const ICON_BY_ROUTE: Record<string, typeof LayoutDashboard> = {
  [ROUTES.consoleOverview]: LayoutDashboard,
  [ROUTES.consoleAnalytics]: BarChart3,
  [ROUTES.consoleZenith]: Sparkles,
  [ROUTES.consoleProducts]: Boxes,
  [ROUTES.consoleCollections]: FolderKanban,
  [ROUTES.consoleOrders]: ShoppingBag,
  [ROUTES.consoleDeliveryRoutes]: Navigation,
  [ROUTES.consoleCustomers]: Users,
  [ROUTES.consoleSuppliers]: Truck,
  [ROUTES.consoleSupport]: MessageSquare,
  [ROUTES.consoleLinks]: Scissors,
  [ROUTES.consoleBio]: Link2,
  [ROUTES.consoleMessages]: Send,
  [ROUTES.consoleDigital]: CloudUpload,
  [ROUTES.consoleMicroapps]: Cpu,
  [ROUTES.consoleEbooks]: BookOpen,
  [ROUTES.consoleMedia]: Film,
  [ROUTES.consoleCompliance]: ShieldAlert,
  [ROUTES.consoleApps]: LayoutGrid,
  [ROUTES.consoleStorefront]: Store,
  [ROUTES.consoleBilling]: CreditCard,
  [ROUTES.consoleSettings]: Settings,
};

function friendlyPlanLabel(tier?: string): string {
  if (tier === "global") return "Global";
  if (tier === "pro") return "Studio";
  if (tier === "standard") return "Growth";
  if (tier === "enterprise") return "Enterprise";
  return "Starter";
}

interface ConsoleSidebarRailProps {
  navId: string;
  compactRail: boolean;
  storesCount: number;
  pinnedRoutes: string[];
  collapsedGroups: Record<string, boolean>;
  merchantDisplayName: string;
  merchantInitial: string;
  principalEmail?: string;
  planTier?: string;
  themeMode: "light" | "dark";
  onToggleCollapsedRail: () => void;
  onCloseMobile: () => void;
  onCreateStore: () => void;
  onToggleGroup: (groupId: string) => void;
  onTogglePinned: (route: string) => void;
  onToggleTheme: () => void;
  onSignOut: () => void;
}

export function ConsoleSidebarRail({
  navId,
  storesCount,
  pinnedRoutes,
  collapsedGroups,
  merchantDisplayName,
  merchantInitial,
  principalEmail,
  planTier,
  themeMode,
  onCloseMobile,
  onCreateStore,
  onToggleGroup,
  onTogglePinned,
  onToggleTheme,
  onSignOut,
}: ConsoleSidebarRailProps) {
  const { t } = useI18n();
  const { principal, activeStore } = useAuth();
  const canSwitchToAdmin = hasAdminSurfaceAccess(principal);
  const metrics = useConsoleMetrics();
  const location = useLocation();
  const [navFilter, setNavFilter] = useState("");
  const normalizedFilter = navFilter.trim().toLowerCase();
  const cfg = useMemo(() => parseStorefrontConfig(activeStore ?? null), [activeStore]);

  const pinnedEntries = pinnedRoutes
    .map((route) => ALL_CONSOLE_NAV_ITEMS.find((item) => item.to === route))
    .filter((item): item is (typeof ALL_CONSOLE_NAV_ITEMS)[number] =>
      Boolean(item && isConsoleRouteEnabled(item.to, cfg)),
    );

  function badgeForRoute(route: string): { count: number; tone: "amber" | "signal" } | null {
    if (route === ROUTES.consoleOrders && metrics.unfulfilledOrders > 0) {
      return { count: metrics.unfulfilledOrders, tone: "signal" };
    }
    if (route === ROUTES.consoleProducts && metrics.lowStockCount > 0) {
      return { count: metrics.lowStockCount, tone: "amber" };
    }
    if (route === ROUTES.consoleSupport && metrics.openTickets > 0) {
      return { count: metrics.openTickets, tone: "amber" };
    }
    if (route === ROUTES.consoleMessages && metrics.unreadMessages > 0) {
      return { count: metrics.unreadMessages, tone: "signal" };
    }
    return null;
  }

  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      {/* Consolidated Compact Top Bar */}
      <div className="shrink-0 space-y-1.5 border-b border-sidebar-border px-3 py-2">
        <div className="flex items-center justify-between gap-2">
          <Link
            to={ROUTES.consoleOverview}
            onClick={onCloseMobile}
            className="flex min-w-0 items-center gap-2 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-[var(--dispatch-dock)] text-[11px] font-extrabold tracking-tight text-[var(--dispatch-dock-foreground)]">
              GX
            </div>
            <div className="min-w-0">
              <div className="flex items-baseline gap-1.5 truncate">
                <span className="truncate text-xs font-bold leading-none tracking-tight text-foreground">
                  {t("console.title")}
                </span>
                <span className="shrink-0 text-[10px] font-medium text-muted-foreground tabular-nums">
                  · {t("chrome.storesCount", { count: storesCount })}
                </span>
              </div>
            </div>
          </Link>
          <div className="flex shrink-0 items-center gap-1">
            <div className="flex items-center gap-1 sm:hidden">
              <LanguageSwitcher compact align="end" />
              <AccessibilityMenu compact />
            </div>
            <button
              type="button"
              className="dispatch-tap inline-flex h-8 w-8 items-center justify-center rounded-full border border-sidebar-border bg-background text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
              onClick={onCloseMobile}
              aria-label={t("console.closeNavAria")}
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
        <StoreSwitcherPopover
          onCreateStore={() => {
            onCloseMobile();
            onCreateStore();
          }}
        />
      </div>

      {/* Scrollable Navigation Body */}
      <nav
        id={navId}
        className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-3 py-2.5"
        aria-label={t("console.navAria")}
      >
        <div className="relative">
          <Search
            className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            type="search"
            value={navFilter}
            onChange={(e) => setNavFilter(e.target.value)}
            aria-label={t("console.navAria")}
            placeholder={t("common.search")}
            className="min-h-[42px] w-full rounded-full border border-sidebar-border bg-background pe-3 ps-9 text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-xs"
          />
        </div>

        {!normalizedFilter && pinnedEntries.length > 0 && (
          <div className="space-y-2">
            <div className="px-1 text-[11px] font-bold text-muted-foreground">
              {t("chrome.pinned")}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {pinnedEntries.map((item) => {
                const Icon = ICON_BY_ROUTE[item.to] ?? LayoutDashboard;
                const badge = badgeForRoute(item.to);
                const label = item.labelKey ? t(item.labelKey) || item.fallbackLabel : item.fallbackLabel;
                return (
                  <NavLink
                    key={`pin-${item.to}`}
                    to={item.to}
                    onClick={onCloseMobile}
                    className={({ isActive }) =>
                      cn(
                        "dispatch-tap flex min-h-[58px] flex-col justify-between rounded-2xl border p-2.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        isActive
                          ? "border-primary/40 bg-sidebar-accent text-sidebar-accent-foreground"
                          : "border-sidebar-border bg-background text-foreground hover:bg-muted/70",
                      )
                    }
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-primary/12 text-primary">
                        <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      {badge && (
                        <span
                          className={cn(
                            "rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none tabular-nums",
                            badge.tone === "amber"
                              ? "bg-amber-400 text-amber-950"
                              : "bg-[var(--dispatch-signal)] text-white",
                          )}
                        >
                          {badge.count}
                        </span>
                      )}
                    </div>
                    <span className="mt-1.5 truncate">{label}</span>
                  </NavLink>
                );
              })}
            </div>
          </div>
        )}

        {CONSOLE_NAV_GROUPS.map((group) => {
          const groupTitle = group.titleKey ? t(group.titleKey) || group.title : group.title;
          const visibleItems = group.items.filter((item) => {
            if (!isConsoleRouteEnabled(item.to, cfg)) return false;
            if (!normalizedFilter) return true;
            const label = item.labelKey
              ? t(item.labelKey) || item.fallbackLabel
              : item.fallbackLabel;
            return (
              label.toLowerCase().includes(normalizedFilter) ||
              groupTitle.toLowerCase().includes(normalizedFilter)
            );
          });
          if (visibleItems.length === 0) return null;
          const hasActiveItem = visibleItems.some(
            (i) => location.pathname === i.to || location.pathname.startsWith(`${i.to}/`),
          );
          const isExpanded = Boolean(normalizedFilter) || hasActiveItem || !collapsedGroups[group.id];
          return (
            <div key={group.id} className="space-y-1.5">
              <button
                type="button"
                aria-expanded={isExpanded}
                onClick={() => onToggleGroup(group.id)}
                className="flex w-full items-center justify-between rounded-lg px-1 py-0.5 text-[11px] font-bold text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
              >
                <span>{groupTitle}</span>
                {isExpanded ? (
                  <ChevronDown className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 opacity-70 rtl:rotate-180" aria-hidden="true" />
                )}
              </button>

              {isExpanded && (
                <div className="space-y-1 rounded-2xl border border-sidebar-border bg-background/80 p-1.5">
                  {visibleItems.map((item) => {
                    const Icon = ICON_BY_ROUTE[item.to] ?? LayoutDashboard;
                    const label = item.labelKey
                      ? t(item.labelKey) || item.fallbackLabel
                      : item.fallbackLabel;
                    const badge = badgeForRoute(item.to);
                    const isRouteActive =
                      location.pathname === item.to || location.pathname.startsWith(`${item.to}/`);
                    const subItems = isRouteActive ? CONSOLE_SECTION_SUBNAV[item.to] : undefined;
                    const isPinned = pinnedRoutes.includes(item.to);

                    return (
                      <div key={item.to} className="space-y-1">
                        <div className="group/nav relative flex items-center">
                          <NavLink
                            to={item.to}
                            onClick={onCloseMobile}
                            className={({ isActive }) =>
                              cn(
                                "dispatch-tap relative flex min-h-[44px] flex-1 items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 pe-9 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                isActive || isRouteActive
                                  ? "bg-sidebar-accent font-semibold text-sidebar-accent-foreground"
                                  : "text-foreground/85 hover:bg-muted/70 hover:text-foreground",
                              )
                            }
                          >
                            <span className="flex min-w-0 items-center gap-2.5">
                              <span
                                className={cn(
                                  "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg",
                                  isRouteActive
                                    ? "bg-primary text-primary-foreground"
                                    : "bg-card text-muted-foreground",
                                )}
                              >
                                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                              </span>
                              <span className="truncate">{label}</span>
                            </span>
                            {badge && (
                              <span
                                className={cn(
                                  "rounded-full px-2 py-0.5 font-mono text-[10px] font-bold leading-none tabular-nums",
                                  badge.tone === "amber"
                                    ? "bg-amber-400 text-amber-950"
                                    : "bg-[var(--dispatch-signal)] text-white",
                                )}
                              >
                                {badge.count}
                              </span>
                            )}
                          </NavLink>
                          <button
                            type="button"
                            aria-label={isPinned ? t("chrome.unpinItem", { label }) : t("chrome.pinItem", { label })}
                            onClick={() => onTogglePinned(item.to)}
                            className={cn(
                              "absolute end-1.5 inline-flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground transition-opacity hover:bg-muted hover:text-primary focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
                              isPinned
                                ? "opacity-90 text-primary"
                                : "opacity-0 group-hover/nav:opacity-80",
                            )}
                          >
                            <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>

                        {subItems && subItems.length > 0 && (
                          <div className="ms-9 flex flex-wrap gap-1.5 pb-1">
                            {subItems.map((sub) => {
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
                                  onClick={onCloseMobile}
                                  className={cn(
                                    "rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                    subActive
                                      ? "border-primary/40 bg-primary/12 text-primary"
                                      : "border-sidebar-border bg-card text-muted-foreground hover:text-foreground",
                                  )}
                                >
                                  {sub.labelKey ? t(sub.labelKey) || sub.label : sub.label}
                                </Link>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Consolidated Compact Footer */}
      <div className="shrink-0 space-y-1.5 border-t border-sidebar-border px-3 py-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
        {canSwitchToAdmin && (
          <Link
            to={ROUTES.adminRoot}
            onClick={onCloseMobile}
            className="dispatch-tap flex min-h-[34px] items-center justify-between rounded-xl border border-primary/30 bg-primary/8 px-2.5 py-1 text-[11px] font-semibold text-primary hover:bg-primary/12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t("common.platformAdmin")}</span>
            </span>
            <ChevronRight className="h-3.5 w-3.5 opacity-75" aria-hidden="true" />
          </Link>
        )}
        <div className="flex items-center justify-between gap-1.5 rounded-xl border border-sidebar-border bg-background px-2.5 py-1.5">
          <div
            className="flex min-w-0 items-center gap-2"
            title={principalEmail || merchantDisplayName}
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--dispatch-dock)] text-[11px] font-bold text-[var(--dispatch-dock-foreground)]">
              {merchantInitial}
            </span>
            <div className="min-w-0">
              <div className="truncate text-[11px] font-bold leading-tight text-foreground">
                {merchantDisplayName}
              </div>
              <Link
                to={`${ROUTES.consoleBilling}?upgrade=growth`}
                onClick={onCloseMobile}
                className="inline-block truncate text-[10px] font-semibold text-primary hover:underline"
                title={
                  planTier === "free" || !planTier
                    ? t("chrome.upgradeTip")
                    : t("chrome.managePlanTip")
                }
              >
                {friendlyPlanLabel(planTier)}
                {(planTier === "free" || !planTier) && ` · ${t("chrome.upgrade")}`}
              </Link>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              aria-label={t("console.toggleThemeAria")}
              title={themeMode === "dark" ? t("lang.modal.lightMode") : t("lang.modal.darkMode")}
              onClick={onToggleTheme}
              className="dispatch-tap inline-flex h-8 w-8 items-center justify-center rounded-full border border-sidebar-border bg-card text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
            >
              {themeMode === "dark" ? (
                <Sun className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Moon className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              aria-label={t("console.signOutAria")}
              title={t("store.account.signOutBtn")}
              onClick={onSignOut}
              className="dispatch-tap inline-flex h-8 w-8 items-center justify-center rounded-full border border-sidebar-border bg-card text-muted-foreground hover:bg-muted hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
