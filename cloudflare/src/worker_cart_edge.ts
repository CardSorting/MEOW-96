// [LAYER: INFRASTRUCTURE]
// Edge Shopping Cart Accelerator (`SEC-701`, `SEC-705`):
// - Byte-bounded L1 RAM LRU cache (`MAX_L1_ENTRIES = 512`, `MAX_L1_BYTES = 4 MiB`) + KV tier
// - Monotonic mutation epoch guard preventing stale in-flight reads from overwriting newer mutations
// - N->1 single-flight read coalescing with explicit `MAX_INFLIGHT = 512` cap, deadline & orphan `.catch`
// - Immediate `409 Conflict` L1/KV stale-cache invalidation (`CONFLICT-INVALIDATED`).

import { ByteBoundedLruMap } from "./edge_cache.ts";
import type { ExecutionContextLike, Meow96Env } from "./types.ts";

const MAX_L1_ENTRIES = 512;
const MAX_L1_BYTES = 4 * 1024 * 1024;
const MAX_L1_ENTRY_BYTES = 262_144;
const MAX_EPOCHS_TRACKED = 2_048;
const L1_TTL_MS = 15_000;
const MAX_INFLIGHT_FLIGHTS = 512;
const DEFAULT_FLIGHT_TIMEOUT_MS = 8_000;

interface L1CartEntry {
  json: string;
  bytes: number;
  etag: string | null;
  expiresAt: number;
}

interface FlightResult {
  status: number;
  body: string;
  etag: string | null;
  cacheState: string;
}

export class EdgeCartAccelerator {
  private readonly l1 = new ByteBoundedLruMap<L1CartEntry>(
    MAX_L1_ENTRIES,
    MAX_L1_BYTES,
    MAX_L1_ENTRY_BYTES,
  );
  private inflight = new Map<string, Promise<FlightResult>>();
  private keyEpochs = new Map<string, number>();

  public l1Size(): number {
    return this.l1.size();
  }

  public l1ByteSize(): number {
    return this.l1.byteSize();
  }

  public activeFlights(): number {
    return this.inflight.size;
  }

  private bumpEpoch(key: string): number {
    const next = (this.keyEpochs.get(key) ?? 0) + 1;
    if (this.keyEpochs.has(key)) {
      this.keyEpochs.delete(key);
    } else if (this.keyEpochs.size >= MAX_EPOCHS_TRACKED) {
      const oldest = this.keyEpochs.keys().next().value;
      if (oldest !== undefined) this.keyEpochs.delete(oldest);
    }
    this.keyEpochs.set(key, next);
    return next;
  }

  public async invalidateCart(
    env: Meow96Env,
    slug: string,
    ownerScope: string
  ): Promise<void> {
    const cacheKey = `cart:${slug}:${ownerScope}`;
    this.bumpEpoch(cacheKey);
    this.l1.delete(cacheKey);
    if (env.CART_CACHE) {
      try {
        await env.CART_CACHE.delete(cacheKey);
      } catch {
        // Degrade safely on transient KV error; L1 & epoch already invalidated.
      }
    }
  }

  public async handleCartRead(
    env: Meow96Env,
    slug: string,
    ownerScope: string,
    originFetch: () => Promise<Response>,
    ctx?: ExecutionContextLike,
    timeoutMs = DEFAULT_FLIGHT_TIMEOUT_MS,
    ifNoneMatch?: string | null
  ): Promise<Response> {
    const cacheKey = `cart:${slug}:${ownerScope}`;
    const nowMs = Date.now();

    const l1Hit = this.l1.get(cacheKey, nowMs);
    if (l1Hit) {
      if (ifNoneMatch && l1Hit.etag && ifNoneMatch.trim() === l1Hit.etag.trim()) {
        return this.buildNotModifiedResponse(l1Hit.etag, "HIT-L1-304");
      }
      return this.buildResponse(200, l1Hit.json, l1Hit.etag, "HIT-L1");
    }

    const startEpoch = this.keyEpochs.get(cacheKey) ?? 0;

    if (env.CART_CACHE) {
      try {
        const kvVal = await env.CART_CACHE.get(cacheKey);
        if (kvVal && (this.keyEpochs.get(cacheKey) ?? 0) === startEpoch) {
          this.l1.set(cacheKey, { json: kvVal, bytes: kvVal.length * 2, etag: null, expiresAt: nowMs + L1_TTL_MS });
          return this.buildResponse(200, kvVal, null, "HIT-KV");
        }
      } catch {
        // KV outage: degrade directly to single-flight origin read.
      }
    }

    // SEC-701 / SEC-705: N->1 single-flight read coalescing with MAX_INFLIGHT cap & deadline.
    const existing = this.inflight.get(cacheKey);
    if (existing) {
      const joined = await this.raceDeadline(existing, timeoutMs);
      if (!joined) {
        return this.buildTimeoutResponse();
      }
      return this.buildResponse(joined.status, joined.body, joined.etag, "COALESCED");
    }

    if (this.inflight.size >= MAX_INFLIGHT_FLIGHTS) {
      return Response.json(
        { error: { code: "edge_coalescer_saturated", retryable: true } },
        { status: 503, headers: { "retry-after": "1", "cache-control": "no-store" } }
      );
    }

    const leaderEpoch = this.keyEpochs.get(cacheKey) ?? 0;
    const leaderPromise: Promise<FlightResult> = (async () => {
      const resp = await originFetch();
      const body = await resp.text();
      const etag = resp.headers.get("etag");
      // Epoch coherence guard: never resurrect stale data if a mutation/invalidation ran mid-flight.
      if (resp.ok && (this.keyEpochs.get(cacheKey) ?? 0) === leaderEpoch) {
        this.l1.set(cacheKey, { json: body, bytes: body.length * 2, etag, expiresAt: Date.now() + L1_TTL_MS });
        if (env.CART_CACHE) {
          const kvWrite = env.CART_CACHE
            .put(cacheKey, body, { expirationTtl: 120 })
            .catch(() => {});
          if (ctx) ctx.waitUntil(kvWrite);
          else await kvWrite;
        }
      }
      return { status: resp.status, body, etag, cacheState: "MISS" };
    })();
    // Prevent V8 unhandled rejection crash if caller times out before leader fails.
    leaderPromise.catch(() => {});

    this.inflight.set(cacheKey, leaderPromise);
    try {
      const result = await this.raceDeadline(leaderPromise, timeoutMs);
      if (!result) {
        return this.buildTimeoutResponse();
      }
      return this.buildResponse(result.status, result.body, result.etag, result.cacheState);
    } finally {
      if (this.inflight.get(cacheKey) === leaderPromise) {
        this.inflight.delete(cacheKey);
      }
    }
  }

