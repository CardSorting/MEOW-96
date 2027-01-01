// [LAYER: UI]

interface AgeVerificationResult {
  ok: boolean;
  age?: number;
  error?: string;
  underage?: boolean;
}

const AGE_KEY_PREFIX = "galxai_age_verified_";
const UNDERAGE_KEY_PREFIX = "galxai_age_denied_";

export function validateAndComputeAge(
  birthYear: number,
  birthMonth: number,
  birthDay: number,
  minimumAge = 18,
  now: Date = new Date(),
): AgeVerificationResult {
  const minAge = Math.min(21, Math.max(18, Math.floor(minimumAge || 18)));
  const currentYear = now.getUTCFullYear();
  if (
    !Number.isInteger(birthYear) ||
    !Number.isInteger(birthMonth) ||
    !Number.isInteger(birthDay) ||
    birthYear < 1900 ||
    birthYear > currentYear ||
    birthMonth < 1 ||
    birthMonth > 12 ||
    birthDay < 1 ||
    birthDay > 31
  ) {
    return { ok: false, error: "Please select a valid birthdate." };
  }

  // Validate exact calendar date (e.g. reject Feb 30 or Apr 31)
  const probe = new Date(Date.UTC(birthYear, birthMonth - 1, birthDay));
  if (
    probe.getUTCFullYear() !== birthYear ||
    probe.getUTCMonth() !== birthMonth - 1 ||
    probe.getUTCDate() !== birthDay
  ) {
    return { ok: false, error: "That calendar date does not exist. Please check the day and month." };
  }

  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  if (probe.getTime() > todayUtc) {
    return { ok: false, error: "Birthdate cannot be in the future." };
  }

  let age = now.getUTCFullYear() - birthYear;
  const mDiff = now.getUTCMonth() + 1 - birthMonth;
  if (mDiff < 0 || (mDiff === 0 && now.getUTCDate() < birthDay)) {
    age -= 1;
  }

  if (age < minAge) {
    return {
      ok: false,
      age,
      underage: true,
      error: `You must be at least ${minAge} years old to enter this storefront.`,
    };
  }
  return { ok: true, age };
}

export function loadLocalAgeVerification(slug: string, minimumAge = 18): boolean {
  if (typeof window === "undefined" || !window.localStorage || !slug) return false;
  try {
    const raw = window.localStorage.getItem(`${AGE_KEY_PREFIX}${slug}`);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { minimumAge?: number; verifiedUntil?: string };
    if ((parsed.minimumAge ?? 18) < minimumAge) return false;
    if (!parsed.verifiedUntil) return false;
    return new Date(parsed.verifiedUntil).getTime() > Date.now();
  } catch {
    return false;
  }
}

export function saveLocalAgeVerification(
  slug: string,
  minimumAge: number,
  verifiedUntil?: string,
): void {
  if (typeof window === "undefined" || !window.localStorage || !slug) return;
  try {
    const until =
      verifiedUntil || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    window.localStorage.setItem(
      `${AGE_KEY_PREFIX}${slug}`,
      JSON.stringify({ minimumAge, verifiedUntil: until }),
    );
    window.sessionStorage?.removeItem(`${UNDERAGE_KEY_PREFIX}${slug}`);
  } catch {
    // ignore storage errors
  }
}

export function isSessionUnderageLocked(slug: string): boolean {
  if (typeof window === "undefined" || !window.sessionStorage || !slug) return false;
  try {
    return window.sessionStorage.getItem(`${UNDERAGE_KEY_PREFIX}${slug}`) === "1";
  } catch {
    return false;
  }
}

export function setSessionUnderageLocked(slug: string): void {
  if (typeof window === "undefined" || !window.sessionStorage || !slug) return;
  try {
    window.sessionStorage.setItem(`${UNDERAGE_KEY_PREFIX}${slug}`, "1");
  } catch {
    // ignore storage errors
  }
}
