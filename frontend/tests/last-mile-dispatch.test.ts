// [LAYER: UI]
import assert from "node:assert/strict";
import test from "node:test";
import {
  buildDriverSmsHref,
  buildStopContactLinks,
  classifyDeliveryNote,
  computeStopPerishableAlert,
  formatStopAddress,
  resolveStopMapsLinks,
} from "../src/lib/delivery-route-helpers.ts";

test("formatStopAddress formats street, city, state, and postal code cleanly", () => {
  assert.equal(
    formatStopAddress({
      label: "Buyer",
      line1: "550 Howard St",
      city: "San Francisco",
      state: "CA",
      postal_code: "94105",
      country: "US",
    }),
    "550 Howard St, San Francisco, CA, 94105",
  );
});

test("resolveStopMapsLinks provides safe Google, Apple, and Waze links with fallback and rejects unsafe URLs", () => {
  const withFallback = resolveStopMapsLinks({
    address: {
      label: "Buyer",
      line1: "550 Howard St",
      city: "San Francisco",
      state: "CA",
      postal_code: "94105",
      country: "US",
    },
    google_maps_url: "javascript:alert(1)",
    apple_maps_url: "",
    waze_url: "data:text/html,<script>alert(1)</script>",
  });
  assert.ok(withFallback);
  assert.ok(withFallback.googleMapsUrl.startsWith("https://www.google.com/maps/search/"));
  assert.ok(withFallback.appleMapsUrl.startsWith("https://maps.apple.com/?q="));
  assert.ok(withFallback.wazeUrl.startsWith("https://waze.com/ul?q="));
});

test("buildStopContactLinks generates safe tel and pre-filled ~5 min ETA sms links with pickup code", () => {
  const links = buildStopContactLinks(
    {
      order_id: "ord_2026_9a7b",
      customer_name: "Maya Lin",
      customer_phone: "+1 (415) 555-0199",
      address: {
        label: "Buyer",
        line1: "100 Main St",
        city: "San Francisco",
        postal_code: "94105",
        country: "US",
      },
    },
    "Taco Barn",
  );
  assert.equal(links.pickupCode, "#9A7B");
  assert.equal(links.telHref, "tel:+14155550199");
  assert.ok(links.smsEtaHref?.startsWith("sms:+14155550199?body="));
  assert.ok(
    decodeURIComponent(links.smsEtaHref ?? "").includes("arriving in ~5 min with your order #9A7B from Taco Barn!"),
  );

  const unsafeLinks = buildStopContactLinks({
    order_id: "ord_1234",
    customer_name: "Bad",
    customer_phone: "javascript:alert(1)",
    address: {
      label: "Buyer",
      line1: "100 Main St",
      city: "SF",
      postal_code: "94105",
      country: "US",
    },
  });
  assert.equal(unsafeLinks.telHref, null);
  assert.equal(unsafeLinks.smsEtaHref, null);
});

test("classifyDeliveryNote detects allergy, gate/buzzer, leave-at-door, and call-on-arrival tags", () => {
  const note = classifyDeliveryNote("Peanut allergy! Gate code #4421, leave at front door and call on arrival.");
  assert.ok(note);
  assert.equal(note.isUrgent, true);
  assert.deepEqual(note.tags, [
    "Allergy / Dietary",
    "Gate / Buzzer",
    "Leave at Door",
    "Call on Arrival",
  ]);
  assert.equal(classifyDeliveryNote("   \n\t "), null);
});

test("computeStopPerishableAlert flags active stops past SLA and ignores terminal stops", () => {
  const readyAt = "2026-12-01T18:00:00.000Z";
  const nowWarning = "2026-12-01T18:22:00.000Z";
  const nowUrgent = "2026-12-01T18:35:00.000Z";

  const warning = computeStopPerishableAlert({ status: "en_route" }, readyAt, 30, nowWarning);
  assert.equal(warning?.level, "warning");
  assert.equal(warning?.elapsedMinutes, 22);

  const urgent = computeStopPerishableAlert({ status: "pending" }, readyAt, 30, nowUrgent);
  assert.equal(urgent?.level, "urgent");
  assert.equal(urgent?.elapsedMinutes, 35);

  assert.equal(computeStopPerishableAlert({ status: "delivered" }, readyAt, 30, nowUrgent), null);
  assert.equal(computeStopPerishableAlert({ status: "failed" }, readyAt, 30, nowUrgent), null);
});

test("buildDriverSmsHref validates phones with normalizeSafePhone and sanitizes control chars in body", () => {
  assert.equal(buildDriverSmsHref("javascript:1234567", "hi"), null);
  assert.equal(buildDriverSmsHref("+1+2+3+4+5+6+7", "hi"), null);
  assert.equal(
    buildDriverSmsHref("+1 (415) 555-0199", "Run\u0000 ready\nnow"),
    "sms:+14155550199?&body=Run%20ready%20now",
  );
});
