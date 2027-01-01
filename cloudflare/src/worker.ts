// [LAYER: INFRASTRUCTURE]
// MEOW96 Cloudflare Worker Edge Gateway:
// - Fast-path path canonicalization & traversal guard (`safeDecodeSegment`), single-pass finalizer
// - Single-hop 16-shard FNV-1a Durable Object rate-limiting (`SEC-702`) with fail-safe resilience
// - Byte-bounded L1 RAM LRU + N->1 coalescing for product/availability/cart reads
// - TTL-enforced Order Tracking D1 cache + post-success mutation invalidation.

import { BreakwaterExposureDO } from "./breakwater_do.ts";
import {
  CommerceCoordinationDO,
  DEFAULT_COORD_SHARDS,
  resolveCoordinationShardName,
} from "./coordination_do.ts";
import {
  BoundedEdgeReadCache,
  canonicalizeEdgePath,
  encodeCanonicalPath,
  isDisabledCmsPaymentRoute,
  safeDecodeSegment,
} from "./edge_cache.ts";
import { EdgeCartAccelerator } from "./worker_cart_edge.ts";
import type { ExecutionContextLike, Meow96Env } from "./types.ts";

// Re-export Durable Object classes and canonical path helpers for Wrangler & test suites.
export {
  BreakwaterExposureDO,
  CommerceCoordinationDO,
  canonicalizeEdgePath,
  isDisabledCmsPaymentRoute,
  safeDecodeSegment,
};

const STORE_PREFIX = "/api/v1/stores/";
const WEBHOOK_PATH = "/api/v1/webhooks/payments";
const BREAKWATER_WEBHOOK_PATH = "/api/v1/webhooks/breakwater";
const MAX_EDGE_BODY_BYTES = 1_048_576;
const MAX_PORTABILITY_BODY_BYTES = 16 * 1024 * 1024;
const TRACKING_CACHE_TTL_MS = 60_000;
const AVAIL_CACHE_TTL_MS = 10_000;
const PRODUCT_CACHE_TTL_MS = 15_000;
const accelerator = new EdgeCartAccelerator();
const availabilityL1 = new BoundedEdgeReadCache("avail");
const productL1 = new BoundedEdgeReadCache("product");

// Hoisted module-level TextEncoder and 256-entry hex LUT (zero per-request allocation).
const TEXT_ENCODER = new TextEncoder();
const HEX_LUT: readonly string[] = Array.from({ length: 256 }, (_, i) =>
  i.toString(16).padStart(2, "0")
);

async function sha256HexEdge(value: string): Promise<string> {
  const hashBuf = await crypto.subtle.digest("SHA-256", TEXT_ENCODER.encode(value));
  const bytes = new Uint8Array(hashBuf);
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += HEX_LUT[bytes[i]];
  }
  return out;
}

function finalizeResponse(resp: Response, requestId: string): Response {
  const headers = new Headers(resp.headers);
  headers.set("x-request-id", requestId);
  headers.set("x-content-type-options", "nosniff");
  headers.set("x-frame-options", "DENY");
  headers.set("referrer-policy", "strict-origin-when-cross-origin");
  headers.set("strict-transport-security", "max-age=63072000; includeSubDomains");
  headers.set("permissions-policy", "camera=(), microphone=(), geolocation=()");
  return new Response(resp.body, {
    status: resp.status,
    statusText: resp.statusText,
    headers,
  });
}

async function extractOwnerScope(request: Request): Promise<string | null> {
  const auth = request.headers.get("authorization");
  if (auth && auth.length > 7 && auth.slice(0, 7).toLowerCase() === "bearer ") {
    const tok = auth.slice(7).trim();
    if (tok) {
      // Hash full Bearer token via SHA-256 to prevent JWT header prefix collisions
      // (`eyJhbGciOiJIUzI1NiIsInR5...`) from poisoning another buyer's edge cart cache.
      const digest = await sha256HexEdge(tok);
      return `bearer:${digest.slice(0, 32)}`;
    }
  }
  const guest =
    request.headers.get("x-guest-token")?.trim() || request.headers.get("x-cart-token")?.trim();
  if (guest && guest.length >= 6 && guest.length <= 128 && /^[A-Za-z0-9._:-]+$/.test(guest)) {
    return `guest:${guest}`;
  }
  return null;
}

