// [LAYER: UI]
import assert from "node:assert/strict";
import test from "node:test";
import {
  acknowledgeArrivalCheckin,
  buildSafeMapsLinks,
  buildSafeSmsHref,
  buildSafeTelHref,
  completeArrivalCheckin,
  computeAsapPickupEta,
  computeHoldExpiration,
  computePerishableAlert,
  DEFAULT_KITCHEN_PACING,
  DEFAULT_LOCAL_PICKUP_CONFIG,
  DEFAULT_OPERATING_HOURS,
  formatHoldWindowLabel,
  formatLocalDateKey,
  formatPickupCode,
  generatePickupSlots,
  getArrivalCheckinForOrder,
  getAvailablePickupDates,
  getBusinessProfileCopy,
  getEffectivePrepMinutes,
  isValidIanaTimeZone,
  loadArrivalCheckins,
  loadKitchenPacing,
  loadLocalPickupConfig,
  LOCAL_BUSINESS_PROFILES,
  normalizeLocalPickupConfig,
  normalizeSafePhone,
  recordCustomerArrivalCheckin,
  sanitizeOrderNote,
  saveKitchenPacing,
  saveLocalPickupConfig,
  type KitchenPacingState,
  type LocalPickupConfig,
} from "../src/lib/local-commerce-ops.ts";
import { generatePickupSlotsFromSchedule } from "../src/lib/local-pickup-slots.ts";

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

function makeLocalDate(y: number, m: number, d: number, hh: number, mm: number): Date {
  return new Date(y, m - 1, d, hh, mm, 0, 0);
}

test("computeAsapPickupEta handles normal, busy, rush, and paused pacing modes", () => {
  // Wednesday 2026-06-10 at 12:00 PM local time (hours: 09:00 - 21:00)
  const noon = makeLocalDate(2026, 6, 10, 12, 0);
  const config: LocalPickupConfig = {
    ...DEFAULT_LOCAL_PICKUP_CONFIG,
    enabled: true,
    basePrepMinutes: 15,
    cutoffMinutesBeforeClose: 20,
  };

  const normal = computeAsapPickupEta(config, { ...DEFAULT_KITCHEN_PACING, mode: "normal", extraMinutes: 0 }, noon);
  assert.equal(normal.available, true);
  assert.equal(normal.reason, "ok");
  assert.equal(normal.etaMinutes, 15);
  assert.equal(normal.readyAtIso, makeLocalDate(2026, 6, 10, 12, 15).toISOString());
  assert.match(normal.label, /~15 min/);

  const busy = computeAsapPickupEta(config, { ...DEFAULT_KITCHEN_PACING, mode: "busy", extraMinutes: 15 }, noon);
  assert.equal(busy.available, true);
  assert.equal(busy.etaMinutes, 30);
  assert.equal(busy.readyAtIso, makeLocalDate(2026, 6, 10, 12, 30).toISOString());

  const rush = computeAsapPickupEta(config, { ...DEFAULT_KITCHEN_PACING, mode: "rush", extraMinutes: 30 }, noon);
  assert.equal(rush.available, true);
  assert.equal(rush.etaMinutes, 45);
  assert.equal(rush.readyAtIso, makeLocalDate(2026, 6, 10, 12, 45).toISOString());

  const paused = computeAsapPickupEta(
    config,
    { ...DEFAULT_KITCHEN_PACING, mode: "paused", allowScheduledWhilePaused: true, pausedReason: "Oven reset" },
    noon,
  );
  assert.equal(paused.available, false);
  assert.equal(paused.reason, "paused");
  assert.equal(paused.readyAtIso, null);
  assert.match(paused.label, /Oven reset/);

  const disabled = computeAsapPickupEta({ ...config, enabled: false }, DEFAULT_KITCHEN_PACING, noon);
  assert.equal(disabled.available, false);
  assert.equal(disabled.reason, "disabled");
});

