// [LAYER: UI]
import assert from "node:assert/strict";
import test from "node:test";
import { emitCacheInvalidation } from "../src/api/cache-bus.ts";
import { getPublicComplianceState } from "../src/api/compliance.ts";
import { createProduct, createStaffUser, opsFetch } from "../src/api/console.ts";
import { ApiError, apiFetch } from "../src/api/http.ts";
import { getPublicMediaCatalog, invalidateMediaCache } from "../src/api/media.ts";
import { normalizeOpsOverviewSnapshot } from "../src/api/product-normalizer.ts";
import {
  getProductRecommendations,
  getPublicOrderStatus,
  lookupOrderTracking,
  reorderIntoCart,
} from "../src/api/storefront.ts";
import { saveConsolePortalToken, saveStorefrontCartId } from "../src/lib/storage.ts";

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
      dispatchEvent() {},
    },
    configurable: true,
    writable: true,
  });
  return { local, session };
}

test("Cycle 3: order tracking and reorder use order_token, and recommendations unwrap items envelope", async () => {
  installMockBrowserEnv();
  const calls: Array<{ url: string; method: string; body?: string; headers: Headers }> = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    const method = (init?.method ?? "GET").toUpperCase();
    const body = typeof init?.body === "string" ? init.body : undefined;
    const headers = new Headers(init?.headers);
    calls.push({ url, method, body, headers });
    if (url.includes("/recommendations")) {
      return new Response(
        JSON.stringify({
          items: [
            {
              product_id: "prod_rec_1",
              sku: "REC-1",
              title: "Recommended Item",
              summary: "Great pairing",
              category: "Audio",
              price_cents: 1900,
              currency: "USD",
              status: "published",
              media: [],
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    return new Response(JSON.stringify({ order_id: "ord_1", status: "shipped", items: [] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;

  try {
    await lookupOrderTracking("acme", "ord_1", { email: "buyer@example.com", order_token: "otk_123" });
    await getPublicOrderStatus("acme", "ord_1", "otk_456");
    await reorderIntoCart("acme", "ord_1", { email: "buyer@example.com", order_token: "otk_789" });
    const recs = await getProductRecommendations("acme", "prod_main");

    assert.equal(calls[0].url.includes("order_token=otk_123"), true);
    assert.equal(calls[0].url.includes("?token=") || calls[0].url.includes("&token="), false);
    assert.equal(calls[1].url.includes("order_token=otk_456"), true);
    assert.deepEqual(JSON.parse(calls[2].body || "{}"), {
      email: "buyer@example.com",
      order_token: "otk_789",
    });
    assert.equal(recs.length, 1);
    assert.equal(recs[0].product_id, "prod_rec_1");
    assert.equal(recs[0].price_cents, 1900);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("Cycle 3: createStaffUser sends display_name+staff kind, createProduct forwards compare_at_price_cents, and apiFetch surfaces string error", async () => {
  installMockBrowserEnv();
  saveConsolePortalToken("acme", "cadm_portal_tok_1");
  const calls: Array<{ url: string; body?: string; headers: Headers }> = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    const body = typeof init?.body === "string" ? init.body : undefined;
    const headers = new Headers(init?.headers);
    calls.push({ url, body, headers });
    if (url.includes("/fail-str")) {
      return new Response(JSON.stringify({ error: "Upstream policy rejected SKU" }), {
        status: 422,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response(
      JSON.stringify({
        product_id: "prod_new_1",
        sku: "SKU-1",
        title: "Studio Pack",
        summary: "Summary",
        category: "Gear",
        price_cents: 4500,
        compare_at_price_cents: 5900,
        currency: "USD",
        status: "draft",
        media: [],
      }),
      { status: 201, headers: { "content-type": "application/json" } },
    );
  }) as typeof fetch;

  try {
    await createStaffUser("acme", {
      email: "ops@acme.example",
      name: "Jordan Ops",
      password: "StrongPassword!1",
      role: "ops_admin",
    });
    assert.deepEqual(JSON.parse(calls[0].body || "{}"), {
      email: "ops@acme.example",
      display_name: "Jordan Ops",
      password: "StrongPassword!1",
      role: "ops_admin",
      account_kind: "staff",
    });
    assert.equal(calls[0].headers.get("x-portal-token"), "cadm_portal_tok_1");

    await createProduct("acme", {
      sku: "SKU-1",
      title: "Studio Pack",
      summary: "Summary",
      category: "Gear",
      price_cents: 4500,
      compare_at_price_cents: 5900,
    });
    const prodBody = JSON.parse(calls[1].body || "{}");
    assert.equal(prodBody.compare_at_price_cents, 5900);

    const direct = await opsFetch<{ ok?: boolean }>("acme", "/ops/overview");
    assert.ok(direct);

    await assert.rejects(
      () => apiFetch("/fail-str", { requireAuth: false }),
      (err: unknown) =>
        err instanceof ApiError &&
        err.status === 422 &&
        err.message === "Upstream policy rejected SKU",
    );
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("Cycle 3: normalizeOpsOverviewSnapshot defaults missing supplier status, and media/compliance isolate x-cart-token + epoch", async () => {
  installMockBrowserEnv();
  const snap = normalizeOpsOverviewSnapshot(
    {
      site_slug: "acme",
      products: [],
      orders: [],
      customers: [],
      inventory: [],
      suppliers: [{ supplier_id: "sup_1", name: "Core Studio", contact_email: "sup@acme.example" }] as never,
      tickets: [],
      returns: [],
      refunds: [],
    },
    "acme",
  );
  assert.equal(snap.suppliers?.[0]?.status, "active");

  let fetchCount = 0;
  let resolveSlowMedia!: (resp: Response) => void;
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input.toString();
    fetchCount += 1;
    if (url.includes("/digital/media/catalog") && fetchCount === 1) {
      return await new Promise<Response>((resolve) => {
        resolveSlowMedia = resolve;
      });
    }
    return new Response(
      JSON.stringify({
        media: [{ mediaId: `m_${fetchCount}` }],
        progress: [],
        compliance: { status: "ok", callCount: fetchCount },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }) as typeof fetch;

  try {
    invalidateMediaCache("acme");
    saveStorefrontCartId("acme", "cart_viewer_a");
    const slowPromise = getPublicMediaCatalog("acme");
    // Invalidate while request 1 is still in flight so slow result must NOT poison cache
    invalidateMediaCache("acme");
    resolveSlowMedia(
      new Response(JSON.stringify({ media: [{ mediaId: "stale_m" }], progress: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    const slowRes = await slowPromise;
    assert.equal(slowRes.media[0].mediaId, "stale_m");

    const freshRes = await getPublicMediaCatalog("acme");
    assert.equal(freshRes.media[0].mediaId, "m_2");

    // Switching x-cart-token uses a distinct compliance cache entry; session invalidation clears it
    await getPublicComplianceState("acme");
    saveStorefrontCartId("acme", "cart_viewer_b");
    const fetchesBeforeSwitch = fetchCount;
    await getPublicComplianceState("acme");
    assert.equal(fetchCount, fetchesBeforeSwitch + 1);

    emitCacheInvalidation("session");
    await getPublicComplianceState("acme");
    assert.equal(fetchCount, fetchesBeforeSwitch + 2);
  } finally {
    globalThis.fetch = origFetch;
  }
});
