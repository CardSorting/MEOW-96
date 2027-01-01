// [LAYER: UI]
import assert from "node:assert/strict";
import test from "node:test";
import {
  CONSOLE_APP_BUNDLES,
  applyAppToggleToConfig,
  applyBundleToggleToConfig,
  defaultAppsForArchetype,
  isBundleEnabled,
  isConsoleRouteEnabled,
  resolveEnabledAppIds,
  toggleBundleInAppList,
} from "../src/lib/console-apps.ts";
import { ROUTES } from "../src/lib/routes.ts";
import { DEFAULT_STOREFRONT_CONFIG } from "../src/lib/storefront-config.ts";
import type { StorefrontBrandingConfig } from "../src/types/galx.ts";

test("defaultAppsForArchetype returns focused starter apps per archetype", () => {
  assert.deepEqual(defaultAppsForArchetype("business"), ["suppliers", "delivery_routes"]);
  assert.deepEqual(defaultAppsForArchetype("artist"), [
    "media",
    "digital",
    "microapps",
    "messages",
    "bio",
    "links",
  ]);
  assert.deepEqual(defaultAppsForArchetype("creator"), [
    "media",
    "messages",
    "bio",
    "links",
  ]);
  assert.deepEqual(defaultAppsForArchetype("publisher"), [
    "ebooks",
    "media",
    "digital",
    "microapps",
    "messages",
  ]);
});

test("core routes including Support and Compliance are always enabled", () => {
  const coreOnly: StorefrontBrandingConfig = {
    ...DEFAULT_STOREFRONT_CONFIG,
    enabledApps: [],
  };
  assert.equal(resolveEnabledAppIds(coreOnly).size, 0);
  assert.equal(isConsoleRouteEnabled(ROUTES.consoleOverview, coreOnly), true);
  assert.equal(isConsoleRouteEnabled(ROUTES.consoleProducts, coreOnly), true);
  assert.equal(isConsoleRouteEnabled(ROUTES.consoleSupport, coreOnly), true);
  assert.equal(isConsoleRouteEnabled(ROUTES.consoleCompliance, coreOnly), true);
  assert.equal(isConsoleRouteEnabled(ROUTES.consoleApps, coreOnly), true);
  assert.equal(isConsoleRouteEnabled(ROUTES.consoleZenith, coreOnly), false);
});

test("resolveEnabledAppIds strictly uses enabledApps with no legacy fallback", () => {
  const unconfigured: StorefrontBrandingConfig = {
    ...DEFAULT_STOREFRONT_CONFIG,
    ebooksEnabled: true,
    mediaEnabled: true,
    enabledApps: undefined,
  };
  assert.equal(resolveEnabledAppIds(unconfigured).size, 0);
  assert.equal(isConsoleRouteEnabled(ROUTES.consoleOverview, unconfigured), true);
  assert.equal(isConsoleRouteEnabled(ROUTES.consoleSupport, unconfigured), true);
  assert.equal(isConsoleRouteEnabled(ROUTES.consoleCompliance, unconfigured), true);
  assert.equal(isConsoleRouteEnabled(ROUTES.consoleApps, unconfigured), true);
  assert.equal(isConsoleRouteEnabled(ROUTES.consoleEbooks, unconfigured), false);
  assert.equal(isConsoleRouteEnabled(ROUTES.consoleMedia, unconfigured), false);
  assert.equal(isConsoleRouteEnabled(ROUTES.consoleSuppliers, unconfigured), false);
});

test("consolidated bundles toggle all underlying routes and sync storefront flags", () => {
  const communityBundle = CONSOLE_APP_BUNDLES.find((b) => b.id === "community");
  const ebooksBundle = CONSOLE_APP_BUNDLES.find((b) => b.id === "ebooks");
  assert.ok(communityBundle);
  assert.ok(ebooksBundle);

  const list1 = toggleBundleInAppList(communityBundle, []);
  assert.deepEqual(list1.sort(), ["messages"]);
  assert.equal(isBundleEnabled(communityBundle, new Set(list1)), true);

  const list2 = toggleBundleInAppList(communityBundle, list1);
  assert.deepEqual(list2, []);

  const base: StorefrontBrandingConfig = {
    ...DEFAULT_STOREFRONT_CONFIG,
    enabledApps: [],
    ebooksEnabled: false,
  };
  const withEbooks = applyBundleToggleToConfig(base, ebooksBundle, true);
  assert.equal(withEbooks.ebooksEnabled, true);
  assert.deepEqual(withEbooks.enabledApps, ["ebooks"]);

  const withCommunity = applyAppToggleToConfig(withEbooks, "messages", true);
  assert.equal(isBundleEnabled(communityBundle, resolveEnabledAppIds(withCommunity)), true);
});
