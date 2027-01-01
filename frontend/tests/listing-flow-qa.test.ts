// [LAYER: UI]
import assert from "node:assert/strict";
import test from "node:test";
import { toProduct } from "../src/api/discover-mappers.ts";
import { normalizeCartState } from "../src/api/storefront.ts";
import {
  filterCatalogProducts,
  getEffectivePublishState,
  isProductPublished,
  summarizeCatalogCounts,
} from "../src/lib/product-editor-helpers.ts";
import { ROUTES } from "../src/lib/routes.ts";
import {
  getPlanStoreLimit,
  humanizeStoreSetupError,
  isStoreQuotaError,
} from "../src/lib/tenant-access.ts";
import type { CmsProductRecord, InventoryLevelRecord } from "../src/types/galx.ts";

function makeProduct(overrides: Partial<CmsProductRecord>): CmsProductRecord {
  return {
    product_id: "prod_1",
    site_slug: "qa-test-store",
    sku: "QA-1",
    title: "QA Dripper",
    summary: "Summary",
    category: "Pottery",
    price_cents: 4800,
    currency: "USD",
    active: true,
    publish_state: "published",
    media: [],
    tags: [],
    created_at: "2026-12-11T00:00:00Z",
    ...overrides,
  };
}

test("unpublished product with active=true is NOT treated as published and is filterable", () => {
  const pub = makeProduct({ product_id: "prod_pub", publish_state: "published", active: true });
  const unpub = makeProduct({
    product_id: "prod_unpub",
    publish_state: "unpublished",
    active: true,
  });
  const draft = makeProduct({ product_id: "prod_draft", publish_state: "draft", active: false });

  assert.equal(isProductPublished(pub), true);
  assert.equal(isProductPublished(unpub), false);
  assert.equal(isProductPublished(draft), false);
  assert.equal(getEffectivePublishState(unpub), "unpublished");

  const stockMap = new Map<string, InventoryLevelRecord>();
  const counts = summarizeCatalogCounts([pub, unpub, draft], stockMap);
  assert.equal(counts.all, 3);
  assert.equal(counts.published, 1);
  assert.equal(counts.draft, 1);
  assert.equal(counts.unpublished, 1);

  const filteredUnpub = filterCatalogProducts([pub, unpub, draft], stockMap, {
    search: "",
    categoryFilter: "all",
    tagFilter: "all",
    statusFilter: "unpublished",
  });
  assert.deepEqual(
    filteredUnpub.map((p) => p.product_id),
    ["prod_unpub"],
  );
});

test("humanizeStoreSetupError strips internal tenant IDs and flags quota errors", () => {
  const rawErr = new Error(
    "quota exceeded (cms_apps): tenant 'ten_14566b1dd340' reached tier limit of 1 CMS apps",
  );
  assert.equal(isStoreQuotaError(rawErr), true);
  const res = humanizeStoreSetupError(rawErr, "Something went wrong");
  assert.equal(res.isQuotaLimit, true);
  assert.equal(res.message.includes("ten_14566b1dd340"), false);
  assert.equal(res.message.includes("cms_apps"), false);
  assert.equal(getPlanStoreLimit("free"), 1);
  assert.equal(getPlanStoreLimit("growth"), 5);
  assert.equal(getPlanStoreLimit("enterprise"), null);
});

test("discover product detail URL and mapper preserve store scoping, full description, and discount", () => {
  assert.equal(
    ROUTES.discoverProductDetail("prod_core_pro", "qa-test-store"),
    "/discover/products/prod_core_pro?store=qa-test-store",
  );
  assert.equal(
    ROUTES.discoverProductDetail("prod_core_pro"),
    "/discover/products/prod_core_pro",
  );

  const mapped = toProduct({
    id: "prod_94e",
    title: "Ceramic Dripper",
    summary: "Short summary…",
    description: "Full multi-sentence product description with zero mid-sentence truncation.",
    store_slug: "qa-test-store",
    store_name: "QA Test Store",
    category: "physical_goods",
    format: "physical",
    format_label: "Physical",
    price_cents: 4800,
    compare_at_price_cents: 6400,
    currency: "USD",
    rating: 0,
    review_count: 0,
    sales_count: 0,
    is_new: true,
    cover_image: "/img.png",
    cover_alt: "alt",
    tags: ["ceramic"],
    included_specs: [],
    is_live_tenant: true,
  });
  assert.equal(mapped.originalPriceCents, 6400);
  assert.equal(
    mapped.description,
    "Full multi-sentence product description with zero mid-sentence truncation.",
  );
});

test("normalizeCartState computes missing line_total_cents and maps estimated tax/total fields", () => {
  const normalized = normalizeCartState({
    cart_id: "cart_1",
    site_slug: "qa-draft-store",
    currency: "USD",
    items: [
      {
        product_id: "prod_mug",
        sku: "QA-MUG-01",
        title: "QA Stoneware Mug",
        quantity: 2,
        unit_price_cents: 3400,
        line_total_cents: undefined as unknown as number,
      },
    ],
    subtotal_cents: 6800,
    discount_cents: 0,
    shipping_cents: 0,
    tax_cents: undefined as unknown as number,
    total_cents: undefined as unknown as number,
    estimated_tax_cents: 561,
    estimated_total_cents: 7361,
  });

  assert.equal(normalized.items[0]?.line_total_cents, 6800);
  assert.equal(normalized.tax_cents, 561);
  assert.equal(normalized.total_cents, 7361);
});

