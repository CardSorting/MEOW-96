// [LAYER: UI]
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { mapMarketingPlanToTier } from "../src/lib/onboarding.ts";

interface StripeSetupModule {
  runStripeSetup: (
    argv: string[],
    env: Record<string, string>,
  ) => Promise<{ exitCode: number; output: string }>;
}

async function loadStripeSetup(): Promise<StripeSetupModule> {
  const cliHref = new URL("../../bin/stripe-setup.mjs", import.meta.url).href;
  return (await import(cliHref)) as StripeSetupModule;
}

test("competitive 4-tier pricing ladder and comparison rows match monetization strategy", () => {
  const pricingPageSource = fs.readFileSync(
    new URL("../src/pages/pricing/PricingPage.tsx", import.meta.url),
    "utf8",
  );
  for (const tierId of ['id: "starter"', 'id: "global"', 'id: "growth"', 'id: "studio"', 'id: "enterprise"']) {
    assert.ok(pricingPageSource.includes(tierId), `Missing ${tierId} in PRICING_TIERS`);
  }
  for (const priceToken of [
    "monthlyUsd: 0",
    "monthlyUsd: 9",
    "monthlyUsd: 29",
    "monthlyUsd: 79",
    "monthlyUsd: 299",
    "annualMonthlyUsd: 7",
    "annualMonthlyUsd: 23",
    "annualMonthlyUsd: 63",
    "annualMonthlyUsd: 249",
    "2.0% direct fee",
    "1.0% direct fee",
    "0.5% direct fee",
    "0.0% direct fee",
  ]) {
    assert.ok(pricingPageSource.includes(priceToken), `Missing ${priceToken} in PricingPage.tsx`);
  }
  assert.match(pricingPageSource, /4\.5%/);
  assert.match(pricingPageSource, /Shopify/);

  assert.equal(mapMarketingPlanToTier("starter"), "free");
  assert.equal(mapMarketingPlanToTier("free"), "free");
  assert.equal(mapMarketingPlanToTier("global"), "global");
  assert.equal(mapMarketingPlanToTier("creator"), "global");
  assert.equal(mapMarketingPlanToTier("growth"), "standard");
  assert.equal(mapMarketingPlanToTier("standard"), "standard");
  assert.equal(mapMarketingPlanToTier("studio"), "pro");
  assert.equal(mapMarketingPlanToTier("pro"), "pro");
  assert.equal(mapMarketingPlanToTier("enterprise"), "standard");
});

