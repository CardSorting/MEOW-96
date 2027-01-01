#!/usr/bin/env node
/** [LAYER: UI] */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  auditStripeWebhookEndpoints,
  formatTiersReport,
  inspectStripeCliStatus,
  loadEnvDefaults,
  redactSecret,
  stripeRequest,
  upsertEnvFile,
  validateKeyParity,
} from "./stripe-setup-helpers.mjs";

const DEFAULT_STRIPE_API_BASE = "https://api.stripe.com";
const STRIPE_V2_VERSION = "2025-03-31.basil";

export const PLATFORM_WEBHOOK_EVENTS = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
  "invoice.paid",
  "invoice.payment_succeeded",
  "invoice.payment_failed",
  "payment_intent.succeeded",
  "payment_intent.payment_failed",
  "payment_intent.canceled",
  "charge.refunded",
  "refund.created",
  "refund.updated",
  "charge.dispute.created",
  "charge.dispute.updated",
  "charge.dispute.closed",
  "charge.dispute.funds_withdrawn",
  "radar.early_fraud_warning.created",
  "radar.early_fraud_warning.updated",
  "review.opened",
  "review.closed",
  "payout.failed",
];

export const CONNECT_WEBHOOK_EVENTS = [
  "account.updated",
  "account.application.deauthorized",
  "payment_intent.succeeded",
  "payment_intent.payment_failed",
  "payment_intent.canceled",
  "charge.refunded",
  "refund.created",
  "refund.updated",
  "charge.dispute.created",
  "charge.dispute.updated",
  "charge.dispute.closed",
  "charge.dispute.funds_withdrawn",
  "radar.early_fraud_warning.created",
  "radar.early_fraud_warning.updated",
  "review.opened",
  "review.closed",
  "payout.failed",
];

export const SUBSCRIPTION_TIERS = [
  {
    tier: "free",
    code: "starter",
    name: "Starter",
    monthlyPriceCents: 0,
    annualTotalCents: 0,
    platformFeeBps: 200,
    selfServe: true,
    maxStorefronts: 1,
    maxProductsPerStore: 15,
    maxStaffPerStore: 1,
    storageQuotaMb: 500,
    allowCustomDomain: false,
    allowMultiCurrency: false,
    allowPaidMembershipsAndPpv: false,
    apiMaxShards: 2,
    apiDailyRunLimit: 100,
    apiMonthlyTokenLimit: 1_000_000,
    priceEnvKeys: [],
  },
  {
    tier: "global",
    code: "global",
    name: "Global",
    monthlyPriceCents: 900,
    annualTotalCents: 8400,
    platformFeeBps: 100,
    selfServe: true,
    maxStorefronts: 1,
    maxProductsPerStore: null,
    maxStaffPerStore: 2,
    storageQuotaMb: 10_240,
    allowCustomDomain: true,
    allowMultiCurrency: true,
    allowPaidMembershipsAndPpv: true,
    apiMaxShards: 4,
    apiDailyRunLimit: 1_000,
    apiMonthlyTokenLimit: 10_000_000,
    priceEnvKeys: ["STRIPE_PRICE_GLOBAL_MONTHLY", "STRIPE_PRICE_GLOBAL_ANNUAL"],
  },
  {
    tier: "standard",
    code: "growth",
    name: "Growth",
    monthlyPriceCents: 2900,
    annualTotalCents: 27600,
    platformFeeBps: 50,
    selfServe: true,
    maxStorefronts: 2,
    maxProductsPerStore: null,
    maxStaffPerStore: 5,
    storageQuotaMb: 51_200,
    allowCustomDomain: true,
    allowMultiCurrency: true,
    allowPaidMembershipsAndPpv: true,
    apiMaxShards: 10,
    apiDailyRunLimit: 5_000,
    apiMonthlyTokenLimit: 50_000_000,
    priceEnvKeys: ["STRIPE_PRICE_GROWTH_MONTHLY", "STRIPE_PRICE_GROWTH_ANNUAL"],
  },
  {
    tier: "pro",
    code: "studio",
    name: "Studio",
    monthlyPriceCents: 7900,
    annualTotalCents: 75600,
    platformFeeBps: 0,
    selfServe: true,
    maxStorefronts: 5,
    maxProductsPerStore: null,
    maxStaffPerStore: 25,
    storageQuotaMb: 512_000,
    allowCustomDomain: true,
    allowMultiCurrency: true,
    allowPaidMembershipsAndPpv: true,
    apiMaxShards: 50,
    apiDailyRunLimit: 50_000,
    apiMonthlyTokenLimit: 500_000_000,
    priceEnvKeys: ["STRIPE_PRICE_STUDIO_MONTHLY", "STRIPE_PRICE_STUDIO_ANNUAL"],
  },
  {
    tier: "enterprise",
    code: "enterprise",
    name: "Enterprise",
    monthlyPriceCents: 29900,
    annualTotalCents: 298800,
    platformFeeBps: 0,
    selfServe: false,
    maxStorefronts: 10,
    maxProductsPerStore: null,
    maxStaffPerStore: null,
    storageQuotaMb: 10_485_760,
    allowCustomDomain: true,
    allowMultiCurrency: true,
    allowPaidMembershipsAndPpv: true,
    apiMaxShards: 500,
    apiDailyRunLimit: 1_000_000,
    apiMonthlyTokenLimit: 10_000_000_000,
    priceEnvKeys: ["STRIPE_PRICE_ENTERPRISE_MONTHLY", "STRIPE_PRICE_ENTERPRISE_ANNUAL"],
  },
];

