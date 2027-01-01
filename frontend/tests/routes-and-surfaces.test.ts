// [LAYER: UI]
import assert from "node:assert/strict";
import test from "node:test";
import {
  aggregateCategoryRevenue,
  aggregateDailyRevenue,
  aggregateTopProducts,
  buildOrdersCsv,
} from "../src/lib/analytics-helpers.ts";
import { buildAutoStorefrontPages, parseStorefrontConfig } from "../src/api/console.ts";
import { BACKEND_CAPABILITY_GAPS, getGapsForSurface } from "../src/lib/backend-gaps.ts";
import { formatCents, slugify } from "../src/lib/format.ts";
import {
  ADMIN_NAV_GROUPS,
  ALL_ADMIN_NAV_ITEMS,
  ALL_CONSOLE_NAV_ITEMS,
  CONSOLE_NAV_GROUPS,
  resolveRouteBreadcrumb,
} from "../src/lib/navigation.ts";
import { ROUTES, detectSurface } from "../src/lib/routes.ts";
import {
  REPORT_CATEGORY_OPTIONS,
  buildDynamicPageContent,
} from "../src/lib/storefront-policies.ts";
import {
  GALX_SERVICE_AGREEMENTS,
  GALX_SERVICE_AGREEMENT_META,
} from "../src/lib/service-agreements.ts";
import { validateAndComputeAge } from "../src/lib/age-gate.ts";
import {
  canViewDirectMessage,
  computeBundlePricing,
  getTenantDmMessagesKey,
  getTenantDmThreadsKey,
  getTenantEntitlementKey,
  getTenantGuestThreadKey,
  getTenantTransactionsKey,
  loadTenantEntitlement,
  summarizeTenantCreatorRevenue,
} from "../src/lib/creator-commerce.ts";
import {
  buildNfcShareUrl,
  detectShareCapabilities,
  getTenantNfcTagKey,
  loadTenantNfcTag,
  mapWebNfcError,
  measureNdefUriBytes,
  saveTenantNfcTag,
} from "../src/lib/nfc-share.ts";
import {
  buildBrandedShortUrl,
  buildDestinationWithUtm,
  buildTrackedRedirectPath,
} from "../src/lib/short-links.ts";
import { getFooterSocials, sanitizeExternalUrl } from "../src/lib/socials.ts";
import {
  detectCardBrand,
  formatCardNumber,
  formatExpiry,
  isValidCvc,
  isValidExpiry,
  isValidLuhn,
} from "../src/lib/stripe-checkout.ts";

test("detectSurface separates Landing, Discover, Platform Admin, Merchant Console, and Customer Storefront", () => {
  assert.equal(ROUTES.home, "/");
  assert.equal(ROUTES.discover, "/discover");
  assert.equal(ROUTES.discoverStores, "/discover/stores");
  assert.equal(ROUTES.discoverApps, "/discover/apps");
  assert.equal(ROUTES.discoverProductDetail("disc-1"), "/discover/products/disc-1");
  assert.equal(ROUTES.discoverStoreDetail("sora-ink"), "/discover/stores/sora-ink");
  assert.equal(ROUTES.discoverAppDetail("ma-palette-lab"), "/discover/apps/ma-palette-lab");
  assert.equal(detectSurface("/"), "landing");
  assert.equal(detectSurface("/discover"), "discover");
  assert.equal(detectSurface("/discover/apps/ma-palette-lab"), "discover");
  assert.equal(detectSurface("/galx/admin"), "admin");
  assert.equal(detectSurface("/galx/admin/tenants"), "admin");
  assert.equal(detectSurface("/console/overview"), "console");
  assert.equal(detectSurface("/console/products"), "console");
  assert.equal(detectSurface("/store/acme-goods"), "storefront");
  assert.equal(detectSurface("/store/acme-goods/checkout"), "storefront");
});

