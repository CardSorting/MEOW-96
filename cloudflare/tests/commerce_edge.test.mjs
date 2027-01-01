// [LAYER: INFRASTRUCTURE]
// Deterministic Cloudflare Edge & D1 SQLite Verification Suite (zero setTimeout race flakes!).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

import { BreakwaterExposureDO } from "../src/breakwater_do.ts";
import {
  CommerceCoordinationDO,
  resolveCoordinationShardName,
} from "../src/coordination_do.ts";
import { EdgeCartAccelerator } from "../src/worker_cart_edge.ts";
import worker, { safeDecodeSegment } from "../src/worker.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.resolve(__dirname, "../migrations");

function makeSqlStorage(db) {
  let alarmAt = null;
  return {
    sql: {
      exec(query, ...bindings) {
        if (bindings.length === 0 && query.includes("CREATE TABLE")) {
          db.exec(query);
          return { toArray: () => [] };
        }
        const stmt = db.prepare(query);
        const trimmed = query.trim().toUpperCase();
        if (trimmed.startsWith("SELECT")) {
          return { toArray: () => stmt.all(...bindings) };
        }
        stmt.run(...bindings);
        return { toArray: () => [] };
      },
    },
    async getAlarm() {
      return alarmAt;
    },
    async setAlarm(ts) {
      alarmAt = typeof ts === "number" ? ts : ts.getTime();
    },
  };
}

test("Consolidated D1 migrations 0001..0007 apply cleanly and enforce SQL conservation & Breakwater CHECK constraints", () => {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON;");
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  assert.equal(files.length, 7, "must contain exactly 7 consolidated commerce + Breakwater + REAP index migrations");
  for (const file of files) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
    db.exec(sql);
  }

  // Insert tenant and verify inventory_buckets CHECK(reserved <= on_hand) cannot be violated.
  db.prepare(
    `INSERT INTO tenants (tenant_id, slug, display_name, default_currency, status, created_at_ms, updated_at_ms)
     VALUES ('ten_1', 'alpha', 'Alpha', 'USD', 'active', 1000, 1000)`
  ).run();
  db.prepare(
    `INSERT INTO inventory_buckets (tenant_id, product_id, variant_id, warehouse_id, on_hand, reserved, updated_at_ms)
     VALUES ('ten_1', 'p1', 'var_S', 'wh_primary', 5, 2, 1000)`
  ).run();
  assert.throws(() => {
    db.prepare(
      `UPDATE inventory_buckets SET reserved = 6 WHERE tenant_id = 'ten_1' AND product_id = 'p1'`
    ).run();
  }, /CHECK constraint failed/);

  // Verify 0005 CHECK constraints: digital download cap & containment shed percentage bounds.
  db.prepare(
    `INSERT INTO digital_entitlements (entitlement_id, tenant_id, order_id, line_id, product_id, owner_scope, license_key_hash, download_count, max_downloads, status, granted_at_ms)
     VALUES ('ent_1', 'ten_1', 'ord_1', 'ln_1', 'p1', 'user:u1', 'hash', 5, 5, 'active', 1000)`
  ).run();
  assert.throws(() => {
    db.prepare(`UPDATE digital_entitlements SET download_count = 6 WHERE entitlement_id = 'ent_1'`).run();
  }, /CHECK constraint failed/);
  assert.throws(() => {
    db.prepare(
      `INSERT INTO economic_containment_policy (singleton_id, revision, emergency_shed_percent, updated_at_ms)
       VALUES (1, 1, 105, 1000)`
    ).run();
  }, /CHECK constraint failed/);

  // Verify 0006 Project Breakwater SQL CHECK constraints: negative budget & invalid charge_mode fail closed.
  assert.throws(() => {
    db.prepare(
      `INSERT INTO breakwater_policy (singleton_id, global_budget_minor, updated_at_ms)
       VALUES (1, -100, 1000)`
    ).run();
  }, /CHECK constraint failed/);
  assert.throws(() => {
    db.prepare(
      `INSERT INTO breakwater_policy (singleton_id, charge_mode, updated_at_ms)
       VALUES (1, 'platform_only_fallback', 1000)`
    ).run();
  }, /CHECK constraint failed/);
  db.close();
});

