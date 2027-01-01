// [LAYER: UI]
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "../api/http.ts";
import {
  addToStoreCart,
  clearStoreCartCache,
  getStoreCart,
  removeFromStoreCart,
  syncStoreCart,
  updateStoreCartItemQuantity,
} from "../api/storefront-cart.ts";
import type { CartItemRecord, CartStateRecord, CmsProductRecord } from "../types/galx.ts";

export const MAX_SAVED_FOR_LATER_ITEMS = 32;

export function isTransientCartMutationError(err: unknown): boolean {
  if (err instanceof ApiError) {
    return err.status === 502 || err.status === 503 || err.status === 504 || err.status === 0;
  }
  return err instanceof TypeError;
}

export function cartLineKey(productId: string, variantId?: string | null): string {
  return `${productId}-${variantId ?? ""}`;
}

/**
 * Resolves the authoritative stock cap for a cart line item (variant-level first,
 * falling back to product-level `available_qty`). Returns `undefined` when stock
 * is untracked/unlimited (e.g. digital products).
 */
export function resolveCartItemStockCap(
  product: CmsProductRecord | undefined,
  variantId?: string | null,
): number | undefined {
  if (!product) return undefined;
  if (variantId && Array.isArray(product.variants)) {
    const v = product.variants.find((item) => item.variant_id === variantId) as
      | (NonNullable<CmsProductRecord["variants"]>[number] & { available_qty?: number })
      | undefined;
    if (v && typeof v.available_qty === "number" && Number.isFinite(v.available_qty)) {
      return Math.max(0, Math.floor(v.available_qty));
    }
  }
  if (typeof product.available_qty === "number" && Number.isFinite(product.available_qty)) {
    return Math.max(0, Math.floor(product.available_qty));
  }
  return undefined;
}

/**
 * Pure optimistic cart projection: applies in-flight per-line quantity targets (`0` = remove)
 * so quantity steppers and removal respond in 0ms while preserving server discount/shipping/tax.
 */
export function projectOptimisticCart(
  cart: CartStateRecord | null,
  optimisticTargets: Record<string, number>,
): CartStateRecord | null {
  if (!cart) return null;
  const keys = Object.keys(optimisticTargets);
  if (keys.length === 0) return cart;

  const nextItems: CartItemRecord[] = [];
  for (const item of cart.items ?? []) {
    const key = cartLineKey(item.product_id, item.variant_id);
    if (!(key in optimisticTargets)) {
      nextItems.push(item);
      continue;
    }
    const targetQty = optimisticTargets[key];
    if (targetQty <= 0) {
      continue;
    }
    nextItems.push({
      ...item,
      quantity: targetQty,
      line_total_cents: Math.round(item.unit_price_cents * targetQty),
    });
  }

  const subtotal_cents = nextItems.reduce((sum, it) => sum + it.line_total_cents, 0);
  const discount_cents = Math.min(cart.discount_cents ?? 0, subtotal_cents);
  const shipping_cents = nextItems.length === 0 ? 0 : (cart.shipping_cents ?? 0);
  const tax_cents = nextItems.length === 0 ? 0 : (cart.tax_cents ?? 0);
  const total_cents = Math.max(0, subtotal_cents - discount_cents + shipping_cents + tax_cents);

  return {
    ...cart,
    items: nextItems,
    subtotal_cents,
    discount_cents,
    shipping_cents,
    tax_cents,
    total_cents,
  };
}

export interface CoalescedLineMutation {
  key: string;
  productId: string;
  variantId?: string | null;
  targetQty: number;
  title?: string;
}

interface CartMutationScheduler {
  enqueue: (op: CoalescedLineMutation) => void;
  cancelKey: (key: string) => boolean;
  flush: () => Promise<void>;
  reset: () => void;
}

/**
 * Serialized FIFO mutation scheduler with per-line latest-value coalescing:
 * - Rapid `+` taps on the same line (`2 -> 3 -> 4 -> 5`) collapse intermediate states into one
 *   follow-up request (`5`) instead of saturating the backend with N redundant roundtrips.
 * - Distinct line items execute sequentially in FIFO order so `If-Match` cart versions never
 *   self-conflict across concurrent line edits.
 * - `flush()` awaits all queued & in-flight mutations so checkout handoffs never carry stale quantities.
 */