test("route builders encode tenant slugs and product IDs safely", () => {
  assert.equal(ROUTES.storeRoot("acme goods"), "/store/acme%20goods");
  assert.equal(
    ROUTES.storeProductDetail("acme", "prod 1"),
    "/store/acme/products/prod%201",
  );
  assert.equal(
    ROUTES.storeOrderConfirmation("acme", "ord_123"),
    "/store/acme/orders/ord_123",
  );
  assert.equal(ROUTES.consoleEbooks, "/console/ebooks");
  assert.equal(ROUTES.storeEbooks("my-store"), "/store/my-store/ebooks");
  assert.equal(ROUTES.consoleMedia, "/console/media");
  assert.equal(ROUTES.storeMedia("my-store"), "/store/my-store/media");
  assert.equal(ROUTES.consoleCollectionDetail("Trading Cards"), "/console/collections/Trading%20Cards");
  assert.equal(ROUTES.consoleOrderDetail("ord #1"), "/console/orders/ord%20%231");
  assert.equal(ROUTES.consoleCustomerDetail("cus/1"), "/console/customers/cus%2F1");
  assert.equal(ROUTES.consoleSupplierDetail("sup 9"), "/console/suppliers/sup%209");
  assert.equal(ROUTES.consoleSupportTicket("tkt-42"), "/console/support/tkt-42");
  assert.equal(ROUTES.consoleMessageThread("thd-9"), "/console/messages/thd-9");
  assert.equal(ROUTES.consoleDigitalSection("microapps"), "/console/digital/microapps");
  assert.equal(ROUTES.consoleEbooksSection("compose"), "/console/ebooks/compose");
  assert.equal(ROUTES.consoleMediaSection("albums"), "/console/media/albums");
  assert.equal(ROUTES.consoleComplianceSection("policy"), "/console/compliance/policy");
  assert.equal(ROUTES.consoleStorefrontSection("modules"), "/console/storefront/modules");
  assert.equal(ROUTES.consoleSettingsSection("discounts"), "/console/settings/discounts");
});

test("parseStorefrontConfig reads structured storefront.config.json without page-builder state", () => {
  const cfg = parseStorefrontConfig({
    app_id: "app_1",
    tenant_id: "ten_1",
    name: "Acme Store",
    description: "Quality hardware",
    files: [
      {
        path: "storefront.config.json",
        content: JSON.stringify({
          storeName: "Acme Hardware",
          tagline: "Built to last",
          currency: "EUR",
        }),
      },
    ],
    pages: [],
    micro_revision: 1,
    published: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  });
  assert.equal(cfg.storeName, "Acme Hardware");
  assert.equal(cfg.tagline, "Built to last");
  assert.equal(cfg.currency, "EUR");
});

test("formatCents, slugify, and backend capability gaps are well-formed", () => {
  assert.equal(formatCents(4900), "$49.00");
  assert.equal(slugify("Acme Goods Co!"), "acme-goods-co");
  assert.ok(BACKEND_CAPABILITY_GAPS.length >= 3);
  assert.equal(getGapsForSurface("admin").length, 0);
  assert.ok(getGapsForSurface("console").length >= 1);
  assert.ok(getGapsForSurface("storefront").length >= 1);
});

test("Stripe card formatting, Luhn, brand detection, expiry, and CVC validation", () => {
  assert.equal(detectCardBrand("4242424242424242"), "visa");
  assert.equal(detectCardBrand("5555555555554444"), "mastercard");
  assert.equal(detectCardBrand("378282246310005"), "amex");
  assert.equal(formatCardNumber("4242424242424242"), "4242 4242 4242 4242");
  assert.equal(isValidLuhn("4242 4242 4242 4242"), true);
  assert.equal(isValidLuhn("4242 4242 4242 4243"), false);
  assert.equal(formatExpiry("1229"), "12 / 29");
  assert.equal(isValidExpiry("12 / 29", new Date("2026-01-01T00:00:00Z")), true);
  assert.equal(isValidExpiry("01 / 25", new Date("2026-01-01T00:00:00Z")), false);
  assert.equal(isValidCvc("123", "visa"), true);
  assert.equal(isValidCvc("123", "amex"), false);
  assert.equal(isValidCvc("1234", "amex"), true);
});

test("sanitizeExternalUrl and getFooterSocials enforce safe URLs and footer visibility", () => {
  assert.equal(sanitizeExternalUrl("instagram.com/egg"), "https://instagram.com/egg");
  assert.equal(sanitizeExternalUrl("mailto:hi@egg.shop"), "mailto:hi@egg.shop");
  assert.equal(sanitizeExternalUrl("javascript:alert(1)"), null);
  const footer = getFooterSocials([
    { platform: "instagram", url: "https://instagram.com/egg", showInFooter: true },
    { platform: "tiktok", url: "https://tiktok.com/@egg", showInFooter: false },
    { platform: "x", url: "javascript:evil()", showInFooter: true },
  ]);
  assert.equal(footer.length, 1);
  assert.equal(footer[0].platform, "instagram");
});

