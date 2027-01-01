// [LAYER: UI]
import { writeStorageJson } from "./ops-storage-helpers.ts";

export interface CookieConsentPreferences {
  essential: true;
  analytics: boolean;
  marketing: boolean;
  doNotSellOrShare: boolean;
  updatedAt: string;
}

const CONSENT_KEY_PREFIX = "galx_cookie_consent:";

export function loadCookieConsent(slug: string): CookieConsentPreferences | null {
  try {
    const raw = localStorage.getItem(`${CONSENT_KEY_PREFIX}${slug}`);
    if (!raw) return null;
    return JSON.parse(raw) as CookieConsentPreferences;
  } catch {
    return null;
  }
}

export function saveCookieConsent(slug: string, prefs: CookieConsentPreferences): void {
  writeStorageJson(`${CONSENT_KEY_PREFIX}${slug}`, prefs);
}

export function hasSavedCookieConsent(slug: string): boolean {
  return loadCookieConsent(slug) !== null;
}
