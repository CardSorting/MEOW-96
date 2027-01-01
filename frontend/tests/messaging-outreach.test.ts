// [LAYER: UI]
import assert from "node:assert/strict";
import test from "node:test";
import {
  canTransitionCampaignStatus,
  computeThreadSla,
  createOutreachDedupeKey,
  DEFAULT_CANNED_MACROS,
  DEFAULT_PRESENCE_SETTINGS,
  filterAudienceThreads,
  loadCannedMacros,
  loadOutreachCampaigns,
  loadPresenceSettings,
  OUTREACH_PLAYBOOKS,
  OutreachSendGuard,
  renderTemplateText,
  sanitizePlainText,
  saveCannedMacros,
  saveOutreachCampaigns,
  savePresenceSettings,
  transitionCampaignStatus,
  validateCampaignDraft,
  type OutreachCampaign,
} from "../src/lib/messaging-outreach.ts";
import type { DirectMessageRecord, DirectMessageThread } from "../src/types/galx.ts";

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? (map.get(key) ?? null) : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

const NOW_MS = Date.parse("2026-12-01T12:00:00.000Z");

const SAMPLE_THREADS: DirectMessageThread[] = [
  {
    id: "th_recent_vip",
    customerName: "Maya Lin",
    customerHandle: "@mayalin",
    isSubscriber: true,
    unreadCount: 2,
    updatedAt: "2026-11-29T12:00:00.000Z", // 2 days ago
  },
  {
    id: "th_recent_regular",
    customerName: "Jordan Patel",
    customerHandle: "@jpatel",
    isSubscriber: false,
    unreadCount: 0,
    updatedAt: "2026-11-15T12:00:00.000Z", // 16 days ago
  },
  {
    id: "th_inactive_old",
    customerName: "Samira Brooks",
    customerHandle: "@sbrooks",
    isSubscriber: false,
    unreadCount: 1,
    updatedAt: "2026-09-01T12:00:00.000Z", // 91 days ago
  },
];

test("OUTREACH_PLAYBOOKS includes all 4 required commerce outreach playbooks", () => {
  const ids = OUTREACH_PLAYBOOKS.map((p) => p.id);
  assert.deepEqual(ids, [
    "welcome",
    "abandoned_cart",
    "post_purchase",
    "vip_drop",
  ]);
});

test("sanitizePlainText and renderTemplateText neutralize XSS payloads safely", () => {
  const dirty = '<script>alert("xss")</script><b>Hello</b> {{customer_name}} from {{store_name}}!';
  const rendered = renderTemplateText(dirty, {
    customerName: "<img src=x onerror=alert(1)>Alex",
    storeName: "Neon Lab",
  });
  assert.equal(rendered, "Hello Alex from Neon Lab!");
  assert.equal(rendered.includes("<script"), false);
  assert.equal(rendered.includes("<img"), false);
  assert.equal(sanitizePlainText("a\u0000b\u0007c"), "abc");
});

test("filterAudienceThreads segments customers accurately across all segment modes", () => {
  assert.equal(filterAudienceThreads(SAMPLE_THREADS, "all", undefined, NOW_MS).length, 3);
  assert.deepEqual(
    filterAudienceThreads(SAMPLE_THREADS, "recent_buyers", undefined, NOW_MS).map((t) => t.id),
    ["th_recent_vip", "th_recent_regular"],
  );
  assert.deepEqual(
    filterAudienceThreads(SAMPLE_THREADS, "repeat_vip", undefined, NOW_MS).map((t) => t.id),
    ["th_recent_vip"],
  );
  assert.deepEqual(
    filterAudienceThreads(SAMPLE_THREADS, "inactive", undefined, NOW_MS).map((t) => t.id),
    ["th_inactive_old"],
  );
  assert.deepEqual(
    filterAudienceThreads(
      SAMPLE_THREADS,
      "custom",
      { onlyUnread: true, searchQuery: "maya" },
      NOW_MS,
    ).map((t) => t.id),
    ["th_recent_vip"],
  );
});

test("campaign status transitions enforce valid lifecycle and reject illegal jumps", () => {
  const draft: OutreachCampaign = {
    id: "camp_1",
    title: "VIP Drop",
    playbookId: "vip_drop",
    segment: "repeat_vip",
    body: "Early access is live!",
    status: "draft",
    recipientCount: 1,
    idempotencyKey: "idem_1",
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
  };

  const scheduled = transitionCampaignStatus(draft, "scheduled", {
    nowIso: "2026-12-01T10:05:00.000Z",
  });
  assert.equal(scheduled.status, "scheduled");

  const paused = transitionCampaignStatus(scheduled, "paused");
  assert.equal(paused.status, "paused");

  const sending = transitionCampaignStatus(paused, "sending");
  assert.equal(sending.status, "sending");

  const failed = transitionCampaignStatus(sending, "failed", {
    errorMessage: "<script>bad</script>Network timeout",
  });
  assert.equal(failed.status, "failed");
  assert.equal(failed.lastError, "Network timeout");

  const retrySending = transitionCampaignStatus(failed, "sending");
  const sent = transitionCampaignStatus(retrySending, "sent", {
    nowIso: "2026-12-01T10:10:00.000Z",
    recipientCount: 42,
  });
  assert.equal(sent.status, "sent");
  assert.equal(sent.sentAt, "2026-12-01T10:10:00.000Z");
  assert.equal(sent.recipientCount, 42);
  assert.equal(sent.lastError, undefined);

  assert.equal(canTransitionCampaignStatus("sent", "draft"), false);
  assert.throws(() => transitionCampaignStatus(sent, "draft"));
});

