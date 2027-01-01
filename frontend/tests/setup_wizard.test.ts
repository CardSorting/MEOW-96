// [LAYER: UI]
import test from "node:test";
import assert from "node:assert/strict";
import {
  fetchSetupStatus,
  initializeDeploymentApi,
  Meow96ApiClient,
  updateDeploymentModeApi,
} from "../src/api/meow96Client.ts";

test("WordPress-style setup API client fetches status, initializes deployment, and upgrades mode", async () => {
  const calls: Array<{ url: string; method: string; auth: string | null }> = [];
  const origFetch = globalThis.fetch;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    const method = init?.method ?? "GET";
    const headers = new Headers(init?.headers);
    calls.push({ url, method, auth: headers.get("authorization") });

    if (url.endsWith("/api/v1/setup/status")) {
      return Response.json({
        installed: false,
        mode: "single_tenant",
        mode_locked_by_env: false,
        setup_token_required: false,
        site_name: "MEOW96 Store",
        primary_tenant_id: null,
        primary_store_slug: null,
        tenant_count: 0,
        allow_additional_tenants: true,
        live_payments_default_budget_minor: 0,
        preflight: [],
        mode_disclosures: [
          {
            mode: "single_tenant",
            title: "Single-Tenant Storefront",
            recommended_for: "Solo store owners",
            payment_liability_summary: "Own store only",
            obligations: ["Merchant of Record for own store"],
            deployment_notes: ["Max 1 tenant"],
            required_acknowledgement_phrase: "I_ACCEPT_SINGLE_TENANT_OBLIGATIONS",
          },
        ],
      });
    }
    if (url.endsWith("/api/v1/setup/initialize")) {
      return Response.json(
        {
          installation: {
            installed: true,
            mode: "single_tenant",
            site_name: "Mikan Shop",
            primary_tenant_id: "ten_mikan_shop",
            primary_store_slug: "mikan-shop",
            admin_user_id: "admin",
            admin_email: "ops@mikan.example",
            obligations_acknowledged: true,
            acknowledgement_phrase: "I_ACCEPT_SINGLE_TENANT_OBLIGATIONS",
            acknowledged_at: "2026-12-30T00:00:00Z",
            installed_at: "2026-12-30T00:00:00Z",
            version: 1,
          },
          primary_tenant_id: "ten_mikan_shop",
          primary_store_slug: "mikan-shop",
          admin_bearer_token: "meow96_adm_demo",
          store_owner_bearer_token: "meow96_own_demo",
          next_steps: ["Save tokens"],
        },
        { status: 201 },
      );
    }
    if (url.endsWith("/api/v1/setup/mode")) {
      return Response.json({
        installed: true,
        mode: "multi_tenant",
        site_name: "Mikan Shop",
        primary_tenant_id: "ten_mikan_shop",
        primary_store_slug: "mikan-shop",
        admin_user_id: "admin",
        admin_email: "ops@mikan.example",
        obligations_acknowledged: true,
        acknowledgement_phrase: "I_ACCEPT_MULTI_TENANT_MARKETPLACE_OBLIGATIONS",
        acknowledged_at: "2026-12-30T00:00:00Z",
        installed_at: "2026-12-30T00:00:00Z",
        version: 2,
      });
    }
    return new Response("not found", { status: 404 });
  }) as typeof fetch;

  try {
    const status = await fetchSetupStatus("https://shop.test");
    assert.equal(status.installed, false);
    assert.equal(status.mode, "single_tenant");

    const receipt = await initializeDeploymentApi(
      {
        mode: "single_tenant",
        site_name: "Mikan Shop",
        primary_store_slug: "mikan-shop",
        primary_store_name: "Mikan Shop",
        admin_email: "ops@mikan.example",
        acknowledgement_phrase: "I_ACCEPT_SINGLE_TENANT_OBLIGATIONS",
      },
      "https://shop.test",
    );
    assert.equal(receipt.primary_store_slug, "mikan-shop");
    assert.equal(receipt.installation.installed, true);

    const upgraded = await updateDeploymentModeApi(
      receipt.admin_bearer_token,
      {
        mode: "multi_tenant",
        acknowledgement_phrase: "I_ACCEPT_MULTI_TENANT_MARKETPLACE_OBLIGATIONS",
        reason: "expand_to_marketplace",
      },
      "https://shop.test",
    );
    assert.equal(upgraded.mode, "multi_tenant");
    assert.equal(calls.length, 3);
    assert.equal(calls[2]?.auth, "Bearer meow96_adm_demo");

    const client = new Meow96ApiClient("mikan-shop", "guest-1", "https://shop.test");
    const clientStatus = await client.getSetupStatus();
    assert.equal(clientStatus.mode, "single_tenant");
  } finally {
    globalThis.fetch = origFetch;
  }
});
