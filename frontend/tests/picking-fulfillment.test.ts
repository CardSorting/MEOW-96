// [LAYER: UI]
import assert from "node:assert/strict";
import test from "node:test";
import {
  assignStagingLocation,
  buildBatchWavePickList,
  buildSubstitutionSmsDraft,
  compareNatural,
  computePickProgress,
  createPickSession,
  deletePickSession,
  listPickSessions,
  loadPickSession,
  planPickPath,
  recordItemPick,
  recordItemShortPick,
  recordItemSubstitution,
  resolveSubstitutionApproval,
  savePickSession,
  type PickLineItemInput,
} from "../src/lib/picking-fulfillment.ts";

function installMockLocalStorage() {
  const store = new Map<string, string>();
  const mock = {
    get length() {
      return store.size;
    },
    key(i: number) {
      return Array.from(store.keys())[i] ?? null;
    },
    getItem(k: string) {
      return store.get(k) ?? null;
    },
    setItem(k: string, v: string) {
      store.set(k, String(v));
    },
    removeItem(k: string) {
      store.delete(k);
    },
    clear() {
      store.clear();
    },
  };
  Object.defineProperty(globalThis, "localStorage", {
    value: mock,
    configurable: true,
    writable: true,
  });
  return store;
}

test("compareNatural sorts alphanumeric aisles and bins naturally", () => {
  assert.ok(compareNatural("Aisle 2", "Aisle 10") < 0);
  assert.ok(compareNatural("B2", "B12") < 0);
  assert.equal(compareNatural("A-01", "a-1"), 0);
});

test("planPickPath orders Backroom -> Ambient (heavy/standard before fragile, natural aisle/bin) -> Chilled -> Frozen -> Hot Expo -> Front Counter", () => {
  const input: PickLineItemInput[] = [
    { sku: "HOT-1", title: "Rotisserie Chicken", qtyRequested: 1, zone: "hot_expo" },
    { sku: "FRZ-1", title: "Vanilla Ice Cream", qtyRequested: 1, zone: "frozen", aisle: "F1" },
    { sku: "AMB-FRAG", title: "Glass Olive Oil", qtyRequested: 1, zone: "ambient_aisle", aisle: "1", bin: "A", fragile: true },
    { sku: "AMB-A10", title: "Pasta", qtyRequested: 2, zone: "ambient_aisle", aisle: "10", bin: "B2" },
    { sku: "AMB-A2", title: "Rice", qtyRequested: 1, zone: "ambient_aisle", aisle: "2", bin: "B1" },
    { sku: "AMB-HVY", title: "24pk Water", qtyRequested: 1, zone: "ambient_aisle", aisle: "8", heavy: true },
    { sku: "CHL-1", title: "Whole Milk", qtyRequested: 1, zone: "chilled", aisle: "C2" },
    { sku: "FC-1", title: "Fresh Espresso", qtyRequested: 1, zone: "front_counter" },
    { sku: "BR-1", title: "Bulk Flour Case", qtyRequested: 1, zone: "backroom", aisle: "R1", heavy: true },
  ];

  const planned = planPickPath(input);
  const skus = planned.map((stop) => stop.item.sku);

  assert.deepEqual(skus, [
    "BR-1",      // backroom first
    "AMB-HVY",   // ambient heavy before standard/fragile
    "AMB-A2",    // ambient standard Aisle 2 before Aisle 10
    "AMB-A10",   // ambient standard Aisle 10
    "AMB-FRAG",  // ambient fragile after heavy & standard
    "CHL-1",     // chilled
    "FRZ-1",     // frozen
    "HOT-1",     // hot expo near very end
    "FC-1",      // front counter last
  ]);

  assert.equal(planned[0].sequence, 1);
  assert.equal(planned[planned.length - 1].sequence, 9);
  assert.match(planned[planned.length - 2].handlingNote, /heat/i);
  assert.match(planned[planned.length - 3].handlingNote, /frozen/i);
  // Original array must remain unmutated
  assert.equal(input[0].sku, "HOT-1");
});

test("buildBatchWavePickList consolidates identical SKUs across orders with per-order tote allocations", () => {
  const wave = buildBatchWavePickList(
    [
      {
        orderId: "A42",
        orderLabel: "Order #A42",
        slotIso: "2026-06-10T16:00:00.000Z",
        items: [
          { sku: "MILK-1G", title: "Whole Milk 1 Gal", qtyRequested: 2, zone: "chilled", aisle: "C1" },
          { sku: "BREAD-S", title: "Sourdough Loaf", qtyRequested: 1, zone: "ambient_aisle", aisle: "3" },
        ],
      },
      {
        orderId: "B19",
        orderLabel: "Order #B19",
        slotIso: "2026-06-10T16:00:00.000Z",
        items: [
          { sku: "MILK-1G", title: "Whole Milk 1 Gal", qtyRequested: 1, zone: "chilled", aisle: "C1" },
          { sku: "ICECREAM", title: "Mint Chip Pint", qtyRequested: 2, zone: "frozen", aisle: "F3" },
        ],
      },
    ],
    { waveId: "wave-4pm", nowIso: "2026-06-10T15:30:00.000Z" },
  );

  assert.equal(wave.waveId, "wave-4pm");
  assert.equal(wave.orderCount, 2);
  assert.equal(wave.uniqueSkuCount, 3);
  assert.equal(wave.totalUnits, 6);
  assert.deepEqual(
    wave.lines.map((l) => l.sku),
    ["BREAD-S", "MILK-1G", "ICECREAM"],
  );

  const milkLine = wave.lines.find((l) => l.sku === "MILK-1G");
  assert.ok(milkLine);
  assert.equal(milkLine.totalQty, 3);
  assert.equal(
    milkLine.allocationSummary,
    "Order #A42 -> Tote 1 (x2), Order #B19 -> Tote 2 (x1)",
  );
  assert.equal(milkLine.allocations.length, 2);
});

