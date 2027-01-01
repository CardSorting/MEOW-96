// [LAYER: UI]
import type {
  DirectMessageRecord,
  SubscriptionTierRecord,
  ViewerSafetySnapshot,
} from "../types/galx.ts";
import { loadSettings } from "../lib/storage.ts";
import { fetchSwr, invalidateSwrPrefix, tenantSwrKey } from "../lib/swr-cache.ts";
import { invalidateScopedCacheMap, onCacheInvalidation } from "./cache-bus.ts";
import { apiFetch } from "./http.ts";
import { storefrontViewerHeaders } from "./viewer-headers.ts";

export interface PublicDirectMessageView {
  id: string;
  threadId: string;
  senderRole: "merchant" | "customer";
  senderName: string;
  body?: string | null;
  priceCents: number;
  unlockableUrl?: string | null;
  unlockableNote?: string | null;
  createdAt: string;
  unlocked: boolean;
}

interface CreatorMessagesResponse {
  slug: string;
  viewerThreadId?: string;
  dmWelcomeMessage?: string | null;
  dmAllowTips?: boolean;
  broadcasts: PublicDirectMessageView[];
  messages: PublicDirectMessageView[];
  compliance?: ViewerSafetySnapshot;
}

export function getCreatorMessages(
  slug: string,
  signal?: AbortSignal,
): Promise<CreatorMessagesResponse> {
  return apiFetch<CreatorMessagesResponse>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/creator/messages`,
    {
      method: "GET",
      requireAuth: false,
      signal,
      headers: storefrontViewerHeaders(slug),
    },
  );
}

export function sendCreatorCustomerDm(
  slug: string,
  req: { customerName?: string; body: string; conductAcknowledged?: boolean },
): Promise<{
  id: string;
  threadId: string;
  senderRole: "customer";
  senderName: string;
  body: string;
  priceCents: number;
  createdAt: string;
}> {
  return apiFetch(`/v1/cms/sites/${encodeURIComponent(slug)}/creator/messages`, {
    method: "POST",
    requireAuth: false,
    headers: storefrontViewerHeaders(slug),
    body: JSON.stringify(req),
  });
}

interface CreateCreatorStripeIntentRequest {
  kind: "subscription" | "ppv_dm" | "tip";
  targetId?: string;
  months?: number;
  amountCents?: number;
}

interface CreateCreatorStripeIntentResponse {
  client_secret?: string;
  payment_intent_id?: string;
  publishable_key?: string;
  amount_cents?: number;
  currency?: string;
  stripe_configured?: boolean;
}

export async function createCreatorStripeIntent(
  slug: string,
  req: CreateCreatorStripeIntentRequest,
): Promise<CreateCreatorStripeIntentResponse> {
  return apiFetch<CreateCreatorStripeIntentResponse>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/creator/stripe/intent`,
    {
      method: "POST",
      requireAuth: false,
      headers: storefrontViewerHeaders(slug),
      body: JSON.stringify(req),
    },
  );
}

export async function unlockCreatorMessage(
  slug: string,
  messageId: string,
  paymentIntentId?: string,
): Promise<{ message: PublicDirectMessageView }> {
  const res = await apiFetch<{ message: PublicDirectMessageView }>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/creator/unlock-message`,
    {
      method: "POST",
      requireAuth: false,
      headers: storefrontViewerHeaders(slug),
      body: JSON.stringify(paymentIntentId ? { messageId, paymentIntentId } : { messageId }),
    },
  );
  invalidatePublicCreatorMembershipsCache(slug);
  return res;
}

export async function sendCreatorTip(
  slug: string,
  amountCents: number,
  customerName?: string,
  paymentIntentId?: string,
): Promise<{ entitlement: unknown; transaction: unknown }> {
  const res = await apiFetch<{ entitlement: unknown; transaction: unknown }>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/creator/tip`,
    {
      method: "POST",
      requireAuth: false,
      headers: storefrontViewerHeaders(slug),
      body: JSON.stringify(
        paymentIntentId
          ? { amountCents, customerName, paymentIntentId }
          : { amountCents, customerName },
      ),
    },
  );
  invalidatePublicCreatorMembershipsCache(slug);
  return res;
}

