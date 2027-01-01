-- [LAYER: INFRASTRUCTURE]
-- MEOW96 Migration 0006: Project Breakwater — Financial Exposure Control,
-- Merchant Live-Payment Authorization, Durable Reservations, Raw Webhook Log & Incident Cases.

CREATE TABLE IF NOT EXISTS breakwater_policy (
  singleton_id INTEGER PRIMARY KEY CHECK (singleton_id = 1),
  policy_version INTEGER NOT NULL DEFAULT 1 CHECK (policy_version >= 1),
  global_live_payments_enabled INTEGER NOT NULL DEFAULT 0 CHECK (global_live_payments_enabled IN (0, 1)),
  global_suspended INTEGER NOT NULL DEFAULT 1 CHECK (global_suspended IN (0, 1)),
  approved_currency TEXT NOT NULL DEFAULT 'USD' CHECK (length(approved_currency) = 3),
  charge_mode TEXT NOT NULL DEFAULT 'unconfigured'
    CHECK (charge_mode IN ('unconfigured', 'destination_charge', 'direct_charge_verified')),
  global_budget_minor INTEGER NOT NULL DEFAULT 0 CHECK (global_budget_minor >= 0),
  max_order_minor INTEGER NOT NULL DEFAULT 0 CHECK (max_order_minor >= 0),
  default_seller_budget_minor INTEGER NOT NULL DEFAULT 0 CHECK (default_seller_budget_minor >= 0),
  default_linked_group_budget_minor INTEGER NOT NULL DEFAULT 0 CHECK (default_linked_group_budget_minor >= 0),
  funded_capital_minor INTEGER NOT NULL DEFAULT 0 CHECK (funded_capital_minor >= 0),
  legacy_outstanding_principal_minor INTEGER NOT NULL DEFAULT 0 CHECK (legacy_outstanding_principal_minor >= 0),
  fee_contingency_minor INTEGER NOT NULL DEFAULT 0 CHECK (fee_contingency_minor >= 0),
  pilot_funding_ref TEXT,
  owner_approval_ref TEXT,
  pilot_expires_at_ms INTEGER,
  invariant_breached INTEGER NOT NULL DEFAULT 0 CHECK (invariant_breached IN (0, 1)),
  reason TEXT NOT NULL DEFAULT 'default_zero_exposure_policy',
  updated_by TEXT NOT NULL DEFAULT 'system:default',
  updated_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS breakwater_merchant_auths (
  tenant_id TEXT PRIMARY KEY REFERENCES tenants(tenant_id) ON DELETE CASCADE,
  can_accept_live_payments INTEGER NOT NULL DEFAULT 0 CHECK (can_accept_live_payments IN (0, 1)),
  can_increase_limits INTEGER NOT NULL DEFAULT 0 CHECK (can_increase_limits IN (0, 1)),
  can_receive_platform_payouts INTEGER NOT NULL DEFAULT 0 CHECK (can_receive_platform_payouts IN (0, 1)),
  operator_approved INTEGER NOT NULL DEFAULT 0 CHECK (operator_approved IN (0, 1)),
  approval_version INTEGER NOT NULL DEFAULT 0 CHECK (approval_version >= 0),
  suspended INTEGER NOT NULL DEFAULT 0 CHECK (suspended IN (0, 1)),
  quarantined INTEGER NOT NULL DEFAULT 0 CHECK (quarantined IN (0, 1)),
  needs_rereview INTEGER NOT NULL DEFAULT 0 CHECK (needs_rereview IN (0, 1)),
  approved_connect_account_id TEXT,
  charge_mode TEXT NOT NULL DEFAULT 'unconfigured'
    CHECK (charge_mode IN ('unconfigured', 'destination_charge', 'direct_charge_verified')),
  linked_group_id TEXT,
  seller_budget_minor INTEGER NOT NULL DEFAULT 0 CHECK (seller_budget_minor >= 0),
  max_order_minor INTEGER NOT NULL DEFAULT 0 CHECK (max_order_minor >= 0),
  approved_listings_json TEXT NOT NULL DEFAULT '{}',
  verification_evidence_json TEXT NOT NULL DEFAULT '{}',
  updated_by TEXT NOT NULL,
  updated_at_ms INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bw_merchants_group ON breakwater_merchant_auths (linked_group_id);

CREATE TABLE IF NOT EXISTS breakwater_exposure_reservations (
  operation_key TEXT PRIMARY KEY,
  provider_idempotency_key TEXT NOT NULL,
  tenant_id TEXT NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
  linked_group_id TEXT,
  order_or_ref_id TEXT NOT NULL,
  owner_scope TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  captured_minor INTEGER NOT NULL DEFAULT 0 CHECK (captured_minor >= 0),
  currency TEXT NOT NULL CHECK (length(currency) = 3),
  destination_account_id TEXT NOT NULL,
  charge_mode TEXT NOT NULL CHECK (charge_mode IN ('destination_charge', 'direct_charge_verified')),
  policy_version INTEGER NOT NULL CHECK (policy_version >= 1),
  approval_version INTEGER NOT NULL CHECK (approval_version >= 0),
  listing_fingerprint TEXT NOT NULL,
  provider_intent_id TEXT,
  status TEXT NOT NULL CHECK (
    status IN (
      'reserved',
      'dispatched',
      'captured',
      'unknown_ambiguous',
      'cancelled_released',
      'late_settled_after_stop'
    )
  ),
  status_reason TEXT,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bw_res_tenant_status ON breakwater_exposure_reservations (tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_bw_res_group_status ON breakwater_exposure_reservations (linked_group_id, status);
CREATE INDEX IF NOT EXISTS idx_bw_res_intent ON breakwater_exposure_reservations (provider_intent_id);

CREATE TABLE IF NOT EXISTS breakwater_policy_audit (
  audit_id TEXT PRIMARY KEY,
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL,
  target_scope TEXT NOT NULL,
  reason TEXT NOT NULL,
  prior_state_summary TEXT NOT NULL,
  new_state_summary TEXT NOT NULL,
  policy_version INTEGER NOT NULL,
  occurred_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS breakwater_webhook_log (
  event_id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  tenant_id TEXT,
  account_id TEXT,
  event_type TEXT NOT NULL,
  payload_sha256 TEXT NOT NULL,
  raw_payload_json TEXT NOT NULL,
  processed INTEGER NOT NULL DEFAULT 0 CHECK (processed IN (0, 1)),
  effect_summary TEXT,
  received_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS breakwater_unmatched_payments (
  record_id TEXT PRIMARY KEY,
  provider_event_id TEXT NOT NULL UNIQUE,
  tenant_id TEXT,
  account_id TEXT,
  provider_ref TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
  currency TEXT NOT NULL CHECK (length(currency) = 3),
  notes TEXT NOT NULL,
  observed_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS breakwater_incident_cases (
  case_id TEXT PRIMARY KEY,
  payment_intent_ref TEXT NOT NULL UNIQUE,
  tenant_id TEXT NOT NULL,
  charge_type TEXT NOT NULL,
  payout_attribution TEXT NOT NULL DEFAULT 'unknown',
  currency TEXT NOT NULL CHECK (length(currency) = 3),
  gross_captured_minor INTEGER NOT NULL CHECK (gross_captured_minor >= 0),
  transferred_minor INTEGER NOT NULL DEFAULT 0 CHECK (transferred_minor >= 0),
  paid_out_minor INTEGER NOT NULL DEFAULT 0 CHECK (paid_out_minor >= 0),
  dispute_id TEXT,
  dispute_deadline_ms INTEGER,
  case_json TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bw_cases_tenant ON breakwater_incident_cases (tenant_id, created_at_ms);