async function checkEdgeRateLimit(
  env: Meow96Env,
  scope: string,
  maxRequests: number,
  windowMs: number
): Promise<Response | null> {
  if (!env.COORDINATION_DO) return null;
  try {
    const shards = Number(env.MEOW96_COORD_SHARDS ?? DEFAULT_COORD_SHARDS) || DEFAULT_COORD_SHARDS;
    const shardName = resolveCoordinationShardName("rl", scope, shards);
    const stub = env.COORDINATION_DO.get(env.COORDINATION_DO.idFromName(shardName));
    const rlResp = await stub.fetch("https://do.internal/ratelimit", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ rl_key: scope, max_requests: maxRequests, window_ms: windowMs }),
      signal: AbortSignal.timeout(3_000),
    });
    if (rlResp.status === 429) {
      const data = (await rlResp.json().catch(() => ({}))) as { retryAfterSecs?: number };
      return Response.json(
        { error: { code: "rate_limited", message: "too many commerce requests; retry shortly" } },
        {
          status: 429,
          headers: { "retry-after": String(data.retryAfterSecs ?? 2), "cache-control": "no-store" },
        }
      );
    }
    // Drain/cancel unconsumed DO response body to prevent isolate socket stalls.
    await rlResp.body?.cancel().catch(() => {});
  } catch {
    // Fail open on transient DO outage; origin enforces its own SlidingWindowRateLimiter.
  }
  return null;
}

async function purgeOrderTracking(
  env: Meow96Env,
  orderId: string,
  tenantSlug?: string,
  ctx?: ExecutionContextLike
): Promise<void> {
  if (!env.DB || !orderId) return;
  const purge = (
    tenantSlug
      ? env.DB.prepare(`DELETE FROM order_tracking_cache WHERE tenant_id = ?1 AND order_id = ?2`)
          .bind(tenantSlug, orderId)
          .run()
      : env.DB.prepare(`DELETE FROM order_tracking_cache WHERE order_id = ?1`).bind(orderId).run()
  ).catch(() => {});
  if (ctx) ctx.waitUntil(purge);
  else await purge;
}

async function handleEdgeTrackingRead(
  env: Meow96Env,
  slug: string,
  orderId: string,
  orderToken: string | null,
  forward: () => Promise<Response>,
  ctx?: ExecutionContextLike
): Promise<Response> {
  const tokenHash = env.DB && orderToken ? await sha256HexEdge(orderToken) : null;
  if (env.DB && tokenHash) {
    try {
      const row = await env.DB.prepare(
        `SELECT owner_view_json, updated_at_ms FROM order_tracking_cache
         WHERE tenant_id = ?1 AND order_id = ?2 AND tracking_token_hash = ?3`
      )
        .bind(slug, orderId, tokenHash)
        .first<{ owner_view_json: string; updated_at_ms: number }>();
      if (
        row?.owner_view_json &&
        typeof row.updated_at_ms === "number" &&
        Date.now() - row.updated_at_ms <= TRACKING_CACHE_TTL_MS
      ) {
        return new Response(row.owner_view_json, {
          status: 200,
          headers: {
            "content-type": "application/json",
            "cache-control": "no-store",
            "x-meow96-edge-cache": "HIT-D1-TRACKING",
          },
        });
      }
    } catch {
      // D1 outage: degrade cleanly to origin read.
    }
  }
  const resp = await forward();
  if (resp.ok && env.DB && tokenHash) {
    const bodyText = await resp.clone().text();
    // Never mirror PII-bearing owner view into `public_view_json`.
    const cacheWrite = env.DB.prepare(
      `INSERT OR REPLACE INTO order_tracking_cache
         (tenant_id, order_id, tracking_token_hash, owner_scope, public_view_json, owner_view_json, state_version, updated_at_ms)
       VALUES (?1, ?2, ?3, 'token', '{}', ?4, 1, ?5)`
    )
      .bind(slug, orderId, tokenHash, bodyText, Date.now())
      .run()
      .catch(() => {});
    if (ctx) ctx.waitUntil(cacheWrite);
    else await cacheWrite;
  }
  return resp;
}

