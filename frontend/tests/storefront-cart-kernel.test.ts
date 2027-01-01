// [LAYER: UI]
import test from "node:test";
import assert from "node:assert/strict";
import {
  resetBroadcastVersionGuardForTests,
  shouldApplyRemoteCartUpdate,
} from "../src/api/storefront-cart.ts";
import { ApiError } from "../src/api/http.ts";
import {
  cartLineKey,
  createCartMutationScheduler,
  isTransientCartMutationError,
  projectOptimisticCart,
  resolveCartItemStockCap,
  type CoalescedLineMutation,
} from "../src/lib/use-storefront-cart-kernel.ts";
import type { CartStateRecord, CmsProductRecord } from "../src/types/galx.ts";

function makeCart(): CartStateRecord {
  return {
    cart_id: "cart_demo_1",
    site_slug: "demo",
    version: 3,
    currency: "USD",
    items: [
      {
        product_id: "prod_a",
        variant_id: "var_1",
        sku: "SKU-A",
        title: "Alpha",
        quantity: 2,
        unit_price_cents: 1500,
        line_total_cents: 3000,
      },
      {
        product_id: "prod_b",
        variant_id: null,
        sku: "SKU-B",
        title: "Beta",
        quantity: 1,
        unit_price_cents: 2000,
        line_total_cents: 2000,
      },
    ],
    subtotal_cents: 5000,
    discount_cents: 500,
    shipping_cents: 400,
    tax_cents: 300,
    total_cents: 5200,
  };
}

test("projectOptimisticCart updates quantities, removes 0-qty lines, and recomputes totals instantaneously", () => {
  const base = makeCart();
  const keyA = cartLineKey("prod_a", "var_1");
  const keyB = cartLineKey("prod_b", null);

  const updated = projectOptimisticCart(base, { [keyA]: 4, [keyB]: 0 });
  assert.ok(updated);
  assert.equal(updated.items.length, 1);
  assert.equal(updated.items[0].quantity, 4);
  assert.equal(updated.items[0].line_total_cents, 6000);
  assert.equal(updated.subtotal_cents, 6000);
  assert.equal(updated.total_cents, 6000 - 500 + 400 + 300);

  const emptied = projectOptimisticCart(base, { [keyA]: 0, [keyB]: 0 });
  assert.ok(emptied);
  assert.equal(emptied.items.length, 0);
  assert.equal(emptied.subtotal_cents, 0);
  assert.equal(emptied.shipping_cents, 0);
  assert.equal(emptied.tax_cents, 0);
  assert.equal(emptied.total_cents, 0);
});

test("resolveCartItemStockCap prefers variant stock and falls back to product stock", () => {
  const product = {
    product_id: "prod_a",
    available_qty: 10,
    variants: [
      { variant_id: "var_limited", title: "Small", available_qty: 3 },
      { variant_id: "var_untracked", title: "Large" },
    ],
  } as unknown as CmsProductRecord;

  assert.equal(resolveCartItemStockCap(product, "var_limited"), 3);
  assert.equal(resolveCartItemStockCap(product, "var_untracked"), 10);
  assert.equal(resolveCartItemStockCap(product, null), 10);
  assert.equal(resolveCartItemStockCap(undefined, null), undefined);
});

test("createCartMutationScheduler coalesces rapid same-line taps while preserving FIFO across distinct lines", async () => {
  const executed: Array<{ key: string; qty: number }> = [];
  let releaseFirst!: () => void;
  let firstGate = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });
  let callCount = 0;

  const scheduler = createCartMutationScheduler({
    onSyncingChange: () => {},
    execute: async (op: CoalescedLineMutation) => {
      callCount += 1;
      executed.push({ key: op.key, qty: op.targetQty });
      if (callCount === 1) {
        await firstGate;
      }
    },
  });

  // First click starts immediately; rapid clicks 3 -> 4 -> 5 coalesce into a single 5
  scheduler.enqueue({ key: "a", productId: "prod_a", targetQty: 2 });
  scheduler.enqueue({ key: "a", productId: "prod_a", targetQty: 3 });
  scheduler.enqueue({ key: "b", productId: "prod_b", targetQty: 2 });
  scheduler.enqueue({ key: "a", productId: "prod_a", targetQty: 4 });
  scheduler.enqueue({ key: "a", productId: "prod_a", targetQty: 5 });

  releaseFirst();
  await scheduler.flush();

  assert.deepEqual(executed, [
    { key: "a", qty: 2 },
    { key: "a", qty: 5 },
    { key: "b", qty: 2 },
  ]);
  // Subsequent flush resolves immediately when idle
  await scheduler.flush();
});

