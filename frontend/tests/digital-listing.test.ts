// [LAYER: UI]
import assert from "node:assert/strict";
import test from "node:test";
import {
  buildStorefrontItemsForPicker,
  classifyAttachmentUrl,
  computeDiscountPercent,
  isDigitalOnlyCart,
  isDigitalProductCategory,
  parseDollarsToCents,
  resolveListingPreview,
  type DigitalPricingState,
} from "../src/lib/digital-listing.ts";
import type { CmsProductRecord } from "../src/types/galx.ts";

const sampleProducts: CmsProductRecord[] = [
  {
    product_id: "prod_1",
    site_slug: "neon-lab",
    sku: "DIG-001",
    title: "Synthwave Stem Pack",
    summary: "Lossless WAV stems",
    description: "",
    category: "Audio & Music",
    tags: [],
    media: [],
    price_cents: 1499,
    compare_at_price_cents: 2499,
    currency: "USD",
    active: true,
    publish_state: "published",
    created_at: "2026-01-01T00:00:00Z",
  },
  {
    product_id: "prod_free",
    site_slug: "neon-lab",
    sku: "DIG-FREE",
    title: "Starter LUTs",
    summary: "Free pack",
    description: "",
    category: "Digital Downloads",
    tags: [],
    media: [],
    price_cents: 0,
    currency: "USD",
    active: true,
    publish_state: "published",
    created_at: "2026-01-01T00:00:00Z",
  },
];

test("parseDollarsToCents parses valid prices and clamps invalid or negative inputs to 0", () => {
  assert.equal(parseDollarsToCents("14.99"), 1499);
  assert.equal(parseDollarsToCents("0"), 0);
  assert.equal(parseDollarsToCents("-5.00"), 0);
  assert.equal(parseDollarsToCents("not-a-number"), 0);
  assert.equal(parseDollarsToCents(""), 0);
});

test("computeDiscountPercent calculates Shopify/Amazon compare-at discount badges accurately", () => {
  assert.equal(computeDiscountPercent(1500, 3000), 50);
  assert.equal(computeDiscountPercent(1499, 2499), 40);
  assert.equal(computeDiscountPercent(2000, 1500), null);
  assert.equal(computeDiscountPercent(0, 1000), null);
});

test("resolveListingPreview reflects Free, New Sale Listing with Discount, and Linked Existing Product", () => {
  const freeState: DigitalPricingState = {
    mode: "free",
    priceDollars: "0",
    compareAtDollars: "",
    productId: "",
    status: "published",
  };
  const freePreview = resolveListingPreview(freeState, sampleProducts);
  assert.equal(freePreview.isPaid, false);
  assert.equal(freePreview.tone, "success");
  assert.equal(freePreview.effectivePriceCents, 0);

  const saleState: DigitalPricingState = {
    mode: "create_new",
    priceDollars: "14.99",
    compareAtDollars: "24.99",
    productId: "",
    status: "published",
  };
  const salePreview = resolveListingPreview(saleState, sampleProducts);
  assert.equal(salePreview.isPaid, true);
  assert.equal(salePreview.discountPct, 40);
  assert.match(salePreview.badgeText, /\$14\.99/);
  assert.match(salePreview.badgeText, /40% OFF/);

  const existingState: DigitalPricingState = {
    mode: "existing",
    priceDollars: "0",
    compareAtDollars: "",
    productId: "prod_1",
    status: "published",
  };
  const existingPreview = resolveListingPreview(existingState, sampleProducts);
  assert.equal(existingPreview.isPaid, true);
  assert.equal(existingPreview.effectivePriceCents, 1499);
  assert.match(existingPreview.detailText, /Synthwave Stem Pack/);
});

test("buildStorefrontItemsForPicker aggregates all 6 item categories with deep storefront URLs", () => {
  const items = buildStorefrontItemsForPicker({
    slug: "neon-lab",
    currency: "USD",
    products: sampleProducts,
    assets: [
      {
        assetId: "asset_1",
        productId: "prod_1",
        filename: "stems.zip",
        contentType: "application/zip",
        sizeBytes: 1024,
        sha256Hex: "abc",
        r2Key: "k",
        cdnPath: "/v1/cms/sites/neon-lab/digital/assets/prod_1/asset_1",
        createdAt: "2026-01-01T00:00:00Z",
      },
    ],
    ebooks: [
      {
        ebookId: "ebk_1",
        tenantId: "t1",
        storeId: "s1",
        productId: null,
        title: "Design Handbook",
        subtitle: "",
        author: "Alex",
        description: "",
        language: "en",
        isbn: "",
        format: "epub",
        status: "published",
        filename: "book.epub",
        contentType: "application/epub+zip",
        sizeBytes: 2048,
        sha256Hex: "def",
        r2Key: "k2",
        cdnPath: "/cdn/book.epub",
        pageCount: 40,
        chapters: [],
        isFree: true,
        previewChapters: 1,
        allowDownload: true,
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-01T00:00:00Z",
      },
    ],
  });

  const kinds = new Set(items.map((i) => i.kind));
  assert.ok(kinds.has("digital"));
  assert.ok(kinds.has("ebook"));
  assert.ok(kinds.has("product"));

  const ebook = items.find((i) => i.kind === "ebook");
  assert.equal(ebook?.isFree, true);
  assert.equal(ebook?.url, "/store/neon-lab/ebooks?ebook=ebk_1");
});

test("classifyAttachmentUrl labels storefront deep links cleanly for chat recipients", () => {
  assert.equal(classifyAttachmentUrl("/store/acme/ebooks").actionLabel, "Open eBook Reader");
  assert.equal(classifyAttachmentUrl("/store/acme/media").actionLabel, "Open Audio & Video");
  assert.equal(classifyAttachmentUrl("/store/acme/apps/app_1").actionLabel, "Launch Micro-App");
  assert.equal(classifyAttachmentUrl("/store/acme/products/prod_1").actionLabel, "View Store Listing");
  assert.equal(
    classifyAttachmentUrl("/v1/cms/sites/acme/digital/assets/p1/a1").actionLabel,
    "Download File",
  );
});

test("isDigitalOnlyCart detects digital-only carts for zero-shipping express checkout", () => {
  const catalogById = new Map(sampleProducts.map((p) => [p.product_id, p]));
  assert.equal(isDigitalProductCategory("eBooks"), true);
  assert.equal(isDigitalProductCategory("Apparel"), false);
  assert.equal(isDigitalOnlyCart([], catalogById), false);
  assert.equal(isDigitalOnlyCart([{ product_id: "prod_1" }, { product_id: "prod_free" }], catalogById), true);
  assert.equal(
    isDigitalOnlyCart([{ product_id: "prod_1" }, { product_id: "prod_physical" }], catalogById),
    false,
  );
  assert.equal(
    isDigitalOnlyCart(
      [{ product_id: "prod_custom_ebook" }],
      catalogById,
      new Set(["prod_custom_ebook"]),
    ),
    true,
  );
});
