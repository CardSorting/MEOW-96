-- [LAYER: INFRASTRUCTURE]
-- MEOW96 Consolidated Migration 0003: Sharded Carts, Promotions, Orders & Anti-Enumeration Tracking

CREATE TABLE IF NOT EXISTS edge_cart_cache (
  tenant_id TEXT NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
  owner_scope TEXT NOT NULL,
  cart_id TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 0 CHECK (version >= 0),
  payload_json TEXT NOT NULL,
  is_guest INTEGER NOT NULL DEFAULT 1 CHECK (is_guest IN (0, 1)),
  updated_at_ms INTEGER NOT NULL,
  expires_at_ms INTEGER NOT NULL,
  PRIMARY KEY (tenant_id, owner_scope)
);

CREATE INDEX IF NOT EXISTS idx_edge_cart_expiry
  ON edge_cart_cache (is_guest, expires_at_ms);

CREATE TABLE IF NOT EXISTS promotions (
  tenant_id TEXT NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (length(currency) = 3),
  rule_json TEXT NOT NULL,
  min_subtotal_minor INTEGER NOT NULL DEFAULT 0 CHECK (min_subtotal_minor >= 0),
  stackable INTEGER NOT NULL DEFAULT 0 CHECK (stackable IN (0, 1)),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  max_uses_total INTEGER,
  max_uses_per_customer INTEGER,
  used_count INTEGER NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  starts_at_ms INTEGER,
  expires_at_ms INTEGER,
  PRIMARY KEY (tenant_id, code)
);

CREATE TABLE IF NOT EXISTS orders (
  tenant_id TEXT NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
  order_id TEXT NOT NULL,
  owner_scope TEXT NOT NULL,
  customer_email_canonical TEXT,
  warehouse_id TEXT NOT NULL DEFAULT 'wh_default',
  currency TEXT NOT NULL CHECK (length(currency) = 3),
  subtotal_minor INTEGER NOT NULL CHECK (subtotal_minor >= 0),
  discount_minor INTEGER NOT NULL DEFAULT 0 CHECK (discount_minor >= 0 AND discount_minor <= subtotal_minor),
  tax_minor INTEGER NOT NULL DEFAULT 0 CHECK (tax_minor >= 0),
  shipping_minor INTEGER NOT NULL DEFAULT 0 CHECK (shipping_minor >= 0),
  total_minor INTEGER NOT NULL CHECK (total_minor >= 0),
  refunded_minor INTEGER NOT NULL DEFAULT 0 CHECK (refunded_minor >= 0 AND refunded_minor <= total_minor),
  payment_rail TEXT NOT NULL CHECK (payment_rail IN ('stripe', 'crypto', 'store_credit', 'free_order')),
  payment_status TEXT NOT NULL,
  payment_intent_id TEXT,
  idempotency_key TEXT NOT NULL,
  tracking_token_hash TEXT NOT NULL,
  status TEXT NOT NULL,
  fulfillment_status TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  PRIMARY KEY (tenant_id, order_id),
  UNIQUE (tenant_id, owner_scope, idempotency_key)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_unique_payment_intent
  ON orders (tenant_id, payment_intent_id) WHERE payment_intent_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS order_tracking_cache (
  tenant_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  tracking_token_hash TEXT NOT NULL,
  owner_scope TEXT NOT NULL,
  public_view_json TEXT NOT NULL,
  owner_view_json TEXT NOT NULL,
  state_version INTEGER NOT NULL DEFAULT 1,
  updated_at_ms INTEGER NOT NULL,
  PRIMARY KEY (tenant_id, order_id)
);
