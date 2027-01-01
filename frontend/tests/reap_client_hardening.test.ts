// [LAYER: UI]
import test from "node:test";
import assert from "node:assert/strict";

import { ClientCartKernel, deriveCheckoutIdempotencyKey } from "../src/lib/cartKernel.ts";
import {
  detectDeviceProfile,
  resetDeviceProfileForTests,
  setDeviceProfileForTests,
  shouldPrefetchRouteChunks,
} from "../src/lib/device-profile.ts";
import { formatLocalTimeLabel, isValidIanaTimeZone } from "../src/lib/local-pickup-slots.ts";
import {
  DEFAULT_SETTINGS,
  loadSettings,
  resetSettingsMemoryCacheForTests,
  saveSettings,
} from "../src/lib/storage.ts";
import {
  clearSwrCache,
  fetchSwr,
  getSwrRamCacheSize,
  invalidateSwrPrefix,
  shedSwrRamForBackground,
} from "../src/lib/swr-cache.ts";
import { apiFetch, clearInflightGets, getEtagCacheSize, shedHttpCachesForBackground } from "../src/api/http.ts";
import type { Cart, CartRevalidationReport } from "../src/types/meow96.ts";

function installMockStorage(): () => void {
  const lsData = new Map<string, string>();
  const ssData = new Map<string, string>();
  const makeStorage = (map: Map<string, string>): Storage => ({
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(k: string) {
      return map.has(k) ? map.get(k)! : null;
    },
    key(idx: number) {
      return Array.from(map.keys())[idx] ?? null;
    },
    removeItem(k: string) {
      map.delete(k);
    },
    setItem(k: string, v: string) {
      map.set(k, String(v));
    },
  });
  const origLs = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const origSs = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  Object.defineProperty(globalThis, "localStorage", { value: makeStorage(lsData), configurable: true });
  Object.defineProperty(globalThis, "sessionStorage", { value: makeStorage(ssData), configurable: true });
  return () => {
    if (origLs) Object.defineProperty(globalThis, "localStorage", origLs);
    if (origSs) Object.defineProperty(globalThis, "sessionStorage", origSs);
  };
}

function makeCart(version: number, productId?: string): Cart {
  return {
    cart_id: "crt_1",
    tenant_id: "ten_1",
    owner_scope: "guest:1",
    is_guest: true,
    currency: "USD",
    version,
    items: productId
      ? [
          {
            product_id: productId,
            variant_id: "var_A",
            sku: "SKU-1",
            title: "Item",
            quantity: 1,
            unit_price_minor: 2500,
            is_digital: false,
            offer_fingerprint: "fp_1",
          },
        ]
      : [],
    promo_codes: [],
    subtotal_minor: productId ? 2500 : 0,
    item_count: productId ? 1 : 0,
    status: "active",
  };
}

test("REAP Client: deriveCheckoutIdempotencyKey produces distinct 64-bit hashes for same-length carts", () => {
  const keyA = deriveCheckoutIdempotencyKey(makeCart(3, "prod_AAA"), "stripe");
  const keyB = deriveCheckoutIdempotencyKey(makeCart(3, "prod_BBB"), "stripe");
  const keyA2 = deriveCheckoutIdempotencyKey(makeCart(3, "prod_AAA"), "stripe");
  assert.notEqual(keyA, keyB, "same-length distinct carts MUST NOT share an idempotency key");
  assert.equal(keyA, keyA2, "identical carts must derive deterministic keys");
});

test("REAP Client: ClientCartKernel serializes concurrent addItem mutations FIFO without self-conflict", async () => {
  let version = 1;
  let activeMutations = 0;
  let maxConcurrent = 0;
  const seenExpectedVersions: number[] = [];

  const kernel = new ClientCartKernel({
    async fetchCart() {
      return makeCart(version);
    },
    async mutateAddItem(input) {
      activeMutations += 1;
      maxConcurrent = Math.max(maxConcurrent, activeMutations);
      seenExpectedVersions.push(input.expected_version);
      await new Promise((r) => setTimeout(r, 5));
      version += 1;
      activeMutations -= 1;
      return {
        status: 200,
        cart: makeCart(version),
      };
    },
    async revalidate(): Promise<CartRevalidationReport> {
      return {
        overall_valid: true,
        lines: [],
        updated_subtotal_minor: 0,
      };
    },
  });

  await Promise.all([
    kernel.addItem("p1", null, 1),
    kernel.addItem("p2", null, 1),
    kernel.addItem("p3", null, 1),
  ]);
  assert.equal(maxConcurrent, 1, "concurrent addItem calls must execute strictly sequentially");
  assert.deepEqual(seenExpectedVersions, [1, 2, 3]);
  assert.equal(kernel.casResyncCount, 0);
});

