-- [LAYER: INFRASTRUCTURE]
-- MEOW96 Consolidated Migration 0004: Payment Intents, Webhook Dedup, Hash-Chained Double-Entry Ledger & Store Credits

CREATE TABLE IF NOT EXISTS payment_intents (
  tenant_id TEXT NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
  intent_id TEXT NOT NULL,
  order_id TEXT,
  owner_scope TEXT NOT NULL,
  rail TEXT NOT NULL CHECK (rail IN ('stripe', 'crypto', 'store_credit', 'free_order')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
  currency TEXT NOT NULL CHECK (length(currency) = 3),
  status TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  cart_snapshot_hash TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  PRIMARY KEY (tenant_id, intent_id),
  UNIQUE (tenant_id, owner_scope, idempotency_key)
);

CREATE TABLE IF NOT EXISTS payment_webhook_events (
  event_id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  rail TEXT NOT NULL,
  order_id TEXT NOT NULL,
  processed_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS double_entry_journal (
  tenant_id TEXT NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
  seq INTEGER NOT NULL CHECK (seq >= 1),
  entry_id TEXT NOT NULL UNIQUE,
  reference_id TEXT NOT NULL,
  currency TEXT NOT NULL CHECK (length(currency) = 3),
  memo TEXT NOT NULL,
  legs_json TEXT NOT NULL,
  prev_hash TEXT NOT NULL,
  entry_hash TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  PRIMARY KEY (tenant_id, seq)
);

CREATE TABLE IF NOT EXISTS store_credit_wallets (
  tenant_id TEXT NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
  owner_scope TEXT NOT NULL,
  currency TEXT NOT NULL CHECK (length(currency) = 3),
  balance_minor INTEGER NOT NULL DEFAULT 0 CHECK (balance_minor >= 0),
  updated_at_ms INTEGER NOT NULL,
  PRIMARY KEY (tenant_id, owner_scope, currency)
);
