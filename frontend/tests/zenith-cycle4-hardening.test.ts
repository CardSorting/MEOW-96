// [LAYER: UI]
import assert from "node:assert/strict";
import test from "node:test";
import { loginPlatformAccount, logoutPlatformAccount } from "../src/api/auth.ts";
import { emitCacheInvalidation } from "../src/api/cache-bus.ts";
import { updateProductDraft } from "../src/api/console.ts";
import { invalidateThemesCache, listThemes } from "../src/api/console-themes.ts";
import { fetchEbookFileBlobUrl } from "../src/api/ebooks.ts";
import { normalizeCmsProduct } from "../src/api/product-normalizer.ts";
import { clearSavedPromo, loadSavedPromo, savePromo } from "../src/lib/checkout-storage.ts";
import { loadTenantDmMessages, saveTenantDmMessages } from "../src/lib/creator-commerce.ts";
import {
  clearStorefrontViewerStorage,
  saveConsolePortalToken,
  saveStorefrontCartId,
  saveStorefrontToken,
} from "../src/lib/storage.ts";
import {
  clearStripeInstancesCache,
  loadStripeJs,
  type StripeInstance,
} from "../src/lib/stripe-checkout.ts";
import {
  BoundedTtlCache,
  DocumentScriptLoader,
  SingleFlightSlot,
} from "../src/lib/bounded-cache.ts";
import {
  loadTagAffinity,
  recordTagAffinity,
  resetTagAffinityCache,
} from "../src/pages/discover/discoverStorage.ts";

