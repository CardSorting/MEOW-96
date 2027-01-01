// [LAYER: UI]
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  CONSOLE_MOBILE_PRIMARY_TABS,
  computeMobileNavBadges,
  formatMobileBadgeCount,
  resolveActiveConsoleMobileTab,
} from "../src/layouts/console-mobile-nav-helpers.ts";

const FRONTEND_ROOT = path.resolve(import.meta.dirname, "..");

test("CONSOLE_MOBILE_PRIMARY_TABS exposes Home, Orders, Products, Inbox in thumb-zone order", () => {
  assert.deepEqual(
    CONSOLE_MOBILE_PRIMARY_TABS.map((t) => ({ id: t.id, label: t.label, to: t.to })),
    [
      { id: "home", label: "Home", to: "/console/overview" },
      { id: "orders", label: "Orders", to: "/console/orders" },
      { id: "products", label: "Products", to: "/console/products" },
      { id: "inbox", label: "Inbox", to: "/console/messages" },
    ],
  );
});

test("resolveActiveConsoleMobileTab resolves primary tabs, nested detail routes, and More fallback", () => {
  assert.equal(resolveActiveConsoleMobileTab("/console"), "home");
  assert.equal(resolveActiveConsoleMobileTab("/console/overview"), "home");
  assert.equal(resolveActiveConsoleMobileTab("/console/overview/"), "home");

  assert.equal(resolveActiveConsoleMobileTab("/console/orders"), "orders");
  assert.equal(resolveActiveConsoleMobileTab("/console/orders/ord_42"), "orders");

  assert.equal(resolveActiveConsoleMobileTab("/console/products"), "products");
  assert.equal(resolveActiveConsoleMobileTab("/console/products/new"), "products");
  assert.equal(resolveActiveConsoleMobileTab("/console/products/prod_7/edit"), "products");

  assert.equal(resolveActiveConsoleMobileTab("/console/messages"), "inbox");
  assert.equal(resolveActiveConsoleMobileTab("/console/messages/thd_9"), "inbox");

  // Routes outside the 4 primary tabs highlight "more"
  assert.equal(resolveActiveConsoleMobileTab("/console/customers"), "more");
  assert.equal(resolveActiveConsoleMobileTab("/console/analytics"), "more");
  assert.equal(resolveActiveConsoleMobileTab("/console/settings"), "more");
  assert.equal(resolveActiveConsoleMobileTab("/console/support"), "more");

  // When the More drawer is open, "more" is always active
  assert.equal(resolveActiveConsoleMobileTab("/console/orders", true), "more");
  assert.equal(resolveActiveConsoleMobileTab("/console/overview", true), "more");
});

test("formatMobileBadgeCount formats positive integers and caps overflow cleanly", () => {
  assert.equal(formatMobileBadgeCount(0), null);
  assert.equal(formatMobileBadgeCount(-3), null);
  assert.equal(formatMobileBadgeCount(Number.NaN), null);
  assert.equal(formatMobileBadgeCount(Number.POSITIVE_INFINITY), null);
  assert.equal(formatMobileBadgeCount(1), "1");
  assert.equal(formatMobileBadgeCount(99), "99");
  assert.equal(formatMobileBadgeCount(100), "99+");
  assert.equal(formatMobileBadgeCount(12, 9), "9+");
});

test("computeMobileNavBadges maps console metrics to accessible tab badges", () => {
  const empty = computeMobileNavBadges({
    unfulfilledOrders: 0,
    lowStockCount: 0,
    unreadMessages: 0,
    openTickets: 0,
  });
  assert.deepEqual(empty, {});

  const populated = computeMobileNavBadges({
    unfulfilledOrders: 4,
    lowStockCount: 2,
    unreadMessages: 120,
    openTickets: 3,
  });
  assert.equal(populated.orders?.text, "4");
  assert.equal(populated.orders?.tone, "primary");
  assert.match(populated.orders?.ariaLabel ?? "", /4 unfulfilled orders/i);

  assert.equal(populated.products?.text, "2");
  assert.equal(populated.products?.tone, "warning");
  assert.match(populated.products?.ariaLabel ?? "", /2 low stock products/i);

  assert.equal(populated.inbox?.text, "99+");
  assert.equal(populated.inbox?.tone, "primary");
  assert.match(populated.inbox?.ariaLabel ?? "", /120 unread messages/i);

  assert.equal(populated.more?.text, "3");
  assert.equal(populated.more?.tone, "warning");
  assert.match(populated.more?.ariaLabel ?? "", /3 open support tickets/i);
});

test("Console mobile shell and core pages satisfy mobile ergonomics and AGENTS.md line caps", () => {
  const ownedFiles = [
    "src/layouts/console-mobile-nav-helpers.ts",
    "src/layouts/ConsoleMobileBottomNav.tsx",
    "src/layouts/ConsoleLayout.tsx",
    "src/layouts/ConsoleSidebarRail.tsx",
    "src/pages/console/ConsoleMobileCards.tsx",
    "src/pages/console/ProductPolicyModal.tsx",
    "src/pages/console/OverviewPage.tsx",
    "src/pages/console/OrdersPage.tsx",
    "src/pages/console/OrderDetailPage.tsx",
    "src/pages/console/ProductsPage.tsx",
    "src/pages/console/CustomersPage.tsx",
    "src/pages/console/AnalyticsPage.tsx",
  ];

  for (const rel of ownedFiles) {
    const abs = path.join(FRONTEND_ROOT, rel);
    const content = fs.readFileSync(abs, "utf8");
    const lines = content.split("\n").length;
    assert.ok(content.startsWith("// [LAYER: UI]"), `${rel} must start with // [LAYER: UI]`);
    assert.ok(lines <= 800, `${rel} must stay <= 800 lines (got ${lines})`);
  }

  const bottomNavSrc = fs.readFileSync(
    path.join(FRONTEND_ROOT, "src/layouts/ConsoleMobileBottomNav.tsx"),
    "utf8",
  );
  assert.match(bottomNavSrc, /lg:hidden/, "Mobile bottom dock should stay hidden on desktop where top header nav renders");
  assert.match(bottomNavSrc, /pb-\[env\(safe-area-inset-bottom\)\]/);
  assert.match(bottomNavSrc, /min-w-\[44px\]/);
  assert.match(bottomNavSrc, /More/);

  const layoutSrc = fs.readFileSync(
    path.join(FRONTEND_ROOT, "src/layouts/ConsoleLayout.tsx"),
    "utf8",
  );
  assert.match(layoutSrc, /ConsoleMobileBottomNav/);
  assert.match(layoutSrc, /Primary console navigation/, "Desktop console header should render primary navigation inline");
  assert.match(layoutSrc, /pb-\[calc\(14rem\+env\(safe-area-inset-bottom\)\)\]/);
  assert.match(layoutSrc, /lg:pb-40/, "Desktop main content should keep generous bottom scroll buffer");

  for (const page of ["OrdersPage.tsx", "ProductsPage.tsx", "CustomersPage.tsx"]) {
    const src = fs.readFileSync(path.join(FRONTEND_ROOT, "src/pages/console", page), "utf8");
    assert.match(src, /text-base sm:\[&_input\]:text-sm/, `${page} should prevent iOS zoom on mobile search`);
    assert.match(src, /overflow-x-auto/, `${page} should horizontally scroll filter pills on mobile`);
  }
});
