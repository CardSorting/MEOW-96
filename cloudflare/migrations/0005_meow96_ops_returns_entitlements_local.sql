-- [LAYER: INFRASTRUCTURE]
-- MEOW96 Migration 0005: Carrier Shipments, Operational Exceptions, RMA Returns,
-- Digital Entitlements, Auditable Store-Credit Entries, Local Commerce & Containment Policy.

CREATE TABLE IF NOT EXISTS shipments (
  shipment_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  carrier TEXT NOT NULL,
  tracking_number TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'label_created',
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  FOREIGN KEY (tenant_id) REFERENCES tenants(tenant_id)
);

CREATE TABLE IF NOT EXISTS webhook_endpoints (
  endpoint_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  target_url TEXT NOT NULL,
  subscribed_events_json TEXT NOT NULL DEFAULT '[]',
  secret_hash TEXT NOT NULL,
  secret_last4 TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  FOREIGN KEY (tenant_id) REFERENCES tenants(tenant_id)
);
CREATE INDEX IF NOT EXISTS idx_webhook_endpoints_tenant ON webhook_endpoints (tenant_id, active);

CREATE TABLE IF NOT EXISTS merchant_risk_overrides (
  tenant_id TEXT PRIMARY KEY,
  action TEXT NOT NULL CHECK (action IN ('allow_override', 'force_block')),
  reason TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  FOREIGN KEY (tenant_id) REFERENCES tenants(tenant_id)
);

CREATE TABLE IF NOT EXISTS saved_for_later_items (
  item_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  owner_scope TEXT NOT NULL,
  product_id TEXT NOT NULL,
  variant_id TEXT,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  saved_at_ms INTEGER NOT NULL,
  FOREIGN KEY (tenant_id) REFERENCES tenants(tenant_id)
);
CREATE INDEX IF NOT EXISTS idx_saved_for_later_owner ON saved_for_later_items (tenant_id, owner_scope, saved_at_ms);

CREATE TABLE IF NOT EXISTS product_bundles (
  bundle_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  sku TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  components_json TEXT NOT NULL DEFAULT '[]',
  bundle_price_minor INTEGER NOT NULL CHECK (bundle_price_minor >= 0),
  currency TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  updated_at_ms INTEGER NOT NULL,
  FOREIGN KEY (tenant_id) REFERENCES tenants(tenant_id)
);
CREATE INDEX IF NOT EXISTS idx_product_bundles_tenant ON product_bundles (tenant_id, active);

CREATE TABLE IF NOT EXISTS order_notes (
  note_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  author_id TEXT NOT NULL,
  body TEXT NOT NULL,
  internal_only INTEGER NOT NULL DEFAULT 1 CHECK (internal_only IN (0, 1)),
  created_at_ms INTEGER NOT NULL,
  FOREIGN KEY (tenant_id) REFERENCES tenants(tenant_id)
);
CREATE INDEX IF NOT EXISTS idx_order_notes_order ON order_notes (tenant_id, order_id, created_at_ms);
CREATE INDEX IF NOT EXISTS idx_shipments_tenant_order ON shipments (tenant_id, order_id);

CREATE TABLE IF NOT EXISTS shipment_events (
  event_id TEXT PRIMARY KEY,
  shipment_id TEXT NOT NULL,
  tenant_id TEXT NOT NULL,
  status TEXT NOT NULL,
  location TEXT,
  detail TEXT NOT NULL,
  occurred_at_ms INTEGER NOT NULL,
  FOREIGN KEY (shipment_id) REFERENCES shipments(shipment_id)
);
CREATE INDEX IF NOT EXISTS idx_shipment_events_ship ON shipment_events (shipment_id, occurred_at_ms);

CREATE TABLE IF NOT EXISTS operational_exceptions (
  exception_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  order_id TEXT,
  kind TEXT NOT NULL,
  severity TEXT NOT NULL,
  summary TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  resolution_note TEXT,
  resolved_by TEXT,
  created_at_ms INTEGER NOT NULL,
  resolved_at_ms INTEGER,
  FOREIGN KEY (tenant_id) REFERENCES tenants(tenant_id)
);
CREATE INDEX IF NOT EXISTS idx_exceptions_tenant_status ON operational_exceptions (tenant_id, status, created_at_ms);

CREATE TABLE IF NOT EXISTS returns (
  return_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  owner_scope TEXT NOT NULL,
  items_json TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'approved', 'rejected', 'completed')),
  to_store_credit INTEGER NOT NULL DEFAULT 0 CHECK (to_store_credit IN (0, 1)),
  restock INTEGER NOT NULL DEFAULT 1 CHECK (restock IN (0, 1)),
  refund_minor INTEGER NOT NULL DEFAULT 0 CHECK (refund_minor >= 0),
  processed_by TEXT,
  resolution_note TEXT,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  FOREIGN KEY (tenant_id) REFERENCES tenants(tenant_id)
);

