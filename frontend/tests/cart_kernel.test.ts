// [LAYER: UI]
// Deterministic Frontend Cart Kernel Unit Test Suite (zero wall-clock sleeps).

import assert from "node:assert/strict";
import { test } from "node:test";

import {
  ClientCartKernel,
  deriveCheckoutIdempotencyKey,
  formatMinorMoney,
} from "../src/lib/cartKernel.ts";
import type { Cart, CartRevalidationReport } from "../src/types/meow96.ts";

function makeCart(version: number, qty: number): Cart {
  return {
    cart_id: "crt_1",
    tenant_id: "ten_alpha",
    owner_scope: "guest:g1",
    is_guest: true,
    version,
    currency: "USD",
    items:
      qty > 0
        ? [
            {
              product_id: "prod_1",
              variant_id: "var_m",
              sku: "SKU-M",
              title: "Zenith Shell",
              unit_price_minor: 14_900,
              quantity: qty,
              is_digital: false,
              offer_fingerprint: "ofr:1",
            },
          ]
        : [],
    promo_codes: [],
    subtotal_minor: qty * 14_900,
    item_count: qty,
    status: "active",
  };
}

test("ClientCartKernel automatically reconciles 409 CAS version conflicts without losing user intent", async () => {
  let serverVersion = 1;
  let serverQty = 1;
  let staleAttemptInjected = false;

  const kernel = new ClientCartKernel({
    async fetchCart() {
      return makeCart(serverVersion, serverQty);
    },
    async mutateAddItem(input) {
      if (!staleAttemptInjected) {
        staleAttemptInjected = true;
        serverVersion = 2;
        serverQty = 2;
        return { status: 409, conflict: true };
      }
      assert.equal(input.expected_version, 2, "retry must send freshly hydrated CAS version");
      serverVersion += 1;
      serverQty += input.quantity;
      return { status: 200, cart: makeCart(serverVersion, serverQty) };
    },
    async revalidate() {
      return { overall_valid: true, lines: [], updated_subtotal_minor: serverQty * 14_900 };
    },
  });

  await kernel.hydrate();
  const updated = await kernel.addItem("prod_1", "var_m", 1);
  assert.equal(kernel.casResyncCount, 1);
  assert.equal(updated.version, 3);
  assert.equal(updated.item_count, 3);
});

test("ClientCartKernel coalesces concurrent pre-checkout revalidation calls with deterministic barrier", async () => {
  let calls = 0;
  let release!: () => void;
  const gate = new Promise<void>((r) => {
    release = r;
  });

  const kernel = new ClientCartKernel({
    async fetchCart() {
      return makeCart(1, 1);
    },
    async mutateAddItem() {
      return { status: 200, cart: makeCart(2, 1) };
    },
    async revalidate(): Promise<CartRevalidationReport> {
      calls += 1;
      await gate;
      return { overall_valid: true, lines: [], updated_subtotal_minor: 14_900 };
    },
  });

  const pending = [
    kernel.revalidateCoalesced(),
    kernel.revalidateCoalesced(),
    kernel.revalidateCoalesced(),
    kernel.revalidateCoalesced(),
  ];
  release();
  const results = await Promise.all(pending);

  assert.equal(calls, 1, "4 concurrent revalidations must coalesce into 1 network call");
  assert.equal(kernel.coalescedRevals, 3);
  assert.equal(results.every((r) => r.overall_valid), true);
});

test("formatMinorMoney & deriveCheckoutIdempotencyKey format exact integer minor units", () => {
  assert.equal(formatMinorMoney(14_900, "USD"), "$149.00");
  assert.equal(formatMinorMoney(1_500, "JPY"), "JPY 1,500");
  const key = deriveCheckoutIdempotencyKey(makeCart(4, 2), "stripe");
  assert.match(key, /^chk_ten_alpha_crt_1_v4_stripe_/);
});