test("Project Breakwater edge guards: disabled legacy GALXAI routes (503) & DO atomic $50 exposure cap + global stop", async () => {
  let originCalls = 0;
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    originCalls += 1;
    return Response.json({ ok: true }, { status: 200 });
  };
  try {
    const env = { ORIGIN_URL: "https://origin.internal" };
    for (const disabledPath of [
      "/v1/cms/sites/alpha/ops/payments/stripe/intent",
      "/v1/cms/sites/alpha/creator/stripe/intent",
      "/v1/cms/sites/alpha/ops/cart/checkout",
      "/v1/cms/sites/alpha/creator/tip",
      "/v1/cms/sites/alpha/creator/subscribe",
      "/v1/cms/sites/alpha/digital/purchase",
    ]) {
      const resp = await worker.fetch(
        new Request(`https://edge.test${disabledPath}`, { method: "POST", body: "{}" }),
        env
      );
      assert.equal(resp.status, 503, `expected 503 on disabled route ${disabledPath}`);
      const json = await resp.json();
      assert.equal(json.error.code, "breakwater_route_disabled");
    }
    assert.equal(originCalls, 0, "disabled legacy payment routes must NEVER touch origin");
  } finally {
    globalThis.fetch = origFetch;
  }

  // Durable Object single-actor linearizable Breakwater exposure enforcement:
  const db = new DatabaseSync(":memory:");
  const actor = new BreakwaterExposureDO({ storage: makeSqlStorage(db) });

  // 1. Default policy is $0 / OFF -> immediately denied.
  const def = actor.reserveExposure({
    operationKey: "op_default_0",
    tenantId: "ten_1",
    amountMinor: 1000,
    currency: "USD",
    nowMs: 10_000,
  });
  assert.equal(def.admitted, false);
  assert.equal(def.reason, "global_live_suspended_default_zero");

  // 2. Activate $50 pilot ($10 max order) -> 20 distinct $10 attempts admit STRICTLY 5 ($50).
  actor.configureBudget({
    globalLiveEnabled: true,
    globalSuspended: false,
    approvedCurrency: "USD",
    globalBudgetMinor: 5_000,
    maxOrderMinor: 1_000,
    expiresAtMs: 100_000,
  });
  let admitted = 0;
  for (let i = 0; i < 20; i++) {
    const res = actor.reserveExposure({
      operationKey: `op_race_${i}`,
      tenantId: `ten_${i % 5}`,
      amountMinor: 1_000,
      currency: "USD",
      nowMs: 10_000 + i,
    });
    if (res.admitted) admitted += 1;
  }
  assert.equal(admitted, 5, "at most 5 x $10 admissions allowed against $50 global capacity");

  // 3. Global stop immediately revokes pre-dispatch reservations and blocks all subsequent requests.
  const stop = actor.suspendGlobal();
  assert.equal(stop.revokedPreDispatch, 5);
  const afterStop = actor.reserveExposure({
    operationKey: "op_after_stop",
    tenantId: "ten_1",
    amountMinor: 500,
    currency: "USD",
    nowMs: 20_000,
  });
  assert.equal(afterStop.admitted, false);
  assert.equal(afterStop.reason, "global_live_suspended_default_zero");
  db.close();
});

test("16-shard FNV-1a DO sharding distributes keys across shards and SEC-703 coalesces alarms", async () => {
  const shards = new Set();
  for (let i = 0; i < 128; i++) {
    shards.add(resolveCoordinationShardName("rl", `tenant_${i}:ip_${i}`, 16));
  }
  assert.ok(shards.size >= 14, `expected broad shard spread across 16 shards, got ${shards.size}`);

  const db = new DatabaseSync(":memory:");
  const actor = new CommerceCoordinationDO({ storage: makeSqlStorage(db) });

  // 20 sequential CAS mutations within one alarm window -> strictly 1 setAlarm call (SEC-703)!
  for (let v = 0; v < 20; v++) {
    const res = await actor.casPut("cart:alpha:user1", v, JSON.stringify({ v: v + 1 }), 10_000 + v);
    assert.equal(res.committed, true);
    assert.equal(res.version, v + 1);
  }
  const stale = await actor.casPut("cart:alpha:user1", 5, "{}", 10_050);
  assert.equal(stale.committed, false);
  assert.equal(actor.getStats().setAlarmCalls, 1, "SEC-703 alarm coalescing must arm alarm once");

  // Distributed lease fencing rejects concurrent contender until expiry.
  const l1 = await actor.acquireLease("lock:alpha", "node_a", 5_000, 10_000);
  assert.equal(l1.acquired, true);
  const l2 = await actor.acquireLease("lock:alpha", "node_b", 5_000, 11_000);
  assert.equal(l2.acquired, false);
  const l3 = await actor.acquireLease("lock:alpha", "node_b", 5_000, 16_000);
  assert.equal(l3.acquired, true);
  assert.ok(l3.fenceToken > l1.fenceToken);
  db.close();
});

test("EdgeCartAccelerator N->1 deterministic barrier coalescing + immediate 409 Conflict cache purge", async () => {
  const acc = new EdgeCartAccelerator();
  const kvMap = new Map();
  const env = {
    CART_CACHE: {
      async get(k) {
        return kvMap.get(k) ?? null;
      },
      async put(k, v) {
        kvMap.set(k, v);
      },
      async delete(k) {
        kvMap.delete(k);
      },
    },
  };

  // Deterministic barrier (ZERO setTimeout race flakes!):
  let originCalls = 0;
  let releaseLeader;
  let signalLeaderEntered;
  const leaderEntered = new Promise((r) => (signalLeaderEntered = r));
  const leaderGate = new Promise((r) => (releaseLeader = r));

  const p1 = acc.handleCartRead(env, "alpha", "guest:abc", async () => {
    originCalls += 1;
    signalLeaderEntered();
    await leaderGate;
    return new Response(JSON.stringify({ cart_id: "c1", version: 1 }), {
      status: 200,
      headers: { etag: 'W/"v1"' },
    });
  });

  await leaderEntered;
  const p2 = acc.handleCartRead(env, "alpha", "guest:abc", async () => {
    originCalls += 1;
    throw new Error("follower must coalesce, never call origin");
  });
  const p3 = acc.handleCartRead(env, "alpha", "guest:abc", async () => {
    originCalls += 1;
    throw new Error("follower must coalesce, never call origin");
  });

  releaseLeader();
  const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
  assert.equal(originCalls, 1, "3 concurrent reads must coalesce into strictly 1 origin fetch");
  assert.equal(r1.headers.get("x-meow96-edge-cache"), "MISS");
  assert.equal(r2.headers.get("x-meow96-edge-cache"), "COALESCED");
  assert.equal(r3.headers.get("x-meow96-edge-cache"), "COALESCED");
  assert.equal(acc.l1Size(), 1);
  assert.equal(kvMap.size, 1);

  // 409 Conflict immediately purges BOTH L1 and KV so retry reads fresh state!
  const conflictResp = await acc.handleCartMutationOrCheckout(
    env,
    "alpha",
    "guest:abc",
    false,
    async () => new Response(JSON.stringify({ error: "version_conflict" }), { status: 409 })
  );
  assert.equal(conflictResp.status, 409);
  assert.equal(conflictResp.headers.get("x-meow96-edge-cache"), "CONFLICT-INVALIDATED");
  assert.equal(acc.l1Size(), 0);
  assert.equal(kvMap.size, 0);
});