test("isTransientCartMutationError classifies 502/503/504 and TypeError as transient without retrying 4xx", () => {
  assert.equal(isTransientCartMutationError(new ApiError("Service Unavailable", 503)), true);
  assert.equal(isTransientCartMutationError(new ApiError("Bad Gateway", 502)), true);
  assert.equal(isTransientCartMutationError(new ApiError("Gateway Timeout", 504)), true);
  assert.equal(isTransientCartMutationError(new TypeError("Failed to fetch")), true);
  assert.equal(isTransientCartMutationError(new ApiError("Conflict", 409)), false);
  assert.equal(isTransientCartMutationError(new ApiError("Bad Request", 400)), false);
  assert.equal(isTransientCartMutationError(new ApiError("Unprocessable", 422)), false);
});

test("createCartMutationScheduler cancelKey prevents Undo from being erased by a queued delete", async () => {
  const executed: Array<{ key: string; qty: number }> = [];
  let releaseFirst!: () => void;
  const firstGate = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });

  const scheduler = createCartMutationScheduler({
    onSyncingChange: () => {},
    execute: async (op: CoalescedLineMutation) => {
      executed.push({ key: op.key, qty: op.targetQty });
      if (executed.length === 1) {
        await firstGate;
      }
    },
  });

  // Unrelated item holds the FIFO lane while user deletes line "a" then immediately clicks Undo
  scheduler.enqueue({ key: "other", productId: "prod_other", targetQty: 3 });
  scheduler.enqueue({ key: "a", productId: "prod_a", targetQty: 0 });
  const cancelled = scheduler.cancelKey("a");
  assert.equal(cancelled, true);
  assert.equal(scheduler.cancelKey("a"), false);

  releaseFirst();
  await scheduler.flush();

  assert.deepEqual(executed, [{ key: "other", qty: 3 }]);
});

test("shouldApplyRemoteCartUpdate rejects stale out-of-order BroadcastChannel regressions", () => {
  resetBroadcastVersionGuardForTests();
  assert.equal(shouldApplyRemoteCartUpdate("demo", 5, 4), false);
  assert.equal(shouldApplyRemoteCartUpdate("demo", 5, 6), true);
  // Out-of-order message carrying version 5 after version 6 was already accepted must be dropped
  assert.equal(shouldApplyRemoteCartUpdate("demo", undefined, 5), false);
  assert.equal(shouldApplyRemoteCartUpdate("demo", undefined, 7), true);
});

test("BENCH: 50 rapid same-line taps coalesce down to 2 network calls (96% wire reduction)", async () => {
  let networkCalls = 0;
  let finalQty = 0;
  let releaseFirst!: () => void;
  const firstGate = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });

  const scheduler = createCartMutationScheduler({
    onSyncingChange: () => {},
    execute: async (op: CoalescedLineMutation) => {
      networkCalls += 1;
      finalQty = op.targetQty;
      if (networkCalls === 1) {
        await firstGate;
      }
    },
  });

  for (let q = 2; q <= 51; q += 1) {
    scheduler.enqueue({ key: "hot-line", productId: "prod_hot", targetQty: q });
  }
  releaseFirst();
  await scheduler.flush();

  assert.equal(networkCalls, 2);
  assert.equal(finalQty, 51);
  console.log(
    `BENCH[frontend_burst_coalescing]: taps=50 network_calls=${networkCalls} wire_reduction=${(((50 - networkCalls) / 50) * 100).toFixed(1)}% final_qty=${finalQty}`,
  );
});
