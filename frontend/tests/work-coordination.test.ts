// [LAYER: UI]
import test from "node:test";
import assert from "node:assert/strict";
import { apiFetch, ApiError } from "../src/api/http.ts";
import {
  clearClientSingleFlightsForTests,
  computeJitteredBackoffMs,
  generateIdempotencyKey,
  shouldRetryTransientFailure,
  withClientSingleFlight,
} from "../src/api/work-coordination.ts";
import {
  clearStoreCartCache,
  updateStoreCartItemQuantity,
} from "../src/api/storefront-cart.ts";
import { uploadMediaRaw } from "../src/api/media.ts";

test("shouldRetryTransientFailure enforces ExternalMutating no-blind-retry invariant", () => {
  assert.equal(shouldRetryTransientFailure(503, "read_only", false), true);
  assert.equal(shouldRetryTransientFailure(429, "read_only", false), true);
  assert.equal(shouldRetryTransientFailure(500, "read_only", false), false);

  assert.equal(shouldRetryTransientFailure(503, "idempotent", false), false);
  assert.equal(shouldRetryTransientFailure(503, "idempotent", true), true);
  assert.equal(shouldRetryTransientFailure(504, "idempotent", true), true);

  // Hard invariant: external_mutating MUST NEVER blindly retry even with an Idempotency-Key.
  assert.equal(shouldRetryTransientFailure(429, "external_mutating", true), false);
  assert.equal(shouldRetryTransientFailure(502, "external_mutating", true), false);
  assert.equal(shouldRetryTransientFailure(503, "external_mutating", true), false);
  assert.equal(shouldRetryTransientFailure(504, "external_mutating", true), false);
});

test("generateIdempotencyKey and computeJitteredBackoffMs produce bounded safe outputs", () => {
  const k1 = generateIdempotencyKey("checkout", "acme store/1");
  const k2 = generateIdempotencyKey("checkout", "acme store/1");
  assert.notEqual(k1, k2);
  assert.ok(k1.length <= 96);
  assert.match(k1, /^[a-zA-Z0-9._:-]+$/);

  const d1 = computeJitteredBackoffMs(0, 2, 120);
  assert.equal(d1, 2120);
  const dCapped = computeJitteredBackoffMs(5, 60, 5000);
  assert.equal(dCapped, 13000);
});

test("withClientSingleFlight coalesces concurrent duplicate actions into 1 execution", async () => {
  clearClientSingleFlightsForTests();
  let calls = 0;
  const loader = async () => {
    calls += 1;
    await new Promise((r) => setTimeout(r, 15));
    return { ok: true, calls };
  };
  const results = await Promise.all(
    Array.from({ length: 8 }, () => withClientSingleFlight("cart-rm:acme:prod1", loader)),
  );
  assert.equal(calls, 1);
  assert.equal(results.length, 8);
  assert.equal(results[7].calls, 1);

  // Once settled, a subsequent call executes fresh.
  const next = await withClientSingleFlight("cart-rm:acme:prod1", loader);
  assert.equal(next.calls, 2);
});

