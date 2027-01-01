// [LAYER: UI]
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import {
  buildBioDropShareUrl,
  clampBioQuantity,
  computeBioCheckoutProgress,
  computeBioReadiness,
  createBioCartMutationQueue,
  getBioProductPresentation,
  getBundleEligibleProducts,
  MAX_BIO_FEATURED_PRODUCTS,
  normalizeBioConfig,
  parseBioDropQuery,
  resolveBioShowcaseItems,
  resolveFeaturedBioProducts,
  sanitizeBioDropTitle,
} from "../src/lib/bio-commerce.ts";
import {
  buildBioBagJsonLd,
  buildBioDropJsonLd,
  buildBioItemJsonLd,
  buildBioProfileJsonLd,
  buildBioShareJsonLd,
} from "../src/lib/bio-schema.ts";
import {
  CONSOLE_SECTION_SUBNAV,
  resolveRouteBreadcrumb,
  resolveStorefrontBreadcrumb,
} from "../src/lib/navigation.ts";
import { ROUTES } from "../src/lib/routes.ts";
import { NOINDEX_NOFOLLOW_ROBOTS, resolveRouteSeoMeta } from "../src/lib/seo.ts";
import {
  EDGE_NOINDEX_NOFOLLOW_ROBOTS,
  resolveEdgeRouteMeta,
} from "../functions/_middleware.ts";
import type { CartStateRecord, CmsProductRecord } from "../src/types/galx.ts";

const FRONTEND_ROOT = resolve(import.meta.dirname, "..");

