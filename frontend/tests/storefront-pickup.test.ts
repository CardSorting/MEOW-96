// [LAYER: UI]
import assert from "node:assert/strict";
import test from "node:test";
import {
  buildSafeMapsLinks,
  buildSafeSmsHref,
  buildSafeTelHref,
  computeAsapPickupEta,
  computeHoldExpiration,
  DEFAULT_KITCHEN_PACING,
  DEFAULT_LOCAL_PICKUP_CONFIG,
  formatPickupCode,
  generatePickupSlots,
  getAvailablePickupDates,
  recordCustomerArrivalCheckin,
  saveLocalPickupConfig,
} from "../src/lib/local-commerce-ops.ts";
import { verifyContractChain } from "../src/lib/last-mile-contracts.ts";
import {
  buildPickupMilestones,
  buildPickupSmsTemplate,
  composeCheckoutOrderInstructions,
  createAndSaveConsumerContract,
  findOrderContract,
  formatHandoffPreferenceLabel,
  formatSafeTimeFromIso,
  formatScheduledDateTag,
  formatShortCalendarDate,
  formatSubstitutionPreferenceLabel,
  getOffsetDateKey,
  getProfileCheckoutCopy,
  incrementScheduledSlotCount,
  loadOrderPickupMetadata,
  loadScheduledSlotCounts,
  resolveEffectivePickupConfig,
  saveOrderPickupMetadata,
} from "../src/lib/storefront-pickup-helpers.ts";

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

test("composeCheckoutOrderInstructions formats ASAP, scheduled curbside, dietary, and gate notes safely", () => {
  const curbsideAsap = composeCheckoutOrderInstructions({
    shippingId: "local_pickup",
    timingMode: "asap",
    asapEtaMinutes: 20,
    handoffMethod: "curbside",
    vehicleNote: "Blue Honda Civic\n\t",
    spotNumber: "#2",
    dietaryNotes: "Nut allergy\x00, no utensils",
  });
  assert.equal(
    curbsideAsap,
    "Pickup: ASAP (~20 min) | Curbside (Blue Honda Civic, Spot #2) | Notes: Nut allergy, no utensils",
  );

  const scheduledCounter = composeCheckoutOrderInstructions({
    shippingId: "local_pickup",
    timingMode: "scheduled",
    scheduledDateLabel: "Today",
    scheduledSlotLabel: "5:30 PM – 5:45 PM",
    handoffMethod: "counter",
    dietaryNotes: "Extra napkins",
  });
  assert.equal(
    scheduledCounter,
    "Pickup: Scheduled Today 5:30 PM – 5:45 PM | Counter pickup | Notes: Extra napkins",
  );

  const localDelivery = composeCheckoutOrderInstructions({
    shippingId: "local_delivery_self",
    timingMode: "asap",
    handoffMethod: "counter",
    gateInstructions: "Gate #402, leave at porch",
    dietaryNotes: "Sauce on side",
  });
  assert.equal(
    localDelivery,
    "Drop-off: Gate #402, leave at porch | Notes: Sauce on side",
  );
});

test("saveOrderPickupMetadata & loadOrderPickupMetadata round-trip cleanly and survive corruption", () => {
  const store = installMockLocalStorage();
  const saved = saveOrderPickupMetadata(
    "taco-shop",
    "ord_9988aabb",
    {
      deliveryMethod: "local_pickup",
      timingMode: "scheduled",
      scheduledSlotIso: "2026-06-10T19:30:00.000Z",
      scheduledSlotLabel: "12:30 PM – 12:45 PM",
      scheduledDateKey: "2026-06-10",
      asapEtaMinutes: null,
      asapReadyAtIso: null,
      handoffMethod: "curbside",
      vehicleNote: "Silver Subaru",
      spotNumber: "4",
      dietaryNotes: "No cilantro",
      gateInstructions: "",
      pickupAddress: "742 Evergreen Terrace, Springfield",
      pickupLabel: "Main Kitchen",
      parkingInstructions: "Pull into curbside stalls 1-4",
      contactPhone: "+1 (415) 555-0199",
      contactSmsEnabled: true,
      customerName: "Alex",
    },
    "2026-06-10T19:00:00.000Z",
  );

  assert.equal(saved.orderId, "ord_9988aabb");
  const loaded = loadOrderPickupMetadata("taco-shop", "ord_9988aabb");
  assert.ok(loaded);
  assert.equal(loaded.handoffMethod, "curbside");
  assert.equal(loaded.vehicleNote, "Silver Subaru");
  assert.equal(loaded.spotNumber, "4");
  assert.equal(loaded.dietaryNotes, "No cilantro");
  assert.equal(loaded.scheduledSlotLabel, "12:30 PM – 12:45 PM");

  // Corrupted JSON returns null safely
  store.set("galxai_local_order_meta_v1:taco-shop:ord_bad", "{not-json");
  assert.equal(loadOrderPickupMetadata("taco-shop", "ord_bad"), null);
});

