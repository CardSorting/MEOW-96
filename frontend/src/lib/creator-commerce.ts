// [LAYER: UI]
import type {
  DirectMessageRecord,
  DirectMessageThread,
  SubscriptionTierRecord,
} from "../types/galx.ts";
import { slugify } from "./format.ts";

export interface TenantViewerEntitlement {
  activeTierId: string | null;
  activeMonths: number;
  unlockedMessageIds: string[];
  tipTotalCents: number;
}

interface BundlePriceSummary {
  months: number;
  discountPct: number;
  totalCents: number;
  effectiveMonthlyCents: number;
}

interface TenantCreatorTransaction {
  id: string;
  kind: "subscription" | "ppv_dm" | "tip";
  label: string;
  amountCents: number;
  currency: string;
  createdAt: string;
}

interface TenantCreatorRevenueSummary {
  totalCents: number;
  subscriptionCents: number;
  ppvCents: number;
  tipCents: number;
  txCount: number;
}

const DEFAULT_ENTITLEMENT: TenantViewerEntitlement = {
  activeTierId: null,
  activeMonths: 1,
  unlockedMessageIds: [],
  tipTotalCents: 0,
};

function tenantPrefix(slug: string): string {
  const clean = slugify(slug);
  return clean ? `galx:creator:${clean}` : "";
}

export function getTenantEntitlementKey(slug: string): string {
  const prefix = tenantPrefix(slug);
  return prefix ? `${prefix}:entitlements` : "";
}

export function getTenantDmThreadsKey(slug: string, viewerScope?: string): string {
  const prefix = tenantPrefix(slug);
  if (!prefix) return "";
  const scope = viewerScope?.trim();
  return scope ? `${prefix}:${scope}:dm-threads` : `${prefix}:dm-threads`;
}

export function getTenantDmMessagesKey(slug: string, viewerScope?: string): string {
  const prefix = tenantPrefix(slug);
  if (!prefix) return "";
  const scope = viewerScope?.trim();
  return scope ? `${prefix}:${scope}:dm-messages` : `${prefix}:dm-messages`;
}

export function getTenantGuestThreadKey(slug: string): string {
  const prefix = tenantPrefix(slug);
  return prefix ? `${prefix}:guest-thread-id` : "";
}

export function getTenantTransactionsKey(slug: string): string {
  const prefix = tenantPrefix(slug);
  return prefix ? `${prefix}:transactions` : "";
}

function notifyCreatorStorageChange(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent("galx:creator-storage", { detail: { key } }));
  } catch {
    // Ignore in non-DOM environments.
  }
}