test("REAP Client: loadSettings warm memo executes strictly 0 JSON.parse calls", () => {
  const restore = installMockStorage();
  const origParse = JSON.parse;
  try {
    resetSettingsMemoryCacheForTests();
    saveSettings({ ...DEFAULT_SETTINGS, tenantId: "ten_fast", activeStoreSlug: "alpha" });
    let parseCalls = 0;
    JSON.parse = ((...args: Parameters<typeof JSON.parse>) => {
      parseCalls += 1;
      return origParse(...args);
    }) as typeof JSON.parse;

    for (let i = 0; i < 50; i += 1) {
      const s = loadSettings();
      assert.equal(s.tenantId, "ten_fast");
    }
    assert.equal(parseCalls, 0, "warm loadSettings() must invoke JSON.parse 0 times");
  } finally {
    JSON.parse = origParse;
    resetSettingsMemoryCacheForTests();
    restore();
  }
});

test("REAP Client: detectDeviceProfile classifies micro, constrained, and standard tiers", () => {
  resetDeviceProfileForTests();
  const micro = detectDeviceProfile({ deviceMemory: 2, hardwareConcurrency: 4 });
  assert.equal(micro.tier, "micro");
  assert.equal(micro.limits.enableAmbientAnimations, false);
  assert.equal(micro.limits.defaultTablePageSize, 15);

  const saveDataMicro = detectDeviceProfile({ deviceMemory: 16, hardwareConcurrency: 8, saveData: true });
  assert.equal(saveDataMicro.tier, "micro");

  const constrained = detectDeviceProfile({ deviceMemory: 4, hardwareConcurrency: 4 });
  assert.equal(constrained.tier, "constrained");
  assert.equal(constrained.limits.etagCacheMax, 64);

  const standard = detectDeviceProfile({ deviceMemory: 16, hardwareConcurrency: 8, saveData: false });
  assert.equal(standard.tier, "standard");
  assert.equal(standard.limits.enableAmbientAnimations, true);
});

test("REAP Client: cached IANA timezone validator and Intl time formatter stay deterministic", () => {
  assert.equal(isValidIanaTimeZone("America/New_York"), true);
  assert.equal(isValidIanaTimeZone("America/New_York"), true);
  assert.equal(isValidIanaTimeZone("Not/A_Real_Zone"), false);
  const label1 = formatLocalTimeLabel(new Date("2026-06-15T16:30:00Z"), "UTC", "en-US");
  const label2 = formatLocalTimeLabel(new Date("2026-06-15T16:30:00Z"), "UTC", "en-US");
  assert.equal(label1, label2);
  assert.ok(label1.includes("4:30"));
});

test("REAP Client: apiFetch aborts superseded inflight GET on same-scope mutation", async () => {
  clearInflightGets();
  const origFetch = globalThis.fetch;
  let getSignal: AbortSignal | undefined;
  let signalGetEntered!: () => void;
  const getEntered = new Promise<void>((r) => (signalGetEntered = r));

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if ((init?.method ?? "GET").toUpperCase() === "GET") {
      getSignal = init?.signal ?? undefined;
      signalGetEntered();
      return await new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(init.signal?.reason ?? new DOMException("Aborted", "AbortError")),
        );
      });
    }
    return Response.json({ updated: true, url }, { status: 200 });
  }) as typeof fetch;

  try {
    const pendingGet = apiFetch("/v1/cms/sites/alpha/ops/catalog", {
      method: "GET",
      requireAuth: false,
      settings: { apiBaseUrl: "https://api.test", bearerToken: "" },
    });
    await getEntered;

    const mut = await apiFetch<{ updated: boolean }>("/v1/cms/sites/alpha/ops/catalog", {
      method: "POST",
      requireAuth: false,
      body: JSON.stringify({ title: "New" }),
      settings: { apiBaseUrl: "https://api.test", bearerToken: "" },
    });
    assert.equal(mut.updated, true);
    assert.equal(getSignal?.aborted, true, "same-resource mutation must abort superseded inflight GET");
    await assert.rejects(pendingGet);
  } finally {
    globalThis.fetch = origFetch;
    clearInflightGets();
  }
});