test("resolveEffectivePickupConfig merges local-ops config with server PublicLocalCommerceOptions fallbacks", () => {
  installMockLocalStorage();
  saveLocalPickupConfig("bistro-1", {
    curbsideEnabled: true,
    contactPhone: "+1 415-555-0123",
    pickupAddress: "",
    parkingInstructions: "",
  });

  const merged = resolveEffectivePickupConfig("bistro-1", {
    local_delivery_enabled: false,
    pickup_enabled: true,
    pickup_label: "Bistro Counter",
    pickup_city: "San Francisco",
    pickup_state: "CA",
    pickup_zip: "94105",
    pickup_instructions: "Ring side bell",
    pickup_prep_minutes: 25,
    max_radius_miles: 5,
    allowed_postal_prefixes: [],
    require_pin_above_cents: 0,
    sandbox_mode: false,
  });

  assert.equal(merged.curbsideEnabled, true);
  assert.equal(merged.basePrepMinutes, 25);
  assert.equal(merged.pickupAddress, "Bistro Counter, San Francisco, CA, 94105");
  assert.equal(merged.parkingInstructions, "Ring side bell");
  assert.equal(merged.contactPhone, "+1 415-555-0123");
});

test("incrementScheduledSlotCount tracks slot capacity across bookings", () => {
  installMockLocalStorage();
  const slotIso = "2026-06-10T19:00:00.000Z";
  assert.deepEqual(loadScheduledSlotCounts("bakery"), {});

  const after1 = incrementScheduledSlotCount("bakery", slotIso);
  assert.equal(after1[slotIso], 1);

  const after2 = incrementScheduledSlotCount("bakery", slotIso);
  assert.equal(after2[slotIso], 2);

  // Invalid ISO is ignored safely
  const afterBad = incrementScheduledSlotCount("bakery", "not-a-date");
  assert.equal(afterBad[slotIso], 2);
});

test("buildPickupMilestones reflects kitchen stages, check-in arrival, handoff, and cancellation", () => {
  installMockLocalStorage();
  const baseOrder = {
    order_id: "ord_ab12cd34",
    status: "confirmed",
    fulfillment_status: "unfulfilled",
    payment_status: "captured",
    shipments: [],
  };

  const preparing = buildPickupMilestones(baseOrder, null, null);
  assert.deepEqual(
    preparing.map((m) => [m.label, m.state]),
    [
      ["Order Received", "completed"],
      ["Preparing in Kitchen", "current"],
      ["Ready for Pickup", "upcoming"],
      ["Picked Up", "upcoming"],
    ],
  );

  const checkin = recordCustomerArrivalCheckin("cafe", {
    orderId: baseOrder.order_id,
    method: "curbside",
    vehicleNote: "Red Prius",
    spotNumber: "3",
    now: new Date(2026, 5, 10, 18, 12, 0),
  });

  const ready = buildPickupMilestones(
    { ...baseOrder, status: "ready_for_pickup" },
    null,
    checkin,
  );
  assert.equal(ready[1].state, "completed");
  assert.equal(ready[2].state, "current");
  assert.match(ready[2].detail ?? "", /6:12 PM/);

  const pickedUp = buildPickupMilestones(baseOrder, null, {
    ...checkin,
    handedOffAtIso: new Date(2026, 5, 10, 18, 15, 0).toISOString(),
  });
  assert.equal(pickedUp[3].state, "completed");
  assert.match(pickedUp[3].detail ?? "", /6:15 PM/);

  const cancelled = buildPickupMilestones(
    { ...baseOrder, status: "cancelled" },
    null,
    null,
  );
  assert.equal(cancelled[1].state, "failed");
});

