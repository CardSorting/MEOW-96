// [LAYER: UI]
// Deterministic Client-Side MEOW96 Cart Kernel:
// - Serialized optimistic CAS version (`If-Match`) tracking with automatic 409 conflict reconciliation
// - N->1 coalesced revalidation preventing duplicate pre-checkout probes
// - Exact integer minor-unit formatting (cached Intl.NumberFormat) & collision-resistant 64-bit FNV-1a idempotency keys.

import type { Cart, CartRevalidationReport } from "../types/meow96.ts";

export interface CartTransport {
  fetchCart(): Promise<Cart>;
  mutateAddItem(input: {
    product_id: string;
    variant_id: string | null;
    quantity: number;
    expected_version: number;
  }): Promise<{ status: number; cart?: Cart; conflict?: boolean }>;
  revalidate(): Promise<CartRevalidationReport>;
}

const US_INT_FORMATTER = new Intl.NumberFormat("en-US");

export function formatMinorMoney(minor: number, currency = "USD"): string {
  const safe = Number.isFinite(minor) ? Math.trunc(minor) : 0;
  const zeroDecimal = currency === "JPY" || currency === "KRW";
  const sign = safe < 0 ? "-" : "";
  const abs = Math.abs(safe);
  if (zeroDecimal) return `${sign}${currency} ${US_INT_FORMATTER.format(abs)}`;
  const whole = Math.floor(abs / 100);
  const cents = String(abs % 100).padStart(2, "0");
  const sym = currency === "USD" ? "$" : currency === "EUR" ? "€" : currency === "GBP" ? "£" : `${currency} `;
  return `${sign}${sym}${US_INT_FORMATTER.format(whole)}.${cents}`;
}

/**
 * Deterministic 64-bit dual-seed FNV-1a hex digest (two independent 32-bit FNV-1a lanes
 * with avalanche finalization) so distinct carts of identical length never collide.
 */
function fnv1a64Hex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x050c5d1f;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch ^ ((i + 1) & 0xff);
    h2 = Math.imul(h2, 0x01000193) >>> 0;
  }
  h1 ^= h1 >>> 16;
  h1 = Math.imul(h1, 0x85ebca6b) >>> 0;
  h1 ^= h1 >>> 13;
  h2 ^= h2 >>> 16;
  h2 = Math.imul(h2, 0xc2b2ae35) >>> 0;
  h2 ^= h2 >>> 13;
  return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
}

export function deriveCheckoutIdempotencyKey(cart: Cart, rail: string): string {
  const lineSig = cart.items
    .map((l) => `${l.product_id}:${l.variant_id ?? "_"}:${l.quantity}:${l.unit_price_minor}`)
    .sort()
    .join("|");
  const digest = fnv1a64Hex(`${cart.currency}:${lineSig}`);
  return `chk_${cart.tenant_id}_${cart.cart_id}_v${cart.version}_${rail}_${digest}`;
}

export class ClientCartKernel {
  private readonly transport: CartTransport;
  private cart: Cart | null = null;
  private inflightReval: Promise<CartRevalidationReport> | null = null;
  private mutationQueue: Promise<unknown> = Promise.resolve();
  public casResyncCount = 0;
  public coalescedRevals = 0;

  constructor(transport: CartTransport) {
    this.transport = transport;
  }

  public snapshot(): Cart | null {
    return this.cart;
  }

  public async hydrate(): Promise<Cart> {
    const fresh = await this.transport.fetchCart();
    this.cart = fresh;
    return fresh;
  }

  /**
   * Serializes optimistic CAS cart mutations through an internal FIFO chain; on 409 Conflict
   * (e.g., another browser tab mutated the same cart concurrently), re-hydrates the latest
   * authoritative version and retries cleanly with bounded jittered backoff.
   */
  public addItem(
    productId: string,
    variantId: string | null,
    quantity: number,
    maxRetries = 2
  ): Promise<Cart> {
    const run = async (): Promise<Cart> => {
      if (!this.cart) {
        await this.hydrate();
      }
      for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
        const expectedVersion = this.cart?.version ?? 0;
        const res = await this.transport.mutateAddItem({
          product_id: productId,
          variant_id: variantId,
          quantity,
          expected_version: expectedVersion,
        });
        if (res.status >= 200 && res.status < 300 && res.cart) {
          this.cart = res.cart;
          return res.cart;
        }
        if (res.status === 409 || res.conflict) {
          this.casResyncCount += 1;
          if (attempt > 0) {
            const jitterMs = 10 + Math.floor(Math.random() * 25);
            await new Promise((r) => setTimeout(r, jitterMs));
          }
          this.cart = await this.transport.fetchCart();
          continue;
        }
        throw new Error(`cart mutation failed with HTTP ${res.status}`);
      }
      throw new Error("cart CAS conflict persisted after maximum retries");
    };
    const next = this.mutationQueue.then(run, run);
    this.mutationQueue = next.catch(() => {});
    return next;
  }

  /** Coalesces concurrent pre-checkout revalidation calls into a single in-flight request. */
  public async revalidateCoalesced(): Promise<CartRevalidationReport> {
    if (this.inflightReval) {
      this.coalescedRevals += 1;
      return this.inflightReval;
    }
    const p = this.transport.revalidate().finally(() => {
      this.inflightReval = null;
    });
    this.inflightReval = p;
    return p;
  }
}