CREATE TABLE IF NOT EXISTS digital_entitlements (
  entitlement_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  line_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  variant_id TEXT,
  owner_scope TEXT NOT NULL,
  license_key_hash TEXT NOT NULL,
  download_count INTEGER NOT NULL DEFAULT 0 CHECK (download_count >= 0),
  max_downloads INTEGER NOT NULL DEFAULT 5 CHECK (max_downloads >= 1 AND download_count <= max_downloads),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked', 'expired')),
  revoked_reason TEXT,
  granted_at_ms INTEGER NOT NULL,
  revoked_at_ms INTEGER,
  FOREIGN KEY (tenant_id) REFERENCES tenants(tenant_id)
);
CREATE INDEX IF NOT EXISTS idx_entitlements_tenant_owner ON digital_entitlements (tenant_id, owner_scope);
CREATE INDEX IF NOT EXISTS idx_entitlements_tenant_order ON digital_entitlements (tenant_id, order_id);

CREATE TABLE IF NOT EXISTS store_credit_entries (
  entry_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  owner_scope TEXT NOT NULL,
  currency TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('issue', 'redeem', 'refund_credit', 'reversal', 'adjustment')),
  delta_minor INTEGER NOT NULL CHECK (delta_minor != 0),
  balance_after_minor INTEGER NOT NULL CHECK (balance_after_minor >= 0),
  reference_id TEXT NOT NULL,
  memo TEXT NOT NULL,
  reversed_by_entry_id TEXT,
  created_at_ms INTEGER NOT NULL,
  FOREIGN KEY (tenant_id) REFERENCES tenants(tenant_id)
);
CREATE INDEX IF NOT EXISTS idx_store_credit_tenant_owner ON store_credit_entries (tenant_id, owner_scope, created_at_ms);

CREATE TABLE IF NOT EXISTS local_commerce_configs (
  tenant_id TEXT PRIMARY KEY,
  pickup_enabled INTEGER NOT NULL DEFAULT 0 CHECK (pickup_enabled IN (0, 1)),
  local_delivery_enabled INTEGER NOT NULL DEFAULT 0 CHECK (local_delivery_enabled IN (0, 1)),
  pickup_locations_json TEXT NOT NULL DEFAULT '[]',
  delivery_radius_km REAL NOT NULL DEFAULT 15.0 CHECK (delivery_radius_km > 0),
  base_delivery_fee_minor INTEGER NOT NULL DEFAULT 599 CHECK (base_delivery_fee_minor >= 0),
  per_km_fee_minor INTEGER NOT NULL DEFAULT 100 CHECK (per_km_fee_minor >= 0),
  free_delivery_over_minor INTEGER,
  currency TEXT NOT NULL DEFAULT 'USD',
  updated_at_ms INTEGER NOT NULL,
  FOREIGN KEY (tenant_id) REFERENCES tenants(tenant_id)
);

CREATE TABLE IF NOT EXISTS local_delivery_quotes (
  quote_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  distance_km REAL NOT NULL CHECK (distance_km >= 0),
  fee_minor INTEGER NOT NULL CHECK (fee_minor >= 0),
  currency TEXT NOT NULL,
  eta_mins INTEGER NOT NULL CHECK (eta_mins >= 0),
  expires_at_ms INTEGER NOT NULL,
  FOREIGN KEY (tenant_id) REFERENCES tenants(tenant_id)
);
CREATE INDEX IF NOT EXISTS idx_local_quotes_exp ON local_delivery_quotes (tenant_id, expires_at_ms);