test("bin/stripe-setup.mjs provisions products, prices, and webhooks idempotently and verifies mode parity", async () => {
  const { runStripeSetup } = await loadStripeSetup();
  const state = {
    products: [] as Array<{ id: string; active: boolean; metadata: Record<string, string> }>,
    prices: [] as Array<{
      id: string;
      active: boolean;
      product: string;
      unit_amount: number;
      currency: string;
      recurring: { interval: string };
    }>,
    webhooks: [] as Array<{ id: string; url: string; secret: string }>,
    portalConfigs: [] as Array<{
      id: string;
      is_default: boolean;
      metadata: Record<string, string>;
      features: Record<string, { enabled: boolean }>;
    }>,
    createdCounts: { products: 0, prices: 0, webhooks: 0, portalConfigs: 0 },
  };

  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const rawBody = Buffer.concat(chunks).toString("utf8");
      const form = new URLSearchParams(rawBody);
      const url = req.url ?? "";
      res.setHeader("Content-Type", "application/json");

      if (req.method === "GET" && url === "/v1/account") {
        res.end(JSON.stringify({ id: "acct_mock_live_1", charges_enabled: true }));
        return;
      }
      if (req.method === "GET" && url.startsWith("/v1/products")) {
        res.end(JSON.stringify({ data: state.products }));
        return;
      }
      if (req.method === "POST" && url === "/v1/products") {
        state.createdCounts.products += 1;
        const item = {
          id: `prod_mock_${state.createdCounts.products}`,
          active: true,
          metadata: { galx_plan_code: form.get("metadata[galx_plan_code]") ?? "" },
        };
        state.products.push(item);
        res.end(JSON.stringify(item));
        return;
      }
      if (req.method === "GET" && url.startsWith("/v1/prices")) {
        res.end(JSON.stringify({ data: state.prices }));
        return;
      }
      if (req.method === "POST" && url === "/v1/prices") {
        state.createdCounts.prices += 1;
        const item = {
          id: `price_mock_${state.createdCounts.prices}`,
          active: true,
          product: form.get("product") ?? "",
          unit_amount: Number(form.get("unit_amount") ?? "0"),
          currency: form.get("currency") ?? "usd",
          recurring: { interval: form.get("recurring[interval]") ?? "month" },
        };
        state.prices.push(item);
        res.end(JSON.stringify(item));
        return;
      }
      if (req.method === "GET" && url.startsWith("/v1/webhook_endpoints")) {
        res.end(JSON.stringify({ data: state.webhooks }));
        return;
      }
      if (req.method === "POST" && url === "/v1/webhook_endpoints") {
        state.createdCounts.webhooks += 1;
        const item = {
          id: `we_mock_${state.createdCounts.webhooks}`,
          url: form.get("url") ?? "",
          secret: `whsec_mock_${state.createdCounts.webhooks}`,
        };
        state.webhooks.push(item);
        res.end(JSON.stringify(item));
        return;
      }
      if (req.method === "POST" && url.startsWith("/v1/webhook_endpoints/")) {
        const id = url.split("/").pop() ?? "";
        const existing = state.webhooks.find((w) => w.id === id) ?? { id, url: "", secret: "" };
        res.end(JSON.stringify(existing));
        return;
      }
      if (req.method === "GET" && url.startsWith("/v1/billing_portal/configurations")) {
        res.end(JSON.stringify({ data: state.portalConfigs }));
        return;
      }
      if (req.method === "POST" && url === "/v1/billing_portal/configurations") {
        state.createdCounts.portalConfigs += 1;
        const item = {
          id: `bpc_mock_${state.createdCounts.portalConfigs}`,
          is_default: true,
          metadata: { galx_managed: form.get("metadata[galx_managed]") ?? "true" },
          features: {
            subscription_update: {
              enabled: form.get("features[subscription_update][enabled]") === "true",
            },
          },
        };
        state.portalConfigs.push(item);
        res.end(JSON.stringify(item));
        return;
      }
      if (req.method === "POST" && url.startsWith("/v1/billing_portal/configurations/")) {
        const id = url.split("/").pop() ?? "";
        const existing = state.portalConfigs.find((c) => c.id === id);
        if (existing) {
          existing.features.subscription_update.enabled =
            form.get("features[subscription_update][enabled]") === "true";
        }
        res.end(JSON.stringify(existing ?? { id }));
        return;
      }

      res.statusCode = 404;
      res.end(JSON.stringify({ error: { message: `Unexpected ${req.method} ${url}` } }));
    });
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === "object");
  const apiBase = `http://127.0.0.1:${addr.port}`;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "galx-stripe-cli-"));
  const envFile = path.join(tmpDir, ".env");

  try {
    await assert.rejects(
      runStripeSetup(["--verify", "--api-base", apiBase], {
        STRIPE_SECRET_KEY: "sk_live_mock",
        STRIPE_PUBLISHABLE_KEY: "pk_test_mismatch",
      }),
      /mismatch/i,
    );

    const first = await runStripeSetup(
      [
        "--provision",
        "--base-url",
        "https://shop.galx.example",
        "--write-env",
        envFile,
        "--api-base",
        apiBase,
      ],
      {
        STRIPE_SECRET_KEY: "sk_test_mock_key",
        STRIPE_PUBLISHABLE_KEY: "pk_test_mock_key",
      },
    );
    assert.equal(first.exitCode, 0);
    assert.equal(state.createdCounts.products, 4);
    assert.equal(state.createdCounts.prices, 8);
    assert.equal(state.createdCounts.webhooks, 2);
    assert.equal(state.createdCounts.portalConfigs, 1);

    const envText = fs.readFileSync(envFile, "utf8");
    assert.match(envText, /STRIPE_PRICE_GLOBAL_MONTHLY=price_mock_1/);
    assert.match(envText, /STRIPE_PRICE_GLOBAL_ANNUAL=price_mock_2/);
    assert.match(envText, /STRIPE_PRICE_GROWTH_MONTHLY=price_mock_3/);
    assert.match(envText, /STRIPE_PRICE_STUDIO_ANNUAL=price_mock_6/);
    assert.match(envText, /STRIPE_PRICE_ENTERPRISE_MONTHLY=price_mock_7/);
    assert.match(envText, /STRIPE_PRICE_ENTERPRISE_ANNUAL=price_mock_8/);
    assert.match(envText, /STRIPE_BILLING_PORTAL_CONFIG_ID=bpc_mock_1/);
    assert.match(envText, /STRIPE_WEBHOOK_SECRET=whsec_mock_1/);
    assert.match(envText, /STRIPE_CONNECT_WEBHOOK_SECRET=whsec_mock_2/);
    assert.match(envText, /GALXAI_REQUIRE_STRIPE_BILLING=1/);

    // Second run must reuse existing Stripe resources idempotently (0 new creations)
    const second = await runStripeSetup(
      ["--provision", "--base-url", "https://shop.galx.example", "--api-base", apiBase],
      {
        STRIPE_SECRET_KEY: "sk_test_mock_key",
        STRIPE_PUBLISHABLE_KEY: "pk_test_mock_key",
      },
    );
    assert.equal(second.exitCode, 0);
    assert.equal(state.createdCounts.products, 4);
    assert.equal(state.createdCounts.prices, 8);
    assert.equal(state.createdCounts.webhooks, 2);
    assert.equal(state.createdCounts.portalConfigs, 1);

    const verify = await runStripeSetup(["--verify", "--json", "--api-base", apiBase], {
      STRIPE_SECRET_KEY: "sk_test_mock_key",
      STRIPE_PUBLISHABLE_KEY: "pk_test_mock_key",
      STRIPE_PRICE_GLOBAL_MONTHLY: "price_mock_1",
      STRIPE_PRICE_GLOBAL_ANNUAL: "price_mock_2",
      STRIPE_PRICE_GROWTH_MONTHLY: "price_mock_3",
      STRIPE_PRICE_GROWTH_ANNUAL: "price_mock_4",
      STRIPE_PRICE_STUDIO_MONTHLY: "price_mock_5",
      STRIPE_PRICE_STUDIO_ANNUAL: "price_mock_6",
      STRIPE_PRICE_ENTERPRISE_MONTHLY: "price_mock_7",
      STRIPE_PRICE_ENTERPRISE_ANNUAL: "price_mock_8",
      STRIPE_BILLING_PORTAL_CONFIG_ID: "bpc_mock_1",
      STRIPE_WEBHOOK_SECRET: "whsec_mock_1",
      STRIPE_CONNECT_WEBHOOK_SECRET: "whsec_mock_2",
    });
    assert.equal(verify.exitCode, 0);
    const parsed = JSON.parse(verify.output) as {
      ok: boolean;
      account_id: string;
      webhook_endpoints_count: number;
      billing_portal_subscription_update_enabled: boolean;
    };
    assert.equal(parsed.ok, true);
    assert.equal(parsed.account_id, "acct_mock_live_1");
    assert.equal(parsed.webhook_endpoints_count, 2);
    assert.equal(parsed.billing_portal_subscription_update_enabled, true);

    const tiersCmd = await runStripeSetup(["--tiers", "--json"], {
      STRIPE_PRICE_GROWTH_MONTHLY: "price_mock_3",
    });
    assert.equal(tiersCmd.exitCode, 0);
    const tiersParsed = JSON.parse(tiersCmd.output) as { tiers: Array<{ tier: string }> };
    assert.deepEqual(
      tiersParsed.tiers.map((t) => t.tier),
      ["free", "global", "standard", "pro", "enterprise"],
    );

    const billingApiSource = fs.readFileSync(
      new URL("../src/api/billing.ts", import.meta.url),
      "utf8",
    );
    for (const sym of [
      "syncBillingCheckoutSession",
      "changeBillingSubscriptionPlan",
      "syncLiveBillingSubscription",
      "flow",
    ]) {
      assert.ok(billingApiSource.includes(sym), `Expected ${sym} in src/api/billing.ts`);
    }

    // Verify transparent marketplace fee schedule disclosures on pricing page & currency formatting
    const pricingPageSrc = fs.readFileSync(
      new URL("../src/pages/pricing/PricingPage.tsx", import.meta.url),
      "utf8",
    );
    assert.match(pricingPageSrc, /\$0\.15/);
    assert.match(pricingPageSrc, /4\.5%/);

    const { formatCents } = await import("../src/lib/format.ts");
    assert.equal(formatCents(1000, "USD", "en-US"), "$10.00");
    assert.equal(formatCents(1000, "JPY", "en-US"), "¥1,000");
    assert.match(formatCents(1500, "KWD", "en-US"), /1\.500/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("Stripe Connect helpers cover 40+ countries, stage mapping, humanized requirements, and checkout gating guidance", async () => {
  const {
    CONNECT_BUSINESS_TYPES,
    CONNECT_COUNTRIES,
    detectDefaultConnectCountry,
    humanizeStripeRequirement,
    resolveConnectPresentation,
    resolveConnectStage,
  } = await import("../src/lib/stripe-connect.ts");
  const { formatCheckoutErrorGuidance } = await import("../src/lib/checkout-storage.ts");

  assert.ok(CONNECT_COUNTRIES.length >= 40, `Expected 40+ countries, got ${CONNECT_COUNTRIES.length}`);
  for (const code of ["US", "CA", "GB", "DE", "JP", "SG", "AU", "BR", "AE", "IN"]) {
    assert.ok(CONNECT_COUNTRIES.some((c) => c.code === code), `Missing Connect country ${code}`);
  }
  assert.equal(CONNECT_BUSINESS_TYPES.length, 4);

  assert.equal(detectDefaultConnectCountry("JPY", "en-US"), "JP");
  assert.equal(detectDefaultConnectCountry("GBP", "en-US"), "GB");
  assert.equal(detectDefaultConnectCountry("EUR", "fr-FR"), "FR");
  assert.equal(detectDefaultConnectCountry("USD", "en-US"), "US");

  const bankReq = humanizeStripeRequirement("external_account");
  assert.match(bankReq.label, /bank/i);
  assert.match(bankReq.guidance, /routing|iban/i);

  const idReq = humanizeStripeRequirement("individual.verification.document");
  assert.match(idReq.label, /identity|id/i);

  assert.equal(resolveConnectStage(null), "not_connected");
  const actionReq = resolveConnectPresentation(
    {
      connected: true,
      account_id: "acct_123",
      charges_enabled: false,
      payouts_enabled: false,
      details_submitted: false,
      platform_fee_bps: 200,
      onboarding_stage: "action_required",
      requirements_currently_due: ["external_account"],
    },
    { require_connect_for_checkout: true },
  );
  assert.equal(actionReq.stage, "action_required");
  assert.equal(actionReq.stepIndex, 2);
  assert.equal(actionReq.keepRateLabel, "98%");
  assert.equal(actionReq.checkoutBlockedByConnect, true);
  assert.equal(actionReq.requirements.length, 1);

  const pendingPres = resolveConnectPresentation(
    {
      connected: true,
      account_id: "acct_123",
      charges_enabled: false,
      payouts_enabled: false,
      details_submitted: true,
      platform_fee_bps: 50,
      onboarding_stage: "pending_verification",
    },
    { require_connect_for_checkout: true },
  );
  assert.equal(pendingPres.stage, "pending_verification");
  assert.equal(pendingPres.keepRateLabel, "99.5%");

  const activePres = resolveConnectPresentation(
    {
      connected: true,
      account_id: "acct_123",
      charges_enabled: true,
      payouts_enabled: true,
      details_submitted: true,
      platform_fee_bps: 0,
      onboarding_stage: "active",
    },
    { require_connect_for_checkout: true },
  );
  assert.equal(activePres.stage, "active");
  assert.equal(activePres.stepIndex, 3);
  assert.equal(activePres.keepRateLabel, "100%");
  assert.equal(activePres.checkoutBlockedByConnect, false);

  const buyerGuidance = formatCheckoutErrorGuidance(
    new Error("Merchant Stripe Connect Express onboarding is required before accepting checkout payments"),
  );
  assert.equal(buyerGuidance.title, "Store payment setup in progress");
  assert.equal(buyerGuidance.retryable, false);
});
