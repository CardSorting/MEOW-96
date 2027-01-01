// [LAYER: UI]
import { BoundedTtlCache } from "../lib/bounded-cache.ts";
import { loadStorefrontCartId } from "../lib/storage.ts";
import type { CartRevalidationReport, CartStateRecord } from "../types/galx.ts";
import { ApiError, apiFetch } from "./http.ts";
import { customerAuth } from "./storefront-auth.ts";
import { generateIdempotencyKey, withClientSingleFlight } from "./work-coordination.ts";

const CART_CACHE_TTL_MS = 2_000;
const MAX_CART_CACHE_ENTRIES = 128;
const MAX_CART_INFLIGHT = 128;
const CART_INFLIGHT_DEADLINE_MS = 15_000;
const CART_SYNC_CHANNEL = "galxai:storefront:cart:v1";
const MAX_BROADCAST_VERSION_SLUGS = 64;
const lastBroadcastVersionBySlug = new Map<string, number>();

function acceptRemoteCartVersion(slug: string, version: number | undefined): boolean {
  if (typeof version !== "number" || !Number.isFinite(version)) return true;
  const prev = lastBroadcastVersionBySlug.get(slug);
  if (prev !== undefined && version < prev) {
    return false;
  }
  if (lastBroadcastVersionBySlug.size >= MAX_BROADCAST_VERSION_SLUGS && !lastBroadcastVersionBySlug.has(slug)) {
    const oldest = lastBroadcastVersionBySlug.keys().next().value;
    if (oldest !== undefined) lastBroadcastVersionBySlug.delete(oldest);
  }
  lastBroadcastVersionBySlug.set(slug, version);
  return true;
}

export function resetBroadcastVersionGuardForTests(): void {
  lastBroadcastVersionBySlug.clear();
}

export function shouldApplyRemoteCartUpdate(
  slug: string,
  currentVersion: number | undefined,
  remoteVersion: number | undefined,
): boolean {
  if (typeof remoteVersion !== "number" || !Number.isFinite(remoteVersion)) return true;
  if (typeof currentVersion === "number" && Number.isFinite(currentVersion) && remoteVersion < currentVersion) {
    return false;
  }
  return acceptRemoteCartVersion(slug, remoteVersion);
}

export type RawCartResponse = CartStateRecord & {
  estimated_tax_cents?: number;
  estimated_shipping_cents?: number;
  estimated_discount_cents?: number;
  estimated_total_cents?: number;
};

const storeCartCache = new BoundedTtlCache<CartStateRecord>({
  maxEntries: MAX_CART_CACHE_ENTRIES,
  ttlMs: CART_CACHE_TTL_MS,
  maxInflight: MAX_CART_INFLIGHT,
  deadlineMs: CART_INFLIGHT_DEADLINE_MS,
  browserOnly: true,
});

let sharedBroadcastChannel: BroadcastChannel | null = null;

function getSharedBroadcastChannel(): BroadcastChannel | null {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") return null;
  if (!sharedBroadcastChannel) {
    try {
      sharedBroadcastChannel = new BroadcastChannel(CART_SYNC_CHANNEL);
      // In Node.js test environments, unref the handle so the shared channel never keeps the event loop alive.
      (sharedBroadcastChannel as unknown as { unref?: () => void }).unref?.();
    } catch {
      return null;
    }
  }
  return sharedBroadcastChannel;
}

function broadcastCartUpdate(slug: string, cart: CartStateRecord): void {
  const ch = getSharedBroadcastChannel();
  if (!ch) return;
  try {
    ch.postMessage({ type: "cart_updated", slug, cart });
  } catch {
    sharedBroadcastChannel = null;
  }
}

/**
 * Subscribes to real-time cross-tab cart mutations for `slug` via BroadcastChannel
 * so adding/updating items in one browser tab immediately refreshes sibling tabs.
 */
export function subscribeCrossTabCartUpdates(
  slug: string,
  onRemoteCart: (cart: CartStateRecord) => void,
): () => void {
  if (!slug || typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
    return () => {};
  }
  let ch: BroadcastChannel | null = null;
  try {
    ch = new BroadcastChannel(CART_SYNC_CHANNEL);
    ch.onmessage = (ev: MessageEvent) => {
      const data = ev.data as { type?: string; slug?: string; cart?: CartStateRecord } | null;
      if (data?.type === "cart_updated" && data.slug === slug && data.cart) {
        const normalized = normalizeCartState(data.cart);
        const cacheKey = `${slug}::${loadStorefrontCartId(slug) ?? ""}`;
        const currentVer = storeCartCache.get(cacheKey)?.version;
        if (!shouldApplyRemoteCartUpdate(slug, currentVer, normalized.version)) {
          return;
        }
        storeCartCache.set(cacheKey, normalized);
        onRemoteCart(normalized);
      }
    };
  } catch {
    return () => {};
  }
  return () => {
    try {
      ch?.close();
    } catch {
      // ignore close errors
    }
  };
}

