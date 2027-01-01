// [LAYER: UI]
import {
  Activity,
  Building2,
  CreditCard,
  FileSearch,
  Home,
  Layers,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  ServerCog,
  ShieldAlert,
  ShieldCheck,
  Store,
  Sun,
  Users,
  X,
} from "lucide-react";
import { Link, NavLink } from "react-router-dom";
import { useI18n } from "@/i18n/context";
import { canAccessAdminRoute, resolveAdminRoleMeta } from "@/lib/admin-access";
import { cn } from "@/lib/format";
import { ADMIN_NAV_GROUPS } from "@/lib/navigation";
import { ROUTES } from "@/lib/routes";
import type { AdminOverviewResponse, PlatformPrincipal } from "@/types/galx";

const ADMIN_ICON_BY_ROUTE: Record<string, typeof Activity> = {
  [ROUTES.adminRoot]: Activity,
  [ROUTES.adminTenants]: Building2,
  [ROUTES.adminUsers]: Users,
  [ROUTES.adminOperations]: Layers,
  [ROUTES.adminCompliance]: ShieldAlert,
  [ROUTES.adminConfig]: ServerCog,
  [ROUTES.adminBilling]: CreditCard,
  [ROUTES.adminAudit]: FileSearch,
};

interface AdminSidebarRailProps {
  navId: string;
  principal: PlatformPrincipal;
  overview: AdminOverviewResponse | null;
  collapsed: boolean;
  isMobile?: boolean;
  themeMode: "light" | "dark";
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
  onToggleTheme: () => void;
  onSignOut: () => void;
}

function getRouteAttentionCount(
  route: string,
  overview: AdminOverviewResponse | null,
): number {
  if (!overview) return 0;
  switch (route) {
    case ROUTES.adminTenants:
      return (overview.suspended_tenants ?? 0) + (overview.quarantined_tenants ?? 0);
    case ROUTES.adminOperations:
      return (overview.open_dependency_circuits ?? 0) + (overview.degraded_installations ?? 0);
    case ROUTES.adminCompliance:
      return overview.open_compliance_reports ?? 0;
    case ROUTES.adminAudit:
      return overview.recent_denied_auth_count ?? 0;
    default:
      return 0;
  }
}