test("Worker edge tracking cache writes through D1 on miss, serves HIT-D1-TRACKING, and purges on webhook", async () => {
  const db = new DatabaseSync(":memory:");
  for (const file of fs.readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort()) {
    db.exec(fs.readFileSync(path.join(migrationsDir, file), "utf8"));
  }
  const d1 = {
    prepare(sql) {
      let bindings = [];
      return {
        bind(...vals) {
          bindings = vals;
          return this;
        },
        async first() {
          return db.prepare(sql).get(...bindings) ?? null;
        },
        async run() {
          db.prepare(sql).run(...bindings);
          return { success: true };
        },
      };
    },
  };

  let originCalls = 0;
  let originStatus = "confirmed";
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const req = input instanceof Request ? input : new Request(input);
    const u = new URL(req.url);
    originCalls += 1;
    if (u.pathname === "/api/v1/webhooks/payments") {
      originStatus = "refunded";
      return Response.json({ status: "reconciled", order_id: "ord_edge_1" }, { status: 200 });
    }
    return Response.json(
      { order_id: "ord_edge_1", status: originStatus, customer_email_masked: "a***@example.com" },
      { status: 200 }
    );
  };

  try {
    const env = { DB: d1, ORIGIN_URL: "https://origin.internal" };
    const trackReq = () =>
      new Request("https://edge.test/api/v1/stores/alpha/orders/ord_edge_1/tracking?order_token=tok_secret_99");

    // 1. First read misses D1, hits origin, writes through D1 order_tracking_cache.
    const r1 = await worker.fetch(trackReq(), env);
    assert.equal(r1.status, 200);
    assert.equal((await r1.json()).status, "confirmed");
    assert.equal(originCalls, 1);

    // 2. Second read with matching token serves directly from D1 without touching origin.
    const r2 = await worker.fetch(trackReq(), env);
    assert.equal(r2.status, 200);
    assert.equal(r2.headers.get("x-meow96-edge-cache"), "HIT-D1-TRACKING");
    assert.equal(originCalls, 1);

    // 3. Payment webhook purges order_tracking_cache immediately.
    const wh = await worker.fetch(
      new Request("https://edge.test/api/v1/webhooks/payments", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ order_id: "ord_edge_1" }),
      }),
      env
    );
    assert.equal(wh.status, 200);
    assert.equal(originCalls, 2);

    // 4. Subsequent tracking read refreshes from origin and sees updated refunded status.
    const r3 = await worker.fetch(trackReq(), env);
    assert.equal(r3.status, 200);
    assert.equal((await r3.json()).status, "refunded");
    assert.equal(originCalls, 3);
  } finally {
    globalThis.fetch = origFetch;
    db.close();
  }
});

