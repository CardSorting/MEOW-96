// [LAYER: INFRASTRUCTURE]
// Dedicated Single-Actor Linearizable Breakwater Exposure Control Durable Object:
// Enforces $0 default live allowance, pilot expiry, single approved currency, per-order cap,
// platform-wide exposure budget, idempotent replay, and atomic global stop.

import type { DurableObjectStateLike, Meow96Env } from "./types";

interface CachedBreakwaterPolicy {
  policy_version: number;
  global_live_enabled: number;
  global_suspended: number;
  approved_currency: string;
  global_budget_minor: number;
  max_order_minor: number;
  expires_at_ms: number;
}

export class BreakwaterExposureDO {
  private state: DurableObjectStateLike;
  // O(1) single-actor cached state: lazily hydrated once on wake and maintained atomically
  // in memory, eliminating full-table SUM scans and policy SELECTs on every reservation.
  private cachedPolicy: CachedBreakwaterPolicy | null | undefined = undefined;
  private cachedConsumedMinor: number | null = null;

  constructor(state: DurableObjectStateLike, _env?: Meow96Env) {
    this.state = state;
    this.state.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS coord_bw_policy (
        singleton_id INTEGER PRIMARY KEY CHECK (singleton_id = 1),
        policy_version INTEGER NOT NULL DEFAULT 1,
        global_live_enabled INTEGER NOT NULL DEFAULT 0,
        global_suspended INTEGER NOT NULL DEFAULT 1,
        approved_currency TEXT NOT NULL DEFAULT 'USD',
        global_budget_minor INTEGER NOT NULL DEFAULT 0,
        max_order_minor INTEGER NOT NULL DEFAULT 0,
        expires_at_ms INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS coord_bw_reservations (
        operation_key TEXT PRIMARY KEY,
        tenant_id TEXT NOT NULL,
        amount_minor INTEGER NOT NULL,
        captured_minor INTEGER NOT NULL DEFAULT 0,
        currency TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at_ms INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_coord_bw_res_status
        ON coord_bw_reservations (status);
    `);
  }

  private getPolicy(): CachedBreakwaterPolicy | null {
    if (this.cachedPolicy === undefined) {
      const row = this.state.storage.sql
        .exec<CachedBreakwaterPolicy>(
          `SELECT policy_version, global_live_enabled, global_suspended, approved_currency,
                  global_budget_minor, max_order_minor, expires_at_ms
           FROM coord_bw_policy WHERE singleton_id = 1`
        )
        .toArray()[0];
      this.cachedPolicy = row ?? null;
    }
    return this.cachedPolicy;
  }

  public configureBudget(opts: {
    globalLiveEnabled: boolean;
    globalSuspended: boolean;
    approvedCurrency: string;
    globalBudgetMinor: number;
    maxOrderMinor: number;
    expiresAtMs: number;
  }): { policyVersion: number } {
    const curr = typeof opts.approvedCurrency === "string" ? opts.approvedCurrency.trim().toUpperCase() : "";
    if (!/^[A-Z]{3}$/.test(curr)) {
      throw new Error("invalid_currency_code");
    }
    if (
      !Number.isSafeInteger(opts.globalBudgetMinor) ||
      opts.globalBudgetMinor < 0 ||
      !Number.isSafeInteger(opts.maxOrderMinor) ||
      opts.maxOrderMinor < 0 ||
      !Number.isSafeInteger(opts.expiresAtMs) ||
      opts.expiresAtMs < 0
    ) {
      throw new Error("invalid_budget_limits");
    }
    const existing = this.getPolicy();
    const nextVer = (existing?.policy_version ?? 0) + 1;
    const liveInt = opts.globalLiveEnabled ? 1 : 0;
    const suspInt = opts.globalSuspended ? 1 : 0;
    this.state.storage.sql.exec(
      `INSERT INTO coord_bw_policy
         (singleton_id, policy_version, global_live_enabled, global_suspended, approved_currency,
          global_budget_minor, max_order_minor, expires_at_ms)
       VALUES (1, ?1, ?2, ?3, ?4, ?5, ?6, ?7)
       ON CONFLICT(singleton_id) DO UPDATE SET
         policy_version = excluded.policy_version,
         global_live_enabled = excluded.global_live_enabled,
         global_suspended = excluded.global_suspended,
         approved_currency = excluded.approved_currency,
         global_budget_minor = excluded.global_budget_minor,
         max_order_minor = excluded.max_order_minor,
         expires_at_ms = excluded.expires_at_ms`,
      nextVer,
      liveInt,
      suspInt,
      curr,
      opts.globalBudgetMinor,
      opts.maxOrderMinor,
      opts.expiresAtMs
    );
    this.cachedPolicy = {
      policy_version: nextVer,
      global_live_enabled: liveInt,
      global_suspended: suspInt,
      approved_currency: curr,
      global_budget_minor: opts.globalBudgetMinor,
      max_order_minor: opts.maxOrderMinor,
      expires_at_ms: opts.expiresAtMs,
    };
    return { policyVersion: nextVer };
  }

  public suspendGlobal(): { policyVersion: number; revokedPreDispatch: number } {
    const existing = this.getPolicy();
    const nextVer = (existing?.policy_version ?? 0) + 1;
    this.state.storage.sql.exec(
      `INSERT INTO coord_bw_policy
         (singleton_id, policy_version, global_live_enabled, global_suspended, approved_currency,
          global_budget_minor, max_order_minor, expires_at_ms)
       VALUES (1, ?1, 0, 1, 'USD', 0, 0, 0)
       ON CONFLICT(singleton_id) DO UPDATE SET
         policy_version = excluded.policy_version,
         global_live_enabled = 0,
         global_suspended = 1`,
      nextVer
    );
    this.cachedPolicy = {
      policy_version: nextVer,
      global_live_enabled: 0,
      global_suspended: 1,
      approved_currency: existing?.approved_currency ?? "USD",
      global_budget_minor: existing?.global_budget_minor ?? 0,
      max_order_minor: existing?.max_order_minor ?? 0,
      expires_at_ms: existing?.expires_at_ms ?? 0,
    };
    // Aggregate in SQL without materializing all `operation_key` strings into JS RAM.
    const agg = this.state.storage.sql
      .exec<{ cnt: number; released: number | null }>(
        `SELECT COUNT(*) AS cnt, SUM(MAX(amount_minor, captured_minor)) AS released
         FROM coord_bw_reservations WHERE status = 'reserved'`
      )
      .toArray()[0];
    const revokedPreDispatch = Number(agg?.cnt ?? 0);
    const releasedMinor = Number(agg?.released ?? 0);
    if (revokedPreDispatch > 0) {
      this.state.storage.sql.exec(
        `UPDATE coord_bw_reservations SET status = 'cancelled_released' WHERE status = 'reserved'`
      );
      if (this.cachedConsumedMinor !== null) {
        this.cachedConsumedMinor = Math.max(0, this.cachedConsumedMinor - releasedMinor);
      }
    }
    return { policyVersion: nextVer, revokedPreDispatch };
  }

  private getConsumedMinor(): number {
    if (this.cachedConsumedMinor === null) {
      const usedRow = this.state.storage.sql
        .exec<{ used: number | null }>(
          `SELECT SUM(MAX(amount_minor, captured_minor)) AS used
           FROM coord_bw_reservations
           WHERE status != 'cancelled_released'`
        )
        .toArray()[0];
      this.cachedConsumedMinor = Number(usedRow?.used ?? 0);
    }
    return this.cachedConsumedMinor;
  }

  public reserveExposure(req: {
    operationKey: string;
    tenantId: string;
    amountMinor: number;
    currency: string;
    nowMs?: number;
  }): { admitted: boolean; replay: boolean; remainingMinor: number; reason?: string } {
    const nowMs = req.nowMs ?? Date.now();
    const opKey = typeof req.operationKey === "string" ? req.operationKey.trim() : "";
    const tenantId = typeof req.tenantId === "string" ? req.tenantId.trim() : "";
    if (!opKey || opKey.length > 256 || !tenantId || tenantId.length > 128) {
      return { admitted: false, replay: false, remainingMinor: 0, reason: "invalid_operation_or_tenant_key" };
    }
    if (!Number.isSafeInteger(req.amountMinor) || req.amountMinor <= 0) {
      return { admitted: false, replay: false, remainingMinor: 0, reason: "invalid_amount_minor" };
    }
    const curr = typeof req.currency === "string" ? req.currency.trim().toUpperCase() : "";
    if (!/^[A-Z]{3}$/.test(curr)) {
      return { admitted: false, replay: false, remainingMinor: 0, reason: "invalid_currency_code" };
    }
    const pol = this.getPolicy();

    if (!pol || pol.global_live_enabled !== 1 || pol.global_suspended !== 0) {
      return { admitted: false, replay: false, remainingMinor: 0, reason: "global_live_suspended_default_zero" };
    }
    if (nowMs >= pol.expires_at_ms || pol.global_budget_minor <= 0) {
      return { admitted: false, replay: false, remainingMinor: 0, reason: "pilot_expired_or_unfunded" };
    }
    if (curr !== pol.approved_currency) {
      return { admitted: false, replay: false, remainingMinor: 0, reason: "unsupported_currency" };
    }
    if (req.amountMinor > pol.max_order_minor) {
      return { admitted: false, replay: false, remainingMinor: 0, reason: "order_limit_exceeded" };
    }

    const used = this.getConsumedMinor();
    const existing = this.state.storage.sql
      .exec<{ tenant_id: string; amount_minor: number; currency: string; status: string }>(
        `SELECT tenant_id, amount_minor, currency, status FROM coord_bw_reservations WHERE operation_key = ?1`,
        opKey
      )
      .toArray()[0];

    if (existing) {
      const identical =
        existing.tenant_id === tenantId &&
        existing.amount_minor === req.amountMinor &&
        existing.currency === curr &&
        existing.status !== "unknown_ambiguous" &&
        existing.status !== "cancelled_released";
      return {
        admitted: identical,
        replay: identical,
        remainingMinor: Math.max(0, pol.global_budget_minor - used),
        reason: identical ? undefined : "altered_or_unreconciled_retry",
      };
    }

    if (used + req.amountMinor > pol.global_budget_minor) {
      return {
        admitted: false,
        replay: false,
        remainingMinor: Math.max(0, pol.global_budget_minor - used),
        reason: "global_budget_exhausted",
      };
    }

    this.state.storage.sql.exec(
      `INSERT INTO coord_bw_reservations
         (operation_key, tenant_id, amount_minor, captured_minor, currency, status, created_at_ms)
       VALUES (?1, ?2, ?3, 0, ?4, 'reserved', ?5)`,
      opKey,
      tenantId,
      req.amountMinor,
      curr,
      nowMs
    );
    const nextUsed = used + req.amountMinor;
    this.cachedConsumedMinor = nextUsed;
    return {
      admitted: true,
      replay: false,
      remainingMinor: Math.max(0, pol.global_budget_minor - nextUsed),
    };
  }

  public getStatus(nowMs = Date.now()): {
    policyVersion: number;
    globalLiveEnabled: boolean;
    globalSuspended: boolean;
    expired: boolean;
    globalBudgetMinor: number;
    consumedMinor: number;
    remainingMinor: number;
  } {
    const pol = this.getPolicy();
    const consumedMinor = this.getConsumedMinor();
    if (!pol) {
      return {
        policyVersion: 0,
        globalLiveEnabled: false,
        globalSuspended: true,
        expired: true,
        globalBudgetMinor: 0,
        consumedMinor,
        remainingMinor: 0,
      };
    }
    const expired = nowMs >= pol.expires_at_ms;
    const active = pol.global_live_enabled === 1 && pol.global_suspended === 0 && !expired;
    return {
      policyVersion: pol.policy_version,
      globalLiveEnabled: pol.global_live_enabled === 1,
      globalSuspended: pol.global_suspended === 1,
      expired,
      globalBudgetMinor: pol.global_budget_minor,
      consumedMinor,
      remainingMinor: active ? Math.max(0, pol.global_budget_minor - consumedMinor) : 0,
    };
  }

  public async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/breakwater/status") {
      return Response.json(this.getStatus(), { status: 200 });
    }
    if (request.method === "POST" && url.pathname === "/breakwater/config") {
      try {
        const body = (await request.json()) as Parameters<BreakwaterExposureDO["configureBudget"]>[0];
        return Response.json(this.configureBudget(body), { status: 200 });
      } catch (err) {
        return Response.json(
          { error: err instanceof Error ? err.message : "invalid_breakwater_config" },
          { status: 400 }
        );
      }
    }
    if (request.method === "POST" && url.pathname === "/breakwater/stop") {
      return Response.json(this.suspendGlobal(), { status: 200 });
    }
    if (request.method === "POST" && url.pathname === "/breakwater/reserve") {
      try {
        const body = (await request.json()) as Parameters<BreakwaterExposureDO["reserveExposure"]>[0];
        const res = this.reserveExposure(body);
        return Response.json(res, { status: res.admitted ? 200 : 403 });
      } catch {
        return Response.json({ admitted: false, replay: false, remainingMinor: 0, reason: "invalid_json" }, { status: 400 });
      }
    }
    return new Response("not found", { status: 404 });
  }
}
