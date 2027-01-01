// [LAYER: UI]
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  buildEdgeJsonLd,
  EDGE_DEFAULT_TITLE,
  EDGE_INDEX_ROBOTS,
  EDGE_NOINDEX_FOLLOW_ROBOTS,
  EDGE_NOINDEX_NOFOLLOW_ROBOTS,
  onRequest,
  resolveCanonicalRedirect,
  resolveEdgeRouteMeta,
} from "../functions/_middleware.ts";

const FRONTEND_ROOT = path.resolve(import.meta.dirname, "..");
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const ICO_MAGIC = Buffer.from([0x00, 0x00, 0x01, 0x00]);

function readPngDimensions(buf: Buffer): { width: number; height: number } {
  assert.ok(buf.length >= 24, "PNG buffer too small");
  assert.deepEqual(buf.subarray(0, 8), PNG_MAGIC, "Invalid PNG magic bytes");
  assert.equal(buf.subarray(12, 16).toString("ascii"), "IHDR", "Missing PNG IHDR chunk");
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

test("raster OG card and icon assets exist with valid binary signatures and dimensions", () => {
  const ogBuf = fs.readFileSync(path.join(FRONTEND_ROOT, "public/og-image.png"));
  const ogDim = readPngDimensions(ogBuf);
  assert.equal(ogDim.width, 1200, "og-image.png width must be 1200");
  assert.equal(ogDim.height, 630, "og-image.png height must be 630");
  assert.ok(ogBuf.length < 200 * 1024, `og-image.png must be < 200 KB (got ${ogBuf.length} B)`);

  const touchBuf = fs.readFileSync(path.join(FRONTEND_ROOT, "public/apple-touch-icon.png"));
  const touchDim = readPngDimensions(touchBuf);
  assert.equal(touchDim.width, 180, "apple-touch-icon.png width must be 180");
  assert.equal(touchDim.height, 180, "apple-touch-icon.png height must be 180");

  const icoBuf = fs.readFileSync(path.join(FRONTEND_ROOT, "public/favicon.ico"));
  assert.ok(icoBuf.length >= 22, "favicon.ico too small");
  assert.deepEqual(icoBuf.subarray(0, 4), ICO_MAGIC, "Invalid ICO magic bytes");
});

test("index.html declares raster OG image, icons, and removes broken feed alternates", () => {
  const html = fs.readFileSync(path.join(FRONTEND_ROOT, "index.html"), "utf8");

  assert.match(html, /property="og:image"\s+content="https:\/\/galx\.ai\/og-image\.png"/);
  assert.match(html, /property="og:image:secure_url"\s+content="https:\/\/galx\.ai\/og-image\.png"/);
  assert.match(html, /property="og:image:type"\s+content="image\/png"/);
  assert.match(html, /property="og:image:width"\s+content="1200"/);
  assert.match(html, /property="og:image:height"\s+content="630"/);
  assert.match(html, /name="twitter:image"\s+content="https:\/\/galx\.ai\/og-image\.png"/);
  assert.match(html, /name="twitter:image:alt"\s+content="[^"]+"/);
  assert.match(html, /<link\s+rel="icon"\s+href="\/favicon\.ico"/);
  assert.match(html, /<link\s+rel="apple-touch-icon"\s+sizes="180x180"\s+href="\/apple-touch-icon\.png"/);

  assert.doesNotMatch(html, /og-image\.svg/, "index.html must not reference og-image.svg");
  assert.doesNotMatch(html, /href="\/feed\.json"/, "broken /feed.json alternate must be removed");
  assert.doesNotMatch(html, /href="\/rss\.xml"/, "broken /rss.xml alternate must be removed");
  assert.doesNotMatch(html, /href="\/atom\.xml"/, "broken /atom.xml alternate must be removed");
});

test("_headers uses valid comment syntax and configures raster asset caching", () => {
  const headers = fs.readFileSync(path.join(FRONTEND_ROOT, "public/_headers"), "utf8");
  assert.match(headers, /^# /m, "_headers should use # comment syntax");
  assert.doesNotMatch(headers, /\*\//, "_headers must not contain /* ... */ block comments");
  assert.match(headers, /^\/og-image\.png$/m);
  assert.match(headers, /^\/apple-touch-icon\.png$/m);
  assert.match(headers, /^\/favicon\.ico$/m);
});

test("Pages middleware redirects www.galx.ai to apex https://galx.ai with 301", async () => {
  assert.equal(
    resolveCanonicalRedirect("https://www.galx.ai/blog/shopify-vs-galx?utm=1"),
    "https://galx.ai/blog/shopify-vs-galx?utm=1",
  );
  assert.equal(resolveCanonicalRedirect("https://galx.ai/discover"), null);

  let nextCalled = false;
  const res = await onRequest({
    request: new Request("https://www.galx.ai/discover?tag=art"),
    next: async () => {
      nextCalled = true;
      return new Response("ok");
    },
  });
  assert.equal(nextCalled, false);
  assert.equal(res.status, 301);
  assert.equal(res.headers.get("location"), "https://galx.ai/discover?tag=art");
});

test("Pages middleware resolves accurate per-route OG, canonical, and robots metadata", () => {
  const home = resolveEdgeRouteMeta("/");
  assert.equal(home.title, EDGE_DEFAULT_TITLE);
  assert.equal(home.canonicalUrl, "https://galx.ai/");
  assert.equal(home.ogType, "website");
  assert.equal(home.ogImage, "https://galx.ai/og-image.png");
  assert.equal(home.ogImageType, "image/png");
  assert.equal(home.robots, EDGE_INDEX_ROBOTS);

  const discover = resolveEdgeRouteMeta("/discover");
  assert.equal(discover.canonicalUrl, "https://galx.ai/discover");
  assert.equal(discover.robots, EDGE_INDEX_ROBOTS);
  assert.match(discover.title, /Discover/);

  const discoverSearch = resolveEdgeRouteMeta("/discover", "?q=ceramics");
  assert.equal(discoverSearch.robots, EDGE_NOINDEX_FOLLOW_ROBOTS);

  const discoverPrice = resolveEdgeRouteMeta("/discover", "?price=free");
  assert.equal(discoverPrice.robots, EDGE_NOINDEX_FOLLOW_ROBOTS);
  assert.equal(discoverPrice.canonicalUrl, "https://galx.ai/discover");

  const discoverTag = resolveEdgeRouteMeta("/discover", "?tag=ceramics");
  assert.equal(discoverTag.robots, EDGE_INDEX_ROBOTS);

  const blogHub = resolveEdgeRouteMeta("/blog");
  assert.equal(blogHub.canonicalUrl, "https://galx.ai/blog");
  assert.equal(blogHub.ogType, "website");
  assert.equal(blogHub.robots, EDGE_INDEX_ROBOTS);

  const blogPost = resolveEdgeRouteMeta("/blog/best-shopify-alternatives-creators-2026");
  assert.equal(blogPost.canonicalUrl, "https://galx.ai/blog/best-shopify-alternatives-creators-2026");
  assert.equal(blogPost.ogType, "article");
  assert.equal(blogPost.robots, EDGE_INDEX_ROBOTS);
  assert.match(blogPost.title, /Best Shopify Alternatives/);

  const altShopify = resolveEdgeRouteMeta("/alternatives/shopify");
  assert.equal(altShopify.canonicalUrl, "https://galx.ai/alternatives/shopify");
  assert.equal(altShopify.ogType, "article");
  assert.equal(altShopify.robots, EDGE_INDEX_ROBOTS);
  assert.match(altShopify.title, /Shopify/);

  const altLitellm = resolveEdgeRouteMeta("/alternatives/litellm");
  assert.equal(altLitellm.robots, EDGE_INDEX_ROBOTS);
  assert.match(altLitellm.description, /Rust|Durable Objects|JoyRide/i);
  assert.doesNotMatch(altLitellm.description, /storefront ownership/i);

  const altPortkey = resolveEdgeRouteMeta("/alternatives/portkey");
  assert.equal(altPortkey.robots, EDGE_INDEX_ROBOTS);
  assert.match(altPortkey.title, /Portkey/);

  const compareAlias = resolveEdgeRouteMeta("/compare/galx-vs-etsy");
  assert.equal(compareAlias.canonicalUrl, "https://galx.ai/alternatives/etsy");
  assert.equal(compareAlias.robots, EDGE_NOINDEX_FOLLOW_ROBOTS);

  const storeDemo = resolveEdgeRouteMeta("/store/demo");
  assert.equal(storeDemo.canonicalUrl, "https://galx.ai/store/demo");
  assert.equal(storeDemo.ogType, "website");
  assert.equal(storeDemo.robots, EDGE_INDEX_ROBOTS);
  assert.equal(storeDemo.ogImage, "https://galx.ai/og-image.png");

  const storeProduct = resolveEdgeRouteMeta("/store/demo/products/item-1");
  assert.equal(storeProduct.ogType, "product");
  assert.equal(storeProduct.robots, EDGE_INDEX_ROBOTS);

  for (const priv of ["/store/demo/checkout", "/console", "/console/orders", "/galx/admin", "/auth", "/nonexistent"]) {
    const meta = resolveEdgeRouteMeta(priv);
    assert.equal(meta.robots, EDGE_NOINDEX_NOFOLLOW_ROBOTS, `${priv} must be noindex, nofollow`);
    assert.equal(meta.ogImage, "https://galx.ai/og-image.png");
  }

  assert.equal(resolveEdgeRouteMeta("/nonexistent").statusCode, 404);
  assert.equal(resolveEdgeRouteMeta("/gacha/characters/dread_pirate").statusCode, 410);
  assert.equal(resolveEdgeRouteMeta("/profile/tavianash").statusCode, 410);
  assert.equal(resolveCanonicalRedirect("https://galx.ai/faq"), "https://galx.ai/#faq");
  assert.equal(resolveCanonicalRedirect("https://galx.ai/pricing"), null);
  assert.equal(resolveEdgeRouteMeta("/pricing").robots, EDGE_INDEX_ROBOTS);
  assert.equal(resolveCanonicalRedirect("https://galx.ai/privacy"), "https://galx.ai/terms");
  assert.equal(resolveCanonicalRedirect("https://galx.ai/about"), "https://galx.ai/");

  for (const slug of [
    "llm-total-cost-of-ownership-tco-guide",
    "llm-streaming-latency-ttft-edge-benchmarks",
    "replacing-litellm-portkey-production-edge-gateway",
    "independent-storefront-seo-geo-llms-txt-guide",
    "direct-stripe-connect-payouts-vs-marketplace-holds",
    "unified-cart-physical-local-pickup-digital-downloads",
    "ai-photo-to-listing-tcg-bulk-catalog-guide",
    "sell-browser-micro-apps-wasm-tools-stripe",
    "local-pickup-delivery-routes-uber-direct-storefront",
    "zenith-commerce-intelligence-srm-ab-testing-seo",
    "multi-tenant-ai-key-vault-economic-containment",
    "direct-to-fan-music-ebooks-paid-dms-zero-commission",
    "flash-sale-checkout-admission-stripe-idempotency",
    "multilingual-rtl-storefronts-19-languages-wcag",
    "linktree-alternative-nfc-bio-storefront-checkout",
    "d1-r2-disaster-recovery-automated-listing-moderation",
    "stripe-webhook-refund-reconciliation-digital-revocation",
    "federated-llm-failover-simulation-cost-forecasting",
    "zero-bloat-storefront-themes-community-css-overlays",
  ]) {
    const meta = resolveEdgeRouteMeta(`/blog/${slug}`);
    assert.equal(meta.robots, EDGE_INDEX_ROBOTS);
    assert.equal(meta.ogType, "article");
    assert.doesNotMatch(meta.description, /^Read /);
  }

  assert.equal(buildEdgeJsonLd("/", resolveEdgeRouteMeta("/")), null);
  assert.equal(buildEdgeJsonLd("/nonexistent", resolveEdgeRouteMeta("/nonexistent")), "remove");

  const blogLd = buildEdgeJsonLd(
    "/blog/llm-total-cost-of-ownership-tco-guide",
    resolveEdgeRouteMeta("/blog/llm-total-cost-of-ownership-tco-guide"),
  ) as { "@graph": Array<Record<string, unknown>> };
  assert.equal(blogLd["@graph"][0]["@type"], "BlogPosting");
  assert.equal(blogLd["@graph"][1]["@type"], "BreadcrumbList");

  const altLd = buildEdgeJsonLd(
    "/alternatives/portkey",
    resolveEdgeRouteMeta("/alternatives/portkey"),
  ) as { "@graph": Array<Record<string, unknown>> };
  assert.equal(altLd["@graph"][0]["@type"], "TechArticle");

  const hubLd = buildEdgeJsonLd(
    "/alternatives",
    resolveEdgeRouteMeta("/alternatives"),
  ) as { "@graph": Array<Record<string, unknown>> };
  assert.equal(hubLd["@graph"][0]["@type"], "CollectionPage");

  assert.ok(fs.existsSync(path.resolve(import.meta.dirname, "../public/llms-full.txt")));
  const mwSource = fs.readFileSync(
    path.resolve(import.meta.dirname, "../functions/_middleware.ts"),
    "utf8",
  );
  assert.match(mwSource, /setInnerContent\(serialized,\s*\{\s*html:\s*true\s*\}\)/);

  const tcoBlogMeta = resolveEdgeRouteMeta("/blog/llm-total-cost-of-ownership-tco-guide");
  assert.equal(tcoBlogMeta.ogImage, "https://galx.ai/images/blog/inference-tco-edge.jpg");
  assert.equal(tcoBlogMeta.ogImageType, "image/jpeg");

  // Verify Cloudflare Pages Edge middleware serves pSEO /solutions, /tools, /migrate, /glossary with 200 + strict 404 on unknown
  assert.equal(resolveCanonicalRedirect("https://galx.ai/tools"), null);
  assert.equal(resolveCanonicalRedirect("https://galx.ai/migrate"), null);
  assert.equal(resolveCanonicalRedirect("https://galx.ai/migrate/shopify"), null);
  assert.equal(resolveEdgeRouteMeta("/solutions").robots, EDGE_INDEX_ROBOTS);
  assert.equal(resolveEdgeRouteMeta("/solutions/tcg-card-shops").robots, EDGE_INDEX_ROBOTS);
  assert.equal(resolveEdgeRouteMeta("/solutions/unknown-vertical").statusCode, 404);
  assert.equal(resolveEdgeRouteMeta("/tools").robots, EDGE_INDEX_ROBOTS);
  assert.equal(resolveEdgeRouteMeta("/tools/marketplace-fee-calculator").robots, EDGE_INDEX_ROBOTS);
  assert.equal(resolveEdgeRouteMeta("/tools/unknown-calc").statusCode, 404);
  assert.equal(resolveEdgeRouteMeta("/migrate").robots, EDGE_INDEX_ROBOTS);
  assert.equal(resolveEdgeRouteMeta("/migrate/itch-io").robots, EDGE_INDEX_ROBOTS);
  assert.equal(resolveEdgeRouteMeta("/migrate/unknown-platform").statusCode, 404);
  assert.equal(resolveEdgeRouteMeta("/glossary").robots, EDGE_INDEX_ROBOTS);
  assert.equal(resolveEdgeRouteMeta("/glossary/direct-stripe-connect-payouts").robots, EDGE_INDEX_ROBOTS);
  assert.equal(resolveEdgeRouteMeta("/glossary/unknown-term").statusCode, 404);
  assert.equal(resolveEdgeRouteMeta("/alternatives/bandcamp").robots, EDGE_INDEX_ROBOTS);
  assert.equal(resolveEdgeRouteMeta("/alternatives/tcgplayer").robots, EDGE_INDEX_ROBOTS);
  assert.equal(resolveEdgeRouteMeta("/alternatives/itch-io").robots, EDGE_INDEX_ROBOTS);
  assert.equal(resolveEdgeRouteMeta("/play").robots, EDGE_INDEX_ROBOTS);
  assert.equal(resolveEdgeRouteMeta("/play/3d-webgl-games").robots, EDGE_INDEX_ROBOTS);
  assert.equal(resolveEdgeRouteMeta("/play/puzzle-logic-browser-games").robots, EDGE_INDEX_ROBOTS);
  assert.equal(resolveEdgeRouteMeta("/play/nonexistent-genre").statusCode, 404);
  assert.equal(resolveEdgeRouteMeta("/templates").robots, EDGE_INDEX_ROBOTS);
  assert.equal(resolveEdgeRouteMeta("/templates/tcg-card-shop-template").robots, EDGE_INDEX_ROBOTS);
  assert.equal(resolveEdgeRouteMeta("/templates/nonexistent-tpl").statusCode, 404);
  assert.equal(resolveEdgeRouteMeta("/tools/game-revenue-calculator").robots, EDGE_INDEX_ROBOTS);
  assert.equal(resolveEdgeRouteMeta("/benchmarks").robots, EDGE_INDEX_ROBOTS);
  const benchMeta = resolveEdgeRouteMeta("/benchmarks/creator-commerce-fee-benchmark-2026");
  assert.equal(benchMeta.robots, EDGE_INDEX_ROBOTS);
  const benchLd = buildEdgeJsonLd("/benchmarks/creator-commerce-fee-benchmark-2026", benchMeta) as {
    "@graph": Array<Record<string, unknown>>;
  };
  assert.equal(benchLd["@graph"][0]["@type"], "Dataset");
  assert.equal(resolveEdgeRouteMeta("/benchmarks/nonexistent-bench").statusCode, 404);
  assert.equal(resolveEdgeRouteMeta("/compare").robots, EDGE_INDEX_ROBOTS);
  assert.equal(resolveEdgeRouteMeta("/sell").robots, EDGE_INDEX_ROBOTS);
  const sellMeta = resolveEdgeRouteMeta("/sell/browser-games");
  assert.equal(sellMeta.robots, EDGE_INDEX_ROBOTS);
  const sellLd = buildEdgeJsonLd("/sell/browser-games", sellMeta) as {
    "@graph": Array<Record<string, unknown>>;
  };
  assert.equal(sellLd["@graph"][0]["@type"], "HowTo");
  assert.equal(resolveEdgeRouteMeta("/sell/nonexistent-item").statusCode, 404);
  assert.equal(resolveEdgeRouteMeta("/countries").robots, EDGE_INDEX_ROBOTS);
  assert.equal(resolveEdgeRouteMeta("/countries/uae-mena").robots, EDGE_INDEX_ROBOTS);
  assert.equal(resolveEdgeRouteMeta("/countries/nonexistent-country").statusCode, 404);
  assert.equal(resolveEdgeRouteMeta("/engines").robots, EDGE_INDEX_ROBOTS);
  const engMeta = resolveEdgeRouteMeta("/engines/godot-html5");
  assert.equal(engMeta.robots, EDGE_INDEX_ROBOTS);
  const engLd = buildEdgeJsonLd("/engines/godot-html5", engMeta) as {
    "@graph": Array<Record<string, unknown>>;
  };
  assert.equal(engLd["@graph"][0]["@type"], "HowTo");
  assert.equal(resolveEdgeRouteMeta("/engines/nonexistent-engine").statusCode, 404);
  assert.equal(resolveEdgeRouteMeta("/tools/store-readiness-grader").robots, EDGE_INDEX_ROBOTS);
  assert.equal(resolveEdgeRouteMeta("/versus").robots, EDGE_INDEX_ROBOTS);
  assert.equal(resolveEdgeRouteMeta("/versus/steam-vs-itch-io").robots, EDGE_INDEX_ROBOTS);
  assert.equal(resolveEdgeRouteMeta("/versus/nonexistent-pair").statusCode, 404);
  assert.equal(resolveCanonicalRedirect("https://galx.ai/.well-known/llms.txt"), "https://galx.ai/llms.txt");
});

test("Pages middleware serves token-efficient Markdown when AI agents negotiate Accept: text/markdown", async () => {
  let nextCalled = false;
  const res = await onRequest({
    request: new Request("https://galx.ai/sell/browser-games", {
      headers: { Accept: "text/markdown" },
    }),
    next: async () => {
      nextCalled = true;
      return new Response("<html></html>", { headers: { "content-type": "text/html" } });
    },
  });
  assert.equal(nextCalled, false);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type") || "", /text\/markdown/);
  assert.equal(res.headers.get("vary"), "Accept");
  assert.match(res.headers.get("link") || "", /rel="canonical"/);
  assert.match(res.headers.get("link") || "", /llms\.txt/);
  const body = await res.text();
  assert.match(body, /https:\/\/galx\.ai\/sell\/browser-games/);
  assert.match(body, /https:\/\/galx\.ai\/console\/auth\?tab=signup/);
});
