// [LAYER: UI]
import test from "node:test";
import assert from "node:assert/strict";
import {
  formatFriendlyPromoError,
  formatPromoOfferLabel,
  loadSavedPromo,
  savePromo,
  clearSavedPromo,
} from "../src/lib/checkout-storage.ts";

test("formatPromoOfferLabel formats percent and fixed discounts cleanly", () => {
  assert.equal(formatPromoOfferLabel({ kind: "percent_bps", value: 2000 }, "USD"), "20% off");
  assert.equal(
    formatPromoOfferLabel({ kind: "percent_bps", value: 10000, max_discount_cents: 5000 }, "USD"),
    "100% off (up to $50.00)",
  );
  assert.equal(formatPromoOfferLabel({ kind: "fixed_cents", value: 1500 }, "USD"), "$15.00 off");
  assert.equal(formatPromoOfferLabel({}, "USD"), null);
});

test("formatFriendlyPromoError translates raw backend promo errors for shoppers", () => {
  assert.equal(
    formatFriendlyPromoError("order subtotal 1800 is below promotion minimum 3000", "USD"),
    "Add $12.00 more to your cart to use this code (minimum $30.00).",
  );
  assert.equal(
    formatFriendlyPromoError("promotion 'VIP99' not found", "USD"),
    "We couldn't find promo code \"VIP99\". Double-check the spelling and try again.",
  );
  assert.equal(formatFriendlyPromoError("promotion 'OLD' has expired"), "This promo code has expired.");
  assert.equal(
    formatFriendlyPromoError("promotion 'CAP' reached its usage limit"),
    "This promo code has reached its redemption limit.",
  );
});

test("savePromo, loadSavedPromo, and clearSavedPromo preserve promo metadata", () => {
  const store = new Map<string, string>();
  globalThis.sessionStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  } as unknown as Storage;

  savePromo(
    "heya-eggs",
    { code: "VIP20", discount_cents: 400, kind: "percent_bps", value: 2000, min_order_cents: 1000 },
    "cart_1",
  );
  const loaded = loadSavedPromo("heya-eggs", "cart_1");
  assert.deepEqual(loaded, {
    code: "VIP20",
    discount_cents: 400,
    kind: "percent_bps",
    value: 2000,
    min_order_cents: 1000,
  });
  clearSavedPromo("heya-eggs", "cart_1");
  assert.equal(loadSavedPromo("heya-eggs", "cart_1"), null);
});
