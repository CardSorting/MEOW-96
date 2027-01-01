// [LAYER: UI]
import type { InferenceTierKind, IntendedUpgradePlan, StoreArchetype } from "../types/galx.ts";
import type { ConsoleAppId } from "./console-apps.ts";

export interface SignupAttribution {
  ref_code?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  utm_term?: string;
  inspired_by?: string;
}

function cleanAttributionValue(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.replace(/[\u0000-\u001F\u007F]/g, "").trim().slice(0, 128);
  return cleaned || undefined;
}

export function extractSignupAttribution(
  searchParams: URLSearchParams | Pick<URLSearchParams, "get">,
): SignupAttribution | undefined {
  const out: SignupAttribution = {};
  const refCode = cleanAttributionValue(searchParams.get("ref"));
  const utmSource = cleanAttributionValue(searchParams.get("utm_source"));
  const utmMedium = cleanAttributionValue(searchParams.get("utm_medium"));
  const utmCampaign = cleanAttributionValue(searchParams.get("utm_campaign"));
  const utmContent = cleanAttributionValue(searchParams.get("utm_content"));
  const utmTerm = cleanAttributionValue(searchParams.get("utm_term"));
  const inspiredBy = cleanAttributionValue(searchParams.get("inspiredBy"));

  if (refCode) out.ref_code = refCode;
  if (utmSource) out.utm_source = utmSource;
  if (utmMedium) out.utm_medium = utmMedium;
  if (utmCampaign) out.utm_campaign = utmCampaign;
  if (utmContent) out.utm_content = utmContent;
  if (utmTerm) out.utm_term = utmTerm;
  if (inspiredBy) out.inspired_by = inspiredBy;

  return Object.keys(out).length > 0 ? out : undefined;
}

export function mergeSignupAttribution(
  primary?: SignupAttribution,
  fallback?: SignupAttribution,
): SignupAttribution | undefined {
  const merged: SignupAttribution = {
    ...(fallback ?? {}),
    ...(primary ?? {}),
  };
  return Object.keys(merged).length > 0 ? merged : undefined;
}

export function sanitizeReturnTo(
  raw: string | null | undefined,
  fallback = "/console",
): string {
  const trimmed = raw?.trim() ?? "";
  if (
    !trimmed ||
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\") ||
    trimmed.includes("://") ||
    trimmed.startsWith("/console/auth")
  ) {
    return fallback;
  }
  return trimmed;
}

export function mapMarketingPlanToTier(
  plan: string | null | undefined,
): InferenceTierKind {
  const clean = (plan ?? "").trim().toLowerCase();
  if (clean === "starter" || clean === "free") return "free";
  if (clean === "global" || clean === "creator" || clean === "international") return "global";
  if (clean === "pro" || clean === "studio" || clean === "scale") return "pro";
  if (clean === "growth" || clean === "standard" || clean === "creator_pro" || clean === "enterprise") {
    return "standard";
  }
  return "standard";
}

export function normalizeHandleInput(raw: string): string {
  return raw
    .trim()
    .replace(/^@+/, "")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 63);
}

export function deriveStoreNameFromHandle(
  handle: string,
  fallbackDisplayName?: string,
): string {
  const normalized = normalizeHandleInput(handle);
  if (normalized) {
    return normalized
      .split("-")
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");
  }
  const cleanName = fallbackDisplayName?.trim();
  return cleanName ? `${cleanName} Store` : "";
}

interface ArchetypePreset {
  id: StoreArchetype;
  label: string;
  tagline: string;
  defaultThemeId: string;
  ebooksEnabled: boolean;
  mediaEnabled: boolean;
  defaultApps: ConsoleAppId[];
}