async function handleRevalidateRoute(
  env: Meow96Env,
  slug: string,
  owner: string,
  forward: () => Promise<Response>
): Promise<Response> {
  const resp = await forward();
  if (!resp.ok) return resp;
  const body = await resp.text();
  let drifted = false;
  try {
    const parsed = JSON.parse(body) as { overall_valid?: boolean };
    drifted = parsed.overall_valid === false;
  } catch {
    drifted = true;
  }
  if (drifted) {
    await accelerator.invalidateCart(env, slug, owner);
  }
  const headers = new Headers(resp.headers);
  headers.set("cache-control", "no-store");
  headers.set("x-meow96-edge-cache", drifted ? "REVALIDATE-PURGED" : "REVALIDATE-VALID");
  return new Response(body, { status: resp.status, headers });
}

const MUTATING_HTTP_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function isMutatingMethod(method: string): boolean {
  return MUTATING_HTTP_METHODS.has(method);
}

function isCartOrCheckoutMutationPath(method: string, sub: string): boolean {
  if (!isMutatingMethod(method)) return false;
  return (
    sub === "/cart/items" ||
    sub.startsWith("/cart/items/") ||
    sub === "/cart/promos" ||
    sub.startsWith("/cart/promos/") ||
    sub === "/cart/sync" ||
    sub === "/cart/merge" ||
    sub === "/cart/recover" ||
    sub.endsWith("/move-to-cart") ||
    sub.endsWith("/add-to-cart") ||
    sub.endsWith("/reorder") ||
    sub === "/checkout"
  );
}

function isCartWriteThroughPath(sub: string): boolean {
  return (
    sub === "/cart/items" ||
    sub.startsWith("/cart/items/") ||
    sub === "/cart/promos" ||
    sub.startsWith("/cart/promos/") ||
    sub === "/cart/sync" ||
    sub === "/cart/merge"
  );
}

function extractMutatedOrderId(method: string, sub: string): string | null {
  if (method !== "POST" && method !== "PUT") return null;
  if (!sub.startsWith("/orders/")) return null;
  const parts = sub.slice("/orders/".length).split("/");
  if (parts.length === 2) {
    const action = parts[1];
    if (
      action === "customer-cancel" ||
      action === "shipping-address" ||
      action === "fulfillment" ||
      action === "refunds" ||
      action === "shipments" ||
      action === "dispute"
    ) {
      return safeDecodeSegment(parts[0]);
    }
  }
  if (parts.length === 3 && parts[1] === "dispute" && parts[2] === "resolve") {
    return safeDecodeSegment(parts[0]);
  }
  return null;
}

async function handleWebhookRoute(
  env: Meow96Env,
  forward: () => Promise<Response>,
  tenantSlug?: string,
  ctx?: ExecutionContextLike
): Promise<Response> {
  const resp = await forward();
  if (resp.ok && env.DB) {
    const cloneText = await resp.clone().text();
    try {
      const parsed = JSON.parse(cloneText) as { order_id?: string };
      if (parsed.order_id) {
        await purgeOrderTracking(env, parsed.order_id, tenantSlug, ctx);
      }
    } catch {
      // Ignore non-JSON webhook responses.
    }
  }
  return resp;
}

interface StoreCartRouteCtx {
  request: Request;
  env: Meow96Env;
  slug: string;
  sub: string;
  owner: string;
  clientIp: string;
  forward: () => Promise<Response>;
  ctx?: ExecutionContextLike;
}

