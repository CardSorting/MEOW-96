// [LAYER: UI]
import type { PlatformSettings } from "@/types/galx";
import { StateCell } from "./bounded-cache.ts";
import type { SignupAttribution } from "./onboarding.ts";

const SETTINGS_KEY = "galx_platform_settings";
const SETTINGS_BEARER_KEY = "galx_platform_bearer_session";
export const SETTINGS_STORAGE_KEY = SETTINGS_KEY;
const STOREFRONT_TOKEN_PREFIX = "galx_storefront_token:";
const STOREFRONT_CART_KEY_PREFIX = "galx_storefront_cart_id:";
const CONSOLE_PORTAL_TOKEN_PREFIX = "galx_console_portal_token:";
const ONBOARDING_DRAFT_KEY = "galx_onboarding_draft_v1";
const SETUP_GUIDE_DISMISSED_PREFIX = "galx_setup_guide_dismissed:";

const MAX_MEMORY_TOKENS = 64;
const memoryPortalTokens = new Map<string, string>();
const memoryStorefrontTokens = new Map<string, string>();

function setBoundedMemoryToken(map: Map<string, string>, key: string, token: string): void {
  if (!map.has(key) && map.size >= MAX_MEMORY_TOKENS) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
  map.set(key, token);
}
const memoryBearerCell = new StateCell<string>("");

export const DEFAULT_SETTINGS: PlatformSettings = {
  apiBaseUrl: "",
  bearerToken: "",
  tenantId: "",
  activeStoreSlug: "",
  themeMode: "light",
  sessionActive: false,
  intendedPlan: null,
};

interface SettingsMemoSnapshot {
  readonly raw: string;
  readonly bearer: string;
  readonly parsed: PlatformSettings;
}

const settingsMemoCell = new StateCell<SettingsMemoSnapshot>();

export function resetSettingsMemoryCacheForTests(): void {
  memoryBearerCell.set("");
  settingsMemoCell.clear();
}

function readSessionBearer(): string {
  const ss = getSessionStorageSafe();
  if (ss) {
    try {
      return ss.getItem(SETTINGS_BEARER_KEY) ?? "";
    } catch {
      return memoryBearerCell.get() ?? "";
    }
  }
  return memoryBearerCell.get() ?? "";
}

function writeSessionBearer(token: string): void {
  const clean = token.trim();
  memoryBearerCell.set(clean);
  const ss = getSessionStorageSafe();
  if (ss) {
    try {
      if (clean) ss.setItem(SETTINGS_BEARER_KEY, clean);
      else ss.removeItem(SETTINGS_BEARER_KEY);
    } catch {
      // ignore storage errors
    }
  }
}

export function loadSettings(): PlatformSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    const sessionBearer = readSessionBearer();
    if (raw) {
      // Zero-parse fast path: check memo BEFORE invoking JSON.parse(raw).
      const memo = settingsMemoCell.get();
      if (memo && raw === memo.raw && sessionBearer === memo.bearer) {
        return memo.parsed;
      }
      const parsedRaw = JSON.parse(raw) as Partial<PlatformSettings>;
      const legacyLocalBearer =
        typeof parsedRaw.bearerToken === "string" ? parsedRaw.bearerToken.trim() : "";
      const resolvedBearer = sessionBearer || legacyLocalBearer;
      let storedRaw = raw;
      if (legacyLocalBearer && !sessionBearer) {
        writeSessionBearer(legacyLocalBearer);
        try {
          storedRaw = JSON.stringify({ ...parsedRaw, bearerToken: "" });
          localStorage.setItem(SETTINGS_KEY, storedRaw);
        } catch {
          // ignore
        }
      }
      if (memo && storedRaw === memo.raw && resolvedBearer === memo.bearer) {
        return memo.parsed;
      }
      const parsed: PlatformSettings = {
        ...DEFAULT_SETTINGS,
        ...parsedRaw,
        bearerToken: resolvedBearer,
      };
      settingsMemoCell.set({ raw: storedRaw, bearer: resolvedBearer, parsed });
      return parsed;
    }
    if (sessionBearer) {
      return { ...DEFAULT_SETTINGS, bearerToken: sessionBearer };
    }
  } catch {
    // ignore storage errors
  }
  settingsMemoCell.clear();
  return DEFAULT_SETTINGS;
}

