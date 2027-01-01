// [LAYER: UI]
import assert from "node:assert/strict";
import test from "node:test";
import {
  canAccessAdminRoute,
  hasAdminPermission,
  hasAdminSurfaceAccess,
} from "../src/lib/admin-access.ts";
import { ROUTES } from "../src/lib/routes.ts";
import { storefrontViewerHeaders } from "../src/api/compliance.ts";
import { saveStorefrontCartId, saveStorefrontToken } from "../src/lib/storage.ts";
import type { PlatformPrincipal } from "../src/types/galx.ts";

function installMockDomStorage() {
  const map = new Map<string, string>();
  const mockStorage = {
    get length() {
      return map.size;
    },
    key(i: number) {
      return Array.from(map.keys())[i] ?? null;
    },
    getItem(k: string) {
      return map.get(k) ?? null;
    },
    setItem(k: string, v: string) {
      map.set(k, String(v));
    },
    removeItem(k: string) {
      map.delete(k);
    },
    clear() {
      map.clear();
    },
  };
  Object.defineProperty(globalThis, "localStorage", {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, "window", {
    value: { localStorage: mockStorage },
    configurable: true,
    writable: true,
  });
  return map;
}

function makePrincipal(
  role_id: string,
  permissions: string[],
  extra?: Partial<PlatformPrincipal>,
): PlatformPrincipal {
  return {
    tenant_id: "ten_1",
    account_id: "acct_1",
    role_id,
    permissions,
    is_platform_admin: false,
    platform_role: null,
    ...extra,
  };
}

test("hasAdminSurfaceAccess fails closed for all tenant roles, spoofed flags, and missing permissions", () => {
  assert.equal(hasAdminSurfaceAccess(null), false);
  assert.equal(hasAdminSurfaceAccess(undefined), false);

  for (const tenantRole of [
    "tenant_owner",
    "security_admin",
    "platform_operator",
    "inference_developer",
    "auditor_readonly",
    "service_worker",
  ]) {
    assert.equal(
      hasAdminSurfaceAccess(
        makePrincipal(tenantRole, ["accounts:write", "members:read", "audit:read", "tokens:read"]),
      ),
      false,
      `tenant role ${tenantRole} must never gain Platform Admin surface access`,
    );
  }

  // Spoofed boolean flag without valid platform_role and platform:admin permission must fail closed
  assert.equal(
    hasAdminSurfaceAccess(
      makePrincipal("tenant_owner", ["accounts:write"], {
        is_platform_admin: true,
        platform_role: null,
      }),
    ),
    false,
  );
  assert.equal(
    hasAdminSurfaceAccess(
      makePrincipal("tenant_owner", ["accounts:write"], {
        is_platform_admin: true,
        platform_role: "platform_admin",
      }),
    ),
    false,
  );

  // platform_role without is_platform_admin === true must fail closed
  assert.equal(
    hasAdminSurfaceAccess(
      makePrincipal("tenant_owner", ["platform:admin"], {
        is_platform_admin: false,
        platform_role: "platform_admin",
      }),
    ),
    false,
  );
});

test("hasAdminSurfaceAccess and canAccessAdminRoute enforce least-privilege across the 4 platform roles", () => {
  const superAdmin = makePrincipal(
    "tenant_owner",
    [
      "platform:admin",
      "platform:tenants:read",
      "platform:tenants:write",
      "platform:users:read",
      "platform:users:write",
      "platform:ops:read",
      "platform:compliance:read",
      "platform:billing:read",
      "platform:config:read",
      "platform:audit:read",
    ],
    { is_platform_admin: true, platform_role: "platform_admin" },
  );
  assert.equal(hasAdminSurfaceAccess(superAdmin), true);
  assert.equal(hasAdminPermission(superAdmin, "platform:users:write"), true);
  assert.equal(canAccessAdminRoute(superAdmin, ROUTES.adminRoot), true);
  assert.equal(canAccessAdminRoute(superAdmin, ROUTES.adminUsers), true);
  assert.equal(canAccessAdminRoute(superAdmin, ROUTES.adminBilling), true);

  const complianceAdmin = makePrincipal(
    "tenant_owner",
    [
      "platform:admin",
      "platform:tenants:read",
      "platform:compliance:read",
      "platform:compliance:write",
      "platform:audit:read",
    ],
    { is_platform_admin: true, platform_role: "platform_compliance_admin" },
  );
  assert.equal(hasAdminSurfaceAccess(complianceAdmin), true);
  assert.equal(canAccessAdminRoute(complianceAdmin, ROUTES.adminCompliance), true);
  assert.equal(canAccessAdminRoute(complianceAdmin, ROUTES.adminAudit), true);
  assert.equal(canAccessAdminRoute(complianceAdmin, ROUTES.adminUsers), false);
  assert.equal(canAccessAdminRoute(complianceAdmin, ROUTES.adminBilling), false);

  const supportAdmin = makePrincipal(
    "tenant_owner",
    [
      "platform:admin",
      "platform:tenants:read",
      "platform:tenants:write",
      "platform:ops:read",
      "platform:ops:write",
    ],
    { is_platform_admin: true, platform_role: "platform_support_admin" },
  );
  assert.equal(hasAdminSurfaceAccess(supportAdmin), true);
  assert.equal(canAccessAdminRoute(supportAdmin, ROUTES.adminOperations), true);
  assert.equal(canAccessAdminRoute(supportAdmin, ROUTES.adminCompliance), false);

  const platformAuditor = makePrincipal(
    "tenant_owner",
    [
      "platform:admin",
      "platform:tenants:read",
      "platform:users:read",
      "platform:ops:read",
      "platform:compliance:read",
      "platform:billing:read",
      "platform:config:read",
      "platform:audit:read",
    ],
    { is_platform_admin: true, platform_role: "platform_auditor" },
  );
  assert.equal(hasAdminSurfaceAccess(platformAuditor), true);
  assert.equal(canAccessAdminRoute(platformAuditor, ROUTES.adminBilling), true);
  assert.equal(hasAdminPermission(platformAuditor, "platform:billing:write"), false);
  assert.equal(hasAdminPermission(platformAuditor, "platform:compliance:write"), false);
});

test("storefrontViewerHeaders omits x-viewer-key when a customer portal token is active", () => {
  const store = installMockDomStorage();
  const slug = "sec-shop";

  // Guest receives x-viewer-key + optional x-cart-token
  saveStorefrontCartId(slug, "cart_guest_abc12345");
  const guestHdrs = storefrontViewerHeaders(slug);
  assert.ok(guestHdrs["x-viewer-key"]);
  assert.equal(guestHdrs["x-portal-token"], undefined);
  assert.equal(guestHdrs["x-cart-token"], "cart_guest_abc12345");

  // Signed-in customer sends x-portal-token WITHOUT x-viewer-key
  saveStorefrontToken(slug, "cusr_secret_token_99");
  const authedHdrs = storefrontViewerHeaders(slug);
  assert.equal(authedHdrs["x-portal-token"], "cusr_secret_token_99");
  assert.equal(authedHdrs["x-viewer-key"], undefined);
  assert.equal(authedHdrs["x-cart-token"], "cart_guest_abc12345");
  store.clear();
});
