// [LAYER: UI]
//! Structured security error classification distinguishing credentials, verification,
//! rate limits, capacity shedding, suspicious restrictions, session expiry, and suspension
//! without leaking account existence or internal threshold numbers.
import { EN_DISCOVER_AUTH } from "../i18n/packs/en/discover_auth.ts";
import { interpolate } from "../i18n/registry.ts";
import type { TranslationKey } from "../i18n/types.ts";

export type AuthTranslator = (
  key: TranslationKey,
  params?: Record<string, string | number>,
) => string;

const EN_AUTH_FALLBACK = EN_DISCOVER_AUTH as Record<string, string>;

export const DEFAULT_AUTH_TRANSLATOR: AuthTranslator = (key, params) =>
  interpolate(EN_AUTH_FALLBACK[key] ?? key, params);

type SecurityErrorKind =
  | "invalid_credentials"
  | "verification_required"
  | "rate_limited"
  | "service_overloaded"
  | "suspicious_restriction"
  | "session_expired"
  | "account_suspended"
  | "duplicate_account"
  | "disposable_email"
  | "unknown";

interface ClassifiedSecurityError {
  kind: SecurityErrorKind;
  title: string;
  message: string;
  titleKey?: TranslationKey;
  messageKey?: TranslationKey;
  messageParams?: Record<string, string | number>;
  retryAfterSecs?: number;
  requestId?: string;
  actionHint?: string;
  canRetry?: boolean;
}

export function formatSecurityCountdown(seconds: number): string {
  const total = Math.max(1, Math.ceil(seconds));
  if (total < 60) return `${total}s`;
  if (total < 3600) {
    const mins = Math.floor(total / 60);
    const secs = total % 60;
    return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  }
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
}

