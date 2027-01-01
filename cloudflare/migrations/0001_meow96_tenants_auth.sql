-- [LAYER: INFRASTRUCTURE]
-- MEOW96 Consolidated Migration 0001: Multi-Tenant Control Plane & RBAC Principals

CREATE TABLE IF NOT EXISTS tenants (
  tenant_id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  default_currency TEXT NOT NULL DEFAULT 'USD' CHECK (length(default_currency) = 3),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'read_only', 'quarantined', 'suspended')),
  quarantine_reason TEXT,
  tax_policy_json TEXT NOT NULL DEFAULT '{}',
  max_products INTEGER NOT NULL DEFAULT 10000 CHECK (max_products >= 1),
  max_checkout_concurrency INTEGER NOT NULL DEFAULT 8 CHECK (max_checkout_concurrency >= 1),
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tenant_principals (
  token_hash TEXT PRIMARY KEY,
  principal_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('platform_admin', 'tenant_owner', 'merchant_ops', 'customer', 'guest')),
  customer_id TEXT,
  email_canonical TEXT,
  revoked INTEGER NOT NULL DEFAULT 0 CHECK (revoked IN (0, 1)),
  expires_at_ms INTEGER,
  created_at_ms INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_principals_tenant_role
  ON tenant_principals (tenant_id, role) WHERE revoked = 0;
