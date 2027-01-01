// [LAYER: UI]
import type {
  PlatformPrincipal,
  SubscriptionBillingStatus,
  TenantBillingRecord,
} from "../types/galx.ts";

const ENTITLED_SUBSCRIPTION_STATUSES: readonly SubscriptionBillingStatus[] = [
  "free",
  "active",
  "trialing",
  "past_due",
] as const;

export function hasTenantPermission(
  principal: Pick<PlatformPrincipal, "permissions" | "role_id"> | null | undefined,
  permission: string,
): boolean {
  if (!principal) return false;
  if (Array.isArray(principal.permissions) && principal.permissions.includes(permission)) {
    return true;
  }
  return false;
}

export function hasAnyTenantPermission(
  principal: Pick<PlatformPrincipal, "permissions" | "role_id"> | null | undefined,
  permissions: readonly string[],
): boolean {
  if (!principal || !Array.isArray(principal.permissions)) return false;
  return permissions.some((perm) => principal.permissions.includes(perm));
}

/**
 * Checks whether the principal has an authenticated user account (not an
 * accountless legacy/service token) and tenant-level write permission to create
 * or manage storefronts.
 */
export function canCreateStore(
  principal: Pick<PlatformPrincipal, "account_id" | "permissions" | "role_id"> | null | undefined,
): boolean {
  if (!principal) return false;
  if (!principal.account_id || !principal.account_id.trim()) return false;
  return hasTenantPermission(principal, "accounts:write");
}

export function canManageBilling(
  principal: Pick<PlatformPrincipal, "permissions" | "role_id"> | null | undefined,
): boolean {
  return hasTenantPermission(principal, "accounts:write");
}

export function canManageTeam(
  principal: Pick<PlatformPrincipal, "permissions" | "role_id"> | null | undefined,
): boolean {
  return hasTenantPermission(principal, "accounts:write");
}

export function canManageTokens(
  principal: Pick<PlatformPrincipal, "permissions" | "role_id"> | null | undefined,
): boolean {
  return hasTenantPermission(principal, "tokens:write");
}

export function canMutateZenithIntelligence(
  principal: Pick<PlatformPrincipal, "permissions" | "role_id"> | null | undefined,
): boolean {
  return hasTenantPermission(principal, "accounts:write");
}

export function isEntitledSubscriptionStatus(
  status: string | null | undefined,
): boolean {
  if (!status) return false;
  const clean = status.trim().toLowerCase();
  return (ENTITLED_SUBSCRIPTION_STATUSES as readonly string[]).includes(clean);
}

/**
 * Fail-closed check for whether the account has actively subscribed to a tier
 * (including explicit Free Starter enrollment).
 *
 * Uses `tier_subscribed` when present on the principal (authoritative backend
 * signal), falls back to `billing.subscription_status`, and finally falls back
 * to `principal.subscription_status`.
 */
export function hasActiveTierSubscription(
  principal:
    | Pick<PlatformPrincipal, "tier_subscribed" | "subscription_status">
    | null
    | undefined,
  billing?: Pick<TenantBillingRecord, "subscription_status"> | null,
): boolean {
  if (billing?.subscription_status) {
    return isEntitledSubscriptionStatus(billing.subscription_status);
  }
  if (!principal) return false;
  if (typeof principal.tier_subscribed === "boolean") {
    return principal.tier_subscribed;
  }
  if (principal.subscription_status) {
    return isEntitledSubscriptionStatus(principal.subscription_status);
  }
  return false;
}

export function isSubscriptionRequiredError(err: unknown): boolean {
  if (!err) return false;
  const obj = typeof err === "object" ? (err as Record<string, unknown>) : null;
  const code = typeof obj?.code === "string" ? obj.code.trim().toLowerCase() : "";
  if (code === "subscription_required" || code === "tier_subscription_required") {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err);
  return /subscription_required|subscribe to a tier|active tier subscription/i.test(msg);
}

export function formatPlanTierLabel(tier?: string | null): string {
  switch ((tier ?? "free").trim().toLowerCase()) {
    case "global":
    case "creator":
    case "international":
      return "Global";
    case "standard":
    case "growth":
      return "Growth";
    case "pro":
    case "studio":
      return "Studio";
    case "enterprise":
      return "Enterprise";
    default:
      return "Starter";
  }
}

export function getPlanStoreLimit(tier?: string | null): number | null {
  switch ((tier ?? "free").trim().toLowerCase()) {
    case "free":
    case "starter":
      return 1;
    case "global":
    case "creator":
    case "international":
      return 1;
    case "standard":
    case "growth":
      return 5;
    case "pro":
    case "studio":
      return 25;
    case "enterprise":
      return null;
    default:
      return 1;
  }
}

export function isStoreQuotaError(err: unknown): boolean {
  if (!err) return false;
  const obj = typeof err === "object" ? (err as Record<string, unknown>) : null;
  const code = typeof obj?.code === "string" ? obj.code.trim().toLowerCase() : "";
  if (code === "quota_exceeded") return true;
  const msg = err instanceof Error ? err.message : String(err);
  return /quota_exceeded|quota exceeded|cms_apps|tier limit of \d+ cms apps|reached tier limit|storefront limit/i.test(
    msg,
  );
}

export function humanizeStoreSetupError(
  err: unknown,
  fallbackMessage: string,
): { message: string; isQuotaLimit: boolean } {
  if (isStoreQuotaError(err)) {
    return {
      message:
        "You've reached your current plan's storefront limit. Upgrade your plan to launch additional storefronts.",
      isQuotaLimit: true,
    };
  }
  const raw = err instanceof Error ? err.message : "";
  const sanitized = raw.replace(/\btenant\s+'[^']+'\s*/gi, "").trim();
  return {
    message: sanitized || fallbackMessage,
    isQuotaLimit: false,
  };
}