export function createCartMutationScheduler(opts: {
  execute: (op: CoalescedLineMutation) => Promise<void>;
  onSyncingChange: (syncingKeys: Record<string, boolean>) => void;
}): CartMutationScheduler {
  let epoch = 0;
  let running = false;
  const order: string[] = [];
  const pendingByKey = new Map<string, CoalescedLineMutation>();
  let activeKey: string | null = null;
  let idleWaiters: Array<() => void> = [];

  function resolveIdleWaiters() {
    if (running || order.length > 0) return;
    const waiters = idleWaiters;
    idleWaiters = [];
    for (const resolve of waiters) resolve();
  }

  function emitSyncing() {
    const out: Record<string, boolean> = {};
    if (activeKey) out[activeKey] = true;
    for (const k of pendingByKey.keys()) out[k] = true;
    opts.onSyncingChange(out);
  }

  async function drain(runEpoch: number) {
    if (running) return;
    running = true;
    try {
      while (runEpoch === epoch && order.length > 0) {
        const nextKey = order.shift()!;
        const op = pendingByKey.get(nextKey);
        if (!op) continue;
        pendingByKey.delete(nextKey);
        activeKey = nextKey;
        emitSyncing();
        try {
          await opts.execute(op);
        } finally {
          if (runEpoch === epoch) {
            activeKey = null;
            emitSyncing();
          }
        }
      }
    } finally {
      if (runEpoch === epoch) {
        running = false;
        activeKey = null;
        emitSyncing();
        resolveIdleWaiters();
      }
    }
  }

  return {
    enqueue(op) {
      if (!pendingByKey.has(op.key)) {
        order.push(op.key);
      }
      pendingByKey.set(op.key, op);
      emitSyncing();
      void drain(epoch);
    },
    cancelKey(key) {
      const removed = pendingByKey.delete(key);
      if (removed) {
        const idx = order.indexOf(key);
        if (idx >= 0) order.splice(idx, 1);
        emitSyncing();
        resolveIdleWaiters();
      }
      return removed;
    },
    flush() {
      if (!running && order.length === 0) {
        return Promise.resolve();
      }
      return new Promise<void>((resolve) => {
        idleWaiters.push(resolve);
      });
    },
    reset() {
      epoch += 1;
      order.length = 0;
      pendingByKey.clear();
      activeKey = null;
      running = false;
      opts.onSyncingChange({});
      resolveIdleWaiters();
    },
  };
}

interface CartStockIssue {
  key: string;
  item: CartItemRecord;
  availableQty: number;
}