test("analytics helpers aggregate daily revenue, top products, categories, and CSV", () => {
  const orders = [
    {
      order_id: "ord_1",
      site_slug: "egg",
      customer_id: "cust_1",
      status: "paid",
      fulfillment_status: "fulfilled",
      payment_status: "captured",
      items: [
        {
          product_id: "prod_1",
          sku: "SKU-1",
          title: "Item One",
          quantity: 2,
          unit_price_cents: 1500,
          line_total_cents: 3000,
        },
      ],
      subtotal_cents: 3000,
      discount_cents: 0,
      shipping_cents: 0,
      tax_cents: 0,
      total_cents: 3000,
      refunded_cents: 0,
      currency: "USD",
      created_at: "2026-11-18T10:00:00Z",
      updated_at: "2026-11-18T10:00:00Z",
    },
  ];
  const daily = aggregateDailyRevenue(orders);
  assert.equal(daily.length, 1);
  assert.equal(daily[0].revenueCents, 3000);
  const top = aggregateTopProducts(orders);
  assert.equal(top[0].unitsSold, 2);
  const cats = aggregateCategoryRevenue(orders, [
    {
      product_id: "prod_1",
      site_slug: "egg",
      sku: "SKU-1",
      title: "Item One",
      summary: "",
      category: "Hardware",
      price_cents: 1500,
      currency: "USD",
      active: true,
      created_at: "2026-11-18T10:00:00Z",
    },
  ]);
  assert.equal(cats[0].category, "Hardware");
  assert.ok(buildOrdersCsv(orders).includes("ord_1"));
});

test("short-links helpers build galx.ai branded URLs, custom domain URLs, and UTM targets", () => {
  assert.equal(
    buildBrandedShortUrl("summer-drop", "egg"),
    "https://galx.ai/egg/summer-drop",
  );
  assert.equal(
    buildBrandedShortUrl("summer-drop", "egg", "shop.egg.com"),
    "https://shop.egg.com/summer-drop",
  );
  assert.equal(
    buildTrackedRedirectPath("egg", "summer-drop", "social"),
    "/v1/cms/sites/egg/go/summer-drop?via=social",
  );
  assert.equal(
    buildDestinationWithUtm("egg.shop/drop", "social", "holiday"),
    "https://egg.shop/drop?utm_source=galx.ai&utm_medium=social&utm_campaign=holiday",
  );
  assert.equal(buildBrandedShortUrl("drop", ""), "");
  assert.equal(buildTrackedRedirectPath("", "drop"), "");

  const cfgA = parseStorefrontConfig(null);
  const cfgB = parseStorefrontConfig(null);
  cfgA.socials?.push({ platform: "instagram", url: "https://instagram.com/a", showInFooter: true });
  assert.equal(cfgB.socials?.length ?? 0, 0);
});

test("nfc-share helpers build NFC-attributed bio URLs, measure NTAG capacity, and map Web NFC errors", () => {
  assert.equal(
    buildNfcShareUrl("egg", "https://shop.example.com"),
    "https://shop.example.com/store/egg/bio?via=nfc",
  );
  assert.equal(
    buildNfcShareUrl("egg", "", "egg.com", "Counter Top!"),
    "https://egg.com/bio?via=nfc&tag=counter-top",
  );
  assert.equal(buildNfcShareUrl("egg"), "https://galx.ai/egg/bio?via=nfc");

  const shortMeasure = measureNdefUriBytes("https://galx.ai/egg/bio?via=nfc");
  assert.equal(shortMeasure.fitsNtag213, true);
  assert.equal(shortMeasure.fitsNtag215, true);

  const longMeasure = measureNdefUriBytes(`https://galx.ai/${"a".repeat(160)}/bio?via=nfc`);
  assert.equal(longMeasure.fitsNtag213, false);
  assert.equal(longMeasure.fitsNtag215, true);

  const denied = new Error("denied");
  denied.name = "NotAllowedError";
  assert.match(mapWebNfcError(denied), /permission was denied/i);

  const cancelled = new Error("abort");
  cancelled.name = "AbortError";
  assert.match(mapWebNfcError(cancelled), /cancelled/i);

  const caps = detectShareCapabilities();
  assert.equal(caps.webNfcSupported, false);
  assert.equal(caps.webShareSupported, false);
  assert.equal(caps.isSecureContext, false);

  assert.equal(buildNfcShareUrl("   "), "");
  assert.equal(getTenantNfcTagKey("Acme Shop!"), "galx:nfc:tag:acme-shop");
  assert.notEqual(getTenantNfcTagKey("tenant-a"), getTenantNfcTagKey("tenant-b"));
  saveTenantNfcTag("tenant-a", "counter");
  assert.equal(loadTenantNfcTag("tenant-a"), "");
});

