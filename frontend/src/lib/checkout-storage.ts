// [LAYER: UI]
import { writeStorageJson } from "./ops-storage-helpers.ts";

export const SHIPPING_OPTIONS = [
  {
    id: "standard",
    label: "Standard Shipping",
    eta: "4–6 business days",
    cents: 0,
  },
  {
    id: "express",
    label: "Express Shipping",
    eta: "2–3 business days",
    cents: 1200,
  },
  {
    id: "overnight",
    label: "Overnight Priority",
    eta: "Next business day",
    cents: 2500,
  },
] as const;

export type CheckoutShippingId =
  | (typeof SHIPPING_OPTIONS)[number]["id"]
  | "local_courier_uber"
  | "local_delivery_self"
  | "local_pickup";

export function resolveCheckoutShippingSummary(
  shippingId: CheckoutShippingId,
  isDigitalOnly: boolean,
  localQuoteCents: number | null | undefined,
  labels?: Partial<Record<CheckoutShippingId | "digital", string>>,
): { cents: number; label: string } {
  if (isDigitalOnly) {
    return { cents: 0, label: labels?.digital || "Instant Digital Delivery" };
  }
  if (shippingId === "local_pickup") {
    return { cents: 0, label: labels?.local_pickup || "Local Store Pickup (Free)" };
  }
  if (shippingId === "local_courier_uber") {
    return {
      cents: typeof localQuoteCents === "number" ? Math.max(0, localQuoteCents) : 0,
      label: labels?.local_courier_uber || "Local Same-Day Courier (Uber Direct)",
    };
  }
  if (shippingId === "local_delivery_self") {
    return {
      cents: typeof localQuoteCents === "number" ? Math.max(0, localQuoteCents) : 0,
      label: labels?.local_delivery_self || "Local Store Delivery",
    };
  }
  const active = SHIPPING_OPTIONS.find((s) => s.id === shippingId) ?? SHIPPING_OPTIONS[0];
  return { cents: active.cents, label: labels?.[active.id] || active.label };
}

export const TAX_BPS = 825; // 8.25% estimated tax
const SAVED_ADDR_PREFIX = "galx_checkout_addr:";

export interface SavedAddress {
  name: string;
  email: string;
  line1: string;
  line2: string;
  city: string;
  region: string;
  postalCode: string;
  country: string;
  phone?: string;
  deliveryInstructions?: string;
}

export interface StoredPromoCode {
  code: string;
  discount_cents: number;
  kind?: "percent_bps" | "fixed_cents";
  value?: number;
  min_order_cents?: number;
  max_discount_cents?: number;
}

function formatCentsSimple(cents: number, currency = "USD"): string {
  const safe = Number.isFinite(cents) ? cents : 0;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency.toUpperCase(),
    }).format(safe / 100);
  } catch {
    return `$${(safe / 100).toFixed(2)}`;
  }
}

export function formatPromoOfferLabel(
  promo: Pick<StoredPromoCode, "kind" | "value" | "max_discount_cents">,
  currency = "USD",
): string | null {
  if (promo.kind === "percent_bps" && typeof promo.value === "number" && promo.value > 0) {
    const pct = Math.round(promo.value / 100);
    if (typeof promo.max_discount_cents === "number" && promo.max_discount_cents > 0) {
      return `${pct}% off (up to ${formatCentsSimple(promo.max_discount_cents, currency)})`;
    }
    return `${pct}% off`;
  }
  if (promo.kind === "fixed_cents" && typeof promo.value === "number" && promo.value > 0) {
    return `${formatCentsSimple(promo.value, currency)} off`;
  }
  return null;
}

export function formatFriendlyPromoError(rawMessage: string, currency = "USD"): string {
  const msg = rawMessage.trim();
  if (!msg) return "This promo code could not be applied. Please check and try again.";

  const minMatch = /order subtotal\s+(\d+)\s+is below promotion minimum\s+(\d+)/i.exec(msg);
  if (minMatch) {
    const sub = Number.parseInt(minMatch[1], 10);
    const min = Number.parseInt(minMatch[2], 10);
    const diff = Math.max(0, min - sub);
    if (diff > 0) {
      return `Add ${formatCentsSimple(diff, currency)} more to your cart to use this code (minimum ${formatCentsSimple(min, currency)}).`;
    }
    return `Minimum order of ${formatCentsSimple(min, currency)} is required for this code.`;
  }

  const notFoundMatch = /promotion\s+'([^']+)'\s+not found/i.exec(msg);
  if (notFoundMatch) {
    return `We couldn't find promo code "${notFoundMatch[1]}". Double-check the spelling and try again.`;
  }

  if (/has expired/i.test(msg)) {
    return "This promo code has expired.";
  }
  if (/usage limit/i.test(msg)) {
    return "This promo code has reached its redemption limit.";
  }
  if (/is inactive/i.test(msg)) {
    return "This promo code is not currently active.";
  }
  if (/invalid promotion code format/i.test(msg)) {
    return "Promo codes may only contain letters, numbers, hyphens, or underscores.";
  }
  return msg;
}

