// [LAYER: UI]
export type A11yPoliteness = "polite" | "assertive";
export type A11yTextScale = "default" | "lg" | "xl";

export interface AccessibilityPreferences {
  highContrast: boolean;
  reducedMotion: boolean;
  textScale: A11yTextScale;
  textSpacing: boolean;
  underlineLinks: boolean;
}

const A11Y_PREFS_STORAGE_KEY = "galx_a11y_prefs_v1";

export const DEFAULT_A11Y_PREFS: AccessibilityPreferences = {
  highContrast: false,
  reducedMotion: false,
  textScale: "default",
  textSpacing: false,
  underlineLinks: false,
};

export function loadA11yPrefs(): AccessibilityPreferences {
  if (typeof localStorage === "undefined") {
    return { ...DEFAULT_A11Y_PREFS };
  }
  try {
    const raw = localStorage.getItem(A11Y_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_A11Y_PREFS };
    const parsed = JSON.parse(raw) as Partial<AccessibilityPreferences>;
    return {
      highContrast: Boolean(parsed.highContrast),
      reducedMotion: Boolean(parsed.reducedMotion),
      textScale:
        parsed.textScale === "lg" || parsed.textScale === "xl"
          ? parsed.textScale
          : "default",
      textSpacing: Boolean(parsed.textSpacing),
      underlineLinks: Boolean(parsed.underlineLinks),
    };
  } catch {
    return { ...DEFAULT_A11Y_PREFS };
  }
}

export function saveA11yPrefs(prefs: AccessibilityPreferences): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(A11Y_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, "");
  const expanded =
    clean.length === 3
      ? clean
          .split("")
          .map((ch) => ch + ch)
          .join("")
      : clean.slice(0, 6);
  if (!/^[0-9a-fA-F]{6}$/.test(expanded)) {
    throw new Error(`Invalid hex color: ${hex}`);
  }
  const num = Number.parseInt(expanded, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function channelLuminance(c8: number): number {
  const s = c8 / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return (
    0.2126 * channelLuminance(r) +
    0.7152 * channelLuminance(g) +
    0.0722 * channelLuminance(b)
  );
}

export function wcagContrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

export function meetsWcagAA(
  fgHex: string,
  bgHex: string,
  isLargeText = false,
): boolean {
  return wcagContrastRatio(fgHex, bgHex) >= (isLargeText ? 3.0 : 4.5);
}

export function meetsWcagNonText(fgHex: string, bgHex: string): boolean {
  return wcagContrastRatio(fgHex, bgHex) >= 3.0;
}

export function meetsWcagAAA(
  fgHex: string,
  bgHex: string,
  isLargeText = false,
): boolean {
  return wcagContrastRatio(fgHex, bgHex) >= (isLargeText ? 4.5 : 7.0);
}

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "area[href]",
  "button:not([disabled])",
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
  "summary",
  '[contenteditable="true"]',
].join(",");

export function getVisibleFocusables(container: HTMLElement): HTMLElement[] {
  const candidates = Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
  );
  return candidates.filter((el) => {
    if (el.hasAttribute("disabled")) return false;
    if (el.getAttribute("aria-hidden") === "true") return false;
    if (el.closest("[hidden]")) return false;
    const style =
      typeof window !== "undefined" ? window.getComputedStyle(el) : null;
    if (style && (style.display === "none" || style.visibility === "hidden")) {
      return false;
    }
    return true;
  });
}