  public async handleCartMutationOrCheckout(
    env: Meow96Env,
    slug: string,
    ownerScope: string,
    isCheckout: boolean,
    originFetch: () => Promise<Response>,
    ctx?: ExecutionContextLike,
    writeThrough = !isCheckout
  ): Promise<Response> {
    const cacheKey = `cart:${slug}:${ownerScope}`;
    // Pre-bump epoch before awaiting origin so concurrent stale GET reads cannot overwrite post-mutation state.
    this.bumpEpoch(cacheKey);
    const resp = await originFetch();

    // 403/404/409 coherence guard: purge stale L1/KV immediately on quarantine or CAS conflict!
    if (resp.status === 409 || resp.status === 403 || resp.status === 404) {
      await this.invalidateCart(env, slug, ownerScope);
      if (resp.status === 409) {
        const body = await resp.text();
        return this.buildResponse(409, body, null, "CONFLICT-INVALIDATED");
      }
      return resp;
    }

    if (resp.ok) {
      const body = await resp.text();
      const etag = resp.headers.get("etag");
      if (isCheckout || !writeThrough) {
        await this.invalidateCart(env, slug, ownerScope);
        return this.buildResponse(
          resp.status,
          body,
          etag,
          isCheckout ? "CHECKOUT-PURGED" : "MUTATION-PURGED"
        );
      }
      const postEpoch = this.bumpEpoch(cacheKey);
      this.l1.set(cacheKey, { json: body, bytes: body.length * 2, etag, expiresAt: Date.now() + L1_TTL_MS });
      if (env.CART_CACHE && (this.keyEpochs.get(cacheKey) ?? 0) === postEpoch) {
        const kvWrite = env.CART_CACHE
          .put(cacheKey, body, { expirationTtl: 120 })
          .catch(() => {});
        if (ctx) ctx.waitUntil(kvWrite);
        else await kvWrite;
      }
      return this.buildResponse(resp.status, body, etag, "WRITE-THROUGH");
    }

    return resp;
  }

  private async raceDeadline(
    promise: Promise<FlightResult>,
    timeoutMs: number
  ): Promise<FlightResult | null> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        promise,
        new Promise<null>((resolve) => {
          timer = setTimeout(() => resolve(null), Math.max(10, timeoutMs));
        }),
      ]);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }

  private buildNotModifiedResponse(etag: string, cacheState: string): Response {
    return new Response(null, {
      status: 304,
      headers: {
        etag,
        "cache-control": "no-store",
        "x-meow96-edge-cache": cacheState,
      },
    });
  }

  private buildResponse(
    status: number,
    body: string,
    etag: string | null,
    cacheState: string
  ): Response {
    const headers = new Headers({
      "content-type": "application/json",
      "cache-control": "no-store",
      "x-meow96-edge-cache": cacheState,
    });
    if (etag) headers.set("etag", etag);
    return new Response(body, { status, headers });
  }

  private buildTimeoutResponse(): Response {
    return Response.json(
      { error: { code: "edge_single_flight_timeout", retryable: true } },
      { status: 504, headers: { "retry-after": "1", "cache-control": "no-store" } }
    );
  }
}