const PLAN_CATALOG = [
  {
    code: "global",
    name: "GALX Global",
    description:
      "GALX storefront Global plan ($9/mo) — built for international creators & emerging markets: custom domains, multi-currency, unlimited products, 1.0% platform fee.",
    selfServe: true,
    prices: [
      { envKey: "STRIPE_PRICE_GLOBAL_MONTHLY", interval: "month", intervalTag: "monthly", unitAmount: 900 },
      { envKey: "STRIPE_PRICE_GLOBAL_ANNUAL", interval: "year", intervalTag: "annual", unitAmount: 8400 },
    ],
  },
  {
    code: "growth",
    name: "GALX Growth",
    description:
      "GALX storefront Growth plan — custom domains, unlimited products, multi-currency, 0.5% platform fee.",
    selfServe: true,
    prices: [
      { envKey: "STRIPE_PRICE_GROWTH_MONTHLY", interval: "month", intervalTag: "monthly", unitAmount: 2900 },
      { envKey: "STRIPE_PRICE_GROWTH_ANNUAL", interval: "year", intervalTag: "annual", unitAmount: 27600 },
    ],
  },
  {
    code: "studio",
    name: "GALX Studio",
    description:
      "GALX storefront Studio plan — 0% platform fee, up to 5 storefronts, 500 GB media vault.",
    selfServe: true,
    prices: [
      { envKey: "STRIPE_PRICE_STUDIO_MONTHLY", interval: "month", intervalTag: "monthly", unitAmount: 7900 },
      { envKey: "STRIPE_PRICE_STUDIO_ANNUAL", interval: "year", intervalTag: "annual", unitAmount: 75600 },
    ],
  },
  {
    code: "enterprise",
    name: "GALX Enterprise",
    description:
      "GALX storefront Enterprise plan — 0% platform fee, up to 10 storefronts, unlimited seats, 10 TB capacity.",
    selfServe: false,
    prices: [
      { envKey: "STRIPE_PRICE_ENTERPRISE_MONTHLY", interval: "month", intervalTag: "monthly", unitAmount: 29900 },
      { envKey: "STRIPE_PRICE_ENTERPRISE_ANNUAL", interval: "year", intervalTag: "annual", unitAmount: 298800 },
    ],
  },
];

