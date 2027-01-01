// [LAYER: UI]
import { Boxes, Home, Inbox, Menu, ShoppingBag } from "lucide-react";
import { NavLink, useLocation } from "react-router-dom";
import { useI18n } from "@/i18n/context";
import { useConsoleMetrics } from "@/lib/console-metrics-context";
import { cn } from "@/lib/format";
import {
  CONSOLE_MOBILE_PRIMARY_TABS,
  computeMobileNavBadges,
  resolveActiveConsoleMobileTab,
  type ConsoleMobileTabId,
} from "./console-mobile-nav-helpers";

const TAB_ICON: Record<Exclude<ConsoleMobileTabId, "more">, typeof Home> = {
  home: Home,
  orders: ShoppingBag,
  products: Boxes,
  inbox: Inbox,
};

interface ConsoleMobileBottomNavProps {
  moreOpen: boolean;
  onOpenMore: () => void;
  drawerId?: string;
}

export function ConsoleMobileBottomNav({
  moreOpen,
  onOpenMore,
  drawerId = "console-mobile-nav",
}: ConsoleMobileBottomNavProps) {
  const { t } = useI18n();
  const location = useLocation();
  const metrics = useConsoleMetrics();

  const activeTab = resolveActiveConsoleMobileTab(location.pathname, moreOpen);
  const badges = computeMobileNavBadges({
    unfulfilledOrders: metrics.unfulfilledOrders,
    lowStockCount: metrics.lowStockCount,
    unreadMessages: metrics.unreadMessages,
    openTickets: metrics.openTickets,
  });

  const tabLabel = (id: Exclude<ConsoleMobileTabId, "more">): string => {
    if (id === "home") return t("store.nav.home");
    if (id === "orders") return t("console.nav.orders");
    if (id === "products") return t("console.nav.products");
    return t("console.nav.messages");
  };

  const badgeAria = (id: ConsoleMobileTabId, fallback: string): string => {
    if (id === "orders") return t("nav.mobile.badgeOrders", { count: metrics.unfulfilledOrders });
    if (id === "products") return t("nav.mobile.badgeLowStock", { count: metrics.lowStockCount });
    if (id === "inbox") return t("nav.mobile.badgeUnread", { count: metrics.unreadMessages });
    if (id === "more") return t("nav.mobile.badgeTickets", { count: metrics.openTickets });
    return fallback;
  };

  const moreBadge = badges.more;
  const moreActive = activeTab === "more";

  return (
    <nav
      aria-label={t("nav.mobile.consoleAria")}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-black/15 bg-[var(--dispatch-dock)]/95 pb-[env(safe-area-inset-bottom)] text-[var(--dispatch-dock-foreground)] shadow-[0_-8px_24px_rgba(20,22,25,0.18)] backdrop-blur-md md:inset-x-auto md:bottom-4 md:left-1/2 md:w-auto md:min-w-[540px] md:max-w-[680px] md:-translate-x-1/2 md:rounded-full md:border md:border-white/15 md:px-2 md:py-1.5 md:pb-1.5 md:ring-1 md:ring-black/15 md:shadow-[0_16px_40px_rgba(20,22,25,0.28)] lg:hidden"
    >
      <div className="grid grid-cols-5 gap-1 px-1.5 py-1 md:px-0 md:py-0">
        {CONSOLE_MOBILE_PRIMARY_TABS.map((tab) => {
          const Icon = TAB_ICON[tab.id];
          const isActive = activeTab === tab.id;
          const badge = badges[tab.id];

          return (
            <NavLink
              key={tab.id}
              to={tab.to}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "dispatch-tap relative flex min-h-[50px] min-w-[44px] flex-col items-center justify-center gap-0.5 rounded-2xl px-2 py-1 text-[11px] transition-all md:min-h-[44px] md:flex-row md:gap-2 md:rounded-full md:px-3.5 md:text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70",
                isActive
                  ? "bg-[var(--dispatch-dock-foreground)] font-semibold text-[var(--dispatch-dock)] shadow-sm"
                  : "font-medium text-white/70 hover:bg-white/10 hover:text-white",
              )}
            >
              <span className="relative flex h-5 w-5 items-center justify-center">
                <Icon
                  className={cn("h-[18px] w-[18px]", isActive && "stroke-[2.25]")}
                  aria-hidden="true"
                />
                {badge && (
                  <span
                    aria-label={badgeAria(tab.id, badge.ariaLabel)}
                    className={cn(
                      "absolute -end-2.5 -top-1.5 inline-flex min-w-[16px] items-center justify-center rounded-full px-1 text-[9px] font-bold leading-4 tabular-nums",
                      badge.tone === "warning"
                        ? "bg-amber-400 text-amber-950"
                        : "bg-[#e03e2d] text-white",
                    )}
                  >
                    {badge.text}
                  </span>
                )}
              </span>
              <span className="max-w-full truncate leading-none">{tabLabel(tab.id)}</span>
            </NavLink>
          );
        })}

        <button
          type="button"
          onClick={onOpenMore}
          aria-expanded={moreOpen}
          aria-controls={drawerId}
          aria-label={t("nav.mobile.moreAria")}
          className={cn(
            "dispatch-tap relative flex min-h-[50px] min-w-[44px] flex-col items-center justify-center gap-0.5 rounded-2xl px-2 py-1 text-[11px] transition-all md:min-h-[44px] md:flex-row md:gap-2 md:rounded-full md:px-3.5 md:text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 cursor-pointer",
            moreActive
              ? "bg-[var(--dispatch-dock-foreground)] font-semibold text-[var(--dispatch-dock)] shadow-sm"
              : "font-medium text-white/70 hover:bg-white/10 hover:text-white",
          )}
        >
          <span className="relative flex h-5 w-5 items-center justify-center">
            <Menu
              className={cn("h-[18px] w-[18px]", moreActive && "stroke-[2.25]")}
              aria-hidden="true"
            />
            {moreBadge && (
              <span
                aria-label={badgeAria("more", moreBadge.ariaLabel)}
                className="absolute -end-2.5 -top-1.5 inline-flex min-w-[16px] items-center justify-center rounded-full bg-amber-400 px-1 text-[9px] font-bold leading-4 text-amber-950 tabular-nums"
              >
                {moreBadge.text}
              </span>
            )}
          </span>
          <span className="max-w-full truncate leading-none">{t("nav.mobile.more")}</span>
        </button>
      </div>
    </nav>
  );
}
