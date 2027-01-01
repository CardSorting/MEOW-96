// [LAYER: UI]
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { resolveEdgeRouteMeta } from "../functions/_middleware.ts";
import {
  clearCachedStores,
  loadCachedStoresForTenant,
  saveCachedStoresForTenant,
} from "../src/lib/stores-session-cache.ts";
import {
  clearSwrCache,
  fetchSwr,
  invalidateSwrPrefix,
  peekSwr,
} from "../src/lib/swr-cache.ts";
import {
  canCreateStore,
  canManageBilling,
  canManageTeam,
  canManageTokens,
  formatPlanTierLabel,
  hasActiveTierSubscription,
  hasAnyTenantPermission,
  hasTenantPermission,
  isEntitledSubscriptionStatus,
  isSubscriptionRequiredError,
} from "../src/lib/tenant-access.ts";
import { tierOrder } from "../src/lib/stripe-redirect.ts";
import { ROUTES, detectSurface } from "../src/lib/routes.ts";
import {
  resolveMerchantPortalRoute,
  resolveOnboardingStage,
} from "../src/lib/onboarding-routing.ts";

test("tenant RBAC helpers enforce account presence and least-privilege permissions", () => {
  assert.equal(canCreateStore(null), false);
  assert.equal(canCreateStore(undefined), false);

  // Accountless service/legacy token with accounts:write MUST NOT be allowed to create stores
  const accountlessToken = {
    account_id: null,
    role_id: "tenant_owner",
    permissions: ["accounts:read", "accounts:write", "tokens:write"],
  };
  assert.equal(canCreateStore(accountlessToken), false);
  assert.equal(canManageBilling(accountlessToken), true);
  assert.equal(canManageTokens(accountlessToken), true);

  // Read-only auditor cannot create stores, manage billing, manage team, or manage tokens
  const auditor = {
    account_id: "acct_auditor",
    role_id: "auditor_readonly",
    permissions: ["accounts:read", "audit:read", "tokens:read"],
  };
  assert.equal(canCreateStore(auditor), false);
  assert.equal(canManageBilling(auditor), false);
  assert.equal(canManageTeam(auditor), false);
  assert.equal(canManageTokens(auditor), false);
  assert.equal(hasTenantPermission(auditor, "audit:read"), true);
  assert.equal(hasAnyTenantPermission(auditor, ["accounts:write", "audit:read"]), true);
  assert.equal(hasAnyTenantPermission(auditor, ["accounts:write", "tokens:write"]), false);

  // Authenticated workspace owner can perform all tenant mutations
  const owner = {
    account_id: "acct_owner_1",
    role_id: "tenant_owner",
    permissions: ["accounts:read", "accounts:write", "tokens:read", "tokens:write"],
  };
  assert.equal(canCreateStore(owner), true);
  assert.equal(canManageBilling(owner), true);
  assert.equal(canManageTeam(owner), true);
  assert.equal(canManageTokens(owner), true);
});

test("hasActiveTierSubscription fails closed for unsubscribed/canceled accounts and unlocks on free or paid active tiers", () => {
  assert.equal(hasActiveTierSubscription(null), false);
  assert.equal(hasActiveTierSubscription({ tier_subscribed: false, subscription_status: "unsubscribed" }), false);
  assert.equal(hasActiveTierSubscription({ subscription_status: "unsubscribed" }), false);
  assert.equal(hasActiveTierSubscription({ subscription_status: "canceled" }), false);
  assert.equal(hasActiveTierSubscription({ subscription_status: "unpaid" }), false);
  assert.equal(hasActiveTierSubscription({ subscription_status: "incomplete" }), false);
  assert.equal(hasActiveTierSubscription({ subscription_status: "paused" }), false);
  assert.equal(hasActiveTierSubscription({}), false);

  // Explicit Free Starter enrollment unlocks store creation
  assert.equal(hasActiveTierSubscription({ tier_subscribed: true, subscription_status: "free" }), true);
  assert.equal(hasActiveTierSubscription({ subscription_status: "free" }), true);
  assert.equal(hasActiveTierSubscription({ subscription_status: "active" }), true);
  assert.equal(hasActiveTierSubscription({ subscription_status: "trialing" }), true);
  assert.equal(hasActiveTierSubscription({ subscription_status: "past_due" }), true);

  // Billing record overrides stale principal state
  assert.equal(
    hasActiveTierSubscription(
      { tier_subscribed: true, subscription_status: "free" },
      { subscription_status: "unsubscribed" },
    ),
    false,
  );
  assert.equal(
    hasActiveTierSubscription(
      { tier_subscribed: false, subscription_status: "unsubscribed" },
      { subscription_status: "free" },
    ),
    true,
  );

  assert.equal(isEntitledSubscriptionStatus("free"), true);
  assert.equal(isEntitledSubscriptionStatus("active"), true);
  assert.equal(isEntitledSubscriptionStatus("unsubscribed"), false);
});

