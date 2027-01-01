// [LAYER: UI]
/**
 * Shared bounded TTL + single-flight cache and lifecycle-scoped state primitives
 * for GALXAI browser/UI modules.
 *
 * Guarantees:
 * - Hard RAM capacity ceiling (`maxEntries`) with expired-first sweep before FIFO eviction.
 * - Hard in-flight coalescing ceiling (`maxInflight`) + leak-free deadline timeout.
 * - Monotonic invalidation epochs so in-flight requests started prior to `clear()`,
 *   `delete()`, or `deletePrefix()` can never write stale entries back into RAM.
 * - Document-scoped WeakMap script loading so multi-document / JSDOM environments GC cleanly.
 */

interface BoundedTtlCacheOptions {
  maxEntries?: number;
  ttlMs: number;
  maxInflight?: number;
  deadlineMs?: number;
  browserOnly?: boolean;
}

interface TtlEntry<V> {
  readonly data: V;
  readonly expiresAt: number;
}

function raceWithDeadline<T>(
  promise: Promise<T>,
  label: string,
  deadlineMs: number,
): Promise<T> {
  if (deadlineMs <= 0) return promise;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadlinePromise = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`${label} timed out after ${deadlineMs}ms`)),
      deadlineMs,
    );
  });
  return Promise.race([promise, deadlinePromise]).finally(() => {
    if (timer !== undefined) clearTimeout(timer);
  });
}

export class BoundedTtlCache<V> {
  private readonly entries = new Map<string, TtlEntry<V>>();
  private readonly inflight = new Map<string, Promise<V>>();
  private readonly maxEntries: number;
  private readonly defaultTtlMs: number;
  private readonly maxInflight: number;
  private readonly deadlineMs: number;
  private readonly browserOnly: boolean;
  private epoch = 0;

  constructor(options: BoundedTtlCacheOptions) {
    this.maxEntries = Math.max(1, Math.floor(options.maxEntries ?? 128));
    this.defaultTtlMs = Math.max(0, options.ttlMs);
    this.maxInflight = Math.max(1, Math.floor(options.maxInflight ?? 128));
    this.deadlineMs = Math.max(0, options.deadlineMs ?? 0);
    this.browserOnly = options.browserOnly ?? true;
  }

  private isEnabled(): boolean {
    return !this.browserOnly || typeof window !== "undefined";
  }

  get size(): number {
    return this.entries.size;
  }

  captureEpoch(): number {
    return this.epoch;
  }

  get(key: string): V | undefined {
    if (!this.isEnabled()) return undefined;
    const hit = this.entries.get(key);
    if (!hit) return undefined;
    if (Date.now() >= hit.expiresAt) {
      this.entries.delete(key);
      return undefined;
    }
    return hit.data;
  }

  set(key: string, data: V, ttlMs = this.defaultTtlMs): void {
    if (!this.isEnabled()) return;
    const now = Date.now();
    if (!this.entries.has(key) && this.entries.size >= this.maxEntries) {
      for (const [k, entry] of this.entries) {
        if (entry.expiresAt <= now) {
          this.entries.delete(k);
        }
      }
      if (this.entries.size >= this.maxEntries) {
        const oldest = this.entries.keys().next().value;
        if (oldest !== undefined) this.entries.delete(oldest);
      }
    }
    this.entries.set(key, { data, expiresAt: now + Math.max(0, ttlMs) });
  }

  setIfEpoch(startEpoch: number, key: string, data: V, ttlMs = this.defaultTtlMs): void {
    if (this.epoch !== startEpoch) return;
    this.set(key, data, ttlMs);
  }

  delete(key: string): void {
    this.epoch += 1;
    this.entries.delete(key);
    this.inflight.delete(key);
  }

  deletePrefix(prefix: string): void {
    this.epoch += 1;
    for (const key of this.entries.keys()) {
      if (key.startsWith(prefix)) {
        this.entries.delete(key);
      }
    }
    for (const key of this.inflight.keys()) {
      if (key.startsWith(prefix)) {
        this.inflight.delete(key);
      }
    }
  }

  clear(): void {
    this.epoch += 1;
    this.entries.clear();
    this.inflight.clear();
  }

  coalesce(key: string, label: string, factory: () => Promise<V>): Promise<V> {
    const enabled = this.isEnabled();
    if (enabled) {
      const existing = this.inflight.get(key);
      if (existing) {
        return raceWithDeadline(existing, label, this.deadlineMs);
      }
      if (this.inflight.size >= this.maxInflight) {
        return raceWithDeadline(factory(), label, this.deadlineMs);
      }
    }
    const req = factory().finally(() => {
      if (this.inflight.get(key) === req) {
        this.inflight.delete(key);
      }
    });
    if (enabled) {
      this.inflight.set(key, req);
    }
    return raceWithDeadline(req, label, this.deadlineMs);
  }

  getOrLoad(
    key: string,
    label: string,
    loader: () => Promise<V>,
    ttlMs = this.defaultTtlMs,
  ): Promise<V> {
    const cached = this.get(key);
    if (cached !== undefined) {
      return Promise.resolve(cached);
    }
    return this.coalesce(key, label, async () => {
      const startEpoch = this.captureEpoch();
      const data = await loader();
      this.setIfEpoch(startEpoch, key, data, ttlMs);
      return data;
    });
  }
}

export class SingleFlightSlot<T> {
  private readonly pending = new Map<"active", Promise<T>>();

  track(op: Promise<T>): Promise<T> {
    this.pending.set("active", op);
    const cleanup = () => {
      if (this.pending.get("active") === op) {
        this.pending.delete("active");
      }
    };
    void op.then(cleanup, cleanup);
    return op;
  }

  async awaitPending(): Promise<void> {
    const active = this.pending.get("active");
    if (!active) return;
    try {
      await active;
    } catch {
      // ignore prior error when serializing follow-up operation
    }
  }

  clear(): void {
    this.pending.clear();
  }
}

export class DocumentScriptLoader<T> {
  private readonly byDoc = new WeakMap<Document, Promise<T>>();

  load(
    doc: Document,
    factory: () => Promise<T>,
    shouldEvictResult?: (value: T) => boolean,
  ): Promise<T> {
    const existing = this.byDoc.get(doc);
    if (existing) return existing;
    const pending = factory().then(
      (value) => {
        if (shouldEvictResult?.(value) && this.byDoc.get(doc) === pending) {
          this.byDoc.delete(doc);
        }
        return value;
      },
      (err) => {
        if (this.byDoc.get(doc) === pending) {
          this.byDoc.delete(doc);
        }
        throw err;
      },
    );
    this.byDoc.set(doc, pending);
    return pending;
  }

  clear(doc?: Document): void {
    if (doc) {
      this.byDoc.delete(doc);
    } else if (typeof document !== "undefined") {
      this.byDoc.delete(document);
    }
  }
}

export class StateCell<T> {
  private current: T | undefined;
  private populated = false;

  constructor(initial?: T) {
    if (initial !== undefined) {
      this.current = initial;
      this.populated = true;
    }
  }

  get(): T | undefined {
    return this.populated ? this.current : undefined;
  }

  set(value: T): void {
    this.current = value;
    this.populated = true;
  }

  clear(): void {
    this.current = undefined;
    this.populated = false;
  }
}