export function useStorefrontCartKernel(params: {
  slug: string;
  cart: CartStateRecord | null;
  catalog: CmsProductRecord[];
  onCartUpdated: (next: CartStateRecord) => void;
  onError?: (err: unknown) => void;
  onAnnounce?: (msg: string) => void;
}) {
  const { slug, cart, catalog, onCartUpdated, onError, onAnnounce } = params;
  const [optimisticTargets, setOptimisticTargets] = useState<Record<string, number>>({});
  const [syncingKeys, setSyncingKeys] = useState<Record<string, boolean>>({});
  const [lastRemoved, setLastRemoved] = useState<CartItemRecord | null>(null);
  const [lastClearedItems, setLastClearedItems] = useState<CartItemRecord[] | null>(null);
  const [batchBusy, setBatchBusy] = useState(false);
  const [undoBusy, setUndoBusy] = useState(false);

  const slugRef = useRef(slug);
  slugRef.current = slug;
  const mountedRef = useRef(true);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestCartRef = useRef<CartStateRecord | null>(cart);
  latestCartRef.current = cart;
  const onCartUpdatedRef = useRef(onCartUpdated);
  onCartUpdatedRef.current = onCartUpdated;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const onAnnounceRef = useRef(onAnnounce);
  onAnnounceRef.current = onAnnounce;

  const catalogById = useMemo(
    () => new Map(catalog.map((p) => [p.product_id, p])),
    [catalog],
  );

  const getStockCap = useCallback(
    (productId: string, variantId?: string | null) =>
      resolveCartItemStockCap(catalogById.get(productId), variantId),
    [catalogById],
  );

  const schedulerRef = useRef<CartMutationScheduler | null>(null);
  if (!schedulerRef.current) {
    schedulerRef.current = createCartMutationScheduler({
      onSyncingChange: (next) => {
        if (mountedRef.current) setSyncingKeys(next);
      },
      execute: async (op) => {
        const opSlug = slugRef.current;
        const dispatchOnce = async () => {
          const expectedVer = latestCartRef.current?.version;
          return op.targetQty <= 0
            ? removeFromStoreCart(opSlug, op.productId, op.variantId, expectedVer)
            : updateStoreCartItemQuantity(
                opSlug,
                op.productId,
                op.targetQty,
                op.variantId,
                expectedVer,
              );
        };
        try {
          let updated: CartStateRecord;
          try {
            updated = await dispatchOnce();
          } catch (firstErr) {
            if (!isTransientCartMutationError(firstErr) || !mountedRef.current || slugRef.current !== opSlug) {
              throw firstErr;
            }
            // Single bounded jittered retry (200-300ms) for flaky mobile cellular / transient 502-504 drops
            const jitterMs = 200 + Math.floor(Math.random() * 100);
            await new Promise<void>((resolve) => {
              retryTimerRef.current = setTimeout(() => {
                retryTimerRef.current = null;
                resolve();
              }, jitterMs);
            });
            if (!mountedRef.current || slugRef.current !== opSlug) return;
            updated = await dispatchOnce();
          }
          if (!mountedRef.current || slugRef.current !== opSlug) return;
          latestCartRef.current = updated;
          onCartUpdatedRef.current(updated);
          setOptimisticTargets((prev) => {
            if (prev[op.key] !== op.targetQty) return prev;
            const copy = { ...prev };
            delete copy[op.key];
            return copy;
          });
        } catch (err) {
          if (!mountedRef.current || slugRef.current !== opSlug) return;
          // Clear optimistic overlay for this line and self-heal on 409 / validation drift
          setOptimisticTargets((prev) => {
            const copy = { ...prev };
            delete copy[op.key];
            return copy;
          });
          if (err instanceof ApiError && (err.status === 409 || err.status === 400 || err.status === 422)) {
            clearStoreCartCache(opSlug);
            try {
              const fresh = await getStoreCart(opSlug, true);
              if (!mountedRef.current || slugRef.current !== opSlug) return;
              latestCartRef.current = fresh;
              onCartUpdatedRef.current(fresh);
            } catch {
              // ignore secondary refresh error
            }
          }
          onErrorRef.current?.(err);
        }
      },
    });
  }

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (retryTimerRef.current !== null) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      schedulerRef.current?.reset();
    };
  }, []);

  useEffect(() => {
    if (retryTimerRef.current !== null) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    schedulerRef.current?.reset();
    setOptimisticTargets({});
    setLastRemoved(null);
    setLastClearedItems(null);
  }, [slug]);

  const displayCart = useMemo(
    () => projectOptimisticCart(cart, optimisticTargets),
    [cart, optimisticTargets],
  );

  const stockIssues = useMemo<CartStockIssue[]>(() => {
    const out: CartStockIssue[] = [];
    for (const item of displayCart?.items ?? []) {
      const cap = resolveCartItemStockCap(catalogById.get(item.product_id), item.variant_id);
      if (cap !== undefined && item.quantity > cap) {
        out.push({ key: cartLineKey(item.product_id, item.variant_id), item, availableQty: cap });
      }
    }
    return out;
  }, [displayCart?.items, catalogById]);

  const setItemQty = useCallback(
    (item: Pick<CartItemRecord, "product_id" | "variant_id" | "title" | "quantity">, rawNextQty: number) => {
      const key = cartLineKey(item.product_id, item.variant_id);
      const cap = getStockCap(item.product_id, item.variant_id);
      const clampedQty =
        rawNextQty <= 0
          ? 0
          : Math.min(999, cap !== undefined ? Math.max(0, Math.min(rawNextQty, cap)) : rawNextQty);
      if (clampedQty <= 0) {
        const currentFull = (latestCartRef.current?.items ?? []).find(
          (i) => cartLineKey(i.product_id, i.variant_id) === key,
        );
        if (currentFull) {
          setLastRemoved(currentFull);
        }
      }
      setOptimisticTargets((prev) => ({ ...prev, [key]: clampedQty }));
      schedulerRef.current?.enqueue({
        key,
        productId: item.product_id,
        variantId: item.variant_id,
        targetQty: clampedQty,
        title: item.title,
      });
    },
    [getStockCap],
  );

  const removeItem = useCallback(
    (item: CartItemRecord) => {
      setLastRemoved(item);
      setItemQty(item, 0);
    },
    [setItemQty],
  );

  const undoRemove = useCallback(async () => {
    if (!lastRemoved || undoBusy) return;
    const item = lastRemoved;
    const key = cartLineKey(item.product_id, item.variant_id);
    // Cancel any still-queued delete for this line so Undo cannot be erased by a lagging mutation.
    schedulerRef.current?.cancelKey(key);
    setOptimisticTargets((prev) => {
      if (!(key in prev)) return prev;
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
    setUndoBusy(true);
    try {
      await schedulerRef.current?.flush();
      const updated = await addToStoreCart(slug, {
        product_id: item.product_id,
        variant_id: item.variant_id,
        quantity: item.quantity,
      });
      latestCartRef.current = updated;
      onCartUpdatedRef.current(updated);
      setLastRemoved(null);
      onAnnounceRef.current?.(item.title);
    } catch (err) {
      onErrorRef.current?.(err);
    } finally {
      setUndoBusy(false);
    }
  }, [lastRemoved, undoBusy, slug]);

  const flushPending = useCallback(async () => {
    await schedulerRef.current?.flush();
  }, []);

  /**
   * Atomically clamps all over-stock items in a single `POST /ops/cart/sync` roundtrip
   * instead of firing N sequential per-line `PATCH` requests.
   */
  const adjustStockIssues = useCallback(async () => {
    if (stockIssues.length === 0 || batchBusy) return;
    setBatchBusy(true);
    try {
      await schedulerRef.current?.flush();
      const base = latestCartRef.current;
      if (!base) return;
      const issueMap = new Map(stockIssues.map((i) => [i.key, i.availableQty]));
      const nextItems = (base.items ?? [])
        .map((it) => {
          const cap = issueMap.get(cartLineKey(it.product_id, it.variant_id));
          const qty = cap !== undefined ? Math.min(it.quantity, cap) : it.quantity;
          return { product_id: it.product_id, variant_id: it.variant_id ?? null, quantity: qty };
        })
        .filter((it) => it.quantity > 0);
      const updated = await syncStoreCart(slug, {
        items: nextItems,
        merge_mode: "replace",
        expected_version: base.version,
      });
      latestCartRef.current = updated;
      setOptimisticTargets({});
      onCartUpdatedRef.current(updated);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        clearStoreCartCache(slug);
        try {
          const fresh = await getStoreCart(slug, true);
          latestCartRef.current = fresh;
          onCartUpdatedRef.current(fresh);
        } catch {
          // ignore
        }
      }
      onErrorRef.current?.(err);
    } finally {
      setBatchBusy(false);
    }
  }, [stockIssues, batchBusy, slug]);

  /**
   * Atomically clears the entire cart in one `POST /ops/cart/sync` call while retaining
   * a full snapshot for 1-click Undo recovery.
   */
  const clearCart = useCallback(async () => {
    const currentItems = displayCart?.items ?? [];
    if (currentItems.length === 0 || batchBusy) return;
    setBatchBusy(true);
    try {
      await schedulerRef.current?.flush();
      const base = latestCartRef.current;
      const snapshot = (base?.items ?? currentItems).slice();
      const updated = await syncStoreCart(slug, {
        items: [],
        merge_mode: "replace",
        expected_version: base?.version,
      });
      latestCartRef.current = updated;
      setOptimisticTargets({});
      setLastRemoved(null);
      setLastClearedItems(snapshot);
      onCartUpdatedRef.current(updated);
    } catch (err) {
      onErrorRef.current?.(err);
    } finally {
      setBatchBusy(false);
    }
  }, [displayCart?.items, batchBusy, slug]);

  const undoClearCart = useCallback(async () => {
    if (!lastClearedItems || lastClearedItems.length === 0 || undoBusy) return;
    setUndoBusy(true);
    try {
      const updated = await syncStoreCart(slug, {
        items: lastClearedItems.map((it) => ({
          product_id: it.product_id,
          variant_id: it.variant_id ?? null,
          quantity: it.quantity,
        })),
        merge_mode: "merge",
      });
      latestCartRef.current = updated;
      setOptimisticTargets({});
      setLastClearedItems(null);
      onCartUpdatedRef.current(updated);
    } catch (err) {
      onErrorRef.current?.(err);
    } finally {
      setUndoBusy(false);
    }
  }, [lastClearedItems, undoBusy, slug]);

  const isLineSyncing = useCallback((key: string) => Boolean(syncingKeys[key]), [syncingKeys]);
  const isSyncingAny = useMemo(
    () => batchBusy || Object.keys(syncingKeys).length > 0,
    [batchBusy, syncingKeys],
  );

  return {
    displayCart,
    catalogById,
    setItemQty,
    removeItem,
    undoRemove,
    undoBusy,
    batchBusy,
    lastRemoved,
    lastClearedItems,
    dismissUndo: () => setLastRemoved(null),
    dismissClearedUndo: () => setLastClearedItems(null),
    flushPending,
    adjustStockIssues,
    clearCart,
    undoClearCart,
    isLineSyncing,
    isSyncingAny,
    getStockCap,
    stockIssues,
  };
}
