// [LAYER: UI]
import { slugify } from "./format.ts";
import { sanitizePlainText, type MessengerPresenceStatus } from "./messaging-outreach.ts";
import { getSafeBrowserStorage } from "./ops-storage-helpers.ts";

export type MessengerTabId = "home" | "messages" | "help";

export interface MessengerOrderContext {
  orderId?: string;
  productTitle?: string;
  pagePath?: string;
  cartItemCount?: number;
}

export interface WidgetMessageItem {
  id: string;
  senderRole: "merchant" | "customer" | "system";
  senderName: string;
  body: string;
  createdAt: string;
  deliveryStatus?: "sending" | "sent" | "queued" | "failed";
  attachedOrderId?: string;
}

export interface OfflineLeadSubmission {
  id: string;
  name: string;
  email: string;
  orderId?: string;
  message: string;
  createdAt: string;
}

export interface MessengerFaqItem {
  id: string;
  category: "Orders & Shipping" | "Returns & Refunds" | "Account & Privacy" | "Payments";
  question: string;
  answer: string;
  actionLabel?: string;
  actionKind?: "track" | "cart" | "account" | "messages";
}

interface LeadValidationResult {
  valid: boolean;
  errors: {
    name?: string;
    email?: string;
    message?: string;
  };
}

export const QUICK_REPLY_SUGGESTIONS: readonly string[] = [
  "Where is my order?",
  "What are your shipping times?",
  "How do I start a return or exchange?",
  "Do you have this item in stock?",
];

export function buildMessengerFaqItems(storeName: string, supportEmail?: string): MessengerFaqItem[] {
  const safeStore = sanitizePlainText(storeName || "this store", 80) || "this store";
  const contactLine = supportEmail?.trim()
    ? ` You can also reach us at ${supportEmail.trim()}.`
    : "";
  return [
    {
      id: "faq-track-order",
      category: "Orders & Shipping",
      question: "How do I track my order?",
      answer: `Open the Track Order page and enter your Order ID and email (or tracking token) to see live fulfillment and carrier updates from ${safeStore}.`,
      actionLabel: "Track an Order",
      actionKind: "track",
    },
    {
      id: "faq-shipping-times",
      category: "Orders & Shipping",
      question: "What shipping speeds are available?",
      answer: `${safeStore} offers Standard, Express, and Priority delivery options at checkout. Most orders process within 1-2 business days.`,
      actionLabel: "View Cart",
      actionKind: "cart",
    },
    {
      id: "faq-returns",
      category: "Returns & Refunds",
      question: "How do returns and refunds work?",
      answer: `You can request a return or exchange directly from your Order Tracking or Account page. Share your Order ID in chat and our team will assist right away.${contactLine}`,
      actionLabel: "Go to Account",
      actionKind: "account",
    },
    {
      id: "faq-payments",
      category: "Payments",
      question: "Which payment methods are accepted?",
      answer: `${safeStore} accepts major credit/debit cards and supported digital wallets securely via encrypted checkout.`,
    },
    {
      id: "faq-contact-human",
      category: "Account & Privacy",
      question: "How do I talk to a person on the team?",
      answer: `Send a message in the Messages tab here or open the full Store Messages inbox to chat directly with ${safeStore}.${contactLine}`,
      actionLabel: "Open Full Inbox",
      actionKind: "messages",
    },
  ];
}

export function filterMessengerFaqs(
  items: readonly MessengerFaqItem[],
  query: string,
): MessengerFaqItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...items];
  const tokens = q.split(/\s+/).filter(Boolean);
  return items.filter((item) => {
    const hay = `${item.category} ${item.question} ${item.answer}`.toLowerCase();
    return tokens.every((tok) => hay.includes(tok));
  });
}

