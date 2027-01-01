// [LAYER: INFRASTRUCTURE]
// Pure Edge Path Canonicalization, Breakwater Phase 0 Gate, and 2-Tier L1 Isolate RAM +
// L2 Cloudflare PoP Cache API (`caches.default`) Read-Through Accelerator.

import type { ExecutionContextLike } from "./types.ts";

const DISABLED_CMS_SITES_PREFIX = "/v1/cms/sites/";
const MAX_L1_CACHE_ENTRIES = 1024;
const MAX_L1_CACHE_BYTES = 4 * 1024 * 1024;
const MAX_L1_ENTRY_BYTES = 262_144;
const MAX_L1_INFLIGHT = 256;
const MAX_POP_TENANTS = 512;
const MAX_POP_KEYS_PER_TENANT = 64;
const L1_FLIGHT_DEADLINE_MS = 8_000;

interface CacheStorageLike {
  default?: {
    match(request: Request | string): Promise<Response | undefined>;
    put(request: Request | string, response: Response): Promise<void>;
    delete(request: Request | string): Promise<boolean>;
  };
}

function getDefaultPopCache(): CacheStorageLike["default"] | null {
  try {
    const cs = (globalThis as unknown as { caches?: CacheStorageLike }).caches;
    if (cs?.default && typeof cs.default.match === "function") {
      return cs.default;
    }
  } catch {
    // Non-Worker / local test runtime without Cache API.
  }
  return null;
}

/**
 * Canonicalizes an HTTP pathname (bounded recursive percent-decoding, backslash normalization,
 * duplicate slash collapse, and `.` / `..` resolution) with a zero-allocation ASCII fast path
 * for clean paths.
 */
export function canonicalizeEdgePath(rawPath: string): string {
  if (!rawPath) return "/";
  if (
    rawPath.charCodeAt(0) === 47 &&
    !rawPath.includes("%") &&
    !rawPath.includes("\\") &&
    !rawPath.includes("//") &&
    !rawPath.includes("/.") &&
    (rawPath.length === 1 || rawPath.charCodeAt(rawPath.length - 1) !== 47)
  ) {
    return rawPath;
  }
  let decoded = rawPath;
  for (let i = 0; i < 3; i++) {
    try {
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      decoded = next;
    } catch {
      break;
    }
  }
  const normalized = decoded.includes("\\") ? decoded.replace(/\\/g, "/") : decoded;
  const segments: string[] = [];
  for (const part of normalized.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      segments.pop();
    } else {
      segments.push(part);
    }
  }
  return `/${segments.join("/")}`;
}

/**
 * Re-encodes canonical path segments so decoded `#` / `?` or reserved characters
 * can NEVER act as URL delimiters when constructing an upstream `Request`.
 */
export function encodeCanonicalPath(canonicalPath: string): string {
  if (canonicalPath === "/") return "/";
  let safe = true;
  for (let i = 0; i < canonicalPath.length; i++) {
    const c = canonicalPath.charCodeAt(i);
    if (
      !(
        (c >= 48 && c <= 57) ||
        (c >= 65 && c <= 90) ||
        (c >= 97 && c <= 122) ||
        c === 47 ||
        c === 45 ||
        c === 95 ||
        c === 46 ||
        c === 126
      )
    ) {
      safe = false;
      break;
    }
  }
  if (safe) return canonicalPath;
  return `/${canonicalPath
    .slice(1)
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/")}`;
}

/**
 * Project Breakwater Phase 0 Gate: Unsupported external CMS payment routes fail closed
 * at the Cloudflare edge with 503 (`breakwater_route_disabled`) before touching origin.
 */
export function isDisabledCmsPaymentRoute(pathname: string, alreadyCanonical = false): boolean {
  const canonical = (alreadyCanonical ? pathname : canonicalizeEdgePath(pathname)).toLowerCase();
  if (!canonical.startsWith(DISABLED_CMS_SITES_PREFIX)) return false;
  const rest = canonical.slice(DISABLED_CMS_SITES_PREFIX.length);
  const slash = rest.indexOf("/");
  if (slash <= 0) return false;
  const sub = rest.slice(slash);
  return (
    sub.startsWith("/ops/payments/") ||
    sub === "/ops/cart/checkout" ||
    sub.startsWith("/creator/stripe/") ||
    sub === "/creator/tip" ||
    sub === "/creator/subscribe" ||
    sub === "/creator/unlock-message" ||
    sub === "/digital/purchase"
  );
}