export function setStoreCartCache(slug: string, cart: CartStateRecord): CartStateRecord {
  acceptRemoteCartVersion(slug, cart.version);
  storeCartCache.set(`${slug}::${loadStorefrontCartId(slug) ?? ""}`, cart);
  broadcastCartUpdate(slug, cart);
  return cart;
}

export function clearStoreCartCache(slug?: string): void {
  if (!slug) {
    storeCartCache.clear();
    return;
  }
  storeCartCache.deletePrefix(`${slug}::`);
}

export function normalizeCartState(raw: RawCartResponse): CartStateRecord {
  const items = (raw.items ?? []).map((item) => ({
    ...item,
    line_total_cents:
      typeof item.line_total_cents === "number" && Number.isFinite(item.line_total_cents)
        ? item.line_total_cents
        : Math.round((item.unit_price_cents ?? 0) * (item.quantity ?? 0)),
  }));
  const subtotal_cents =
    typeof raw.subtotal_cents === "number" && Number.isFinite(raw.subtotal_cents)
      ? raw.subtotal_cents
      : items.reduce((sum, it) => sum + it.line_total_cents, 0);
  const discount_cents =
    typeof raw.discount_cents === "number" && Number.isFinite(raw.discount_cents)
      ? raw.discount_cents
      : typeof raw.estimated_discount_cents === "number" &&
          Number.isFinite(raw.estimated_discount_cents)
        ? raw.estimated_discount_cents
        : 0;
  const shipping_cents =
    typeof raw.shipping_cents === "number" && Number.isFinite(raw.shipping_cents)
      ? raw.shipping_cents
      : typeof raw.estimated_shipping_cents === "number" &&
          Number.isFinite(raw.estimated_shipping_cents)
        ? raw.estimated_shipping_cents
        : 0;
  const tax_cents =
    typeof raw.tax_cents === "number" && Number.isFinite(raw.tax_cents)
      ? raw.tax_cents
      : typeof raw.estimated_tax_cents === "number" && Number.isFinite(raw.estimated_tax_cents)
        ? raw.estimated_tax_cents
        : 0;
  const total_cents =
    typeof raw.total_cents === "number" && Number.isFinite(raw.total_cents)
      ? raw.total_cents
      : typeof raw.estimated_total_cents === "number" &&
          Number.isFinite(raw.estimated_total_cents)
        ? raw.estimated_total_cents
        : Math.max(0, subtotal_cents - discount_cents + shipping_cents + tax_cents);

  return {
    ...raw,
    items,
    subtotal_cents,
    discount_cents,
    shipping_cents,
    tax_cents,
    total_cents,
  };
}

export function getStoreCart(slug: string, forceRefresh = false): Promise<CartStateRecord> {
  const cartId = loadStorefrontCartId(slug);
  const key = `${slug}::${cartId ?? ""}`;
  if (forceRefresh) {
    storeCartCache.delete(key);
  }
  const qs = cartId ? `?cart_id=${encodeURIComponent(cartId)}` : "";
  return storeCartCache.getOrLoad(key, "getStoreCart", async () => {
    const raw = await apiFetch<RawCartResponse>(
      `/v1/cms/sites/${encodeURIComponent(slug)}/ops/cart${qs}`,
      { method: "GET", ...customerAuth(slug) },
    );
    return normalizeCartState(raw);
  });
}