test("computeAsapPickupEta enforces operating hours, closed days, before-open, and cutoff boundaries", () => {
  // Wednesday 2026-06-10: open 09:00, close 21:00, cutoff 20m -> cutoff at 20:40
  const config: LocalPickupConfig = {
    ...DEFAULT_LOCAL_PICKUP_CONFIG,
    basePrepMinutes: 15,
    cutoffMinutesBeforeClose: 20,
    operatingHours: {
      ...DEFAULT_OPERATING_HOURS,
      sun: { closed: true, open: "10:00", close: "20:00" },
    },
  };

  // Before open (08:30)
  const early = computeAsapPickupEta(config, DEFAULT_KITCHEN_PACING, makeLocalDate(2026, 6, 10, 8, 30));
  assert.equal(early.available, false);
  assert.equal(early.reason, "before_open");
  assert.match(early.label, /9:00 AM/);

  // Exactly at cutoff (20:40 -> ready at 20:55 <= 21:00): allowed
  const atCutoff = computeAsapPickupEta(config, DEFAULT_KITCHEN_PACING, makeLocalDate(2026, 6, 10, 20, 40));
  assert.equal(atCutoff.available, true);
  assert.equal(atCutoff.reason, "ok");

  // 1 minute past cutoff (20:41): blocked
  const pastCutoff = computeAsapPickupEta(config, DEFAULT_KITCHEN_PACING, makeLocalDate(2026, 6, 10, 20, 41));
  assert.equal(pastCutoff.available, false);
  assert.equal(pastCutoff.reason, "past_cutoff");

  // Rush (+30m -> 45m total) at 20:20 -> ready at 21:05 > 21:00 close: blocked
  const rushOverClose = computeAsapPickupEta(
    config,
    { ...DEFAULT_KITCHEN_PACING, mode: "rush", extraMinutes: 30 },
    makeLocalDate(2026, 6, 10, 20, 20),
  );
  assert.equal(rushOverClose.available, false);
  assert.equal(rushOverClose.reason, "past_cutoff");

  // Closed Sunday (2026-06-14 is a Sunday)
  const sunday = computeAsapPickupEta(config, DEFAULT_KITCHEN_PACING, makeLocalDate(2026, 6, 14, 13, 0));
  assert.equal(sunday.available, false);
  assert.equal(sunday.reason, "closed_today");
});

test("generatePickupSlots enforces timezone-safe dates, intervals, capacity caps, isSoonest, cutoff, and pause policy", () => {
  const now = makeLocalDate(2026, 6, 10, 18, 5); // Wed 6:05 PM
  const todayStr = formatLocalDateKey(now);
  const config: LocalPickupConfig = {
    ...DEFAULT_LOCAL_PICKUP_CONFIG,
    basePrepMinutes: 15,
    slotIntervalMinutes: 15,
    maxOrdersPerSlot: 2,
    cutoffMinutesBeforeClose: 30, // closes 21:00 -> last slot 20:30
    operatingHours: {
      ...DEFAULT_OPERATING_HOURS,
      wed: { closed: false, open: "09:00", close: "21:00" },
    },
  };

  // Earliest raw = 18:05 + 15m = 18:20 -> snapped to 18:30
  const firstSlotIso = makeLocalDate(2026, 6, 10, 18, 30).toISOString();
  const secondSlotIso = makeLocalDate(2026, 6, 10, 18, 45).toISOString();
  const lastSlotIso = makeLocalDate(2026, 6, 10, 20, 30).toISOString();

  const slots = generatePickupSlots(
    config,
    DEFAULT_KITCHEN_PACING,
    { [firstSlotIso]: 2, [secondSlotIso]: 1 },
    todayStr,
    now,
  );

  assert.ok(slots.length > 0);
  assert.equal(slots[0].slotIso, firstSlotIso);
  assert.equal(slots[0].isFull, true);
  assert.equal(slots[0].remainingCapacity, 0);
  assert.equal(slots[0].isSoonest, false);

  assert.equal(slots[1].slotIso, secondSlotIso);
  assert.equal(slots[1].isFull, false);
  assert.equal(slots[1].remainingCapacity, 1);
  assert.equal(slots[1].isSoonest, true);

  assert.equal(slots[slots.length - 1].slotIso, lastSlotIso);
  assert.equal(slots.filter((s) => s.isSoonest).length, 1);

  // Full pause (allowScheduledWhilePaused: false) returns []
  const fullPause: KitchenPacingState = {
    ...DEFAULT_KITCHEN_PACING,
    mode: "paused",
    allowScheduledWhilePaused: false,
  };
  assert.deepEqual(generatePickupSlots(config, fullPause, {}, todayStr, now), []);

  // Partial pause (allowScheduledWhilePaused: true) still allows scheduled slots
  const partialPause: KitchenPacingState = {
    ...DEFAULT_KITCHEN_PACING,
    mode: "paused",
    allowScheduledWhilePaused: true,
  };
  assert.ok(generatePickupSlots(config, partialPause, {}, todayStr, now).length > 0);

  // Past date returns []
  assert.deepEqual(generatePickupSlots(config, DEFAULT_KITCHEN_PACING, {}, "2026-06-09", now), []);
  // Invalid date returns []
  assert.deepEqual(generatePickupSlots(config, DEFAULT_KITCHEN_PACING, {}, "2026-02-30", now), []);

  // Zero cutoff must never emit a zero-duration close -> close slot (21:00 -> 21:00)
  const zeroCutoffSlots = generatePickupSlots(
    { ...config, cutoffMinutesBeforeClose: 0 },
    DEFAULT_KITCHEN_PACING,
    {},
    todayStr,
    now,
  );
  assert.ok(zeroCutoffSlots.length > 0);
  const lastZeroCutoff = zeroCutoffSlots[zeroCutoffSlots.length - 1];
  assert.equal(lastZeroCutoff.slotIso, makeLocalDate(2026, 6, 10, 20, 45).toISOString());
  assert.notEqual(lastZeroCutoff.label, lastZeroCutoff.endLabel);
});

