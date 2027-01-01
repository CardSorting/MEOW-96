// [LAYER: UI]
import assert from "node:assert/strict";
import test from "node:test";
import {
  appendCustodyEvent,
  canTransitionCustodyStage,
  createLastMileContract,
  deleteLastMileContract,
  evaluateContractSla,
  generateHandoffPin,
  listLastMileContracts,
  loadLastMileContract,
  saveLastMileContract,
  verifyContractChain,
  type CreateContractInput,
} from "../src/lib/last-mile-contracts.ts";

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

function makeBaseDeliveryInput(overrides?: Partial<CreateContractInput>): CreateContractInput {
  return {
    contractId: "lmc_test_001",
    orderId: "ORD-9001",
    storeSlug: "green-grocer",
    fulfillmentChannel: "merchant_fleet",
    sla: {
      pickupWindowStartIso: "2026-06-10T12:15:00.000Z",
      pickupWindowEndIso: "2026-06-10T12:30:00.000Z",
      deliveryPromiseByIso: "2026-06-10T13:00:00.000Z",
      maxHoldMinutes: 30,
      temperatureClass: "chilled",
      fragilityClass: "standard",
    },
    consumerTerms: {
      handoffPreference: "pin_verified_handoff",
      substitutionPreference: "allow_similar",
    },
    nowIso: "2026-06-10T12:00:00.000Z",
    ...overrides,
  };
}

test("generateHandoffPin is deterministic and always 4 numeric digits", () => {
  const pin1 = generateHandoffPin("ORD-9001", "lmc_test_001");
  const pin2 = generateHandoffPin("ORD-9001", "lmc_test_001");
  const pinOther = generateHandoffPin("ORD-9002", "lmc_test_001");

  assert.equal(pin1, pin2);
  assert.match(pin1, /^\d{4}$/);
  assert.notEqual(pin1, pinOther);
});

test("createLastMileContract enforces safeDropConsent for leave_at_door_photo and sanitized proxyRecipient for proxy_pickup", () => {
  assert.throws(
    () =>
      createLastMileContract(
        makeBaseDeliveryInput({
          consumerTerms: {
            handoffPreference: "leave_at_door_photo",
            substitutionPreference: "refund_item",
            safeDropConsent: { granted: false },
          },
        }),
      ),
    /safeDropConsent/i,
  );

  assert.throws(
    () =>
      createLastMileContract(
        makeBaseDeliveryInput({
          fulfillmentChannel: "customer_pickup",
          consumerTerms: {
            handoffPreference: "proxy_pickup",
            substitutionPreference: "allow_similar",
            proxyRecipient: { name: "   " },
          },
        }),
      ),
    /proxyRecipient/i,
  );

  const proxyContract = createLastMileContract(
    makeBaseDeliveryInput({
      fulfillmentChannel: "customer_pickup",
      consumerTerms: {
        handoffPreference: "proxy_pickup",
        substitutionPreference: "allow_similar",
        proxyRecipient: { name: "javascript:alert(1) Jordan Lee", relationship: "Spouse\r\n" },
      },
    }),
  );
  assert.doesNotMatch(proxyContract.consumerTerms.proxyRecipient?.name ?? "", /javascript:/i);
  assert.equal(proxyContract.consumerTerms.proxyRecipient?.relationship, "Spouse");
});