export function AdminSidebarRail({
  navId,
  principal,
  overview,
  collapsed,
  isMobile = false,
  themeMode,
  onToggleCollapse,
  onCloseMobile,
  onToggleTheme,
  onSignOut,
}: AdminSidebarRailProps) {
  const { t } = useI18n();
  const compact = collapsed && !isMobile;
  const roleMeta = resolveAdminRoleMeta(principal.platform_role);

  const toneClass =
    roleMeta.tone === "primary"
      ? "border-primary/30 bg-primary/10 text-primary"
      : roleMeta.tone === "warning"
        ? "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
        : roleMeta.tone === "info"
          ? "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300"
          : "border-border bg-muted text-foreground";

  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div
        className={cn(
          "flex items-center border-b border-sidebar-border py-3",
          compact ? "justify-center px-2" : "justify-between px-3.5",
        )}
      >
        <Link
          to={ROUTES.adminRoot}
          title={compact ? `${t("admin.title")} · ${roleMeta.shortLabel}` : undefined}
          className="flex min-w-0 items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-foreground text-background">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          </div>
          {!compact && (
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold leading-none">
                {t("admin.title")}
              </div>
              <div className="mt-1 flex items-center gap-1.5">
                <span
                  className={cn(
                    "inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold leading-none",
                    toneClass,
                  )}
                >
                  {roleMeta.shortLabel}
                </span>
              </div>
            </div>
          )}
        </Link>

        {isMobile ? (
          <button
            type="button"
            className="rounded-md p-1.5 text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
            onClick={onCloseMobile}
            aria-label={t("console.closeNavAria")}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : (
          !compact && (
            <button
              type="button"
              onClick={onToggleCollapse}
              title={t("chrome.collapseSidebar")}
              aria-label={t("chrome.collapseSidebar")}
              aria-expanded={!compact}
              className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
            >
              <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
            </button>
          )
        )}
      </div>

      {compact && !isMobile && (
        <div className="flex justify-center border-b border-sidebar-border/70 py-2">
          <button
            type="button"
            onClick={onToggleCollapse}
            title={t("chrome.expandSidebar")}
            aria-label={t("chrome.expandSidebar")}
            aria-expanded={false}
            className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
          >
            <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <nav
        id={navId}
        className={cn("flex-1 space-y-4 overflow-y-auto", compact ? "p-2" : "p-3")}
        aria-label={t("admin.navAria")}
      >
        {ADMIN_NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter((item) =>
            canAccessAdminRoute(principal, item.to),
          );
          if (visibleItems.length === 0) return null;

          return (
            <div key={group.id} className="space-y-1">
              {!compact && (
                <div className="px-3 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {group.titleKey ? t(group.titleKey) || group.title : group.title}
                </div>
              )}
              {visibleItems.map((item) => {
                const Icon = ADMIN_ICON_BY_ROUTE[item.to] ?? Activity;
                const badgeCount = getRouteAttentionCount(item.to, overview);
                const label = item.labelKey
                  ? t(item.labelKey) || item.fallbackLabel
                  : item.fallbackLabel;

                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    title={compact ? label : undefined}
                    onClick={onCloseMobile}
                    className={({ isActive }) =>
                      cn(
                        "relative flex items-center rounded-lg text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        compact
                          ? "mx-auto h-9 w-9 justify-center"
                          : "justify-between gap-2 px-3 py-1.5",
                        isActive
                          ? "bg-sidebar-accent text-sidebar-accent-foreground"
                          : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                      )
                    }
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {!compact && <span className="truncate">{label}</span>}
                    </span>
                    {!compact && badgeCount > 0 && (
                      <span className="shrink-0 rounded-full border border-border bg-background px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none text-foreground">
                        {badgeCount > 99 ? "99+" : badgeCount}
                      </span>
                    )}
                    {compact && badgeCount > 0 && (
                      <span
                        className="absolute right-1 top-1 h-2 w-2 rounded-full bg-amber-500"
                        aria-hidden="true"
                      />
                    )}
                  </NavLink>
                );
              })}
            </div>
          );
        })}
      </nav>

      <div className="border-t border-sidebar-border p-2.5 space-y-1">
        <Link
          to={ROUTES.consoleOverview}
          onClick={onCloseMobile}
          title={compact ? t("admin.switchConsole") : undefined}
          className={cn(
            "flex items-center rounded-lg text-xs font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            compact ? "mx-auto h-8 w-8 justify-center" : "gap-2 px-3 py-1.5",
          )}
        >
          <Store className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {!compact && <span className="truncate">{t("admin.switchConsole")}</span>}
        </Link>

        {!compact && (
          <Link
            to={ROUTES.home}
            onClick={onCloseMobile}
            className="flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Home className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{t("chrome.galxHome")}</span>
          </Link>
        )}

        <div
          className={cn(
            "mt-1 border-t border-sidebar-border/70 pt-2 text-xs text-muted-foreground",
            compact
              ? "flex flex-col items-center gap-1.5"
              : "flex items-center justify-between gap-2 px-2",
          )}
        >
          {!compact && (
            <span
              className="truncate font-mono text-[11px]"
              title={principal.email || principal.tenant_id}
            >
              {principal.email || principal.tenant_id}
            </span>
          )}
          <div className={cn("flex items-center", compact ? "flex-col gap-1" : "gap-1")}>
            <button
              type="button"
              aria-label={t("console.toggleThemeAria")}
              title={themeMode === "dark" ? t("lang.modal.lightMode") : t("lang.modal.darkMode")}
              onClick={onToggleTheme}
              className="rounded-md p-1.5 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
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
              title={t("console.signOutAria")}
              onClick={onSignOut}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium hover:bg-muted hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              {!compact && <span>{t("store.account.signOutBtn")}</span>}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