export function parseArgs(argv) {
  const opts = {
    help: false,
    tiers: false,
    verify: false,
    provision: false,
    stripeCli: false,
    listen: false,
    dryRun: false,
    forwardUrl: "http://127.0.0.1:8080/v1/billing/webhooks/stripe",
    baseUrl: "",
    writeEnv: "",
    envFile: "",
    wranglerCommands: false,
    apiBase: "",
    json: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") opts.help = true;
    else if (arg === "--tiers") opts.tiers = true;
    else if (arg === "--verify") opts.verify = true;
    else if (arg === "--provision") opts.provision = true;
    else if (arg === "--stripe-cli") opts.stripeCli = true;
    else if (arg === "--listen") opts.listen = true;
    else if (arg === "--dry-run") opts.dryRun = true;
    else if (arg === "--wrangler-commands") opts.wranglerCommands = true;
    else if (arg === "--json") opts.json = true;
    else if (arg === "--forward-url" && argv[i + 1]) opts.forwardUrl = argv[++i];
    else if (arg.startsWith("--forward-url=")) opts.forwardUrl = arg.slice("--forward-url=".length);
    else if (arg === "--base-url" && argv[i + 1]) opts.baseUrl = argv[++i];
    else if (arg.startsWith("--base-url=")) opts.baseUrl = arg.slice("--base-url=".length);
    else if (arg === "--write-env" && argv[i + 1]) opts.writeEnv = argv[++i];
    else if (arg.startsWith("--write-env=")) opts.writeEnv = arg.slice("--write-env=".length);
    else if (arg === "--env-file" && argv[i + 1]) opts.envFile = argv[++i];
    else if (arg.startsWith("--env-file=")) opts.envFile = arg.slice("--env-file=".length);
    else if (arg === "--api-base" && argv[i + 1]) opts.apiBase = argv[++i];
    else if (arg.startsWith("--api-base=")) opts.apiBase = arg.slice("--api-base=".length);
    else throw new Error(`Unknown option: ${arg}`);
  }
  return opts;
}

function usageText() {
  return [
    "GALX Live Stripe Setup, Tiers & Verification CLI",
    "",
    "Usage:",
    "  node bin/stripe-setup.mjs --tiers [--env-file .env] [--json]",
    "  node bin/stripe-setup.mjs --verify [--env-file .env] [--api-base <url>] [--json]",
    "  node bin/stripe-setup.mjs --provision --base-url <https://your-domain> [--write-env .env] [--wrangler-commands] [--api-base <url>]",
    "  node bin/stripe-setup.mjs --listen [--forward-url <url>] [--dry-run]",
    "  node bin/stripe-setup.mjs --stripe-cli [--env-file .env]",
    "",
    "Environment variables (auto-loaded from .env when running via CLI):",
    "  STRIPE_SECRET_KEY                  sk_live_... or sk_test_... (required for --verify/--provision)",
    "  STRIPE_PUBLISHABLE_KEY             pk_live_... or pk_test_... (checked for live/test parity)",
    "  STRIPE_PRICE_GROWTH_MONTHLY        Checked during --verify",
    "  STRIPE_PRICE_GROWTH_ANNUAL         Checked during --verify",
    "  STRIPE_PRICE_STUDIO_MONTHLY        Checked during --verify",
    "  STRIPE_PRICE_STUDIO_ANNUAL         Checked during --verify",
    "  STRIPE_PRICE_ENTERPRISE_MONTHLY    Checked during --verify",
    "  STRIPE_PRICE_ENTERPRISE_ANNUAL     Checked during --verify",
    "  STRIPE_BILLING_PORTAL_CONFIG_ID    Checked during --verify",
    "  STRIPE_WEBHOOK_SECRET              Checked during --verify",
    "  STRIPE_CONNECT_WEBHOOK_SECRET      Checked during --verify",
  ].join("\n");
}

function tiersReport(env, jsonMode) {
  return formatTiersReport(SUBSCRIPTION_TIERS, env, jsonMode);
}