test("isSubscriptionRequiredError identifies backend 403 subscription_required errors", () => {
  assert.equal(
    isSubscriptionRequiredError(new Error("subscription_required: subscribe to a tier first")),
    true,
  );
  assert.equal(
    isSubscriptionRequiredError({ code: "subscription_required", message: "Forbidden" }),
    true,
  );
  assert.equal(
    isSubscriptionRequiredError(new Error("Storefront limit reached on your current plan")),
    false,
  );
});

test("tierOrder, formatPlanTierLabel, and consoleOnboarding route support Global tier and onboarding surface", () => {
  assert.ok(tierOrder("free") < tierOrder("global"));
  assert.ok(tierOrder("global") < tierOrder("standard"));
  assert.ok(tierOrder("standard") < tierOrder("pro"));
  assert.ok(tierOrder("pro") < tierOrder("enterprise"));

  assert.equal(formatPlanTierLabel("free"), "Starter");
  assert.equal(formatPlanTierLabel("global"), "Global");
  assert.equal(formatPlanTierLabel("standard"), "Growth");
  assert.equal(formatPlanTierLabel("pro"), "Studio");
  assert.equal(formatPlanTierLabel("enterprise"), "Enterprise");

  assert.equal(ROUTES.consoleOnboarding, "/console/onboarding");
  assert.equal(detectSurface(ROUTES.consoleOnboarding), "console");
  assert.equal(ROUTES.onboarding, "/onboarding");
  assert.equal(ROUTES.onboardingPlan, "/onboarding/plan");
  assert.equal(ROUTES.onboardingStore, "/onboarding/store");

  assert.equal(resolveOnboardingStage(null, 0), "account");
  assert.equal(resolveOnboardingStage({ tier_subscribed: false, subscription_status: "canceled" }, 0), "plan");
  assert.equal(resolveOnboardingStage({ tier_subscribed: true, subscription_status: "free" }, 0), "store");
  assert.equal(resolveOnboardingStage({ tier_subscribed: true, subscription_status: "free" }, 1), "complete");

  assert.equal(resolveMerchantPortalRoute(null, 0), ROUTES.consoleAuth);
  assert.equal(resolveMerchantPortalRoute({ tier_subscribed: false, subscription_status: "canceled" }, 0), ROUTES.onboardingPlan);
  assert.equal(resolveMerchantPortalRoute({ tier_subscribed: true, subscription_status: "free" }, 0), ROUTES.onboardingStore);
  assert.equal(resolveMerchantPortalRoute({ tier_subscribed: true, subscription_status: "free" }, 1), ROUTES.consoleOverview);
});

test("Pages edge middleware serves HTTP 200 (not 404) for onboarding and create SPA routes", () => {
  for (const route of ["/onboarding", "/onboarding/plan", "/onboarding/store", "/create"]) {
    const meta = resolveEdgeRouteMeta(route);
    assert.equal(meta.statusCode ?? 200, 200, `expected 200 for ${route}`);
  }
});