test("creator-commerce isolates tenant keys and enforces PPV DM, unlockable, and subscription tiers", () => {
  assert.equal(ROUTES.storeMessages("egg shop"), "/store/egg%20shop/messages");

  assert.notEqual(getTenantEntitlementKey("shop-a"), getTenantEntitlementKey("shop-b"));
  assert.notEqual(getTenantDmThreadsKey("shop-a"), getTenantDmThreadsKey("shop-b"));
  assert.notEqual(getTenantDmMessagesKey("shop-a"), getTenantDmMessagesKey("shop-b"));
  assert.notEqual(getTenantGuestThreadKey("shop-a"), getTenantGuestThreadKey("shop-b"));
  assert.notEqual(getTenantTransactionsKey("shop-a"), getTenantTransactionsKey("shop-b"));

  const rev = summarizeTenantCreatorRevenue([
    { id: "1", kind: "subscription", label: "VIP", amountCents: 1200, currency: "USD", createdAt: "2026-01-01" },
    { id: "3", kind: "ppv_dm", label: "DM", amountCents: 500, currency: "USD", createdAt: "2026-01-03" },
    { id: "4", kind: "tip", label: "Tip", amountCents: 1000, currency: "USD", createdAt: "2026-01-04" },
  ]);
  assert.equal(rev.subscriptionCents, 1200);
  assert.equal(rev.ppvCents, 500);
  assert.equal(rev.tipCents, 1000);
  assert.equal(rev.totalCents, 2700);
  assert.equal(rev.txCount, 3);

  const bundle = computeBundlePricing(
    { priceCents: 1000, discount3MoPct: 20, discount6MoPct: 25, discount12MoPct: 30 },
    3,
  );
  assert.equal(bundle.totalCents, 2400);
  assert.equal(bundle.effectiveMonthlyCents, 800);

  const base = loadTenantEntitlement("shop-a");
  assert.equal(
    canViewDirectMessage({ id: "m1", senderRole: "merchant", priceCents: 500 }, base),
    false,
  );
  assert.equal(
    canViewDirectMessage(
      { id: "m1", senderRole: "merchant", priceCents: 500 },
      { ...base, unlockedMessageIds: ["m1"] },
    ),
    true,
  );
});