async function runVerify(apiBase, secretKey, publishableKey, mode, env, jsonMode) {
  const account = await stripeRequest(apiBase, secretKey, "GET", "/v1/account");
  const webhooks = await stripeRequest(apiBase, secretKey, "GET", "/v1/webhook_endpoints?limit=100");
  const issues = [];
  let v2DestinationsResp = { data: [] };
  try {
    v2DestinationsResp = await stripeRequest(
      apiBase,
      secretKey,
      "GET",
      "/v2/core/event_destinations?limit=100&include[0]=webhook_endpoint.url",
      null,
      { "Stripe-Version": STRIPE_V2_VERSION },
    );
  } catch (err) {
    if (err?.status !== 404 && err?.status !== 400) {
      issues.push(`Failed to list Stripe v2 event destinations: ${err?.message || String(err)}`);
    }
  }
  let pricesResp;
  let pricesFetchError = null;
  try {
    pricesResp = await stripeRequest(apiBase, secretKey, "GET", "/v1/prices?limit=100");
  } catch (err) {
    pricesFetchError = err?.message || String(err);
    pricesResp = { data: [] };
    issues.push(`Failed to list Stripe prices: ${pricesFetchError}`);
  }
  const portalsResp = await stripeRequest(
    apiBase,
    secretKey,
    "GET",
    "/v1/billing_portal/configurations?limit=20",
  ).catch((err) => (err?.status === 404 ? { data: null } : { data: [] }));

  const livePricesById = new Map(
    (Array.isArray(pricesResp.data) ? pricesResp.data : []).map((p) => [p.id, p]),
  );
  const prices = {};
  const priceValidation = {};

  for (const plan of PLAN_CATALOG) {
    for (const p of plan.prices) {
      const configuredId = (env[p.envKey] || "").trim();
      prices[p.envKey] = Boolean(configuredId);
      if (!configuredId) {
        if (plan.selfServe) issues.push(`Missing self-serve price ${p.envKey}`);
        priceValidation[p.envKey] = { configured: false };
        continue;
      }
      let remote = livePricesById.get(configuredId);
      if (!remote && !pricesFetchError) {
        remote = await stripeRequest(
          apiBase,
          secretKey,
          "GET",
          `/v1/prices/${encodeURIComponent(configuredId)}`,
        ).catch(() => null);
        if (remote?.id) livePricesById.set(remote.id, remote);
      }
      if (!remote) {
        priceValidation[p.envKey] = {
          configured: true,
          id: configuredId,
          verifiedInStripe: false,
        };
        if (!pricesFetchError) {
          issues.push(`Price ${p.envKey}=${configuredId} not found in Stripe`);
        }
      } else {
        const match =
          remote.active !== false &&
          remote.unit_amount === p.unitAmount &&
          remote.recurring?.interval === p.interval;
        priceValidation[p.envKey] = {
          configured: true,
          id: configuredId,
          verifiedInStripe: match,
          unit_amount: remote.unit_amount,
          interval: remote.recurring?.interval,
        };
        if (!match) {
          issues.push(
            `Price ${p.envKey}=${configuredId} mismatch (got ${remote.unit_amount}/${remote.recurring?.interval}, expected ${p.unitAmount}/${p.interval})`,
          );
        }
      }
    }
  }

  const webhookList = Array.isArray(webhooks.data) ? webhooks.data : [];
  const v2DestinationList = Array.isArray(v2DestinationsResp.data) ? v2DestinationsResp.data : [];
  const webhookSecretConfigured = Boolean(
    (env.STRIPE_WEBHOOK_SECRET || env.GALXAI_STRIPE_WEBHOOK_SECRET || "").trim(),
  );
  const connectWebhookSecretConfigured = Boolean(
    (env.STRIPE_CONNECT_WEBHOOK_SECRET || env.GALXAI_STRIPE_CONNECT_WEBHOOK_SECRET || "").trim(),
  );
  if (!publishableKey) {
    issues.push("Missing STRIPE_PUBLISHABLE_KEY");
  }
  if (!webhookSecretConfigured) {
    issues.push("Missing STRIPE_WEBHOOK_SECRET");
  }
  if (!connectWebhookSecretConfigured) {
    issues.push("Missing STRIPE_CONNECT_WEBHOOK_SECRET");
  }
  const publicBase = (env.GALXAI_PUBLIC_BASE_URL || "").trim().replace(/\/+$/, "");
  const expectedEventsByUrl = publicBase
    ? {
        [`${publicBase}/v1/billing/webhooks/stripe`]: PLATFORM_WEBHOOK_EVENTS,
        [`${publicBase}/v1/billing/webhooks/stripe-connect`]: CONNECT_WEBHOOK_EVENTS,
      }
    : null;
  const webhookAudit = auditStripeWebhookEndpoints(
    webhookList,
    v2DestinationList,
    publicBase,
    expectedEventsByUrl,
  );
  issues.push(...webhookAudit.issues);

  const portalList = Array.isArray(portalsResp.data) ? portalsResp.data : null;
  const configuredPortalId = (env.STRIPE_BILLING_PORTAL_CONFIG_ID || "").trim();
  const portalCfg = portalList
    ? (configuredPortalId
        ? portalList.find((c) => c.id === configuredPortalId)
        : portalList.find((c) => c?.metadata?.galx_managed === "true") ||
          portalList.find((c) => c.is_default))
    : null;
  const portalSubscriptionUpdateEnabled = Boolean(
    portalCfg?.features?.subscription_update?.enabled,
  );
  if (portalList && !portalSubscriptionUpdateEnabled) {
    issues.push("Billing Portal configuration lacks subscription_update enabled (run --provision)");
  }

  const summary = {
    ok: issues.length === 0,
    mode,
    account_id: account.id,
    charges_enabled: Boolean(account.charges_enabled),
    publishable_key_configured: Boolean(publishableKey),
    webhook_secret_configured: webhookSecretConfigured,
    connect_webhook_secret_configured: connectWebhookSecretConfigured,
    prices,
    price_validation: priceValidation,
    billing_portal_config_id: portalCfg?.id || configuredPortalId || null,
    billing_portal_subscription_update_enabled: portalSubscriptionUpdateEnabled,
    webhook_endpoints_count: webhookAudit.endpoints.length,
    webhook_disabled_count: webhookAudit.disabledCount,
    webhook_unexpected_count: webhookAudit.unexpectedCount,
    issues,
  };

  const out = jsonMode
    ? JSON.stringify(summary, null, 2)
    : [
        `Stripe account verified: ${account.id} (mode=${mode}, charges_enabled=${summary.charges_enabled})`,
        `Publishable key configured: ${summary.publishable_key_configured}`,
        `Webhook secrets configured: platform=${summary.webhook_secret_configured}, connect=${summary.connect_webhook_secret_configured}`,
        `Billing Portal Config: ${summary.billing_portal_config_id || "none"} (subscription_update=${portalSubscriptionUpdateEnabled})`,
        `Configured Prices: ${Object.entries(prices).map(([k, v]) => `${k}=${v ? "yes" : "no"}`).join(", ")}`,
        `Existing Stripe webhook endpoints: ${summary.webhook_endpoints_count}`,
        ...(issues.length ? [`Issues: ${issues.join("; ")}`] : []),
      ].join("\n");
  return { exitCode: issues.length === 0 ? 0 : 1, output: out, summary };
}