export function addToStoreCart(
  slug: string,
  req: {
    product_id: string;
    variant_id?: string | null;
    quantity: number;
    promo_code?: string;
    idempotency_key?: string;
  },
): Promise<CartStateRecord> {
  const cartId = loadStorefrontCartId(slug);
  const idem = req.idempotency_key?.trim() || generateIdempotencyKey("cart-add", req.product_id);
  return apiFetch<RawCartResponse>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/ops/cart/items`,
    {
      method: "POST",
      body: JSON.stringify({ ...req, ...(cartId ? { cart_id: cartId } : {}) }),
      idempotencyKey: idem,
      sideEffectClass: "idempotent",
      ...customerAuth(slug),
    },
  ).then((raw) => setStoreCartCache(slug, normalizeCartState(raw)));
}

export function syncStoreCart(
  slug: string,
  req: {
    items: { product_id: string; variant_id?: string | null; quantity: number }[];
    promo_code?: string;
    merge_mode?: "if_empty" | "merge" | "replace";
    expected_version?: number;
    idempotency_key?: string;
  },
): Promise<CartStateRecord> {
  return (async () => {
    const cartId = loadStorefrontCartId(slug);
    const runSync = async (expectedVersion: number | undefined, idem: string) => {
      const auth = customerAuth(slug);
      const raw = await apiFetch<RawCartResponse>(
        `/v1/cms/sites/${encodeURIComponent(slug)}/ops/cart/sync`,
        {
          method: "POST",
          body: JSON.stringify({
            ...req,
            ...(typeof expectedVersion === "number" ? { expected_version: expectedVersion } : {}),
            ...(cartId ? { cart_id: cartId } : {}),
          }),
          idempotencyKey: idem,
          sideEffectClass: "idempotent",
          ...auth,
          headers: {
            ...auth.headers,
            ...(typeof expectedVersion === "number"
              ? { "If-Match": String(expectedVersion) }
              : {}),
          },
        },
      );
      return setStoreCartCache(slug, normalizeCartState(raw));
    };

    const firstIdem = req.idempotency_key?.trim() || generateIdempotencyKey("cart-sync", slug);
    try {
      return await runSync(req.expected_version, firstIdem);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && typeof req.expected_version === "number") {
        const fresh = await getStoreCart(slug, true);
        return runSync(fresh.version, generateIdempotencyKey("cart-sync-heal", slug));
      }
      throw err;
    }
  })();
}

export function removeFromStoreCart(
  slug: string,
  productId: string,
  variantId?: string | null,
  expectedVersion?: number,
): Promise<CartStateRecord> {
  const flightKey = `cart-rm:${slug}:${productId}:${variantId ?? ""}`;
  return withClientSingleFlight(flightKey, async () => {
    const cartId = loadStorefrontCartId(slug);
    const params = new URLSearchParams();
    if (cartId) params.set("cart_id", cartId);
    if (variantId) params.set("variant_id", variantId);
    const qs = params.toString() ? `?${params.toString()}` : "";
    const runDelete = async (ver: number | undefined, idem: string) => {
      const auth = customerAuth(slug);
      const raw = await apiFetch<RawCartResponse>(
        `/v1/cms/sites/${encodeURIComponent(slug)}/ops/cart/items/${encodeURIComponent(productId)}${qs}`,
        {
          method: "DELETE",
          idempotencyKey: idem,
          sideEffectClass: "idempotent",
          ...auth,
          headers: {
            ...auth.headers,
            ...(typeof ver === "number" ? { "If-Match": String(ver) } : {}),
          },
        },
      );
      return setStoreCartCache(slug, normalizeCartState(raw));
    };

    try {
      return await runDelete(expectedVersion, generateIdempotencyKey("cart-rm", productId));
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && typeof expectedVersion === "number") {
        const fresh = await getStoreCart(slug, true);
        return runDelete(fresh.version, generateIdempotencyKey("cart-rm-heal", productId));
      }
      throw err;
    }
  });
}

export function updateStoreCartItemQuantity(
  slug: string,
  productId: string,
  quantity: number,
  variantId?: string | null,
  expectedVersion?: number,
): Promise<CartStateRecord> {
  return (async () => {
    const cartId = loadStorefrontCartId(slug);
    const runPatch = async (ver: number | undefined, idem: string) => {
      const auth = customerAuth(slug);
      const raw = await apiFetch<RawCartResponse>(
        `/v1/cms/sites/${encodeURIComponent(slug)}/ops/cart/items/${encodeURIComponent(productId)}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            quantity,
            ...(cartId ? { cart_id: cartId } : {}),
            ...(variantId ? { variant_id: variantId } : {}),
            ...(typeof ver === "number" ? { expected_version: ver } : {}),
          }),
          idempotencyKey: idem,
          sideEffectClass: "idempotent",
          ...auth,
          headers: {
            ...auth.headers,
            ...(typeof ver === "number" ? { "If-Match": String(ver) } : {}),
          },
        },
      );
      return setStoreCartCache(slug, normalizeCartState(raw));
    };

    try {
      return await runPatch(expectedVersion, generateIdempotencyKey("cart-qty", productId));
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && typeof expectedVersion === "number") {
        const fresh = await getStoreCart(slug, true);
        return runPatch(fresh.version, generateIdempotencyKey("cart-qty-heal", productId));
      }
      throw err;
    }
  })();
}

export function revalidateStoreCart(
  slug: string,
  promoCode?: string,
): Promise<CartRevalidationReport> {
  const cartId = loadStorefrontCartId(slug);
  return apiFetch<CartRevalidationReport>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/ops/cart/revalidate`,
    {
      method: "POST",
      body: JSON.stringify({
        ...(cartId ? { cart_id: cartId } : {}),
        ...(promoCode !== undefined ? { promo_code: promoCode } : {}),
      }),
      ...customerAuth(slug),
    },
  );
}