test("Pass 9 edge guards: path traversal rejection, revalidate drift purge, and order-mutation tracking purge", async () => {
  assert.equal(safeDecodeSegment("alpha"), "alpha");
  assert.equal(safeDecodeSegment("..%2fadmin"), null);
  assert.equal(safeDecodeSegment("bad%00seg"), null);

  const db = new DatabaseSync(":memory:");
  for (const file of fs.readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort()) {
    db.exec(fs.readFileSync(path.join(migrationsDir, file), "utf8"));
  }
  const d1 = {
    prepare(sql) {
      let bindings = [];
      return {
        bind(...vals) {
          bindings = vals;
          return this;
        },
        async first() {
          return db.prepare(sql).get(...bindings) ?? null;
        },
        async run() {
          db.prepare(sql).run(...bindings);
          return { success: true };
        },
      };
    },
  };
  const kvMap = new Map();
  const env = {
    DB: d1,
    CART_CACHE: {
      async get(k) {
        return kvMap.get(k) ?? null;
      },
      async put(k, v) {
        kvMap.set(k, v);
      },
      async delete(k) {
        kvMap.delete(k);
      },
    },
    ORIGIN_URL: "https://origin.internal",
  };

  let originCalls = 0;
  let orderStatus = "confirmed";
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const req = input instanceof Request ? input : new Request(input);
    const u = new URL(req.url);
    originCalls += 1;
    if (u.pathname.endsWith("/cart")) {
      return Response.json({ cart_id: "c_p9", version: 1, items: [] }, { status: 200 });
    }
    if (u.pathname.endsWith("/cart/revalidate")) {
      return Response.json({ overall_valid: false, lines: [] }, { status: 200 });
    }
    if (u.pathname.endsWith("/customer-cancel")) {
      orderStatus = "cancelled";
      return Response.json({ order_id: "ord_p9", status: "cancelled" }, { status: 200 });
    }
    if (u.pathname.endsWith("/returns/rma_1/process")) {
      orderStatus = "refunded";
      return Response.json({ return_id: "rma_1", order_id: "ord_p9", status: "completed" }, { status: 200 });
    }
    return Response.json({ order_id: "ord_p9", status: orderStatus }, { status: 200 });
  };

  try {
    // 1. Encoded traversal in store slug is rejected with 400 BEFORE touching origin!
    const bad = await worker.fetch(
      new Request("https://edge.test/api/v1/stores/..%2fsecret/cart"),
      env
    );
    assert.equal(bad.status, 400);
    assert.equal(originCalls, 0);

    // 2. Warm cart cache -> revalidate drift purges L1 + KV immediately!
    const gHdr = { "x-guest-token": "guest_p9_token" };
    await worker.fetch(new Request("https://edge.test/api/v1/stores/alpha/cart", { headers: gHdr }), env);
    assert.equal(kvMap.size, 1);

    const rev = await worker.fetch(
      new Request("https://edge.test/api/v1/stores/alpha/cart/revalidate", {
        method: "POST",
        headers: gHdr,
      }),
      env
    );
    assert.equal(rev.status, 200);
    assert.equal(rev.headers.get("x-meow96-edge-cache"), "REVALIDATE-PURGED");
    assert.equal(kvMap.size, 0);

    // 3. Warm order tracking D1 cache -> customer-cancel immediately purges D1 tracking row!
    const trackUrl = "https://edge.test/api/v1/stores/alpha/orders/ord_p9/tracking?order_token=tok_p9";
    await worker.fetch(new Request(trackUrl), env);
    const hit = await worker.fetch(new Request(trackUrl), env);
    assert.equal(hit.headers.get("x-meow96-edge-cache"), "HIT-D1-TRACKING");

    const cancel = await worker.fetch(
      new Request("https://edge.test/api/v1/stores/alpha/orders/ord_p9/customer-cancel", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ order_token: "tok_p9" }),
      }),
      env
    );
    assert.equal(cancel.status, 200);

    const afterCancel = await worker.fetch(new Request(trackUrl), env);
    assert.equal((await afterCancel.json()).status, "cancelled");

    // 4. Pass 12: POST /returns/:id/process also immediately purges D1 order_tracking_cache!
    const rmaProc = await worker.fetch(
      new Request("https://edge.test/api/v1/stores/alpha/returns/rma_1/process", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ resolution: "receive_and_refund" }),
      }),
      env
    );
    assert.equal(rmaProc.status, 200);
    const afterRma = await worker.fetch(new Request(trackUrl), env);
    assert.equal((await afterRma.json()).status, "refunded");
  } finally {
    globalThis.fetch = origFetch;
    db.close();
  }
});