test("localStorage persistence for pickup config, kitchen pacing, and arrival check-ins recovers from corruption", () => {
  const store = installMockLocalStorage();

  // Save & reload config
  const savedCfg = saveLocalPickupConfig("taco-stand", {
    basePrepMinutes: 20,
    slotIntervalMinutes: 30,
    maxOrdersPerSlot: 12,
    curbsideEnabled: true,
    parkingInstructions: "Spots 1-3\x00 by patio",
    contactPhone: "+14155550199",
    perishableSlaMinutes: 25,
  });
  assert.equal(savedCfg.basePrepMinutes, 20);
  assert.equal(savedCfg.parkingInstructions, "Spots 1-3 by patio");
  assert.deepEqual(loadLocalPickupConfig("taco-stand"), savedCfg);

  // Save & reload pacing
  const savedPacing = saveKitchenPacing("taco-stand", { mode: "busy" }, "2026-06-10T18:00:00.000Z");
  assert.equal(savedPacing.mode, "busy");
  assert.equal(savedPacing.extraMinutes, 15);
  assert.equal(getEffectivePrepMinutes(savedCfg, savedPacing), 35);
  assert.equal(loadKitchenPacing("taco-stand").mode, "busy");

  // Arrival check-in lifecycle
  const checkin = recordCustomerArrivalCheckin("taco-stand", {
    orderId: "ord_8892a42b",
    customerName: "Maya Lin",
    method: "curbside",
    vehicleNote: "Blue Civic\n\tSpot 2",
    spotNumber: "2",
    now: "2026-06-10T18:10:00.000Z",
  });
  assert.equal(checkin.pickupCode, "#A42B");
  assert.equal(checkin.vehicleNote, "Blue Civic Spot 2");
  assert.equal(getArrivalCheckinForOrder("taco-stand", "ord_8892a42b")?.spotNumber, "2");

  const acked = acknowledgeArrivalCheckin("taco-stand", "ord_8892a42b", "2026-06-10T18:11:00.000Z");
  assert.equal(acked?.acknowledgedAtIso, "2026-06-10T18:11:00.000Z");

  const done = completeArrivalCheckin("taco-stand", "ord_8892a42b", "2026-06-10T18:13:00.000Z");
  assert.equal(done?.handedOffAtIso, "2026-06-10T18:13:00.000Z");
  assert.equal(loadArrivalCheckins("taco-stand").length, 1);

  // Corrupt all keys with broken JSON and invalid shapes
  for (const key of Array.from(store.keys())) {
    store.set(key, "{not valid json!!!");
  }
  assert.equal(loadLocalPickupConfig("taco-stand").basePrepMinutes, 15);
  assert.equal(loadKitchenPacing("taco-stand").mode, "normal");
  assert.deepEqual(loadArrivalCheckins("taco-stand"), []);

  // Out-of-range values & invalid enum recovery
  store.set("galxai_local_ops_v1:taco-stand:config", JSON.stringify({ basePrepMinutes: -999, maxOrdersPerSlot: 99999 }));
  const recoveredCfg = loadLocalPickupConfig("taco-stand");
  assert.equal(recoveredCfg.basePrepMinutes, 0);
  assert.equal(recoveredCfg.maxOrdersPerSlot, 500);

  store.set("galxai_local_ops_v1:taco-stand:pacing", JSON.stringify({ mode: "hyperdrive", extraMinutes: "bad" }));
  assert.equal(loadKitchenPacing("taco-stand").mode, "normal");
});

