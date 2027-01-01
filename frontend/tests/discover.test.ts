// [LAYER: UI]
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import test from "node:test";
import { apiFetch } from "../src/api/http.ts";
import {
  buildStaticFallbackBundle,
  escapeHtml,
  fetchPublicDiscoverApp,
  fetchPublicDiscoverOverview,
  fetchPublicDiscoverProducts,
  fetchPublicDiscoverStores,
  fetchPublicDiscoverApps,
} from "../src/api/discover.ts";
import {
  getCategoryLabel,
  inferStoreCategoryFromText,
} from "../src/pages/discover/discoverData.ts";

test("escapeHtml and buildStaticFallbackBundle neutralize script injection and restrict CSP", () => {
  const escaped = escapeHtml(`<script>alert("xss")</script> & 'quoted'`);
  assert.equal(escaped.includes("<script>"), false);
  assert.equal(escaped.includes("&lt;script&gt;"), true);

  const bundle = buildStaticFallbackBundle(
    "app_1",
    "static_html",
    `Evil <img src=x onerror="alert(1)">`,
    `<script>fetch('https://evil.test')</script>`,
  );
  assert.equal(bundle.sandboxPolicy, "");
  assert.equal(bundle.csp, "default-src 'none'; style-src 'unsafe-inline';");
  assert.equal(bundle.html.includes("<script>"), false);
  assert.equal(bundle.html.includes("<img"), false);
  assert.equal(bundle.html.includes("&lt;img"), true);
});

