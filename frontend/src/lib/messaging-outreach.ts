// [LAYER: UI]
import type { DirectMessageRecord, DirectMessageThread } from "../types/galx.ts";
import { slugify } from "./format.ts";
import { getSafeBrowserStorage } from "./ops-storage-helpers.ts";

type OutreachPlaybookId =
  | "welcome"
  | "abandoned_cart"
  | "post_purchase"
  | "vip_drop";

export type AudienceSegmentId =
  | "all"
  | "recent_buyers"
  | "repeat_vip"
  | "inactive"
  | "custom";

export type CampaignStatus =
  | "draft"
  | "scheduled"
  | "sending"
  | "sent"
  | "paused"
  | "cancelled"
  | "failed";

export type MessengerPresenceStatus = "online" | "away" | "offline";

export interface CustomAudienceFilter {
  subscribersOnly?: boolean;
  searchQuery?: string;
  onlyUnread?: boolean;
  inactiveDaysMin?: number;
}

export interface OutreachPlaybook {
  id: OutreachPlaybookId;
  title: string;
  tagline: string;
  description: string;
  recommendedSegment: AudienceSegmentId;
  defaultSubject: string;
  defaultBody: string;
  bestPracticeTip: string;
}

export interface OutreachCampaign {
  id: string;
  title: string;
  playbookId: OutreachPlaybookId | null;
  segment: AudienceSegmentId;
  customFilter?: CustomAudienceFilter;
  body: string;
  status: CampaignStatus;
  scheduledAt?: string;
  sentAt?: string;
  recipientCount: number;
  idempotencyKey: string;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CannedResponseMacro {
  id: string;
  shortcut: string;
  title: string;
  category: "shipping" | "orders" | "vip" | "general";
  body: string;
  updatedAt: string;
}

export interface MessengerPresenceSettings {
  status: MessengerPresenceStatus;
  replyTimeLabel: string;
  proactiveGreeting: string;
  proactiveEnabled: boolean;
}

export interface ThreadSlaBadge {
  status: "replied" | "on_track" | "due_soon" | "overdue";
  waitMinutes: number;
  label: string;
  tone: "success" | "primary" | "warning" | "destructive";
}

interface ValidationResult {
  valid: boolean;
  errors: string[];
}

interface StorageLoadResult<T> {
  data: T;
  recoveredFromCorruption: boolean;
}

const MAX_CAMPAIGN_TITLE_LEN = 120;
const MAX_CAMPAIGN_BODY_LEN = 2000;
export const MAX_MACRO_TITLE_LEN = 80;
export const MAX_MACRO_BODY_LEN = 1200;
const DUPLICATE_SEND_WINDOW_MS = 15_000;

export const OUTREACH_PLAYBOOKS: readonly OutreachPlaybook[] = [
  {
    id: "welcome",
    title: "Welcome New Customers",
    tagline: "Make a warm first impression",
    description:
      "Greet first-time shoppers and subscribers with a friendly hello and quick links to your bestsellers.",
    recommendedSegment: "recent_buyers",
    defaultSubject: "Welcome to {{store_name}}!",
    defaultBody:
      "Hi {{customer_name}}, thanks for stopping by {{store_name}}! Reply here anytime if you need help picking the right item or tracking an order.",
    bestPracticeTip: "Keep welcome messages short and invite a simple reply.",
  },
  {
    id: "abandoned_cart",
    title: "Abandoned Cart Follow-up",
    tagline: "Recover hesitant shoppers gently",
    description:
      "Check in with shoppers who left items behind and offer quick sizing, shipping, or checkout help.",
    recommendedSegment: "recent_buyers",
    defaultSubject: "Still thinking it over?",
    defaultBody:
      "Hi {{customer_name}}, we noticed you were checking out {{store_name}} recently. Have any questions about shipping or sizing? Just reply here and we will help right away.",
    bestPracticeTip: "Helpful, low-pressure check-ins convert better than aggressive reminders.",
  },
  {
    id: "post_purchase",
    title: "Post-Purchase Check-in",
    tagline: "Turn buyers into repeat fans",
    description:
      "Follow up after delivery to confirm everything arrived safely and invite feedback or reviews.",
    recommendedSegment: "recent_buyers",
    defaultSubject: "How is your order from {{store_name}}?",
    defaultBody:
      "Hi {{customer_name}}, hope you are loving your recent order from {{store_name}}! Let us know if you need any care tips or support.",
    bestPracticeTip: "Send 3-5 days after delivery so customers have tried the product.",
  },
  {
    id: "vip_drop",
    title: "VIP Early Access Drop",
    tagline: "Reward your most loyal supporters",
    description:
      "Give subscribers and repeat buyers first dibs on limited releases, restocks, or special perks.",
    recommendedSegment: "repeat_vip",
    defaultSubject: "VIP Early Access at {{store_name}}",
    defaultBody:
      "Hey {{customer_name}}, as one of our VIP supporters at {{store_name}}, you get early access to our newest drop before everyone else. Reply VIP if you want a direct link!",
    bestPracticeTip: "Pair with a clear perk or early-access window to boost replies.",
  },
];

export const AUDIENCE_SEGMENTS: readonly {
  id: AudienceSegmentId;
  label: string;
  description: string;
}[] = [
  { id: "all", label: "All Customers", description: "Every active conversation in your inbox" },
  {
    id: "recent_buyers",
    label: "Recent Buyers (30d)",
    description: "Customers active within the last 30 days",
  },
  {
    id: "repeat_vip",
    label: "Repeat & VIP",
    description: "Subscribers and loyal VIP supporters",
  },
  {
    id: "inactive",
    label: "Inactive (60d+)",
    description: "Customers who have not messaged in 60+ days",
  },
  {
    id: "custom",
    label: "Custom Filter",
    description: "Match by keyword, subscriber status, or unread threads",
  },
];

export const DEFAULT_CANNED_MACROS: readonly CannedResponseMacro[] = [
  {
    id: "macro_shipping",
    shortcut: "/shipping",
    title: "Shipping & Tracking",
    category: "shipping",
    body: "Hi {{customer_name}}, standard orders ship in 1-2 business days. You can check live carrier updates anytime on our Track Order page—just share your Order ID if you want me to look it up for you!",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "macro_returns",
    shortcut: "/return",
    title: "Easy Return / Exchange",
    category: "orders",
    body: "Hi {{customer_name}}, no problem at all! Share your Order ID and which item you would like to return or exchange, and I will get that started for you right away.",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "macro_thanks",
    shortcut: "/thanks",
    title: "Warm Thank You",
    category: "general",
    body: "Thank you so much for supporting {{store_name}}, {{customer_name}}! Let us know if there is anything else we can help with.",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "macro_vip",
    shortcut: "/vip",
    title: "VIP Perk Invite",
    category: "vip",
    body: "Hey {{customer_name}}! As a valued customer of {{store_name}}, you are on our early-access list for upcoming drops. Let me know what you are looking for next!",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
];

export const DEFAULT_PRESENCE_SETTINGS: MessengerPresenceSettings = {
  status: "online",
  replyTimeLabel: "Typically replies in a few minutes",
  proactiveGreeting: "Hi there! Have a question about an order or product? We are here to help.",
  proactiveEnabled: true,
};

/**
 * Strips HTML tags, script/style blocks, and control characters so stored text is strictly plain text.
 */
export function sanitizePlainText(raw: string, maxLength = MAX_CAMPAIGN_BODY_LEN): string {
  if (typeof raw !== "string") return "";
  const withoutScripts = raw
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]+>/g, "");
  // Remove NUL and non-printable control chars except tab/newline
  const cleaned = withoutScripts
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim();
  return cleaned.length > maxLength ? cleaned.slice(0, maxLength).trimEnd() : cleaned;
}