async function handleStoreCartRoute(opts: StoreCartRouteCtx): Promise<Response | null> {
  const { request, env, slug, sub, owner, clientIp, forward, ctx } = opts;
  if (sub === "/cart/revalidate" && request.method === "POST") {
    return handleRevalidateRoute(env, slug, owner, forward);
  }
  if (sub === "/cart" && request.method === "GET") {
    const rl = await checkEdgeRateLimit(env, `cart_read:${clientIp}`, 180, 60_000);
    if (rl) return rl;
    return accelerator.handleCartRead(
      env,
      slug,
      owner,
      forward,
      ctx,
      undefined,
      request.headers.get("if-none-match")
    );
  }
  if (isCartOrCheckoutMutationPath(request.method, sub)) {
    const isCheckout = sub === "/checkout";
    // Checkout rate-limit (`pay:${slug}:${clientIp}`) already enforced once in `handleStoreRoute`
    // — zero double Durable Object RPC hops!
    if (!isCheckout) {
      const rl = await checkEdgeRateLimit(env, `cart_mut:${slug}:${clientIp}`, 120, 60_000);
      if (rl) return rl;
    }
    const resp = await accelerator.handleCartMutationOrCheckout(
      env,
      slug,
      owner,
      isCheckout,
      forward,
      ctx,
      isCartWriteThroughPath(sub)
    );
    if (isCheckout && resp.ok) {
      await availabilityL1.purgeTenant(slug);
    }
    return resp;
  }
  return null;
}

interface StoreReadRouteCtx {
  request: Request;
  url: URL;
  env: Meow96Env;
  slug: string;
  sub: string;
  clientIp: string;
  forward: () => Promise<Response>;
  ctx?: ExecutionContextLike;
}

async function handleStoreCatalogOrTracking(opts: StoreReadRouteCtx): Promise<Response | null> {
  const { request, url, env, slug, sub, clientIp, forward, ctx } = opts;
  if (request.method === "GET" && sub.startsWith("/products/")) {
    if (sub.endsWith("/availability")) {
      const prodId = safeDecodeSegment(sub.slice("/products/".length, -"/availability".length));
      if (!prodId) {
        return Response.json(
          { error: { code: "bad_request", message: "invalid product_id path segment" } },
          { status: 400, headers: { "cache-control": "no-store" } }
        );
      }
      const isPublicAnon =
        !request.headers.has("authorization") && !request.headers.has("cookie");
      if (!isPublicAnon) return forward();
      return availabilityL1.readThrough(
        slug,
        `${slug}:${prodId}${url.search}`,
        AVAIL_CACHE_TTL_MS,
        "HIT-EDGE-AVAIL",
        forward,
        true,
        ctx
      );
    }
    const tail = sub.slice("/products/".length);
    if (!tail.includes("/")) {
      const prodId = safeDecodeSegment(tail);
      if (prodId) {
        const isPublicAnon =
          !request.headers.has("authorization") && !request.headers.has("cookie");
        if (!isPublicAnon) return forward();
        return productL1.readThrough(
          slug,
          `${slug}:${prodId}${url.search}`,
          PRODUCT_CACHE_TTL_MS,
          "HIT-EDGE-PRODUCT",
          forward,
          true,
          ctx
        );
      }
    }
  }

  if (request.method === "GET" && sub.startsWith("/orders/") && sub.endsWith("/tracking")) {
    const orderId = safeDecodeSegment(sub.slice("/orders/".length, -"/tracking".length));
    if (!orderId) {
      return Response.json(
        { error: { code: "bad_request", message: "invalid order_id path segment" } },
        { status: 400, headers: { "cache-control": "no-store" } }
      );
    }
    const rl = await checkEdgeRateLimit(env, `tracking:${clientIp}`, 120, 60_000);
    if (rl) return rl;
    return handleEdgeTrackingRead(
      env,
      slug,
      orderId,
      url.searchParams.get("order_token"),
      forward,
      ctx
    );
  }
  return null;
}

function shouldPurgeAvailability(method: string, sub: string): boolean {
  return (
    (method === "PUT" && sub === "/inventory") ||
    (method === "POST" &&
      (sub === "/inventory/transfer" ||
        sub === "/inventory/expire-reservations" ||
        sub === "/orders/recover-stale" ||
        sub === "/checkout"))
  );
}

