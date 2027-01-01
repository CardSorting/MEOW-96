// [LAYER: UI]
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import {
  computeCartEstimatedTotalCents,
  countActiveCatalogFilters,
  formatMobileItemCount,
  getMessengerMobileOffsetClass,
  getStorefrontMainBottomPaddingClass,
  hasMobileStickyActionBar,
  STICKY_MOBILE_ACTION_BAR_CLASS,
} from "../src/components/storefront/storefrontMobileHelpers.ts";

const FRONTEND_ROOT = resolve(import.meta.dirname, "..");

function readFrontendFile(relPath: string): string {
  return readFileSync(resolve(FRONTEND_ROOT, relPath), "utf8");
}

test("hasMobileStickyActionBar detects routes with sticky mobile purchase/checkout/event bars", () => {
  // Product detail pages have sticky Buy Box bar
  assert.equal(hasMobileStickyActionBar("/store/aurora/products/mug-01"), true);
  assert.equal(hasMobileStickyActionBar("/store/aurora/products/mug-01/"), true);
  assert.equal(hasMobileStickyActionBar("/store/aurora/products/mug-01?variant=blue"), true);

  // Event detail pages have sticky Reserve / Get Tickets bar
  assert.equal(hasMobileStickyActionBar("/store/aurora/events/spring-workshop"), true);
  assert.equal(hasMobileStickyActionBar("/store/aurora/events/spring-workshop?ref=ig"), true);

  // Cart page has sticky Checkout bar when cart has items (or unknown count)
  assert.equal(hasMobileStickyActionBar("/store/aurora/cart", 2), true);
  assert.equal(hasMobileStickyActionBar("/store/aurora/cart"), true);
  assert.equal(hasMobileStickyActionBar("/store/aurora/cart", 0), false);

  // Link-in-Bio pages have sticky purchase / drop / checkout bars
  assert.equal(hasMobileStickyActionBar("/store/aurora/bio", 2), true);
  assert.equal(hasMobileStickyActionBar("/store/aurora/bio", 0), false);
  assert.equal(hasMobileStickyActionBar("/store/aurora/bio"), false);
  assert.equal(hasMobileStickyActionBar("/store/aurora/bio/item/hoodie-1"), true);
  assert.equal(hasMobileStickyActionBar("/store/aurora/bio/drop"), true);
  assert.equal(hasMobileStickyActionBar("/store/aurora/bio/bag", 1), true);
  assert.equal(hasMobileStickyActionBar("/store/aurora/bio/bag", 0), false);

  // Listing, home, checkout, bookings, account pages do NOT have a sticky bar
  assert.equal(hasMobileStickyActionBar("/store/aurora"), false);
  assert.equal(hasMobileStickyActionBar("/store/aurora/products"), false);
  assert.equal(hasMobileStickyActionBar("/store/aurora/products/"), false);
  assert.equal(hasMobileStickyActionBar("/store/aurora/collections/mugs"), false);
  assert.equal(hasMobileStickyActionBar("/store/aurora/events"), false);
  assert.equal(hasMobileStickyActionBar("/store/aurora/bookings"), false);
  assert.equal(hasMobileStickyActionBar("/store/aurora/checkout"), false);
  assert.equal(hasMobileStickyActionBar(undefined), false);
});

test("getMessengerMobileOffsetClass elevates launcher above sticky action bars with safe-area support", () => {
  const elevated = getMessengerMobileOffsetClass({
    pagePath: "/store/aurora/products/ceramic-mug",
    cartItemCount: 1,
  });
  const standard = getMessengerMobileOffsetClass({
    pagePath: "/store/aurora/products",
    cartItemCount: 1,
  });
  const emptyCart = getMessengerMobileOffsetClass({
    pagePath: "/store/aurora/cart",
    cartItemCount: 0,
  });
  const filledCart = getMessengerMobileOffsetClass({
    pagePath: "/store/aurora/cart",
    cartItemCount: 3,
  });

  assert.match(elevated, /bottom-\[calc\(8\.75rem\+env\(safe-area-inset-bottom\)\)\]/);
  assert.match(standard, /bottom-\[calc\(4\.75rem\+env\(safe-area-inset-bottom\)\)\]/);
  assert.equal(emptyCart, standard);
  assert.equal(filledCart, elevated);
  assert.notEqual(elevated, standard);
  assert.match(STICKY_MOBILE_ACTION_BAR_CLASS, /bottom-\[calc\(3\.5rem\+env\(safe-area-inset-bottom\)\)\]/);
});

test("getStorefrontMainBottomPaddingClass reserves extra bottom clearance on sticky-bar routes", () => {
  const productPad = getStorefrontMainBottomPaddingClass({
    pagePath: "/store/aurora/products/item-1",
  });
  const homePad = getStorefrontMainBottomPaddingClass({
    pagePath: "/store/aurora",
  });

  assert.match(productPad, /pb-\[calc\(10rem\+env\(safe-area-inset-bottom\)\)\]/);
  assert.match(homePad, /pb-\[calc\(6rem\+env\(safe-area-inset-bottom\)\)\]/);
  assert.notEqual(productPad, homePad);
});

