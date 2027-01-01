// [LAYER: UI]
import assert from "node:assert/strict";
import test from "node:test";
import {
  authorizeOperatorTask,
  buildZenithPath,
  createExperiment,
  createMarketingWorkflow,
  evaluateExperiment,
  formatExperimentVerdict,
  formatReceiptSummary,
  getOperatorTask,
  getZenithTelemetry,
  listExperiments,
  listMarketingWorkflows,
  listOperatorTasks,
  remediateSeo,
  runSeoAudit,
  submitOperatorTask,
  triggerMarketingWorkflow,
  updateMarketingConsent,
  ZENITH_SCHEMA_VERSION,
  type ExperimentStatEvaluation,
  type VerificationReceipt,
} from "../src/api/zenith-intel.ts";
import { ALL_CONSOLE_NAV_ITEMS } from "../src/lib/navigation.ts";
import { detectSurface, ROUTES } from "../src/lib/routes.ts";
import { saveConsolePortalToken } from "../src/lib/storage.ts";
import { canMutateZenithIntelligence } from "../src/lib/tenant-access.ts";

test("zenith route, surface detection, nav registration, and RBAC guard", () => {
  assert.equal(ROUTES.consoleZenith, "/console/zenith");
  assert.equal(detectSurface(ROUTES.consoleZenith), "console");
  assert.equal(ZENITH_SCHEMA_VERSION, "zenith.v1");

  const navEntry = ALL_CONSOLE_NAV_ITEMS.find((item) => item.to === ROUTES.consoleZenith);
  assert.ok(navEntry, "ROUTES.consoleZenith must be registered in CONSOLE_NAV_GROUPS");
  assert.ok(navEntry.keywords.includes("operator"));
  assert.ok(navEntry.keywords.includes("seo"));

  assert.equal(canMutateZenithIntelligence(null), false);
  assert.equal(
    canMutateZenithIntelligence({
      role_id: "auditor_readonly",
      permissions: ["accounts:read", "audit:read"],
    }),
    false,
  );
  assert.equal(
    canMutateZenithIntelligence({
      role_id: "tenant_owner",
      permissions: ["accounts:read", "accounts:write"],
    }),
    true,
  );
});

test("buildZenithPath encodes site slugs and normalizes subpaths", () => {
  assert.equal(
    buildZenithPath("my store", "/operator/tasks"),
    "/v1/cms/sites/my%20store/zenith/operator/tasks",
  );
  assert.equal(
    buildZenithPath("demo-shop", "telemetry"),
    "/v1/cms/sites/demo-shop/zenith/telemetry",
  );
});

test("formatReceiptSummary preserves prose-free verification status, epoch transition, and claim ceiling", () => {
  const verified: VerificationReceipt = {
    receipt_id: "rcpt_1",
    schema: "zenith.receipt/v1",
    action_id: "act_1",
    idempotency_key: "idem_1",
    replayed: false,
    verified_status: "verified",
    before_epoch: 12,
    after_epoch: 13,
    claim_ceiling: ["product_seo_metadata_published_and_read_back"],
    not_recorded: ["external_search_engine_indexing"],
    duration_ms: 9,
  };
  const s1 = formatReceiptSummary(verified);
  assert.equal(s1.tone, "success");
  assert.equal(s1.statusLabel, "Verified");
  assert.equal(s1.epochTransition, "epoch 12 → 13");
  assert.equal(s1.hasUnrecordedClaims, true);
  assert.equal(s1.claimCeilingCount, 1);
  assert.equal(s1.notRecordedCount, 1);

  const replayed = formatReceiptSummary({ ...verified, replayed: true });
  assert.equal(replayed.statusLabel, "Verified (Replayed)");

  const unverified = formatReceiptSummary({
    ...verified,
    verified_status: "unverified",
    not_recorded: ["external_inbox_delivery"],
  });
  assert.equal(unverified.tone, "warning");
  assert.equal(unverified.statusLabel, "Unverified");

  const failed = formatReceiptSummary({ ...verified, verified_status: "failed" });
  assert.equal(failed.tone, "destructive");
  assert.equal(failed.statusLabel, "Failed");
});