test("compliance routes, tri-party policies, copyright/DMCA disclaimers, and auto pages", () => {
  assert.equal(ROUTES.consoleCompliance, "/console/compliance");
  assert.equal(ROUTES.adminCompliance, "/galx/admin/compliance");
  assert.equal(detectSurface("/console/compliance"), "console");
  assert.equal(detectSurface("/galx/admin/compliance"), "admin");

  const copyrightPage = buildDynamicPageContent(
    "copyright",
    "Acme Goods",
    "acme",
    "Crafted hardware",
    "USD",
    "help@acme.example",
    ["Tools"],
    {
      legalEntityName: "Acme Holdings LLC",
      copyrightNotice: "© 2026 Acme Holdings LLC. All artwork licensed.",
      dmcaContactEmail: "ip@acme.example",
    },
  );
  assert.match(copyrightPage.title, /Copyright/i);
  const cpJoined = copyrightPage.sections.map((s) => `${s.heading} ${s.body}`).join("\n");
  assert.match(cpJoined, /Acme Holdings LLC/);
  assert.match(cpJoined, /© 2026 Acme Holdings LLC\. All artwork licensed\./);
  assert.match(cpJoined, /ip@acme\.example/);
  assert.match(cpJoined, /17 U\.S\.C\. § 512|DMCA/i);
  assert.match(cpJoined, /GALX/i);

  const conductPage = buildDynamicPageContent(
    "conduct",
    "Acme Goods",
    "acme",
    "Crafted hardware",
    "USD",
    "help@acme.example",
    [],
  );
  const condJoined = conductPage.sections.map((s) => `${s.heading} ${s.body}`).join("\n");
  assert.match(condJoined, /Customers, Merchants & GALX Operator/i);
  assert.match(condJoined, /Mutual Message Blocking/i);
  assert.match(condJoined, /24-hour messaging cooldown/i);
  assert.match(condJoined, /GALX Trust & Safety/i);
  assert.match(condJoined, /Official Staff Verification & Anti-Impersonation Guardrails/i);
  assert.match(condJoined, /GALX staff will NEVER direct-message you asking for passwords/i);
  assert.match(condJoined, /Zero-Tolerance Anti-Fraud, Phishing & Off-Platform Payment Ban/i);

  for (const aliasSlug of ["safety", "fraud"]) {
    const aliasJoined = buildDynamicPageContent(
      aliasSlug,
      "Acme Goods",
      "acme",
      "Crafted hardware",
      "USD",
      "help@acme.example",
      [],
    )
      .sections.map((s) => `${s.heading} ${s.body}`)
      .join("\n");
    assert.match(aliasJoined, /Official Staff Verification & Anti-Impersonation Guardrails/i);
    assert.match(aliasJoined, /off-platform/i);
  }

  const termsJoined = buildDynamicPageContent(
    "terms",
    "Acme Goods",
    "acme",
    "",
    "USD",
    "help@acme.example",
    [],
  )
    .sections.map((s) => s.body)
    .join("\n");
  assert.match(termsJoined, /neutral service provider/i);
  assert.match(termsJoined, /Copyright & DMCA Policy/i);
  assert.match(termsJoined, /impersonate GALX staff/i);
  assert.match(termsJoined, /GALX\.ai/);
  assert.match(termsJoined, /GALX LLC/);
  assert.match(termsJoined, /CC0 1\.0 Universal Public Domain Dedication/);
  assert.match(termsJoined, /support@galx\.ai/);
  assert.doesNotMatch(termsJoined, /\bmage\b|mage\.space|ollano/i);

  assert.equal(ROUTES.terms, "/terms");
  assert.equal(detectSurface("/terms"), "landing");
  assert.equal(GALX_SERVICE_AGREEMENT_META.operator, "GALX LLC");
  assert.equal(GALX_SERVICE_AGREEMENT_META.platform, "GALX.ai");
  assert.ok(GALX_SERVICE_AGREEMENTS.length >= 20);
  const serviceText = GALX_SERVICE_AGREEMENTS.map((s) => `${s.heading}\n${s.body}`).join("\n");
  assert.doesNotMatch(serviceText, /\bmage\b|mage\.space|ollano/i);

  const refNow = new Date(Date.UTC(2026, 10, 19));
  assert.equal(validateAndComputeAge(2000, 11, 19, 18, refNow).ok, true);
  assert.equal(validateAndComputeAge(2008, 11, 19, 18, refNow).ok, true);
  const underage = validateAndComputeAge(2008, 11, 20, 18, refNow);
  assert.equal(underage.ok, false);
  assert.equal(underage.underage, true);
  assert.equal(validateAndComputeAge(2025, 2, 30, 18, refNow).ok, false);

  const privacyJoined = buildDynamicPageContent(
    "privacy",
    "Acme Goods",
    "acme",
    "",
    "USD",
    "help@acme.example",
    [],
  )
    .sections.map((s) => s.body)
    .join("\n");
  assert.match(privacyJoined, /Data Controller/i);
  assert.match(privacyJoined, /anti-abuse screening/i);

  const categories = REPORT_CATEGORY_OPTIONS.map((o) => o.value);
  assert.equal(categories.length, 8);
  assert.ok(categories.includes("copyright_ip"));
  assert.ok(categories.includes("harassment_abuse"));
  assert.ok(categories.includes("direct_message_abuse"));
  const impersonationOpt = REPORT_CATEGORY_OPTIONS.find((o) => o.value === "impersonation");
  const scamOpt = REPORT_CATEGORY_OPTIONS.find((o) => o.value === "spam_scam");
  assert.equal(impersonationOpt?.severityHint, "high");
  assert.match(impersonationOpt?.routingLabel ?? "", /GALX Trust & Safety/i);
  assert.equal(scamOpt?.severityHint, "high");
  assert.match(scamOpt?.routingLabel ?? "", /GALX Anti-Fraud/i);

  const cfg = parseStorefrontConfig(null);
  const autoPages = buildAutoStorefrontPages(cfg, []);
  const slugs = autoPages.map((p) => p.slug);
  assert.ok(slugs.includes("copyright"));
  assert.ok(slugs.includes("conduct"));
  assert.ok(slugs.includes("terms"));
  assert.ok(slugs.includes("privacy"));
});