test("fetchPublicDiscoverOverview uses unified /v1/cms/discover and fetchPublicDiscoverApp skips paid bundle fetch", async () => {
  const calls: string[] = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    if (url.endsWith("/v1/cms/discover")) {
      return new Response(
        JSON.stringify({
          stores: [
            {
              slug: "kuroha",
              name: "Kuroha",
              tagline: "Synth & Zines",
              category: "audio",
              categories: ["audio", "comics"],
              collections: [{ slug: "eurorack", name: "Eurorack", category: "audio", product_count: 1 }],
              location: "kuroha.galx.ai",
              avatar_initials: "KU",
              cover_image: "/landing/spotlight-vault.webp",
              cover_alt: "Kuroha",
              rating: 5,
              review_count: 0,
              followers: "Live",
              product_count: 1,
              tier_price_cents: 0,
              badges: ["Live Storefront"],
              tags: ["audio"],
              is_live_tenant: true,
            },
          ],
          products: [],
          apps: [],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    if (url.endsWith("/v1/cms/discover/apps/paid_1")) {
      return new Response(
        JSON.stringify({
          app: {
            id: "paid_1",
            product_id: "prod_paid",
            title: "Paid Synth",
            tagline: "Pro tool",
            author_handle: "kuroha",
            author_name: "Kuroha",
            store_slug: "kuroha",
            genre: "creative_tool",
            genre_label: "Creative Tools",
            runtime_env: "static_html",
            runtime_label: "HTML5 / Canvas",
            play_in_browser: true,
            mobile_friendly: true,
            requires_entitlement: true,
            price_cents: 1900,
            rating: 5,
            rating_count: 0,
            runs_count: "Live",
            is_new: true,
            cover_image: "/landing/hero-ecosystem.webp",
            cover_alt: "Paid Synth",
            tags: ["static_html"],
            inputs: ["Keyboard"],
            bundle_endpoint: "/v1/cms/sites/kuroha/digital/microapps/paid_1/client-bundle",
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    throw new Error(`Unexpected fetch URL in discover test: ${url}`);
  }) as typeof fetch;

  try {
    const overview = await fetchPublicDiscoverOverview();
    assert.equal(calls.length, 1);
    assert.equal(calls[0].endsWith("/v1/cms/discover"), true);
    assert.equal(overview.stores.length, 1);
    assert.deepEqual(overview.stores[0].categories, ["audio", "comics"]);

    const app = await fetchPublicDiscoverApp("paid_1");
    assert.ok(app);
    assert.equal(app.requiresEntitlement, true);
    assert.equal(calls.length, 2, "must not fetch restricted client-bundle for paid app");
  } finally {
    globalThis.fetch = origFetch;
  }
});

test("discover taxonomy helpers map store hints deterministically", () => {
  assert.equal(inferStoreCategoryFromText("Eurorack modular synth stems"), "audio");
  assert.equal(inferStoreCategoryFromText("Risograph sci-fi manga zine"), "comics");
  assert.equal(inferStoreCategoryFromText("NFC titanium hardware & ceramics"), "crafts");
  assert.equal(inferStoreCategoryFromText("WebGL shader sandbox toy"), "microapps");
  assert.equal(getCategoryLabel("audio"), "Audio & Synth");
});

test("paginated live Discover clients query backend endpoints and discover UI contains no demo store names", async () => {
  const seenUrls: string[] = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    seenUrls.push(url);
    if (url.includes("/v1/cms/discover/products")) {
      return new Response(
        JSON.stringify({ products: [], total: 0, limit: 24, offset: 0, has_more: false }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    if (url.includes("/v1/cms/discover/stores")) {
      return new Response(
        JSON.stringify({ stores: [], total: 0, limit: 24, offset: 0, has_more: false }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    if (url.includes("/v1/cms/discover/apps")) {
      return new Response(
        JSON.stringify({ apps: [], total: 0, limit: 24, offset: 0, has_more: false }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    throw new Error(`Unexpected URL: ${url}`);
  }) as typeof fetch;

  try {
    const prodRes = await fetchPublicDiscoverProducts({ sort: "best_selling", price: "free", limit: 24 });
    assert.equal(prodRes.total, 0);
    assert.equal(prodRes.hasMore, false);

    const storeRes = await fetchPublicDiscoverStores({ sort: "newest", limit: 24 });
    assert.equal(storeRes.total, 0);

    const appRes = await fetchPublicDiscoverApps({ playInBrowser: true, limit: 24 });
    assert.equal(appRes.total, 0);

    assert.match(seenUrls[0], /sort=best_selling/);
    assert.match(seenUrls[0], /price=free/);
    assert.match(seenUrls[1], /\/v1\/cms\/discover\/stores\?sort=newest/);
    assert.match(seenUrls[2], /play_in_browser=true/);
  } finally {
    globalThis.fetch = origFetch;
  }

  for (const rel of [
    "../src/pages/discover/DiscoverPage.tsx",
    "../src/pages/discover/DiscoverDetailPage.tsx",
    "../src/pages/discover/discoverData.ts",
    "../src/pages/discover/microAppsData.ts",
  ]) {
    const content = fs.readFileSync(path.resolve(import.meta.dirname, rel), "utf8");
    for (const demoName of ["Sora Takahashi Studio", "Kanso Coffee & Ceramics", "Luna Velvet Club", "Drift Audio & Press", "Shinjuku Palette"]) {
      assert.equal(content.includes(demoName), false, `${rel} must not contain demo name ${demoName}`);
    }
  }
});

test("apiFetch deduplicates concurrent identical GET requests (single-flight)", async () => {
  const origFetch = globalThis.fetch;
  let fetchCount = 0;
  globalThis.fetch = (async () => {
    fetchCount += 1;
    await new Promise((r) => setTimeout(r, 15));
    return new Response(JSON.stringify({ ok: true, count: fetchCount }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;

  try {
    const [a, b, c] = await Promise.all([
      apiFetch<{ ok: boolean; count: number }>("/v1/cms/discover/ping", { requireAuth: false }),
      apiFetch<{ ok: boolean; count: number }>("/v1/cms/discover/ping", { requireAuth: false }),
      apiFetch<{ ok: boolean; count: number }>("/v1/cms/discover/ping", { requireAuth: false }),
    ]);
    assert.equal(fetchCount, 1);
    assert.deepEqual(a, { ok: true, count: 1 });
    assert.deepEqual(b, { ok: true, count: 1 });
    assert.deepEqual(c, { ok: true, count: 1 });

    // Subsequent sequential call after settlement executes a fresh request
    const d = await apiFetch<{ ok: boolean; count: number }>("/v1/cms/discover/ping", {
      requireAuth: false,
    });
    assert.equal(fetchCount, 2);
    assert.deepEqual(d, { ok: true, count: 2 });
  } finally {
    globalThis.fetch = origFetch;
  }
});
