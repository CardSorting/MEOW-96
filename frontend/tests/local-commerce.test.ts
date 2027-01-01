// [LAYER: UI]
import assert from "node:assert/strict";
import test from "node:test";
import {
  addDeliveryRouteStops,
  cancelDeliveryRoute,
  cancelOrderUberDirect,
  createDeliveryRoutes,
  dispatchDeliveryRoute,
  dispatchOrderUberDirect,
  getDeliveryRoute,
  getDriverDeliveryRoute,
  getLocalCommerceConfig,
  getPublicLocalCommerceOptions,
  listDeliveryRoutes,
  listEligibleLocalOrders,
  optimizeLocalDeliveryRoute,
  quotePublicLocalDelivery,
  removeDeliveryRouteStop,
  reorderDeliveryRouteStops,
  requeueDeliveryRouteStop,
  rotateDeliveryRouteToken,
  saveLocalCommerceConfig,
  syncOrderUberDirectStatus,
  updateDeliveryRoute,
  updateDeliveryRouteStopStatus,
  type DeliveryRouteRecord,
} from "../src/api/local-commerce.ts";
import { resolveCheckoutShippingSummary } from "../src/lib/checkout-storage.ts";
import { sanitizeSafeImageUrl } from "../src/lib/socials.ts";
import {
  aggregateRoutePickList,
  buildDeliveryRouteCsv,
  buildDriverShareUrl,
  buildDriverSmsHref,
  buildPrintableRouteManifestHtml,
  formatDistanceSavings,
} from "../src/lib/delivery-route-helpers.ts";
import { saveConsolePortalToken, saveSettings } from "../src/lib/storage.ts";

