// [LAYER: UI]
import assert from "node:assert/strict";
import test from "node:test";
import {
  buildMessageWithOrderContext,
  buildMessengerFaqItems,
  countUnreadMerchantMessages,
  deduplicateWidgetMessages,
  filterMessengerFaqs,
  formatContextSummary,
  getPresenceMeta,
  isGreetingDismissed,
  loadWidgetLastReadAt,
  loadWidgetMessages,
  markGreetingDismissed,
  saveOfflineLead,
  saveWidgetLastReadAt,
  saveWidgetMessages,
  validateOfflineLead,
  type WidgetMessageItem,
} from "../src/lib/messenger-widget.ts";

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

test("FAQ builder and filter match multi-token queries cleanly", () => {
  const items = buildMessengerFaqItems("Aurora Goods", "help@aurora.test");
  assert.ok(items.length >= 5);
  assert.equal(filterMessengerFaqs(items, "").length, items.length);

  const trackMatches = filterMessengerFaqs(items, "track order");
  assert.ok(trackMatches.some((i) => i.id === "faq-track-order"));

  const none = filterMessengerFaqs(items, "nonexistent-xyz-token");
  assert.equal(none.length, 0);
});

test("getPresenceMeta returns distinct labels and dots for online, away, offline", () => {
  assert.equal(getPresenceMeta("online").label, "Online");
  assert.equal(getPresenceMeta("away").label, "Away");
  assert.equal(getPresenceMeta("offline").label, "Offline");
});

test("validateOfflineLead rejects bad email/empty fields and accepts clean input", () => {
  const bad = validateOfflineLead({ name: "A", email: "not-an-email", message: "hi" });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.name);
  assert.ok(bad.errors.email);
  assert.ok(bad.errors.message);

  const ok = validateOfflineLead({
    name: "Alex Rivera",
    email: "alex@example.com",
    message: "When will my order ship?",
  });
  assert.equal(ok.valid, true);
  assert.deepEqual(ok.errors, {});
});

test("order context formatting attaches Order ID once without duplicating it", () => {
  assert.equal(
    formatContextSummary({ orderId: "ORD-42", productTitle: "Ceramic Mug", cartItemCount: 2 }),
    "Order ORD-42 • Item: Ceramic Mug • 2 items in cart",
  );
  assert.equal(formatContextSummary({}), null);

  assert.equal(
    buildMessageWithOrderContext("Where is my package?", "ORD-42"),
    "[Order ORD-42] Where is my package?",
  );
  assert.equal(
    buildMessageWithOrderContext("Question about ORD-42 delivery", "ORD-42"),
    "Question about ORD-42 delivery",
  );
  assert.equal(
    buildMessageWithOrderContext("<script>x()</script>Need help", "ORD-9"),
    "[Order ORD-9] Need help",
  );
});

test("deduplicateWidgetMessages merges by id and sorts chronologically", () => {
  const m1: WidgetMessageItem = {
    id: "m1",
    senderRole: "customer",
    senderName: "You",
    body: "Hello",
    createdAt: "2026-12-01T10:00:00.000Z",
    deliveryStatus: "sending",
  };
  const m1Updated: WidgetMessageItem = {
    ...m1,
    deliveryStatus: "sent",
  };
  const m2: WidgetMessageItem = {
    id: "m2",
    senderRole: "merchant",
    senderName: "Aurora Goods",
    body: "Hi there!",
    createdAt: "2026-12-01T10:01:00.000Z",
    deliveryStatus: "sent",
  };

  const merged = deduplicateWidgetMessages([m2, m1], [m1Updated]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, "m1");
  assert.equal(merged[0].deliveryStatus, "sent");
  assert.equal(merged[1].id, "m2");
});

test("countUnreadMerchantMessages only counts merchant replies after lastReadIso", () => {
  const msgs: WidgetMessageItem[] = [
    {
      id: "1",
      senderRole: "merchant",
      senderName: "Shop",
      body: "Old reply",
      createdAt: "2026-12-01T09:00:00.000Z",
    },
    {
      id: "2",
      senderRole: "customer",
      senderName: "You",
      body: "Follow up",
      createdAt: "2026-12-01T10:05:00.000Z",
    },
    {
      id: "3",
      senderRole: "merchant",
      senderName: "Shop",
      body: "New reply",
      createdAt: "2026-12-01T10:10:00.000Z",
    },
  ];
  assert.equal(countUnreadMerchantMessages(msgs, null), 2);
  assert.equal(countUnreadMerchantMessages(msgs, "2026-12-01T10:00:00.000Z"), 1);
  assert.equal(countUnreadMerchantMessages(msgs, "2026-12-01T10:15:00.000Z"), 0);
});

test("widget session storage handles greeting dismissal, offline leads, and corrupted data", () => {
  const storage = createMemoryStorage();
  assert.equal(isGreetingDismissed("aurora", storage), false);
  markGreetingDismissed("aurora", storage);
  assert.equal(isGreetingDismissed("aurora", storage), true);

  storage.setItem("galx:messenger:aurora:messages", "corrupt{{json");
  assert.deepEqual(loadWidgetMessages("aurora", storage), []);

  const msg: WidgetMessageItem = {
    id: "w1",
    senderRole: "customer",
    senderName: "You",
    body: "Hi",
    createdAt: "2026-12-01T10:00:00.000Z",
  };
  saveWidgetMessages("aurora", [msg], storage);
  assert.equal(loadWidgetMessages("aurora", storage).length, 1);

  saveWidgetLastReadAt("aurora", "2026-12-01T10:05:00.000Z", storage);
  assert.equal(loadWidgetLastReadAt("aurora", storage), "2026-12-01T10:05:00.000Z");

  const leads = saveOfflineLead(
    "aurora",
    {
      id: "lead_1",
      name: "Alex",
      email: "alex@example.com",
      message: "Need help with sizing",
      createdAt: "2026-12-01T10:06:00.000Z",
    },
    storage,
  );
  assert.equal(leads.length, 1);
});
