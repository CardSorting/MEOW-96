// [LAYER: UI]
// Shared MEOW96 Multi-Tenant Commerce Type Contracts.

interface ProductVariant {
  variant_id: string;
  sku: string;
  label: string;
  price_minor: number;
  min_qty: number;
  max_qty: number | null;
  retired: boolean;
  version: number;
}

export interface Product {
  product_id: string;
  tenant_id: string;
  sku: string;
  title: string;
  description: string;
  active: boolean;
  is_digital: boolean;
  track_inventory: boolean;
  base_price_minor: number;
  currency: string;
  variants: ProductVariant[];
  version: number;
}

interface CartLine {
  product_id: string;
  variant_id: string | null;
  sku: string;
  title: string;
  unit_price_minor: number;
  quantity: number;
  is_digital: boolean;
  offer_fingerprint: string;
}

export interface Cart {
  cart_id: string;
  tenant_id: string;
  owner_scope: string;
  is_guest: boolean;
  version: number;
  currency: string;
  items: CartLine[];
  promo_codes: string[];
  subtotal_minor: number;
  item_count: number;
  status: string;
}

interface CartLineValidation {
  product_id: string;
  variant_id: string | null;
  status: "current_valid" | "price_changed" | "insufficient_stock" | "out_of_stock" | "unavailable";
  expected_price_minor: number;
  current_price_minor: number | null;
  available_qty: number;
  requested_qty: number;
  reason: string | null;
}

export interface CartRevalidationReport {
  overall_valid: boolean;
  lines: CartLineValidation[];
  updated_subtotal_minor: number;
}

interface LaneSaturationSnapshot {
  lane: string;
  active: number;
  effective_global_limit: number;
  max_global_limit: number;
  max_per_tenant_limit: number;
  circuit_state: string;
  admitted_total: number;
  rejected_total: number;
  coalesced_total: number;
  last_adjustment_reason: string;
}

export interface KernelDiagnosticsSnapshot {
  lanes: LaneSaturationSnapshot[];
  checkout_admission: {
    global_active: number;
    global_max: number;
    express_reserve_slots: number;
    fair_reserve_slots: number;
    admitted_immediate_total: number;
    admitted_express_total: number;
    rejected_capacity_global: number;
    rejected_capacity_tenant: number;
  };
  work_reconciliation: {
    active_claims: number;
    verified_receipts: number;
    uncertain_pending: number;
    audit_chain_valid: boolean;
  };
  inventory_conservation: {
    healthy: boolean;
    buckets_checked: number;
    active_holds_checked: number;
    violations: string[];
  };
  cart_store: {
    shards: number;
    active_carts: number;
    cas_conflicts_total: number;
  };
}

export interface PromoPreview {
  total_discount_minor: number;
  free_shipping: boolean;
}

export interface OrderTrackingSnapshot {
  order_id: string;
  status: string;
  fulfillment_status: string;
  payment_status: string;
  total_minor: number;
  currency: string;
  masked_email: string | null;
}

export interface ContainmentPolicySnapshot {
  revision: number;
  pause_checkouts: boolean;
  pause_new_carts: boolean;
  emergency_shed_percent: number;
  throttled_tenants: Record<string, string>;
  reason: string | null;
}

export interface UpdateContainmentRequest {
  expected_revision: number;
  pause_checkouts?: boolean;
  pause_new_carts?: boolean;
  emergency_shed_percent?: number;
  reason?: string;
}

export interface LocalCommerceOptionsSnapshot {
  pickup_enabled: boolean;
  local_delivery_enabled: boolean;
  delivery_radius_km: number;
  free_delivery_over_minor: number | null;
  currency: string;
}

export interface MerchantAnalyticsSnapshot {
  tenant_id: string;
  currency: string;
  total_orders: number;
  gross_merchandise_value_minor: number;
  net_revenue_minor: number;
  average_order_value_minor: number;
  refund_rate_bps: number;
  open_exceptions_count: number;
  open_returns_count: number;
  active_entitlements_count: number;
}

export interface MerchantBalanceSummary {
  tenant_id: string;
  currency: string;
  gross_revenue_minor: number;
  shipping_revenue_minor: number;
  discounts_minor: number;
  refunds_minor: number;
  platform_fees_minor: number;
  tax_collected_minor: number;
  payouts_settled_minor: number;
  available_payout_minor: number;
  journal_entries_scanned: number;
}

export interface MerchantPayoutRecord {
  payout_id: string;
  tenant_id: string;
  idempotency_key: string;
  currency: string;
  amount_minor: number;
  destination_label: string;
  memo: string;
  status: "settled" | "reversed";
  created_at: string;
}

export interface TaxPreviewReport {
  tenant_id: string;
  currency: string;
  country: string;
  region: string | null;
  subtotal_minor: number;
  discount_minor: number;
  shipping_minor: number;
  tax_minor: number;
  total_minor: number;
}