function installMockStorage() {
  const local = new Map<string, string>();
  const session = new Map<string, string>();
  const wrap = (m: Map<string, string>) => ({
    get length() {
      return m.size;
    },
    key(i: number) {
      return Array.from(m.keys())[i] ?? null;
    },
    getItem(k: string) {
      return m.get(k) ?? null;
    },
    setItem(k: string, v: string) {
      m.set(k, String(v));
    },
    removeItem(k: string) {
      m.delete(k);
    },
    clear() {
      m.clear();
    },
  });
  Object.defineProperty(globalThis, "localStorage", {
    value: wrap(local),
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, "sessionStorage", {
    value: wrap(session),
    configurable: true,
    writable: true,
  });
}

test("resolveCheckoutShippingSummary calculates digital, BOPIS pickup, local courier, and parcel fees", () => {
  assert.deepEqual(resolveCheckoutShippingSummary("local_courier_uber", true, 699), {
    cents: 0,
    label: "Instant Digital Delivery",
  });
  assert.deepEqual(resolveCheckoutShippingSummary("local_pickup", false, 699), {
    cents: 0,
    label: "Local Store Pickup (Free)",
  });
  assert.deepEqual(resolveCheckoutShippingSummary("local_courier_uber", false, 699), {
    cents: 699,
    label: "Local Same-Day Courier (Uber Direct)",
  });
  assert.deepEqual(resolveCheckoutShippingSummary("local_courier_uber", false, -100), {
    cents: 0,
    label: "Local Same-Day Courier (Uber Direct)",
  });
  assert.deepEqual(resolveCheckoutShippingSummary("express", false, null), {
    cents: 1200,
    label: "Express Shipping",
  });
  assert.deepEqual(resolveCheckoutShippingSummary("local_delivery_self", false, 500), {
    cents: 500,
    label: "Local Store Delivery",
  });
});

test("Local Commerce frontend API client dispatches expected public and console HTTP requests", async () => {
  const prevFetch = globalThis.fetch;
  installMockStorage();
  saveSettings({
    apiBaseUrl: "",
    bearerToken: "tok_mock_owner",
    tenantId: "tenant_tcg",
    sessionActive: true,
    activeStoreSlug: "tcg-vault",
    themeMode: "light",
  });
  saveConsolePortalToken("tcg-vault", "cadm_mock_staff_tok");

  const calls: { url: string; method: string; body?: unknown; portalTok: string | null }[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    const hdrs = new Headers(init?.headers);
    calls.push({
      url,
      method: init?.method ?? "GET",
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
      portalTok: hdrs.get("x-portal-token"),
    });
    return new Response(JSON.stringify({ ok: true, eligible: true, customer_fee_cents: 699 }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;

  try {
    await getPublicLocalCommerceOptions("tcg-vault");
    await quotePublicLocalDelivery("tcg-vault", {
      dropoff_address: {
        label: "Buyer",
        line1: "742 Howard St",
        city: "San Francisco",
        postal_code: "94107",
        country: "US",
      },
      order_subtotal_cents: 5000,
    });
    await getLocalCommerceConfig("tcg-vault");
    await saveLocalCommerceConfig("tcg-vault", {
      sandbox_mode: true,
      customer_id: "sandbox_sim_store",
      pickup_address: {
        name: "Desk",
        street1: "100 Market St",
        city: "San Francisco",
        state: "CA",
        zip: "94105",
        country: "US",
        phone: "+14155550100",
      },
      policy: {
        enabled: true,
        pickup_enabled: true,
        pickup_prep_minutes: 30,
        max_radius_miles: 10,
        allowed_postal_prefixes: ["941"],
        max_courier_fee_cents: 3500,
        require_pin_above_cents: 10000,
        require_photo_proof: true,
        undeliverable_action: "return",
        robo_courier_mode: true,
      },
    });
    await dispatchOrderUberDirect("tcg-vault", "ord_123", { dropoff_phone: "+14155550199" });
    await syncOrderUberDirectStatus("tcg-vault", "ord_123");
    await cancelOrderUberDirect("tcg-vault", "ord_123", "Buyer requested pickup");

    assert.equal(calls.length, 7);
    assert.equal(calls[0].url, "/v1/cms/sites/tcg-vault/ops/local-commerce/options");
    assert.equal(calls[0].portalTok, null);
    assert.equal(calls[1].url, "/v1/cms/sites/tcg-vault/ops/local-commerce/quote");
    assert.equal(calls[1].method, "POST");
    assert.equal(calls[2].url, "/v1/cms/sites/tcg-vault/ops/local-commerce/config");
    assert.equal(calls[2].portalTok, "cadm_mock_staff_tok");
    assert.equal(calls[3].method, "PUT");
    assert.equal(calls[4].url, "/v1/cms/sites/tcg-vault/ops/orders/ord_123/local-delivery/dispatch");
    assert.equal(calls[5].url, "/v1/cms/sites/tcg-vault/ops/orders/ord_123/local-delivery/sync");
    assert.equal(calls[6].url, "/v1/cms/sites/tcg-vault/ops/orders/ord_123/local-delivery/cancel");

    await listEligibleLocalOrders("tcg-vault", true);
    await optimizeLocalDeliveryRoute("tcg-vault", { order_ids: ["ord_1", "ord_2"], return_to_depot: true });
    await listDeliveryRoutes("tcg-vault");
    await getDeliveryRoute("tcg-vault", "rte_1");
    await createDeliveryRoutes("tcg-vault", { driver_name: "Alex", order_ids: ["ord_1", "ord_2"] });
    await reorderDeliveryRouteStops("tcg-vault", "rte_1", { stop_ids: ["stp_2", "stp_1"], reoptimize: false });
    await dispatchDeliveryRoute("tcg-vault", "rte_1");
    await cancelDeliveryRoute("tcg-vault", "rte_1", "Snow day");
    await updateDeliveryRouteStopStatus("tcg-vault", "rte_1", "stp_1", { status: "delivered", verification_pin: "4242" }, "drv_tok_abc");
    await getDriverDeliveryRoute("tcg-vault", "rte_1", "drv_tok_abc");
    await updateDeliveryRoute("tcg-vault", "rte_1", { driver_name: "Jordan Lee" });
    await removeDeliveryRouteStop("tcg-vault", "rte_1", "stp_2");
    await rotateDeliveryRouteToken("tcg-vault", "rte_1");
    await requeueDeliveryRouteStop("tcg-vault", "rte_1", "stp_3", "Try tomorrow");
    await addDeliveryRouteStops("tcg-vault", "rte_1", { order_ids: ["ord_9"], reoptimize: true });

    assert.equal(calls[7].url, "/v1/cms/sites/tcg-vault/ops/local-commerce/eligible-orders?include_all=true");
    assert.equal(calls[8].url, "/v1/cms/sites/tcg-vault/ops/local-commerce/routes/optimize");
    assert.equal(calls[15].url, "/v1/cms/sites/tcg-vault/ops/local-commerce/routes/rte_1/stops/stp_1/status");
    assert.equal(calls[15].portalTok, null);
    assert.equal(calls[16].url, "/v1/cms/sites/tcg-vault/ops/local-commerce/driver/rte_1");
    assert.equal(calls[17].method, "PATCH");
    assert.equal(calls[17].url, "/v1/cms/sites/tcg-vault/ops/local-commerce/routes/rte_1");
    assert.equal(calls[18].method, "DELETE");
    assert.equal(calls[18].url, "/v1/cms/sites/tcg-vault/ops/local-commerce/routes/rte_1/stops/stp_2");
    assert.equal(calls[19].url, "/v1/cms/sites/tcg-vault/ops/local-commerce/routes/rte_1/rotate-token");
    assert.equal(calls[20].url, "/v1/cms/sites/tcg-vault/ops/local-commerce/routes/rte_1/stops/stp_3/requeue");
    assert.equal(calls[21].method, "POST");
    assert.equal(calls[21].url, "/v1/cms/sites/tcg-vault/ops/local-commerce/routes/rte_1/stops");
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test("delivery route CSV, HTML manifest escaping, and distance savings helpers behave safely", () => {
  assert.deepEqual(formatDistanceSavings(10, 6.25), { savedMiles: 3.75, savedPct: 38 });
  const mockRoute: DeliveryRouteRecord = {
    route_id: "rte_1",
    name: "Afternoon Loop",
    driver_name: "Alex <script>alert(1)</script>",
    driver_phone: "+14155550100",
    vehicle_label: "Van 1",
    status: "in_progress",
    return_to_depot: true,
    depot_address: {
      name: "Vault",
      company: "TCG Vault",
      street1: "100 Market St",
      city: "San Francisco",
      state: "CA",
      zip: "94105",
      country: "US",
    },
    distance_source: "coordinates",
    baseline_distance_miles: 12.0,
    optimized_distance_miles: 7.5,
    distance_saved_miles: 4.5,
    estimated_drive_minutes: 25,
    estimated_total_minutes: 35,
    planned_departure_at: "2026-11-23T22:00:00Z",
    driver_token: "drv_secret",
    google_maps_leg_urls: ["https://www.google.com/maps/dir/?api=1"],
    stops: [
      {
        stop_id: "stp_1",
        sequence: 1,
        order_id: "ord_1",
        customer_name: "=cmd|'/c calc'!A0",
        customer_phone: "+14155550199",
        address: {
          label: "Buyer",
          line1: "550 Howard St",
          city: "San Francisco",
          country: "US",
          postal_code: "94105",
        },
        item_count: 2,
        items_summary: "Booster Box x2",
        order_total_cents: 12000,
        verification_pin: "4821",
        require_pin: true,
        require_signature: false,
        require_photo: true,
        distance_from_prev_miles: 0.4,
        eta_minutes_from_start: 3,
        status: "en_route",
        google_maps_url: "https://www.google.com/maps/search/?api=1&query=550",
        apple_maps_url: "https://maps.apple.com/?daddr=550",
      },
    ],
    created_at: "2026-11-23T21:00:00Z",
    updated_at: "2026-11-23T21:00:00Z",
  };
  const csv = buildDeliveryRouteCsv(mockRoute);
  assert.ok(csv.includes("'=cmd|'/c calc'!A0"));
  assert.ok(!csv.includes("4821"));
  assert.ok(csv.includes("PIN Required (Ask Buyer)"));
  const html = buildPrintableRouteManifestHtml(mockRoute);
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok(!html.includes("4821"));
  assert.ok(html.includes("Van Load Pick-List Summary"));
  assert.equal(
    sanitizeSafeImageUrl("data:image/jpeg;base64,/9j/4AAQ=="),
    "data:image/jpeg;base64,/9j/4AAQ==",
  );
  assert.equal(sanitizeSafeImageUrl("data:image/svg+xml;base64,PHN2Zz4="), null);
  assert.equal(sanitizeSafeImageUrl("javascript:alert(1)"), null);
  assert.equal(
    sanitizeSafeImageUrl("https://cdn.example.com/pod.jpg"),
    "https://cdn.example.com/pod.jpg",
  );
  assert.deepEqual(aggregateRoutePickList(mockRoute), [
    { item: "Booster Box", quantity: 2, stopSequences: [1] },
  ]);
  assert.equal(
    buildDriverShareUrl("https://shop.galx.ai/", "/store/green/driver/rte_1", "drv_sec"),
    "https://shop.galx.ai/store/green/driver/rte_1#token=drv_sec",
  );
  assert.equal(
    buildDriverSmsHref("+1 (415) 555-0199", "On the way!"),
    "sms:+14155550199?&body=On%20the%20way!",
  );
});