test("contact and navigation builders harden tel:, sms:, Maps, and Waze URLs against XSS and injection", () => {
  assert.equal(normalizeSafePhone("+1 (415) 555-0199"), "+14155550199");
  assert.equal(buildSafeTelHref("(415) 555-0199"), "tel:4155550199");
  assert.equal(buildSafeTelHref("javascript:alert(1)"), null);
  assert.equal(buildSafeTelHref("123"), null);
  assert.equal(buildSafeTelHref("+1415<script>"), null);

  const sms = buildSafeSmsHref("+1 415-555-0199", "Hi, I'm here for order #A42!\r\nSpot 3");
  assert.equal(
    sms,
    "sms:+14155550199?body=Hi%2C%20I'm%20here%20for%20order%20%23A42!%20Spot%203",
  );
  assert.equal(buildSafeSmsHref("bad-phone", "hello"), null);

  const maps = buildSafeMapsLinks("100 Market St, San Francisco, CA 94105");
  assert.ok(maps);
  assert.equal(
    maps.googleMapsUrl,
    "https://www.google.com/maps/search/?api=1&query=100%20Market%20St%2C%20San%20Francisco%2C%20CA%2094105",
  );
  assert.equal(
    maps.appleMapsUrl,
    "https://maps.apple.com/?q=100%20Market%20St%2C%20San%20Francisco%2C%20CA%2094105",
  );
  assert.equal(
    maps.wazeUrl,
    "https://waze.com/ul?q=100%20Market%20St%2C%20San%20Francisco%2C%20CA%2094105&navigate=yes",
  );

  // Injection & empty rejections (including control-char / whitespace split bypasses)
  assert.equal(buildSafeMapsLinks(""), null);
  assert.equal(buildSafeMapsLinks("ab"), null);
  assert.equal(buildSafeMapsLinks("javascript:alert(1)"), null);
  assert.equal(buildSafeMapsLinks("java\x00script:alert(1)"), null);
  assert.equal(buildSafeMapsLinks("java\nscript:alert(1)"), null);
  assert.equal(buildSafeMapsLinks("100 Main St <script>alert(1)</script>"), null);
  assert.equal(buildSafeMapsLinks("data:text/html,evil"), null);
});