interface CreatorRevenueSummary {
  totalCents: number;
  subscriptionCents: number;
  ppvCents: number;
  tipCents: number;
  txCount: number;
}

export function getMerchantCreatorOverview(slug: string, forceRefresh = false): Promise<{
  slug: string;
  tiers?: SubscriptionTierRecord[];
  broadcasts?: DirectMessageRecord[];
  revenue?: CreatorRevenueSummary;
  dmWelcomeMessage?: string | null;
  dmAllowTips: boolean;
  threads: {
    id: string;
    customerName: string;
    customerHandle?: string;
    isSubscriber?: boolean;
    unreadCount: number;
    updatedAt: string;
  }[];
  messages: {
    id: string;
    threadId: string;
    senderRole: "merchant" | "customer";
    senderName: string;
    body: string;
    priceCents: number;
    unlockableUrl?: string;
    unlockableNote?: string;
    createdAt: string;
  }[];
}> {
  const run = () =>
    apiFetch<{
      slug: string;
      tiers?: SubscriptionTierRecord[];
      broadcasts?: DirectMessageRecord[];
      revenue?: CreatorRevenueSummary;
      dmWelcomeMessage?: string | null;
      dmAllowTips: boolean;
      threads: {
        id: string;
        customerName: string;
        customerHandle?: string;
        isSubscriber?: boolean;
        unreadCount: number;
        updatedAt: string;
      }[];
      messages: {
        id: string;
        threadId: string;
        senderRole: "merchant" | "customer";
        senderName: string;
        body: string;
        priceCents: number;
        unlockableUrl?: string;
        unlockableNote?: string;
        createdAt: string;
      }[];
    }>(`/v1/cms/sites/${encodeURIComponent(slug)}/creator/overview`, {
      method: "GET",
      timeoutMs: 25_000,
    });
  if (typeof window === "undefined") {
    return run();
  }
  const cacheKey = tenantSwrKey(
    loadSettings().tenantId,
    `creator_overview:${slug.trim().toLowerCase()}`,
  );
  return fetchSwr(cacheKey, run, {
    freshTtlMs: 120_000,
    staleTtlMs: 10 * 60 * 1000,
    forceRefresh,
    persistSession: true,
  });
}

export async function sendMerchantDmReply(
  slug: string,
  req: {
    threadId: string;
    body: string;
    priceCents?: number;
    unlockableUrl?: string;
    unlockableNote?: string;
  },
): Promise<{
  id: string;
  threadId: string;
  senderRole: "merchant";
  senderName: string;
  body: string;
  priceCents: number;
  unlockableUrl?: string;
  unlockableNote?: string;
  createdAt: string;
}> {
  const res = await apiFetch<{
    id: string;
    threadId: string;
    senderRole: "merchant";
    senderName: string;
    body: string;
    priceCents: number;
    unlockableUrl?: string;
    unlockableNote?: string;
    createdAt: string;
  }>(`/v1/cms/sites/${encodeURIComponent(slug)}/creator/dm/reply`, {
    method: "POST",
    body: JSON.stringify(req),
  });
  invalidateSwrPrefix(
    tenantSwrKey(loadSettings().tenantId, `creator_overview:${slug.trim().toLowerCase()}`),
  );
  return res;
}

