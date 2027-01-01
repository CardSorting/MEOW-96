// [LAYER: UI]
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { StateCell } from "./bounded-cache.ts";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

const activeFormatLocaleCell = new StateCell<string>();

export function setActiveFormatLocale(locale: string | null | undefined): void {
  const cleaned = (locale ?? "").trim();
  if (cleaned) {
    activeFormatLocaleCell.set(cleaned);
  } else {
    activeFormatLocaleCell.clear();
  }
}

export function getActiveFormatLocale(): string {
  const active = activeFormatLocaleCell.get();
  if (active) return active;
  if (typeof document !== "undefined" && document.documentElement?.lang) {
    return document.documentElement.lang;
  }
  return "en-US";
}

export function resolveActiveLocale(locale?: string): string {
  const cleaned = (locale ?? "").trim();
  if (cleaned) return cleaned;
  return getActiveFormatLocale();
}

const INTL_FORMATTER_CACHE_MAX = 64;
const currencyFormatterCache = new Map<string, Intl.NumberFormat>();
const numberFormatterCache = new Map<string, Intl.NumberFormat>();
const dateTimeFormatterCache = new Map<string, Intl.DateTimeFormat>();

function getCurrencyFormatter(locale: string, currency: string): Intl.NumberFormat {
  const key = `${locale}::${currency}`;
  let fmt = currencyFormatterCache.get(key);
  if (!fmt) {
    fmt = new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
    });
    if (currencyFormatterCache.size >= INTL_FORMATTER_CACHE_MAX) {
      const oldest = currencyFormatterCache.keys().next().value;
      if (oldest !== undefined) currencyFormatterCache.delete(oldest);
    }
    currencyFormatterCache.set(key, fmt);
  }
  return fmt;
}

function getNumberFormatter(locale: string): Intl.NumberFormat {
  let fmt = numberFormatterCache.get(locale);
  if (!fmt) {
    fmt = new Intl.NumberFormat(locale);
    if (numberFormatterCache.size >= INTL_FORMATTER_CACHE_MAX) {
      const oldest = numberFormatterCache.keys().next().value;
      if (oldest !== undefined) numberFormatterCache.delete(oldest);
    }
    numberFormatterCache.set(locale, fmt);
  }
  return fmt;
}

function getDateTimeFormatter(locale: string): Intl.DateTimeFormat {
  let fmt = dateTimeFormatterCache.get(locale);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(locale, {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
    if (dateTimeFormatterCache.size >= INTL_FORMATTER_CACHE_MAX) {
      const oldest = dateTimeFormatterCache.keys().next().value;
      if (oldest !== undefined) dateTimeFormatterCache.delete(oldest);
    }
    dateTimeFormatterCache.set(locale, fmt);
  }
  return fmt;
}

const ZERO_DECIMAL_CURRENCIES = new Set([
  "BIF", "CLP", "DJF", "GNF", "JPY", "KMF", "KRW", "MGA",
  "PYG", "RWF", "UGX", "VND", "VUV", "XAF", "XOF", "XPF",
]);
const THREE_DECIMAL_CURRENCIES = new Set(["BHD", "IQD", "JOD", "KWD", "LYD", "OMR", "TND"]);

export function currencyMinorExponent(currency = "USD"): number {
  const norm = (currency || "USD").trim().toUpperCase();
  if (ZERO_DECIMAL_CURRENCIES.has(norm)) return 0;
  if (THREE_DECIMAL_CURRENCIES.has(norm)) return 3;
  return 2;
}

export function formatCents(cents: number, currency = "USD", locale?: string): string {
  const norm = (currency || "USD").trim().toUpperCase() || "USD";
  const exp = currencyMinorExponent(norm);
  const divisor = exp === 0 ? 1 : exp === 3 ? 1000 : 100;
  const value = Number.isFinite(cents) ? cents / divisor : 0;
  try {
    return getCurrencyFormatter(resolveActiveLocale(locale), norm).format(value);
  } catch {
    return `$${value.toFixed(exp)}`;
  }
}

export function formatNumber(value: number, locale?: string): string {
  const safe = Number.isFinite(value) ? value : 0;
  try {
    return getNumberFormatter(resolveActiveLocale(locale)).format(safe);
  } catch {
    return String(safe);
  }
}

export function formatDateTime(iso?: string | null, locale?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return getDateTimeFormatter(resolveActiveLocale(locale)).format(d);
  } catch {
    return d.toLocaleString(resolveActiveLocale(locale));
  }
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Copy text to the system clipboard with a textarea fallback for non-HTTPS
 * local origins or browsers where `navigator.clipboard` is unavailable.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback below.
    }
  }
  if (typeof document === "undefined") return false;
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.top = "-9999px";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  } finally {
    document.body.removeChild(textarea);
  }
  return ok;
}

export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0 B";
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MiB`;
  if (n >= 1024) return `${(n / 1024).toFixed(1)} KiB`;
  return `${n} B`;
}

export function formatLatencyUs(us: number): string {
  if (us >= 1_000_000) return `${(us / 1_000_000).toFixed(2)} s`;
  if (us >= 1_000) return `${(us / 1_000).toFixed(2)} ms`;
  return `${us} µs`;
}

export function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (str.includes(",") || str.includes("\"") || str.includes("\n")) {
    return `"${str.replaceAll("\"", "\"\"")}"`;
  }
  return str;
}

export function sanitizeCsvCell(value: string | number | null | undefined): string {
  let str = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function dispatchWindowEvent(eventName: string): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(eventName));
  }
}
