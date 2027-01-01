// [LAYER: UI]

export type InferenceTierKind = "free" | "global" | "standard" | "pro" | "enterprise";

export type BillingInterval = "monthly" | "annual";

export type SubscriptionBillingStatus =
  | "unsubscribed"
  | "free"
  | "active"
  | "trialing"
  | "past_due"
  | "paused"
  | "canceled"
  | "incomplete"
  | "unpaid";

export type BillingPortalFlow =
  | "payment_method_update"
  | "subscription_update"
  | "subscription_cancel";

export interface StorefrontMonetizationPlan {
  tier: InferenceTierKind;
  code: string;
  name: string;
  tagline: string;
  monthly_price_cents: number;
  annual_monthly_price_cents: number;
  annual_total_cents: number;
  platform_fee_bps: number;
  shopify_comparison_label: string;
  max_storefronts: number;
  max_products_per_store: number | null;
  max_staff_per_store: number | null;
  allow_custom_domain: boolean;
  allow_paid_memberships_and_ppv: boolean;
  allow_multi_currency: boolean;
  storage_quota_mb: number;
  highlighted: boolean;
  self_serve: boolean;
  features: string[];
}

export interface ShopifySavingsComparison {
  tier: InferenceTierKind;
  monthly_gmv_cents: number;
  galx_monthly_total_cents: number;
  shopify_monthly_total_cents: number;
  monthly_savings_cents: number;
  annual_savings_cents: number;
  shopify_tier_name: string;
}

export interface TenantBillingRecord {
  tenant_id: string;
  stripe_customer_id?: string | null;
  stripe_subscription_id?: string | null;
  stripe_price_id?: string | null;
  plan_tier: InferenceTierKind;
  billing_interval: BillingInterval;
  subscription_status: SubscriptionBillingStatus;
  current_period_end?: string | null;
  cancel_at_period_end: boolean;
  connect_account_id?: string | null;
  connect_charges_enabled: boolean;
  connect_payouts_enabled: boolean;
  connect_details_submitted: boolean;
  connect_country?: string | null;
  connect_default_currency?: string | null;
  gross_volume_cents: number;
  platform_fees_cents: number;
  refunded_volume_cents?: number;
  refunded_platform_fees_cents?: number;
  disputed_volume_cents?: number;
  listing_fees_accrued_cents?: number;
  listing_fees_accrued_millicents?: number;
  listing_fees_settled_millicents?: number;
  published_listings_billed_count?: number;
  nowpayments_wallet_address?: string | null;
  nowpayments_payout_currency?: string | null;
  nowpayments_wallet_verified?: boolean;
  nowpayments_payouts_enabled?: boolean;
  nowpayments_available_payout_cents?: number;
  nowpayments_pending_payout_cents?: number;
  nowpayments_total_paid_out_cents?: number;
  updated_at: string;
}

export interface NowPaymentsPayoutRecord {
  payout_id: string;
  tenant_id: string;
  amount_cents: number;
  currency: string;
  wallet_address: string;
  nowpayments_withdrawal_id?: string | null;
  status: string;
  error_detail?: string | null;
  created_at: string;
  updated_at: string;
}

export interface NowPaymentsStatusResponse {
  configured: boolean;
  sandbox: boolean;
  ipn_configured: boolean;
  payouts_api_configured: boolean;
  wallet_linked: boolean;
  wallet_verified: boolean;
  payouts_enabled: boolean;
  wallet_address?: string | null;
  payout_currency?: string | null;
  available_payout_cents: number;
  pending_payout_cents: number;
  total_paid_out_cents: number;
  min_payout_cents: number;
  platform_fee_bps: number;
  recent_payouts: NowPaymentsPayoutRecord[];
}

export interface LinkNowPaymentsWalletRequest {
  wallet_address: string;
  payout_currency: string;
  payouts_enabled?: boolean;
}

