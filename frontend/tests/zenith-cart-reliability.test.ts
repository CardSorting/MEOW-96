// [LAYER: UI]
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { EN_MESSAGES } from "../src/i18n/packs/en.ts";
import {
  clearStorefrontViewerStorage,
  loadStorefrontToken,
  saveStorefrontToken,
} from "../src/lib/storage.ts";
import {
  buildCheckoutSignature,
  getOrCreateCheckoutIdempotencyKey,
  hasPendingCheckoutRecovery,
  loadConfirmedPaymentIntent,
  saveConfirmedPaymentIntent,
} from "../src/lib/checkout-storage.ts";

const hereDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(hereDir, "../..");

function installMockWebStorage() {
  const ssMap = new Map<string, string>();
  const lsMap = new Map<string, string>();
  const make = (map: Map<string, string>) => ({
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, String(v)); },
    removeItem: (k: string) => { map.delete(k); },
    clear: () => map.clear(),
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    get length() { return map.size; },
  });
  Object.defineProperty(globalThis, "sessionStorage", { value: make(ssMap), configurable: true, writable: true });
  Object.defineProperty(globalThis, "localStorage", { value: make(lsMap), configurable: true, writable: true });
  return { ssMap, lsMap };
}

test("F-FE-01: clearStorefrontViewerStorage wipes checkout idempotency and PI keys from sessionStorage", () => {
  const { ssMap } = installMockWebStorage();
  saveStorefrontToken("acme", "cusr_tok_a");
  const sig = "sig_abc_1";
  getOrCreateCheckoutIdempotencyKey("acme", sig);
  saveConfirmedPaymentIntent("acme", sig, "pi_user_a_001");
  assert.equal(loadConfirmedPaymentIntent("acme", sig), "pi_user_a_001");

  clearStorefrontViewerStorage("acme");
  assert.equal(loadStorefrontToken("acme"), "");
  assert.equal(loadConfirmedPaymentIntent("acme", sig), undefined);
  assert.equal(
    Array.from(ssMap.keys()).some((k) => k.startsWith("galx_checkout_")),
    false,
  );
});

test("F-UI-01 & F-FE-02 & F-PAY-03: Frontend confirmation, session-expired recovery, and raw card fallback removal contracts", () => {
  const confirmSrc = fs.readFileSync(
    path.join(repoRoot, "frontend/src/pages/storefront/StoreOrderConfirmationPage.tsx"),
    "utf8",
  );
  assert.match(confirmSrc, /isSettled/);
  assert.ok(
    /Pending Verification/.test(confirmSrc) ||
      (confirmSrc.includes("isPendingVerification") &&
        confirmSrc.includes("store.ext.checkout.paymentPending") &&
        /payment pending/i.test(EN_MESSAGES["store.ext.checkout.paymentPending"])),
  );
  assert.match(confirmSrc, /formatStatusLabel\(order\.payment_status\)/);

  const checkoutSrc = fs.readFileSync(
    path.join(repoRoot, "frontend/src/pages/storefront/StoreCheckoutPage.tsx"),
    "utf8",
  );
  assert.match(checkoutSrc, /piStatus !== "succeeded" && piStatus !== "requires_capture"/);
  assert.ok(
    /Payment pending verification/.test(checkoutSrc) ||
      (checkoutSrc.includes("store.ext.checkout.paymentPending") &&
        /payment pending/i.test(EN_MESSAGES["store.ext.checkout.paymentPending"])),
  );

  const cardSectionSrc = fs.readFileSync(
    path.join(repoRoot, "frontend/src/components/ui/StripeCardSection.tsx"),
    "utf8",
  );
  assert.match(cardSectionSrc, /stripeConfig\.isLiveConfigured \|\| stripeLoading \|\| stripeLoadError/);

  const httpSrc = fs.readFileSync(
    path.join(repoRoot, "frontend/src/api/http.ts"),
    "utf8",
  );
  assert.match(httpSrc, /PORTAL_SESSION_EXPIRED_EVENT/);

  const layoutSrc = fs.readFileSync(
    path.join(repoRoot, "frontend/src/layouts/StorefrontLayout.tsx"),
    "utf8",
  );
  assert.match(layoutSrc, /PORTAL_SESSION_EXPIRED_EVENT/);
});