test("pickup SMS, tel, and maps helpers generate safe pre-filled handoff links", () => {
  const smsBody = buildPickupSmsTemplate("ord_99ab", "curbside", "Blue Civic", "2");
  assert.equal(smsBody, "Hi! I'm here for curbside pickup order #99AB (Blue Civic, spot 2).");
  assert.equal(formatPickupCode("ord_99ab"), "#99AB");

  const smsHref = buildSafeSmsHref("+1 (415) 555-0199", smsBody);
  assert.ok(smsHref?.startsWith("sms:+14155550199?body="));
  assert.ok(smsHref?.includes("%2399AB"));

  assert.equal(buildSafeTelHref("+1 (415) 555-0199"), "tel:+14155550199");
  const maps = buildSafeMapsLinks("123 Market St, San Francisco, CA");
  assert.ok(maps?.googleMapsUrl.startsWith("https://www.google.com/maps/"));
  assert.ok(maps?.appleMapsUrl.startsWith("https://maps.apple.com/"));
});

test("getOffsetDateKey and paused ASAP fallback to scheduled slots work cleanly", () => {
  const wedNoon = new Date(2026, 5, 10, 12, 0, 0, 0);
  const todayKey = getOffsetDateKey(0, wedNoon);
  const tomorrowKey = getOffsetDateKey(1, wedNoon);
  assert.equal(todayKey, "2026-06-10");
  assert.equal(tomorrowKey, "2026-06-11");
  assert.equal(formatScheduledDateTag(todayKey, wedNoon), "Today");
  assert.equal(formatScheduledDateTag(tomorrowKey, wedNoon), "Tomorrow");
  assert.equal(formatScheduledDateTag("2026-06-15", wedNoon), "2026-06-15");

  assert.equal(formatSafeTimeFromIso("not-a-date"), null);
  assert.equal(formatSafeTimeFromIso(""), null);
  assert.match(formatSafeTimeFromIso(new Date(2026, 5, 10, 18, 12, 0).toISOString()) ?? "", /6:12 PM/);

  const badCheckinMilestones = buildPickupMilestones(
    {
      order_id: "ord_badiso",
      status: "ready_for_pickup",
      fulfillment_status: "ready",
      payment_status: "captured",
      shipments: [],
    },
    null,
    {
      orderId: "ord_badiso",
      pickupCode: "#DISO",
      customerName: "",
      method: "counter",
      vehicleNote: "",
      spotNumber: "",
      checkedInAtIso: "invalid-date",
      acknowledgedAtIso: null,
      handedOffAtIso: "also-invalid",
    },
  );
  assert.equal(badCheckinMilestones[2].detail, "Pickup code #DISO");
  assert.equal(badCheckinMilestones[3].detail, "Counter handoff");

  const pausedPacing = { ...DEFAULT_KITCHEN_PACING, mode: "paused" as const, allowScheduledWhilePaused: true };
  const asap = computeAsapPickupEta(DEFAULT_LOCAL_PICKUP_CONFIG, pausedPacing, wedNoon);
  assert.equal(asap.available, false);
  const slots = generatePickupSlots(DEFAULT_LOCAL_PICKUP_CONFIG, pausedPacing, {}, todayKey, wedNoon);
  assert.ok(slots.length > 0);
  assert.equal(slots[0].isSoonest, true);
});