test("custody state machine enforces valid delivery transitions, rejects illegal jumps, and requires proof at handoff", () => {
  let contract = createLastMileContract(makeBaseDeliveryInput());

  // Illegal jump: created -> in_transit
  assert.equal(canTransitionCustodyStage("merchant_fleet", "created", "in_transit"), false);
  assert.throws(
    () =>
      appendCustodyEvent(contract, {
        stage: "in_transit",
        actorRole: "carrier",
        actorId: "driver-7",
        timestampIso: "2026-06-10T12:10:00.000Z",
      }),
    /Illegal custody transition/i,
  );

  contract = appendCustodyEvent(contract, {
    stage: "merchant_staged",
    actorRole: "merchant",
    actorId: "assoc-1",
    timestampIso: "2026-06-10T12:12:00.000Z",
    proof: { measuredTempC: 4.0 },
  });
  contract = appendCustodyEvent(contract, {
    stage: "carrier_accepted",
    actorRole: "carrier",
    actorId: "driver-7",
    timestampIso: "2026-06-10T12:14:00.000Z",
  });
  contract = appendCustodyEvent(contract, {
    stage: "carrier_pickup_verified",
    actorRole: "carrier",
    actorId: "driver-7",
    timestampIso: "2026-06-10T12:20:00.000Z",
    proof: { measuredTempC: 4.2 },
  });
  contract = appendCustodyEvent(contract, {
    stage: "in_transit",
    actorRole: "carrier",
    actorId: "driver-7",
    timestampIso: "2026-06-10T12:25:00.000Z",
  });

  // Handoff without proof or wrong PIN is rejected
  assert.throws(
    () =>
      appendCustodyEvent(contract, {
        stage: "recipient_handoff_verified",
        actorRole: "carrier",
        actorId: "driver-7",
        timestampIso: "2026-06-10T12:45:00.000Z",
      }),
    /proof/i,
  );
  assert.throws(
    () =>
      appendCustodyEvent(contract, {
        stage: "recipient_handoff_verified",
        actorRole: "carrier",
        actorId: "driver-7",
        timestampIso: "2026-06-10T12:45:00.000Z",
        proof: { pinProvided: "0000" === contract.consumerTerms.verificationPin ? "9999" : "0000" },
      }),
    /PIN/i,
  );

  // Valid PIN succeeds
  contract = appendCustodyEvent(contract, {
    stage: "recipient_handoff_verified",
    actorRole: "carrier",
    actorId: "driver-7",
    timestampIso: "2026-06-10T12:45:00.000Z",
    proof: { pinProvided: contract.consumerTerms.verificationPin, measuredTempC: 4.8 },
  });

  const verification = verifyContractChain(contract);
  assert.equal(verification.valid, true);
  assert.equal(verification.verifiedEvents, 6);

  const sla = evaluateContractSla(contract, "2026-06-10T12:50:00.000Z");
  assert.equal(sla.compliant, true);
  assert.equal(sla.liability, "none");
  assert.equal(sla.recommendedRemedy, "none");
});

test("verifyContractChain detects tampering in custody events, timestamps, or contract terms", () => {
  let contract = createLastMileContract(makeBaseDeliveryInput({ fulfillmentChannel: "curbside_pickup" }));
  contract = appendCustodyEvent(contract, {
    stage: "merchant_staged",
    actorRole: "merchant",
    actorId: "assoc-2",
    timestampIso: "2026-06-10T12:10:00.000Z",
  });

  assert.equal(verifyContractChain(contract).valid, true);

  // Tamper with a custody event timestamp
  const tamperedEvent = structuredClone(contract);
  tamperedEvent.custodyChain[1].timestampIso = "2026-06-10T12:05:00.000Z";
  const evCheck = verifyContractChain(tamperedEvent);
  assert.equal(evCheck.valid, false);
  assert.ok(evCheck.errors.some((e) => /hash mismatch/i.test(e)));

  // Tamper with SLA deadline without modifying chain
  const tamperedTerms = structuredClone(contract);
  tamperedTerms.sla.deliveryPromiseByIso = "2026-06-10T15:00:00.000Z";
  const termCheck = verifyContractChain(tamperedTerms);
  assert.equal(termCheck.valid, false);
  assert.ok(termCheck.errors.some((e) => /contractFingerprint/i.test(e)));

  // Appending to a tampered contract is blocked
  assert.throws(
    () =>
      appendCustodyEvent(tamperedTerms, {
        stage: "recipient_handoff_verified",
        actorRole: "merchant",
        actorId: "assoc-2",
        timestampIso: "2026-06-10T12:20:00.000Z",
        proof: { pinProvided: tamperedTerms.consumerTerms.verificationPin },
      }),
    /tampered/i,
  );
});