test("A-FE-01: Checkout signature completeness, recovery detection, Idempotency-Key header, double-submit ref, polling & cross-tab sync", () => {
  installMockWebStorage();
  const baseSig = buildCheckoutSignature({
    cartId: "cart_1",
    currency: "USD",
    subtotalCents: 2000,
    discountCents: 0,
    shippingCents: 500,
    promoCode: "SAVE10",
    deliveryMethod: "standard",
    guestEmail: "a@example.com",
    items: [{ product_id: "p1", quantity: 1 }],
  });
  const emailChangedSig = buildCheckoutSignature({
    cartId: "cart_1",
    currency: "USD",
    subtotalCents: 2000,
    discountCents: 0,
    shippingCents: 500,
    promoCode: "SAVE10",
    deliveryMethod: "standard",
    guestEmail: "b@example.com",
    items: [{ product_id: "p1", quantity: 1 }],
  });
  const deliveryChangedSig = buildCheckoutSignature({
    cartId: "cart_1",
    currency: "USD",
    subtotalCents: 2000,
    discountCents: 0,
    shippingCents: 500,
    promoCode: "SAVE10",
    deliveryMethod: "local_pickup",
    guestEmail: "a@example.com",
    items: [{ product_id: "p1", quantity: 1 }],
  });
  assert.notEqual(baseSig, emailChangedSig);
  assert.notEqual(baseSig, deliveryChangedSig);
  assert.equal(hasPendingCheckoutRecovery("acme"), false);
  getOrCreateCheckoutIdempotencyKey("acme", baseSig);
  assert.equal(hasPendingCheckoutRecovery("acme"), true);

  const apiSrc = fs.readFileSync(path.join(repoRoot, "frontend/src/api/storefront.ts"), "utf8");
  assert.match(apiSrc, /"Idempotency-Key": idem/);

  const checkoutSrc = fs.readFileSync(
    path.join(repoRoot, "frontend/src/pages/storefront/StoreCheckoutPage.tsx"),
    "utf8",
  );
  assert.match(checkoutSrc, /submittingRef\.current/);
  assert.match(checkoutSrc, /hasPendingCheckoutRecovery/);
  assert.match(checkoutSrc, /confirmedPi\.signature !== checkoutSignature/);

  const confirmSrc = fs.readFileSync(
    path.join(repoRoot, "frontend/src/pages/storefront/StoreOrderConfirmationPage.tsx"),
    "utf8",
  );
  assert.match(confirmSrc, /window\.setInterval/);
  assert.ok(
    /Refresh status/i.test(confirmSrc) ||
      (confirmSrc.includes("report.refreshStatus") &&
        /refresh status/i.test(EN_MESSAGES["report.refreshStatus"])),
  );
  const earlyReturnIdx = confirmSrc.indexOf("if (loading) return");
  assert.ok(earlyReturnIdx > 0, "expected early loading return in StoreOrderConfirmationPage");
  assert.ok(
    confirmSrc.lastIndexOf("useEffect(") < earlyReturnIdx,
    "all React hooks in StoreOrderConfirmationPage must precede conditional returns",
  );

  const layoutSrc = fs.readFileSync(
    path.join(repoRoot, "frontend/src/layouts/StorefrontLayout.tsx"),
    "utf8",
  );
  assert.match(layoutSrc, /cartReqSeqRef/);
  assert.match(layoutSrc, /addEventListener\("storage"/);
});

test("Deputy Acceptance: normalizeCmsProduct maps Rust variant label/attributes/retired fields cleanly", async () => {
  const { normalizeCmsProduct } = await import("../src/api/product-normalizer.ts");
  const normalized = normalizeCmsProduct(
    {
      product_id: "prod_var_1",
      title: "Studio Jacket",
      price_cents: 4500,
      variants: [
        {
          variant_id: "var_sm",
          sku: "JKT-S",
          label: "Small",
          price_cents: 4500,
          attributes: { size: "S" },
          retired: false,
        },
        {
          variant_id: "var_lg",
          sku: "JKT-L",
          label: "Large",
          price_cents: 4900,
          attributes: { size: "L" },
          retired: false,
        },
        {
          variant_id: "var_old",
          sku: "JKT-XS",
          label: "XS Retired",
          price_cents: 4500,
          attributes: { size: "XS" },
          retired: true,
        },
      ],
    },
    "acme",
    true,
  );
  assert.equal(normalized.variants?.length, 2);
  assert.equal(normalized.variants?.[0]?.title, "Small");
  assert.equal(normalized.variants?.[1]?.title, "Large");
  assert.deepEqual(normalized.variants?.[1]?.options, { size: "L" });
});
