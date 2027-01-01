// [LAYER: UI]
import type { TranslationKey } from "../i18n/types.ts";
import type { PlatformPrincipal } from "../types/galx.ts";
import { ROUTES } from "./routes.ts";

type TranslateFn = (key: TranslationKey, params?: Record<string, string | number>) => string;

export const PLATFORM_ADMIN_ROLES = [
  "platform_admin",
  "platform_compliance_admin",
  "platform_support_admin",
  "platform_auditor",
] as const;

type PlatformAdminRole = (typeof PLATFORM_ADMIN_ROLES)[number];

export const ADMIN_ROUTE_PERMISSION: Record<string, string> = {
  [ROUTES.adminRoot]: "platform:admin",
  [ROUTES.adminTenants]: "platform:tenants:read",
  [ROUTES.adminUsers]: "platform:users:read",
  [ROUTES.adminOperations]: "platform:ops:read",
  [ROUTES.adminCompliance]: "platform:compliance:read",
  [ROUTES.adminBilling]: "platform:billing:read",
  [ROUTES.adminConfig]: "platform:config:read",
  [ROUTES.adminAudit]: "platform:audit:read",
};

interface AdminRoleMeta {
  roleId: PlatformAdminRole | string;
  label: string;
  shortLabel: string;
  tone: "primary" | "info" | "warning" | "neutral";
  description: string;
}

const ADMIN_ROLE_META: Record<PlatformAdminRole, AdminRoleMeta> = {
  platform_admin: {
    roleId: "platform_admin",
    label: "Super Admin",
    shortLabel: "Super Admin",
    tone: "primary",
    description:
      "Full cross-tenant Platform Administration, role delegation, compliance enforcement, runtime ops, billing, and configuration.",
  },
  platform_compliance_admin: {
    roleId: "platform_compliance_admin",
    label: "Compliance Admin",
    shortLabel: "Compliance",
    tone: "warning",
    description:
      "Global compliance adjudication, DMCA/report escalations, platform blocks, and audit inspection.",
  },
  platform_support_admin: {
    roleId: "platform_support_admin",
    label: "Support Admin",
    shortLabel: "Support",
    tone: "info",
    description:
      "Tenant lifecycle support, runtime isolation recovery, circuit control, quota tiers, and audit review.",
  },
  platform_auditor: {
    roleId: "platform_auditor",
    label: "Platform Auditor",
    shortLabel: "Auditor (RO)",
    tone: "neutral",
    description:
      "Read-only cross-tenant visibility across tenants, users, runtime ops, compliance, billing, and audit logs.",
  },
};

function isPlatformAdminRole(roleId: string | null | undefined): roleId is PlatformAdminRole {
  if (!roleId) return false;
  return (PLATFORM_ADMIN_ROLES as readonly string[]).includes(roleId.trim());
}

/**
 * Fail-closed Platform Administration surface check.
 * Workspace/tenant membership alone never unlocks Platform Administration.
 */
export function hasAdminSurfaceAccess(
  principal: Pick<
    PlatformPrincipal,
    "is_platform_admin" | "platform_role" | "permissions"
  > | null | undefined,
): boolean {
  if (!principal) return false;
  if (principal.is_platform_admin !== true) return false;
  if (!isPlatformAdminRole(principal.platform_role)) return false;
  return Array.isArray(principal.permissions) && principal.permissions.includes("platform:admin");
}

export function hasAdminPermission(
  principal: Pick<
    PlatformPrincipal,
    "is_platform_admin" | "platform_role" | "permissions"
  > | null | undefined,
  permission: string,
): boolean {
  if (!hasAdminSurfaceAccess(principal)) return false;
  return Boolean(principal?.permissions.includes(permission));
}

export function canAccessAdminRoute(
  principal: Pick<
    PlatformPrincipal,
    "is_platform_admin" | "platform_role" | "permissions"
  > | null | undefined,
  route: string,
): boolean {
  if (!hasAdminSurfaceAccess(principal)) return false;
  const cleanRoute = route.split("?")[0].replace(/\/+$/, "") || "/";
  const required = ADMIN_ROUTE_PERMISSION[cleanRoute] ?? "platform:admin";
  return hasAdminPermission(principal, required);
}

const ADMIN_ROLE_LABEL_KEY: Record<PlatformAdminRole, TranslationKey> = {
  platform_admin: "admin.ext.role.superAdmin",
  platform_compliance_admin: "admin.ext.role.compliance",
  platform_support_admin: "admin.ext.role.support",
  platform_auditor: "admin.ext.role.auditor",
};

export function resolveAdminRoleMeta(
  roleId: string | null | undefined,
  t?: TranslateFn,
): AdminRoleMeta {
  const clean = roleId?.trim() ?? "";
  if (isPlatformAdminRole(clean)) {
    const base = ADMIN_ROLE_META[clean];
    if (!t) return base;
    const translated = t(ADMIN_ROLE_LABEL_KEY[clean]);
    return {
      ...base,
      label: translated,
      shortLabel: translated,
    };
  }
  const restricted = t ? t("admin.ext.role.restricted") : "Restricted";
  return {
    roleId: clean || "unassigned",
    label: restricted,
    shortLabel: restricted,
    tone: "neutral",
    description: "No verified Platform Administrator role assigned.",
  };
}