async function provisionBillingPortal(apiBase, secretKey, selfServeTargets) {
  const existingPortals = await stripeRequest(
    apiBase,
    secretKey,
    "GET",
    "/v1/billing_portal/configurations?limit=20",
  ).catch((err) => {
    if (err?.status === 404) return null;
    throw err;
  });
  if (!existingPortals) return null;

  const portalList = Array.isArray(existingPortals.data) ? existingPortals.data : [];
  const managed = portalList.find((c) => c?.metadata?.galx_managed === "true");
  const params = [
    ["business_profile[headline]", "Manage your GALX Storefront Subscription"],
    ["features[subscription_update][enabled]", "true"],
    ["features[subscription_update][default_allowed_updates][]", "price"],
    ["features[subscription_update][proration_behavior]", "create_prorations"],
    ["features[subscription_cancel][enabled]", "true"],
    ["features[subscription_cancel][mode]", "at_period_end"],
    ["features[payment_method_update][enabled]", "true"],
    ["features[invoice_history][enabled]", "true"],
    ["features[customer_update][enabled]", "true"],
    ["features[customer_update][allowed_updates][]", "email"],
    ["features[customer_update][allowed_updates][]", "tax_id"],
    ["metadata[galx_managed]", "true"],
  ];
  selfServeTargets.forEach((item, idx) => {
    params.push([`features[subscription_update][products][${idx}][product]`, item.productId]);
    for (const pid of item.priceIds) {
      params.push([`features[subscription_update][products][${idx}][prices][]`, pid]);
    }
  });

  if (managed) {
    return stripeRequest(
      apiBase,
      secretKey,
      "POST",
      `/v1/billing_portal/configurations/${managed.id}`,
      params,
    );
  }
  return stripeRequest(apiBase, secretKey, "POST", "/v1/billing_portal/configurations", params);
}