function makeProduct(overrides: Partial<CmsProductRecord> = {}): CmsProductRecord {
  return {
    product_id: overrides.product_id ?? "prod_1",
    site_slug: "aurora",
    sku: overrides.sku ?? "SKU-1",
    slug: overrides.slug ?? "item-1",
    title: overrides.title ?? "Studio Hoodie",
    summary: overrides.summary ?? "Heavyweight cotton drop",
    category: overrides.category ?? "Apparel",
    price_cents: overrides.price_cents ?? 4800,
    compare_at_price_cents: overrides.compare_at_price_cents ?? null,
    currency: overrides.currency ?? "USD",
    active: overrides.active ?? true,
    available_qty: overrides.available_qty ?? 12,
    variants: overrides.variants ?? [],
    tags: overrides.tags ?? [],
    created_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

function makeCart(version: number, itemCount: number): CartStateRecord {
  return {
    cart_id: "cart_bio_1",
    site_slug: "aurora",
    version,
    currency: "USD",
    items: Array.from({ length: itemCount }, (_, i) => ({
      product_id: `prod_${i + 1}`,
      sku: `SKU-${i + 1}`,
      title: `Item ${i + 1}`,
      quantity: 1,
      unit_price_cents: 1500,
      line_total_cents: 1500,
    })),
    subtotal_cents: itemCount * 1500,
    discount_cents: 0,
    shipping_cents: 0,
    tax_cents: 0,
    total_cents: itemCount * 1500,
  };
}

test("normalizeBioConfig enforces 24-item cap, dedupes ids, and sanitizes direct-sale fields", () => {
  const manyIds = Array.from({ length: 30 }, (_, i) => `prod_${i + 1}`);
  const cfg = normalizeBioConfig({
    headline: "Aurora Drop",
    featuredProductIds: ["prod_1", "  prod_1  ", "", ...manyIds],
    shopLayout: "spotlight",
    tapBehavior: "express_checkout",
    promoCode: " bio-10!@# ",
    freeShippingThresholdCents: 7500.4,
    enableBundleAddAll: true,
  });

  assert.equal(cfg.featuredProductIds.length, MAX_BIO_FEATURED_PRODUCTS);
  assert.equal(cfg.featuredProductIds[0], "prod_1");
  assert.equal(cfg.featuredProductIds[1], "prod_2");
  assert.equal(cfg.shopLayout, "spotlight");
  assert.equal(cfg.tapBehavior, "express_checkout");
  assert.equal(cfg.promoCode, "BIO-10");
  assert.equal(cfg.freeShippingThresholdCents, 7500);
  assert.equal(cfg.enableBundleAddAll, true);

  const fallback = normalizeBioConfig({
    shopLayout: "broken" as never,
    tapBehavior: "unknown" as never,
    freeShippingThresholdCents: -500,
  });
  assert.equal(fallback.shopLayout, "grid");
  assert.equal(fallback.tapBehavior, "quick_bag");
  assert.equal(fallback.freeShippingThresholdCents, 0);
});

test("resolveFeaturedBioProducts and resolveBioShowcaseItems support up to 24 items, in_bag, categories, and search", () => {
  const catalog = [
    makeProduct({ product_id: "p1", title: "Tour Hoodie", category: "Apparel", price_cents: 6500 }),
    makeProduct({ product_id: "p2", title: "Synth Sample Pack", category: "Digital", price_cents: 2400, tags: ["audio", "instant"] }),
    makeProduct({ product_id: "p3", title: "Roast Blend", category: "Coffee", price_cents: 1900 }),
    makeProduct({ product_id: "p4", title: "VIP Event Pass", category: "Events", price_cents: 9500 }),
  ];

  const featured = resolveFeaturedBioProducts(catalog, ["p3", "p1", "missing_id"]);
  assert.deepEqual(
    featured.map((p) => p.product_id),
    ["p3", "p1"],
  );

  const cartQty = new Map([["p2", 2]]);
  assert.deepEqual(
    resolveBioShowcaseItems({
      activeCatalog: catalog,
      featuredProducts: featured,
      tab: "in_bag",
      cartQtyByProduct: cartQty,
    }).map((p) => p.product_id),
    ["p2"],
  );

  assert.deepEqual(
    resolveBioShowcaseItems({
      activeCatalog: catalog,
      featuredProducts: featured,
      tab: "under_50",
      cartQtyByProduct: cartQty,
    }).map((p) => p.product_id),
    ["p2", "p3"],
  );

  assert.deepEqual(
    resolveBioShowcaseItems({
      activeCatalog: catalog,
      featuredProducts: featured,
      tab: "featured",
      searchQuery: "synth",
      cartQtyByProduct: cartQty,
    }).map((p) => p.product_id),
    ["p2"],
  );
});

test("getBioProductPresentation, clampBioQuantity, sanitizeBioDropTitle, and computeBioReadiness enforce bounds", () => {
  const variantProd = makeProduct({
    product_id: "p_var",
    title: "Limited Tee",
    category: "Apparel",
    price_cents: 3000,
    compare_at_price_cents: 4000,
    available_qty: 3,
    variants: [
      { variant_id: "v_s", sku: "TEE-S", title: "Small", price_cents: 3000, options: { size: "S" }, active: true },
      { variant_id: "v_old", sku: "TEE-XS", title: "XS", price_cents: 3000, options: { size: "XS" }, active: false },
    ],
  });

  const info = getBioProductPresentation(variantProd);
  assert.equal(info.hasVariants, true);
  assert.equal(info.activeVariants.length, 1);
  assert.equal(info.onSale, true);
  assert.equal(info.savePct, 25);
  assert.equal(info.lowStockQty, 3);
  assert.equal(info.outOfStock, false);
  assert.equal(info.iconKind, "apparel");

  assert.equal(clampBioQuantity(10, 3), 3);
  assert.equal(clampBioQuantity(-2, 5), 0);
  assert.equal(clampBioQuantity(150, undefined), 99);
  assert.equal(sanitizeBioDropTitle("  Summer\n\tDrop   2026  "), "Summer Drop 2026");

  const readiness = computeBioReadiness({
    bio: normalizeBioConfig({
      headline: "Aurora",
      bio: "Direct drops",
      featuredProductIds: ["p1", "p2"],
      promoCode: "BIO10",
    }),
    activeProductCount: 6,
    socialsCount: 1,
    isPublished: true,
  });
  assert.equal(readiness.scorePct, 100);
  assert.equal(readiness.completed, readiness.total);

  const simpleInStock = makeProduct({ product_id: "p_ok", available_qty: 5 });
  const oos = makeProduct({ product_id: "p_oos", available_qty: 0 });
  assert.deepEqual(
    getBundleEligibleProducts([variantProd, simpleInStock, oos]).map((p) => p.product_id),
    ["p_ok"],
  );
});

test("parseBioDropQuery and buildBioDropShareUrl target /bio/drop, preserve title+promo, and reject invalid/OOS items", () => {
  const catalog = [
    makeProduct({ product_id: "p1", slug: "hoodie", available_qty: 10 }),
    makeProduct({
      product_id: "p2",
      slug: "vinyl",
      available_qty: 4,
      variants: [
        { variant_id: "v_red", sku: "V-RED", title: "Red LP", price_cents: 3500, options: { color: "Red" }, active: true },
      ],
    }),
    makeProduct({ product_id: "p3", slug: "sold-out", available_qty: 0 }),
  ];

  const url = buildBioDropShareUrl({
    origin: "https://galx.ai",
    slug: "aurora",
    items: [
      { product_id: "p1", quantity: 2 },
      { product_id: "p2", variant_id: "v_red", quantity: 1 },
    ],
    promoCode: "drop15",
    title: "Tour Merch Kit",
  });
  assert.equal(
    url,
    "https://galx.ai/store/aurora/bio/drop?pick=p1%3A2%2Cp2%7Ev_red&promo=DROP15&title=Tour+Merch+Kit",
  );

  const roundTripped = parseBioDropQuery(new URL(url).searchParams, catalog);
  assert.equal(roundTripped.lines.length, 2);
  assert.equal(roundTripped.lines[0]?.quantity, 2);
  assert.equal(roundTripped.lines[1]?.variant_id, "v_red");
  assert.equal(roundTripped.promoCode, "DROP15");
  assert.equal(roundTripped.title, "Tour Merch Kit");

  const parsed = parseBioDropQuery(
    new URLSearchParams("pick=hoodie:2,p2~v_red:99,sold-out:1,nonexistent:1&promo=drop15"),
    catalog,
  );
  assert.equal(parsed.promoCode, "DROP15");
  assert.equal(parsed.lines.length, 2);
  assert.equal(parsed.lines[1]?.quantity, 20);
  assert.deepEqual(parsed.invalidRefs, ["sold-out:1", "nonexistent:1"]);
});

test("unique Bio routes, navigation breadcrumbs, SEO rules, and Schema.org JSON-LD graphs align end-to-end", () => {
  assert.equal(ROUTES.storeBio("aurora"), "/store/aurora/bio");
  assert.equal(ROUTES.storeBioItem("aurora", "hoodie-01", "v_lg"), "/store/aurora/bio/item/hoodie-01?variant=v_lg");
  assert.equal(ROUTES.storeBioBag("aurora"), "/store/aurora/bio/bag");
  assert.equal(ROUTES.storeBioDrop("aurora", { promo: "BIO10" }), "/store/aurora/bio/drop?promo=BIO10");
  assert.equal(ROUTES.storeBioShare("aurora"), "/store/aurora/bio/share");
  assert.equal(ROUTES.consoleBioSection("checkout"), "/console/bio/checkout");
  assert.equal(ROUTES.consoleBioSection("links"), "/console/bio/links");
  assert.equal(ROUTES.consoleBioSection("share"), "/console/bio/share");

  // Console subnav & breadcrumbs
  assert.equal(CONSOLE_SECTION_SUBNAV[ROUTES.consoleBio]?.length, 4);
  assert.equal(resolveRouteBreadcrumb("/console/bio/checkout")?.pageLabel, "Direct-Sale Checkout");
  assert.equal(resolveRouteBreadcrumb("/console/bio/share")?.pageLabel, "Drop Links & QR/NFC");

  // Storefront breadcrumbs
  const itemCrumbs = resolveStorefrontBreadcrumb("/store/aurora/bio/item/tour-hoodie", "aurora", "Aurora");
  assert.equal(itemCrumbs?.length, 3);
  assert.equal(itemCrumbs?.[1]?.to, "/store/aurora/bio");
  assert.equal(resolveStorefrontBreadcrumb("/store/aurora/bio/bag", "aurora", "Aurora")?.length, 3);
  assert.equal(resolveStorefrontBreadcrumb("/store/aurora/bio/drop", "aurora", "Aurora")?.length, 3);
  assert.equal(resolveStorefrontBreadcrumb("/store/aurora/bio/share", "aurora", "Aurora")?.length, 3);

  // SEO meta rules (client + Cloudflare Pages Edge SSR parity)
  assert.equal(resolveRouteSeoMeta("/store/aurora/bio/bag").robots, NOINDEX_NOFOLLOW_ROBOTS);
  assert.equal(resolveRouteSeoMeta("/store/aurora/bio/item/tour-hoodie").ogType, "product");
  assert.match(resolveRouteSeoMeta("/store/aurora/bio/drop", "?title=Summer+Drop").title, /Summer Drop/);
  assert.match(resolveRouteSeoMeta("/store/aurora/bio/share").title, /Share/);

  assert.equal(resolveEdgeRouteMeta("/store/aurora/bio/bag").robots, EDGE_NOINDEX_NOFOLLOW_ROBOTS);
  assert.equal(resolveEdgeRouteMeta("/store/aurora/bio/item/tour-hoodie").ogType, "product");
  assert.match(resolveEdgeRouteMeta("/store/aurora/bio/drop", "?title=Summer+Drop").title, /Summer Drop/);
  assert.match(resolveEdgeRouteMeta("/store/aurora/bio/share").title, /Share & QR Pass/);

  // Schema.org JSON-LD graphs
  const simple = makeProduct({ product_id: "p1", slug: "hoodie", price_cents: 4500 });
  const multi = makeProduct({
    product_id: "p2",
    slug: "tee",
    price_cents: 2500,
    variants: [
      { variant_id: "v1", sku: "T-S", title: "Small", price_cents: 2500, options: { size: "S" }, active: true },
      { variant_id: "v2", sku: "T-L", title: "Large", price_cents: 3200, options: { size: "L" }, active: true },
    ],
  });

  const profileGraph = buildBioProfileJsonLd({
    slug: "aurora",
    headline: "Aurora Studio",
    handle: "@aurora",
    description: "Creator drops",
    featuredProducts: [simple, multi],
  });
  assert.equal(profileGraph.length, 2);
  assert.equal(profileGraph[0]?.["@type"], "ProfilePage");
  assert.equal(profileGraph[1]?.["@type"], "OfferCatalog");

  const itemGraph = buildBioItemJsonLd({ slug: "aurora", storeName: "Aurora Studio", product: multi });
  assert.equal(itemGraph[0]?.["@type"], "Product");
  assert.equal((itemGraph[0]?.offers as Record<string, unknown>)?.["@type"], "AggregateOffer");
  assert.equal((itemGraph[0]?.offers as Record<string, unknown>)?.lowPrice, "25.00");
  assert.equal((itemGraph[0]?.offers as Record<string, unknown>)?.highPrice, "32.00");
  assert.equal(itemGraph[1]?.["@type"], "BreadcrumbList");

  const dropGraph = buildBioDropJsonLd({ slug: "aurora", storeName: "Aurora", title: "Drop 1", products: [simple] });
  assert.equal(dropGraph[0]?.["@type"], "CollectionPage");

  const bagGraph = buildBioBagJsonLd({ slug: "aurora", storeName: "Aurora", cart: makeCart(1, 2) });
  assert.equal(bagGraph[0]?.["@type"], "CheckoutPage");

  const shareGraph = buildBioShareJsonLd({ slug: "aurora", storeName: "Aurora", handle: "@aurora" });
  assert.equal(shareGraph[0]?.["@type"], "ContactPage");
});

test("computeBioCheckoutProgress calculates net subtotal and free-shipping progress", () => {
  const partial = computeBioCheckoutProgress({
    subtotalCents: 4000,
    discountCents: 500,
    freeShippingThresholdCents: 5000,
  });
  assert.equal(partial.netSubtotalCents, 3500);
  assert.equal(partial.remainingForFreeShippingCents, 1500);
  assert.equal(partial.freeShippingProgressPct, 70);
  assert.equal(partial.freeShippingUnlocked, false);

  const unlocked = computeBioCheckoutProgress({
    subtotalCents: 6000,
    discountCents: 500,
    freeShippingThresholdCents: 5000,
  });
  assert.equal(unlocked.netSubtotalCents, 5500);
  assert.equal(unlocked.remainingForFreeShippingCents, 0);
  assert.equal(unlocked.freeShippingProgressPct, 100);
  assert.equal(unlocked.freeShippingUnlocked, true);
});

test("createBioCartMutationQueue serializes rapid taps FIFO, isolates errors, and drops stale store resets", async () => {
  const appliedVersions: number[] = [];
  const errors: string[] = [];
  const pendingSnapshots: Record<string, number>[] = [];

  const queue = createBioCartMutationQueue({
    onPendingChange: (p) => pendingSnapshots.push(p),
    onSuccess: (c) => appliedVersions.push(c.version ?? 0),
    onError: (_err, key) => errors.push(key),
  });

  let releaseFirst!: () => void;
  const firstGate = new Promise<void>((r) => {
    releaseFirst = r;
  });
  let markFirstStarted!: () => void;
  const firstStarted = new Promise<void>((r) => {
    markFirstStarted = r;
  });

  const p1 = queue.enqueue("prod_a", async () => {
    markFirstStarted();
    await firstGate;
    return makeCart(1, 1);
  });
  await firstStarted;
  const p2 = queue.enqueue("prod_b", async () => {
    throw new Error("out of stock");
  });
  const p3 = queue.enqueue("prod_c", async () => {
    return makeCart(2, 2);
  });
  releaseFirst();

  const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
  assert.equal(r1?.version, 1);
  assert.equal(r2, null);
  assert.equal(r3?.version, 2);
  assert.deepEqual(appliedVersions, [1, 2]);
  assert.deepEqual(errors, ["prod_b"]);
  assert.deepEqual(pendingSnapshots[pendingSnapshots.length - 1], {});

  let releaseStale!: () => void;
  const staleGate = new Promise<void>((r) => {
    releaseStale = r;
  });
  let markStaleStarted!: () => void;
  const staleStarted = new Promise<void>((r) => {
    markStaleStarted = r;
  });
  const stalePromise = queue.enqueue("prod_stale", async () => {
    markStaleStarted();
    await staleGate;
    return makeCart(99, 5);
  });
  await staleStarted;
  queue.reset();
  releaseStale();
  const staleResult = await stalePromise;
  assert.equal(staleResult, null);
  assert.deepEqual(appliedVersions, [1, 2]);
});

test("Zero-modal Link-in-Bio multi-page modules satisfy Joyzoning headers, size caps, and kernel wiring contracts", () => {
  assert.equal(
    existsSync(resolve(FRONTEND_ROOT, "src/components/storefront/BioVariantPickerModal.tsx")),
    false,
    "BioVariantPickerModal.tsx must remain retired in favor of inline StoreBioItemPage",
  );

  const files = [
    "src/lib/bio-commerce.ts",
    "src/lib/bio-schema.ts",
    "src/lib/use-bio-cart-kernel.ts",
    "src/components/storefront/BioProductTile.tsx",
    "src/components/storefront/BioCheckoutDock.tsx",
    "src/components/storefront/StoreBioHeaderSection.tsx",
    "src/components/storefront/StoreBioLinksSection.tsx",
    "src/pages/storefront/StoreBioShell.tsx",
    "src/pages/storefront/StoreBioPage.tsx",
    "src/pages/storefront/StoreBioItemPage.tsx",
    "src/pages/storefront/StoreBioBagPage.tsx",
    "src/pages/storefront/StoreBioDropPage.tsx",
    "src/pages/storefront/StoreBioSharePage.tsx",
    "src/pages/console/BioDirectSaleSettingsCard.tsx",
    "src/pages/console/BioMobilePreview.tsx",
    "src/pages/console/bio/ConsoleBioShell.tsx",
    "src/pages/console/bio/ConsoleBioOverviewPage.tsx",
    "src/pages/console/bio/ConsoleBioCheckoutPage.tsx",
    "src/pages/console/bio/ConsoleBioLinksPage.tsx",
    "src/pages/console/bio/ConsoleBioSharePage.tsx",
  ];

  for (const rel of files) {
    const src = readFileSync(resolve(FRONTEND_ROOT, rel), "utf8");
    assert.ok(src.startsWith("// [LAYER: UI]"), `${rel} must begin with // [LAYER: UI]`);
    const lines = src.split("\n").length;
    assert.ok(lines <= 800, `${rel} must be <= 800 lines (got ${lines})`);
  }

  const bioPageSrc = readFileSync(resolve(FRONTEND_ROOT, "src/pages/storefront/StoreBioPage.tsx"), "utf8");
  assert.ok(!bioPageSrc.includes("NfcShareModal"), "StoreBioPage must route to inline /bio/share instead of modal");
  assert.ok(!bioPageSrc.includes("BioVariantPickerModal"), "StoreBioPage must route to inline /bio/item/:id instead of modal");

  const consoleBioShellSrc = readFileSync(
    resolve(FRONTEND_ROOT, "src/pages/console/bio/ConsoleBioShell.tsx"),
    "utf8",
  );
  assert.match(consoleBioShellSrc, /MAX_BIO_FEATURED_PRODUCTS/);
  assert.match(consoleBioShellSrc, /productsLoaded/);
  assert.ok(!consoleBioShellSrc.includes("NfcShareModal"), "ConsoleBioShell must route to inline /console/bio/share instead of modal");

  const storefrontApi = readFileSync(resolve(FRONTEND_ROOT, "src/api/storefront.ts"), "utf8");
  const storefrontCartApi = readFileSync(
    resolve(FRONTEND_ROOT, "src/api/storefront-cart.ts"),
    "utf8",
  );
  assert.match(storefrontApi, /syncStoreCart/);
  assert.match(storefrontCartApi, /export function syncStoreCart/);
  assert.match(storefrontCartApi, /\/ops\/cart\/sync/);

  const bioShellSrc = readFileSync(resolve(FRONTEND_ROOT, "src/pages/storefront/StoreBioShell.tsx"), "utf8");
  assert.match(bioShellSrc, /LanguageSwitcher/);
  assert.match(bioShellSrc, /AccessibilityMenu/);
  assert.match(bioShellSrc, /shopScrollTopRef/);

  const bioBagSrc = readFileSync(resolve(FRONTEND_ROOT, "src/pages/storefront/StoreBioBagPage.tsx"), "utf8");
  assert.match(bioBagSrc, /handleUndoRemove/);

  const bioShareSrc = readFileSync(resolve(FRONTEND_ROOT, "src/pages/storefront/StoreBioSharePage.tsx"), "utf8");
  assert.match(bioShareSrc, /handleDownloadQrPng/);

  const checkoutSrc = readFileSync(resolve(FRONTEND_ROOT, "src/pages/storefront/StoreCheckoutPage.tsx"), "utf8");
  assert.match(checkoutSrc, /fromBio/);
  assert.match(checkoutSrc, /ROUTES\.storeBio\(slug\)/);
});
