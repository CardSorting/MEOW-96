// [LAYER: INFRASTRUCTURE]
// 16-Shard FNV-1a Durable Object SQLite Coordinator (`SEC-702`, `SEC-703`):
// Linearizable CAS state, fenced distributed leases, bounded sliding-window rate limits,
// bounded LRU RAM caches, and in-memory alarm coalescing (eliminating per-request alarm writes).

import type { DurableObjectStateLike, Meow96Env } from "./types";

export const DEFAULT_COORD_SHARDS = 16;

function fnv1a32(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  // Murmur3 fmix32 avalanche finalizer so low bits (% 16) distribute uniformly on sequential keys.
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * Routes hot-path coordination & rate-limit keys across N sharded Durable Objects (`SEC-702`)
 * so SQLite actor queues parallelize instead of bottlenecking on a single global DO.
 */
export function resolveCoordinationShardName(
  namespace: string,
  key: string,
  shardCount = DEFAULT_COORD_SHARDS
): string {
  const n = Math.max(1, Math.min(64, Math.floor(shardCount)));
  const bucket = fnv1a32(`${namespace}:${key}`) % n;
  return `meow96:${namespace}:shard-${bucket}`;
}

export class CommerceCoordinationDO {
  private static readonly VERSION_CACHE_MAX = 2048;
  private static readonly MAX_RL_ROWS = 10_000;
  private static readonly MAX_STATE_ROWS = 10_000;
  private static readonly MAX_STATE_VALUE_BYTES = 262_144;
  private static readonly ALARM_SWEEP_INTERVAL_MS = 60_000;

  private state: DurableObjectStateLike;
  private versionCache = new Map<string, number>();
  // O(1) cached row counters hydrated lazily once after wake, eliminating per-request `SELECT COUNT(*)`.
  private rlRowCount: number | null = null;
  private stateRowCount: number | null = null;
  // SEC-703: In-memory alarm coalescing + hibernation wake hydration.
  private nextAlarmAt: number | null = null;
  private alarmHydrated = false;
  private setAlarmCalls = 0;

  constructor(state: DurableObjectStateLike, _env?: Meow96Env) {
    this.state = state;
    this.state.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS coord_state (
        state_key TEXT PRIMARY KEY,
        version INTEGER NOT NULL,
        value_json TEXT NOT NULL,
        updated_at_ms INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_coord_state_upd ON coord_state (updated_at_ms);
      CREATE TABLE IF NOT EXISTS coord_leases (
        lock_key TEXT PRIMARY KEY,
        owner TEXT NOT NULL,
        fence_token INTEGER NOT NULL,
        expires_at_ms INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_coord_leases_exp ON coord_leases (expires_at_ms);
      CREATE TABLE IF NOT EXISTS coord_rl (
        rl_key TEXT PRIMARY KEY,
        window_start_ms INTEGER NOT NULL,
        window_ms INTEGER NOT NULL,
        count INTEGER NOT NULL,
        expires_at_ms INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_coord_rl_exp ON coord_rl (expires_at_ms);
    `);
  }

  public getStats(): {
    versionCacheSize: number;
    nextAlarmAt: number | null;
    setAlarmCalls: number;
    rlRowCount: number | null;
    stateRowCount: number | null;
  } {
    return {
      versionCacheSize: this.versionCache.size,
      nextAlarmAt: this.nextAlarmAt,
      setAlarmCalls: this.setAlarmCalls,
      rlRowCount: this.rlRowCount,
      stateRowCount: this.stateRowCount,
    };
  }

  private cacheVersion(key: string, ver: number): void {
    if (this.versionCache.has(key)) {
      this.versionCache.delete(key);
    } else if (this.versionCache.size >= CommerceCoordinationDO.VERSION_CACHE_MAX) {
      const oldest = this.versionCache.keys().next().value;
      if (oldest !== undefined) this.versionCache.delete(oldest);
    }
    this.versionCache.set(key, ver);
  }

  private getRlRowCount(): number {
    if (this.rlRowCount === null) {
      const cntRow = this.state.storage.sql
        .exec<{ c: number }>(`SELECT COUNT(*) AS c FROM coord_rl`)
        .toArray()[0];
      this.rlRowCount = Number(cntRow?.c ?? 0);
    }
    return this.rlRowCount;
  }

  private getStateRowCount(): number {
    if (this.stateRowCount === null) {
      const cntRow = this.state.storage.sql
        .exec<{ c: number }>(`SELECT COUNT(*) AS c FROM coord_state`)
        .toArray()[0];
      this.stateRowCount = Number(cntRow?.c ?? 0);
    }
    return this.stateRowCount;
  }

  private async ensureCleanupAlarm(nowMs: number): Promise<void> {
    if (!this.alarmHydrated) {
      this.alarmHydrated = true;
      try {
        const existing = await this.state.storage.getAlarm();
        if (existing !== null && existing > nowMs) {
          this.nextAlarmAt = existing;
          return;
        }
      } catch {
        // Proceed to arm alarm cleanly below.
      }
    }
    if (this.nextAlarmAt !== null && this.nextAlarmAt > nowMs) {
      return;
    }
    const scheduled = nowMs + CommerceCoordinationDO.ALARM_SWEEP_INTERVAL_MS;
    this.nextAlarmAt = scheduled;
    try {
      await this.state.storage.setAlarm(scheduled);
      this.setAlarmCalls += 1;
    } catch (err) {
      // Never poison future alarm scheduling after a transient storage failure.
      this.nextAlarmAt = null;
      throw err;
    }
  }

  public async casPut(
    stateKey: string,
    expectedVersion: number,
    valueJson: string,
    nowMs = Date.now()
  ): Promise<{ committed: boolean; version: number }> {
    const safeKey = String(stateKey || "").trim().slice(0, 256);
    if (!safeKey || !Number.isSafeInteger(expectedVersion) || expectedVersion < 0) {
      return { committed: false, version: 0 };
    }
    if (typeof valueJson !== "string" || valueJson.length > CommerceCoordinationDO.MAX_STATE_VALUE_BYTES) {
      throw new Error("state_value_too_large");
    }

    // Single-threaded DO actor: cached version guarantees zero-SQLite fast reject on stale CAS.
    let current = this.versionCache.get(safeKey);
    let existed = current !== undefined && current > 0;
    if (current === undefined) {
      const row = this.state.storage.sql
        .exec<{ version: number }>(`SELECT version FROM coord_state WHERE state_key = ?1`, safeKey)
        .toArray()[0];
      existed = row !== undefined;
      current = row?.version ?? 0;
      this.cacheVersion(safeKey, current);
    }

    if (current !== expectedVersion) {
      return { committed: false, version: current };
    }

    if (!existed && this.getStateRowCount() >= CommerceCoordinationDO.MAX_STATE_ROWS) {
      this.state.storage.sql.exec(
        `DELETE FROM coord_state WHERE state_key IN (SELECT state_key FROM coord_state ORDER BY updated_at_ms ASC LIMIT 1000)`
      );
      this.versionCache.clear();
      this.stateRowCount = null;
    }

    const nextVer = current + 1;
    this.state.storage.sql.exec(
      `INSERT INTO coord_state (state_key, version, value_json, updated_at_ms)
       VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT(state_key) DO UPDATE SET
         version = excluded.version,
         value_json = excluded.value_json,
         updated_at_ms = excluded.updated_at_ms`,
      safeKey,
      nextVer,
      valueJson,
      nowMs
    );
    if (!existed && this.stateRowCount !== null) {
      this.stateRowCount += 1;
    }
    this.cacheVersion(safeKey, nextVer);
    await this.ensureCleanupAlarm(nowMs);
    return { committed: true, version: nextVer };
  }

  public async acquireLease(
    lockKey: string,
    owner: string,
    ttlMs: number,
    nowMs = Date.now()
  ): Promise<{ acquired: boolean; fenceToken: number; owner: string }> {
    const safeKey = String(lockKey || "").trim().slice(0, 256);
    const safeOwner = String(owner || "").trim().slice(0, 128);
    if (!safeKey || !safeOwner) {
      return { acquired: false, fenceToken: 0, owner: "" };
    }
    const rawTtl = Number(ttlMs);
    const safeTtl = Number.isFinite(rawTtl) ? Math.max(500, Math.min(Math.floor(rawTtl), 60_000)) : 5_000;

    const existing = this.state.storage.sql
      .exec<{ owner: string; fence_token: number; expires_at_ms: number }>(
        `SELECT owner, fence_token, expires_at_ms FROM coord_leases WHERE lock_key = ?1`,
        safeKey
      )
      .toArray()[0];

    if (existing && existing.expires_at_ms > nowMs && existing.owner !== safeOwner) {
      return { acquired: false, fenceToken: existing.fence_token, owner: existing.owner };
    }
    const nextFence = (existing?.fence_token ?? 0) + 1;
    const exp = nowMs + safeTtl;
    this.state.storage.sql.exec(
      `INSERT INTO coord_leases (lock_key, owner, fence_token, expires_at_ms)
       VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT(lock_key) DO UPDATE SET
         owner = excluded.owner,
         fence_token = excluded.fence_token,
         expires_at_ms = excluded.expires_at_ms`,
      safeKey,
      safeOwner,
      nextFence,
      exp
    );
    await this.ensureCleanupAlarm(nowMs);
    return { acquired: true, fenceToken: nextFence, owner: safeOwner };
  }

  public async checkRateLimit(
    rlKey: string,
    maxRequests: number,
    windowMs: number,
    nowMs = Date.now()
  ): Promise<{ allowed: boolean; count: number; retryAfterSecs: number }> {
    const safeKey = String(rlKey || "").trim().slice(0, 256);
    if (!safeKey) {
      return { allowed: false, count: 0, retryAfterSecs: 5 };
    }
    const safeMax = Math.max(1, Math.min(100_000, Math.floor(Number(maxRequests) || 1)));
    const safeWin = Math.max(1_000, Math.min(86_400_000, Math.floor(Number(windowMs) || 60_000)));
    const row = this.state.storage.sql
      .exec<{ window_start_ms: number; count: number; expires_at_ms: number }>(
        `SELECT window_start_ms, count, expires_at_ms FROM coord_rl WHERE rl_key = ?1`,
        safeKey
      )
      .toArray()[0];

    const isNewRow = row === undefined;
    let windowStart = nowMs;
    let nextCount = 1;
    if (row && row.expires_at_ms > nowMs) {
      windowStart = row.window_start_ms;
      if (row.count >= safeMax) {
        const retryAfterSecs = Math.max(1, Math.ceil((row.expires_at_ms - nowMs) / 1000));
        return { allowed: false, count: row.count, retryAfterSecs };
      }
      nextCount = row.count + 1;
    } else if (isNewRow && this.getRlRowCount() >= CommerceCoordinationDO.MAX_RL_ROWS) {
      this.state.storage.sql.exec(`DELETE FROM coord_rl WHERE expires_at_ms <= ?1`, nowMs);
      this.rlRowCount = null;
      if (this.getRlRowCount() >= CommerceCoordinationDO.MAX_RL_ROWS) {
        this.state.storage.sql.exec(
          `DELETE FROM coord_rl WHERE rl_key IN (SELECT rl_key FROM coord_rl ORDER BY expires_at_ms ASC LIMIT 1000)`
        );
        this.rlRowCount = null;
      }
    }

    const exp = windowStart + safeWin;
    this.state.storage.sql.exec(
      `INSERT INTO coord_rl (rl_key, window_start_ms, window_ms, count, expires_at_ms)
       VALUES (?1, ?2, ?3, ?4, ?5)
       ON CONFLICT(rl_key) DO UPDATE SET
         window_start_ms = excluded.window_start_ms,
         window_ms = excluded.window_ms,
         count = excluded.count,
         expires_at_ms = excluded.expires_at_ms`,
      safeKey,
      windowStart,
      safeWin,
      nextCount,
      exp
    );
    if (isNewRow && this.rlRowCount !== null) {
      this.rlRowCount += 1;
    }
    await this.ensureCleanupAlarm(nowMs);
    return { allowed: true, count: nextCount, retryAfterSecs: 0 };
  }

  public async alarm(nowMs = Date.now()): Promise<void> {
    this.nextAlarmAt = null;
    this.state.storage.sql.exec(`DELETE FROM coord_leases WHERE expires_at_ms <= ?1`, nowMs);
    this.state.storage.sql.exec(`DELETE FROM coord_rl WHERE expires_at_ms <= ?1`, nowMs);
    // Sweep abandoned coord_state entries older than 7 days to keep DO SQLite compact.
    const staleBefore = nowMs - 7 * 86_400_000;
    this.state.storage.sql.exec(`DELETE FROM coord_state WHERE updated_at_ms < ?1`, staleBefore);
    this.rlRowCount = null;
    this.stateRowCount = null;
    this.versionCache.clear();
  }

  public async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === "POST" && url.pathname === "/cas") {
      try {
        const body = (await request.json()) as {
          state_key: string;
          expected_version: number;
          value_json: string;
        };
        const res = await this.casPut(body.state_key, body.expected_version, body.value_json);
        return Response.json(res, { status: res.committed ? 200 : 409 });
      } catch (err) {
        return Response.json(
          { error: err instanceof Error ? err.message : "invalid_cas_payload" },
          { status: 400 }
        );
      }
    }
    if (request.method === "POST" && url.pathname === "/lease") {
      try {
        const body = (await request.json()) as { lock_key: string; owner: string; ttl_ms: number };
        const res = await this.acquireLease(body.lock_key, body.owner, body.ttl_ms);
        return Response.json(res, { status: res.acquired ? 200 : 409 });
      } catch {
        return Response.json({ error: "invalid_lease_payload" }, { status: 400 });
      }
    }
    if (request.method === "POST" && url.pathname === "/ratelimit") {
      try {
        const body = (await request.json()) as { rl_key: string; max_requests: number; window_ms: number };
        const res = await this.checkRateLimit(body.rl_key, body.max_requests, body.window_ms);
        return Response.json(res, { status: res.allowed ? 200 : 429 });
      } catch {
        return Response.json({ error: "invalid_ratelimit_payload" }, { status: 400 });
      }
    }
    if (request.method === "GET" && url.pathname === "/stats") {
      return Response.json(this.getStats());
    }
    return new Response("not found", { status: 404 });
  }
}