export async function runStripeSetup(argv, env = null) {
  const opts = parseArgs(argv);
  const effectiveEnv = { ...(env ?? process.env) };
  if (opts.envFile || env === null) {
    loadEnvDefaults(effectiveEnv, opts.envFile);
  }

  if (opts.tiers && !opts.verify && !opts.provision) {
    return tiersReport(effectiveEnv, opts.json);
  }

  if (opts.stripeCli || opts.listen) {
    const cli = inspectStripeCliStatus();
    const cmdStr = `stripe listen --forward-to ${opts.forwardUrl}`;
    const sk = (effectiveEnv.STRIPE_SECRET_KEY || "").trim();
    const lines = [
      `stripe CLI installed: ${cli.installed}${cli.version ? ` (${cli.version})` : ""}`,
      `stripe CLI account:   ${cli.accountId || "not linked"} (${cli.displayName || "n/a"})`,
      `Forward command:      ${cmdStr}`,
    ];
    if (sk.startsWith("sk_live_") && cli.accountId && opts.stripeCli) {
      lines.push("Note: verify `stripe config --list` account matches your STRIPE_SECRET_KEY account before replaying live webhooks.");
    }
    if (opts.listen && !opts.dryRun) {
      if (!cli.installed) throw new Error("Stripe CLI ('stripe') is not installed in PATH");
      const res = spawnSync("stripe", ["listen", "--forward-to", opts.forwardUrl], {
        stdio: "inherit",
      });
      return { exitCode: res.status ?? 0, output: "" };
    }
    return { exitCode: 0, output: opts.json ? JSON.stringify({ ...cli, command: cmdStr }, null, 2) : lines.join("\n") };
  }

  if (opts.help || (!opts.verify && !opts.provision)) {
    return { exitCode: 0, output: usageText() };
  }

  const secretKey = (effectiveEnv.STRIPE_SECRET_KEY || effectiveEnv.GALXAI_STRIPE_SECRET_KEY || "").trim();
  const publishableKey = (
    effectiveEnv.STRIPE_PUBLISHABLE_KEY ||
    effectiveEnv.GALXAI_STRIPE_PUBLISHABLE_KEY ||
    effectiveEnv.GALXAI_PUBLISHABLE_KEY ||
    ""
  ).trim();
  const apiBase = (
    opts.apiBase ||
    effectiveEnv.GALXAI_STRIPE_API_BASE ||
    DEFAULT_STRIPE_API_BASE
  ).trim();
  const { mode } = validateKeyParity(secretKey, publishableKey);

  if (opts.verify) {
    return runVerify(apiBase, secretKey, publishableKey, mode, effectiveEnv, opts.json);
  }

  const baseUrl = opts.baseUrl.trim().replace(/\/+$/, "");
  if (!/^https?:\/\/[^/\s]+/i.test(baseUrl)) {
    throw new Error("--base-url must be a valid http:// or https:// origin (e.g. https://galx.ai)");
  }

  const existingProducts = await stripeRequest(apiBase, secretKey, "GET", "/v1/products?limit=100");
  const existingPrices = await stripeRequest(apiBase, secretKey, "GET", "/v1/prices?limit=100");
  const existingWebhooks = await stripeRequest(apiBase, secretKey, "GET", "/v1/webhook_endpoints?limit=100");

  const productList = Array.isArray(existingProducts.data) ? existingProducts.data : [];
  const priceList = Array.isArray(existingPrices.data) ? existingPrices.data : [];
  const webhookList = Array.isArray(existingWebhooks.data) ? existingWebhooks.data : [];

  const envUpdates = {};
  const selfServeTargets = [];

  for (const plan of PLAN_CATALOG) {
    let product = productList.find(
      (p) => p?.active !== false && p?.metadata?.galx_plan_code === plan.code,
    );
    if (!product) {
      product = await stripeRequest(apiBase, secretKey, "POST", "/v1/products", [
        ["name", plan.name],
        ["description", plan.description],
        ["metadata[galx_plan_code]", plan.code],
      ]);
      productList.push(product);
    }

    const planPriceIds = [];
    for (const pSpec of plan.prices) {
      let price = priceList.find(
        (pr) =>
          pr?.active !== false &&
          pr?.product === product.id &&
          pr?.unit_amount === pSpec.unitAmount &&
          pr?.currency === "usd" &&
          pr?.recurring?.interval === pSpec.interval,
      );
      if (!price) {
        price = await stripeRequest(apiBase, secretKey, "POST", "/v1/prices", [
          ["product", product.id],
          ["currency", "usd"],
          ["unit_amount", pSpec.unitAmount],
          ["recurring[interval]", pSpec.interval],
          ["metadata[galx_plan_code]", plan.code],
          ["metadata[galx_interval]", pSpec.intervalTag],
        ]);
        priceList.push(price);
      }
      envUpdates[pSpec.envKey] = price.id;
      planPriceIds.push(price.id);
    }
    if (plan.selfServe) {
      selfServeTargets.push({ productId: product.id, priceIds: planPriceIds });
    }
  }

  const portal = await provisionBillingPortal(apiBase, secretKey, selfServeTargets);
  if (portal?.id) {
    envUpdates.STRIPE_BILLING_PORTAL_CONFIG_ID = portal.id;
  }

  const webhookTargets = [
    {
      envKey: "STRIPE_WEBHOOK_SECRET",
      url: `${baseUrl}/v1/billing/webhooks/stripe`,
      connect: false,
      events: PLATFORM_WEBHOOK_EVENTS,
      description: "GALX Platform Subscriptions & Storefront Checkout",
    },
    {
      envKey: "STRIPE_CONNECT_WEBHOOK_SECRET",
      url: `${baseUrl}/v1/billing/webhooks/stripe-connect`,
      connect: true,
      events: CONNECT_WEBHOOK_EVENTS,
      description: "GALX Stripe Connect Express Merchant Events",
    },
  ];

  for (const wh of webhookTargets) {
    const existing = webhookList.find(
      (item) =>
        item?.url === wh.url &&
        (item?.application === undefined || Boolean(item?.application) === wh.connect),
    );
    const params = [
      ["url", wh.url],
      ["description", wh.description],
      ...wh.events.map((ev) => ["enabled_events[]", ev]),
    ];
    if (existing) {
      await stripeRequest(apiBase, secretKey, "POST", `/v1/webhook_endpoints/${existing.id}`, params);
      if (existing.secret) {
        envUpdates[wh.envKey] = existing.secret;
      } else if (!(effectiveEnv[wh.envKey] || "").trim()) {
        envUpdates[`${wh.envKey}_WARNING`] =
          `Existing Stripe webhook ${existing.id} does not expose secret via API; retain or rotate ${wh.envKey} manually`;
      }
    } else {
      if (wh.connect) params.push(["connect", "true"]);
      const created = await stripeRequest(apiBase, secretKey, "POST", "/v1/webhook_endpoints", params);
      if (created.secret) envUpdates[wh.envKey] = created.secret;
    }
  }

  envUpdates.GALXAI_REQUIRE_STRIPE_SETTLEMENT = "1";
  envUpdates.GALXAI_REQUIRE_STRIPE_BILLING = "1";

  if (opts.writeEnv) {
    upsertEnvFile(opts.writeEnv, envUpdates);
  }

  const sanitizedUpdates = Object.fromEntries(
    Object.entries(envUpdates).map(([k, v]) => [
      k,
      String(v).startsWith("whsec_") ? redactSecret(v) : v,
    ]),
  );

  const lines = [
    `Provisioned GALX Stripe products, prices, portal config, and webhooks (mode=${mode}, base=${baseUrl}):`,
    ...Object.entries(sanitizedUpdates).map(([k, v]) => `${k}=${v}`),
  ];
  if (opts.wranglerCommands) {
    lines.push("", "# Cloudflare Worker secrets (cd cloudflare):");
    for (const k of [
      "STRIPE_SECRET_KEY",
      "STRIPE_PUBLISHABLE_KEY",
      "STRIPE_WEBHOOK_SECRET",
      "STRIPE_CONNECT_WEBHOOK_SECRET",
      "STRIPE_PRICE_GLOBAL_MONTHLY",
      "STRIPE_PRICE_GLOBAL_ANNUAL",
      "STRIPE_PRICE_GROWTH_MONTHLY",
      "STRIPE_PRICE_GROWTH_ANNUAL",
      "STRIPE_PRICE_STUDIO_MONTHLY",
      "STRIPE_PRICE_STUDIO_ANNUAL",
      "STRIPE_PRICE_ENTERPRISE_MONTHLY",
      "STRIPE_PRICE_ENTERPRISE_ANNUAL",
      "STRIPE_BILLING_PORTAL_CONFIG_ID",
    ]) {
      lines.push(`npx wrangler secret put ${k}`);
    }
  }

  const output = opts.json
    ? JSON.stringify({ ok: true, mode, envUpdates: sanitizedUpdates }, null, 2)
    : lines.join("\n");
  return { exitCode: 0, output, envUpdates, mode };
}

const isMain =
  process.argv[1] &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isMain) {
  runStripeSetup(process.argv.slice(2))
    .then((res) => {
      if (res.output) console.log(res.output);
      process.exit(res.exitCode);
    })
    .catch((err) => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