test("pick session state machine handles picks, substitution policies, customer approval, short picks, and progress", () => {
  let session = createPickSession({
    orderId: "ORD-100",
    storeSlug: "downtown-market",
    strategy: "zone_aisle",
    nowIso: "2026-06-10T12:00:00.000Z",
    items: [
      { sku: "SKU-1", title: "Oat Milk", qtyRequested: 2, zone: "chilled", substitutionPolicy: "allow_similar" },
      { sku: "SKU-2", title: "Organic Eggs", qtyRequested: 1, zone: "chilled", substitutionPolicy: "contact_customer" },
      { sku: "SKU-3", title: "Gluten-Free Bagels", qtyRequested: 1, zone: "ambient_aisle", substitutionPolicy: "refund_item" },
      { sku: "SKU-4", title: "Hot Soup", qtyRequested: 1, zone: "hot_expo" },
    ],
  });

  // Refund-only item rejects substitution unless explicitly overridden
  assert.throws(
    () =>
      recordItemSubstitution(session, "SKU-3", {
        replacementSku: "SKU-3B",
        replacementTitle: "Regular Bagels",
      }),
    /refund_item/i,
  );

  // Short-pick refund_item due to out_of_stock
  session = recordItemShortPick(session, "SKU-3", {
    reason: "out_of_stock",
    associateName: "Maya",
    nowIso: "2026-06-10T12:02:00.000Z",
  });
  assert.equal(session.items.find((i) => i.sku === "SKU-3")?.status, "short_picked");

  // Auto-approved substitution for allow_similar
  session = recordItemSubstitution(session, "SKU-1", {
    replacementSku: "SKU-1-ALT",
    replacementTitle: "Barista Oat Milk",
    priceDeltaCents: 150,
    associateName: "Maya",
    nowIso: "2026-06-10T12:03:00.000Z",
  });
  assert.equal(session.items.find((i) => i.sku === "SKU-1")?.substitution?.approvalStatus, "auto_approved");

  // Pending-customer substitution for contact_customer blocks readyToStage
  session = recordItemSubstitution(session, "SKU-2", {
    replacementSku: "SKU-2-ALT",
    replacementTitle: "Pasture-Raised Eggs",
    priceDeltaCents: 200,
    associateName: "Maya",
    nowIso: "2026-06-10T12:04:00.000Z",
  });
  session = recordItemPick(session, "SKU-4", {
    associateName: "Maya",
    nowIso: "2026-06-10T12:05:00.000Z",
  });

  let progress = computePickProgress(session);
  assert.equal(progress.awaitingCustomerApprovalLines, 1);
  assert.equal(progress.missingCount, 1);
  assert.equal(progress.readyToStage, false);
  assert.equal(progress.percentComplete, 75);

  // Cannot stage while waiting for customer approval
  assert.throws(
    () =>
      assignStagingLocation(session, {
        binCode: "CHILL-04",
        zone: "chilled",
        bagCount: 2,
        associateName: "Maya",
        sealed: true,
      }),
    /cannot stage/i,
  );

  // Customer approves substitution -> readyToStage becomes true
  session = resolveSubstitutionApproval(session, "SKU-2", true, "2026-06-10T12:06:00.000Z");
  progress = computePickProgress(session);
  assert.equal(progress.readyToStage, true);
  assert.equal(progress.percentComplete, 100);
  assert.equal(progress.priceDeltaCents, 350);
  assert.equal(session.status, "ready_to_stage");
});

