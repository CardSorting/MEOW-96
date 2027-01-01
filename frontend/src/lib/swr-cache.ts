// [LAYER: UI]
import { onCacheInvalidation } from "../api/cache-bus.ts";
import { getDeviceProfile } from "./device-profile.ts";

const SESSION_PREFIX = "galx_swr_v1:";
const DEFAULT_FRESH_TTL_MS = 90_000;
const DEFAULT_STALE_TTL_MS = 10 * 60 * 1000;
const MAX_INFLIGHT_SWR = 128;
const MAX_KEY_EPOCHS = 512;
const SWR_INFLIGHT_DEADLINE_MS = 25_000;
const MAX_SESSION_ENTRY_CHARS = 262_144;

interface CacheEntry<T = unknown> {
  data: T;
  storedAt: number;
  freshUntil: number;
  staleUntil: number;
}

interface SwrOptions {
  freshTtlMs?: number;
  staleTtlMs?: number;
  forceRefresh?: boolean;
  persistSession?: boolean;
}

const ramCache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<unknown>>();
const keyEpochs = new Map<string, number>();
const updateListeners = new Map<string, Set<(data: unknown) => void>>();
let globalClearEpoch = 0;

// Cross-tab SWR invalidation bus (singleton BroadcastChannel with Node `.unref?.()` safety).
const SWR_BROADCAST_CHANNEL = "meow96_swr_sync";
let swrChannel: BroadcastChannel | null = null;
let swrChannelInit = false;

function getSwrChannel(): BroadcastChannel | null {
  if (swrChannelInit) return swrChannel;
  swrChannelInit = true;
  if (typeof BroadcastChannel === "undefined") return null;
  try {
    const ch = new BroadcastChannel(SWR_BROADCAST_CHANNEL);
    (ch as unknown as { unref?: () => void }).unref?.();
    ch.addEventListener("message", (ev: MessageEvent) => {
      const msg = ev.data as { type?: string; prefix?: string } | null;
      if (!msg || typeof msg !== "object") return;
      if (msg.type === "clear_all") {
        clearSwrCache(false);
      } else if (msg.type === "invalidate_prefix" && typeof msg.prefix === "string") {
        invalidateSwrPrefix(msg.prefix, false);
      }
    });
    swrChannel = ch;
  } catch {
    swrChannel = null;
  }
  return swrChannel;
}

function getKeyEpoch(key: string): number {
  return keyEpochs.get(key) ?? 0;
}

function bumpKeyEpoch(key: string): void {
  if (!keyEpochs.has(key) && keyEpochs.size >= MAX_KEY_EPOCHS) {
    const oldest = keyEpochs.keys().next().value;
    if (oldest !== undefined) keyEpochs.delete(oldest);
  }
  keyEpochs.set(key, getKeyEpoch(key) + 1);
}

function setRamEntry<T>(key: string, entry: CacheEntry<T>): void {
  const maxEntries = getDeviceProfile().limits.swrMaxRamEntries;
  if (ramCache.has(key)) {
    ramCache.delete(key);
  } else {
    while (ramCache.size >= maxEntries) {
      const oldest = ramCache.keys().next().value;
      if (oldest === undefined) break;
      ramCache.delete(oldest);
    }
  }
  ramCache.set(key, entry);
}

function getRamEntry<T>(key: string, now: number): CacheEntry<T> | undefined {
  const entry = ramCache.get(key) as CacheEntry<T> | undefined;
  if (!entry) return undefined;
  if (now >= entry.staleUntil) {
    ramCache.delete(key);
    return undefined;
  }
  // LRU hit promotion
  ramCache.delete(key);
  ramCache.set(key, entry);
  return entry;
}