test("formatPickupCode, sanitizeOrderNote, and computePerishableAlert behave accurately across edge cases", () => {
  assert.equal(formatPickupCode("ord_9f82a42b"), "#A42B");
  assert.equal(formatPickupCode("a42"), "#A42");
  assert.equal(formatPickupCode("   ---   "), "#0000");

  assert.equal(sanitizeOrderNote("  Extra\x00 sauce\n\tplease!\x1f  ", 15), "Extra sauce ple");
  assert.equal(sanitizeOrderNote(null, 50), "");

  const readyAt = "2026-06-10T18:00:00.000Z";
  // Before ready
  const before = computePerishableAlert(readyAt, 30, "2026-06-10T17:55:00.000Z");
  assert.equal(before.level, "ok");
  assert.equal(before.elapsedMinutes, 0);

  // Fresh (10m elapsed, 30m SLA)
  const fresh = computePerishableAlert(readyAt, 30, "2026-06-10T18:10:00.000Z");
  assert.equal(fresh.level, "ok");
  assert.equal(fresh.elapsedMinutes, 10);
  assert.equal(fresh.remainingMinutes, 20);

  // Warning (20m elapsed >= ceil(30 * 0.65) = 20)
  const warn = computePerishableAlert(readyAt, 30, "2026-06-10T18:20:00.000Z");
  assert.equal(warn.level, "warning");
  assert.equal(warn.elapsedMinutes, 20);
  assert.equal(warn.remainingMinutes, 10);

  // Urgent (30m+ elapsed)
  const urgent = computePerishableAlert(readyAt, 30, "2026-06-10T18:32:00.000Z");
  assert.equal(urgent.level, "urgent");
  assert.equal(urgent.elapsedMinutes, 32);
  assert.equal(urgent.remainingMinutes, 0);

  // Invalid / missing readyAtIso
  assert.equal(computePerishableAlert(null, 30).level, "ok");
  assert.equal(computePerishableAlert("not-a-date", 30).level, "ok");
});

test("multi-vertical business profiles provide tailored terminology and backward-compatible defaults", () => {
  assert.deepEqual(LOCAL_BUSINESS_PROFILES, [
    "retail_brick_mortar",
    "restaurant_kitchen",
    "grocery_market",
    "service_studio",
  ]);

  const retail = getBusinessProfileCopy("retail_brick_mortar");
  assert.equal(retail.opsLabel, "Order Queue");
  assert.equal(retail.slaLabel, "Hold Window");
  assert.match(retail.notesPlaceholder, /Gift wrap/i);
  assert.equal(retail.defaultHoldWindowMinutes, 2880);

  const kitchen = getBusinessProfileCopy("restaurant_kitchen");
  assert.equal(kitchen.opsLabel, "Kitchen");
  assert.equal(kitchen.slaLabel, "Hot/Cold Freshness SLA");
  assert.match(kitchen.notesPlaceholder, /Allergies/i);
  assert.equal(kitchen.defaultHoldWindowMinutes, 45);

  const market = getBusinessProfileCopy("grocery_market");
  assert.equal(market.opsLabel, "Packing Floor");
  assert.equal(market.handoffBadge, "Curbside / Counter Pickup");

  const studio = getBusinessProfileCopy("service_studio");
  assert.equal(studio.opsLabel, "Front Desk");
  assert.equal(studio.readyActionLabel, "Ready at Front Desk");

  // Omitted or unknown profile safely defaults to retail_brick_mortar
  assert.equal(getBusinessProfileCopy(undefined).profile, "retail_brick_mortar");
  assert.equal(getBusinessProfileCopy("unknown_vertical").profile, "retail_brick_mortar");

  // Legacy stored config without new fields normalizes with safe defaults
  const legacyNormalized = normalizeLocalPickupConfig({
    enabled: true,
    basePrepMinutes: 20,
    operatingHours: {
      mon: { closed: false, open: "08:00", close: "18:00" },
    },
  });
  assert.equal(legacyNormalized.businessProfile, "retail_brick_mortar");
  assert.equal(legacyNormalized.maxAdvanceDays, 7);
  assert.equal(legacyNormalized.holdWindowMinutes, 2880);
  assert.equal(legacyNormalized.storeTimezone, "");
  assert.deepEqual(legacyNormalized.dateOverrides, {});
  assert.equal(legacyNormalized.operatingHours.mon.open, "08:00");
  assert.equal(legacyNormalized.operatingHours.mon.close, "18:00");
});