export function getOrCreateTenantGuestThreadId(slug: string): string {
  const key = getTenantGuestThreadKey(slug);
  if (!key || typeof window === "undefined" || !window.sessionStorage) {
    return "thread_guest";
  }
  try {
    const existing = window.sessionStorage.getItem(key);
    if (existing && existing.trim()) return existing;
    const created =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? `thread_${crypto.randomUUID().slice(0, 12)}`
        : `thread_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    window.sessionStorage.setItem(key, created);
    return created;
  } catch {
    return "thread_guest";
  }
}

export function subscribeToTenantCreatorStorage(
  slug: string,
  onUpdate: () => void,
  viewerScope?: string,
): () => void {
  if (typeof window === "undefined") return () => {};
  const watched = new Set(
    [
      getTenantEntitlementKey(slug),
      getTenantDmThreadsKey(slug),
      getTenantDmMessagesKey(slug),
      ...(viewerScope?.trim()
        ? [
            getTenantDmThreadsKey(slug, viewerScope),
            getTenantDmMessagesKey(slug, viewerScope),
          ]
        : []),
      getTenantTransactionsKey(slug),
    ].filter(Boolean),
  );
  if (watched.size === 0) return () => {};
  const storageHandler = (e: StorageEvent) => {
    if (e.key && watched.has(e.key)) {
      onUpdate();
    }
  };
  const customHandler = (e: Event) => {
    const key = (e as CustomEvent<{ key?: string }>).detail?.key;
    if (key && watched.has(key)) {
      onUpdate();
    }
  };
  window.addEventListener("storage", storageHandler);
  window.addEventListener("galx:creator-storage", customHandler);
  return () => {
    window.removeEventListener("storage", storageHandler);
    window.removeEventListener("galx:creator-storage", customHandler);
  };
}

export function loadTenantEntitlement(slug: string): TenantViewerEntitlement {
  const key = getTenantEntitlementKey(slug);
  if (!key || typeof window === "undefined" || !window.localStorage) {
    return {
      ...DEFAULT_ENTITLEMENT,
      unlockedMessageIds: [],
    };
  }
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return { ...DEFAULT_ENTITLEMENT };
    const parsed = JSON.parse(raw) as Partial<TenantViewerEntitlement>;
    return {
      activeTierId: parsed.activeTierId ?? null,
      activeMonths: parsed.activeMonths ?? 1,
      unlockedMessageIds: [...(parsed.unlockedMessageIds ?? [])],
      tipTotalCents: parsed.tipTotalCents ?? 0,
    };
  } catch {
    return { ...DEFAULT_ENTITLEMENT };
  }
}

export function saveTenantEntitlement(
  slug: string,
  next: TenantViewerEntitlement,
): void {
  const key = getTenantEntitlementKey(slug);
  if (!key || typeof window === "undefined" || !window.localStorage) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(next));
    notifyCreatorStorageChange(key);
  } catch {
    // Ignore storage quota or private-browsing errors.
  }
}

export function computeBundlePricing(
  tier: Pick<
    SubscriptionTierRecord,
    "priceCents" | "discount3MoPct" | "discount6MoPct" | "discount12MoPct"
  >,
  months: 1 | 3 | 6 | 12,
): BundlePriceSummary {
  const discountPct =
    months === 3
      ? Math.max(0, Math.min(80, tier.discount3MoPct ?? 10))
      : months === 6
        ? Math.max(0, Math.min(80, tier.discount6MoPct ?? 15))
        : months === 12
          ? Math.max(0, Math.min(80, tier.discount12MoPct ?? 25))
          : 0;
  const safeMonthly = Number.isFinite(tier.priceCents) ? Math.max(0, tier.priceCents) : 0;
  const baseTotal = safeMonthly * months;
  const totalCents = Math.round(baseTotal * (1 - discountPct / 100));
  const effectiveMonthlyCents = Math.round(totalCents / months);
  return { months, discountPct, totalCents, effectiveMonthlyCents };
}

export function canViewDirectMessage(
  msg: Pick<DirectMessageRecord, "id" | "senderRole" | "priceCents">,
  entitlement: TenantViewerEntitlement,
): boolean {
  if (msg.senderRole === "customer" || msg.priceCents <= 0) return true;
  return entitlement.unlockedMessageIds.includes(msg.id);
}

export function loadTenantDmThreads(
  slug: string,
  viewerScope?: string,
): DirectMessageThread[] {
  const key = getTenantDmThreadsKey(slug, viewerScope);
  if (!key || typeof window === "undefined" || !window.sessionStorage) return [];
  try {
    const raw = window.sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as DirectMessageThread[]) : [];
  } catch {
    return [];
  }
}

export function saveTenantDmThreads(
  slug: string,
  threads: DirectMessageThread[],
  viewerScope?: string,
): void {
  const key = getTenantDmThreadsKey(slug, viewerScope);
  if (!key || typeof window === "undefined" || !window.sessionStorage) return;
  try {
    window.sessionStorage.setItem(key, JSON.stringify(threads));
    const legacyKey = getTenantDmThreadsKey(slug);
    if (legacyKey && window.localStorage) {
      window.localStorage.removeItem(legacyKey);
    }
    notifyCreatorStorageChange(key);
  } catch {
    // Ignore storage errors.
  }
}

export function loadTenantDmMessages(
  slug: string,
  viewerScope?: string,
): DirectMessageRecord[] {
  const key = getTenantDmMessagesKey(slug, viewerScope);
  if (!key || typeof window === "undefined" || !window.sessionStorage) return [];
  try {
    const raw = window.sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as DirectMessageRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveTenantDmMessages(
  slug: string,
  messages: DirectMessageRecord[],
  viewerScope?: string,
): void {
  const key = getTenantDmMessagesKey(slug, viewerScope);
  if (!key || typeof window === "undefined" || !window.sessionStorage) return;
  try {
    // Omit unlockable URLs/notes from Web Storage; re-fetch unlocked content from backend.
    const sanitized = messages.map(({ unlockableUrl: _u, unlockableNote: _n, ...rest }) => rest);
    window.sessionStorage.setItem(key, JSON.stringify(sanitized));
    const legacyKey = getTenantDmMessagesKey(slug);
    if (legacyKey && window.localStorage) {
      window.localStorage.removeItem(legacyKey);
    }
    notifyCreatorStorageChange(key);
  } catch {
    // Ignore storage errors.
  }
}

function loadTenantTransactions(slug: string): TenantCreatorTransaction[] {
  const key = getTenantTransactionsKey(slug);
  if (!key || typeof window === "undefined" || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as TenantCreatorTransaction[]) : [];
  } catch {
    return [];
  }
}

export function recordTenantTransaction(
  slug: string,
  tx: Omit<TenantCreatorTransaction, "id" | "createdAt">,
): TenantCreatorTransaction[] {
  const entry: TenantCreatorTransaction = {
    ...tx,
    id: `ctx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
  };
  const next = [entry, ...loadTenantTransactions(slug)].slice(0, 100);
  const key = getTenantTransactionsKey(slug);
  if (key && typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.setItem(key, JSON.stringify(next));
      notifyCreatorStorageChange(key);
    } catch {
      // Ignore storage errors.
    }
  }
  return next;
}

export function summarizeTenantCreatorRevenue(
  txs: TenantCreatorTransaction[],
): TenantCreatorRevenueSummary {
  let subscriptionCents = 0;
  let ppvCents = 0;
  let tipCents = 0;
  for (const tx of txs) {
    const amt = Number.isFinite(tx.amountCents) ? Math.max(0, tx.amountCents) : 0;
    if (tx.kind === "subscription") subscriptionCents += amt;
    else if (tx.kind === "ppv_dm") ppvCents += amt;
    else if (tx.kind === "tip") tipCents += amt;
  }
  return {
    totalCents: subscriptionCents + ppvCents + tipCents,
    subscriptionCents,
    ppvCents,
    tipCents,
    txCount: txs.length,
  };
}