/**
 * Safe template interpolation for canned macros and playbooks.
 * Only replaces known allowlisted tokens with plain text (never evaluates expressions).
 */
export function renderTemplateText(
  template: string,
  vars: { customerName?: string; storeName?: string },
): string {
  const safeCustomer = sanitizePlainText(vars.customerName || "there", 80) || "there";
  const safeStore = sanitizePlainText(vars.storeName || "our store", 80) || "our store";
  return sanitizePlainText(template, MAX_CAMPAIGN_BODY_LEN)
    .replace(/\{\{\s*customer_name\s*\}\}/gi, safeCustomer)
    .replace(/\{\{\s*store_name\s*\}\}/gi, safeStore);
}

/**
 * Deterministic lightweight hash (FNV-1a 32-bit) for idempotency keys.
 */
export function createOutreachDedupeKey(parts: readonly string[]): string {
  const joined = parts.map((p) => p.trim().toLowerCase()).join("|");
  let hash = 2166136261;
  for (let i = 0; i < joined.length; i += 1) {
    hash ^= joined.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `idem_${(hash >>> 0).toString(36)}_${joined.length.toString(36)}`;
}

/**
 * In-memory idempotency guard to prevent duplicate sends (double-clicks or rapid retries).
 */
export class OutreachSendGuard {
  private readonly recent = new Map<string, number>();
  private readonly windowMs: number;

  constructor(windowMs = DUPLICATE_SEND_WINDOW_MS) {
    this.windowMs = Math.max(500, windowMs);
  }

  /**
   * Returns true if allowed to send (and records the key), or false if duplicate within window.
   */
  tryAcquire(key: string, nowMs = Date.now()): boolean {
    this.prune(nowMs);
    const prev = this.recent.get(key);
    if (prev !== undefined && nowMs - prev < this.windowMs) {
      return false;
    }
    this.recent.set(key, nowMs);
    return true;
  }

  /** Releases a key early (e.g. if the network request failed and user wants to retry). */
  release(key: string): void {
    this.recent.delete(key);
  }

  private prune(nowMs: number): void {
    for (const [k, ts] of this.recent.entries()) {
      if (nowMs - ts >= this.windowMs) {
        this.recent.delete(k);
      }
    }
  }
}

const VALID_TRANSITIONS: Record<CampaignStatus, readonly CampaignStatus[]> = {
  draft: ["scheduled", "sending", "cancelled"],
  scheduled: ["draft", "sending", "paused", "cancelled"],
  paused: ["scheduled", "sending", "cancelled", "draft"],
  sending: ["sent", "failed"],
  failed: ["draft", "scheduled", "sending", "cancelled"],
  sent: [],
  cancelled: ["draft"],
};

export function canTransitionCampaignStatus(
  from: CampaignStatus,
  to: CampaignStatus,
): boolean {
  return VALID_TRANSITIONS[from]?.includes(to) ?? false;
}

export function transitionCampaignStatus(
  campaign: OutreachCampaign,
  nextStatus: CampaignStatus,
  opts?: { nowIso?: string; errorMessage?: string; recipientCount?: number },
): OutreachCampaign {
  if (!canTransitionCampaignStatus(campaign.status, nextStatus)) {
    throw new Error(`Invalid campaign transition from "${campaign.status}" to "${nextStatus}"`);
  }
  const nowIso = opts?.nowIso ?? new Date().toISOString();
  return {
    ...campaign,
    status: nextStatus,
    updatedAt: nowIso,
    sentAt: nextStatus === "sent" ? nowIso : campaign.sentAt,
    recipientCount:
      typeof opts?.recipientCount === "number" && Number.isFinite(opts.recipientCount)
        ? Math.max(0, Math.floor(opts.recipientCount))
        : campaign.recipientCount,
    lastError:
      nextStatus === "failed"
        ? sanitizePlainText(opts?.errorMessage || "Delivery failed", 300)
        : undefined,
  };
}

export function validateCampaignDraft(input: {
  title: string;
  body: string;
  scheduledAt?: string;
  nowMs?: number;
}): ValidationResult {
  const errors: string[] = [];
  const cleanTitle = sanitizePlainText(input.title, MAX_CAMPAIGN_TITLE_LEN + 10);
  const cleanBody = sanitizePlainText(input.body, MAX_CAMPAIGN_BODY_LEN + 10);

  if (cleanTitle.length < 2) {
    errors.push("Campaign title must be at least 2 characters.");
  } else if (cleanTitle.length > MAX_CAMPAIGN_TITLE_LEN) {
    errors.push(`Campaign title cannot exceed ${MAX_CAMPAIGN_TITLE_LEN} characters.`);
  }

  if (cleanBody.length < 5) {
    errors.push("Message body must be at least 5 characters.");
  } else if (cleanBody.length > MAX_CAMPAIGN_BODY_LEN) {
    errors.push(`Message body cannot exceed ${MAX_CAMPAIGN_BODY_LEN} characters.`);
  }

  if (input.scheduledAt && input.scheduledAt.trim()) {
    const ts = Date.parse(input.scheduledAt);
    const now = input.nowMs ?? Date.now();
    if (Number.isNaN(ts)) {
      errors.push("Scheduled time is not a valid date.");
    } else if (ts < now - 60_000) {
      errors.push("Scheduled time must be in the future.");
    }
  }

  return { valid: errors.length === 0, errors };
}

export function filterAudienceThreads(
  threads: readonly DirectMessageThread[],
  segment: AudienceSegmentId,
  customFilter?: CustomAudienceFilter,
  nowMs = Date.now(),
): DirectMessageThread[] {
  const DAY_MS = 86_400_000;
  return threads.filter((thread) => {
    const updatedMs = Date.parse(thread.updatedAt);
    const ageDays = Number.isNaN(updatedMs) ? 0 : Math.max(0, (nowMs - updatedMs) / DAY_MS);

    switch (segment) {
      case "all":
        return true;
      case "recent_buyers":
        return ageDays <= 30;
      case "repeat_vip":
        return Boolean(thread.isSubscriber);
      case "inactive":
        return ageDays >= 60;
      case "custom": {
        if (customFilter?.subscribersOnly && !thread.isSubscriber) return false;
        if (customFilter?.onlyUnread && thread.unreadCount <= 0) return false;
        if (
          typeof customFilter?.inactiveDaysMin === "number" &&
          customFilter.inactiveDaysMin > 0 &&
          ageDays < customFilter.inactiveDaysMin
        ) {
          return false;
        }
        const q = customFilter?.searchQuery?.trim().toLowerCase();
        if (q) {
          const hay = `${thread.customerName} ${thread.customerHandle ?? ""}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      }
      default:
        return true;
    }
  });
}

/**
 * Computes an actionable SLA response-time badge for a customer conversation thread.
 */
export function computeThreadSla(
  thread: DirectMessageThread,
  threadMessages: readonly DirectMessageRecord[],
  nowMs = Date.now(),
): ThreadSlaBadge {
  const sorted = [...threadMessages].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const lastMsg = sorted[sorted.length - 1];

  if (lastMsg && lastMsg.senderRole === "merchant") {
    return {
      status: "replied",
      waitMinutes: 0,
      label: "Replied",
      tone: "success",
    };
  }

  // Waiting on merchant reply
  const referenceIso = lastMsg?.createdAt || thread.updatedAt;
  const refMs = Date.parse(referenceIso);
  const waitMinutes = Number.isNaN(refMs)
    ? 0
    : Math.max(0, Math.floor((nowMs - refMs) / 60_000));

  if (waitMinutes >= 120) {
    const hours = Math.floor(waitMinutes / 60);
    return {
      status: "overdue",
      waitMinutes,
      label: `Overdue ${hours}h`,
      tone: "destructive",
    };
  }
  if (waitMinutes >= 30) {
    return {
      status: "due_soon",
      waitMinutes,
      label: `Waiting ${waitMinutes}m`,
      tone: "warning",
    };
  }
  return {
    status: "on_track",
    waitMinutes,
    label: waitMinutes <= 1 ? "Just now" : `Waiting ${waitMinutes}m`,
    tone: "primary",
  };
}

// --- Resilient tenant-scoped localStorage persistence with corruption recovery ---

function getStorage(customStorage?: Storage | null): Storage | null {
  return getSafeBrowserStorage("localStorage", customStorage);
}

function outreachKey(slug: string, suffix: string): string {
  const clean = slugify(slug);
  return clean ? `galx:outreach:${clean}:${suffix}` : "";
}

const VALID_STATUSES = new Set<CampaignStatus>([
  "draft",
  "scheduled",
  "sending",
  "sent",
  "paused",
  "cancelled",
  "failed",
]);

const VALID_SEGMENTS = new Set<AudienceSegmentId>([
  "all",
  "recent_buyers",
  "repeat_vip",
  "inactive",
  "custom",
]);

function isValidCampaign(item: unknown): item is OutreachCampaign {
  if (!item || typeof item !== "object") return false;
  const c = item as Record<string, unknown>;
  return (
    typeof c.id === "string" &&
    c.id.length > 0 &&
    typeof c.title === "string" &&
    typeof c.body === "string" &&
    typeof c.status === "string" &&
    VALID_STATUSES.has(c.status as CampaignStatus) &&
    typeof c.segment === "string" &&
    VALID_SEGMENTS.has(c.segment as AudienceSegmentId) &&
    typeof c.createdAt === "string"
  );
}

export function loadOutreachCampaigns(
  slug: string,
  storage?: Storage | null,
): StorageLoadResult<OutreachCampaign[]> {
  const key = outreachKey(slug, "campaigns");
  const store = getStorage(storage);
  if (!key || !store) return { data: [], recoveredFromCorruption: false };
  try {
    const raw = store.getItem(key);
    if (!raw) return { data: [], recoveredFromCorruption: false };
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      store.removeItem(key);
      return { data: [], recoveredFromCorruption: true };
    }
    const valid = parsed.filter(isValidCampaign);
    const corrupted = valid.length !== parsed.length;
    if (corrupted) {
      store.setItem(key, JSON.stringify(valid));
    }
    return { data: valid, recoveredFromCorruption: corrupted };
  } catch {
    try {
      store.removeItem(key);
    } catch {
      // ignore
    }
    return { data: [], recoveredFromCorruption: true };
  }
}

export function saveOutreachCampaigns(
  slug: string,
  campaigns: readonly OutreachCampaign[],
  storage?: Storage | null,
): boolean {
  const key = outreachKey(slug, "campaigns");
  const store = getStorage(storage);
  if (!key || !store) return false;
  try {
    store.setItem(key, JSON.stringify(campaigns.slice(0, 100)));
    return true;
  } catch {
    return false;
  }
}

function isValidMacro(item: unknown): item is CannedResponseMacro {
  if (!item || typeof item !== "object") return false;
  const m = item as Record<string, unknown>;
  return (
    typeof m.id === "string" &&
    m.id.length > 0 &&
    typeof m.shortcut === "string" &&
    typeof m.title === "string" &&
    typeof m.body === "string"
  );
}

export function loadCannedMacros(
  slug: string,
  storage?: Storage | null,
): StorageLoadResult<CannedResponseMacro[]> {
  const key = outreachKey(slug, "macros");
  const store = getStorage(storage);
  if (!key || !store) {
    return { data: [...DEFAULT_CANNED_MACROS], recoveredFromCorruption: false };
  }
  try {
    const raw = store.getItem(key);
    if (!raw) {
      return { data: [...DEFAULT_CANNED_MACROS], recoveredFromCorruption: false };
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      store.removeItem(key);
      return { data: [...DEFAULT_CANNED_MACROS], recoveredFromCorruption: true };
    }
    const valid = parsed.filter(isValidMacro);
    if (valid.length === 0 && parsed.length > 0) {
      store.removeItem(key);
      return { data: [...DEFAULT_CANNED_MACROS], recoveredFromCorruption: true };
    }
    return { data: valid, recoveredFromCorruption: valid.length !== parsed.length };
  } catch {
    try {
      store.removeItem(key);
    } catch {
      // ignore
    }
    return { data: [...DEFAULT_CANNED_MACROS], recoveredFromCorruption: true };
  }
}

export function saveCannedMacros(
  slug: string,
  macros: readonly CannedResponseMacro[],
  storage?: Storage | null,
): boolean {
  const key = outreachKey(slug, "macros");
  const store = getStorage(storage);
  if (!key || !store) return false;
  try {
    store.setItem(key, JSON.stringify(macros.slice(0, 50)));
    return true;
  } catch {
    return false;
  }
}

export function loadPresenceSettings(
  slug: string,
  storage?: Storage | null,
): StorageLoadResult<MessengerPresenceSettings> {
  const key = outreachKey(slug, "presence");
  const store = getStorage(storage);
  if (!key || !store) {
    return { data: { ...DEFAULT_PRESENCE_SETTINGS }, recoveredFromCorruption: false };
  }
  try {
    const raw = store.getItem(key);
    if (!raw) {
      return { data: { ...DEFAULT_PRESENCE_SETTINGS }, recoveredFromCorruption: false };
    }
    const parsed = JSON.parse(raw) as Partial<MessengerPresenceSettings> | null;
    if (!parsed || typeof parsed !== "object") {
      store.removeItem(key);
      return { data: { ...DEFAULT_PRESENCE_SETTINGS }, recoveredFromCorruption: true };
    }
    const status: MessengerPresenceStatus =
      parsed.status === "online" || parsed.status === "away" || parsed.status === "offline"
        ? parsed.status
        : DEFAULT_PRESENCE_SETTINGS.status;
    return {
      data: {
        status,
        replyTimeLabel:
          sanitizePlainText(parsed.replyTimeLabel ?? "", 100) ||
          DEFAULT_PRESENCE_SETTINGS.replyTimeLabel,
        proactiveGreeting:
          sanitizePlainText(parsed.proactiveGreeting ?? "", 240) ||
          DEFAULT_PRESENCE_SETTINGS.proactiveGreeting,
        proactiveEnabled:
          typeof parsed.proactiveEnabled === "boolean"
            ? parsed.proactiveEnabled
            : DEFAULT_PRESENCE_SETTINGS.proactiveEnabled,
      },
      recoveredFromCorruption: false,
    };
  } catch {
    try {
      store.removeItem(key);
    } catch {
      // ignore
    }
    return { data: { ...DEFAULT_PRESENCE_SETTINGS }, recoveredFromCorruption: true };
  }
}

export function savePresenceSettings(
  slug: string,
  settings: MessengerPresenceSettings,
  storage?: Storage | null,
): boolean {
  const key = outreachKey(slug, "presence");
  const store = getStorage(storage);
  if (!key || !store) return false;
  try {
    store.setItem(key, JSON.stringify(settings));
    return true;
  } catch {
    return false;
  }
}
