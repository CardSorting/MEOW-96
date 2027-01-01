// [LAYER: UI]
import test from "node:test";
import assert from "node:assert/strict";
import {
  clearCheckoutIdempotencyKey,
  formatCheckoutErrorGuidance,
  getOrCreateCheckoutIdempotencyKey,
  loadConfirmedPaymentIntent,
  saveConfirmedPaymentIntent,
} from "../src/lib/checkout-storage.ts";

function installMockSessionStorage() {
  const store = new Map<string, string>();
  const mock = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
    key: (idx: number) => Array.from(store.keys())[idx] ?? null,
    get length() {
      return store.size;
    },
  };
  Object.defineProperty(globalThis, "sessionStorage", {
    value: mock,
    configurable: true,
    writable: true,
  });
  return store;
}

test("Phase VI.1 P0-FC-01: Checkout idempotency key and confirmed PI remain stable across retries and clear on settlement", () => {
  installMockSessionStorage();
  const sig = "cart_1:1900:0:0::prod_1::1";
  const k1 = getOrCreateCheckoutIdempotencyKey("demo-shop", sig);
  const k2 = getOrCreateCheckoutIdempotencyKey("demo-shop", sig);
  assert.equal(k1, k2, "retries for identical cart signature must reuse identical idempotency_key");

  // Cart signature change produces a distinct idempotency key
  const kChanged = getOrCreateCheckoutIdempotencyKey("demo-shop", "cart_1:3800:0:0::prod_1::2");
  assert.notEqual(k1, kChanged);

  // Confirmed Stripe PaymentIntent survives transient 503 retries until cleared on order placement
  saveConfirmedPaymentIntent("demo-shop", sig, "pi_test_12345");
  assert.equal(loadConfirmedPaymentIntent("demo-shop", sig), "pi_test_12345");

  clearCheckoutIdempotencyKey("demo-shop", sig);
  assert.equal(loadConfirmedPaymentIntent("demo-shop", sig), undefined);
  const kAfterClear = getOrCreateCheckoutIdempotencyKey("demo-shop", sig);
  assert.notEqual(k1, kAfterClear);
});

test("Phase VI.1: Checkout error guidance cleanly separates 503 capacity busy from 429 rate-limit abuse", () => {
  const cap = formatCheckoutErrorGuidance({
    status: 503,
    classification: "capacity",
    retryAfterSecs: 4,
    requestId: "req_abc123",
    message: "checkout capacity (32) is temporarily busy",
  });
  assert.equal(cap.title, "Checkout temporarily busy");
  assert.equal(cap.classification, "capacity");
  assert.equal(cap.retryAfterSecs, 4);
  assert.equal(cap.requestId, "req_abc123");
  assert.equal(cap.retryable, true);
  assert.match(cap.message, /4s/);
  assert.match(cap.message, /cart is saved/i);

  const rl = formatCheckoutErrorGuidance({
    status: 429,
    classification: "abuse",
    retryAfterSecs: 45,
    requestId: "req_rl999",
    message: "too many checkout attempts",
  });
  assert.equal(rl.title, "Too many checkout attempts");
  assert.equal(rl.classification, "abuse");
  assert.equal(rl.retryAfterSecs, 45);
  assert.equal(rl.requestId, "req_rl999");
  assert.match(rl.message, /45s/);
});

test("Phase VI.2: Checkout 409 guidance distinguishes sold-out items from pricing/cart updates", () => {
  const soldOut = formatCheckoutErrorGuidance(
    Object.assign(new Error("cart revalidation requires confirmation (OutOfStock): out of stock"), {
      status: 409,
      requestId: "req_so_1",
    }),
  );
  assert.equal(soldOut.title, "Item just sold out");
  assert.equal(soldOut.retryable, false);
  assert.equal(soldOut.requestId, "req_so_1");
  assert.match(soldOut.message, /refreshed with live stock/i);

  const stale = formatCheckoutErrorGuidance(
    Object.assign(new Error("cart version conflict: expected 2, current 3"), {
      status: 409,
      requestId: "req_stale_2",
    }),
  );
  assert.equal(stale.title, "Cart or pricing updated");
  assert.equal(stale.retryable, true);
  assert.match(stale.message, /refreshed your bag/i);
});