export async function updateMerchantCreatorConfig(
  slug: string,
  req: {
    tiers?: unknown[];
    dmWelcomeMessage?: string;
    dmAllowTips?: boolean;
    broadcasts?: unknown[];
  },
): Promise<Record<string, unknown>> {
  const res = await apiFetch<Record<string, unknown>>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/creator/config`,
    {
      method: "POST",
      body: JSON.stringify(req),
    },
  );
  invalidatePublicCreatorMembershipsCache(slug);
  invalidateSwrPrefix(
    tenantSwrKey(loadSettings().tenantId, `creator_overview:${slug.trim().toLowerCase()}`),
  );
  return res;
}

interface PublicCreatorMembershipsResponse {
  slug: string;
  tiers: {
    id: string;
    name: string;
    priceCents: number;
    currency?: string;
    description: string;
    perks: string[];
    discount3MoPct?: number;
    discount6MoPct?: number;
    discount12MoPct?: number;
    badge?: string;
    active: boolean;
  }[];
  dmAllowTips?: boolean;
  entitlement: {
    activeTierId?: string | null;
    activeMonths: number;
    unlockedMessageIds: string[];
    tipTotalCents: number;
  };
  transactions: {
    id: string;
    kind: string;
    label: string;
    amountCents: number;
    currency: string;
    createdAt: string;
  }[];
}

const CREATOR_MEMBERSHIPS_TTL_MS = 15_000;
const publicCreatorMembershipsCache = new Map<
  string,
  { expiresAt: number; data: PublicCreatorMembershipsResponse }
>();

function invalidatePublicCreatorMembershipsCache(slug?: string): void {
  invalidateScopedCacheMap(publicCreatorMembershipsCache, slug);
}

onCacheInvalidation("creator", (slug) => invalidatePublicCreatorMembershipsCache(slug));
onCacheInvalidation("storefront", (slug) => invalidatePublicCreatorMembershipsCache(slug));
onCacheInvalidation("session", () => invalidatePublicCreatorMembershipsCache());

export async function getPublicCreatorMemberships(
  slug: string,
  signal?: AbortSignal,
): Promise<PublicCreatorMembershipsResponse> {
  const hdrs = storefrontViewerHeaders(slug);
  const cacheKey = `${slug}::${hdrs["x-portal-token"] || hdrs["x-viewer-key"] || "anon"}::${hdrs["x-cart-token"] || ""}`;
  if (typeof window !== "undefined") {
    const cached = publicCreatorMembershipsCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.data;
    }
  }
  const data = await apiFetch<PublicCreatorMembershipsResponse>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/creator/memberships`,
    {
      method: "GET",
      requireAuth: false,
      headers: hdrs,
      signal,
    },
  );
  if (typeof window !== "undefined") {
    if (publicCreatorMembershipsCache.size >= 32) {
      const oldestKey = publicCreatorMembershipsCache.keys().next().value;
      if (oldestKey !== undefined) publicCreatorMembershipsCache.delete(oldestKey);
    }
    publicCreatorMembershipsCache.set(cacheKey, {
      data,
      expiresAt: Date.now() + CREATOR_MEMBERSHIPS_TTL_MS,
    });
  }
  return data;
}

export async function subscribeCreatorTier(
  slug: string,
  tierId: string,
  months: 1 | 3 | 6 | 12,
  paymentIntentId?: string,
): Promise<{ entitlement: unknown; transaction: unknown }> {
  const res = await apiFetch<{ entitlement: unknown; transaction: unknown }>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/creator/subscribe`,
    {
      method: "POST",
      requireAuth: false,
      headers: storefrontViewerHeaders(slug),
      body: JSON.stringify(
        paymentIntentId ? { tierId, months, paymentIntentId } : { tierId, months },
      ),
    },
  );
  invalidatePublicCreatorMembershipsCache(slug);
  return res;
}

export async function unsubscribeCreatorTier(
  slug: string,
): Promise<{ entitlement: unknown }> {
  const res = await apiFetch<{ entitlement: unknown }>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/creator/unsubscribe`,
    {
      method: "POST",
      requireAuth: false,
      headers: storefrontViewerHeaders(slug),
      body: JSON.stringify({}),
    },
  );
  invalidatePublicCreatorMembershipsCache(slug);
  return res;
}