test("resolveSubstitutionApproval transitions declined substitution to short_picked and restores qtyPicked if re-approved", () => {
  let session = createPickSession({
    orderId: "ORD-101",
    storeSlug: "downtown-market",
    items: [
      { sku: "EGGS", title: "Large Eggs", qtyRequested: 2, zone: "chilled", substitutionPolicy: "contact_customer" },
    ],
  });

  session = recordItemSubstitution(session, "EGGS", {
    replacementSku: "EGGS-M",
    replacementTitle: "Medium Eggs",
    qtyReplaced: 2,
  });
  session = resolveSubstitutionApproval(session, "EGGS", false);
  let item = session.items[0];
  assert.equal(item.status, "short_picked");
  assert.equal(item.qtyPicked, 0);
  assert.equal(item.substitution?.approvalStatus, "declined");
  assert.equal(item.shortPick?.reason, "out_of_stock");
  assert.equal(computePickProgress(session).readyToStage, true);

  // Re-approving restores qtyPicked to qtyReplaced
  session = resolveSubstitutionApproval(session, "EGGS", true);
  item = session.items[0];
  assert.equal(item.status, "substituted");
  assert.equal(item.qtyPicked, 2);
  assert.equal(item.substitution?.approvalStatus, "approved");
});

test("recordItemShortPick clamps qtyShort so qtyPicked + qtyShort never exceeds qtyRequested", () => {
  let session = createPickSession({
    orderId: "ORD-102",
    storeSlug: "downtown-market",
    items: [{ sku: "APPLES", title: "Honeycrisp Apples", qtyRequested: 3, zone: "ambient_aisle" }],
  });

  session = recordItemShortPick(session, "APPLES", {
    reason: "damaged",
    qtyPicked: 2,
    qtyShort: 3, // exceeds remaining (3 - 2 = 1)
  });

  const item = session.items[0];
  assert.equal(item.qtyPicked, 2);
  assert.equal(item.shortPick?.qtyShort, 1);
  assert.equal(item.qtyPicked + (item.shortPick?.qtyShort ?? 0), item.qtyRequested);
});

test("buildSubstitutionSmsDraft sanitizes phone, strips repeated unsafe schemes, and uses standard ?body=", () => {
  const draft = buildSubstitutionSmsDraft(
    "A42\r\n",
    { title: "javascript:javascript:data:alert(1) Whole Milk" },
    { title: "Organic 2% Milk", priceDeltaCents: 125 },
    "+1 (555) 234-5678",
  );

  assert.equal(draft.isValidPhone, true);
  assert.equal(draft.phoneNormalized, "+15552345678");
  assert.ok(draft.smsHref.startsWith("sms:+15552345678?body="));
  assert.doesNotMatch(draft.messageBody, /(?:javascript|data):/i);
  assert.match(draft.messageBody, /\+\$1\.25/);

  const xssPhone = buildSubstitutionSmsDraft(
    "A42",
    { title: "Milk" },
    { title: "Oat Milk", priceDeltaCents: 0 },
    "<script>1234567</script>",
  );
  assert.equal(xssPhone.isValidPhone, false);
  assert.equal(xssPhone.phoneNormalized, "");
  assert.equal(xssPhone.smsHref, "");

  const badPhone = buildSubstitutionSmsDraft(
    "A42",
    { title: "Milk" },
    { title: "Oat Milk", priceDeltaCents: 0 },
    "123",
  );
  assert.equal(badPhone.isValidPhone, false);
  assert.equal(badPhone.smsHref, "");
  assert.match(badPhone.messageBody, /no extra charge/);
});

test("assignStagingLocation persists to localStorage and storage loaders recover from corruption safely", () => {
  const rawStore = installMockLocalStorage();

  let session = createPickSession({
    orderId: "ORD-500",
    storeSlug: "north-bistro",
    items: [{ sku: "SOUP", title: "Tomato Soup", qtyRequested: 1, zone: "hot_expo" }],
    nowIso: "2026-06-10T14:00:00.000Z",
  });
  session = recordItemPick(session, "SOUP", { associateName: "Alex", nowIso: "2026-06-10T14:05:00.000Z" });

  const staged = assignStagingLocation(session, {
    binCode: "HOT-SHELF-2",
    zone: "hot_expo",
    bagCount: 2,
    associateName: "Alex",
    sealed: true,
    nowIso: "2026-06-10T14:06:00.000Z",
  });

  assert.equal(staged.status, "staged");
  assert.equal(staged.staging?.binCode, "HOT-SHELF-2");
  assert.equal(staged.staging?.sealed, true);

  const reloaded = loadPickSession("north-bistro", "ORD-500");
  assert.ok(reloaded);
  assert.equal(reloaded.staging?.binCode, "HOT-SHELF-2");

  // Inject corrupted JSON & invalid schema into the same store prefix
  rawStore.set("galxai_pick_session_v1:north-bistro:CORRUPT_JSON", "{not-valid-json");
  rawStore.set("galxai_pick_session_v1:north-bistro:BAD_SCHEMA", JSON.stringify({ schemaVersion: 99 }));

  assert.equal(loadPickSession("north-bistro", "CORRUPT_JSON"), null);
  assert.equal(loadPickSession("north-bistro", "BAD_SCHEMA"), null);

  const list = listPickSessions("north-bistro");
  assert.equal(list.length, 1);
  assert.equal(list[0].orderId, "ORD-500");

  assert.equal(savePickSession(staged), true);
  assert.equal(deletePickSession("north-bistro", "ORD-500"), true);
  assert.equal(loadPickSession("north-bistro", "ORD-500"), null);
});
