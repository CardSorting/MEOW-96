// [LAYER: UI]
import type { TranslationKey } from "../i18n/types.ts";

export type BadgeTone = "neutral" | "primary" | "success" | "warning" | "destructive";
type StatusTranslator = (key: TranslationKey, params?: Record<string, string | number>) => string;

const SUCCESS_STATUSES = new Set([
  "published",
  "active",
  "paid",
  "captured",
  "fulfilled",
  "delivered",
  "succeeded",
  "closed",
  "ok",
  "healthy",
  "allowed",
  "success",
  "resolved",
  "action_taken",
  "verified",
  "completed",
]);

const WARNING_STATUSES = new Set([
  "draft",
  "pending",
  "processing",
  "ready_for_review",
  "in_transit",
  "partial",
  "under_review",
  "half_open",
  "muted",
  "unverified",
  "medium",
  "low_stock",
  "restricted",
  "verification_required",
  "step_up_challenge",
  "cooldown",
]);

const DESTRUCTIVE_STATUSES = new Set([
  "failed",
  "cancelled",
  "refunded",
  "retired",
  "suspended",
  "temp_restrict",
  "decommissioned",
  "open",
  "unhealthy",
  "revoked",
  "escalated",
  "denied",
  "blocked",
  "high",
  "critical",
]);

export function statusTone(status?: string | null): BadgeTone {
  const s = (status ?? "").trim().toLowerCase();
  if (!s) return "neutral";
  if (SUCCESS_STATUSES.has(s)) return "success";
  if (WARNING_STATUSES.has(s)) return "warning";
  if (DESTRUCTIVE_STATUSES.has(s)) return "destructive";
  return "neutral";
}

const UPPERCASE_WORDS = new Set(["dm", "dmca", "ip", "id", "url", "utm", "r2", "api", "sku", "qr", "nfc", "ppv", "vip", "ai", "ssrf", "rbac", "csrf", "cta", "pdf", "epub"]);

const STATUS_I18N_KEYS: Record<string, string> = {
  published: "common.published",
  active: "common.active",
  draft: "common.draft",
  low: "store.info.prioLow",
  normal: "store.info.prioNormal",
  high: "store.info.prioHigh",
  paid: "status.paid",
  captured: "status.captured",
  fulfilled: "status.fulfilled",
  delivered: "status.delivered",
  succeeded: "status.succeeded",
  closed: "status.closed",
  healthy: "status.healthy",
  allowed: "status.allowed",
  resolved: "status.resolved",
  action_taken: "status.action_taken",
  verified: "status.verified",
  completed: "status.completed",
  pending: "status.pending",
  processing: "status.processing",
  ready_for_review: "status.ready_for_review",
  in_transit: "status.in_transit",
  partial: "status.partial",
  under_review: "status.under_review",
  muted: "status.muted",
  unverified: "status.unverified",
  medium: "status.medium",
  low_stock: "status.low_stock",
  restricted: "status.restricted",
  cooldown: "status.cooldown",
  failed: "status.failed",
  cancelled: "status.cancelled",
  canceled: "status.cancelled",
  refunded: "status.refunded",
  retired: "status.retired",
  suspended: "status.suspended",
  open: "status.open",
  unhealthy: "status.unhealthy",
  revoked: "status.revoked",
  escalated: "status.escalated",
  denied: "status.denied",
  blocked: "status.blocked",
  critical: "status.critical",
};

function getStatusLabelKey(status?: string | null): string | null {
  const norm = (status ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (!norm) return "status.unknown";
  return STATUS_I18N_KEYS[norm] ?? null;
}

export function formatStatusLabel(
  status?: string | null,
  t?: StatusTranslator,
): string {
  const raw = (status ?? "").trim();
  if (!raw) {
    return t ? t("status.unknown" as TranslationKey) : "Unknown";
  }
  if (t) {
    const key = getStatusLabelKey(raw);
    if (key) {
      const translated = t(key as TranslationKey);
      if (translated && translated !== key) return translated;
    }
  }
  return raw
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((part) => {
      const lower = part.toLowerCase();
      if (UPPERCASE_WORDS.has(lower)) return lower.toUpperCase();
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(" ");
}