function shouldPurgeProduct(method: string, sub: string): boolean {
  return (
    (method === "POST" && (sub === "/products" || sub === "/products/batch")) ||
    (method === "PUT" && sub.endsWith("/price-books")) ||
    ((method === "PUT" || method === "PATCH" || method === "DELETE") && sub.startsWith("/products/"))
  );
}

async function handleStoreRoute(
  request: Request,
  url: URL,
  canonicalPath: string,
  env: Meow96Env,
  forward: () => Promise<Response>,
  ctx?: ExecutionContextLike
): Promise<Response | null> {
  const rest = canonicalPath.slice(STORE_PREFIX.length);
  const slash = rest.indexOf("/");
  if (slash <= 0) return null;
  const slug = safeDecodeSegment(rest.slice(0, slash));
  if (!slug) {
    return Response.json(
      { error: { code: "bad_request", message: "invalid store slug path segment" } },
      { status: 400, headers: { "cache-control": "no-store" } }
    );
  }
  const sub = rest.slice(slash);
  const clientIp = request.headers.get("cf-connecting-ip") || "local";

  // Single-hop edge rate limits (covers both bearer/guest AND unauthenticated/cookie-auth callers).
  if (request.method === "POST") {
    if (sub === "/gift-cards/lookup" || sub === "/gift-cards/redeem") {
      const rl = await checkEdgeRateLimit(env, `gc:${slug}:${clientIp}`, 10, 60_000);
      if (rl) return rl;
    } else if (sub === "/payment-intents" || sub === "/checkout") {
      const rl = await checkEdgeRateLimit(env, `pay:${slug}:${clientIp}`, 30, 60_000);
      if (rl) return rl;
    }
  }

  const readResp = await handleStoreCatalogOrTracking({
    request,
    url,
    env,
    slug,
    sub,
    clientIp,
    forward,
    ctx,
  });
  if (readResp) return readResp;

  const mutatedOrderId = extractMutatedOrderId(request.method, sub);
  if (mutatedOrderId) {
    const resp = await forward();
    if (resp.ok) {
      await purgeOrderTracking(env, mutatedOrderId, slug, ctx);
      if (sub.endsWith("/customer-cancel") || sub.endsWith("/refunds")) {
        await availabilityL1.purgeTenant(slug);
      }
    }
    return resp;
  }

  if (request.method === "POST" && sub.startsWith("/returns/") && sub.endsWith("/process")) {
    const resp = await handleWebhookRoute(env, forward, slug, ctx);
    if (resp.ok) {
      await availabilityL1.purgeTenant(slug);
    }
    return resp;
  }

  const owner = await extractOwnerScope(request);
  if (owner) {
    const cartResp = await handleStoreCartRoute({
      request,
      env,
      slug,
      sub,
      owner,
      clientIp,
      forward,
      ctx,
    });
    if (cartResp) return cartResp;
  } else if (isCartOrCheckoutMutationPath(request.method, sub) && sub !== "/checkout") {
    // Enforce edge rate limiting even when owner scope is absent (e.g., cookie-authenticated requests).
    const rl = await checkEdgeRateLimit(env, `cart_mut:${slug}:${clientIp}`, 120, 60_000);
    if (rl) return rl;
  }

  const purgeAvail = shouldPurgeAvailability(request.method, sub);
  const purgeProd = shouldPurgeProduct(request.method, sub);
  if (purgeAvail || purgeProd) {
    const resp = await forward();
    // Purge L1 caches AFTER origin confirms mutation succeeded so failed/401 requests cannot cause cache thrashing.
    if (resp.ok) {
      if (purgeAvail) await availabilityL1.purgeTenant(slug);
      if (purgeProd) await productL1.purgeTenant(slug);
    }
    return resp;
  }

  return null;
}

