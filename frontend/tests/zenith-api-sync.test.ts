// [LAYER: UI]
import assert from "node:assert/strict";
import test from "node:test";
import {
  acknowledgeLocalArrivalCheckin,
  appendCustodyEventRemote,
  completeLocalArrivalCheckin,
  createLastMileContractRemote,
  createOutreachCampaign,
  createPickingSessionRemote,
  createPublicOrderContract,
  deleteOutreachCampaign,
  deleteOutreachMacro,
  getLastMileContractRemote,
  getLocalCommercePacing,
  getMessengerSettings,
  getPublicLocalCommerceSlots,
  getPublicLocalCommerceStatus,
  getPublicMessengerConfig,
  getPublicOrderContract,
  listLastMileContractsRemote,
  listLocalArrivalCheckins,
  listOutreachCampaigns,
  listOutreachMacros,
  listPickingSessionsRemote,
  saveLocalCommercePacing,
  saveMessengerSettingsRemote,
  stagePickingSessionRemote,
  submitPublicArrivalCheckin,
  updateOutreachCampaign,
  updatePickingSessionRemote,
  upsertOutreachMacro,
} from "../src/api/zenith-ops.ts";
import { BACKEND_CAPABILITY_GAPS } from "../src/lib/backend-gaps.ts";
import {
  createLastMileContract,
  hydrateLastMileContractsFromServer,
  syncCustodyEventToServer,
  syncLastMileContractToServer,
} from "../src/lib/last-mile-contracts.ts";
import {
  DEFAULT_LOCAL_PICKUP_CONFIG,
  normalizeKitchenPacing,
} from "../src/lib/local-commerce-ops.ts";
import {
  DEFAULT_PRESENCE_SETTINGS,
  type OutreachCampaign,
} from "../src/lib/messaging-outreach.ts";
import {
  hydrateLocalCommerceOpsFromServer,
  hydrateOutreachFromServer,
  syncArrivalCheckinToServer,
  syncLocalCommercePacingToServer,
  syncOutreachCampaignToServer,
  syncOutreachMacroToServer,
  syncPresenceSettingsToServer,
} from "../src/lib/zenith-ops-sync.ts";
import {
  createPickSession,
  hydratePickSessionsFromServer,
  syncPickSessionToServer,
} from "../src/lib/picking-fulfillment.ts";

interface RecordedCall {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(k: string) {
      return map.get(k) ?? null;
    },
    key(i: number) {
      return Array.from(map.keys())[i] ?? null;
    },
    removeItem(k: string) {
      map.delete(k);
    },
    setItem(k: string, v: string) {
      map.set(k, v);
    },
  };
}

function installMockWindow(storage: Storage) {
  const prevWindow = (globalThis as { window?: unknown }).window;
  const prevLocalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  (globalThis as { window?: unknown }).window = {
    localStorage: storage,
    sessionStorage: storage,
    location: { origin: "https://galx.local" },
    dispatchEvent: () => true,
  };
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    writable: true,
    value: storage,
  });
  return () => {
    (globalThis as { window?: unknown }).window = prevWindow;
    if (prevLocalStorage) {
      Object.defineProperty(globalThis, "localStorage", prevLocalStorage);
    } else {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  };
}