export interface RequestNowPaymentsPayoutResponse {
  payout: NowPaymentsPayoutRecord;
  available_payout_cents: number;
  pending_payout_cents: number;
}

export interface ListingFeeSettlementReceipt {
  tenant_id: string;
  settled_cents: number;
  carried_forward_millicents: number;
  stripe_invoice_item_id?: string | null;
  stripe_customer_id?: string | null;
  idempotency_key: string;
  settled_at: string;
}

export interface CommercialFeeSchedule {
  version: string;
  effective_date: string;
  marketplace_transaction_fee_bps: number;
  listing_upload_fee_cents: number;
  exclude_tax_from_marketplace_fee: boolean;
  stripe_us_standard_bps: number;
  stripe_us_standard_fixed_cents: number;
  enterprise_fair_use_storage_gb: number;
  listing_fee_policy: string;
  refund_policy: string;
  payment_processing_disclosure: string;
}

export interface BillingInvoiceRecord {
  invoice_id: string;
  tenant_id: string;
  stripe_subscription_id?: string | null;
  status: string;
  amount_due_cents: number;
  amount_paid_cents: number;
  currency: string;
  hosted_invoice_url?: string | null;
  invoice_pdf?: string | null;
  period_start?: string | null;
  period_end?: string | null;
  created_at: string;
}

export interface BillingWebhookEventRecord {
  event_id: string;
  event_type: string;
  livemode: boolean;
  source: string;
  tenant_id?: string | null;
  site_slug?: string | null;
  object_id?: string | null;
  outcome: string;
  detail?: string | null;
  received_at: string;
}

export interface StripeLiveReadinessView {
  configured: boolean;
  mode: string;
  publishable_key_present: boolean;
  strict_stripe_settlement: boolean;
  strict_stripe_billing: boolean;
  require_connect_for_checkout: boolean;
  webhook_secret_configured: boolean;
  connect_webhook_secret_configured: boolean;
  billing_portal_configured?: boolean;
  prices_configured: Record<string, boolean>;
  webhook_endpoints: string[];
  live_account_id?: string | null;
  live_charges_enabled?: boolean | null;
  live_livemode?: boolean | null;
  live_probe_error?: string | null;
}

export interface TenantBillingSummary {
  tenant_id: string;
  plan: StorefrontMonetizationPlan;
  billing: TenantBillingRecord;
  storefront_count: number;
  storage_used_bytes: number;
  storage_quota_bytes: number;
  stripe: StripeLiveReadinessView;
  invoices: BillingInvoiceRecord[];
}

export interface BillingPlansResponse {
  plans: StorefrontMonetizationPlan[];
  fee_schedule?: CommercialFeeSchedule;
  shopify_benchmark_example: ShopifySavingsComparison;
  stripe: StripeLiveReadinessView;
}

export interface BillingSessionUrlResponse {
  session_id?: string | null;
  url: string;
  mode: string;
}

export interface SubscribeTierRequest {
  plan: string;
  interval?: BillingInterval;
  success_url?: string;
  cancel_url?: string;
}

export interface SubscribeTierResponse {
  activated: boolean;
  requires_checkout: boolean;
  plan_tier: InferenceTierKind;
  subscription_status?: SubscriptionBillingStatus;
  tier_subscribed?: boolean;
  summary?: TenantBillingSummary;
  checkout_url?: string | null;
  session_id?: string | null;
  mode?: string;
}

export type ConnectOnboardingStage =
  | "not_connected"
  | "action_required"
  | "pending_verification"
  | "restricted"
  | "active";

export interface ConnectOnboardingResponse {
  account_id: string;
  onboarding_url: string;
  expires_at?: number | null;
  mode: string;
  country?: string | null;
  business_type?: string | null;
  reused_existing_account?: boolean;
}

export type ConnectRiskDecision = "allow" | "allow_monitored" | "manual_review" | "block";

export type ConnectRiskTier = "low" | "elevated" | "high" | "critical";