export function loadSavedAddress(slug: string): Partial<SavedAddress> {
  try {
    const raw = localStorage.getItem(`${SAVED_ADDR_PREFIX}${slug}`);
    return raw ? (JSON.parse(raw) as Partial<SavedAddress>) : {};
  } catch {
    return {};
  }
}

export function persistSavedAddress(slug: string, addr: SavedAddress): void {
  writeStorageJson(`${SAVED_ADDR_PREFIX}${slug}`, addr);
}

export function loadSavedPromo(slug: string, cartId?: string | null): StoredPromoCode | null {
  if (typeof sessionStorage === "undefined") return null;
  try {
    const raw =
      (cartId ? sessionStorage.getItem(`galx_promo:${slug}:${cartId}`) : null) ??
      sessionStorage.getItem(`galx_promo:${slug}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      code?: unknown;
      discount_cents?: unknown;
      kind?: unknown;
      value?: unknown;
      min_order_cents?: unknown;
      max_discount_cents?: unknown;
    };
    if (typeof parsed.code === "string" && parsed.code.trim()) {
      return {
        code: parsed.code.trim().toUpperCase(),
        discount_cents: typeof parsed.discount_cents === "number" ? parsed.discount_cents : 0,
        ...(parsed.kind === "percent_bps" || parsed.kind === "fixed_cents" ? { kind: parsed.kind } : {}),
        ...(typeof parsed.value === "number" ? { value: parsed.value } : {}),
        ...(typeof parsed.min_order_cents === "number" ? { min_order_cents: parsed.min_order_cents } : {}),
        ...(typeof parsed.max_discount_cents === "number" ? { max_discount_cents: parsed.max_discount_cents } : {}),
      };
    }
  } catch {
    // ignore storage error
  }
  return null;
}

export function savePromo(
  slug: string,
  promo: StoredPromoCode,
  cartId?: string | null,
): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    const payload = JSON.stringify(promo);
    sessionStorage.setItem(`galx_promo:${slug}`, payload);
    if (cartId) {
      sessionStorage.setItem(`galx_promo:${slug}:${cartId}`, payload);
    }
  } catch {
    // ignore storage error
  }
}

export function clearSavedPromo(slug: string, cartId?: string | null): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.removeItem(`galx_promo:${slug}`);
    if (cartId) {
      sessionStorage.removeItem(`galx_promo:${slug}:${cartId}`);
    }
  } catch {
    // ignore storage error
  }
}

const CHECKOUT_IDEM_PREFIX = "galx_checkout_idem:";
const CHECKOUT_PI_PREFIX = "galx_checkout_pi:";

function hashCheckoutSignature(sig: string): string {
  let h = 2166136261;
  for (let i = 0; i < sig.length; i++) {
    h ^= sig.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

/**
 * Returns a stable idempotency key bound to `(slug, checkoutSignature)` in `sessionStorage`
 * so retries after temporary 503 capacity rejections or network timeouts never double-charge.
 */
export function getOrCreateCheckoutIdempotencyKey(slug: string, signature: string): string {
  const sigHash = hashCheckoutSignature(signature);
  const key = `${CHECKOUT_IDEM_PREFIX}${slug}:${sigHash}`;
  try {
    if (typeof sessionStorage !== "undefined") {
      const existing = sessionStorage.getItem(key);
      if (existing && existing.trim()) return existing.trim();
    }
  } catch {
    // fallback to fresh key
  }
  const suffix =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 16)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  const fresh = `chk_${sigHash}_${suffix}`;
  try {
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.setItem(key, fresh);
    }
  } catch {
    // ignore storage error
  }
  return fresh;
}

export function clearCheckoutIdempotencyKey(slug: string, signature: string): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    const sigHash = hashCheckoutSignature(signature);
    sessionStorage.removeItem(`${CHECKOUT_IDEM_PREFIX}${slug}:${sigHash}`);
    sessionStorage.removeItem(`${CHECKOUT_PI_PREFIX}${slug}:${sigHash}`);
  } catch {
    // ignore storage error
  }
}

export function loadConfirmedPaymentIntent(slug: string, signature: string): string | undefined {
  if (typeof sessionStorage === "undefined") return undefined;
  try {
    const val = sessionStorage.getItem(
      `${CHECKOUT_PI_PREFIX}${slug}:${hashCheckoutSignature(signature)}`,
    );
    return val && val.trim() ? val.trim() : undefined;
  } catch {
    return undefined;
  }
}

export function saveConfirmedPaymentIntent(
  slug: string,
  signature: string,
  intentId: string,
): void {
  if (typeof sessionStorage === "undefined" || !intentId.trim()) return;
  try {
    sessionStorage.setItem(
      `${CHECKOUT_PI_PREFIX}${slug}:${hashCheckoutSignature(signature)}`,
      intentId.trim(),
    );
  } catch {
    // ignore storage error
  }
}

export function hasPendingCheckoutRecovery(slug: string): boolean {
  if (typeof sessionStorage === "undefined") return false;
  try {
    const idemPrefix = `${CHECKOUT_IDEM_PREFIX}${slug}:`;
    const piPrefix = `${CHECKOUT_PI_PREFIX}${slug}:`;
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && (k.startsWith(idemPrefix) || k.startsWith(piPrefix))) {
        return true;
      }
    }
  } catch {
    // ignore storage error
  }
  return false;
}

export function buildCheckoutSignature(params: {
  cartId: string;
  currency?: string;
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  promoCode?: string;
  deliveryMethod?: string;
  deliveryQuoteId?: string;
  guestEmail?: string;
  items: Array<{ product_id: string; variant_id?: string | null; quantity: number }>;
}): string {
  const lines = params.items
    .map((i) => `${i.product_id}:${i.variant_id ?? ""}:${i.quantity}`)
    .join(",");
  return [
    params.cartId,
    (params.currency || "USD").toUpperCase(),
    params.subtotalCents,
    params.discountCents,
    params.shippingCents,
    (params.promoCode || "").toUpperCase(),
    params.deliveryMethod || "",
    params.deliveryQuoteId || "",
    (params.guestEmail || "").trim().toLowerCase(),
    lines,
  ].join(":");
}

export function validateCheckoutPaymentFields<B extends string>(params: {
  isFreeOrder: boolean;
  isDigitalOnly: boolean;
  usingStripeElements: boolean;
  stripeLoading: boolean;
  stripeLoadError: string | null;
  stripeLiveConfigured: boolean;
  stripeElComplete: boolean;
  cardNumber: string;
  cardExpiry: string;
  cardCvc: string;
  cardBrand: B;
  billingSameAsShipping: boolean;
  billingLine1: string;
  billingPostal: string;
  isValidLuhn: (n: string) => boolean;
  isValidExpiry: (e: string) => boolean;
  isValidCvc: (c: string, b: B) => boolean;
}): { field?: "number" | "expiry" | "cvc"; focusId?: string; message: string } | null {
  if (params.isFreeOrder) return null;
  if (
    !params.usingStripeElements &&
    (params.stripeLoading || Boolean(params.stripeLoadError) || params.stripeLiveConfigured)
  ) {
    return {
      field: "number",
      message:
        params.stripeLoadError ||
        "Encrypted Stripe payment field is still loading or unavailable. Retry loading Stripe before submitting.",
    };
  }
  if (params.usingStripeElements) {
    if (!params.stripeElComplete) {
      return {
        field: "number",
        message: "Complete your card details in the encrypted Stripe card field.",
      };
    }
  } else {
    if (!params.isValidLuhn(params.cardNumber)) {
      return {
        field: "number",
        focusId: "chk-cc-num",
        message: "Enter a valid credit or debit card number.",
      };
    }
    if (!params.isValidExpiry(params.cardExpiry)) {
      return {
        field: "expiry",
        focusId: "chk-cc-exp",
        message: "Enter a valid, unexpired expiration date (MM / YY).",
      };
    }
    if (!params.isValidCvc(params.cardCvc, params.cardBrand)) {
      return {
        field: "cvc",
        focusId: "chk-cc-cvc",
        message:
          params.cardBrand === "amex"
            ? "Enter a valid 4-digit security code."
            : "Enter a valid 3- or 4-digit security code.",
      };
    }
  }
  if (!params.isDigitalOnly && !params.billingSameAsShipping) {
    if (!params.billingLine1.trim()) {
      return { focusId: "chk-bill-line1", message: "Enter your billing street address." };
    }
    if (!params.billingPostal.trim()) {
      return { focusId: "chk-bill-zip", message: "Enter your billing postal code." };
    }
  }
  return null;
}

export interface CheckoutErrorGuidance {
  title: string;
  message: string;
  classification: "capacity" | "containment" | "abuse" | "error";
  retryAfterSecs?: number;
  requestId?: string;
  retryable: boolean;
}

export function formatCheckoutErrorGuidance(err: unknown): CheckoutErrorGuidance {
  const obj = typeof err === "object" && err !== null ? (err as Record<string, unknown>) : null;
  const status = obj && typeof obj.status === "number" ? obj.status : undefined;
  const classification =
    obj && typeof obj.classification === "string" ? obj.classification.toLowerCase() : "";
  const retryAfter =
    obj && typeof obj.retryAfterSecs === "number" && obj.retryAfterSecs > 0
      ? Math.ceil(obj.retryAfterSecs)
      : undefined;
  const reqId =
    obj && typeof obj.requestId === "string" && obj.requestId.trim()
      ? obj.requestId.trim()
      : undefined;
  const raw = err instanceof Error ? err.message : "Unable to complete checkout";
  const cleanedRaw = raw
    .replace(/^(?:bad request|conflict|forbidden|internal error):\s*/i, "")
    .trim();
  if (status === 503 || classification === "capacity" || classification === "containment") {
    const wait = retryAfter ? `${retryAfter}s` : "a few seconds";
    return {
      title: "Checkout temporarily busy",
      message: `High demand delayed checkout. Your cart is saved — retry safely in ${wait} without duplicate charges.`,
      classification: classification === "containment" ? "containment" : "capacity",
      retryAfterSecs: retryAfter ?? 3,
      requestId: reqId,
      retryable: true,
    };
  }
  if (status === 429 || classification === "abuse") {
    const wait = retryAfter ? `${retryAfter}s` : "a minute";
    return {
      title: "Too many checkout attempts",
      message: `Please wait ${wait} before retrying checkout. Your cart remains saved.`,
      classification: "abuse",
      retryAfterSecs: retryAfter ?? 30,
      requestId: reqId,
      retryable: true,
    };
  }
  if (status === 409) {
    const isSoldOut = /out\s*of\s*stock|insufficient\s*stock|sold\s*out/i.test(cleanedRaw);
    return {
      title: isSoldOut ? "Item just sold out" : "Cart or pricing updated",
      message: isSoldOut
        ? "One or more high-demand items in your bag just sold out. Your cart has been refreshed with live stock."
        : "Your cart items or pricing changed during checkout. We refreshed your bag — review totals and try again.",
      classification: "error",
      requestId: reqId,
      retryable: !isSoldOut,
    };
  }
  if (
    /stripe\s+connect.*onboarding\s+is\s+required/i.test(raw) ||
    /merchant\s+stripe\s+connect/i.test(raw)
  ) {
    return {
      title: "Store payment setup in progress",
      message:
        "This merchant is still finishing Stripe payout verification before live card checkout opens. Your cart stays saved — try again shortly or reach out to the store.",
      classification: "error",
      requestId: reqId,
      retryable: false,
    };
  }
  if (/payment_intent_id\s+is\s+required/i.test(cleanedRaw)) {
    return {
      title: "Card payment not initialized",
      message:
        "This store requires a confirmed Stripe payment session before placing an order. Reload the page or contact the merchant if card fields did not load.",
      classification: "error",
      requestId: reqId,
      retryable: true,
    };
  }
  return {
    title: "Checkout failed",
    message: cleanedRaw || "Unable to complete checkout. Please check your details and try again.",
    classification: "error",
    requestId: reqId,
    retryable: true,
  };
}

export function resolveCombinedCheckoutAddress(params: {
  isDigitalOnly: boolean;
  isPickup: boolean;
  slug: string;
  pickupLabel?: string | null;
  pickupCity?: string | null;
  pickupZip?: string | null;
  line1: string;
  line2: string;
  city: string;
  region: string;
  postalCode: string;
}) {
  const { isDigitalOnly, isPickup, slug, pickupLabel, pickupCity, pickupZip, line1, city, postalCode } = params;
  return {
    combinedLine1: isDigitalOnly
      ? "Digital Delivery"
      : isPickup && !line1.trim()
        ? `Store Pickup (${pickupLabel || slug})`
        : line1.trim(),
    combinedCity: isDigitalOnly
      ? "Online"
      : isPickup && !city.trim()
        ? pickupCity || "Store Pickup"
        : city.trim(),
    effectivePostal: isDigitalOnly
      ? "00000"
      : isPickup && !postalCode.trim()
        ? pickupZip || "00000"
        : postalCode.trim(),
  };
}
