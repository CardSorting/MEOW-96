// [LAYER: UI]
import { ROUTES } from "../lib/routes.ts";

export type ConsoleMobileTabId = "home" | "orders" | "products" | "inbox" | "more";

interface ConsoleMobileTabDefinition {
  id: Exclude<ConsoleMobileTabId, "more">;
  label: string;
  to: string;
}

export const CONSOLE_MOBILE_PRIMARY_TABS: readonly ConsoleMobileTabDefinition[] = [
  { id: "home", label: "Home", to: ROUTES.consoleOverview },
  { id: "orders", label: "Orders", to: ROUTES.consoleOrders },
  { id: "products", label: "Products", to: ROUTES.consoleProducts },
  { id: "inbox", label: "Inbox", to: ROUTES.consoleMessages },
] as const;

interface ConsoleMobileBadgeMetrics {
  unfulfilledOrders: number;
  lowStockCount: number;
  unreadMessages: number;
  openTickets: number;
}

interface ConsoleMobileTabBadge {
  text: string;
  tone: "primary" | "warning";
  ariaLabel: string;
}

export function formatMobileBadgeCount(count: number, max = 99): string | null {
  if (!Number.isFinite(count) || count <= 0) return null;
  const whole = Math.floor(count);
  return whole > max ? `${max}+` : String(whole);
}

export function resolveActiveConsoleMobileTab(
  pathname: string,
  moreDrawerOpen = false,
): ConsoleMobileTabId {
  if (moreDrawerOpen) return "more";
  const normalized = pathname.replace(/\/+$/, "") || "/";
  if (normalized === ROUTES.consoleRoot || normalized === ROUTES.consoleOverview) {
    return "home";
  }
  if (
    normalized === ROUTES.consoleOrders ||
    normalized.startsWith(`${ROUTES.consoleOrders}/`)
  ) {
    return "orders";
  }
  if (
    normalized === ROUTES.consoleProducts ||
    normalized.startsWith(`${ROUTES.consoleProducts}/`)
  ) {
    return "products";
  }
  if (
    normalized === ROUTES.consoleMessages ||
    normalized.startsWith(`${ROUTES.consoleMessages}/`)
  ) {
    return "inbox";
  }
  return "more";
}

export function computeMobileNavBadges(
  metrics: ConsoleMobileBadgeMetrics,
): Partial<Record<ConsoleMobileTabId, ConsoleMobileTabBadge>> {
  const badges: Partial<Record<ConsoleMobileTabId, ConsoleMobileTabBadge>> = {};

  const ordersText = formatMobileBadgeCount(metrics.unfulfilledOrders, 99);
  if (ordersText) {
    badges.orders = {
      text: ordersText,
      tone: "primary",
      ariaLabel: `${metrics.unfulfilledOrders} unfulfilled orders`,
    };
  }

  const productsText = formatMobileBadgeCount(metrics.lowStockCount, 99);
  if (productsText) {
    badges.products = {
      text: productsText,
      tone: "warning",
      ariaLabel: `${metrics.lowStockCount} low stock products`,
    };
  }

  const inboxText = formatMobileBadgeCount(metrics.unreadMessages, 99);
  if (inboxText) {
    badges.inbox = {
      text: inboxText,
      tone: "primary",
      ariaLabel: `${metrics.unreadMessages} unread messages`,
    };
  }

  const moreText = formatMobileBadgeCount(metrics.openTickets, 99);
  if (moreText) {
    badges.more = {
      text: moreText,
      tone: "warning",
      ariaLabel: `${metrics.openTickets} open support tickets in menu`,
    };
  }

  return badges;
}