test("multi-day horizon date rail respects holiday blackouts, earliestOpenDate, timezone, and item-weighted capacity", () => {
  installMockLocalStorage();
  const now = new Date("2026-07-04T15:00:00.000Z"); // July 4, 2026
  const cfg = {
    ...DEFAULT_LOCAL_PICKUP_CONFIG,
    maxAdvanceDays: 7,
    maxOrdersPerSlot: 5,
    storeTimezone: "America/New_York",
    dateOverrides: {
      "2026-07-04": { closed: true, label: "Independence Day" },
      "2026-07-05": { windows: [{ open: "10:00", close: "14:00" }], label: "Holiday Weekend" },
    },
  };

  const horizon = getAvailablePickupDates(cfg, DEFAULT_KITCHEN_PACING, now, {}, { orderWeight: 3 });
  assert.equal(horizon.maxAdvanceDays, 7);
  assert.equal(horizon.storeTimezone, "America/New_York");
  assert.equal(horizon.dates.length, 7);
  assert.equal(horizon.dates[0].dateStr, "2026-07-04");
  assert.equal(horizon.dates[0].isClosed, true);
  assert.equal(horizon.dates[0].overrideLabel, "Independence Day");
  assert.equal(horizon.earliestOpenDate, "2026-07-05");
  assert.equal(horizon.dates[1].overrideLabel, "Holiday Weekend");
  assert.equal(formatShortCalendarDate("2026-07-05"), "Jul 5");

  // Item-weighted slot booking: max 5, 3 already used -> 2 remaining -> orderWeight 3 marks slot full
  const slotsBefore = generatePickupSlots(cfg, DEFAULT_KITCHEN_PACING, {}, "2026-07-05", now, { orderWeight: 3 });
  assert.ok(slotsBefore.length > 0);
  const targetSlotIso = slotsBefore[0].slotIso;
  const counts = incrementScheduledSlotCount("holiday-shop", targetSlotIso, 3);
  assert.equal(counts[targetSlotIso], 3);

  const slotsAfter = generatePickupSlots(cfg, DEFAULT_KITCHEN_PACING, counts, "2026-07-05", now, { orderWeight: 3 });
  assert.equal(slotsAfter[0].slotRemainingCapacity, 2);
  assert.equal(slotsAfter[0].isFull, true);
});

test("multi-vertical business profile copy adapts checkout labels, chips, and pickup milestones", () => {
  const retail = getProfileCheckoutCopy("retail_brick_mortar");
  assert.equal(retail.opsLabel, "Order Queue");
  assert.equal(retail.contactCallLabel, "Call Store");
  assert.match(retail.notesLabel, /Packing, Gift & Fragile/i);
  assert.ok(retail.notesChips.includes("Fragile items"));

  const restaurant = getProfileCheckoutCopy("restaurant_kitchen");
  assert.equal(restaurant.opsLabel, "Kitchen");
  assert.equal(restaurant.contactCallLabel, "Call Kitchen");
  assert.match(restaurant.notesLabel, /Dietary, Allergy/i);
  assert.ok(restaurant.notesChips.includes("Nut allergy"));

  const grocery = getProfileCheckoutCopy("grocery_market");
  assert.equal(grocery.opsLabel, "Packing Floor");
  assert.equal(grocery.contactCallLabel, "Call Market");

  const studio = getProfileCheckoutCopy("service_studio");
  assert.equal(studio.opsLabel, "Front Desk");
  assert.equal(studio.readyActionLabel, "Ready at Front Desk");

  const retailMilestones = buildPickupMilestones(
    {
      order_id: "ord_ret01",
      status: "confirmed",
      fulfillment_status: "unfulfilled",
      payment_status: "captured",
      shipments: [],
    },
    null,
    null,
    "retail_brick_mortar",
  );
  assert.equal(retailMilestones[1].label, "Preparing Order");
  assert.equal(retailMilestones[2].label, "Ready for Pickup");
});

