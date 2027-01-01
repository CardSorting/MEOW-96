-- [LAYER: INFRASTRUCTURE]
-- MEOW96 Consolidated Migration 0002: Multi-Tenant Catalog & Variant-Aware Multi-Warehouse Inventory

CREATE TABLE IF NOT EXISTS products (
  tenant_id TEXT NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  sku TEXT NOT NULL,
  title TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (length(currency) = 3),
  price_minor INTEGER NOT NULL CHECK (price_minor >= 0),
  tax_class TEXT NOT NULL DEFAULT 'standard' CHECK (tax_class IN ('standard', 'reduced', 'digital', 'exempt')),
  is_digital INTEGER NOT NULL DEFAULT 0 CHECK (is_digital IN (0, 1)),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('draft', 'active', 'archived')),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  updated_at_ms INTEGER NOT NULL,
  PRIMARY KEY (tenant_id, product_id)
);

CREATE TABLE IF NOT EXISTS product_variants (
  tenant_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  variant_id TEXT NOT NULL,
  sku TEXT NOT NULL,
  label TEXT NOT NULL,
  price_minor INTEGER NOT NULL CHECK (price_minor >= 0),
  min_qty INTEGER NOT NULL DEFAULT 1 CHECK (min_qty >= 1),
  max_qty INTEGER CHECK (max_qty IS NULL OR max_qty >= min_qty),
  retired INTEGER NOT NULL DEFAULT 0 CHECK (retired IN (0, 1)),
  version INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, product_id, variant_id),
  FOREIGN KEY (tenant_id, product_id) REFERENCES products(tenant_id, product_id) ON DELETE CASCADE
);

-- Variant-aware multi-warehouse conservation table: reserved <= on_hand ALWAYS enforced at SQL level!
CREATE TABLE IF NOT EXISTS inventory_buckets (
  tenant_id TEXT NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
  product_id TEXT NOT NULL,
  variant_id TEXT NOT NULL DEFAULT '_',
  warehouse_id TEXT NOT NULL DEFAULT 'wh_default',
  on_hand INTEGER NOT NULL DEFAULT 0 CHECK (on_hand >= 0),
  reserved INTEGER NOT NULL DEFAULT 0 CHECK (reserved >= 0 AND reserved <= on_hand),
  committed_total INTEGER NOT NULL DEFAULT 0 CHECK (committed_total >= 0),
  version INTEGER NOT NULL DEFAULT 1,
  updated_at_ms INTEGER NOT NULL,
  PRIMARY KEY (tenant_id, product_id, variant_id, warehouse_id)
);

CREATE TABLE IF NOT EXISTS inventory_holds (
  hold_id TEXT PRIMARY KEY,
  fence_token INTEGER NOT NULL,
  tenant_id TEXT NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
  owner_scope TEXT NOT NULL,
  order_id TEXT,
  product_id TEXT NOT NULL,
  variant_id TEXT NOT NULL DEFAULT '_',
  warehouse_id TEXT NOT NULL DEFAULT 'wh_default',
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'committed', 'released', 'expired')),
  expires_at_ms INTEGER NOT NULL,
  created_at_ms INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_holds_active_expiry
  ON inventory_holds (expires_at_ms) WHERE status = 'active';