test("Pass 29 edge security: JWT prefix collision immunity & tenant-scoped D1 tracking + dispute purge", async () => {
  const db = new DatabaseSync(":memory:");
  for (const file of fs.readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort()) {
    db.exec(fs.readFileSync(path.join(migrationsDir, file), "utf8"));
  }
  const d1 = {
    prepare(sql) {
      let bindings = [];
      return {
        bind(...vals) {
          bindings = vals;
          return this;
        },
        async first() {
          return db.prepare(sql).get(...bindings) ?? null;
        },
        async run() {
          db.prepare(sql).run(...bindings);
          return { success: true };
        },
      };
    },
  };
  const kvMap = new Map();
  const env = {
    DB: d1,
    CART_CACHE: {
      async get(k) {
        return kvMap.get(k) ?? null;
      },
      async put(k, v) {
        kvMap.set(k, v);
      },
      async delete(k) {
        kvMap.delete(k);
      },
    },
    ORIGIN_URL: "https://origin.internal",
  };

  // Two distinct JWTs sharing the exact same 36-char header prefix (`eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9`).
  const jwtBuyerA = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJidXllcl9BIn0.sigA";
  const jwtBuyerB = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJidXllcl9CIn0.sigB";

  let alphaStatus = "confirmed";
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const req = input instanceof Request ? input : new Request(input);
    const u = new URL(req.url);
    if (u.pathname === "/api/v1/stores/alpha/cart") {
      const auth = req.headers.get("authorization") || "";
      const owner = auth.includes("sigA") ? "buyer_A" : "buyer_B";
      return Response.json({ cart_id: `crt_${owner}`, owner, version: 1, items: [] }, { status: 200 });
    }
    if (u.pathname.endsWith("/dispute")) {
      alphaStatus = "disputed";
      return Response.json({ order_id: "ord_shared", status: "disputed" }, { status: 200 });
    }
    if (u.pathname.includes("/stores/alpha/orders/ord_shared/tracking")) {
      return Response.json({ tenant: "alpha", order_id: "ord_shared", status: alphaStatus }, { status: 200 });
    }
    if (u.pathname.includes("/stores/beta/orders/ord_shared/tracking")) {
      return Response.json({ tenant: "beta", order_id: "ord_shared", status: "confirmed" }, { status: 200 });
    }
    return Response.json({ ok: true }, { status: 200 });
  };

  try {
    // 1. Buyer A & Buyer B with identical JWT 24-char prefix MUST NOT collide in edge cart cache!
    const rA = await worker.fetch(
      new Request("https://edge.test/api/v1/stores/alpha/cart", {
        headers: { authorization: `Bearer ${jwtBuyerA}` },
      }),
      env
    );
    const rB = await worker.fetch(
      new Request("https://edge.test/api/v1/stores/alpha/cart", {
        headers: { authorization: `Bearer ${jwtBuyerB}` },
      }),
      env
    );
    assert.equal((await rA.json()).owner, "buyer_A");
    assert.equal((await rB.json()).owner, "buyer_B");
    assert.equal(kvMap.size, 2, "distinct JWTs must produce distinct hashed edge cache keys");

    // 2. Tenant-scoped D1 tracking cache: alpha & beta store rows under actual slug, not hardcoded 'edge'.
    const alphaTrack = "https://edge.test/api/v1/stores/alpha/orders/ord_shared/tracking?order_token=tok_same";
    const betaTrack = "https://edge.test/api/v1/stores/beta/orders/ord_shared/tracking?order_token=tok_same";
    assert.equal((await (await worker.fetch(new Request(alphaTrack), env)).json()).tenant, "alpha");
    assert.equal((await (await worker.fetch(new Request(betaTrack), env)).json()).tenant, "beta");

    // Dispute on alpha purges ONLY alpha's tracking row, leaving beta's cached D1 hit intact.
    const disp = await worker.fetch(
      new Request("https://edge.test/api/v1/stores/alpha/orders/ord_shared/dispute", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ reason: "fraud" }),
      }),
      env
    );
    assert.equal(disp.status, 200);

    const alphaAfter = await worker.fetch(new Request(alphaTrack), env);
    assert.equal((await alphaAfter.json()).status, "disputed");
    const betaHit = await worker.fetch(new Request(betaTrack), env);
    assert.equal(betaHit.headers.get("x-meow96-edge-cache"), "HIT-D1-TRACKING");

    // 3. Pass 42: Edge availability L1 read-through cache & immediate purge on PUT /inventory.
    let availCalls = 0;
    const prevFetch = globalThis.fetch;
    globalThis.fetch = async (input) => {
      const req = input instanceof Request ? input : new Request(input);
      const u = new URL(req.url);
      if (u.pathname === "/api/v1/stores/alpha/products/prod_1/availability") {
        availCalls += 1;
        return Response.json({ product_id: "prod_1", available_qty: availCalls === 1 ? 5 : 2 }, { status: 200 });
      }
      if (u.pathname === "/api/v1/stores/alpha/inventory") {
        return Response.json({ ok: true }, { status: 200 });
      }
      return prevFetch(input);
    };
    const availUrl = "https://edge.test/api/v1/stores/alpha/products/prod_1/availability";
    const av1 = await worker.fetch(new Request(availUrl), env);
    assert.equal((await av1.json()).available_qty, 5);
    const av2 = await worker.fetch(new Request(availUrl), env);
    assert.equal(av2.headers.get("x-meow96-edge-cache"), "HIT-EDGE-AVAIL");
    assert.equal(availCalls, 1);

    await worker.fetch(
      new Request("https://edge.test/api/v1/stores/alpha/inventory", { method: "PUT", body: "{}" }),
      env
    );
    const av3 = await worker.fetch(new Request(availUrl), env);
    assert.equal((await av3.json()).available_qty, 2);
    assert.equal(availCalls, 2);

    // 4. Pass 45: Edge product detail L1 cache (HIT-EDGE-PRODUCT) & immediate purge on price-books PUT.
    let prodCalls = 0;
    const prevFetch2 = globalThis.fetch;
    globalThis.fetch = async (input) => {
      const req = input instanceof Request ? input : new Request(input);
      const u = new URL(req.url);
      if (u.pathname === "/api/v1/stores/alpha/products/prod_99") {
        prodCalls += 1;
        return Response.json({ product_id: "prod_99", version: prodCalls }, { status: 200 });
      }
      if (u.pathname === "/api/v1/stores/alpha/products/prod_99/price-books") {
        return Response.json({ ok: true }, { status: 200 });
      }
      return prevFetch2(input);
    };
    const prodUrl = "https://edge.test/api/v1/stores/alpha/products/prod_99";
    assert.equal((await (await worker.fetch(new Request(prodUrl), env)).json()).version, 1);
    const pHit = await worker.fetch(new Request(prodUrl), env);
    assert.equal(pHit.headers.get("x-meow96-edge-cache"), "HIT-EDGE-PRODUCT");
    assert.equal(prodCalls, 1);

    await worker.fetch(
      new Request("https://edge.test/api/v1/stores/alpha/products/prod_99/price-books", {
        method: "PUT",
        body: "{}",
      }),
      env
    );
    assert.equal((await (await worker.fetch(new Request(prodUrl), env)).json()).version, 2);
    assert.equal(prodCalls, 2);

    // 5. Deep Edge Hardening: canonicalizeEdgePath blocks //, /./, /../, and %xx bypasses on legacy CMS payment routes
    for (const bypassUrl of [
      "https://edge.test//v1/cms/sites/alpha/ops/cart/checkout",
      "https://edge.test/v1/cms/sites/alpha/%6fps/cart/checkout",
      "https://edge.test/v1/cms/sites/alpha/./ops/payments/stripe/intent",
      "https://edge.test/v1/cms/sites/alpha/a/../creator/tip",
    ]) {
      const blocked = await worker.fetch(new Request(bypassUrl, { method: "POST" }), env);
      assert.equal(blocked.status, 503, `bypass URL must be blocked with 503: ${bypassUrl}`);
      assert.equal(blocked.headers.get("x-frame-options"), "DENY");
      assert.ok(blocked.headers.get("strict-transport-security"));
      assert.ok(blocked.headers.get("permissions-policy"));
    }

    // 6. Pass 7 Edge Hardening:
    //    (a) Public ingress strips spoofed `x-internal-secret` and forwards canonicalized path
    //    (b) `//api/v1/stores/...` or `/%72edeem` cannot bypass edge rate limits or cache purges
    //    (c) BreakwaterExposureDO rejects Infinity/NaN budgets and invalid currency codes (400)
    let seenInternalSecret = null;
    let seenPath = null;
    const prevFetch3 = globalThis.fetch;
    globalThis.fetch = async (input) => {
      const req = input instanceof Request ? input : new Request(input);
      seenInternalSecret = req.headers.get("x-internal-secret");
      seenPath = new URL(req.url).pathname;
      return Response.json({ ok: true }, { status: 200 });
    };
    const spoofResp = await worker.fetch(
      new Request("https://edge.test//api/v1/stores/alpha/gift-cards/%72edeem", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-internal-secret": "attacker_guess_123",
        },
        body: JSON.stringify({ code: "GC-TEST" }),
      }),
      env
    );
    assert.equal(spoofResp.status, 200);
    assert.equal(seenInternalSecret, null, "public worker ingress MUST strip x-internal-secret");
    assert.equal(
      seenPath,
      "/api/v1/stores/alpha/gift-cards/redeem",
      "worker MUST forward canonicalized pathname to origin"
    );
    const apiTraversal = await worker.fetch(
      new Request("https://edge.test/api/v1/stores/alpha/a/%252e%252e/gift-cards/redeem", {
        method: "POST",
      }),
      env
    );
    assert.equal(apiTraversal.status, 400, "API path traversal MUST be rejected with 400");
    globalThis.fetch = prevFetch3;

    const bwState = { storage: makeSqlStorage(db) };
    const bwDo = new BreakwaterExposureDO(bwState);
    assert.throws(
      () =>
        bwDo.configureBudget({
          globalLiveEnabled: true,
          globalSuspended: false,
          approvedCurrency: "USD",
          globalBudgetMinor: Number.POSITIVE_INFINITY,
          maxOrderMinor: 1000,
          expiresAtMs: Date.now() + 60_000,
        }),
      /invalid_budget_limits/
    );
    const badCfgResp = await bwDo.fetch(
      new Request("https://do.internal/breakwater/config", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          globalLiveEnabled: true,
          globalSuspended: false,
          approvedCurrency: "INVALID",
          globalBudgetMinor: 1000,
          maxOrderMinor: 1000,
          expiresAtMs: Date.now() + 60_000,
        }),
      })
    );
    assert.equal(badCfgResp.status, 400, "invalid currency config MUST return 400 Bad Request");
  } finally {
    globalThis.fetch = origFetch;
    db.close();
  }
});