export function saveSettings(next: PlatformSettings): void {
  try {
    writeSessionBearer(next.bearerToken ?? "");
    const persisted = { ...next, bearerToken: "" };
    const serialized = JSON.stringify(persisted);
    localStorage.setItem(SETTINGS_KEY, serialized);
    settingsMemoCell.set({
      raw: serialized,
      bearer: (next.bearerToken ?? "").trim(),
      parsed: next,
    });
  } catch {
    // ignore storage errors
  }
}

export function clearSessionSettings(): PlatformSettings {
  const current = loadSettings();
  writeSessionBearer("");
  const next: PlatformSettings = {
    ...current,
    bearerToken: "",
    tenantId: "",
    activeStoreSlug: "",
    sessionActive: false,
    intendedPlan: null,
  };
  saveSettings(next);
  clearAllConsolePortalTokens();
  clearOnboardingDraft();
  clearStorefrontViewerStorage();
  return next;
}

function removeStorageKeysMatching(
  store: Storage | null | undefined,
  predicate: (key: string) => boolean,
): void {
  if (!store) return;
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < store.length; i += 1) {
      const key = store.key(i);
      if (key && predicate(key)) {
        toRemove.push(key);
      }
    }
    for (const key of toRemove) {
      store.removeItem(key);
    }
  } catch {
    // ignore storage errors
  }
}

export function clearStorefrontViewerStorage(slug?: string): void {
  const raw = (slug ?? "").trim();
  const ss = getSessionStorageSafe();
  const ls = typeof localStorage !== "undefined" ? localStorage : null;

  if (!raw) {
    memoryStorefrontTokens.clear();
    const matchAll = (key: string): boolean =>
      key.startsWith(STOREFRONT_TOKEN_PREFIX) ||
      key.startsWith(STOREFRONT_CART_KEY_PREFIX) ||
      key.startsWith("galx:creator:") ||
      key.startsWith("galx_liked_tracks_") ||
      key.startsWith("galx_personal_playlists_") ||
      key.startsWith("galx_checkout_addr:") ||
      key.startsWith("galx_checkout_idem:") ||
      key.startsWith("galx_checkout_pi:") ||
      key.startsWith("galx_saved_for_later:") ||
      key.startsWith("galx_promo:") ||
      key.startsWith("galx_media_viewer:") ||
      key.startsWith("galxai_viewer_") ||
      key.startsWith("galxai_age_verified_");
    removeStorageKeysMatching(ls, matchAll);
    removeStorageKeysMatching(ss, matchAll);
    return;
  }

  const lower = raw.toLowerCase();
  const slugified = lower.replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
  const variants = Array.from(new Set([raw, lower, slugified].filter(Boolean)));
  for (const v of variants) {
    memoryStorefrontTokens.delete(v);
  }
  const matchSlug = (key: string): boolean =>
    variants.some(
      (v) =>
        key === `${STOREFRONT_TOKEN_PREFIX}${v}` ||
        key === `${STOREFRONT_CART_KEY_PREFIX}${v}` ||
        key.startsWith(`galx:creator:${v}:`) ||
        key === `galx_liked_tracks_${v}` ||
        key === `galx_personal_playlists_${v}` ||
        key === `galx_checkout_addr:${v}` ||
        key.startsWith(`galx_checkout_idem:${v}:`) ||
        key.startsWith(`galx_checkout_pi:${v}:`) ||
        key === `galx_saved_for_later:${v}` ||
        key === `galx_promo:${v}` ||
        key.startsWith(`galx_promo:${v}:`) ||
        key === `galx_media_viewer:${v}` ||
        key === `galxai_viewer_${v}` ||
        key === `galxai_age_verified_${v}`,
    );
  removeStorageKeysMatching(ls, matchSlug);
  removeStorageKeysMatching(ss, matchSlug);
}