export function safeDecodeSegment(raw: string): string | null {
  try {
    const dec = decodeURIComponent(raw).trim();
    if (!dec || dec.includes("/") || dec.includes("\\") || dec.includes("..") || dec.includes("\0")) {
      return null;
    }
    return dec;
  } catch {
    return null;
  }
}

interface BoundedL1Entry {
  body: string;
  bytes: number;
  expiresAt: number;
}

export class ByteBoundedLruMap<T extends { bytes: number; expiresAt: number }> {
  private readonly map = new Map<string, T>();
  private totalBytes = 0;
  private readonly maxEntries: number;
  private readonly maxBytes: number;
  private readonly maxEntryBytes: number;

  constructor(maxEntries: number, maxBytes: number, maxEntryBytes: number) {
    this.maxEntries = maxEntries;
    this.maxBytes = maxBytes;
    this.maxEntryBytes = maxEntryBytes;
  }

  public size(): number {
    return this.map.size;
  }

  public byteSize(): number {
    return this.totalBytes;
  }

  public delete(key: string): void {
    const prev = this.map.get(key);
    if (prev) {
      this.totalBytes = Math.max(0, this.totalBytes - prev.bytes);
      this.map.delete(key);
    }
  }

  public deleteByPrefix(prefix: string): void {
    for (const key of this.map.keys()) {
      if (key.startsWith(prefix)) this.delete(key);
    }
  }

  public get(key: string, nowMs: number): T | null {
    const entry = this.map.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= nowMs) {
      this.delete(key);
      return null;
    }
    this.map.delete(key);
    this.map.set(key, entry);
    return entry;
  }

  public set(key: string, entry: T): void {
    if (entry.bytes > this.maxEntryBytes) {
      this.delete(key);
      return;
    }
    this.delete(key);
    while (
      this.map.size >= this.maxEntries ||
      (this.map.size > 0 && this.totalBytes + entry.bytes > this.maxBytes)
    ) {
      const oldest = this.map.keys().next().value;
      if (oldest === undefined) break;
      this.delete(oldest);
    }
    this.map.set(key, entry);
    this.totalBytes += entry.bytes;
  }
}

interface BoundedL1FlightResult {
  status: number;
  body: string;
  contentType: string;
}

/**
 * 2-Tier Edge Read Cache:
 * - L1: Byte-bounded (`4 MiB`), LRU isolate RAM cache + N->1 in-flight request coalescing.
 * - L2: Cloudflare PoP Cache API (`caches.default`) with strict synthetic tenant-scoped keys
 *   and auth/cookie bypass so personalized/authenticated responses never enter shared PoP cache.
 */
export class BoundedEdgeReadCache {
  private readonly namespace: string;
  private readonly lru = new ByteBoundedLruMap<BoundedL1Entry>(
    MAX_L1_CACHE_ENTRIES,
    MAX_L1_CACHE_BYTES,
    MAX_L1_ENTRY_BYTES,
  );
  private inflight = new Map<string, Promise<BoundedL1FlightResult>>();
  private epochs = new Map<string, number>();
  private popKeysByTenant = new Map<string, Set<string>>();

  constructor(namespace: string) {
    this.namespace = namespace;
  }

  private popUrl(slug: string, key: string): string {
    return `https://meow96-pop-cache.internal/${this.namespace}/${encodeURIComponent(slug)}/${encodeURIComponent(key)}`;
  }

  private trackPopKey(slug: string, popKey: string): void {
    let set = this.popKeysByTenant.get(slug);
    if (!set) {
      if (this.popKeysByTenant.size >= MAX_POP_TENANTS) {
        const oldest = this.popKeysByTenant.keys().next().value;
        if (oldest !== undefined) this.popKeysByTenant.delete(oldest);
      }
      set = new Set<string>();
      this.popKeysByTenant.set(slug, set);
    }
    if (!set.has(popKey) && set.size >= MAX_POP_KEYS_PER_TENANT) {
      const oldestKey = set.values().next().value;
      if (oldestKey !== undefined) set.delete(oldestKey);
    }
    set.add(popKey);
  }

  public async purgeTenant(slug: string): Promise<void> {
    const prefix = `${slug}:`;
    this.epochs.set(slug, (this.epochs.get(slug) ?? 0) + 1);
    if (this.epochs.size > 1024) {
      const oldest = this.epochs.keys().next().value;
      if (oldest !== undefined) this.epochs.delete(oldest);
    }
    this.lru.deleteByPrefix(prefix);
    const popKeys = this.popKeysByTenant.get(slug);
    if (popKeys && popKeys.size > 0) {
      const keysToDelete = Array.from(popKeys);
      this.popKeysByTenant.delete(slug);
      const pop = getDefaultPopCache();
      if (pop) {
        // Await PoP deletion synchronously before returning mutation response so an
        // immediate read-after-write GET cannot race ahead and serve stale PoP stock.
        await Promise.allSettled(keysToDelete.map((url) => pop.delete(url))).catch(() => {});
      }
    }
  }