function readSessionEntry<T>(key: string): CacheEntry<T> | null {
  if (typeof sessionStorage === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(`${SESSION_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CacheEntry<T>>;
    if (
      typeof parsed.storedAt !== "number" ||
      typeof parsed.freshUntil !== "number" ||
      typeof parsed.staleUntil !== "number" ||
      !("data" in parsed)
    ) {
      sessionStorage.removeItem(`${SESSION_PREFIX}${key}`);
      return null;
    }
    if (Date.now() >= parsed.staleUntil) {
      sessionStorage.removeItem(`${SESSION_PREFIX}${key}`);
      return null;
    }
    return parsed as CacheEntry<T>;
  } catch {
    return null;
  }
}

function pruneSessionSwrBudget(targetBytes: number): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    const items: Array<{ k: string; storedAt: number; bytes: number }> = [];
    let totalBytes = 0;
    for (let i = 0; i < sessionStorage.length; i += 1) {
      const k = sessionStorage.key(i);
      if (!k || !k.startsWith(SESSION_PREFIX)) continue;
      const raw = sessionStorage.getItem(k);
      if (!raw) continue;
      const bytes = raw.length * 2;
      totalBytes += bytes;
      let storedAt = 0;
      try {
        const p = JSON.parse(raw) as { storedAt?: number };
        if (typeof p.storedAt === "number") storedAt = p.storedAt;
      } catch {
        storedAt = 0;
      }
      items.push({ k, storedAt, bytes });
    }
    if (totalBytes <= targetBytes) return;
    items.sort((a, b) => a.storedAt - b.storedAt);
    for (const item of items) {
      if (totalBytes <= targetBytes) break;
      sessionStorage.removeItem(item.k);
      totalBytes -= item.bytes;
    }
  } catch {
    // ignore storage errors
  }
}

function writeSessionEntry<T>(key: string, entry: CacheEntry<T>): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    const serialized = JSON.stringify(entry);
    const maxBytes = getDeviceProfile().limits.swrMaxSessionBytes;
    if (serialized.length > MAX_SESSION_ENTRY_CHARS || serialized.length * 2 > maxBytes) return;
    try {
      sessionStorage.setItem(`${SESSION_PREFIX}${key}`, serialized);
    } catch {
      // QuotaExceededError recovery: prune oldest SWR entries to half budget and retry once.
      pruneSessionSwrBudget(Math.floor(maxBytes / 2));
      sessionStorage.setItem(`${SESSION_PREFIX}${key}`, serialized);
    }
  } catch {
    // ignore storage quota or private browsing errors
  }
}

function removeSessionPrefix(prefix: string): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    const fullPrefix = `${SESSION_PREFIX}${prefix}`;
    const toRemove: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith(fullPrefix)) {
        toRemove.push(k);
      }
    }
    for (const k of toRemove) {
      sessionStorage.removeItem(k);
    }
  } catch {
    // ignore storage errors
  }
}

function notifySwrListeners<T>(key: string, data: T): void {
  const bucket = updateListeners.get(key);
  if (!bucket || bucket.size === 0) return;
  for (const listener of bucket) {
    try {
      listener(data);
    } catch {
      // isolate subscriber exceptions
    }
  }
}

/**
 * Builds a tenant-scoped cache key so authenticated data can never bleed across workspaces.
 */
export function tenantSwrKey(tenantId: string | null | undefined, suffix: string): string {
  const cleanTid = (tenantId ?? "").trim();
  return cleanTid ? `t:${cleanTid}:${suffix}` : `t:_:${suffix}`;
}

export function subscribeSwr<T>(key: string, listener: (data: T) => void): () => void {
  // Ensure read-only tabs register the cross-tab BroadcastChannel invalidation listener.
  getSwrChannel();
  let bucket = updateListeners.get(key);
  if (!bucket) {
    bucket = new Set();
    updateListeners.set(key, bucket);
  }
  const wrapped = listener as (data: unknown) => void;
  bucket.add(wrapped);
  return () => {
    bucket?.delete(wrapped);
    if (bucket && bucket.size === 0) {
      updateListeners.delete(key);
    }
  };
}

export function clearSwrCache(broadcast = true): void {
  globalClearEpoch += 1;
  ramCache.clear();
  inflight.clear();
  keyEpochs.clear();
  removeSessionPrefix("");
  if (broadcast) {
    try {
      getSwrChannel()?.postMessage({ type: "clear_all" });
    } catch {
      // ignore broadcast errors
    }
  }
}

export function invalidateSwrPrefix(prefix: string, broadcast = true): void {
  for (const key of Array.from(ramCache.keys())) {
    if (key.startsWith(prefix)) {
      ramCache.delete(key);
      bumpKeyEpoch(key);
    }
  }
  for (const key of Array.from(inflight.keys())) {
    if (key.startsWith(prefix)) {
      inflight.delete(key);
      bumpKeyEpoch(key);
    }
  }
  bumpKeyEpoch(prefix);
  removeSessionPrefix(prefix);
  if (broadcast) {
    try {
      getSwrChannel()?.postMessage({ type: "invalidate_prefix", prefix });
    } catch {
      // ignore broadcast errors
    }
  }
}

/**
 * Mobile-web OOM defense (`visibilitychange` / `pagehide` hook):
 * - `micro`: sheds 100% of SWR RAM cache (L2 sessionStorage remains warm).
 * - `constrained`: trims LRU RAM cache down to 25% of tier cap.
 * - `standard`: purges only stale/expired entries.
 */
export function shedSwrRamForBackground(): number {
  const profile = getDeviceProfile();
  const before = ramCache.size;
  const now = Date.now();
  for (const [k, entry] of Array.from(ramCache.entries())) {
    if (now >= entry.staleUntil) {
      ramCache.delete(k);
    }
  }
  if (profile.tier === "micro") {
    ramCache.clear();
  } else if (profile.tier === "constrained") {
    const target = Math.max(4, Math.floor(profile.limits.swrMaxRamEntries * 0.25));
    while (ramCache.size > target) {
      const oldest = ramCache.keys().next().value;
      if (oldest === undefined) break;
      ramCache.delete(oldest);
    }
  }
  return Math.max(0, before - ramCache.size);
}

export function getSwrRamCacheSize(): number {
  return ramCache.size;
}

/**
 * Synchronous zero-latency peek into L1 RAM or L2 sessionStorage cache.
 * Returns `null` if missing or past `staleUntil`.
 */
export function peekSwr<T>(key: string, persistSession = true): T | null {
  const now = Date.now();
  const ram = getRamEntry<T>(key, now);
  if (ram) {
    return ram.data;
  }
  if (persistSession) {
    const sess = readSessionEntry<T>(key);
    if (sess && now < sess.staleUntil) {
      setRamEntry(key, sess);
      return sess.data;
    }
  }
  return null;
}

/**
 * Stale-while-revalidate + single-flight deduplicated fetcher.
 * - Fresh hit (< freshTtlMs): returns immediately with zero network calls.
 * - Stale hit (< staleTtlMs): returns immediately and triggers one background refresh.
 * - Miss or forceRefresh: executes a network fetch (bypassing stale inflight on forceRefresh)
 *   and populates L1 + L2 while notifying active subscribers.
 */
export async function fetchSwr<T>(
  key: string,
  fetcher: () => Promise<T>,
  options: SwrOptions = {},
): Promise<T> {
  // Ensure read-only tabs receive cross-tab invalidations and logout clears.
  getSwrChannel();
  const freshTtlMs = options.freshTtlMs ?? DEFAULT_FRESH_TTL_MS;
  const staleTtlMs = Math.max(freshTtlMs, options.staleTtlMs ?? DEFAULT_STALE_TTL_MS);
  const persistSession = options.persistSession ?? true;
  const forceRefresh = options.forceRefresh === true;
  const now = Date.now();

  if (!forceRefresh) {
    let entry = getRamEntry<T>(key, now);
    if (!entry && persistSession) {
      const sess = readSessionEntry<T>(key);
      if (sess) {
        setRamEntry(key, sess);
        entry = sess;
      }
    }
    if (entry && now < entry.freshUntil) {
      return entry.data;
    }
    if (entry && now < entry.staleUntil) {
      if (!inflight.has(key)) {
        void runAndCache(key, fetcher, freshTtlMs, staleTtlMs, persistSession, false).catch(
          () => undefined,
        );
      }
      return entry.data;
    }
  }

  return runAndCache(key, fetcher, freshTtlMs, staleTtlMs, persistSession, forceRefresh);
}

export async function raceWithDeadline<T>(
  promise: Promise<T>,
  label: string,
  deadlineMs: number,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadlinePromise = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`${label} timed out after ${deadlineMs}ms`)),
      deadlineMs,
    );
  });
  try {
    return await Promise.race([promise, deadlinePromise]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

function runAndCache<T>(
  key: string,
  fetcher: () => Promise<T>,
  freshTtlMs: number,
  staleTtlMs: number,
  persistSession: boolean,
  forceBypassInflight: boolean,
): Promise<T> {
  if (!forceBypassInflight) {
    const existing = inflight.get(key) as Promise<T> | undefined;
    if (existing) return raceWithDeadline(existing, `fetchSwr("${key}")`, SWR_INFLIGHT_DEADLINE_MS);
  }

  const capturedGlobalEpoch = globalClearEpoch;
  const capturedKeyEpoch = getKeyEpoch(key);
  const runFetcher = () =>
    fetcher().then((data) => {
      if (capturedGlobalEpoch === globalClearEpoch && capturedKeyEpoch === getKeyEpoch(key)) {
        const storedAt = Date.now();
        const entry: CacheEntry<T> = {
          data,
          storedAt,
          freshUntil: storedAt + freshTtlMs,
          staleUntil: storedAt + staleTtlMs,
        };
        setRamEntry(key, entry);
        if (persistSession) {
          writeSessionEntry(key, entry);
        }
        notifySwrListeners(key, data);
      }
      return data;
    });

  if (inflight.size >= MAX_INFLIGHT_SWR) {
    return raceWithDeadline(runFetcher(), `fetchSwr("${key}")`, SWR_INFLIGHT_DEADLINE_MS);
  }

  const promise = runFetcher().finally(() => {
    if (inflight.get(key) === promise) {
      inflight.delete(key);
    }
  });

  inflight.set(key, promise);
  return raceWithDeadline(promise, `fetchSwr("${key}")`, SWR_INFLIGHT_DEADLINE_MS);
}

onCacheInvalidation("session", () => {
  clearSwrCache();
});