test("evaluateContractSla attributes merchant, carrier, consumer, and shared liability accurately", () => {
  // 1. Merchant fault: late staging causes late delivery (carrier picked up on time)
  let merchantFault = createLastMileContract(makeBaseDeliveryInput({ contractId: "lmc_merchant" }));
  merchantFault = appendCustodyEvent(merchantFault, {
    stage: "merchant_staged",
    actorRole: "merchant",
    actorId: "assoc-1",
    timestampIso: "2026-06-10T12:25:00.000Z", // 10m past 12:15 start
  });
  merchantFault = appendCustodyEvent(merchantFault, {
    stage: "carrier_accepted",
    actorRole: "carrier",
    actorId: "driver-1",
    timestampIso: "2026-06-10T12:26:00.000Z",
  });
  merchantFault = appendCustodyEvent(merchantFault, {
    stage: "carrier_pickup_verified",
    actorRole: "carrier",
    actorId: "driver-1",
    timestampIso: "2026-06-10T12:28:00.000Z", // before 12:30 pickup window end
  });
  merchantFault = appendCustodyEvent(merchantFault, {
    stage: "in_transit",
    actorRole: "carrier",
    actorId: "driver-1",
    timestampIso: "2026-06-10T12:35:00.000Z",
  });
  merchantFault = appendCustodyEvent(merchantFault, {
    stage: "recipient_handoff_verified",
    actorRole: "carrier",
    actorId: "driver-1",
    timestampIso: "2026-06-10T13:10:00.000Z", // 10m late
    proof: { pinProvided: merchantFault.consumerTerms.verificationPin },
  });
  const mEval = evaluateContractSla(merchantFault, "2026-06-10T13:15:00.000Z");
  assert.equal(mEval.compliant, false);
  assert.equal(mEval.liability, "merchant");
  assert.ok(mEval.breaches.some((b) => b.code === "late_staging"));
  assert.ok(mEval.breaches.some((b) => b.code === "late_delivery"));

  // 2. Carrier fault: staged on time, carrier late + temp excursion in frozen transit
  let carrierFault = createLastMileContract(
    makeBaseDeliveryInput({
      contractId: "lmc_carrier",
      sla: {
        pickupWindowStartIso: "2026-06-10T12:15:00.000Z",
        pickupWindowEndIso: "2026-06-10T12:30:00.000Z",
        deliveryPromiseByIso: "2026-06-10T13:00:00.000Z",
        maxHoldMinutes: 30,
        temperatureClass: "frozen",
        fragilityClass: "standard",
      },
      consumerTerms: {
        handoffPreference: "leave_at_door_photo",
        substitutionPreference: "allow_similar",
        safeDropConsent: { granted: true, safeDropLocation: "Front porch" },
      },
    }),
  );
  carrierFault = appendCustodyEvent(carrierFault, {
    stage: "merchant_staged",
    actorRole: "merchant",
    actorId: "assoc-1",
    timestampIso: "2026-06-10T12:10:00.000Z",
    proof: { measuredTempC: -18 },
  });
  carrierFault = appendCustodyEvent(carrierFault, {
    stage: "carrier_accepted",
    actorRole: "carrier",
    actorId: "driver-2",
    timestampIso: "2026-06-10T12:20:00.000Z",
  });
  carrierFault = appendCustodyEvent(carrierFault, {
    stage: "carrier_pickup_verified",
    actorRole: "carrier",
    actorId: "driver-2",
    timestampIso: "2026-06-10T12:40:00.000Z", // 10m late
    proof: { measuredTempC: -15 },
  });
  carrierFault = appendCustodyEvent(carrierFault, {
    stage: "in_transit",
    actorRole: "carrier",
    actorId: "driver-2",
    timestampIso: "2026-06-10T12:55:00.000Z",
    proof: { measuredTempC: -2 }, // melted! (> -10C)
  });
  carrierFault = appendCustodyEvent(carrierFault, {
    stage: "recipient_handoff_verified",
    actorRole: "carrier",
    actorId: "driver-2",
    timestampIso: "2026-06-10T13:15:00.000Z",
    proof: { photoProofUrl: "https://cdn.example.com/drop-1.jpg", safeDropVerified: true },
  });
  const cEval = evaluateContractSla(carrierFault, "2026-06-10T13:20:00.000Z");
  assert.equal(cEval.compliant, false);
  assert.equal(cEval.liability, "carrier");
  assert.equal(cEval.recommendedRemedy, "full_refund_or_redispatch");
  assert.ok(cEval.breaches.some((b) => b.code === "late_carrier_pickup"));
  assert.ok(cEval.breaches.some((b) => b.code === "temp_excursion"));

  // 3. Consumer fault: pickup order staged on time, customer never picked up past maxHoldMinutes
  let consumerFault = createLastMileContract(
    makeBaseDeliveryInput({
      contractId: "lmc_consumer",
      fulfillmentChannel: "customer_pickup",
      sla: {
        pickupWindowStartIso: "2026-06-10T12:15:00.000Z",
        pickupWindowEndIso: "2026-06-10T12:30:00.000Z",
        deliveryPromiseByIso: "2026-06-10T12:45:00.000Z",
        maxHoldMinutes: 20,
        temperatureClass: "hot",
        fragilityClass: "standard",
      },
    }),
  );
  consumerFault = appendCustodyEvent(consumerFault, {
    stage: "merchant_staged",
    actorRole: "merchant",
    actorId: "assoc-1",
    timestampIso: "2026-06-10T12:10:00.000Z",
    proof: { measuredTempC: 68 },
  });
  const uEval = evaluateContractSla(consumerFault, "2026-06-10T12:45:00.000Z"); // 35m held > 20m max
  assert.equal(uEval.compliant, false);
  assert.equal(uEval.liability, "consumer");
  assert.equal(uEval.recommendedRemedy, "restock_hold");
  assert.ok(uEval.breaches.some((b) => b.code === "hold_expired"));
});

