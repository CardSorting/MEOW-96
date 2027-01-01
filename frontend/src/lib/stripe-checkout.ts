// [LAYER: UI]
import { DocumentScriptLoader } from "./bounded-cache.ts";

export type StripeCardBrand = "visa" | "mastercard" | "amex" | "discover" | "unknown";

export interface StripeConfigStatus {
  publishableKey: string | null;
  isLiveConfigured: boolean;
  mode: "live" | "test_unconfigured";
}

interface StripeCardElementChangeEvent {
  complete: boolean;
  empty: boolean;
  brand?: string;
  error?: { message: string };
}

export interface StripeCardElement {
  mount: (domElement: HTMLElement | string) => void;
  unmount: () => void;
  destroy: () => void;
  on: (
    event: "change" | "ready" | "focus" | "blur",
    handler: (ev: StripeCardElementChangeEvent) => void,
  ) => void;
}

interface StripeElementsInstance {
  create: (
    type: "card",
    options?: { hidePostalCode?: boolean; style?: Record<string, unknown> },
  ) => StripeCardElement;
}

export interface StripeInstance {
  elements: () => StripeElementsInstance;
  confirmCardPayment: (
    clientSecret: string,
    data: {
      payment_method: {
        card: StripeCardElement;
        billing_details?: {
          name?: string;
          email?: string;
          address?: { line1?: string; postal_code?: string; country?: string };
        };
      };
    },
  ) => Promise<{
    error?: { message?: string };
    paymentIntent?: { id: string; status: string };
  }>;
}

const MAX_STRIPE_INSTANCES = 32;
const stripeScriptLoader = new DocumentScriptLoader<((pk: string) => StripeInstance) | null>();
const stripeInstances = new Map<string, StripeInstance>();

export function clearStripeInstancesCache(): void {
  stripeInstances.clear();
  stripeScriptLoader.clear();
}

export function preloadStripeScript(): Promise<((pk: string) => StripeInstance) | null> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return Promise.resolve(null);
  }
  const w = window as unknown as { Stripe?: (pk: string) => StripeInstance };
  if (typeof w.Stripe === "function") {
    return Promise.resolve(w.Stripe);
  }
  const doc = document;
  return stripeScriptLoader.load(
    doc,
    () => {
      return new Promise((resolve) => {
        const finishFailure = (scriptEl?: HTMLScriptElement) => {
          stripeScriptLoader.clear(doc);
          if (scriptEl && scriptEl.isConnected) {
            scriptEl.remove();
          }
          resolve(null);
        };
        const finishLoad = (scriptEl?: HTMLScriptElement) => {
          if (typeof w.Stripe === "function") {
            resolve(w.Stripe);
          } else {
            finishFailure(scriptEl);
          }
        };
        const existing = doc.querySelector<HTMLScriptElement>(
          'script[src^="https://js.stripe.com/v3"]',
        );
        if (existing) {
          existing.addEventListener("load", () => finishLoad(existing), { once: true });
          existing.addEventListener("error", () => finishFailure(existing), { once: true });
          return;
        }
        const script = doc.createElement("script");
        script.src = "https://js.stripe.com/v3/";
        script.async = true;
        script.onload = () => finishLoad(script);
        script.onerror = () => finishFailure(script);
        doc.head.appendChild(script);
      });
    },
    (ctor) => ctor === null,
  );
}

export async function loadStripeJs(
  publishableKey: string,
): Promise<StripeInstance | null> {
  const key = publishableKey.trim();
  if (!key || typeof window === "undefined" || typeof document === "undefined") {
    return null;
  }
  const cached = stripeInstances.get(key);
  if (cached) {
    // True LRU touch on hit so active multi-store keys survive capacity eviction.
    stripeInstances.delete(key);
    stripeInstances.set(key, cached);
    return cached;
  }

  const ctor = await preloadStripeScript();
  if (typeof ctor !== "function") {
    stripeScriptLoader.clear(document);
    return null;
  }
  const inst = ctor(key);
  if (!stripeInstances.has(key) && stripeInstances.size >= MAX_STRIPE_INSTANCES) {
    const oldest = stripeInstances.keys().next().value;
    if (oldest !== undefined) stripeInstances.delete(oldest);
  }
  stripeInstances.set(key, inst);
  return inst;
}

export function getStripeConfigStatus(serverConfig?: {
  configured?: boolean;
  publishable_key?: string | null;
  mode?: string;
} | null): StripeConfigStatus {
  const serverKey = serverConfig?.publishable_key?.trim() || "";
  if (serverConfig?.configured && serverKey) {
    return {
      publishableKey: serverKey,
      isLiveConfigured: true,
      mode: serverKey.startsWith("pk_live_") ? "live" : "test_unconfigured",
    };
  }
  const envKey =
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      ?.VITE_STRIPE_PUBLISHABLE_KEY?.trim() || "";
  if (envKey.startsWith("pk_live_")) {
    return { publishableKey: envKey, isLiveConfigured: true, mode: "live" };
  }
  if (envKey.startsWith("pk_test_")) {
    return { publishableKey: envKey, isLiveConfigured: false, mode: "test_unconfigured" };
  }
  return { publishableKey: null, isLiveConfigured: false, mode: "test_unconfigured" };
}

function digitsOnly(value: string): string {
  return value.replace(/\D+/g, "");
}

export function detectCardBrand(rawNumber: string): StripeCardBrand {
  const digits = digitsOnly(rawNumber);
  if (digits.startsWith("4")) return "visa";
  if (/^(5[1-5]|2[2-7])/.test(digits)) return "mastercard";
  if (/^3[47]/.test(digits)) return "amex";
  if (/^(6011|65|64[4-9])/.test(digits)) return "discover";
  return "unknown";
}

export function formatCardNumber(rawNumber: string): string {
  const digits = digitsOnly(rawNumber).slice(0, 16);
  const brand = detectCardBrand(digits);
  if (brand === "amex") {
    const p1 = digits.slice(0, 4);
    const p2 = digits.slice(4, 10);
    const p3 = digits.slice(10, 15);
    return [p1, p2, p3].filter(Boolean).join(" ");
  }
  return digits.replace(/(\d{4})(?=\d)/g, "$1 ").trim();
}

export function isValidLuhn(rawNumber: string): boolean {
  const digits = digitsOnly(rawNumber);
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = Number.parseInt(digits[i], 10);
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

export function formatExpiry(rawExpiry: string): string {
  const digits = digitsOnly(rawExpiry).slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)} / ${digits.slice(2)}`;
}

export function isValidExpiry(rawExpiry: string, now = new Date()): boolean {
  const digits = digitsOnly(rawExpiry);
  if (digits.length !== 4) return false;
  const month = Number.parseInt(digits.slice(0, 2), 10);
  const year = 2000 + Number.parseInt(digits.slice(2, 4), 10);
  if (month < 1 || month > 12) return false;
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  return year > currentYear || (year === currentYear && month >= currentMonth);
}

export function isValidCvc(rawCvc: string, brand: StripeCardBrand): boolean {
  const digits = digitsOnly(rawCvc);
  if (brand === "amex") return digits.length === 4;
  return digits.length === 3 || digits.length === 4;
}
