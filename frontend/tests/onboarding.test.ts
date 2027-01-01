// [LAYER: UI]
import assert from "node:assert/strict";
import test from "node:test";
import {
  CURRENCY_DISPLAY_LABELS,
  SUPPORTED_STORE_CURRENCIES,
  deriveStoreNameFromHandle,
  evaluatePasswordStrength,
  extractSignupAttribution,
  humanizeAuthError,
  mapMarketingPlanToTier,
  mergeSignupAttribution,
  normalizeHandleInput,
  resolveSignupIntent,
  sanitizeReturnTo,
} from "../src/lib/onboarding.ts";
import {
  clearOnboardingDraft,
  clearSessionSettings,
  loadConsolePortalToken,
  loadOnboardingDraft,
  saveConsolePortalToken,
  saveOnboardingDraft,
  saveSettings,
} from "../src/lib/storage.ts";
import {
  ensureConsolePortalToken,
  patchAppThemeOverrides,
} from "../src/api/console.ts";

function installMockLocalStorage() {
  const map = new Map<string, string>();
  const mockStorage = {
    get length() {
      return map.size;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    setItem(key: string, val: string) {
      map.set(key, String(val));
    },
    removeItem(key: string) {
      map.delete(key);
    },
    clear() {
      map.clear();
    },
  };
  Object.defineProperty(globalThis, "localStorage", {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
  return map;
}

test("onboarding URL, plan mapping, and handle normalization helpers prevent regressions", () => {
  assert.equal(sanitizeReturnTo("/console/products"), "/console/products");
  assert.equal(sanitizeReturnTo("//evil.com"), "/console");
  assert.equal(sanitizeReturnTo("/\\evil.com"), "/console");
  assert.equal(sanitizeReturnTo("https://evil.com/phish"), "/console");
  assert.equal(sanitizeReturnTo("/console/auth?tab=signup"), "/console");
  assert.equal(sanitizeReturnTo(null), "/console");

  assert.equal(mapMarketingPlanToTier("starter"), "free");
  assert.equal(mapMarketingPlanToTier("free"), "free");
  assert.equal(mapMarketingPlanToTier("pro"), "pro");
  assert.equal(mapMarketingPlanToTier("studio"), "pro");
  assert.equal(mapMarketingPlanToTier("standard"), "standard");
  assert.equal(mapMarketingPlanToTier(undefined), "standard");

  assert.equal(normalizeHandleInput("  @Nova Ceramics!! "), "nova-ceramics");
  assert.equal(deriveStoreNameFromHandle("nova-ceramics"), "Nova Ceramics");
  assert.equal(deriveStoreNameFromHandle("", "Alice"), "Alice Store");
});

test("clearSessionSettings clears bearerToken, tenantId, activeStoreSlug, and all portal tokens", () => {
  const store = installMockLocalStorage();
  saveSettings({
    apiBaseUrl: "http://127.0.0.1:8080",
    bearerToken: "gx_tok_abc",
    tenantId: "ten_123",
    activeStoreSlug: "secret-shop",
    themeMode: "dark",
  });
  saveConsolePortalToken("app_1", "cadm_tok_1");
  saveConsolePortalToken("app_2", "cadm_tok_2");
  store.set("unrelated_key", "keep-me");

  const cleared = clearSessionSettings();
  assert.equal(cleared.bearerToken, "");
  assert.equal(cleared.tenantId, "");
  assert.equal(cleared.activeStoreSlug, "");
  assert.equal(cleared.apiBaseUrl, "http://127.0.0.1:8080");
  assert.equal(cleared.themeMode, "dark");
  assert.equal(loadConsolePortalToken("app_1"), "");
  assert.equal(loadConsolePortalToken("app_2"), "");
  assert.equal(store.get("unrelated_key"), "keep-me");
});

test("patchAppThemeOverrides sends flat overrides body and ensureConsolePortalToken deduplicates concurrent requests", async () => {
  installMockLocalStorage();
  saveSettings({
    apiBaseUrl: "http://127.0.0.1:8080",
    bearerToken: "gx_tok_owner",
    tenantId: "ten_1",
    activeStoreSlug: "demo",
    themeMode: "light",
  });

  const originalFetch = globalThis.fetch;
  const requests: Array<{ url: string; method: string; body?: unknown }> = [];
  let ssoCount = 0;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    requests.push({ url, method: init?.method ?? "GET", body });

    if (url.endsWith("/auth/owner-sso")) {
      ssoCount += 1;
      await new Promise((r) => setTimeout(r, 15));
      return new Response(
        JSON.stringify({
          token: "cadm_dedup_tok",
          user: { user_id: "u1", email: "o@e.co", account_kind: "staff", role: "owner", permissions: [], active: true, created_at: "2026-01-01T00:00:00Z" },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }

    return new Response(
      JSON.stringify({ app_id: "app_1", binding: null, manifest: null }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }) as typeof fetch;

  try {
    await patchAppThemeOverrides("app_1", {
      palette: { accent: "#123456" },
    });
    const patchReq = requests.find((r) => r.url.endsWith("/theme/overrides"));
    assert.ok(patchReq);
    assert.deepEqual(patchReq.body, { palette: { accent: "#123456" } });

    const [t1, t2, t3] = await Promise.all([
      ensureConsolePortalToken("app_1"),
      ensureConsolePortalToken("app_1"),
      ensureConsolePortalToken("app_1"),
    ]);
    assert.equal(ssoCount, 1);
    assert.equal(t1, "cadm_dedup_tok");
    assert.equal(t2, "cadm_dedup_tok");
    assert.equal(t3, "cadm_dedup_tok");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("resolveSignupIntent always provisions free initially and preserves paid upgrade intent", () => {
  assert.deepEqual(resolveSignupIntent(undefined), {
    initialTier: "free",
    intendedPlan: null,
  });
  assert.deepEqual(resolveSignupIntent("starter", "monthly"), {
    initialTier: "free",
    intendedPlan: null,
  });
  assert.deepEqual(resolveSignupIntent("growth", "annual"), {
    initialTier: "free",
    intendedPlan: {
      tier: "standard",
      billing: "annual",
      marketingPlan: "growth",
    },
  });
  assert.deepEqual(resolveSignupIntent("studio", "monthly"), {
    initialTier: "free",
    intendedPlan: {
      tier: "pro",
      billing: "monthly",
      marketingPlan: "studio",
    },
  });
});

test("evaluatePasswordStrength scores empty, short, fair, good, and strong passwords", () => {
  assert.equal(evaluatePasswordStrength("").score, 0);
  assert.equal(evaluatePasswordStrength("abc").meetsMinimum, false);
  assert.equal(evaluatePasswordStrength("abcdefgh").score, 2);
  assert.equal(evaluatePasswordStrength("Abcdefg1").score, 3);
  assert.equal(evaluatePasswordStrength("Zenith!2026Strong").score, 4);
});

test("humanizeAuthError maps 409/429/401/403/500 and masks token jargon", () => {
  const existing = humanizeAuthError({ status: 409, message: "Account already exists" }, "signup");
  assert.equal(existing.isExistingEmail, true);

  const limited = humanizeAuthError({ status: 429, message: "Rate limited" }, "signup");
  assert.equal(limited.isRateLimited, true);

  const badLogin = humanizeAuthError({ status: 401, message: "Invalid Bearer JWT" }, "login");
  assert.ok(!badLogin.message.toLowerCase().includes("bearer"));

  const forbidden = humanizeAuthError({ status: 403, message: "Strict billing required" }, "signup");
  assert.ok(forbidden.canRetry);

  const offline = humanizeAuthError(new TypeError("Failed to fetch"), "login");
  assert.equal(offline.canRetry, true);
});

test("CURRENCY_DISPLAY_LABELS covers every currency in SUPPORTED_STORE_CURRENCIES", () => {
  for (const code of SUPPORTED_STORE_CURRENCIES) {
    assert.ok(
      typeof CURRENCY_DISPLAY_LABELS[code] === "string" && CURRENCY_DISPLAY_LABELS[code].includes(code),
      `Missing display label for ${code}`,
    );
  }
});

test("sessionStorage onboarding draft saves and loads without storing passwords", () => {
  const map = new Map<string, string>();
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => map.set(k, String(v)),
      removeItem: (k: string) => map.delete(k),
    },
  });

  saveOnboardingDraft({
    step: 2,
    email: "seller@brand.com",
    displayName: "Seller",
    businessName: "Brand Co",
    handle: "brand-co",
    archetype: "business",
    themeId: "mercantile-vitrine",
    currency: "USD",
    ...({ password: "super-secret-password" } as Record<string, unknown>),
  } as Parameters<typeof saveOnboardingDraft>[0]);

  const rawStored = map.get("galx_onboarding_draft_v1") ?? "";
  assert.ok(!rawStored.includes("super-secret-password"));
  const loaded = loadOnboardingDraft();
  assert.equal(loaded?.step, 2);
  assert.equal(loaded?.handle, "brand-co");
  clearOnboardingDraft();
  assert.equal(loadOnboardingDraft(), null);
});

test("onboarding components preserve draft resume, auto-slug, dynamic currency preview, and warning visibility", async () => {
  const fs = await import("node:fs");
  const previewSrc = fs.readFileSync(
    new URL("../src/pages/console/OnboardingLivePreview.tsx", import.meta.url),
    "utf8",
  );
  assert.match(previewSrc, /formatCents/);
  assert.match(previewSrc, /currencyMinorExponent/);
  assert.match(previewSrc, /compact\?: boolean/);

  const noStoreSrc = fs.readFileSync(
    new URL("../src/pages/console/NoStoreState.tsx", import.meta.url),
    "utf8",
  );
  assert.match(noStoreSrc, /loadOnboardingDraft/);
  assert.match(noStoreSrc, /Resume Store Setup/);

  const overviewSrc = fs.readFileSync(
    new URL("../src/pages/console/OverviewPage.tsx", import.meta.url),
    "utf8",
  );
  const warnIdx = overviewSrc.indexOf("const warningBanner = onboardingWarning");
  const noStoreIdx = overviewSrc.indexOf("if (!activeStore)");
  assert.ok(warnIdx !== -1 && noStoreIdx !== -1 && warnIdx < noStoreIdx);
  assert.match(overviewSrc, /consoleBillingSection\("payouts"\)/);

  const authSrc = fs.readFileSync(
    new URL("../src/pages/console/ConsoleAuthPage.tsx", import.meta.url),
    "utf8",
  );
  assert.match(authSrc, /!next\.slugTouched/);
  assert.match(authSrc, /extractSignupAttribution/);
});

test("extractSignupAttribution and OnboardingDraft persist ref and utm_* attribution cleanly", () => {
  const map = new Map<string, string>();
  Object.defineProperty(globalThis, "sessionStorage", {
    value: {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => map.set(k, String(v)),
      removeItem: (k: string) => map.delete(k),
    },
    configurable: true,
    writable: true,
  });

  const empty = extractSignupAttribution(new URLSearchParams("tab=signup&archetype=business"));
  assert.equal(empty, undefined);

  const extracted = extractSignupAttribution(
    new URLSearchParams(
      "tab=signup&ref=seattle-craft-2026&utm_source=organizer&utm_medium=flyer&utm_campaign=holiday_2026&inspiredBy=kanso-roast",
    ),
  );
  assert.deepEqual(extracted, {
    ref_code: "seattle-craft-2026",
    utm_source: "organizer",
    utm_medium: "flyer",
    utm_campaign: "holiday_2026",
    inspired_by: "kanso-roast",
  });

  const merged = mergeSignupAttribution(
    { ref_code: "new-ref" },
    extracted,
  );
  assert.equal(merged?.ref_code, "new-ref");
  assert.equal(merged?.utm_campaign, "holiday_2026");

  saveOnboardingDraft({
    step: 2,
    email: "maker@example.com",
    displayName: "Maker",
    businessName: "Maker Co",
    handle: "maker-co",
    archetype: "business",
    themeId: "mercantile-vitrine",
    currency: "USD",
    attribution: merged,
  });
  const loaded = loadOnboardingDraft();
  assert.equal(loaded?.attribution?.ref_code, "new-ref");
  assert.equal(loaded?.attribution?.utm_source, "organizer");
  clearOnboardingDraft();
});