export const STARTER_ARCHETYPES: ArchetypePreset[] = [
  {
    id: "business",
    label: "Business",
    tagline: "Physical goods, services, and B2B storefront",
    defaultThemeId: "mercantile-vitrine",
    ebooksEnabled: false,
    mediaEnabled: false,
    defaultApps: ["suppliers", "delivery_routes"],
  },
  {
    id: "artist",
    label: "Artist",
    tagline: "Prints, editions, portfolio drops, and stems",
    defaultThemeId: "atelier-folio",
    ebooksEnabled: false,
    mediaEnabled: true,
    defaultApps: ["media", "digital", "microapps", "messages", "bio", "links"],
  },
  {
    id: "creator",
    label: "Creator",
    tagline: "Memberships, direct messages, links, and media packs",
    defaultThemeId: "prism-creator",
    ebooksEnabled: false,
    mediaEnabled: true,
    defaultApps: ["media", "messages", "bio", "links"],
  },
  {
    id: "publisher",
    label: "Publisher",
    tagline: "Digital books, zines, audio, and paid releases",
    defaultThemeId: "broadsheet-gazette",
    ebooksEnabled: true,
    mediaEnabled: true,
    defaultApps: ["ebooks", "media", "digital", "microapps", "messages"],
  },
];

interface CuratedStoreTheme {
  theme_id: string;
  name: string;
  mood: string;
  bg: string;
  accent: string;
  text: string;
}

export const CURATED_STORE_THEMES: CuratedStoreTheme[] = [
  {
    theme_id: "mercantile-vitrine",
    name: "Mercantile Vitrine",
    mood: "Warm flagship commerce",
    bg: "#faf7f2",
    accent: "#92400e",
    text: "#1c1917",
  },
  {
    theme_id: "atelier-folio",
    name: "Atelier Folio",
    mood: "Gallery editorial canvas",
    bg: "#f5f4f0",
    accent: "#4338ca",
    text: "#18181b",
  },
  {
    theme_id: "prism-creator",
    name: "Prism Creator",
    mood: "Bold creator studio",
    bg: "#ffffff",
    accent: "#db2777",
    text: "#09090b",
  },
  {
    theme_id: "broadsheet-gazette",
    name: "Broadsheet Gazette",
    mood: "Classic press publication",
    bg: "#fffdf8",
    accent: "#9f1239",
    text: "#1c1917",
  },
  {
    theme_id: "velocity-launch",
    name: "Velocity Launch",
    mood: "Crisp product showcase",
    bg: "#f8fafc",
    accent: "#4f46e5",
    text: "#0f172a",
  },
  {
    theme_id: "botanica-apothecary",
    name: "Botanica Apothecary",
    mood: "Organic botanical craft",
    bg: "#f6f8f4",
    accent: "#166534",
    text: "#14261c",
  },
  {
    theme_id: "nordic-forma",
    name: "Nordic Forma",
    mood: "Minimal architectural grid",
    bg: "#fafafa",
    accent: "#0f766e",
    text: "#171717",
  },
  {
    theme_id: "cine-noir",
    name: "Ciné Noir",
    mood: "Dark high-contrast media",
    bg: "#09090b",
    accent: "#f59e0b",
    text: "#fafafa",
  },
];

export const SUPPORTED_STORE_CURRENCIES = [
  "USD",
  "EUR",
  "GBP",
  "CAD",
  "AUD",
  "JPY",
  "CHF",
  "SEK",
  "NOK",
  "DKK",
  "NZD",
  "SGD",
  "HKD",
  "MXN",
  "BRL",
  "INR",
  "KRW",
  "PLN",
  "AED",
  "SAR",
  "TRY",
] as const;

export function archetypePresetFor(
  archetype: string | null | undefined,
): ArchetypePreset {
  const clean = (archetype ?? "").trim().toLowerCase();
  return (
    STARTER_ARCHETYPES.find((item) => item.id === clean) ??
    STARTER_ARCHETYPES[0]
  );
}

interface SignupPlanResolution {
  initialTier: "free";
  intendedPlan: IntendedUpgradePlan | null;
}