test("store loading and onboarding prevent false empty-store trap on timeout/error", () => {
  const root = path.resolve(import.meta.dirname, "..");
  const authCtx = fs.readFileSync(path.join(root, "src/lib/auth-context.tsx"), "utf8");
  const onboarding = fs.readFileSync(path.join(root, "src/pages/console/OnboardingPage.tsx"), "utf8");
  const consoleApi = fs.readFileSync(path.join(root, "src/api/console.ts"), "utf8");
  const httpApi = fs.readFileSync(path.join(root, "src/api/http.ts"), "utf8");

  assert.match(authCtx, /storesError:\s*string \| null/);
  assert.match(authCtx, /markStoresLoaded\(false\);\s*setStoresError\(/);
  assert.match(onboarding, /if \(principal && !storesLoaded && storesError\)/);
  assert.match(onboarding, /if \(isQuotaLimit\)\s*\{\s*const latestStores = await refreshStores\(\)/);
  assert.match(consoleApi, /timeoutMs:\s*30_000/);
  assert.match(httpApi, /timeoutMs\s*=\s*25_000/);
});

test("stores session cache isolates by tenant, expires cleanly, and clears on logout", () => {
  const bag = new Map<string, string>();
  const mockStorage = {
    get length() {
      return bag.size;
    },
    key(index: number) {
      return Array.from(bag.keys())[index] ?? null;
    },
    getItem(k: string) {
      return bag.get(k) ?? null;
    },
    setItem(k: string, v: string) {
      bag.set(k, v);
    },
    removeItem(k: string) {
      bag.delete(k);
    },
    clear() {
      bag.clear();
    },
  };
  const prev = (globalThis as { sessionStorage?: Storage }).sessionStorage;
  (globalThis as { sessionStorage?: Storage }).sessionStorage = mockStorage as Storage;
  try {
    const sample = [{ app_id: "cms_1", tenant_id: "ten_a", name: "Egg" }] as unknown as Parameters<
      typeof saveCachedStoresForTenant
    >[1];
    saveCachedStoresForTenant("ten_a", sample);
    assert.equal(loadCachedStoresForTenant("ten_a")?.length, 1);
    assert.equal(loadCachedStoresForTenant("ten_b"), null);
    clearCachedStores();
    assert.equal(loadCachedStoresForTenant("ten_a"), null);
  } finally {
    if (prev === undefined) {
      delete (globalThis as { sessionStorage?: Storage }).sessionStorage;
    } else {
      (globalThis as { sessionStorage?: Storage }).sessionStorage = prev;
    }
  }
});

test("ConsoleAuthPage routes subscribed returning users directly to console instead of /onboarding/store", () => {
  const root = path.resolve(import.meta.dirname, "..");
  const authPage = fs.readFileSync(path.join(root, "src/pages/console/ConsoleAuthPage.tsx"), "utf8");
  assert.doesNotMatch(authPage, /loginResult\.initial_store \? \[loginResult\.initial_store\] : \[\]/);
  assert.doesNotMatch(authPage, /session\.initial_store \? \[session\.initial_store\] : \[\]/);
});

test("swr-cache deduplicates concurrent fetches, serves fresh hits with 0 roundtrips, and clears on invalidation", async () => {
  clearSwrCache();
  let calls = 0;
  const fetcher = async () => {
    calls += 1;
    await new Promise((r) => setTimeout(r, 15));
    return { v: calls };
  };

  // 3 concurrent callers share 1 single-flight network call
  const [a, b, c] = await Promise.all([
    fetchSwr("ops_overview:egg", fetcher, { freshTtlMs: 60_000, persistSession: false }),
    fetchSwr("ops_overview:egg", fetcher, { freshTtlMs: 60_000, persistSession: false }),
    fetchSwr("ops_overview:egg", fetcher, { freshTtlMs: 60_000, persistSession: false }),
  ]);
  assert.equal(calls, 1);
  assert.deepEqual(a, { v: 1 });
  assert.deepEqual(b, { v: 1 });
  assert.deepEqual(c, { v: 1 });

  // Sync peek returns cached snapshot immediately (0ms)
  assert.deepEqual(peekSwr("ops_overview:egg", false), { v: 1 });

  // Subsequent fresh fetch makes 0 network calls
  const d = await fetchSwr("ops_overview:egg", fetcher, { freshTtlMs: 60_000, persistSession: false });
  assert.equal(calls, 1);
  assert.deepEqual(d, { v: 1 });

  // Prefix invalidation clears cache and forces a fresh roundtrip on next fetch
  invalidateSwrPrefix("ops_overview:");
  assert.equal(peekSwr("ops_overview:egg", false), null);
  const e = await fetchSwr("ops_overview:egg", fetcher, { freshTtlMs: 60_000, persistSession: false });
  assert.equal(calls, 2);
  assert.deepEqual(e, { v: 2 });
  clearSwrCache();
});
