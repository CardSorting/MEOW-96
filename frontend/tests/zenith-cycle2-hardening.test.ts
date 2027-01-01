// [LAYER: UI]
import assert from "node:assert/strict";
import test from "node:test";
import { shouldEmitSessionExpired } from "../src/api/http.ts";
import {
  normalizeCmsProduct,
  normalizeOpsOverviewSnapshot,
} from "../src/api/product-normalizer.ts";
import { resolveCdnImageUrl } from "../src/lib/cdn.ts";
import { safeDecodeUriSegment } from "../src/lib/seo.ts";
import { sanitizeExternalUrl } from "../src/lib/socials.ts";
import {
  clearSessionSettings,
  loadConsolePortalToken,
  loadStorefrontToken,
  saveConsolePortalToken,
  saveSettings,
  saveStorefrontToken,
} from "../src/lib/storage.ts";

function installMockStorage() {
  const local = new Map<string, string>();
  const session = new Map<string, string>();
  const wrap = (m: Map<string, string>) => ({
    get length() {
      return m.size;
    },
    key(i: number) {
      return Array.from(m.keys())[i] ?? null;
    },
    getItem(k: string) {
      return m.get(k) ?? null;
    },
    setItem(k: string, v: string) {
      m.set(k, String(v));
    },
    removeItem(k: string) {
      m.delete(k);
    },
    clear() {
      m.clear();
    },
  });
  Object.defineProperty(globalThis, "localStorage", {
    value: wrap(local),
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, "sessionStorage", {
    value: wrap(session),
    configurable: true,
    writable: true,
  });
  return { local, session };
}

test("Cycle 2: resolveCdnImageUrl and sanitizeExternalUrl block protocol-relative, SVG data URIs, scripts, and credentials", () => {
  assert.equal(resolveCdnImageUrl("//evil.example/steal.png"), "");
  assert.equal(resolveCdnImageUrl("/\\evil.example"), "");
  assert.equal(resolveCdnImageUrl("data:image/svg+xml;utf8,<svg/>"), "");
  assert.equal(resolveCdnImageUrl("data:image/png;base64,iVBORw0=="), "data:image/png;base64,iVBORw0==");
  assert.equal(resolveCdnImageUrl("/v1/cms/sites/acme/cdn/digital/a.png"), "/v1/cms/sites/acme/cdn/digital/a.png");

  assert.equal(sanitizeExternalUrl("javascript:alert(1)"), null);
  assert.equal(sanitizeExternalUrl("data:text/html,<script>1</script>"), null);
  assert.equal(sanitizeExternalUrl("//evil.example/phish"), null);
  assert.equal(sanitizeExternalUrl("https://user:pass@evil.example/x"), null);
  assert.equal(sanitizeExternalUrl("https://docs.example.com/ok"), "https://docs.example.com/ok");
});

test("Cycle 2: shouldEmitSessionExpired suppresses platform logout on portal, auth, digital, and opt-out requests", () => {
  const { local, session } = installMockStorage();
  saveSettings({
    apiBaseUrl: "",
    bearerToken: "gx_plat_tok",
    tenantId: "ten_1",
    activeStoreSlug: "acme",
    themeMode: "light",
    sessionActive: true,
  });

  assert.equal(
    shouldEmitSessionExpired("/v1/cms/apps", { Authorization: "Bearer gx_plat_tok" }),
    true,
  );
  assert.equal(
    shouldEmitSessionExpired(
      "/v1/cms/sites/acme/ops/overview",
      { "x-portal-token": "cadm_1" },
      { suppressSessionExpired: true },
    ),
    false,
  );
  assert.equal(
    shouldEmitSessionExpired(
      "/v1/cms/sites/acme/digital/media/m1",
      {},
      { requireAuth: false },
    ),
    false,
  );
  assert.equal(
    shouldEmitSessionExpired("/v1/cms/sites/acme/auth/me", { Authorization: "Bearer cusr_1" }),
    false,
  );

  // Storage isolation (#18): secrets never touch localStorage
  saveConsolePortalToken("acme", "cadm_secret_1");
  saveStorefrontToken("acme", "cusr_secret_1");
  assert.equal(loadConsolePortalToken("acme"), "cadm_secret_1");
  assert.equal(loadStorefrontToken("acme"), "cusr_secret_1");
  const rawLocalSettings = JSON.parse(local.get("galx_platform_settings") || "{}");
  assert.equal(rawLocalSettings.bearerToken, "");
  assert.equal(local.has("galx_console_portal_token:acme"), false);
  assert.equal(local.has("galx_storefront_token:acme"), false);
  assert.equal(session.get("galx_console_portal_token:acme"), "cadm_secret_1");

  const cleared = clearSessionSettings();
  assert.equal(cleared.bearerToken, "");
  assert.equal(loadConsolePortalToken("acme"), "");
});

test("Cycle 2: normalizeCmsProduct, normalizeOpsOverviewSnapshot, and safeDecodeUriSegment align Rust schemas safely", () => {
  const normalized = normalizeCmsProduct(
    {
      product_id: "prd_1",
      slug: "widget-1",
      title: "Widget",
      category: "Hardware",
      price_cents: 1500,
      currency: "USD",
      publish_state: "published",
      available_qty: 0,
      draft_content: {
        title: "Widget",
        description_html: "<p>Draft desc</p>",
        seo_description: "Draft summary",
        media: [{ media_id: "m_draft", url: "/v1/cms/sites/s/cdn/draft.png", alt_text: "Draft", sort_order: 0 }],
      },
      published_snapshot: {
        slug: "widget-1",
        content: {
          title: "Widget",
          description_html: "<p>Published desc</p>",
          seo_description: "Published summary",
          media: [{ media_id: "m_pub", url: "/v1/cms/sites/s/cdn/pub.png", alt_text: "Pub", sort_order: 0 }],
        },
      },
    },
    "acme",
    true,
  );
  assert.equal(normalized.media?.[0]?.media_id, "m_pub");
  assert.equal(normalized.description, "<p>Published desc</p>");
  assert.equal(normalized.summary, "Published summary");
  assert.equal(normalized.available_qty, 0);
  assert.equal(normalized.active, true);

  const ov = normalizeOpsOverviewSnapshot(
    {
      site_slug: "acme",
      products: [{ product_id: "prd_1", site_slug: "acme", sku: "SKU-1", title: "W", summary: "", category: "G", price_cents: 500, currency: "EUR", active: true, created_at: "2026-01-01T00:00:00Z" }],
      inventory: [{ product_id: "prd_1", sku: "", on_hand: 10, reserved: 3, damaged: 1, quarantined: 1, updated_at: "2026-01-01T00:00:00Z" } as never],
      orders: [
        { order_id: "ord_1", site_slug: "acme", customer_id: "cus_1", status: "paid", fulfillment_status: "pending", payment_status: "captured", items: [], subtotal_cents: 1000, discount_cents: 0, shipping_cents: 0, tax_cents: 0, total_cents: 1000, created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" } as never,
      ],
      customers: [{ customer_id: "cus_1", site_slug: "acme", email: "a@b.c", name: "Ada", segment: "vip", created_at: "2026-01-01T00:00:00Z" } as never],
      refunds: [{ refund_id: "ref_1", order_id: "ord_1", payment_id: "pay_1", amount_cents: 250, reason: "partial", approved_by_user_id: "u1", status: "succeeded", created_at: "2026-01-01T00:00:00Z" }],
    },
    "acme",
  );
  assert.equal(ov.inventory[0].available, 5);
  assert.equal(ov.inventory[0].reorder_point, 5);
  assert.equal(ov.inventory[0].sku, "SKU-1");
  assert.equal(ov.orders[0].refunded_cents, 250);
  assert.equal(ov.orders[0].currency, "EUR");
  assert.equal(ov.customers[0].orders_count, 1);
  assert.equal(ov.customers[0].lifetime_value_cents, 1000);

  assert.equal(safeDecodeUriSegment("%E0%A4%A"), "%E0%A4%A");
  assert.equal(safeDecodeUriSegment("Hello%20World"), "Hello World");
});