export type ConnectRiskOverrideAction =
  | "approve_override"
  | "require_review"
  | "block"
  | "quarantine"
  | "clear_override";

export interface ConnectRiskFinding {
  code: string;
  pillar: string;
  severity: "info" | "low" | "medium" | "high" | "critical" | string;
  weight: number;
  hard_block: boolean;
  summary: string;
  remediation: string;
  evidence_snippet?: string | null;
}

export interface ConnectRiskOverride {
  action: ConnectRiskOverrideAction;
  reason: string;
  actor: string;
  updated_at: string;
  expires_at?: string | null;
}

export interface ConnectRadarSignals {
  quarantined: boolean;
  early_fraud_warning_count: number;
  radar_review_count: number;
  dispute_count: number;
  disputed_volume_cents: number;
  refunded_volume_cents: number;
  gross_volume_cents: number;
  dispute_rate_bps: number;
  refund_rate_bps: number;
  highest_radar_risk_score?: number | null;
  disabled_reason?: string | null;
  last_event_at?: string | null;
  last_reason?: string | null;
}

export interface ConnectEligibilityAssessment {
  policy_version: string;
  tenant_id: string;
  evaluated_at: string;
  decision: ConnectRiskDecision;
  risk_tier: ConnectRiskTier;
  risk_score: number;
  can_onboard: boolean;
  alternative_payout_suggested: boolean;
  override_applied: boolean;
  active_override?: ConnectRiskOverride | null;
  pillar_scores: Record<string, number>;
  findings: ConnectRiskFinding[];
  remediation_steps: string[];
  radar_signals: ConnectRadarSignals;
  country: string;
  business_type: string;
  attestation_hash: string;
}

export interface ConnectRiskFingerprintRecord {
  hash: string;
  kind: string;
  source_tenant_id: string;
  reason: string;
  severity: string;
  created_at: string;
}

export interface AdminConnectRiskQueueItem {
  tenant_id: string;
  tenant_name?: string | null;
  owner_email?: string | null;
  connect_account_id?: string | null;
  connect_charges_enabled: boolean;
  connect_payouts_enabled: boolean;
  quarantined: boolean;
  assessment: ConnectEligibilityAssessment;
}

export interface AdminConnectRiskQueueResponse {
  policy_version: string;
  summary: {
    total_screened: number;
    blocked: number;
    manual_review: number;
    allow_monitored: number;
    allow: number;
    quarantined: number;
    total_radar_efw: number;
    total_radar_reviews: number;
    total_disputes: number;
    active_fingerprints: number;
  };
  items: AdminConnectRiskQueueItem[];
  fingerprints: ConnectRiskFingerprintRecord[];
}

export interface ConnectStatusResponse {
  connected: boolean;
  account_id?: string | null;
  charges_enabled: boolean;
  payouts_enabled: boolean;
  details_submitted: boolean;
  country?: string | null;
  default_currency?: string | null;
  platform_fee_bps: number;
  onboarding_stage?: ConnectOnboardingStage | string;
  business_type?: string | null;
  disabled_reason?: string | null;
  requirements_currently_due?: string[];
  requirements_past_due?: string[];
  requirements_pending_verification?: string[];
  current_deadline?: number | null;
  payout_destination_summary?: string | null;
  express_dashboard_ready?: boolean;
  can_reset_incomplete?: boolean;
  last_synced_at?: string | null;
  risk_decision?: ConnectRiskDecision | null;
  risk_score?: number | null;
  risk_tier?: ConnectRiskTier | null;
  risk_quarantined?: boolean;
  radar_efw_count?: number;
  radar_review_count?: number;
  dispute_count?: number;
}

export interface StripePlatformStatusResponse {
  stripe: StripeLiveReadinessView;
  platform_rollup: {
    tracked_tenants: number;
    active_paid_tenants: number;
    estimated_mrr_cents: number;
    total_gmv_cents: number;
    total_platform_fees_cents: number;
  };
}