test("compliance types include media as a first-class report target", async () => {
  const complianceSource = await import("node:fs/promises").then((fs) =>
    fs.readFile(new URL("../src/types/compliance.ts", import.meta.url), "utf8"),
  );
  assert.match(complianceSource, /"media"/);
  const modalSource = await import("node:fs/promises").then((fs) =>
    fs.readFile(new URL("../src/components/ui/ComplianceReportModal.tsx", import.meta.url), "utf8"),
  );
  assert.match(modalSource, /media:\s*"Audio \/ Video Media"/);
});

test("grouped navigation IA covers all 22 console routes and 8 admin routes with breadcrumbs", () => {
  assert.equal(CONSOLE_NAV_GROUPS.length, 5);
  assert.equal(ALL_CONSOLE_NAV_ITEMS.length, 22);
  assert.equal(ADMIN_NAV_GROUPS.length, 3);
  assert.equal(ALL_ADMIN_NAV_ITEMS.length, 8);

  const appsCrumb = resolveRouteBreadcrumb(ROUTES.consoleApps);
  assert.equal(appsCrumb?.surfaceLabel, "Console");
  assert.equal(appsCrumb?.groupLabel, "Online Store & Settings");
  assert.equal(appsCrumb?.pageLabel, "Apps");

  const zenithCrumb = resolveRouteBreadcrumb("/console/zenith");
  assert.equal(zenithCrumb?.surfaceLabel, "Console");
  assert.equal(zenithCrumb?.groupLabel, "Home");
  assert.equal(zenithCrumb?.pageLabel, "Zenith AI");

  const defaultCfg = parseStorefrontConfig(null);
  assert.equal(defaultCfg.strictWcagMode, true);

  const productsCrumb = resolveRouteBreadcrumb("/console/products");
  assert.equal(productsCrumb?.surfaceLabel, "Console");
  assert.equal(productsCrumb?.groupLabel, "Commerce");
  assert.equal(productsCrumb?.pageLabel, "Products");

  const billingCrumb = resolveRouteBreadcrumb("/console/billing");
  assert.equal(billingCrumb?.surfaceLabel, "Console");
  assert.equal(billingCrumb?.groupLabel, "Online Store & Settings");
  assert.equal(billingCrumb?.pageLabel, "Billing & Payouts");

  const billingPayoutsCrumb = resolveRouteBreadcrumb("/console/billing/payouts");
  assert.equal(billingPayoutsCrumb?.surfaceLabel, "Console");
  assert.equal(billingPayoutsCrumb?.groupLabel, "Billing & Payouts");
  assert.equal(billingPayoutsCrumb?.pageLabel, "Stripe Connect Payouts");

  const billingPlansCrumb = resolveRouteBreadcrumb("/console/billing/plans");
  assert.equal(billingPlansCrumb?.pageLabel, "Plans & Usage");

  const billingInvoicesCrumb = resolveRouteBreadcrumb("/console/billing/invoices");
  assert.equal(billingInvoicesCrumb?.pageLabel, "Fees & Invoices");

  const mediaCrumb = resolveRouteBreadcrumb("/console/media/");
  assert.equal(mediaCrumb?.groupLabel, "Media & Digital");
  assert.equal(mediaCrumb?.pageLabel, "Media Studio");

  const adminCrumb = resolveRouteBreadcrumb("/galx/admin/compliance");
  assert.equal(adminCrumb?.surfaceLabel, "Platform Admin");
  assert.equal(adminCrumb?.groupLabel, "Governance & Trust");

  assert.equal(resolveRouteBreadcrumb("/"), null);
});