test("persistence saves, loads, lists, deletes, and safely ignores corrupted localStorage records", () => {
  const rawStore = installMockLocalStorage();

  const c1 = createLastMileContract(makeBaseDeliveryInput({ contractId: "lmc_store_1", nowIso: "2026-06-10T12:00:00.000Z" }));
  const c2 = createLastMileContract(makeBaseDeliveryInput({ contractId: "lmc_store_2", nowIso: "2026-06-10T12:05:00.000Z" }));

  assert.equal(saveLastMileContract(c1), true);
  assert.equal(saveLastMileContract(c2), true);

  // Inject corrupt entries
  rawStore.set("galxai_last_mile_contract_v1:green-grocer:CORRUPT", "{broken");
  rawStore.set("galxai_last_mile_contract_v1:green-grocer:INVALID", JSON.stringify({ schemaVersion: 1, contractId: "" }));

  assert.equal(loadLastMileContract("green-grocer", "CORRUPT"), null);
  assert.equal(loadLastMileContract("green-grocer", "INVALID"), null);

  const loaded = loadLastMileContract("green-grocer", "lmc_store_1");
  assert.ok(loaded);
  assert.equal(verifyContractChain(loaded).valid, true);

  const listed = listLastMileContracts("green-grocer");
  assert.equal(listed.length, 2);
  assert.equal(listed[0].contractId, "lmc_store_2"); // newest first

  // Partial/corrupt object missing updatedAtIso or valid custodyChain must be rejected without crashing
  rawStore.set(
    "galxai_last_mile_contract_v1:green-grocer:PARTIAL",
    JSON.stringify({
      schemaVersion: 1,
      contractId: "PARTIAL",
      orderId: "ORD-X",
      storeSlug: "green-grocer",
      fulfillmentChannel: "merchant_fleet",
      currentStage: "created",
      contractFingerprint: "abc",
      custodyChain: [{ seq: 0 }],
      sla: {},
      consumerTerms: {},
    }),
  );
  assert.equal(loadLastMileContract("green-grocer", "PARTIAL"), null);
  assert.equal(listLastMileContracts("green-grocer").length, 2);

  assert.equal(deleteLastMileContract("green-grocer", "lmc_store_1"), true);
  assert.equal(loadLastMileContract("green-grocer", "lmc_store_1"), null);
});

test("hardening: evaluateContractSla handles invalid dates/NaN safely, verifyContractChain catches illegal jumps, and repeated unsafe schemes are stripped", () => {
  const contract = createLastMileContract(
    makeBaseDeliveryInput({
      fulfillmentChannel: "customer_pickup",
      consumerTerms: {
        handoffPreference: "proxy_pickup",
        substitutionPreference: "allow_similar",
        proxyRecipient: { name: "javascript:javascript:data:Sam Rivera" },
      },
    }),
  );
  assert.doesNotMatch(contract.consumerTerms.proxyRecipient?.name ?? "", /(?:javascript|data):/i);

  // Invalid actorRole rejected by appendCustodyEvent
  assert.throws(
    () =>
      appendCustodyEvent(contract, {
        stage: "merchant_staged",
        actorRole: "rogue_role" as unknown as "merchant",
        actorId: "assoc-1",
        timestampIso: "2026-06-10T12:10:00.000Z",
      }),
    /actorRole/i,
  );

  // Illegal stage transition inside chain is caught by verifyContractChain
  const jumped = structuredClone(contract);
  jumped.custodyChain.push({
    seq: 1,
    stage: "in_transit",
    actorRole: "carrier",
    actorId: "driver-x",
    timestampIso: "2026-06-10T12:10:00.000Z",
    prevHash: contract.custodyChain[0].eventHash,
    eventHash: "fakehash",
  });
  const check = verifyContractChain(jumped);
  assert.equal(check.valid, false);
  assert.ok(check.errors.some((e) => /Illegal stage transition/i.test(e)));

  // Corrupted/invalid ISO dates and NaN maxHoldMinutes do not crash evaluateContractSla
  const corruptedSla = structuredClone(contract);
  corruptedSla.sla.pickupWindowStartIso = "not-a-date";
  corruptedSla.sla.maxHoldMinutes = Number.NaN;
  const slaRes = evaluateContractSla(corruptedSla, "2026-06-10T12:20:00.000Z");
  assert.equal(slaRes.compliant, true);
  assert.equal(slaRes.liability, "none");
});