test("validateCampaignDraft rejects empty inputs and past schedules", () => {
  const bad = validateCampaignDraft({
    title: "A",
    body: "Hi",
    scheduledAt: "2020-01-01T00:00:00.000Z",
    nowMs: NOW_MS,
  });
  assert.equal(bad.valid, false);
  assert.equal(bad.errors.length, 3);

  const ok = validateCampaignDraft({
    title: "Holiday Check-in",
    body: "Thanks for shopping with us this season!",
    scheduledAt: "2026-12-02T12:00:00.000Z",
    nowMs: NOW_MS,
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.errors.length, 0);
});

test("OutreachSendGuard blocks rapid duplicate sends and supports release on failure", () => {
  const guard = new OutreachSendGuard(10_000);
  const key = createOutreachDedupeKey(["neon-lab", "th_1", "Hello world"]);

  assert.equal(guard.tryAcquire(key, 1000), true);
  assert.equal(guard.tryAcquire(key, 2500), false);
  assert.equal(guard.tryAcquire(key, 11_500), true);

  guard.release(key);
  assert.equal(guard.tryAcquire(key, 12_000), true);
});

test("computeThreadSla distinguishes replied, on_track, due_soon, and overdue threads", () => {
  const thread = SAMPLE_THREADS[0];
  const customerMsg = (createdAt: string): DirectMessageRecord => ({
    id: "m1",
    threadId: thread.id,
    senderRole: "customer",
    senderName: "Maya",
    body: "Where is my order?",
    priceCents: 0,
    createdAt,
  });
  const merchantMsg: DirectMessageRecord = {
    id: "m2",
    threadId: thread.id,
    senderRole: "merchant",
    senderName: "Shop",
    body: "On the way!",
    priceCents: 0,
    createdAt: "2026-12-01T11:55:00.000Z",
  };

  assert.equal(
    computeThreadSla(thread, [customerMsg("2026-12-01T11:50:00.000Z"), merchantMsg], NOW_MS).status,
    "replied",
  );
  assert.equal(
    computeThreadSla(thread, [customerMsg("2026-12-01T11:50:00.000Z")], NOW_MS).status,
    "on_track",
  );
  assert.equal(
    computeThreadSla(thread, [customerMsg("2026-12-01T11:15:00.000Z")], NOW_MS).status,
    "due_soon",
  );
  const overdue = computeThreadSla(thread, [customerMsg("2026-12-01T08:00:00.000Z")], NOW_MS);
  assert.equal(overdue.status, "overdue");
  assert.equal(overdue.tone, "destructive");
  assert.equal(overdue.label, "Overdue 4h");
});

test("storage loaders recover cleanly from corrupted JSON and invalid schemas", () => {
  const storage = createMemoryStorage();
  storage.setItem("galx:outreach:demo-shop:campaigns", "{not valid json!!!");
  storage.setItem("galx:outreach:demo-shop:macros", JSON.stringify({ wrong: "shape" }));
  storage.setItem("galx:outreach:demo-shop:presence", "<<<corrupt>>>");

  const camps = loadOutreachCampaigns("demo-shop", storage);
  assert.equal(camps.recoveredFromCorruption, true);
  assert.deepEqual(camps.data, []);

  const macros = loadCannedMacros("demo-shop", storage);
  assert.equal(macros.recoveredFromCorruption, true);
  assert.equal(macros.data.length, DEFAULT_CANNED_MACROS.length);

  const presence = loadPresenceSettings("demo-shop", storage);
  assert.equal(presence.recoveredFromCorruption, true);
  assert.deepEqual(presence.data, DEFAULT_PRESENCE_SETTINGS);

  // Round-trip save & load
  const sampleCamp: OutreachCampaign = {
    id: "camp_saved",
    title: "Saved",
    playbookId: "welcome",
    segment: "all",
    body: "Hello!",
    status: "draft",
    recipientCount: 0,
    idempotencyKey: "idem_saved",
    createdAt: "2026-12-01T12:00:00.000Z",
    updatedAt: "2026-12-01T12:00:00.000Z",
  };
  assert.equal(saveOutreachCampaigns("demo-shop", [sampleCamp], storage), true);
  assert.equal(loadOutreachCampaigns("demo-shop", storage).data.length, 1);

  assert.equal(saveCannedMacros("demo-shop", [...DEFAULT_CANNED_MACROS], storage), true);
  assert.equal(loadCannedMacros("demo-shop", storage).recoveredFromCorruption, false);

  assert.equal(
    savePresenceSettings(
      "demo-shop",
      { ...DEFAULT_PRESENCE_SETTINGS, status: "away" },
      storage,
    ),
    true,
  );
  assert.equal(loadPresenceSettings("demo-shop", storage).data.status, "away");
});