test("apiFetch retries idempotent POST with Idempotency-Key on 503 but never retries external_mutating on 504", async () => {
  const originalFetch = globalThis.fetch;
  try {
    let idempotentCalls = 0;
    const seenKeys: string[] = [];
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      idempotentCalls += 1;
      const hdrs = (init?.headers ?? {}) as Record<string, string>;
      seenKeys.push(hdrs["Idempotency-Key"] ?? "");
      if (idempotentCalls === 1) {
        return new Response(JSON.stringify({ error: "busy" }), {
          status: 503,
          headers: { "content-type": "application/json", "retry-after": "0" },
        });
      }
      return new Response(JSON.stringify({ ok: true, attempt: idempotentCalls }), {
        status: 200,
        headers: {
          "content-type": "application/json",
          "x-galxai-work-status": "verified",
        },
      });
    }) as typeof fetch;

    const okRes = await apiFetch<{ ok: boolean; attempt: number }>("/v1/test/idempotent", {
      method: "POST",
      requireAuth: false,
      idempotencyKey: "idem-retry-proof-1",
      sideEffectClass: "idempotent",
      body: JSON.stringify({ x: 1 }),
    });
    assert.equal(okRes.ok, true);
    assert.equal(idempotentCalls, 2);
    assert.deepEqual(seenKeys, ["idem-retry-proof-1", "idem-retry-proof-1"]);

    let mutatingCalls = 0;
    globalThis.fetch = (async () => {
      mutatingCalls += 1;
      return new Response(
        JSON.stringify({
          error: { code: "work_uncertain_reconcile_required", message: "uncertain timeout" },
        }),
        {
          status: 504,
          headers: {
            "content-type": "application/json",
            "x-galxai-work-status": "uncertain_reconcile_required",
          },
        },
      );
    }) as typeof fetch;

    await assert.rejects(
      () =>
        apiFetch("/v1/test/checkout", {
          method: "POST",
          requireAuth: false,
          idempotencyKey: "idem-checkout-1",
          sideEffectClass: "external_mutating",
          body: JSON.stringify({ amount: 999 }),
        }),
      (err: unknown) => err instanceof ApiError && err.status === 504,
    );
    assert.equal(mutatingCalls, 1, "external_mutating must NEVER blindly retry on 504");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("updateStoreCartItemQuantity transparently self-heals a 409 Conflict using fresh cart version", async () => {
  const originalFetch = globalThis.fetch;
  clearStoreCartCache("acme");
  try {
    const calls: Array<{ method: string; url: string; ifMatch?: string; idem?: string }> = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = (init?.method ?? "GET").toUpperCase();
      const hdrs = (init?.headers ?? {}) as Record<string, string>;
      calls.push({
        method,
        url,
        ifMatch: hdrs["If-Match"],
        idem: hdrs["Idempotency-Key"],
      });
      if (method === "PATCH" && hdrs["If-Match"] === "1") {
        return new Response(JSON.stringify({ error: "version_conflict" }), {
          status: 409,
          headers: { "content-type": "application/json" },
        });
      }
      if (method === "GET") {
        return new Response(
          JSON.stringify({
            cart_id: "c_1",
            version: 2,
            items: [{ product_id: "p1", quantity: 1, unit_price_cents: 500, line_total_cents: 500 }],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({
          cart_id: "c_1",
          version: 3,
          items: [{ product_id: "p1", quantity: 4, unit_price_cents: 500, line_total_cents: 2000 }],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }) as typeof fetch;

    const cart = await updateStoreCartItemQuantity("acme", "p1", 4, null, 1);
    assert.equal(cart.version, 3);
    assert.equal(cart.items[0].quantity, 4);
    assert.equal(calls.length, 3);
    assert.equal(calls[0].method, "PATCH");
    assert.equal(calls[0].ifMatch, "1");
    assert.equal(calls[1].method, "GET");
    assert.equal(calls[2].method, "PATCH");
    assert.equal(calls[2].ifMatch, "2");
    assert.ok(calls[0].idem && calls[2].idem && calls[0].idem !== calls[2].idem);
  } finally {
    globalThis.fetch = originalFetch;
    clearStoreCartCache("acme");
  }
});

test("uploadMediaRaw sends Idempotency-Key + stream=1 and parses staged SSE upload progress", async () => {
  const originalFetch = globalThis.fetch;
  try {
    let capturedUrl = "";
    let capturedIdem = "";
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      capturedUrl = String(input);
      const hdrs = (init?.headers ?? {}) as Record<string, string>;
      capturedIdem = hdrs["Idempotency-Key"] ?? "";
      const encoder = new TextEncoder();
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              'event: stage\ndata: {"stage":"transcoding","detail":"encoding preview"}\n\n' +
                'event: done\ndata: {"record":{"mediaId":"med_1","title":"Track 1","kind":"audio"}}\n\n',
            ),
          );
          controller.close();
        },
      });
      return new Response(body, {
        status: 200,
        headers: { "content-type": "text/event-stream; charset=utf-8" },
      });
    }) as typeof fetch;

    const stages: string[] = [];
    const file = new File([new Uint8Array([1, 2, 3, 4])], "demo.mp3", { type: "audio/mpeg" });
    const rec = await uploadMediaRaw("acme", file, {
      idempotencyKey: "media-idem-1",
      onStage: (s) => stages.push(s.stage),
    });
    assert.equal(rec.mediaId, "med_1");
    assert.ok(capturedUrl.includes("stream=1"));
    assert.equal(capturedIdem, "media-idem-1");
    assert.deepEqual(stages, ["transcoding"]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
