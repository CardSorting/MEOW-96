// [LAYER: UI]
import assert from "node:assert/strict";
import test from "node:test";
import {
  ADMIN_NAV_GROUPS,
  resolveRouteBreadcrumb,
  resolveStorefrontBreadcrumb,
} from "../src/lib/navigation.ts";
import { formatStatusLabel, statusTone } from "../src/lib/status.ts";
import { buildPirateShipOrdersCsv } from "../src/lib/shipping-helpers.ts";
import { loadOrCreateUnifiedViewerKey } from "../src/api/viewer-headers.ts";

test("resolveRouteBreadcrumb returns clickable hierarchy and disambiguated admin groups", () => {
  assert.equal(ADMIN_NAV_GROUPS[0].title, "Fleet & Access");

  const tenants = resolveRouteBreadcrumb("/galx/admin/tenants");
  assert.ok(tenants);
  assert.equal(tenants.surfaceLabel, "Platform Admin");
  assert.equal(tenants.surfaceTo, "/galx/admin");
  assert.equal(tenants.groupLabel, "Fleet & Access");
  assert.equal(tenants.groupTo, "/galx/admin");
  assert.equal(tenants.pageLabel, "Tenants");

  const compliance = resolveRouteBreadcrumb("/galx/admin/compliance");
  assert.ok(compliance);
  assert.equal(compliance.groupLabel, "Governance & Trust");
  assert.equal(compliance.groupTo, "/galx/admin/compliance");

  const products = resolveRouteBreadcrumb("/console/products");
  assert.ok(products);
  assert.equal(products.surfaceLabel, "Console");
  assert.equal(products.surfaceTo, "/console/overview");
  assert.equal(products.groupLabel, "Commerce");
  assert.equal(products.groupTo, "/console/orders");
  assert.equal(products.pageLabel, "Products");

  assert.equal(resolveRouteBreadcrumb("/"), null);
  assert.equal(resolveRouteBreadcrumb("/discover"), null);

  const orderDetail = resolveRouteBreadcrumb("/console/orders/ord_42");
  assert.equal(orderDetail?.groupLabel, "Orders");
  assert.equal(orderDetail?.groupTo, "/console/orders");
  assert.equal(orderDetail?.pageLabel, "Order ord_42");

  const customerDetail = resolveRouteBreadcrumb("/console/customers/cus_99");
  assert.equal(customerDetail?.groupLabel, "Customers");
  assert.equal(customerDetail?.groupTo, "/console/customers");
  assert.equal(customerDetail?.pageLabel, "Customer Profile");

  const collectionDetail = resolveRouteBreadcrumb("/console/collections/Trading%20Cards");
  assert.equal(collectionDetail?.groupLabel, "Collections");
  assert.equal(collectionDetail?.groupTo, "/console/collections");
  assert.equal(collectionDetail?.pageLabel, "Trading Cards");

  const supplierDetail = resolveRouteBreadcrumb("/console/suppliers/sup_7");
  assert.equal(supplierDetail?.groupLabel, "Suppliers");
  assert.equal(supplierDetail?.groupTo, "/console/suppliers");
  assert.equal(supplierDetail?.pageLabel, "Supplier Profile");

  const supportTicket = resolveRouteBreadcrumb("/console/support/tkt_12");
  assert.equal(supportTicket?.groupLabel, "Support");
  assert.equal(supportTicket?.groupTo, "/console/support");
  assert.equal(supportTicket?.pageLabel, "Ticket tkt_12");

  const dmThread = resolveRouteBreadcrumb("/console/messages/thd_88");
  assert.equal(dmThread?.groupLabel, "Messages");
  assert.equal(dmThread?.groupTo, "/console/messages");
  assert.equal(dmThread?.pageLabel, "Conversation");

  assert.equal(resolveRouteBreadcrumb("/console/storefront/modules")?.pageLabel, "Modules & Features");
  assert.equal(resolveRouteBreadcrumb("/console/settings/discounts")?.pageLabel, "Discounts");
  assert.equal(resolveRouteBreadcrumb("/console/media/albums")?.pageLabel, "Albums & Releases");
  assert.equal(resolveRouteBreadcrumb("/console/digital/microapps")?.pageLabel, "GitHub Micro-Apps");
  assert.equal(resolveRouteBreadcrumb("/console/ebooks/compose")?.pageLabel, "Write Manuscript");
  assert.equal(resolveRouteBreadcrumb("/console/compliance/policy")?.pageLabel, "DM Policy & Copyright");
});