export function resolveSignupIntent(
  marketingPlan: string | null | undefined,
  billingCycle?: string | null,
): SignupPlanResolution {
  const clean = (marketingPlan ?? "").trim().toLowerCase();
  if (!clean || clean === "starter" || clean === "free") {
    return { initialTier: "free", intendedPlan: null };
  }
  const mappedTier = mapMarketingPlanToTier(clean);
  if (mappedTier === "free") {
    return { initialTier: "free", intendedPlan: null };
  }
  return {
    initialTier: "free",
    intendedPlan: {
      tier: mappedTier,
      billing: billingCycle?.trim().toLowerCase() === "annual" ? "annual" : "monthly",
      marketingPlan: clean,
    },
  };
}

interface PasswordStrengthResult {
  score: 0 | 1 | 2 | 3 | 4;
  label: "Empty" | "Too short" | "Fair" | "Good" | "Strong";
  feedback: string;
  meetsMinimum: boolean;
}

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  if (!password) {
    return {
      score: 0,
      label: "Empty",
      feedback: "Use at least 8 characters",
      meetsMinimum: false,
    };
  }
  if (password.length < 8) {
    return {
      score: 1,
      label: "Too short",
      feedback: `Add ${8 - password.length} more character${password.length === 7 ? "" : "s"}`,
      meetsMinimum: false,
    };
  }
  let bonus = 0;
  if (password.length >= 12) bonus += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) bonus += 1;
  if (/\d/.test(password)) bonus += 1;
  if (/[^a-zA-Z0-9]/.test(password)) bonus += 1;

  if (bonus <= 1) {
    return {
      score: 2,
      label: "Fair",
      feedback: "Add uppercase letters, numbers, or a symbol",
      meetsMinimum: true,
    };
  }
  if (bonus <= 2) {
    return {
      score: 3,
      label: "Good",
      feedback: "Solid password — adding a symbol makes it stronger",
      meetsMinimum: true,
    };
  }
  return {
    score: 4,
    label: "Strong",
    feedback: "Strong password",
    meetsMinimum: true,
  };
}

export const CURRENCY_DISPLAY_LABELS: Record<string, string> = {
  USD: "USD ($) — US Dollar",
  EUR: "EUR (€) — Euro",
  GBP: "GBP (£) — British Pound",
  CAD: "CAD ($) — Canadian Dollar",
  AUD: "AUD ($) — Australian Dollar",
  JPY: "JPY (¥) — Japanese Yen",
  CHF: "CHF — Swiss Franc",
  SEK: "SEK — Swedish Krona",
  NOK: "NOK — Norwegian Krone",
  DKK: "DKK — Danish Krone",
  NZD: "NZD ($) — New Zealand Dollar",
  SGD: "SGD ($) — Singapore Dollar",
  HKD: "HKD ($) — Hong Kong Dollar",
  MXN: "MXN ($) — Mexican Peso",
  BRL: "BRL (R$) — Brazilian Real",
  INR: "INR (₹) — Indian Rupee",
  KRW: "KRW (₩) — South Korean Won",
  PLN: "PLN — Polish Zloty",
  AED: "AED — UAE Dirham",
  SAR: "SAR — Saudi Riyal",
  TRY: "TRY — Turkish Lira",
};

export function detectDefaultCurrency(): string {
  try {
    const lang =
      (typeof navigator !== "undefined" ? navigator.language : "") ||
      Intl.DateTimeFormat().resolvedOptions().locale ||
      "en-US";
    const lower = lang.toLowerCase();
    if (lower.startsWith("en-gb")) return "GBP";
    if (lower.startsWith("en-ca") || lower.startsWith("fr-ca")) return "CAD";
    if (lower.startsWith("en-au")) return "AUD";
    if (lower.startsWith("en-nz")) return "NZD";
    if (lower.startsWith("en-sg")) return "SGD";
    if (lower.startsWith("zh-hk") || lower.startsWith("en-hk")) return "HKD";
    if (lower.startsWith("ja")) return "JPY";
    if (lower.startsWith("ko")) return "KRW";
    if (lower.startsWith("pt-br")) return "BRL";
    if (lower.startsWith("es-mx")) return "MXN";
    if (lower.startsWith("en-in") || lower.startsWith("hi")) return "INR";
    if (lower.startsWith("sv")) return "SEK";
    if (lower.startsWith("nb") || lower.startsWith("nn") || lower.startsWith("no")) return "NOK";
    if (lower.startsWith("da")) return "DKK";
    if (lower.startsWith("pl")) return "PLN";
    if (lower.startsWith("tr")) return "TRY";
    if (lower.startsWith("ar-ae")) return "AED";
    if (lower.startsWith("ar-sa")) return "SAR";
    if (lower.includes("-ch")) return "CHF";
    if (/^(de|fr|es|it|nl|pt|fi|el|ga|sk|sl|et|lv|lt)\b/.test(lower)) return "EUR";
  } catch {
    // ignore locale detection errors
  }
  return "USD";
}

