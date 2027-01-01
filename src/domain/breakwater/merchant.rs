// [LAYER: DOMAIN]
//! Article I Merchant Privilege Separation, Operator Approval, Listing Revision Pinning &
//! Connect Destination Binding (0% I/O).

use std::collections::BTreeMap;

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use crate::domain::breakwater::{ConnectChargeMode, StorefrontOpeningFeeReceipt};
use crate::domain::money::CurrencyCode;
use crate::plumbing::crypto::sha256_hex;

/// Article I explicit capability matrix. Self-service onboarding NEVER grants live money rights.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MerchantCapabilities {
    pub can_create_account: bool,
    pub can_create_storefront: bool,
    pub can_create_products: bool,
    pub can_run_test_checkout: bool,
    /// Denied by default; requires explicit PlatformAdmin approval + funded pilot.
    pub can_accept_live_payments: bool,
    /// Denied by default; sellers can never raise their own exposure limits.
    pub can_increase_limits: bool,
    /// Denied by default; platform-controlled fund releases require explicit operator grant.
    pub can_receive_platform_payouts: bool,
}

impl Default for MerchantCapabilities {
    fn default() -> Self {
        Self {
            can_create_account: true,
            can_create_storefront: true,
            can_create_products: true,
            can_run_test_checkout: true,
            can_accept_live_payments: false,
            can_increase_limits: false,
            can_receive_platform_payouts: false,
        }
    }
}

/// Pinned product listing approval record: any price/currency/version change invalidates stale grants.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ProductApprovalSnapshot {
    pub product_id: String,
    pub approved_version: u64,
    pub approved_price_minor: i64,
    pub currency: CurrencyCode,
    pub listing_fingerprint: String,
    pub approved_at: DateTime<Utc>,
    pub approved_by: String,
}

/// Documented business, product, pricing & fulfillment verification evidence collected before activation.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct MerchantVerificationEvidence {
    pub business_verified: bool,
    pub product_verified: bool,
    pub pricing_verified: bool,
    pub fulfillment_evidence_ref: Option<String>,
    pub notes: String,
}

/// Explicit Stripe Connect loss-liability controller (`controller.losses.payments`).
/// Direct-liability live charges REQUIRE `StripeOwned` (`controller[losses][payments]=stripe`).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum StripeLossLiabilityController {
    #[default]
    Unverified,
    StripeOwned,
    PlatformOwned,
}

/// Explicit Stripe Connect processing-fee payer (`controller.fees.payer`).
/// Direct-liability live charges REQUIRE `ConnectedAccount` (`controller[fees][payer]=account`).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum StripeFeePayer {
    #[default]
    Unverified,
    ConnectedAccount,
    Platform,
}

/// Authoritative per-tenant live payment authorization state (strictly operator-managed).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MerchantAuthorizationRecord {
    pub tenant_id: String,
    pub capabilities: MerchantCapabilities,
    pub operator_approved: bool,
    pub approval_version: u64,
    pub suspended: bool,
    pub quarantined: bool,
    pub suspension_reason: Option<String>,
    pub approved_connect_account_id: Option<String>,
    pub charge_mode: ConnectChargeMode,
    #[serde(default)]
    pub losses_controller: StripeLossLiabilityController,
    #[serde(default)]
    pub fee_payer: StripeFeePayer,
    pub linked_group_id: Option<String>,
    pub owner_user_ids: Vec<String>,
    pub owner_emails_canonical: Vec<String>,
    pub seller_budget_minor: i64,
    pub max_order_minor: i64,
    pub approved_listings: BTreeMap<String, ProductApprovalSnapshot>,
    pub verification_evidence: MerchantVerificationEvidence,
    #[serde(default)]
    pub opening_fee_receipt: Option<StorefrontOpeningFeeReceipt>,
    pub needs_rereview: bool,
    pub rereview_reason: Option<String>,
    pub updated_by: String,
    pub updated_at: DateTime<Utc>,
}

impl MerchantAuthorizationRecord {
    pub fn default_for_tenant(tenant_id: &str) -> Self {
        Self {
            tenant_id: tenant_id.to_string(),
            capabilities: MerchantCapabilities::default(),
            operator_approved: false,
            approval_version: 0,
            suspended: false,
            quarantined: false,
            suspension_reason: None,
            approved_connect_account_id: None,
            charge_mode: ConnectChargeMode::Unconfigured,
            losses_controller: StripeLossLiabilityController::Unverified,
            fee_payer: StripeFeePayer::Unverified,
            linked_group_id: None,
            owner_user_ids: Vec::new(),
            owner_emails_canonical: Vec::new(),
            seller_budget_minor: 0,
            max_order_minor: 0,
            approved_listings: BTreeMap::new(),
            verification_evidence: MerchantVerificationEvidence::default(),
            opening_fee_receipt: None,
            needs_rereview: false,
            rereview_reason: None,
            updated_by: "system:default".to_string(),
            updated_at: Utc::now(),
        }
    }

    pub fn is_live_eligible(&self) -> bool {
        let direct_liability_ok = self.charge_mode != ConnectChargeMode::DirectChargeVerified
            || (self.losses_controller == StripeLossLiabilityController::StripeOwned
                && self.fee_payer == StripeFeePayer::ConnectedAccount);
        self.operator_approved
            && !self.suspended
            && !self.quarantined
            && !self.needs_rereview
            && self.capabilities.can_accept_live_payments
            && self.charge_mode != ConnectChargeMode::Unconfigured
            && direct_liability_ok
            && self
                .approved_connect_account_id
                .as_deref()
                .is_some_and(|s| !s.trim().is_empty())
    }
}

/// Computes a deterministic SHA-256 fingerprint pinning product revision, price, and currency.
pub fn compute_listing_fingerprint(
    tenant_id: &str,
    product_id: &str,
    version: u64,
    unit_price_minor: i64,
    currency: &CurrencyCode,
) -> String {
    let raw = format!(
        "{tenant_id}|{product_id}|v{version}|{unit_price_minor}|{}",
        currency.as_str()
    );
    sha256_hex(raw.as_bytes())
}