export function getPresenceMeta(status: MessengerPresenceStatus): {
  label: string;
  replyEstimate: string;
  dotClass: string;
} {
  switch (status) {
    case "online":
      return {
        label: "Online",
        replyEstimate: "Typically replies in a few minutes",
        dotClass: "bg-emerald-500",
      };
    case "away":
      return {
        label: "Away",
        replyEstimate: "Usually replies within a few hours",
        dotClass: "bg-amber-500",
      };
    case "offline":
    default:
      return {
        label: "Offline",
        replyEstimate: "Leave a message and we will email you back",
        dotClass: "bg-slate-400",
      };
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateOfflineLead(input: {
  name: string;
  email: string;
  message: string;
}): LeadValidationResult {
  const errors: LeadValidationResult["errors"] = {};
  const name = sanitizePlainText(input.name, 80);
  const email = input.email.trim();
  const message = sanitizePlainText(input.message, 1500);

  if (name.length < 2) {
    errors.name = "Please enter your name.";
  }
  if (!EMAIL_RE.test(email) || email.length > 254) {
    errors.email = "Please enter a valid email address.";
  }
  if (message.length < 5) {
    errors.message = "Please add a short message (at least 5 characters).";
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function formatContextSummary(context?: MessengerOrderContext): string | null {
  if (!context) return null;
  const parts: string[] = [];
  if (context.orderId?.trim()) {
    parts.push(`Order ${sanitizePlainText(context.orderId, 48)}`);
  }
  if (context.productTitle?.trim()) {
    parts.push(`Item: ${sanitizePlainText(context.productTitle, 64)}`);
  }
  if (typeof context.cartItemCount === "number" && context.cartItemCount > 0) {
    parts.push(`${context.cartItemCount} item${context.cartItemCount === 1 ? "" : "s"} in cart`);
  }
  return parts.length > 0 ? parts.join(" • ") : null;
}

export function buildMessageWithOrderContext(body: string, orderId?: string): string {
  const cleanBody = sanitizePlainText(body, 1500);
  const cleanOrder = sanitizePlainText(orderId ?? "", 48);
  if (!cleanOrder) return cleanBody;
  if (cleanBody.toLowerCase().includes(cleanOrder.toLowerCase())) {
    return cleanBody;
  }
  return `[Order ${cleanOrder}] ${cleanBody}`;
}

export function deduplicateWidgetMessages(
  existing: readonly WidgetMessageItem[],
  incoming: readonly WidgetMessageItem[],
): WidgetMessageItem[] {
  const byId = new Map<string, WidgetMessageItem>();
  for (const item of existing) {
    if (item && item.id) byId.set(item.id, item);
  }
  for (const item of incoming) {
    if (item && item.id) byId.set(item.id, item);
  }
  return Array.from(byId.values()).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function countUnreadMerchantMessages(
  messages: readonly WidgetMessageItem[],
  lastReadIso: string | null,
): number {
  const readMs = lastReadIso ? Date.parse(lastReadIso) : 0;
  const threshold = Number.isNaN(readMs) ? 0 : readMs;
  let count = 0;
  for (const msg of messages) {
    if (msg.senderRole !== "merchant") continue;
    const msgMs = Date.parse(msg.createdAt);
    if (Number.isNaN(msgMs) || msgMs > threshold) {
      count += 1;
    }
  }
  return count;
}

// --- Resilient session/local storage helpers ---

function widgetKey(slug: string, suffix: string): string {
  const clean = slugify(slug);
  return clean ? `galx:messenger:${clean}:${suffix}` : "";
}

function getSession(custom?: Storage | null): Storage | null {
  return getSafeBrowserStorage("sessionStorage", custom);
}

export function isGreetingDismissed(slug: string, storage?: Storage | null): boolean {
  const key = widgetKey(slug, "greeting-dismissed");
  const store = getSession(storage);
  if (!key || !store) return false;
  try {
    return store.getItem(key) === "1";
  } catch {
    return false;
  }
}

export function markGreetingDismissed(slug: string, storage?: Storage | null): void {
  const key = widgetKey(slug, "greeting-dismissed");
  const store = getSession(storage);
  if (!key || !store) return;
  try {
    store.setItem(key, "1");
  } catch {
    // ignore storage errors
  }
}

export function loadWidgetMessages(
  slug: string,
  storage?: Storage | null,
): WidgetMessageItem[] {
  const key = widgetKey(slug, "messages");
  const store = getSession(storage);
  if (!key || !store) return [];
  try {
    const raw = store.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      store.removeItem(key);
      return [];
    }
    return parsed.filter(
      (m): m is WidgetMessageItem =>
        Boolean(m) &&
        typeof m === "object" &&
        typeof (m as WidgetMessageItem).id === "string" &&
        typeof (m as WidgetMessageItem).body === "string" &&
        typeof (m as WidgetMessageItem).createdAt === "string",
    );
  } catch {
    try {
      store.removeItem(key);
    } catch {
      // ignore
    }
    return [];
  }
}

export function saveWidgetMessages(
  slug: string,
  messages: readonly WidgetMessageItem[],
  storage?: Storage | null,
): void {
  const key = widgetKey(slug, "messages");
  const store = getSession(storage);
  if (!key || !store) return;
  try {
    store.setItem(key, JSON.stringify(messages.slice(-80)));
  } catch {
    // ignore quota errors
  }
}

export function loadWidgetLastReadAt(slug: string, storage?: Storage | null): string | null {
  const key = widgetKey(slug, "last-read");
  const store = getSession(storage);
  if (!key || !store) return null;
  try {
    return store.getItem(key);
  } catch {
    return null;
  }
}

export function saveWidgetLastReadAt(
  slug: string,
  iso: string,
  storage?: Storage | null,
): void {
  const key = widgetKey(slug, "last-read");
  const store = getSession(storage);
  if (!key || !store) return;
  try {
    store.setItem(key, iso);
  } catch {
    // ignore
  }
}

export function saveOfflineLead(
  slug: string,
  lead: OfflineLeadSubmission,
  storage?: Storage | null,
): OfflineLeadSubmission[] {
  const key = widgetKey(slug, "leads");
  const store = getSession(storage);
  if (!key || !store) return [lead];
  let existing: OfflineLeadSubmission[] = [];
  try {
    const raw = store.getItem(key);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) existing = parsed as OfflineLeadSubmission[];
    }
  } catch {
    existing = [];
  }
  const next = [...existing.slice(-19), lead];
  try {
    store.setItem(key, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}