test("split-shift windows generate multi-window slots and handle mid-day breaks & zero-cutoff edge cases", () => {
  // Wednesday 2026-06-10 in UTC so assertions are deterministic everywhere
  const config: LocalPickupConfig = {
    ...DEFAULT_LOCAL_PICKUP_CONFIG,
    storeTimezone: "UTC",
    basePrepMinutes: 15,
    slotIntervalMinutes: 15,
    cutoffMinutesBeforeClose: 15,
    operatingHours: {
      ...DEFAULT_OPERATING_HOURS,
      wed: {
        closed: false,
        open: "11:00",
        close: "21:00",
        windows: [
          { open: "11:00", close: "14:00" },
          { open: "17:00", close: "20:00" },
        ],
      },
    },
  };

  // At 10:30 UTC (before lunch): slots should cover 11:15..13:45 and 17:15..19:45, skipping 14:00..17:00
  const morningNow = "2026-06-10T10:30:00.000Z";
  const slots = generatePickupSlots(config, DEFAULT_KITCHEN_PACING, {}, "2026-06-10", morningNow);
  assert.equal(slots[0].label, "11:15 AM");
  assert.equal(slots[0].windowIndex, 0);
  const lunchSlots = slots.filter((s) => s.windowIndex === 0);
  const dinnerSlots = slots.filter((s) => s.windowIndex === 1);
  assert.equal(lunchSlots[lunchSlots.length - 1].label, "1:45 PM");
  assert.equal(dinnerSlots[0].label, "5:15 PM");
  assert.equal(dinnerSlots[dinnerSlots.length - 1].label, "7:45 PM");
  assert.equal(slots.filter((s) => s.isSoonest).length, 1);

  // During mid-day break (15:00 UTC): ASAP reports Reopens at 5:00 PM
  const breakEta = computeAsapPickupEta(config, DEFAULT_KITCHEN_PACING, "2026-06-10T15:00:00.000Z");
  assert.equal(breakEta.available, false);
  assert.equal(breakEta.reason, "before_open");
  assert.match(breakEta.label, /Reopens at 5:00 PM/);

  // Zero-cutoff on split-shift never emits a zero-duration close->close slot on either shift
  const zeroCutoff = generatePickupSlots(
    { ...config, cutoffMinutesBeforeClose: 0 },
    DEFAULT_KITCHEN_PACING,
    {},
    "2026-06-10",
    morningNow,
  );
  for (const slot of zeroCutoff) {
    assert.notEqual(slot.label, slot.endLabel);
  }
  const zeroLunch = zeroCutoff.filter((s) => s.windowIndex === 0);
  assert.equal(zeroLunch[zeroLunch.length - 1].label, "1:45 PM");
  assert.equal(zeroLunch[zeroLunch.length - 1].endLabel, "2:00 PM");
});

test("holiday blackout and special-hours date overrides govern both ASAP ETA and slot generation", () => {
  const config: LocalPickupConfig = {
    ...DEFAULT_LOCAL_PICKUP_CONFIG,
    storeTimezone: "UTC",
    basePrepMinutes: 15,
    slotIntervalMinutes: 15,
    cutoffMinutesBeforeClose: 15,
    maxAdvanceDays: 10,
    dateOverrides: {
      "2026-12-25": { closed: true, label: "Christmas Day" },
      "2026-12-24": {
        closed: false,
        label: "Christmas Eve Short Hours",
        windows: [{ open: "10:00", close: "14:00" }],
      },
    },
  };

  // Closed holiday date
  const xmasEta = computeAsapPickupEta(config, DEFAULT_KITCHEN_PACING, "2026-12-25T12:00:00.000Z");
  assert.equal(xmasEta.available, false);
  assert.equal(xmasEta.reason, "closed_today");
  assert.match(xmasEta.label, /Christmas Day/);
  assert.deepEqual(
    generatePickupSlots(config, DEFAULT_KITCHEN_PACING, {}, "2026-12-25", "2026-12-24T10:00:00.000Z"),
    [],
  );

  // Special-hours date (10:00 - 14:00 instead of normal 09:00 - 21:00)
  const eveSlots = generatePickupSlots(config, DEFAULT_KITCHEN_PACING, {}, "2026-12-24", "2026-12-24T08:00:00.000Z");
  assert.ok(eveSlots.length > 0);
  assert.equal(eveSlots[0].label, "10:15 AM");
  assert.equal(eveSlots[eveSlots.length - 1].label, "1:45 PM");
});