export function loadStorefrontToken(slug: string): string {
  const key = `${STOREFRONT_TOKEN_PREFIX}${slug}`;
  const ss = getSessionStorageSafe();
  if (ss) {
    try {
      const tok = ss.getItem(key) ?? "";
      if (tok) return tok;
      const legacy = localStorage.getItem(key) ?? "";
      if (legacy) {
        ss.setItem(key, legacy);
        localStorage.removeItem(key);
        return legacy;
      }
      return "";
    } catch {
      return memoryStorefrontTokens.get(slug) ?? "";
    }
  }
  try {
    const legacy = localStorage.getItem(key) ?? "";
    if (legacy) {
      setBoundedMemoryToken(memoryStorefrontTokens, slug, legacy);
      localStorage.removeItem(key);
      return legacy;
    }
  } catch {
    // ignore
  }
  return memoryStorefrontTokens.get(slug) ?? "";
}

export function saveStorefrontToken(slug: string, token: string): void {
  const key = `${STOREFRONT_TOKEN_PREFIX}${slug}`;
  if (token) {
    setBoundedMemoryToken(memoryStorefrontTokens, slug, token);
  } else {
    memoryStorefrontTokens.delete(slug);
  }
  const ss = getSessionStorageSafe();
  if (ss) {
    try {
      if (token) ss.setItem(key, token);
      else ss.removeItem(key);
    } catch {
      // ignore
    }
  }
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export function loadStorefrontCartId(slug: string): string {
  try {
    return localStorage.getItem(`${STOREFRONT_CART_KEY_PREFIX}${slug}`) ?? "";
  } catch {
    return "";
  }
}

export function saveStorefrontCartId(slug: string, cartId: string): void {
  try {
    if (cartId) {
      localStorage.setItem(`${STOREFRONT_CART_KEY_PREFIX}${slug}`, cartId);
    } else {
      localStorage.removeItem(`${STOREFRONT_CART_KEY_PREFIX}${slug}`);
    }
  } catch {
    // ignore
  }
}

export function loadConsolePortalToken(siteRef: string): string {
  const key = `${CONSOLE_PORTAL_TOKEN_PREFIX}${siteRef}`;
  const ss = getSessionStorageSafe();
  if (ss) {
    try {
      const tok = ss.getItem(key) ?? "";
      if (tok) return tok;
      const legacy = localStorage.getItem(key) ?? "";
      if (legacy) {
        ss.setItem(key, legacy);
        localStorage.removeItem(key);
        return legacy;
      }
      return "";
    } catch {
      return memoryPortalTokens.get(siteRef) ?? "";
    }
  }
  try {
    const legacy = localStorage.getItem(key) ?? "";
    if (legacy) {
      setBoundedMemoryToken(memoryPortalTokens, siteRef, legacy);
      localStorage.removeItem(key);
      return legacy;
    }
  } catch {
    // ignore
  }
  return memoryPortalTokens.get(siteRef) ?? "";
}

export function saveConsolePortalToken(siteRef: string, token: string): void {
  const key = `${CONSOLE_PORTAL_TOKEN_PREFIX}${siteRef}`;
  if (token) {
    setBoundedMemoryToken(memoryPortalTokens, siteRef, token);
  } else {
    memoryPortalTokens.delete(siteRef);
  }
  const ss = getSessionStorageSafe();
  if (ss) {
    try {
      if (token) ss.setItem(key, token);
      else ss.removeItem(key);
    } catch {
      // ignore
    }
  }
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export function clearConsolePortalToken(siteRef: string): void {
  memoryPortalTokens.delete(siteRef);
  const key = `${CONSOLE_PORTAL_TOKEN_PREFIX}${siteRef}`;
  const ss = getSessionStorageSafe();
  if (ss) {
    try {
      ss.removeItem(key);
    } catch {
      // ignore
    }
  }
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export function clearAllConsolePortalTokens(): void {
  memoryPortalTokens.clear();
  const ss = getSessionStorageSafe();
  if (ss) {
    try {
      const ssKeys: string[] = [];
      for (let i = 0; i < ss.length; i += 1) {
        const k = ss.key(i);
        if (k && k.startsWith(CONSOLE_PORTAL_TOKEN_PREFIX)) {
          ssKeys.push(k);
        }
      }
      for (const k of ssKeys) {
        ss.removeItem(k);
      }
    } catch {
      // ignore
    }
  }
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && k.startsWith(CONSOLE_PORTAL_TOKEN_PREFIX)) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      localStorage.removeItem(k);
    }
  } catch {
    // ignore
  }
}