  public async readThrough(
    slug: string,
    key: string,
    ttlMs: number,
    hitHeader: string,
    forward: () => Promise<Response>,
    allowPopCache = true,
    ctx?: ExecutionContextLike
  ): Promise<Response> {
    const now = Date.now();
    const cached = this.lru.get(key, now);
    if (cached) {
      return new Response(cached.body, {
        status: 200,
        headers: {
          "content-type": "application/json",
          "cache-control": "no-store",
          "x-meow96-edge-cache": hitHeader,
        },
      });
    }

    const pop = allowPopCache ? getDefaultPopCache() : null;
    const popKey = pop ? this.popUrl(slug, key) : null;
    if (pop && popKey) {
      const popStartEpoch = this.epochs.get(slug) ?? 0;
      try {
        const popResp = await pop.match(popKey);
        if (popResp && popResp.ok) {
          const expRaw = popResp.headers.get("x-meow96-exp");
          const expMs = expRaw ? Number(expRaw) : 0;
          const remainingMs =
            Number.isFinite(expMs) && expMs > 0 ? Math.min(ttlMs, expMs - Date.now()) : ttlMs;
          if (remainingMs > 0) {
            const body = await popResp.text();
            // Epoch anti-resurrection guard + cross-isolate PoP key tracking so subsequent
            // mutations on this isolate purge the observed PoP key cleanly.
            if ((this.epochs.get(slug) ?? 0) === popStartEpoch) {
              this.lru.set(key, { body, bytes: body.length * 2, expiresAt: Date.now() + remainingMs });
              this.trackPopKey(slug, popKey);
            }
            return new Response(body, {
              status: 200,
              headers: {
                "content-type": popResp.headers.get("content-type") || "application/json",
                "cache-control": "no-store",
                "x-meow96-edge-cache": `${hitHeader}-POP`,
              },
            });
          }
        }
      } catch {
        // Fail open on PoP cache API errors.
      }
    }

    const existing = this.inflight.get(key);
    if (existing) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const joined = await Promise.race([
          existing,
          new Promise<null>((resolve) => {
            timer = setTimeout(() => resolve(null), L1_FLIGHT_DEADLINE_MS);
          }),
        ]);
        if (joined) {
          return new Response(joined.body, {
            status: joined.status,
            headers: {
              "content-type": joined.contentType,
              "cache-control": "no-store",
              "x-meow96-edge-cache": `${hitHeader}-COALESCED`,
            },
          });
        }
      } finally {
        if (timer !== undefined) clearTimeout(timer);
      }
      return forward();
    }

    if (this.inflight.size >= MAX_L1_INFLIGHT) {
      return forward();
    }

    const startEpoch = this.epochs.get(slug) ?? 0;
    const flight: Promise<BoundedL1FlightResult> = (async () => {
      const resp = await forward();
      const body = await resp.text();
      const contentType = resp.headers.get("content-type") || "application/json";
      if (resp.ok && (this.epochs.get(slug) ?? 0) === startEpoch) {
        this.lru.set(key, { body, bytes: body.length * 2, expiresAt: Date.now() + ttlMs });
        if (pop && popKey && body.length * 2 <= MAX_L1_ENTRY_BYTES) {
          const ttlSecs = Math.max(1, Math.floor(ttlMs / 1000));
          const expMs = Date.now() + ttlMs;
          const popResp = new Response(body, {
            status: 200,
            headers: {
              "content-type": contentType,
              "cache-control": `public, max-age=${ttlSecs}`,
              "x-meow96-exp": String(expMs),
            },
          });
          this.trackPopKey(slug, popKey);
          const putOp = pop.put(popKey, popResp).catch(() => {});
          if (ctx) ctx.waitUntil(putOp);
          else await putOp;
        }
      }
      return { status: resp.status, body, contentType };
    })();
    flight.catch(() => {});

    this.inflight.set(key, flight);
    try {
      const res = await flight;
      return new Response(res.body, {
        status: res.status,
        headers: {
          "content-type": res.contentType,
          "cache-control": "no-store",
          "x-meow96-edge-cache": "MISS",
        },
      });
    } finally {
      if (this.inflight.get(key) === flight) {
        this.inflight.delete(key);
      }
    }
  }
}