test("REAP Edge Hardening: single DO hop on checkout, fail-open DO resilience, cart epoch guard, 304, 413, and O(1) DO state", async () => {
  // 1. Single DO rate-limit RPC hop on POST /checkout (eliminated double-hop) + Content-Length 413 guard
  let doRpcCalls = 0;
  const mockDoNs = {
    idFromName: (name) => name,
    get: () => ({
      fetch: async () => {
        doRpcCalls += 1;
        return Response.json({ allowed: true, count: 1, retryAfterSecs: 0 }, { status: 200 });
      },
    }),
  };
  let originCalls = 0;
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const req = input instanceof Request ? input : new Request(input);
    const u = new URL(req.url);
    originCalls += 1;
    if (u.pathname.endsWith("/products/prod_q")) {
      return Response.json({ product_id: "prod_q", market: u.searchParams.get("market") || "default" }, { status: 200 });
    }
    return Response.json({ order_id: "ord_single_hop", status: "confirmed" }, { status: 200 });
  };

  try {
    const env = { ORIGIN_URL: "https://origin.internal", COORDINATION_DO: mockDoNs };

    // POST /checkout with bearer/guest owner must trigger STRICTLY 1 DO rate-limit hop!
    const chk = await worker.fetch(
      new Request("https://edge.test/api/v1/stores/alpha/checkout", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-guest-token": "guest_single_hop",
        },
        body: JSON.stringify({ idempotency_key: "ik_1" }),
      }),
      env
    );
    assert.equal(chk.status, 200);
    assert.equal(doRpcCalls, 1, "POST /checkout must execute strictly 1 DO rate-limit RPC hop, never 2");

    // Oversized Content-Length fails closed with 413 BEFORE touching origin!
    const prevOrigin = originCalls;
    const huge = await worker.fetch(
      new Request("https://edge.test/api/v1/stores/alpha/products", {
        method: "POST",
        headers: { "content-length": String(5 * 1024 * 1024) },
        body: "{}",
      }),
      env
    );
    assert.equal(huge.status, 413);
    assert.equal(originCalls, prevOrigin);

    // Product L1 isolates distinct query strings (?market=US vs ?market=EU).
    const us = await worker.fetch(new Request("https://edge.test/api/v1/stores/alpha/products/prod_q?market=US"), env);
    const eu = await worker.fetch(new Request("https://edge.test/api/v1/stores/alpha/products/prod_q?market=EU"), env);
    assert.equal((await us.json()).market, "US");
    assert.equal((await eu.json()).market, "EU");

    // DO outage fails open cleanly instead of crashing Worker with 500.
    const brokenDoEnv = {
      ORIGIN_URL: "https://origin.internal",
      COORDINATION_DO: {
        idFromName: (n) => n,
        get: () => ({
          fetch: async () => {
            throw new Error("DO transient unavailable");
          },
        }),
      },
    };
    const okDuringOutage = await worker.fetch(
      new Request("https://edge.test/api/v1/stores/alpha/checkout", {
        method: "POST",
        headers: { "content-type": "application/json", "x-guest-token": "guest_outage" },
        body: "{}",
      }),
      brokenDoEnv
    );
    assert.equal(okDuringOutage.status, 200);
  } finally {
    globalThis.fetch = origFetch;
  }

  // 2. EdgeCartAccelerator epoch anti-resurrection barrier + If-None-Match 304
  const acc = new EdgeCartAccelerator();
  const kv = new Map();
  const cartEnv = {
    CART_CACHE: {
      async get(k) {
        return kv.get(k) ?? null;
      },
      async put(k, v) {
        kv.set(k, v);
      },
      async delete(k) {
        kv.delete(k);
      },
    },
  };
  let releaseStaleGet;
  let signalGetStarted;
  const getStarted = new Promise((r) => (signalGetStarted = r));
  const staleGate = new Promise((r) => (releaseStaleGet = r));

  const slowGet = acc.handleCartRead(cartEnv, "alpha", "guest:epoch", async () => {
    signalGetStarted();
    await staleGate;
    return new Response(JSON.stringify({ version: 1, items: [] }), {
      status: 200,
      headers: { etag: 'W/"v1"' },
    });
  });
  await getStarted;

  // Mutation runs and writes version 2 while slow GET (version 1) is still in flight.
  const mutResp = await acc.handleCartMutationOrCheckout(
    cartEnv,
    "alpha",
    "guest:epoch",
    false,
    async () =>
      new Response(JSON.stringify({ version: 2, items: [{ id: "p1" }] }), {
        status: 200,
        headers: { etag: 'W/"v2"' },
      })
  );
  assert.equal(mutResp.status, 200);

  // Now release the stale v1 GET — epoch guard MUST block it from overwriting v2 in L1 or KV!
  releaseStaleGet();
  await slowGet;

  const afterRead = await acc.handleCartRead(cartEnv, "alpha", "guest:epoch", async () => {
    throw new Error("should hit L1 with v2");
  });
  assert.equal(afterRead.headers.get("x-meow96-edge-cache"), "HIT-L1");
  assert.equal((await afterRead.json()).version, 2, "stale GET must never resurrect v1 over v2");

  const notMod = await acc.handleCartRead(
    cartEnv,
    "alpha",
    "guest:epoch",
    async () => {
      throw new Error("should short-circuit 304 from L1");
    },
    undefined,
    undefined,
    'W/"v2"'
  );
  assert.equal(notMod.status, 304);
  assert.equal(notMod.headers.get("x-meow96-edge-cache"), "HIT-L1-304");

  // 3. CommerceCoordinationDO hibernation alarm preservation + O(1) rlRowCount + malformed JSON 400
  const db = new DatabaseSync(":memory:");
  const storage = makeSqlStorage(db);
  await storage.setAlarm(Date.now() + 30_000);
  const coord = new CommerceCoordinationDO({ storage });
  const rl1 = await coord.checkRateLimit("ip:1", 5, 60_000);
  assert.equal(rl1.allowed, true);
  assert.equal(coord.getStats().setAlarmCalls, 0, "must preserve pre-existing alarm on hibernation wake");
  assert.equal(coord.getStats().rlRowCount, 1);
  const badJson = await coord.fetch(
    new Request("https://do.internal/ratelimit", { method: "POST", body: "{not_json" })
  );
  assert.equal(badJson.status, 400);

  // 4. BreakwaterExposureDO O(1) cached balance stays exact across reserve -> stop -> re-enable
  const bwDb = new DatabaseSync(":memory:");
  const bw = new BreakwaterExposureDO({ storage: makeSqlStorage(bwDb) });
  const now = 50_000;
  bw.configureBudget({
    globalLiveEnabled: true,
    globalSuspended: false,
    approvedCurrency: "USD",
    globalBudgetMinor: 3_000,
    maxOrderMinor: 1_500,
    expiresAtMs: now + 60_000,
  });
  assert.equal(bw.reserveExposure({ operationKey: "op_a", tenantId: "t1", amountMinor: 1_500, currency: "USD", nowMs: now }).admitted, true);
  assert.equal(bw.getStatus(now).consumedMinor, 1_500);
  const stopped = bw.suspendGlobal();
  assert.equal(stopped.revokedPreDispatch, 1);
  assert.equal(bw.getStatus(now).consumedMinor, 0, "O(1) cached consumed balance must release revoked pre-dispatch funds");

  // 5. Decoded `#`/`?` URL-smuggling must fail closed with 400 before Breakwater & checkout routes
  let smuggledOriginCalls = 0;
  const origFetch2 = globalThis.fetch;
  globalThis.fetch = async () => {
    smuggledOriginCalls += 1;
    return Response.json({ leaked: true }, { status: 200 });
  };
  try {
    const smuggleEnv = { ORIGIN_URL: "https://origin.internal" };
    for (const smugglePath of [
      "/v1/cms/sites/demo/ops/cart/checkout%23",
      "/v1/cms/sites/demo/creator/tip%3F",
      "/api/v1/stores/demo/checkout%23",
      "/api/v1/stores/demo/checkout%3f",
    ]) {
      const resp = await worker.fetch(
        new Request(`https://edge.test${smugglePath}`, { method: "POST" }),
        smuggleEnv
      );
      assert.equal(resp.status, 400, `smuggled path must fail closed 400: ${smugglePath}`);
    }
    assert.equal(smuggledOriginCalls, 0, "smuggled paths must never reach origin");
  } finally {
    globalThis.fetch = origFetch2;
  }

  // 6. 2-Tier L1 + PoP Cache API (`caches.default`) read-through, auth bypass, and mutation purge
  const popStore = new Map();
  const origCaches = Object.getOwnPropertyDescriptor(globalThis, "caches");
  Object.defineProperty(globalThis, "caches", {
    configurable: true,
    value: {
      default: {
        async match(key) {
          const hit = popStore.get(String(key));
          return hit ? hit.clone() : undefined;
        },
        async put(key, resp) {
          popStore.set(String(key), resp.clone());
        },
        async delete(key) {
          return popStore.delete(String(key));
        },
      },
    },
  });
  let prodOriginCalls = 0;
  const origFetch3 = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const req = input instanceof Request ? input : new Request(input);
    prodOriginCalls += 1;
    return Response.json({ id: "prod_pop", call: prodOriginCalls, auth: req.headers.has("authorization") }, { status: 200 });
  };
  try {
    const popEnv = { ORIGIN_URL: "https://origin.internal" };
    const waitPromises = [];
    const ctx = { waitUntil: (p) => waitPromises.push(p) };
    const prodUrl = "https://edge.test/api/v1/stores/popstore/products/prod_pop";

    // Cold miss -> origin + populates L1 & PoP cache
    const p1 = await worker.fetch(new Request(prodUrl), popEnv, ctx);
    await Promise.all(waitPromises.splice(0));
    assert.equal(p1.headers.get("x-meow96-edge-cache"), "MISS");
    assert.equal(prodOriginCalls, 1);
    assert.equal(popStore.size, 1, "PoP caches.default must be populated on public product read");

    // Authenticated request MUST bypass both L1 and PoP caches (no cross-role/segment leakage)
    const pAuth = await worker.fetch(
      new Request(prodUrl, { headers: { authorization: "Bearer secret_tok" } }),
      popEnv,
      ctx
    );
    assert.equal((await pAuth.json()).auth, true);
    assert.equal(prodOriginCalls, 2);

    // Product mutation purges BOTH L1 and PoP caches.default synchronously before returning
    const mut = await worker.fetch(
      new Request("https://edge.test/api/v1/stores/popstore/products", { method: "POST", body: "{}" }),
      popEnv,
      ctx
    );
    assert.equal(mut.status, 200);
    assert.equal(popStore.size, 0, "successful product mutation must purge PoP caches.default synchronously");

    // Availability PoP read + customer-cancel restock MUST purge availability PoP cache synchronously
    const availUrl = "https://edge.test/api/v1/stores/popstore/products/prod_pop/availability";
    const a1 = await worker.fetch(new Request(availUrl), popEnv);
    assert.equal(a1.status, 200);
    assert.equal(popStore.size, 1, "availability PoP cache must be populated");
    const cancel = await worker.fetch(
      new Request("https://edge.test/api/v1/stores/popstore/orders/ord_9/customer-cancel", {
        method: "POST",
        body: "{}",
      }),
      popEnv
    );
    assert.equal(cancel.status, 200);
    assert.equal(popStore.size, 0, "customer-cancel must purge availability PoP cache synchronously");
  } finally {
    globalThis.fetch = origFetch3;
    if (origCaches) {
      Object.defineProperty(globalThis, "caches", origCaches);
    } else {
      delete globalThis.caches;
    }
  }

  db.close();
  bwDb.close();
});