function withFetchMock(
  handler: (call: RecordedCall) => { status?: number; json?: unknown } | Promise<{ status?: number; json?: unknown }>,
) {
  const calls: RecordedCall[] = [];
  const prevFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method ?? "GET").toUpperCase();
    const headers: Record<string, string> = {};
    if (init?.headers && typeof init.headers === "object") {
      for (const [k, v] of Object.entries(init.headers as Record<string, string>)) {
        headers[k.toLowerCase()] = v;
      }
    }
    const rawBody = typeof init?.body === "string" ? init.body : undefined;
    const body = rawBody ? JSON.parse(rawBody) : undefined;
    const call: RecordedCall = { method, url, headers, body };
    calls.push(call);
    const out = await handler(call);
    const status = out.status ?? 200;
    return new Response(JSON.stringify(out.json ?? {}), {
      status,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  return {
    calls,
    restore: () => {
      globalThis.fetch = prevFetch;
    },
  };
}

test("zenith-ops REST client hits exact paths, methods, auth headers, and payloads", async () => {
  const storage = createMemoryStorage();
  const restoreWindow = installMockWindow(storage);
  const { calls, restore: restoreFetch } = withFetchMock((call) => {
    if (call.url.endsWith("/auth/owner-sso")) {
      return { status: 200, json: { token: "portal_tok_123" } };
    }
    return { status: 200, json: { ok: true } };
  });

  try {
    const slug = "acme-shop";

    // Outreach & Messenger
    await listOutreachCampaigns(slug);
    await createOutreachCampaign(slug, { id: "cmp_1" } as OutreachCampaign);
    await updateOutreachCampaign(slug, "cmp_1", { title: "Updated" });
    await deleteOutreachCampaign(slug, "cmp_1");
    await listOutreachMacros(slug);
    await upsertOutreachMacro(slug, {
      id: "m1",
      shortcut: "/hi",
      title: "Hi",
      category: "general",
      body: "Hello",
      updatedAt: "2026-01-01T00:00:00Z",
    });
    await deleteOutreachMacro(slug, "m1");
    await getMessengerSettings(slug);
    await saveMessengerSettingsRemote(slug, { ...DEFAULT_PRESENCE_SETTINGS, supportEmail: "hi@acme.dev" });
    await getPublicMessengerConfig(slug);

    // Local Commerce Pacing, Slots & Curbside Arrival
    await getLocalCommercePacing(slug);
    await saveLocalCommercePacing(slug, {
      config: DEFAULT_LOCAL_PICKUP_CONFIG,
      pacing: normalizeKitchenPacing({ mode: "busy" }),
    });
    await getPublicLocalCommerceStatus(slug);
    await getPublicLocalCommerceSlots(slug, "2026-12-10");
    await listLocalArrivalCheckins(slug);
    await submitPublicArrivalCheckin(slug, "ord_1", { method: "curbside", spotNumber: "4" });
    await acknowledgeLocalArrivalCheckin(slug, "ord_1");
    await completeLocalArrivalCheckin(slug, "ord_1");

    // Associate Picking & Staging
    await listPickingSessionsRemote(slug);
    await createPickingSessionRemote(slug, { orderId: "ord_1" } as never);
    await updatePickingSessionRemote(slug, "ord_1", { status: "ready_to_stage" });
    await stagePickingSessionRemote(slug, "ord_1", {
      binCode: "A-1",
      zone: "front_counter",
      bagCount: 2,
      associateName: "Sam",
      sealed: true,
      stagedAtIso: "2026-12-10T10:00:00Z",
    });

    // Last-Mile Service Contracts & Custody
    await listLastMileContractsRemote(slug);
    await createLastMileContractRemote(slug, { contractId: "ctr_1" } as never);
    await getLastMileContractRemote(slug, "ctr_1");
    await appendCustodyEventRemote(slug, "ctr_1", { seq: 1 } as never);
    await getPublicOrderContract(slug, "ord_1");
    await createPublicOrderContract(slug, "ord_1", { contractId: "ctr_1" } as never);

    const apiCalls = calls.filter((c) => !c.url.endsWith("/auth/owner-sso"));
    assert.equal(apiCalls.length, 28);

    const opsCalls = apiCalls.filter((c) => c.url.includes("/ops/"));
    assert.equal(opsCalls.length, 22);
    for (const oc of opsCalls) {
      assert.equal(oc.headers["x-portal-token"], "portal_tok_123", `Missing portal token on ${oc.url}`);
    }

    const publicCalls = apiCalls.filter((c) => !c.url.includes("/ops/"));
    assert.equal(publicCalls.length, 6);
    assert.ok(publicCalls.some((c) => c.method === "GET" && c.url.endsWith("/v1/cms/sites/acme-shop/messenger/public")));
    assert.ok(publicCalls.some((c) => c.method === "GET" && c.url.endsWith("/v1/cms/sites/acme-shop/local-commerce/slots?date=2026-12-10")));
    assert.ok(publicCalls.some((c) => c.method === "POST" && c.url.endsWith("/v1/cms/sites/acme-shop/orders/ord_1/arrival-checkin")));
    assert.ok(publicCalls.some((c) => c.method === "POST" && c.url.endsWith("/v1/cms/sites/acme-shop/orders/ord_1/contract")));
  } finally {
    restoreFetch();
    restoreWindow();
  }
});

test("resilient server-sync helpers hydrate from server and fall back cleanly when offline", async () => {
  const storage = createMemoryStorage();
  const restoreWindow = installMockWindow(storage);

  // 1. Offline / rejecting fetch must never throw and must return local fallback
  const prevFetch = globalThis.fetch;
  globalThis.fetch = (async () => {
    throw new Error("Network offline");
  }) as typeof fetch;

  try {
    const outreachOffline = await hydrateOutreachFromServer("acme", storage);
    assert.equal(outreachOffline.fromServer, false);
    assert.ok(Array.isArray(outreachOffline.macros));

    assert.equal(await syncOutreachCampaignToServer("acme", { id: "c1" } as OutreachCampaign, "create"), false);
    assert.equal(
      await syncOutreachMacroToServer("acme", {
        id: "m1",
        shortcut: "/s",
        title: "S",
        category: "general",
        body: "B",
        updatedAt: "2026-01-01T00:00:00Z",
      }),
      false,
    );
    assert.equal(await syncPresenceSettingsToServer("acme", DEFAULT_PRESENCE_SETTINGS), false);

    const localOpsOffline = await hydrateLocalCommerceOpsFromServer("acme");
    assert.equal(localOpsOffline.fromServer, false);
    assert.equal(
      await syncLocalCommercePacingToServer("acme", DEFAULT_LOCAL_PICKUP_CONFIG, normalizeKitchenPacing({ mode: "rush" })),
      false,
    );
    assert.equal(
      await syncArrivalCheckinToServer("acme", {
        orderId: "ord_1",
        pickupCode: "#RD_1",
        customerName: "Ada",
        method: "curbside",
        vehicleNote: "Blue Civic",
        spotNumber: "2",
        checkedInAtIso: "2026-12-10T10:00:00Z",
        acknowledgedAtIso: null,
        handedOffAtIso: null,
      }),
      false,
    );

    const pickSession = createPickSession({
      orderId: "ord_1",
      storeSlug: "acme",
      items: [{ sku: "SKU1", title: "Tea", qtyRequested: 1, zone: "ambient_aisle" }],
    });
    assert.equal(await syncPickSessionToServer(pickSession), false);
    const pickOffline = await hydratePickSessionsFromServer("acme");
    assert.equal(pickOffline.fromServer, false);
    assert.equal(pickOffline.sessions.length, 1);

    const contract = createLastMileContract({
      orderId: "ord_1",
      storeSlug: "acme",
      fulfillmentChannel: "curbside_pickup",
      sla: {
        pickupWindowStartIso: "2026-12-10T10:00:00Z",
        pickupWindowEndIso: "2026-12-10T11:00:00Z",
        deliveryPromiseByIso: "2026-12-10T12:00:00Z",
        maxHoldMinutes: 60,
        temperatureClass: "ambient",
        fragilityClass: "standard",
      },
      consumerTerms: {
        handoffPreference: "pin_verified_handoff",
        substitutionPreference: "allow_similar",
      },
    });
    assert.equal(await syncLastMileContractToServer(contract), false);
    assert.equal(await syncCustodyEventToServer("acme", contract.contractId, contract.custodyChain[0]), false);
    const contractOffline = await hydrateLastMileContractsFromServer("acme");
    assert.equal(contractOffline.fromServer, false);
    assert.equal(contractOffline.contracts.length, 1);
  } finally {
    globalThis.fetch = prevFetch;
    restoreWindow();
  }
});

test("BACKEND_CAPABILITY_GAPS removes implemented Zenith backend capabilities", () => {
  const ids = new Set(BACKEND_CAPABILITY_GAPS.map((g) => g.id));
  assert.equal(ids.has("console-outreach-campaigns"), false);
  assert.equal(ids.has("console-bookings-scheduling"), false);
  assert.equal(ids.has("console-events-ticketing"), false);
  assert.equal(ids.has("local-commerce-kitchen-pacing-curbside"), false);
  assert.equal(ids.has("associate-picking-staging"), false);
  assert.equal(ids.has("last-mile-service-contracts"), false);
  assert.ok(ids.has("collections-crud"));
});