test("REAP Client: mutation does NOT abort unrelated concurrent storefront GETs (e.g. Stripe config)", async () => {
  clearInflightGets();
  const origFetch = globalThis.fetch;
  let releaseConfigGet!: () => void;
  let configEntered!: () => void;
  const configStarted = new Promise<void>((r) => (configEntered = r));
  const configGate = new Promise<void>((r) => (releaseConfigGet = r));
  let configSignal: AbortSignal | undefined;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if ((init?.method ?? "GET").toUpperCase() === "GET") {
      configSignal = init?.signal ?? undefined;
      configEntered();
      await configGate;
      return Response.json({ publishable_key: "pk_test_123" }, { status: 200 });
    }
    return Response.json({ valid: true, url }, { status: 200 });
  }) as typeof fetch;

  try {
    const cfgPromise = apiFetch<{ publishable_key: string }>(
      "/v1/cms/sites/alpha/ops/payments/stripe-public-config",
      {
        method: "GET",
        requireAuth: false,
        settings: { apiBaseUrl: "https://api.test", bearerToken: "" },
      },
    );
    await configStarted;

    // Unrelated promo validation POST on same site must NOT abort Stripe config GET!
    const promoRes = await apiFetch<{ valid: boolean }>("/v1/cms/sites/alpha/ops/promotions/validate", {
      method: "POST",
      requireAuth: false,
      body: JSON.stringify({ code: "SAVE10" }),
      settings: { apiBaseUrl: "https://api.test", bearerToken: "" },
    });
    assert.equal(promoRes.valid, true);
    assert.equal(configSignal?.aborted, false, "unrelated Stripe config GET must stay alive");

    releaseConfigGet();
    const cfg = await cfgPromise;
    assert.equal(cfg.publishable_key, "pk_test_123");
  } finally {
    globalThis.fetch = origFetch;
    clearInflightGets();
  }
});

test("REAP Client: background OOM shedding, adaptive prefetch gating, and SWR cross-tab invalidation", async () => {
  const restore = installMockStorage();
  const origFetch = globalThis.fetch;
  try {
    clearSwrCache(false);
    // 1. Adaptive prefetch is strictly disabled on micro & constrained tiers, enabled on standard.
    setDeviceProfileForTests(detectDeviceProfile({ deviceMemory: 2, hardwareConcurrency: 2 }));
    assert.equal(shouldPrefetchRouteChunks(), false);
    setDeviceProfileForTests(detectDeviceProfile({ deviceMemory: 4, hardwareConcurrency: 4 }));
    assert.equal(shouldPrefetchRouteChunks(), false);
    setDeviceProfileForTests(detectDeviceProfile({ deviceMemory: 16, hardwareConcurrency: 8, saveData: false }));
    assert.equal(shouldPrefetchRouteChunks(), true);

    // 2. Populate SWR RAM + HTTP ETag cache, then shed under micro tier -> 0 RAM entries retained.
    for (let i = 0; i < 12; i += 1) {
      await fetchSwr(`t:ten_1:item:${i}`, async () => ({ id: i }), { persistSession: false });
    }
    assert.equal(getSwrRamCacheSize(), 12);

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "content-type": "application/json", etag: 'W/"e1"' },
      })) as typeof fetch;
    await apiFetch("/v1/cms/sites/alpha/ops/catalog", {
      method: "GET",
      requireAuth: false,
      settings: { apiBaseUrl: "https://api.test", bearerToken: "" },
    });
    assert.ok(getEtagCacheSize() >= 1);

    setDeviceProfileForTests(detectDeviceProfile({ deviceMemory: 2, hardwareConcurrency: 2 }));
    const shedSwr = shedSwrRamForBackground();
    const shedHttp = shedHttpCachesForBackground();
    assert.equal(shedSwr, 12);
    assert.equal(getSwrRamCacheSize(), 0, "micro tier must shed 100% of SWR RAM on background");
    assert.ok(shedHttp >= 1);
    assert.equal(getEtagCacheSize(), 0, "micro tier must shed 100% of ETag RAM on background");

    // 3. Cross-tab SWR prefix invalidation removes matching entries cleanly without hanging Node.
    setDeviceProfileForTests(detectDeviceProfile({ deviceMemory: 16, hardwareConcurrency: 8 }));
    await fetchSwr("t:ten_1:orders:list", async () => [1, 2], { persistSession: false });
    await fetchSwr("t:ten_2:orders:list", async () => [3], { persistSession: false });
    invalidateSwrPrefix("t:ten_1:");
    assert.equal(getSwrRamCacheSize(), 1, "only matching tenant prefix must be invalidated");
  } finally {
    globalThis.fetch = origFetch;
    clearSwrCache(false);
    resetDeviceProfileForTests();
    restore();
  }
});