interface OnboardingDraft {
  step: 1 | 2 | 3;
  email: string;
  displayName: string;
  businessName: string;
  handle: string;
  archetype: string;
  themeId: string;
  currency: string;
  marketingPlan?: string;
  billingCycle?: "monthly" | "annual";
  enabledApps?: string[];
  attribution?: SignupAttribution;
}

function getSessionStorageSafe(): Storage | null {
  try {
    return typeof sessionStorage !== "undefined" ? sessionStorage : null;
  } catch {
    return null;
  }
}

function sanitizeDraftAttribution(raw: unknown): SignupAttribution | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const out: SignupAttribution = {};
  const keys: Array<keyof SignupAttribution> = [
    "ref_code",
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_content",
    "utm_term",
    "inspired_by",
  ];
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === "string") {
      const cleaned = val.replace(/[\u0000-\u001F\u007F]/g, "").trim().slice(0, 128);
      if (cleaned) out[key] = cleaned;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function loadOnboardingDraft(): OnboardingDraft | null {
  const store = getSessionStorageSafe();
  if (!store) return null;
  try {
    const raw = store.getItem(ONBOARDING_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OnboardingDraft> & { password?: unknown };
    const step = parsed.step === 2 || parsed.step === 3 ? parsed.step : 1;
    return {
      step,
      email: typeof parsed.email === "string" ? parsed.email : "",
      displayName: typeof parsed.displayName === "string" ? parsed.displayName : "",
      businessName: typeof parsed.businessName === "string" ? parsed.businessName : "",
      handle: typeof parsed.handle === "string" ? parsed.handle : "",
      archetype: typeof parsed.archetype === "string" ? parsed.archetype : "",
      themeId: typeof parsed.themeId === "string" ? parsed.themeId : "",
      currency: typeof parsed.currency === "string" ? parsed.currency : "",
      marketingPlan: typeof parsed.marketingPlan === "string" ? parsed.marketingPlan : undefined,
      billingCycle: parsed.billingCycle === "annual" ? "annual" : parsed.billingCycle === "monthly" ? "monthly" : undefined,
      enabledApps: Array.isArray(parsed.enabledApps)
        ? parsed.enabledApps.filter((item): item is string => typeof item === "string")
        : undefined,
      attribution: sanitizeDraftAttribution(parsed.attribution),
    };
  } catch {
    return null;
  }
}

export function saveOnboardingDraft(draft: OnboardingDraft): void {
  const store = getSessionStorageSafe();
  if (!store) return;
  try {
    // Never persist passwords in Web Storage.
    const sanitized: OnboardingDraft = {
      step: draft.step,
      email: draft.email,
      displayName: draft.displayName,
      businessName: draft.businessName,
      handle: draft.handle,
      archetype: draft.archetype,
      themeId: draft.themeId,
      currency: draft.currency,
      marketingPlan: draft.marketingPlan,
      billingCycle: draft.billingCycle,
      enabledApps: Array.isArray(draft.enabledApps)
        ? draft.enabledApps.filter((item): item is string => typeof item === "string")
        : undefined,
      attribution: sanitizeDraftAttribution(draft.attribution),
    };
    store.setItem(ONBOARDING_DRAFT_KEY, JSON.stringify(sanitized));
  } catch {
    // ignore storage quota failures
  }
}

export function clearOnboardingDraft(): void {
  const store = getSessionStorageSafe();
  if (!store) return;
  try {
    store.removeItem(ONBOARDING_DRAFT_KEY);
  } catch {
    // ignore
  }
}

export function isSetupGuideDismissed(storeSlug: string): boolean {
  if (!storeSlug.trim()) return false;
  try {
    return localStorage.getItem(`${SETUP_GUIDE_DISMISSED_PREFIX}${storeSlug}`) === "1";
  } catch {
    return false;
  }
}

export function setSetupGuideDismissed(storeSlug: string, dismissed: boolean): void {
  if (!storeSlug.trim()) return;
  try {
    const key = `${SETUP_GUIDE_DISMISSED_PREFIX}${storeSlug}`;
    if (dismissed) {
      localStorage.setItem(key, "1");
    } else {
      localStorage.removeItem(key);
    }
  } catch {
    // ignore
  }
}