test("consumer touchless handoff contract binds PIN, proxy pickup, safe-drop consent, substitutions, and custody chain", () => {
  installMockLocalStorage();
  const nowIso = "2026-06-15T17:00:00.000Z";
  const retailCfg = {
    ...DEFAULT_LOCAL_PICKUP_CONFIG,
    businessProfile: "retail_brick_mortar" as const,
    holdWindowMinutes: 2880,
  };

  // 1. Proxy Pickup contract binds authorized recipient & 4-digit PIN
  const proxyContract = createAndSaveConsumerContract({
    slug: "bookshop",
    orderId: "ord_proxy1",
    shippingId: "local_pickup",
    pickupConfig: retailCfg,
    timingMode: "asap",
    handoffPreference: "proxy_pickup",
    substitutionPreference: "contact_customer",
    proxyRecipientName: "Jordan Taylor",
    proxyRecipientRelationship: "Spouse",
    customerName: "Alex",
    now: nowIso,
  });
  assert.ok(proxyContract);
  assert.equal(proxyContract.fulfillmentChannel, "customer_pickup");
  assert.match(proxyContract.consumerTerms.verificationPin, /^\d{4}$/);
  assert.equal(proxyContract.consumerTerms.proxyRecipient?.name, "Jordan Taylor");
  assert.equal(proxyContract.consumerTerms.substitutionPreference, "contact_customer");
  assert.equal(verifyContractChain(proxyContract).valid, true);

  const loadedProxy = findOrderContract("bookshop", "ord_proxy1");
  assert.ok(loadedProxy);
  assert.equal(loadedProxy.contractId, proxyContract.contractId);

  // Missing proxy recipient name is rejected safely (returns null)
  const invalidProxy = createAndSaveConsumerContract({
    slug: "bookshop",
    orderId: "ord_proxy_bad",
    shippingId: "local_pickup",
    pickupConfig: retailCfg,
    timingMode: "asap",
    handoffPreference: "proxy_pickup",
    substitutionPreference: "allow_similar",
    proxyRecipientName: "   ",
    now: nowIso,
  });
  assert.equal(invalidProxy, null);

  // 2. Local delivery Leave-at-Door enforces Safe-Drop consent
  const blockedSafeDrop = createAndSaveConsumerContract({
    slug: "bookshop",
    orderId: "ord_drop_no",
    shippingId: "local_delivery_self",
    pickupConfig: retailCfg,
    timingMode: "asap",
    handoffPreference: "leave_at_door_photo",
    substitutionPreference: "refund_item",
    safeDropConsentGranted: false,
    now: nowIso,
  });
  assert.equal(blockedSafeDrop, null);

  const validSafeDrop = createAndSaveConsumerContract({
    slug: "bookshop",
    orderId: "ord_drop_ok",
    shippingId: "local_delivery_self",
    pickupConfig: retailCfg,
    timingMode: "asap",
    handoffPreference: "leave_at_door_photo",
    substitutionPreference: "refund_item",
    safeDropConsentGranted: true,
    safeDropLocation: "Covered porch bench",
    now: nowIso,
  });
  assert.ok(validSafeDrop);
  assert.equal(validSafeDrop.fulfillmentChannel, "merchant_fleet");
  assert.equal(validSafeDrop.consumerTerms.safeDropConsent?.granted, true);
  assert.equal(validSafeDrop.consumerTerms.safeDropConsent?.safeDropLocation, "Covered porch bench");
  assert.equal(verifyContractChain(validSafeDrop).valid, true);

  // 3. Instructions & labels reflect touchless contract terms cleanly
  const proxyInstr = composeCheckoutOrderInstructions({
    shippingId: "local_pickup",
    timingMode: "asap",
    asapEtaMinutes: 25,
    handoffMethod: "counter",
    handoffPreference: "proxy_pickup",
    proxyRecipientName: "Jordan Taylor",
    substitutionPreference: "refund_item",
  });
  assert.match(proxyInstr, /Proxy pickup \(Jordan Taylor\)/);
  assert.match(proxyInstr, /Subs: Refund unavailable items/);
  assert.equal(formatHandoffPreferenceLabel("leave_at_door_photo"), "Leave at Door (Photo Proof)");
  assert.equal(formatSubstitutionPreferenceLabel("contact_customer"), "Text me before substituting");

  // 4. Hold expiration countdown from staged timestamp
  const hold = computeHoldExpiration(nowIso, 45, "2026-06-15T17:15:00.000Z");
  assert.equal(hold.isExpired, false);
  assert.equal(hold.remainingMinutes, 30);
});