test("getAvailablePickupDates enforces multi-day horizon, override labels, and earliestOpenDate", () => {
  const config: LocalPickupConfig = {
    ...DEFAULT_LOCAL_PICKUP_CONFIG,
    storeTimezone: "UTC",
    maxAdvanceDays: 7,
    dateOverrides: {
      "2026-12-25": { closed: true, label: "Christmas Day" },
      "2026-12-26": { closed: false, label: "Boxing Day Special", windows: [{ open: "11:00", close: "16:00" }] },
    },
  };

  // Starting on Christmas Day at 10:00 UTC -> today is closed, earliestOpenDate should be 2026-12-26
  const horizon = getAvailablePickupDates(config, DEFAULT_KITCHEN_PACING, "2026-12-25T10:00:00.000Z");
  assert.equal(horizon.dates.length, 7);
  assert.equal(horizon.maxAdvanceDays, 7);
  assert.equal(horizon.dates[0].dateStr, "2026-12-25");
  assert.equal(horizon.dates[0].isClosed, true);
  assert.equal(horizon.dates[0].isOpen, false);
  assert.match(horizon.dates[0].statusLabel, /Christmas Day/);

  assert.equal(horizon.dates[1].dateStr, "2026-12-26");
  assert.equal(horizon.dates[1].isOpen, true);
  assert.equal(horizon.dates[1].isOverride, true);
  assert.match(horizon.dates[1].statusLabel, /Boxing Day Special/);
  assert.equal(horizon.earliestOpenDate, "2026-12-26");

  // Date beyond 7-day horizon (day offset 7 = 2027-01-01) returns []
  assert.deepEqual(
    generatePickupSlots(config, DEFAULT_KITCHEN_PACING, {}, "2027-01-01", "2026-12-25T10:00:00.000Z"),
    [],
  );
});

test("IANA storeTimezone computes DST-safe slot boundaries and safely falls back on invalid timezones", () => {
  assert.equal(isValidIanaTimeZone("America/New_York"), true);
  assert.equal(isValidIanaTimeZone("America/Los_Angeles"), true);
  assert.equal(isValidIanaTimeZone("Mars/Olympus_Mons"), false);

  const nySummerCfg: LocalPickupConfig = {
    ...DEFAULT_LOCAL_PICKUP_CONFIG,
    storeTimezone: "America/New_York",
    basePrepMinutes: 15,
    slotIntervalMinutes: 15,
    cutoffMinutesBeforeClose: 30,
    operatingHours: {
      ...DEFAULT_OPERATING_HOURS,
      wed: { closed: false, open: "09:00", close: "17:00" },
    },
  };

  // 2026-06-10 is EDT (UTC-4): 16:00Z == 12:00 PM EDT
  const summerNow = "2026-06-10T16:00:00.000Z";
  assert.equal(formatLocalDateKey(new Date(summerNow), "America/New_York"), "2026-06-10");
  const summerSlots = generatePickupSlots(nySummerCfg, DEFAULT_KITCHEN_PACING, {}, "2026-06-10", summerNow);
  assert.equal(summerSlots[0].label, "12:15 PM");
  assert.equal(summerSlots[0].slotIso, "2026-06-10T16:15:00.000Z");
  assert.equal(summerSlots[summerSlots.length - 1].label, "4:30 PM");
  assert.equal(summerSlots[summerSlots.length - 1].slotIso, "2026-06-10T20:30:00.000Z");

  // 2026-12-09 (Wed) is EST (UTC-5): 17:00Z == 12:00 PM EST
  const winterNow = "2026-12-09T17:00:00.000Z";
  const winterSlots = generatePickupSlots(nySummerCfg, DEFAULT_KITCHEN_PACING, {}, "2026-12-09", winterNow);
  assert.equal(winterSlots[0].label, "12:15 PM");
  assert.equal(winterSlots[0].slotIso, "2026-12-09T17:15:00.000Z");

  // Invalid timezone normalizes to "" (local fallback) without throwing
  const badTz = normalizeLocalPickupConfig({ storeTimezone: "Invalid/Zone" });
  assert.equal(badTz.storeTimezone, "");
});