export interface FriendlyAuthError {
  title: string;
  message: string;
  titleKey?: import("../i18n/types.ts").TranslationKey;
  messageKey?: import("../i18n/types.ts").TranslationKey;
  messageParams?: Record<string, string | number>;
  isExistingEmail?: boolean;
  isRateLimited?: boolean;
  isDisposableEmail?: boolean;
  isOverloaded?: boolean;
  retryAfterSecs?: number;
  requestId?: string;
  canRetry?: boolean;
}

import {
  classifySecurityError,
  DEFAULT_AUTH_TRANSLATOR,
  formatSecurityCountdown,
  type AuthTranslator,
} from "./auth-errors.ts";

export const formatRetryCountdown = formatSecurityCountdown;

export function getArchetypeLabel(
  archetype: StoreArchetype,
  t: AuthTranslator = DEFAULT_AUTH_TRANSLATOR,
): string {
  switch (archetype) {
    case "artist":
      return t("onboarding.arch.artist");
    case "creator":
      return t("onboarding.arch.creator");
    case "publisher":
      return t("onboarding.arch.publisher");
    default:
      return t("onboarding.arch.business");
  }
}

export function getArchetypeTagline(
  archetype: StoreArchetype,
  t: AuthTranslator = DEFAULT_AUTH_TRANSLATOR,
): string {
  switch (archetype) {
    case "artist":
      return t("onboarding.arch.artistTagline");
    case "creator":
      return t("onboarding.arch.creatorTagline");
    case "publisher":
      return t("onboarding.arch.publisherTagline");
    default:
      return t("onboarding.arch.businessTagline");
  }
}

export function humanizeAuthError(
  err: unknown,
  mode: "login" | "signup",
  t: AuthTranslator = DEFAULT_AUTH_TRANSLATOR,
): FriendlyAuthError {
  const errObj = typeof err === "object" && err !== null ? (err as Record<string, unknown>) : null;
  const status = errObj && "status" in errObj ? Number(errObj.status) : undefined;
  const rawMessage = err instanceof Error ? err.message : String(err ?? "");
  const lower = rawMessage.toLowerCase();

  const classified = classifySecurityError(err, mode, t);
  if (classified.kind !== "unknown") {
    return {
      title: classified.title,
      message: classified.message,
      titleKey: classified.titleKey,
      messageKey: classified.messageKey,
      messageParams: classified.messageParams,
      isExistingEmail: classified.kind === "duplicate_account",
      isRateLimited:
        classified.kind === "rate_limited" || classified.kind === "suspicious_restriction",
      isDisposableEmail: classified.kind === "disposable_email",
      isOverloaded: classified.kind === "service_overloaded",
      retryAfterSecs: classified.retryAfterSecs,
      requestId: classified.requestId,
      canRetry: classified.canRetry,
    };
  }
  if (
    lower.includes("failed to fetch") ||
    lower.includes("networkerror") ||
    lower.includes("timeout") ||
    (status !== undefined && status >= 500)
  ) {
    const titleKey = "auth.ext.err.connectionTitle";
    const messageKey = "auth.ext.err.connectionMsg";
    return {
      title: t(titleKey),
      message: t(messageKey),
      titleKey,
      messageKey,
      requestId: classified.requestId,
      canRetry: true,
    };
  }
  const titleKey = "auth.ext.err.requestFailedTitle";
  const useRaw = Boolean(rawMessage && !lower.includes("bearer") && !lower.includes("jwt"));
  const messageKey = useRaw ? undefined : "auth.ext.err.genericMsg";
  return {
    title: t(titleKey),
    message: useRaw ? rawMessage : t("auth.ext.err.genericMsg"),
    titleKey,
    messageKey,
    requestId: classified.requestId,
  };
}

