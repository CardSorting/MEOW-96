// [LAYER: UI]

import { loadCookieConsent } from "./cookie-consent.ts";

const DEFAULT_GA_MEASUREMENT_ID = "G-541C6XYWPZ";

function resolveMeasurementId(): string {
  try {
    const envId = (import.meta as { env?: Record<string, string | undefined> }).env
      ?.VITE_GA_MEASUREMENT_ID;
    if (envId && envId.trim()) return envId.trim();
  } catch {
    // Ignore in non-Vite Node test environments
  }
  return DEFAULT_GA_MEASUREMENT_ID;
}

export const GA_MEASUREMENT_ID = resolveMeasurementId();

const SENSITIVE_QUERY_KEYS = new Set([
  "token",
  "access_token",
  "refresh_token",
  "id_token",
  "code",
  "state",
  "key",
  "api_key",
  "secret",
  "password",
  "order_token",
  "session_id",
  "client_secret",
]);

function extractStorefrontSlug(pathname: string): string | null {
  const clean = (pathname || "/").split("?")[0].split("#")[0];
  const match = clean.match(/^\/store\/([^/]+)/i);
  if (!match?.[1]) return null;
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return match[1];
  }
}

function hasStorefrontAnalyticsConsent(pathname: string): boolean {
  const slug = extractStorefrontSlug(pathname);
  if (!slug) return true;
  if (typeof window === "undefined") return false;
  return loadCookieConsent(slug)?.analytics === true;
}

export function shouldSkipGaTracking(pathname: string): boolean {
  const clean = (pathname || "/").split("?")[0].split("#")[0].toLowerCase();
  if (clean === "/galx/admin" || clean.startsWith("/galx/admin/")) {
    return true;
  }
  if (clean === "/store" || clean.startsWith("/store/")) {
    return !hasStorefrontAnalyticsConsent(pathname);
  }
  return false;
}

export function sanitizeAnalyticsSearch(search: string): string {
  if (!search) return "";
  const params = new URLSearchParams(search);
  const kept = new URLSearchParams();
  for (const [k, v] of params.entries()) {
    if (!SENSITIVE_QUERY_KEYS.has(k.toLowerCase())) {
      kept.append(k, v);
    }
  }
  const serialized = kept.toString();
  return serialized ? `?${serialized}` : "";
}

export function buildAnalyticsPagePath(pathname: string, search = ""): string {
  const cleanPath = (pathname || "/").split("?")[0].split("#")[0] || "/";
  return `${cleanPath}${sanitizeAnalyticsSearch(search)}`;
}

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    __galxGaLoaded?: boolean;
  }
}

function ensureGaScriptLoaded(): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (window.__galxGaLoaded) return;
  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag !== "function") {
    window.gtag = function (...args: unknown[]) {
      window.dataLayer?.push(args);
    };
  }
  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_MEASUREMENT_ID)}`;
  document.head.appendChild(script);
  window.gtag("js", new Date());
  window.gtag("config", GA_MEASUREMENT_ID, { send_page_view: false });
  window.__galxGaLoaded = true;
}

export function syncGaConsent(prefs: { analytics: boolean; marketing: boolean }): void {
  if (typeof window === "undefined") return;
  if (prefs.analytics) {
    ensureGaScriptLoaded();
  }
  if (typeof window.gtag === "function") {
    window.gtag("consent", "update", {
      analytics_storage: prefs.analytics ? "granted" : "denied",
      ad_storage: prefs.marketing ? "granted" : "denied",
      ad_user_data: prefs.marketing ? "granted" : "denied",
      ad_personalization: prefs.marketing ? "granted" : "denied",
    });
  }
  if (prefs.analytics && typeof window.location?.pathname === "string") {
    trackGaPageView(
      window.location.pathname,
      window.location.search || "",
      typeof document !== "undefined" ? document.title : undefined,
    );
  }
}

export function trackGaPageView(pathname: string, search = "", title?: string): void {
  if (typeof window === "undefined") return;
  if (shouldSkipGaTracking(pathname)) return;
  if (!window.__galxGaLoaded) {
    ensureGaScriptLoaded();
  }
  if (typeof window.gtag !== "function") return;

  const pagePath = buildAnalyticsPagePath(pathname, search);
  const origin = window.location?.origin || "https://galx.ai";
  window.gtag("event", "page_view", {
    send_to: GA_MEASUREMENT_ID,
    page_title: title ?? (typeof document !== "undefined" ? document.title : ""),
    page_path: pagePath,
    page_location: `${origin}${pagePath}`,
  });
}

export function trackGaEvent(
  eventName: string,
  params?: Record<string, string | number | boolean | undefined>,
): void {
  if (typeof window === "undefined" || typeof window.gtag !== "function") return;
  if (typeof window.location?.pathname === "string" && shouldSkipGaTracking(window.location.pathname)) {
    return;
  }
  window.gtag("event", eventName, {
    send_to: GA_MEASUREMENT_ID,
    ...params,
  });
}