export interface SavedAddressRecord {
  address_id: string;
  tenant_id: string;
  owner_scope: string;
  label: string;
  recipient_name: string;
  is_default: boolean;
  address: {
    country: string;
    region?: string | null;
    postal_code?: string | null;
    city?: string | null;
    line1: string;
  };
}

interface ReceiptTaxBreakdown {
  tax_class: string;
  taxable_base_minor: number;
  tax_minor: number;
}

export interface OrderReceipt {
  receipt_number: string;
  tenant_id: string;
  tenant_slug: string;
  merchant_name: string;
  order_id: string;
  issued_at: string;
  currency: string;
  status: string;
  subtotal_minor: number;
  discount_minor: number;
  tax_minor: number;
  shipping_minor: number;
  total_minor: number;
  store_credit_applied_minor: number;
  external_gateway_minor: number;
  refunded_minor: number;
  net_paid_minor: number;
  tax_breakdown: ReceiptTaxBreakdown[];
  receipt_sha256: string;
}

export interface CommerceEventRecord {
  event_id: string;
  tenant_id: string;
  kind: string;
  aggregate_id: string;
  payload_json: string;
  signature_hmac_sha256: string;
  acked: boolean;
  delivery_attempts: number;
  last_error: string | null;
  dead_lettered: boolean;
  created_at: string;
  acked_at: string | null;
}

export interface ByocShippingSummary {
  configured: boolean;
  tenant_id: string;
  provider: "easypost" | "shippo" | "shipengine" | "manual" | null;
  account_label: string | null;
  key_last4: string | null;
  origin_postal_code: string | null;
  origin_country: string | null;
  sandbox_mode: boolean;
  updated_at: string | null;
}

export interface ShippingRateQuote {
  rate_id: string;
  provider: string;
  carrier: string;
  service_level: string;
  amount_minor: number;
  currency: string;
  estimated_days: number;
}

export interface BuyShippingLabelOutcome {
  label: {
    label_id: string;
    order_id: string;
    shipment_id: string;
    carrier: string;
    service_level: string;
    tracking_number: string;
    label_url: string;
    rate_minor: number;
    currency: string;
  };
  replayed: boolean;
}

export interface DeliveryRouteRecord {
  route_id: string;
  tenant_id: string;
  driver_name: string;
  status: "draft" | "dispatched" | "completed" | "cancelled";
  total_distance_km: number;
  stops: Array<{
    stop_id: string;
    order_id: string;
    recipient_name: string;
    sequence: number;
    status: "pending" | "arrived" | "delivered" | "failed";
  }>;
}

export interface TenantBillingProfile {
  tenant_id: string;
  plan_tier: "starter" | "growth" | "enterprise";
  subscription_status: "free" | "trialing" | "active" | "past_due" | "paused" | "cancelled";
  connect_account_id: string | null;
  connect_charges_enabled: boolean;
  connect_payouts_enabled: boolean;
  cancel_at_period_end: boolean;
}

export interface MerchantRiskAssessment {
  tenant_id: string;
  score: number;
  decision: "allow" | "monitor" | "manual_review" | "block";
  hard_blocked: boolean;
  override_applied: "allow_override" | "force_block" | null;
  findings: Array<{
    code: string;
    severity: string;
    weight: number;
    hard_block: boolean;
    summary: string;
  }>;
  evidence_sha256: string;
}

export interface WebhookEndpointSummary {
  endpoint_id: string;
  tenant_id: string;
  target_url: string;
  subscribed_events: string[];
  secret_last4: string;
  active: boolean;
}

export interface SavedForLaterItem {
  item_id: string;
  tenant_id: string;
  owner_scope: string;
  product_id: string;
  variant_id: string | null;
  quantity: number;
  saved_at: string;
}

export interface CustomerLtvSummary {
  tenant_id: string;
  owner_scope: string;
  customer_email_canonical: string | null;
  order_count: number;
  gross_spent_minor: number;
  refunded_minor: number;
  net_ltv_minor: number;
  store_credit_balance_minor: number;
  last_order_at: string;
}

export interface ProductBundle {
  bundle_id: string;
  tenant_id: string;
  sku: string;
  title: string;
  description: string;
  components: Array<{ product_id: string; variant_id: string | null; quantity: number }>;
  bundle_price_minor: number;
  currency: string;
  active: boolean;
}

export interface OrderNoteRecord {
  note_id: string;
  tenant_id: string;
  order_id: string;
  author_id: string;
  body: string;
  internal_only: boolean;
  created_at: string;
}

export type DeploymentMode = "single_tenant" | "multi_tenant";
type PreflightStatus = "ok" | "warning" | "action_required";

export interface DeploymentPreflightCheck {
  name: string;
  status: PreflightStatus;
  detail: string;
  remediation: string | null;
}