export default {
  async fetch(
    request: Request,
    env: Meow96Env,
    ctx?: ExecutionContextLike
  ): Promise<Response> {
    const requestId = request.headers.get("x-request-id") || crypto.randomUUID();
    const url = new URL(request.url);
    const canonicalPath = canonicalizeEdgePath(url.pathname);
    const originBase = (env.ORIGIN_URL || "http://127.0.0.1:8080").replace(/\/$/, "");

    // Fail-closed Content-Length ceiling before touching origin or buffering JSON.
    const clRaw = request.headers.get("content-length");
    if (clRaw) {
      const cl = Number(clRaw);
      const maxBytes = canonicalPath.includes("/portability/")
        ? MAX_PORTABILITY_BODY_BYTES
        : MAX_EDGE_BODY_BYTES;
      if (Number.isFinite(cl) && cl > maxBytes) {
        return finalizeResponse(
          Response.json(
            { error: { code: "payload_too_large", message: `request body exceeds ${maxBytes} bytes` } },
            { status: 413, headers: { "cache-control": "no-store" } }
          ),
          requestId
        );
      }
    }

    const encodedCanonicalPath = encodeCanonicalPath(canonicalPath);
    const forward = () => {
      // Strip untrusted client-supplied internal auth header on public ingress and
      // forward strictly the segment-re-encoded canonical pathname to eliminate
      // edge/origin parser drift and decoded `#`/`?` URL-delimiter smuggling.
      const fwdReq = new Request(`${originBase}${encodedCanonicalPath}${url.search}`, request);
      fwdReq.headers.delete("x-internal-secret");
      return fetch(fwdReq, {
        signal: AbortSignal.timeout(15_000),
      });
    };

    // Reject single- or double-encoded path-traversal and URL-delimiter smuggling
    // (`..`, `%2e%2e`, `%252e%252e`, encoded `/`, `\`, NUL, `#` `%23`, `?` `%3f`)
    // on API and legacy `/v1/` routes BEFORE Breakwater and rate-limit evaluation.
    if (
      (canonicalPath.startsWith("/api/") ||
        canonicalPath.startsWith("/v1/") ||
        url.pathname.startsWith("/api/") ||
        url.pathname.startsWith("/v1/")) &&
      /(?:%(?:25)?(?:2f|5c|00|23|3f)|%(?:25)?2e%(?:25)?2e|\\|(?:^|\/)\.\.(?:\/|$))/i.test(
        url.pathname
      )
    ) {
      return finalizeResponse(
        Response.json(
          { error: { code: "bad_request", message: "invalid path traversal or delimiter sequence" } },
          { status: 400, headers: { "cache-control": "no-store" } }
        ),
        requestId
      );
    }

    if (isDisabledCmsPaymentRoute(canonicalPath, true)) {
      return finalizeResponse(
        Response.json(
          {
            error: {
              code: "breakwater_route_disabled",
              message:
                "legacy payment route is disabled by Project Breakwater ($0 default exposure policy)",
            },
          },
          { status: 503, headers: { "cache-control": "no-store" } }
        ),
        requestId
      );
    }

    if (
      (canonicalPath === WEBHOOK_PATH || canonicalPath === BREAKWATER_WEBHOOK_PATH) &&
      request.method === "POST"
    ) {
      return finalizeResponse(await handleWebhookRoute(env, forward, undefined, ctx), requestId);
    }

    if (canonicalPath.startsWith(STORE_PREFIX)) {
      const storeResp = await handleStoreRoute(request, url, canonicalPath, env, forward, ctx);
      if (storeResp) return finalizeResponse(storeResp, requestId);
    }

    return finalizeResponse(await forward(), requestId);
  },

  async scheduled(_event: unknown, env: Meow96Env): Promise<void> {
    const originBase = (env.ORIGIN_URL || "http://127.0.0.1:8080").replace(/\/$/, "");
    const resp = await fetch(`${originBase}/api/v1/sre/sweep`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-internal-secret": env.MEOW96_INTERNAL_SECRET ?? "",
      },
      body: JSON.stringify({ max_guest_idle_secs: 1800, max_member_idle_secs: 86400 }),
      signal: AbortSignal.timeout(15_000),
    });
    await resp.body?.cancel().catch(() => {});
  },
};
