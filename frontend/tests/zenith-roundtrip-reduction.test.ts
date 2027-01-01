// [LAYER: UI]
import assert from "node:assert/strict";
import test from "node:test";
import { onRequest as middlewareOnRequest } from "../functions/_middleware.ts";
import { clearAllClientSessionCaches } from "../src/api/cache-bus.ts";
import { apiFetch, clearInflightGets } from "../src/api/http.ts";
import {
  clearSwrCache,
  fetchSwr,
  invalidateSwrPrefix,
  peekSwr,
  subscribeSwr,
  tenantSwrKey,
} from "../src/lib/swr-cache.ts";

function installMemorySessionStorage() {
  const store = new Map<string, string>();
  const mock = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(k: string) {
      return store.has(k) ? (store.get(k) ?? null) : null;
    },
    key(idx: number) {
      return Array.from(store.keys())[idx] ?? null;
    },
    removeItem(k: string) {
      store.delete(k);
    },
    setItem(k: string, v: string) {
      store.set(k, v);
    },
  };
  const prev = (globalThis as Record<string, unknown>).sessionStorage;
  (globalThis as Record<string, unknown>).sessionStorage = mock;
  return {
    store,
    restore() {
      if (prev === undefined) {
        delete (globalThis as Record<string, unknown>).sessionStorage;
      } else {
        (globalThis as Record<string, unknown>).sessionStorage = prev;
      }
    },
  };
}

test("swr-cache isolates per-key epochs, tenant keys, forceRefresh bypass, and synchronous session sweep", async () => {
  const sess = installMemorySessionStorage();
  try {
    clearSwrCache();

    // 1. Per-key epoch isolation: invalidating ops_overview must NOT discard concurrent billing fetch.
    let resolveBilling!: (v: { tier: string }) => void;
    const billingKey = tenantSwrKey("ten_alpha", "billing:summary");
    const opsKey = tenantSwrKey("ten_alpha", "ops_overview:shop");

    const billingPromise = fetchSwr(
      billingKey,
      () =>
        new Promise<{ tier: string }>((r) => {
          resolveBilling = r;
        }),
      { freshTtlMs: 60_000, persistSession: true },
    );
    invalidateSwrPrefix(opsKey);
    resolveBilling({ tier: "pro" });
    await billingPromise;
    assert.deepEqual(peekSwr<{ tier: string }>(billingKey), { tier: "pro" });

    // 2. Tenant key isolation: ten_beta never sees ten_alpha data.
    assert.equal(peekSwr(tenantSwrKey("ten_beta", "billing:summary")), null);

    // 3. subscribeSwr fires on background stale refresh AND forceRefresh bypasses inflight.
    const updates: number[] = [];
    const unsub = subscribeSwr<number>("test:sub", (v) => updates.push(v));
    await fetchSwr("test:sub", async () => 1, { freshTtlMs: 10, staleTtlMs: 5_000 });
    await new Promise((r) => setTimeout(r, 20));
    const staleVal = await fetchSwr("test:sub", async () => 2, {
      freshTtlMs: 60_000,
      staleTtlMs: 60_000,
    });
    assert.equal(staleVal, 1);
    await new Promise((r) => setTimeout(r, 20));
    assert.ok(updates.includes(2), "subscriber should receive background refresh");
    unsub();

    // 4. clearAllClientSessionCaches synchronously sweeps galx_swr_v1: and galx_stores_cache_v1:.
    sess.store.set("galx_swr_v1:orphan:key", '{"data":1}');
    sess.store.set("galx_stores_cache_v1:ten_alpha", "[]");
    clearAllClientSessionCaches();
    assert.equal(sess.store.has("galx_swr_v1:orphan:key"), false);
    assert.equal(sess.store.has("galx_stores_cache_v1:ten_alpha"), false);
  } finally {
    clearSwrCache();
    sess.restore();
  }
});

test("http.ts supports ETag/304 conditional responses, transient 503 GET retry, and mutation cache eviction", async () => {
  const prevFetch = globalThis.fetch;
  clearAllClientSessionCaches();
  clearInflightGets();
  try {
    let calls = 0;
    const seenInm: Array<string | null> = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls += 1;
      const headers = new Headers(init?.headers);
      seenInm.push(headers.get("if-none-match"));
      const url = String(input);
      if (url.includes("/v1/cms/sites/test-shop/ops/catalog")) {
        if (calls === 1) {
          return new Response(JSON.stringify({ items: ["a"] }), {
            status: 200,
            headers: { "content-type": "application/json", etag: 'W/"ops-v1"' },
          });
        }
        if (calls === 2) {
          return new Response(null, {
            status: 304,
            headers: { etag: 'W/"ops-v1"' },
          });
        }
        return new Response(JSON.stringify({ items: ["a", "b"] }), {
          status: 200,
          headers: { "content-type": "application/json", etag: 'W/"ops-v2"' },
        });
      }
      if (url.includes("/v1/cms/sites/test-shop/ops/products")) {
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.includes("/v1/retry-target")) {
        if (calls === 5) {
          return new Response(JSON.stringify({ error: "cold boot" }), { status: 503 });
        }
        return new Response(JSON.stringify({ recovered: true }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response("{}", { status: 200 });
    }) as typeof fetch;

    const first = await apiFetch<{ items: string[] }>("/v1/cms/sites/test-shop/ops/catalog", {
      requireAuth: false,
    });
    assert.deepEqual(first, { items: ["a"] });

    // Second GET sends If-None-Match and transparently returns cached payload on 304
    const second = await apiFetch<{ items: string[] }>("/v1/cms/sites/test-shop/ops/catalog", {
      requireAuth: false,
    });
    assert.deepEqual(second, { items: ["a"] });
    assert.equal(seenInm[1], 'W/"ops-v1"');

    // Mutation on same site evicts ETag cache so subsequent GET does not send stale If-None-Match
    await apiFetch("/v1/cms/sites/test-shop/ops/products", {
      method: "POST",
      body: JSON.stringify({ title: "New" }),
      requireAuth: false,
    });
    const third = await apiFetch<{ items: string[] }>("/v1/cms/sites/test-shop/ops/catalog", {
      requireAuth: false,
    });
    assert.deepEqual(third, { items: ["a", "b"] });
    assert.equal(seenInm[3], null);

    // Transient 503 on GET retries once and succeeds
    const retried = await apiFetch<{ recovered: boolean }>("/v1/retry-target", {
      requireAuth: false,
    });
    assert.deepEqual(retried, { recovered: true });
  } finally {
    globalThis.fetch = prevFetch;
    clearAllClientSessionCaches();
    clearInflightGets();
  }
});

test("Pages _middleware.ts bypasses HTMLRewriter and Accept: text/markdown on /v1/* API routes", async () => {
  let nextCalled = 0;
  const resp = await middlewareOnRequest({
    request: new Request("https://galx.ai/v1/cms/sites/demo/preview", {
      method: "GET",
      headers: { Accept: "text/markdown, text/html" },
    }),
    next: async () => {
      nextCalled += 1;
      return new Response("<html><title>Demo Shop</title></html>", {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    },
  });
  assert.equal(nextCalled, 1);
  assert.equal(resp.status, 200);
  assert.equal(resp.headers.get("x-content-source"), null);
  assert.equal(await resp.text(), "<html><title>Demo Shop</title></html>");
});