export interface OperatorObligationDisclosure {
  mode: DeploymentMode;
  title: string;
  recommended_for: string;
  payment_liability_summary: string;
  obligations: string[];
  deployment_notes: string[];
  required_acknowledgement_phrase: string;
}

export interface DeploymentInstallationState {
  installed: boolean;
  mode: DeploymentMode;
  site_name: string;
  primary_tenant_id: string | null;
  primary_store_slug: string | null;
  admin_user_id: string | null;
  admin_email: string | null;
  obligations_acknowledged: boolean;
  acknowledgement_phrase: string | null;
  acknowledged_at: string | null;
  installed_at: string | null;
  version: number;
}

export interface SetupStatusResponse {
  installed: boolean;
  mode: DeploymentMode;
  mode_locked_by_env: boolean;
  setup_token_required: boolean;
  site_name: string;
  primary_tenant_id: string | null;
  primary_store_slug: string | null;
  tenant_count: number;
  allow_additional_tenants: boolean;
  live_payments_default_budget_minor: number;
  preflight: DeploymentPreflightCheck[];
  mode_disclosures: OperatorObligationDisclosure[];
}

export interface InitializeDeploymentInput {
  mode: DeploymentMode;
  site_name: string;
  primary_store_slug: string;
  primary_store_name: string;
  default_currency?: string;
  admin_user_id?: string;
  admin_email: string;
  acknowledgement_phrase: string;
  setup_token?: string;
  blueprint_id?: string;
}

interface BlueprintVariantSeed {
  variant_id: string;
  sku: string;
  label: string;
  price_minor: number;
  initial_stock: number;
}

interface BlueprintProductSeed {
  product_id: string;
  sku: string;
  title: string;
  description: string;
  base_price_minor: number;
  is_digital: boolean;
  track_inventory: boolean;
  initial_stock: number;
  variants: BlueprintVariantSeed[];
}

interface BlueprintPromoSeed {
  code: string;
  discount_bps: number | null;
  fixed_off_minor: number | null;
  min_subtotal_minor: number;
  max_uses_per_customer: number;
}

export interface CommerceBlueprint {
  schema_version: number;
  blueprint_id: string;
  name: string;
  vertical: string;
  tagline: string;
  recommended_mode: DeploymentMode;
  recommended_extensions: string[];
  default_currency: string;
  products: BlueprintProductSeed[];
  promotions: BlueprintPromoSeed[];
}

interface ApplyBlueprintOutcome {
  blueprint_id: string;
  blueprint_name: string;
  tenant_id: string;
  store_slug: string;
  products_seeded: number;
  stock_buckets_seeded: number;
  total_units_seeded: number;
  promotions_seeded: number;
  inventory_conservation_healthy: boolean;
}

export interface InitializeDeploymentOutcome {
  installation: DeploymentInstallationState;
  primary_tenant_id: string;
  primary_store_slug: string;
  admin_bearer_token: string;
  store_owner_bearer_token: string;
  blueprint_applied?: ApplyBlueprintOutcome | null;
  next_steps: string[];
}

export interface UpdateDeploymentModeInput {
  mode: DeploymentMode;
  acknowledgement_phrase: string;
  reason: string;
}

export interface CommerceFreedom {
  code: string;
  title: string;
  guarantee: string;
  enforcement: string;
}

export interface PortabilityManifest {
  kernel: string;
  version: string;
  license: string;
  deployment_mode: DeploymentMode;
  installed: boolean;
  sqlite_durable: boolean;
  snapshot_schema_version: number;
  portability_guarantee: string;
  inventory_conservation_healthy: boolean;
  tenant_count: number;
  checkout_express_reserve_slots: number;
  four_commerce_freedoms: CommerceFreedom[];
  preflight: DeploymentPreflightCheck[];
}

export interface DurableSnapshotEnvelope {
  schema_version: number;
  captured_at: string;
  sha256_checksum: string;
  payload_json: string;
}

export interface PortabilityVerifyReport {
  schema_version: number;
  checksum_valid: boolean;
  sha256_checksum: string;
  payload_bytes: number;
  ready_to_import: boolean;
  deployment_mode: DeploymentMode | null;
  tenants_count: number;
  products_count: number;
  stock_buckets_count: number;
  orders_count: number;
  journal_entries_count: number;
}

type ExtensionCapability =
  | "storefront_embed"
  | "bio_nfc"
  | "creator_inbox"
  | "media_streaming"
  | "theme_overlay"
  | "webhook_consumer"
  | "analytics_export";

type ExtensionTrustTier = "first_party_verified" | "community_audited";

export interface ExtensionManifest {
  extension_id: string;
  name: string;
  category: string;
  version: string;
  summary: string;
  trust_tier: ExtensionTrustTier;
  capabilities: ExtensionCapability[];
  forbidden_surfaces: string[];
  api_prefix: string;
  zero_kernel_coupling: boolean;
  sha256_manifest_digest: string;
}