test("R4-DEF-001: resolveCombinedCheckoutAddress keeps city separate from state and formatCheckoutErrorGuidance strips raw prefixes", async () => {
  const { resolveCombinedCheckoutAddress, formatCheckoutErrorGuidance } = await import(
    "../src/lib/checkout-storage.ts"
  );

  const addr = resolveCombinedCheckoutAddress({
    isDigitalOnly: false,
    isPickup: false,
    slug: "qa-r4-store",
    line1: "400 Congress Ave",
    line2: "Suite 500",
    city: "Austin",
    region: "TX",
    postalCode: "78701",
  });
  assert.equal(addr.combinedCity, "Austin");
  assert.equal(addr.combinedLine1, "400 Congress Ave");
  assert.equal(addr.effectivePostal, "78701");

  const stripeGuidance = formatCheckoutErrorGuidance(
    new Error("bad request: payment_intent_id is required to complete Stripe checkout"),
  );
  assert.equal(stripeGuidance.title, "Card payment not initialized");
  assert.doesNotMatch(stripeGuidance.message, /bad request:|payment_intent_id/i);

  const genericGuidance = formatCheckoutErrorGuidance(
    new Error("conflict: insufficient available inventory"),
  );
  assert.equal(genericGuidance.message, "insufficient available inventory");
});

test("R5-FEAT-001: product variants generator and validator enforce unique non-base SKUs and clean payloads", async () => {
  const { generateVariantDraftsFromOptions, validateAndBuildVariantPayloads } = await import(
    "../src/lib/product-variants.ts"
  );

  const generated = generateVariantDraftsFromOptions({
    optionGroups: [
      { name: "Size", values: ["500ml", "800ml"] },
      { name: "Color", values: ["Ivory", "Cobalt"] },
    ],
    baseSku: "CARAFE-01",
    basePriceDollars: "42.00",
  });
  assert.equal(generated.length, 4);
  assert.equal(generated[0]?.label, "500ml / Ivory");
  assert.equal(generated[3]?.label, "800ml / Cobalt");
  assert.equal(new Set(generated.map((v) => v.sku)).size, 4);

  const built = validateAndBuildVariantPayloads(generated, "CARAFE-01");
  assert.equal(built.error, null);
  assert.equal(built.payloads.length, 4);
  assert.equal(built.payloads[0]?.price_cents, 4200);
  assert.equal(built.payloads[0]?.min_qty, 1);

  const dup = validateAndBuildVariantPayloads(
    [
      { ...generated[0]!, sku: "CARAFE-01" },
    ],
    "CARAFE-01",
  );
  assert.match(dup.error ?? "", /must differ from the main product SKU/i);
});

test("Order Workspace Schemas: parcel, local pickup, local delivery, and digital resolve distinct schemas", async () => {
  const { resolveOrderFulfillmentSchema, normalizeOrderWorkspaceSection } = await import(
    "../src/lib/order-schemas.ts"
  );

  const parcel = resolveOrderFulfillmentSchema({
    delivery_method: "standard",
    shipping_address: {
      label: "Buyer",
      line1: "400 Congress Ave",
      city: "Austin",
      state: "TX",
      postal_code: "78701",
      country: "US",
    },
  });
  assert.equal(parcel.kind, "parcel_shipping");
  assert.equal(parcel.showLocalOpsBanner, false);
  assert.equal(parcel.defaultFulfillmentMethod, "carrier");

  const pickup = resolveOrderFulfillmentSchema({
    delivery_method: "local_pickup",
    shipping_address: { label: "Buyer", line1: "Store Pickup", city: "Austin", postal_code: "78701", country: "US" },
  });
  assert.equal(pickup.kind, "local_pickup");
  assert.equal(pickup.showLocalOpsBanner, true);

  const localCourier = resolveOrderFulfillmentSchema({
    delivery_method: "local_courier_uber",
    shipping_address: { label: "Buyer", line1: "400 Congress Ave", city: "Austin", postal_code: "78701", country: "US" },
  });
  assert.equal(localCourier.kind, "local_delivery");
  assert.equal(localCourier.defaultFulfillmentMethod, "local_courier");

  const digital = resolveOrderFulfillmentSchema({
    delivery_method: undefined,
    shipping_address: { label: "Digital Delivery", line1: "Digital Delivery", city: "Online", postal_code: "00000", country: "US" },
  });
  assert.equal(digital.kind, "digital");
  assert.equal(digital.showFulfillmentPage, false);

  assert.equal(normalizeOrderWorkspaceSection("fulfillment"), "fulfillment");
  assert.equal(normalizeOrderWorkspaceSection("picking"), "picking");
  assert.equal(normalizeOrderWorkspaceSection("returns"), "returns");
  assert.equal(normalizeOrderWorkspaceSection(undefined), "overview");
});