test("countActiveCatalogFilters accurately counts active filters for mobile filter badge", () => {
  assert.equal(countActiveCatalogFilters({}), 0);
  assert.equal(
    countActiveCatalogFilters({
      categoryId: "",
      query: "   ",
      selectedTag: "",
      priceBand: "all",
      inStockOnly: false,
    }),
    0,
  );
  assert.equal(
    countActiveCatalogFilters({
      categoryId: "hoodies",
      query: "cotton",
      selectedTag: "limited",
      priceBand: "50_100",
      inStockOnly: true,
    }),
    5,
  );
  assert.equal(
    countActiveCatalogFilters({
      priceBand: "under_25",
      inStockOnly: true,
    }),
    2,
  );
});

test("cart mobile summary helpers compute totals and format item counts cleanly", () => {
  assert.equal(
    computeCartEstimatedTotalCents({
      subtotalCents: 5000,
      shippingCents: 599,
      taxCents: 400,
      totalCents: 5999,
      appliedPromoDiscountCents: null,
    }),
    5999,
  );

  // With promo applied, clamps subtotal floor at 0 before adding shipping + tax
  assert.equal(
    computeCartEstimatedTotalCents({
      subtotalCents: 5000,
      shippingCents: 599,
      taxCents: 400,
      totalCents: 5999,
      appliedPromoDiscountCents: 1000,
    }),
    4999,
  );
  assert.equal(
    computeCartEstimatedTotalCents({
      subtotalCents: 1000,
      shippingCents: 0,
      taxCents: 0,
      appliedPromoDiscountCents: 2500,
    }),
    0,
  );

  assert.equal(formatMobileItemCount(0), "0 items");
  assert.equal(formatMobileItemCount(1), "1 item");
  assert.equal(formatMobileItemCount(4), "4 items");
  assert.equal(formatMobileItemCount(-3), "0 items");
});

test("storefront mobile surfaces enforce overlay coordination, safe-area insets, and AGENTS.md rules", () => {
  const messenger = readFrontendFile("src/components/storefront/StoreMessengerWidget.tsx");
  assert.ok(messenger.includes("getMessengerMobileOffsetClass"));
  assert.ok(!messenger.includes("fixed bottom-20"), "Messenger must not hardcode bottom-20 collision");
  assert.ok(messenger.includes("env(safe-area-inset-bottom)"));

  const header = readFrontendFile("src/layouts/StorefrontHeader.tsx");
  assert.ok(header.includes("pb-[env(safe-area-inset-bottom)]"));

  const search = readFrontendFile("src/layouts/StorefrontSearchControls.tsx");
  assert.ok(search.includes("text-base"), "Mobile search inputs must use text-base to prevent iOS Safari auto-zoom");

  const catalog = readFrontendFile("src/pages/storefront/StoreCatalogPage.tsx");
  assert.ok(catalog.includes("StoreCatalogMobileFilterSheet"));
  assert.ok(catalog.includes("StoreCatalogMobileFilterBar"));

  const product = readFrontendFile("src/pages/storefront/StoreProductPage.tsx");
  assert.ok(product.includes("STICKY_MOBILE_ACTION_BAR_CLASS"));

  const cart = readFrontendFile("src/pages/storefront/StoreCartPage.tsx");
  assert.ok(cart.includes("STICKY_MOBILE_ACTION_BAR_CLASS"));

  const checkout = readFrontendFile("src/pages/storefront/StoreCheckoutPage.tsx");
  assert.ok(checkout.includes('aria-controls="mobile-order-summary-panel"'));
  assert.ok(checkout.includes("text-base sm:text-sm"));

  const ownedFiles = [
    "src/layouts/StorefrontHeader.tsx",
    "src/layouts/StorefrontLayout.tsx",
    "src/layouts/StorefrontFooter.tsx",
    "src/layouts/StorefrontSearchControls.tsx",
    "src/components/storefront/storefrontMobileHelpers.ts",
    "src/components/storefront/StoreCatalogMobileFilterSheet.tsx",
    "src/components/storefront/StoreMessengerWidget.tsx",
    "src/components/storefront/StoreMessengerChatTab.tsx",
    "src/components/storefront/StoreMessengerHelpTab.tsx",
    "src/components/storefront/StoreMessengerHomeTab.tsx",
    "src/pages/storefront/StoreHomePage.tsx",
    "src/pages/storefront/StoreCatalogPage.tsx",
    "src/pages/storefront/StoreProductPage.tsx",
    "src/pages/storefront/StoreCartPage.tsx",
    "src/pages/storefront/StoreCheckoutPage.tsx",
  ];

  for (const rel of ownedFiles) {
    const src = readFrontendFile(rel);
    assert.ok(src.startsWith("// [LAYER: UI]"), `${rel} must start with // [LAYER: UI]`);
    const lines = src.split("\n").length;
    assert.ok(lines <= 800, `${rel} must be <= 800 lines (got ${lines})`);
  }
});
