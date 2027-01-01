-- [LAYER: INFRASTRUCTURE]
-- MEOW96 Migration 0007: REAP High-Throughput Composite Indexes eliminating full-table scans
-- across orders, order tracking purge/TTL sweeps, payment intents, double-entry ledger lookups,
-- returns, gift cards, saved addresses, delivery routes, and Breakwater exposure aggregation.

CREATE INDEX IF NOT EXISTS idx_orders_tenant_created
  ON orders (tenant_id, created_at_ms DESC);

CREATE INDEX IF NOT EXISTS idx_orders_tenant_owner_created
  ON orders (tenant_id, owner_scope, created_at_ms DESC);

CREATE INDEX IF NOT EXISTS idx_order_tracking_order_id
  ON order_tracking_cache (order_id);

CREATE INDEX IF NOT EXISTS idx_order_tracking_updated
  ON order_tracking_cache (updated_at_ms);

CREATE INDEX IF NOT EXISTS idx_payment_intents_tenant_order
  ON payment_intents (tenant_id, order_id);

CREATE INDEX IF NOT EXISTS idx_journal_tenant_ref
  ON double_entry_journal (tenant_id, reference_id);

CREATE INDEX IF NOT EXISTS idx_returns_tenant_order
  ON returns (tenant_id, order_id);

CREATE INDEX IF NOT EXISTS idx_gift_cards_tenant_code
  ON gift_cards (tenant_id, code_hash);

CREATE INDEX IF NOT EXISTS idx_saved_addresses_tenant_owner
  ON saved_addresses (tenant_id, owner_scope);

CREATE INDEX IF NOT EXISTS idx_delivery_routes_driver_token
  ON delivery_routes (driver_token_hash);

CREATE INDEX IF NOT EXISTS idx_bw_res_status
  ON breakwater_exposure_reservations (status);