CREATE TABLE IF NOT EXISTS economic_containment_policy (
  singleton_id INTEGER PRIMARY KEY CHECK (singleton_id = 1),
  revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  pause_checkouts INTEGER NOT NULL DEFAULT 0 CHECK (pause_checkouts IN (0, 1)),
  pause_new_carts INTEGER NOT NULL DEFAULT 0 CHECK (pause_new_carts IN (0, 1)),
  emergency_shed_percent INTEGER NOT NULL DEFAULT 0 CHECK (emergency_shed_percent BETWEEN 0 AND 100),
  throttled_tenants_json TEXT NOT NULL DEFAULT '{}',
  reason TEXT,
  updated_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS commerce_outbox_events (
  event_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  aggregate_id TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  signature_hmac_sha256 TEXT NOT NULL,
  acked INTEGER NOT NULL DEFAULT 0 CHECK (acked IN (0, 1)),
  delivery_attempts INTEGER NOT NULL DEFAULT 0 CHECK (delivery_attempts >= 0),
  last_error TEXT,
  dead_lettered INTEGER NOT NULL DEFAULT 0 CHECK (dead_lettered IN (0, 1)),
  created_at_ms INTEGER NOT NULL,
  acked_at_ms INTEGER,
  FOREIGN KEY (tenant_id) REFERENCES tenants(tenant_id)
);
CREATE INDEX IF NOT EXISTS idx_outbox_tenant_acked ON commerce_outbox_events (tenant_id, acked, created_at_ms);

CREATE TABLE IF NOT EXISTS gift_cards (
  card_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  last4 TEXT NOT NULL,
  currency TEXT NOT NULL,
  initial_minor INTEGER NOT NULL CHECK (initial_minor > 0),
  balance_minor INTEGER NOT NULL CHECK (balance_minor >= 0 AND balance_minor <= initial_minor),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'depleted', 'disabled')),
  recipient_email TEXT,
  expires_at_ms INTEGER,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  FOREIGN KEY (tenant_id) REFERENCES tenants(tenant_id)
);

CREATE TABLE IF NOT EXISTS merchant_payouts (
  payout_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  currency TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  destination_label TEXT NOT NULL,
  memo TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'settled' CHECK (status IN ('settled', 'reversed')),
  created_at_ms INTEGER NOT NULL,
  FOREIGN KEY (tenant_id) REFERENCES tenants(tenant_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_payouts_tenant_idem ON merchant_payouts (tenant_id, idempotency_key);

CREATE TABLE IF NOT EXISTS saved_addresses (
  address_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  owner_scope TEXT NOT NULL,
  label TEXT NOT NULL,
  recipient_name TEXT NOT NULL,
  country TEXT NOT NULL,
  region TEXT,
  postal_code TEXT,
  city TEXT,
  line1 TEXT NOT NULL,
  is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  FOREIGN KEY (tenant_id) REFERENCES tenants(tenant_id)
);

CREATE TABLE IF NOT EXISTS byoc_shipping_configs (
  tenant_id TEXT PRIMARY KEY,
  provider TEXT NOT NULL CHECK (provider IN ('easypost', 'shippo', 'shipengine', 'manual')),
  account_label TEXT NOT NULL,
  api_key_hash TEXT NOT NULL,
  key_last4 TEXT NOT NULL,
  origin_postal_code TEXT NOT NULL,
  origin_country TEXT NOT NULL,
  sandbox_mode INTEGER NOT NULL DEFAULT 1 CHECK (sandbox_mode IN (0, 1)),
  updated_at_ms INTEGER NOT NULL,
  FOREIGN KEY (tenant_id) REFERENCES tenants(tenant_id)
);

CREATE TABLE IF NOT EXISTS shipping_labels (
  label_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  shipment_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  provider TEXT NOT NULL,
  carrier TEXT NOT NULL,
  service_level TEXT NOT NULL,
  tracking_number TEXT NOT NULL,
  label_url TEXT NOT NULL,
  rate_minor INTEGER NOT NULL CHECK (rate_minor > 0),
  currency TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  FOREIGN KEY (tenant_id) REFERENCES tenants(tenant_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_shipping_labels_idem ON shipping_labels (tenant_id, idempotency_key);

CREATE TABLE IF NOT EXISTS delivery_routes (
  route_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  driver_name TEXT NOT NULL,
  driver_token_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'dispatched', 'completed', 'cancelled')),
  stops_json TEXT NOT NULL DEFAULT '[]',
  total_distance_km REAL NOT NULL DEFAULT 0 CHECK (total_distance_km >= 0),
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  FOREIGN KEY (tenant_id) REFERENCES tenants(tenant_id)
);

CREATE TABLE IF NOT EXISTS tenant_billing_profiles (
  tenant_id TEXT PRIMARY KEY,
  plan_tier TEXT NOT NULL DEFAULT 'starter' CHECK (plan_tier IN ('starter', 'growth', 'enterprise')),
  subscription_status TEXT NOT NULL DEFAULT 'active' CHECK (subscription_status IN ('free', 'trialing', 'active', 'past_due', 'paused', 'cancelled')),
  connect_account_id TEXT,
  connect_charges_enabled INTEGER NOT NULL DEFAULT 1 CHECK (connect_charges_enabled IN (0, 1)),
  connect_payouts_enabled INTEGER NOT NULL DEFAULT 1 CHECK (connect_payouts_enabled IN (0, 1)),
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0 CHECK (cancel_at_period_end IN (0, 1)),
  updated_at_ms INTEGER NOT NULL,
  FOREIGN KEY (tenant_id) REFERENCES tenants(tenant_id)
);
