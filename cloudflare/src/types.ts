// [LAYER: INFRASTRUCTURE]
// Minimal, zero-bloat Cloudflare Worker & Durable Object bindings for MEOW96 Commerce Edge.

interface SqlCursorLike<T = Record<string, unknown>> {
  toArray(): T[];
}

interface SqlStorageLike {
  exec<T = Record<string, unknown>>(query: string, ...bindings: unknown[]): SqlCursorLike<T>;
}

interface DurableObjectStorageLike {
  sql: SqlStorageLike;
  getAlarm(): Promise<number | null>;
  setAlarm(scheduledTime: number | Date): Promise<void>;
}

export interface DurableObjectStateLike {
  storage: DurableObjectStorageLike;
}

interface KvNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, opts?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
}

interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<{ success: boolean }>;
}

interface D1DatabaseLike {
  prepare(sql: string): D1PreparedStatementLike;
}

interface DurableObjectStubLike {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

interface DurableObjectNamespaceLike {
  idFromName(name: string): unknown;
  get(id: unknown): DurableObjectStubLike;
}

export interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void;
}

export interface Meow96Env {
  DB?: D1DatabaseLike;
  CART_CACHE?: KvNamespaceLike;
  COORDINATION_DO?: DurableObjectNamespaceLike;
  BREAKWATER_DO?: DurableObjectNamespaceLike;
  COMMERCE_BUCKET?: unknown;
  ORIGIN_URL?: string;
  MEOW96_COORD_SHARDS?: string;
  MEOW96_INTERNAL_SECRET?: string;
}