test("item-weighted slot capacity rejects oversized orders and holdWindowMinutes tracks expiration", () => {
  const config: LocalPickupConfig = {
    ...DEFAULT_LOCAL_PICKUP_CONFIG,
    storeTimezone: "UTC",
    basePrepMinutes: 15,
    slotIntervalMinutes: 15,
    maxOrdersPerSlot: 6,
    cutoffMinutesBeforeClose: 30,
    holdWindowMinutes: 2880,
  };

  const now = "2026-06-10T12:00:00.000Z";
  const slot1 = "2026-06-10T12:15:00.000Z";
  const slot2 = "2026-06-10T12:30:00.000Z";
  const counts = { [slot1]: 4, [slot2]: 2 };

  // Single-unit order fits in slot1 (remaining = 2 >= 1)
  const smallOrderSlots = generatePickupSlots(config, DEFAULT_KITCHEN_PACING, counts, "2026-06-10", now, {
    orderWeight: 1,
  });
  assert.equal(smallOrderSlots[0].slotRemainingCapacity, 2);
  assert.equal(smallOrderSlots[0].isFull, false);
  assert.equal(smallOrderSlots[0].isSoonest, true);

  // Bulky 3-unit order is rejected from slot1 (2 < 3) and lands on slot2 (4 >= 3)
  const bulkyOrderSlots = generatePickupSlots(config, DEFAULT_KITCHEN_PACING, counts, "2026-06-10", now, {
    orderWeight: 3,
  });
  assert.equal(bulkyOrderSlots[0].slotIso, slot1);
  assert.equal(bulkyOrderSlots[0].slotRemainingCapacity, 2);
  assert.equal(bulkyOrderSlots[0].isFull, true);
  assert.equal(bulkyOrderSlots[0].isSoonest, false);

  assert.equal(bulkyOrderSlots[1].slotIso, slot2);
  assert.equal(bulkyOrderSlots[1].slotRemainingCapacity, 4);
  assert.equal(bulkyOrderSlots[1].isFull, false);
  assert.equal(bulkyOrderSlots[1].isSoonest, true);

  // Hold expiration: retail 48h vs hot food 45m
  assert.equal(formatHoldWindowLabel(2880), "2 days");
  assert.equal(formatHoldWindowLabel(45), "45 min");
  const retailHold = computeHoldExpiration("2026-06-10T12:00:00.000Z", 2880, "2026-06-11T12:00:00.000Z");
  assert.equal(retailHold.isExpired, false);
  assert.equal(retailHold.remainingMinutes, 1440);
  assert.equal(retailHold.expiresAtIso, "2026-06-12T12:00:00.000Z");

  const foodHoldExpired = computeHoldExpiration("2026-06-10T12:00:00.000Z", 45, "2026-06-10T12:50:00.000Z");
  assert.equal(foodHoldExpired.isExpired, true);
  assert.equal(foodHoldExpired.remainingMinutes, 0);

  // Sub-5-minute remaining hold time formats exact minutes (not clamped to 5 min)
  assert.equal(formatHoldWindowLabel(0), "0 min");
  assert.equal(formatHoldWindowLabel(2), "2 min");
  const foodHoldNearlyExpired = computeHoldExpiration("2026-06-10T12:00:00.000Z", 45, "2026-06-10T12:43:00.000Z");
  assert.equal(foodHoldNearlyExpired.isExpired, false);
  assert.equal(foodHoldNearlyExpired.remainingMinutes, 2);
  assert.equal(foodHoldNearlyExpired.label, "Held for 2 min more");

  // Direct schedule generator clamps invalid interval/cutoff/capacity without infinite loops
  const clampedDirectSlots = generatePickupSlotsFromSchedule(
    {
      ...config,
      slotIntervalMinutes: 0,
      cutoffMinutesBeforeClose: -10,
      maxOrdersPerSlot: 0,
    },
    DEFAULT_KITCHEN_PACING,
    {},
    "2026-06-10",
    now,
  );
  assert.ok(clampedDirectSlots.length > 0);
  assert.equal(clampedDirectSlots[0].maxCapacity, 1);
});