test("formatExperimentVerdict blocks winner claims on SRM, insufficient sample, or confounders", () => {
  const base: ExperimentStatEvaluation = {
    experiment_id: "exp_1",
    srm_chi_square: 0.12,
    srm_p_value: 0.72,
    srm_detected: false,
    z_score: 2.85,
    p_value: 0.0044,
    obrien_fleming_alpha: 0.01,
    sample_sufficient: true,
    statistically_significant: true,
    stopping_status: "stop_winner",
    winning_variant_id: "variant_b",
    relative_lift_pct: 14.2,
    confounders: [],
    variants: [],
  };

  const winner = formatExperimentVerdict(base);
  assert.equal(winner.tone, "success");
  assert.equal(winner.canClaimWinner, true);
  assert.match(winner.label, /variant_b/);

  const srm = formatExperimentVerdict({
    ...base,
    srm_detected: true,
    srm_chi_square: 18.4,
    srm_p_value: 0.0001,
    stopping_status: "srm_halted",
  });
  assert.equal(srm.tone, "destructive");
  assert.equal(srm.canClaimWinner, false);

  const smallSample = formatExperimentVerdict({
    ...base,
    sample_sufficient: false,
    stopping_status: "insufficient_sample",
  });
  assert.equal(smallSample.tone, "neutral");
  assert.equal(smallSample.canClaimWinner, false);

  const confounded = formatExperimentVerdict({
    ...base,
    confounders: ["marketing_workflow:wf_blast_1"],
  });
  assert.equal(confounded.tone, "warning");
  assert.equal(confounded.canClaimWinner, false);
});

test("zenith-intel API client routes all 14 endpoints with x-portal-token and exact methods", async () => {
  const calls: Array<{ url: string; method: string; body?: string; portalToken?: string | null }> = [];
  const origFetch = globalThis.fetch;
  const origStorage = globalThis.localStorage;

  const mem = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
      clear: () => mem.clear(),
    },
  });

  saveConsolePortalToken("demo-shop", "cadm_test_portal_token");

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const headers = new Headers(init?.headers);
    calls.push({
      url,
      method: (init?.method ?? "GET").toUpperCase(),
      body: typeof init?.body === "string" ? init.body : undefined,
      portalToken: headers.get("x-portal-token"),
    });
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;

  try {
    const opts = { requireAuth: false };
    await submitOperatorTask("demo-shop", { objective: "Audit SEO", posture: "Ask" }, opts);
    await authorizeOperatorTask("demo-shop", "task_1", { approve: true, idempotency_key: "k1" }, opts);
    await listOperatorTasks("demo-shop", opts);
    await getOperatorTask("demo-shop", "task_1", opts);
    await listExperiments("demo-shop", opts);
    await createExperiment(
      "demo-shop",
      { name: "CTA", hypothesis: "Shorter copy lifts checkout", target_resource_id: "prod_1" },
      opts,
    );
    await evaluateExperiment("demo-shop", "exp_1", opts);
    await listMarketingWorkflows("demo-shop", opts);
    await createMarketingWorkflow(
      "demo-shop",
      { name: "Cart", trigger_event: "cart_abandoned", segment: "vip", subject: "Hi", body_template: "Body" },
      opts,
    );
    await triggerMarketingWorkflow("demo-shop", "wf_1", { idempotency_key: "wf_k1" }, opts);
    await updateMarketingConsent("demo-shop", { customer_email: "a@b.com", status: "opted_out" }, opts);
    await runSeoAudit("demo-shop", opts);
    await remediateSeo(
      "demo-shop",
      { product_id: "prod_1", seo_title: "Title", seo_description: "Desc" },
      opts,
    );
    await getZenithTelemetry("demo-shop", opts);

    assert.equal(calls.length, 14);
    for (const c of calls) {
      assert.equal(c.portalToken, "cadm_test_portal_token");
    }
    assert.deepEqual(
      calls.map((c) => `${c.method} ${c.url}`),
      [
        "POST /v1/cms/sites/demo-shop/zenith/operator/tasks",
        "POST /v1/cms/sites/demo-shop/zenith/operator/tasks/task_1/authorize",
        "GET /v1/cms/sites/demo-shop/zenith/operator/tasks",
        "GET /v1/cms/sites/demo-shop/zenith/operator/tasks/task_1",
        "GET /v1/cms/sites/demo-shop/zenith/conversion/experiments",
        "POST /v1/cms/sites/demo-shop/zenith/conversion/experiments",
        "POST /v1/cms/sites/demo-shop/zenith/conversion/experiments/exp_1/evaluate",
        "GET /v1/cms/sites/demo-shop/zenith/marketing/workflows",
        "POST /v1/cms/sites/demo-shop/zenith/marketing/workflows",
        "POST /v1/cms/sites/demo-shop/zenith/marketing/workflows/wf_1/trigger",
        "PUT /v1/cms/sites/demo-shop/zenith/marketing/consent",
        "POST /v1/cms/sites/demo-shop/zenith/seo/audit",
        "POST /v1/cms/sites/demo-shop/zenith/seo/remediate",
        "GET /v1/cms/sites/demo-shop/zenith/telemetry",
      ],
    );
  } finally {
    globalThis.fetch = origFetch;
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: origStorage,
    });
  }
});