function installMockBrowserEnv() {
  const local = new Map<string, string>();
  const session = new Map<string, string>();
  const wrap = (m: Map<string, string>) => ({
    get length() {
      return m.size;
    },
    key(i: number) {
      return Array.from(m.keys())[i] ?? null;
    },
    getItem(k: string) {
      return m.get(k) ?? null;
    },
    setItem(k: string, v: string) {
      m.set(k, String(v));
    },
    removeItem(k: string) {
      m.delete(k);
    },
    clear() {
      m.clear();
    },
  });
  Object.defineProperty(globalThis, "localStorage", {
    value: wrap(local),
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, "sessionStorage", {
    value: wrap(session),
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, "window", {
    value: {
      location: { origin: "https://shop.galx.ai", pathname: "/store/acme" },
      localStorage: globalThis.localStorage,
      sessionStorage: globalThis.sessionStorage,
      dispatchEvent() {
        return true;
      },
    },
    configurable: true,
    writable: true,
  });
  return { local, session };
}

test("Cycle 4: clearStorefrontViewerStorage scopes cleanup and logout serializes concurrent login", async () => {
  const { local, session } = installMockBrowserEnv();

  saveStorefrontToken("acme", "sf_tok_acme");
  saveStorefrontCartId("acme", "cart_acme_1");
  session.set("galx:creator:acme:v_1:dm-messages", "[]");
  session.set("galx_promo:acme", JSON.stringify({ code: "SAVE10", discount_cents: 100 }));
  local.set("galx_media_viewer:acme", "viewer_acme");
  local.set("galx_promo:beta", JSON.stringify({ code: "BETA", discount_cents: 50 }));
  local.set("galx_unrelated_pref", "keep-me");

  clearStorefrontViewerStorage("acme");

  assert.equal(session.has("galx_storefront_token:acme"), false);
  assert.equal(local.has("galx_storefront_cart_id:acme"), false);
  assert.equal(session.has("galx:creator:acme:v_1:dm-messages"), false);
  assert.equal(session.has("galx_promo:acme"), false);
  assert.equal(local.has("galx_media_viewer:acme"), false);
  assert.equal(local.get("galx_promo:beta") !== undefined, true);
  assert.equal(local.get("galx_unrelated_pref"), "keep-me");

  clearStorefrontViewerStorage();
  assert.equal(local.has("galx_promo:beta"), false);
  assert.equal(local.get("galx_unrelated_pref"), "keep-me");

  // Concurrent login must await pending logout before hitting /v1/auth/login
  const events: string[] = [];
  let resolveLogout!: (r: Response) => void;
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input.toString();
    events.push(url);
    if (url.endsWith("/v1/auth/logout")) {
      return await new Promise<Response>((resolve) => {
        resolveLogout = resolve;
      });
    }
    return new Response(
      JSON.stringify({
        bearer_token: "plat_tok_next",
        principal: { account_id: "acc_1", tenant_id: "t_1" },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }) as typeof fetch;

  try {
    const logoutPromise = logoutPlatformAccount({ apiBaseUrl: "", bearerToken: "plat_tok_old" });
    const loginPromise = loginPlatformAccount({ email: "a@b.test", password: "pw" }, { apiBaseUrl: "", bearerToken: "" });
    await Promise.resolve();
    await Promise.resolve();
    assert.deepEqual(events, ["/v1/auth/logout"]);

    resolveLogout(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    await Promise.all([logoutPromise, loginPromise]);
    assert.deepEqual(events, ["/v1/auth/logout", "/v1/auth/login"]);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("Cycle 4: product-normalizer preserves attributes, updateProductDraft forwards attributes+seo_title, and console-themes invalidates cleanly", async () => {
  installMockBrowserEnv();
  saveConsolePortalToken("acme", "cadm_tok_c4");

  const normalizedDraft = normalizeCmsProduct(
    {
      product_id: "prod_1",
      site_slug: "acme",
      sku: "TI-01",
      category: "Hardware",
      price_cents: 4200,
      draft_content: {
        title: "Titanium Key",
        description_html: "<p>Machined</p>",
        seo_description: "Precision key",
        media: [],
        attributes: [{ code: "material", value: "titanium" }],
      },
    },
    "acme",
    false,
  );
  assert.deepEqual(normalizedDraft.attributes, [{ code: "material", value: "titanium" }]);

  const calls: Array<{ url: string; body?: string }> = [];
  let themeFetchCount = 0;
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    const body = typeof init?.body === "string" ? init.body : undefined;
    calls.push({ url, body });
    if (url.includes("/v1/cms/themes")) {
      themeFetchCount += 1;
      return new Response(JSON.stringify({ themes: [{ theme_id: `t_${themeFetchCount}` }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response(
      JSON.stringify({
        product_id: "prod_1",
        site_slug: "acme",
        sku: "TI-01",
        title: "Titanium Key v2",
        summary: "Updated",
        category: "Hardware",
        price_cents: 4500,
        attributes: [{ code: "material", value: "grade-5 titanium" }],
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }) as typeof fetch;

  try {
    const updated = await updateProductDraft("acme", {
      product_id: "prod_1",
      expected_version: 2,
      title: "Titanium Key v2",
      summary: "Updated",
      seo_title: "Buy Titanium Key v2",
      attributes: [{ code: "material", value: "grade-5 titanium" }],
    });
    const sent = JSON.parse(calls[0].body || "{}");
    assert.equal(sent.content.title, "Titanium Key v2");
    assert.equal(sent.content.seo_title, "Buy Titanium Key v2");
    assert.deepEqual(sent.content.attributes, [{ code: "material", value: "grade-5 titanium" }]);
    assert.deepEqual(updated.attributes, [{ code: "material", value: "grade-5 titanium" }]);

    invalidateThemesCache();
    await listThemes();
    await listThemes();
    assert.equal(themeFetchCount, 1);

    invalidateThemesCache();
    await listThemes();
    assert.equal(themeFetchCount, 2);

    emitCacheInvalidation("session");
    await listThemes();
    assert.equal(themeFetchCount, 3);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("Cycle 4: checkout-storage promo lifecycle, viewer-scoped DM sessionStorage isolation + secret stripping, and eBook PDF/EPUB sniff", async () => {
  const { local, session } = installMockBrowserEnv();

  // 1. Checkout promo lifecycle
  savePromo("acme", { code: "vip20", discount_cents: 500 }, "cart_42");
  assert.deepEqual(loadSavedPromo("acme", "cart_42"), { code: "VIP20", discount_cents: 500 });
  clearSavedPromo("acme", "cart_42");
  assert.equal(loadSavedPromo("acme", "cart_42"), null);

  // 2. Creator DM messages: sessionStorage only, legacy localStorage cleaned, secrets omitted, viewer scopes isolated
  local.set("galx:creator:acme:dm-messages", "stale-local");
  saveTenantDmMessages(
    "acme",
    [
      {
        id: "dm_1",
        threadId: "thr_1",
        senderRole: "merchant",
        senderName: "Creator",
        body: "Locked bundle",
        priceCents: 999,
        unlockableUrl: "https://secret.example/private.zip",
        unlockableNote: "secret-code-xyz",
        createdAt: "2026-11-22T00:00:00Z",
      },
    ],
    "v_userA",
  );
  assert.equal(local.has("galx:creator:acme:dm-messages"), false);
  assert.equal(session.has("galx:creator:acme:v_userA:dm-messages"), true);

  const loadedA = loadTenantDmMessages("acme", "v_userA");
  assert.equal(loadedA.length, 1);
  assert.equal(loadedA[0].unlockableUrl, undefined);
  assert.equal(loadedA[0].unlockableNote, undefined);
  assert.equal(loadTenantDmMessages("acme", "v_userB").length, 0);
  assert.equal(loadTenantDmMessages("acme", "merchant").length, 0);

  // 3. eBook magic-byte sniff: PDF (%PDF-), EPUB (PK\x03\x04), reject HTML
  const createdBlobs: Blob[] = [];
  const origFetch = globalThis.fetch;
  const origCreateUrl = URL.createObjectURL;
  let nextMode: "pdf" | "epub" | "html" = "pdf";
  URL.createObjectURL = ((obj: Blob) => {
    createdBlobs.push(obj);
    return `blob:mock/${createdBlobs.length}`;
  }) as typeof URL.createObjectURL;
  globalThis.fetch = (async () => {
    if (nextMode === "pdf") {
      return new Response(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]), {
        status: 200,
      });
    }
    if (nextMode === "epub") {
      return new Response(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]), { status: 200 });
    }
    return new Response("<html>error</html>", { status: 200 });
  }) as typeof fetch;

  try {
    nextMode = "pdf";
    const pdfUrl = await fetchEbookFileBlobUrl("acme", "eb_1");
    assert.equal(pdfUrl, "blob:mock/1");
    assert.equal(createdBlobs[0].type, "application/pdf");

    nextMode = "epub";
    const epubUrl = await fetchEbookFileBlobUrl("acme", "eb_2");
    assert.equal(epubUrl, "blob:mock/2");
    assert.equal(createdBlobs[1].type, "application/epub+zip");

    nextMode = "html";
    await assert.rejects(() => fetchEbookFileBlobUrl("acme", "eb_3"), /Invalid eBook payload/);
  } finally {
    globalThis.fetch = origFetch;
    URL.createObjectURL = origCreateUrl;
  }
});

test("Bounded Stripe instances cache evicts FIFO past 32 keys and clears cleanly", async () => {
  const constructed: string[] = [];
  const origWindow = (globalThis as { window?: unknown }).window;
  const origDocument = (globalThis as { document?: unknown }).document;
  Object.defineProperty(globalThis, "document", {
    value: {},
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, "window", {
    value: {
      Stripe: (pk: string): StripeInstance => {
        constructed.push(pk);
        return {
          elements: () => ({ create: () => ({ mount() {}, unmount() {}, destroy() {}, on() {} }) }),
          confirmCardPayment: async () => ({}),
        };
      },
    },
    configurable: true,
    writable: true,
  });

  try {
    clearStripeInstancesCache();
    for (let i = 0; i < 35; i++) {
      const inst = await loadStripeJs(`pk_test_bounded_${i}`);
      assert.ok(inst);
    }
    assert.equal(constructed.length, 35);

    // Exact 32-entry boundary: #3..#34 remain cached, #0..#2 were evicted FIFO
    await loadStripeJs("pk_test_bounded_3");
    await loadStripeJs("pk_test_bounded_34");
    assert.equal(constructed.length, 35);

    // Evicted keys (#2 and #0) must trigger reconstruction
    await loadStripeJs("pk_test_bounded_2");
    assert.equal(constructed.length, 36);
    await loadStripeJs("pk_test_bounded_0");
    assert.equal(constructed.length, 37);

    clearStripeInstancesCache();
    await loadStripeJs("pk_test_bounded_34");
    assert.equal(constructed.length, 38);
  } finally {
    clearStripeInstancesCache();
    Object.defineProperty(globalThis, "window", {
      value: origWindow,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, "document", {
      value: origDocument,
      configurable: true,
      writable: true,
    });
  }
});

test("BoundedTtlCache enforces epoch-guarded writeback, mid-flight invalidation isolation, FIFO/deadline/saturation caps, and DocumentScriptLoader isolation", async () => {
  // 1. Epoch-guarded getOrLoad + mid-flight delete() prevents BOTH stale writeback AND stale coalescing
  const cache = new BoundedTtlCache<string>({ maxEntries: 2, ttlMs: 60_000, browserOnly: false });
  let resolveSlow!: (v: string) => void;
  const slowLoad = cache.getOrLoad(
    "k1",
    "slowLoad",
    () =>
      new Promise<string>((resolve) => {
        resolveSlow = resolve;
      }),
  );
  cache.delete("k1");
  // Caller arriving after delete("k1") MUST start a fresh request, NOT coalesce onto stale slowLoad
  const freshLoad = cache.getOrLoad("k1", "freshLoad", async () => "fresh-value");
  assert.equal(await freshLoad, "fresh-value");
  resolveSlow("stale-value");
  assert.equal(await slowLoad, "stale-value");
  assert.equal(cache.get("k1"), "fresh-value");

  // 1b. deletePrefix also evicts matching in-flight entries so subsequent callers fetch fresh data
  let resolveCartSlow!: (v: string) => void;
  const slowCart = cache.getOrLoad(
    "acme::cart1",
    "slowCart",
    () =>
      new Promise<string>((resolve) => {
        resolveCartSlow = resolve;
      }),
  );
  cache.deletePrefix("acme::");
  const freshCart = cache.getOrLoad("acme::cart1", "freshCart", async () => "cart-v2");
  assert.equal(await freshCart, "cart-v2");
  resolveCartSlow("cart-v1");
  assert.equal(await slowCart, "cart-v1");
  assert.equal(cache.get("acme::cart1"), "cart-v2");
  cache.clear();

  // 2. Expired-first sweep preserves live entry; live FIFO eviction caps at maxEntries
  cache.set("expired", "old", 0);
  cache.set("live", "fresh", 60_000);
  cache.set("newest", "value", 60_000);
  assert.equal(cache.size, 2);
  assert.equal(cache.get("live"), "fresh");
  assert.equal(cache.get("newest"), "value");
  assert.equal(cache.get("expired"), undefined);

  cache.set("third", "v3", 60_000);
  assert.equal(cache.size, 2);
  assert.equal(cache.get("live"), undefined);
  assert.equal(cache.get("newest"), "value");
  assert.equal(cache.get("third"), "v3");

  // 2b. maxInflight saturation bypasses coalescing safely + deadlineMs rejects stalled requests
  const tightCache = new BoundedTtlCache<string>({
    maxEntries: 4,
    ttlMs: 60_000,
    maxInflight: 1,
    deadlineMs: 25,
    browserOnly: false,
  });
  let resolveHeld!: (v: string) => void;
  const held = tightCache.coalesce(
    "held",
    "heldOp",
    () =>
      new Promise<string>((resolve) => {
        resolveHeld = resolve;
      }),
  );
  // Second distinct key bypasses inflight map because maxInflight=1 is saturated
  assert.equal(await tightCache.coalesce("overflow", "overflowOp", async () => "ok"), "ok");
  await assert.rejects(() => held, /heldOp timed out after 25ms/);
  resolveHeld("late");

  // 3. SingleFlightSlot serialization + clean rejection handling (no UnhandledPromiseRejection)
  const slot = new SingleFlightSlot<void>();
  let releaseOp!: () => void;
  const op = slot.track(
    new Promise<void>((resolve) => {
      releaseOp = resolve;
    }),
  );
  let resumed = false;
  const waiter = slot.awaitPending().then(() => {
    resumed = true;
  });
  await Promise.resolve();
  assert.equal(resumed, false);
  releaseOp();
  await op;
  await waiter;
  assert.equal(resumed, true);

  const failingOp = slot.track(Promise.reject(new Error("logout-503")));
  await assert.rejects(() => failingOp, /logout-503/);
  await slot.awaitPending();

  // 4. DocumentScriptLoader isolates per-Document, evicts rejections AND sync null results
  const loader = new DocumentScriptLoader<string | null>();
  const docA = {} as Document;
  const docB = {} as Document;
  let attemptsA = 0;
  await assert.rejects(
    () =>
      loader.load(docA, async () => {
        attemptsA += 1;
        throw new Error("network glitch");
      }),
    /network glitch/,
  );
  // Sync null resolution must also evict so next call retries
  const nullVal = await loader.load(
    docA,
    () => Promise.resolve(null),
    (v) => v === null,
  );
  assert.equal(nullVal, null);
  const okA = await loader.load(docA, async () => {
    attemptsA += 1;
    return "loaded-A";
  });
  assert.equal(okA, "loaded-A");
  assert.equal(attemptsA, 2);
  const okB = await loader.load(docB, async () => "loaded-B");
  assert.equal(okB, "loaded-B");

  // 5. discoverStorage memo detects external localStorage updates (zero stale drift)
  const { local } = installMockBrowserEnv();
  resetTagAffinityCache();
  recordTagAffinity(["retro", "arcade"], 2);
  assert.equal(loadTagAffinity().retro, 2);
  local.set("galx:discover:tag-affinity", JSON.stringify({ synth: 5 }));
  assert.deepEqual(loadTagAffinity(), { synth: 5 });
  resetTagAffinityCache();
});