export function humanizeGoogleOAuthError(
  code: string,
  t: AuthTranslator = DEFAULT_AUTH_TRANSLATOR,
): FriendlyAuthError {
  const clean = code.trim().toLowerCase();
  switch (clean) {
    case "cancelled":
    case "oauth_denied": {
      const titleKey = "auth.ext.err.googleCancelledTitle";
      const messageKey = "auth.ext.err.googleCancelledMsg";
      return {
        title: t(titleKey),
        message: t(messageKey),
        titleKey,
        messageKey,
        canRetry: true,
      };
    }
    case "email_unverified": {
      const titleKey = "auth.ext.err.googleFailedTitle";
      const messageKey = "auth.ext.err.googleUnverifiedMsg";
      return {
        title: t(titleKey),
        message: t(messageKey),
        titleKey,
        messageKey,
        canRetry: false,
      };
    }
    case "account_suspended": {
      const titleKey = "auth.ext.err.suspendedTitle";
      const messageKey = "auth.ext.err.suspendedMsg";
      return {
        title: t(titleKey),
        message: t(messageKey),
        titleKey,
        messageKey,
        canRetry: false,
      };
    }
    case "account_restricted": {
      const titleKey = "auth.ext.err.restrictedTitle";
      const messageKey = "auth.ext.err.restrictedMsg";
      return {
        title: t(titleKey),
        message: t(messageKey),
        titleKey,
        messageKey,
        canRetry: false,
      };
    }
    case "verification_required": {
      const titleKey = "auth.ext.err.verifyTitle";
      const messageKey = "auth.ext.err.verifyMsg";
      return {
        title: t(titleKey),
        message: t(messageKey),
        titleKey,
        messageKey,
        canRetry: false,
      };
    }
    case "rate_limited": {
      const titleKey = "auth.ext.err.rateLimitedTitle";
      const messageKey = "auth.ext.err.rateLimitedMsg";
      const messageParams = { time: t("auth.ext.err.waitMinute") };
      return {
        title: t(titleKey),
        message: t(messageKey, messageParams),
        titleKey,
        messageKey,
        messageParams,
        isRateLimited: true,
        retryAfterSecs: 60,
        canRetry: true,
      };
    }
    case "disposable_email": {
      const titleKey = "auth.ext.err.disposableTitle";
      const messageKey = "auth.ext.err.disposableMsg";
      return {
        title: t(titleKey),
        message: t(messageKey),
        titleKey,
        messageKey,
        isDisposableEmail: true,
        canRetry: false,
      };
    }
    case "signup_blocked": {
      const titleKey = "auth.ext.err.accessRestrictedTitle";
      const messageKey = "auth.ext.err.noPermissionMsg";
      return {
        title: t(titleKey),
        message: t(messageKey),
        titleKey,
        messageKey,
        canRetry: false,
      };
    }
    case "not_configured": {
      const titleKey = "auth.ext.err.googleFailedTitle";
      const messageKey = "auth.ext.err.googleUnconfiguredMsg";
      return {
        title: t(titleKey),
        message: t(messageKey),
        titleKey,
        messageKey,
        canRetry: false,
      };
    }
    case "state_invalid":
    case "state_reused": {
      const titleKey = "auth.ext.err.expiredTitle";
      const messageKey = "auth.ext.err.googleExpiredMsg";
      return {
        title: t(titleKey),
        message: t(messageKey),
        titleKey,
        messageKey,
        canRetry: true,
      };
    }
    default: {
      const titleKey = "auth.ext.err.googleFailedTitle";
      const messageKey = "auth.ext.err.googleFailedMsg";
      return {
        title: t(titleKey),
        message: t(messageKey),
        titleKey,
        messageKey,
        canRetry: true,
      };
    }
  }
}