test("resolveStorefrontBreadcrumb maps customer deep routes cleanly and returns null at store home and catalog", () => {
  assert.equal(resolveStorefrontBreadcrumb("/store/sora-ink", "sora-ink", "Sora Ink"), null);
  assert.equal(resolveStorefrontBreadcrumb("/store/sora-ink/", "sora-ink", "Sora Ink"), null);
  assert.equal(resolveStorefrontBreadcrumb("/store/sora-ink/products", "sora-ink", "Sora Ink"), null);

  const track = resolveStorefrontBreadcrumb("/store/sora-ink/track", "sora-ink", "Sora Ink");
  assert.deepEqual(track, [
    { label: "Sora Ink", to: "/store/sora-ink" },
    { label: "Track Order" },
  ]);

  const compliancePolicy = resolveStorefrontBreadcrumb(
    "/store/sora-ink/pages/copyright",
    "sora-ink",
    "Sora Ink",
  );
  assert.deepEqual(compliancePolicy, [
    { label: "Sora Ink", to: "/store/sora-ink" },
    { label: "Copyright & DMCA" },
  ]);

  const order = resolveStorefrontBreadcrumb(
    "/store/sora-ink/orders/ord_123",
    "sora-ink",
    "Sora Ink",
  );
  assert.deepEqual(order, [
    { label: "Sora Ink", to: "/store/sora-ink" },
    { label: "Account", to: "/store/sora-ink/account" },
    { label: "Order ord_123" },
  ]);
});

test("statusTone and formatStatusLabel classify and humanize operational & compliance states", () => {
  assert.equal(statusTone("published"), "success");
  assert.equal(statusTone("action_taken"), "success");
  assert.equal(statusTone("draft"), "warning");
  assert.equal(statusTone("under_review"), "warning");
  assert.equal(statusTone("half_open"), "warning");
  assert.equal(statusTone("low_stock"), "warning");
  assert.equal(statusTone("decommissioned"), "destructive");
  assert.equal(statusTone("harassment_abuse"), "neutral");
  assert.equal(statusTone(""), "neutral");
  assert.equal(statusTone(null), "neutral");

  assert.equal(formatStatusLabel("action_taken"), "Action Taken");
  assert.equal(formatStatusLabel("harassment_abuse"), "Harassment Abuse");
  assert.equal(formatStatusLabel("half_open"), "Half Open");
  assert.equal(formatStatusLabel("under_review"), "Under Review");
  assert.equal(formatStatusLabel("dmca_report"), "DMCA Report");
  assert.equal(formatStatusLabel("r2_api_ppv"), "R2 API PPV");
  assert.equal(formatStatusLabel(""), "Unknown");
  assert.equal(formatStatusLabel(undefined), "Unknown");
});

test("buildPirateShipOrdersCsv formats bulk shipping export and neutralizes CSV formulas", () => {
  const csv = buildPirateShipOrdersCsv(
    [
      {
        order_id: "ord_101",
        site_slug: "acme",
        customer_id: "cus_1",
        status: "paid",
        fulfillment_status: "unfulfilled",
        payment_status: "captured",
        items: [
          {
            product_id: "p1",
            sku: "SKU-1",
            title: "Museum Print",
            quantity: 2,
            unit_price_cents: 1500,
            line_total_cents: 3000,
          },
        ],
        subtotal_cents: 3000,
        discount_cents: 0,
        shipping_cents: 500,
        tax_cents: 0,
        total_cents: 3500,
        refunded_cents: 0,
        currency: "USD",
        shipping_address: {
          label: "Home",
          line1: "100 Market St",
          city: "Austin",
          postal_code: "78701",
          country: "US",
        },
        created_at: "2026-11-21T10:00:00Z",
        updated_at: "2026-11-21T10:00:00Z",
      },
    ],
    new Map([
      [
        "cus_1",
        {
          customer_id: "cus_1",
          site_slug: "acme",
          email: "buyer@example.com",
          name: "=HYPERLINK(\"evil\")",
          segment: "standard",
          orders_count: 1,
          lifetime_value_cents: 3500,
          lifetime_spend_cents: 3500,
          created_at: "2026-11-21T10:00:00Z",
          updated_at: "2026-11-21T10:00:00Z",
        },
      ],
    ]),
  );
  const lines = csv.split("\r\n");
  assert.equal(lines.length, 2);
  assert.match(lines[0], /^Order ID,Recipient Name,Email,Address Line 1/);
  assert.match(lines[1], /^ord_101,"'=HYPERLINK\(""evil""\)",buyer@example\.com,100 Market St,Austin,78701,US/);
  assert.match(lines[1], /2x Museum Print \(SKU-1\),2,35\.00,USD/);
});

test("loadOrCreateUnifiedViewerKey migrates legacy digital viewer key and generates deterministic unified key", () => {
  const backing = new Map<string, string>([
    ["galxai_digital_viewer_sora", "v_legacy_token_123"],
  ]);
  const mockStorage = {
    getItem: (k: string) => backing.get(k) ?? null,
    setItem: (k: string, v: string) => {
      backing.set(k, v);
    },
  };
  assert.equal(loadOrCreateUnifiedViewerKey("sora", mockStorage), "v_legacy_token_123");
  assert.equal(backing.get("galxai_viewer_sora"), "v_legacy_token_123");

  const freshKey = loadOrCreateUnifiedViewerKey("nova", mockStorage);
  assert.match(freshKey, /^vw_/);
  assert.equal(backing.get("galxai_viewer_nova"), freshKey);
});