export function classifySecurityError(
  err: unknown,
  context: "login" | "signup" | "authenticated" | "reset" = "login",
  t: AuthTranslator = DEFAULT_AUTH_TRANSLATOR,
): ClassifiedSecurityError {
  const errObj = typeof err === "object" && err !== null ? (err as Record<string, unknown>) : null;
  const status = errObj && "status" in errObj ? Number(errObj.status) : undefined;
  const code =
    errObj && typeof errObj.code === "string" ? errObj.code.trim().toLowerCase() : "";
  const retryAfterSecs =
    errObj && typeof errObj.retryAfterSecs === "number" && errObj.retryAfterSecs > 0
      ? Math.min(86_400, Math.ceil(errObj.retryAfterSecs))
      : undefined;
  const requestId =
    errObj && typeof errObj.requestId === "string" && errObj.requestId.trim()
      ? errObj.requestId.trim()
      : undefined;
  const rawMessage = err instanceof Error ? err.message : String(err ?? "");
  const lower = rawMessage.toLowerCase();

  if (
    code === "account_suspended" ||
    lower.includes("account has been suspended") ||
    lower.includes("account_suspended")
  ) {
    const titleKey = "auth.ext.err.suspendedTitle";
    const messageKey = "auth.ext.err.suspendedMsg";
    return {
      kind: "account_suspended",
      title: t(titleKey),
      message: t(messageKey),
      titleKey,
      messageKey,
      requestId,
      actionHint: "Contact platform support with your account email or reference ID.",
      canRetry: false,
    };
  }

  if (
    code === "account_restricted" ||
    lower.includes("temporarily restricted") ||
    lower.includes("unusual activity") ||
    lower.includes("account_restricted")
  ) {
    const titleKey = "auth.ext.err.restrictedTitle";
    const messageKey = "auth.ext.err.restrictedMsg";
    return {
      kind: "suspicious_restriction",
      title: t(titleKey),
      message: t(messageKey),
      titleKey,
      messageKey,
      retryAfterSecs: retryAfterSecs ?? 300,
      requestId,
      actionHint: "Wait for cooldown completion or verify your account recovery status.",
      canRetry: true,
    };
  }

  if (
    code === "verification_required" ||
    lower.includes("verification_required") ||
    lower.includes("additional verification is required") ||
    lower.includes("bot verification") ||
    lower.includes("turnstile") ||
    lower.includes("human verification")
  ) {
    const titleKey = "auth.ext.err.verifyTitle";
    const messageKey = "auth.ext.err.verifyMsg";
    return {
      kind: "verification_required",
      title: t(titleKey),
      message: t(messageKey),
      titleKey,
      messageKey,
      requestId,
      actionHint: "Finish the verification widget and resubmit.",
      canRetry: true,
    };
  }

  if (status === 409 || lower.includes("already exists") || lower.includes("already registered")) {
    const titleKey = "auth.ext.err.duplicateTitle";
    const messageKey = "auth.ext.err.duplicateMsg";
    return {
      kind: "duplicate_account",
      title: t(titleKey),
      message: t(messageKey),
      titleKey,
      messageKey,
      requestId,
      canRetry: false,
    };
  }

  if (lower.includes("disposable email")) {
    const titleKey = "auth.ext.err.disposableTitle";
    const messageKey = "auth.ext.err.disposableMsg";
    return {
      kind: "disposable_email",
      title: t(titleKey),
      message: t(messageKey),
      titleKey,
      messageKey,
      requestId,
      canRetry: true,
    };
  }

  if (
    status === 429 ||
    code === "rate_limited" ||
    code === "quota_exceeded" ||
    lower.includes("rate limit") ||
    lower.includes("too many") ||
    lower.includes("temporarily locked")
  ) {
    const waitLabel = retryAfterSecs
      ? formatSecurityCountdown(retryAfterSecs)
      : t("auth.ext.err.waitMinute");
    const titleKey = "auth.ext.err.rateLimitedTitle";
    const messageKey = "auth.ext.err.rateLimitedMsg";
    const messageParams = { time: waitLabel };
    return {
      kind: "rate_limited",
      title: t(titleKey),
      message: t(messageKey, messageParams),
      titleKey,
      messageKey,
      messageParams,
      retryAfterSecs: retryAfterSecs ?? 60,
      requestId,
      actionHint: "Wait for the countdown before retrying.",
      canRetry: true,
    };
  }

  if (
    status === 503 ||
    code === "service_overloaded" ||
    lower.includes("capacity saturated") ||
    lower.includes("overloaded")
  ) {
    const waitSecs = retryAfterSecs ?? 5;
    const titleKey = "auth.ext.err.overloadedTitle";
    const messageKey = "auth.ext.err.overloadedMsg";
    const messageParams = { time: formatSecurityCountdown(waitSecs) };
    return {
      kind: "service_overloaded",
      title: t(titleKey),
      message: t(messageKey, messageParams),
      titleKey,
      messageKey,
      messageParams,
      retryAfterSecs: waitSecs,
      requestId,
      actionHint: "Retry in a few seconds.",
      canRetry: true,
    };
  }

  if (
    status === 401 &&
    (context === "authenticated" ||
      lower.includes("session expired") ||
      lower.includes("token expired") ||
      lower.includes("revoked"))
  ) {
    const titleKey = "auth.ext.err.expiredTitle";
    const messageKey = "auth.ext.err.expiredMsg";
    return {
      kind: "session_expired",
      title: t(titleKey),
      message: t(messageKey),
      titleKey,
      messageKey,
      requestId,
      actionHint: "Sign in again to establish a fresh session.",
      canRetry: false,
    };
  }

  if (
    status === 401 ||
    code === "unauthorized" ||
    lower.includes("invalid email or password") ||
    lower.includes("invalid credentials")
  ) {
    const titleKey =
      context === "login" ? "auth.ext.err.badCredsTitle" : "auth.ext.err.requestFailedTitle";
    const messageKey =
      context === "login" ? "auth.ext.err.badCredsMsg" : "auth.ext.err.noPermissionMsg";
    return {
      kind: "invalid_credentials",
      title: t(titleKey),
      message: t(messageKey),
      titleKey,
      messageKey,
      requestId,
      canRetry: true,
    };
  }

  if (status === 403) {
    const titleKey = "auth.ext.err.accessRestrictedTitle";
    const messageKey =
      context === "signup" ? "auth.ext.err.paidAfterStarterMsg" : "auth.ext.err.noPermissionMsg";
    return {
      kind: "session_expired",
      title: t(titleKey),
      message: t(messageKey),
      titleKey,
      messageKey,
      requestId,
      canRetry: true,
    };
  }

  const titleKey = "auth.ext.err.requestFailedTitle";
  const hasRaw = Boolean(rawMessage.trim());
  const messageKey = hasRaw ? undefined : "auth.ext.err.connectionMsg";
  return {
    kind: "unknown",
    title: t(titleKey),
    message: hasRaw ? rawMessage.trim() : t("auth.ext.err.connectionMsg"),
    titleKey,
    messageKey,
    requestId,
    canRetry: true,
  };
}
