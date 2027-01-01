// [LAYER: DOMAIN]
//! Project Breakwater — Financial Exposure Control, Global/Seller Stop Policy,
//! Merchant Privilege Separation & Abuse Telemetry Domain Contracts (0% I/O).

pub mod budget;
pub mod fraud;
pub mod merchant;
pub mod risk_economics;

pub use budget::{
    aggregate_exposure_summary, compute_available_risk_capital_minor,
    validate_exposure_reservation, validate_exposure_reservation_with_totals, ExposureReservation,
    ExposureTelemetrySummary, ReservationCheckDecision, ReservationStatus, ReserveExposureOutcome,
    ReserveExposureRequest, SuspensionReport, SuspensionScope,
};
pub use fraud::{
    evaluate_attempt_fraud, evaluate_attempt_fraud_slices, reconcile_incident_cases,
    AttemptOutcome, CaseAdjustmentKind, CaseAdjustmentRecord, CaseAdjustmentStatus,
    DurableWebhookLogRecord, FraudAction, FraudEvaluationResult, IncidentReconciliationSummary,
    PaymentAttemptRecord, PaymentIncidentCase, PayoutAttribution, UnmatchedPaymentRecord,
    VelocityThresholds,
};
pub use merchant::{
    compute_listing_fingerprint, MerchantAuthorizationRecord, MerchantCapabilities,
    MerchantVerificationEvidence, ProductApprovalSnapshot, StripeFeePayer,
    StripeLossLiabilityController,
};
pub use risk_economics::{
    screen_prohibited_high_risk_listing, LiveRiskOffsetSplit, RiskOffsetEconomicsPolicy,
    StorefrontOpeningFeeReceipt,
};

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use crate::domain::money::CurrencyCode;

/// Separates Article I allowed test-mode checkout from live real-money payment processing.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PaymentExecutionMode {
    #[default]
    TestSandbox,
    Live,
}

/// Explicit Stripe Connect charge routing mode (Unconfigured ALWAYS fails closed).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ConnectChargeMode {
    #[default]
    Unconfigured,
    DestinationCharge,
    DirectChargeVerified,
}

/// Owner-approved funding record required before any positive live pilot limit may activate.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PilotFundingRecord {
    pub funding_ref: String,
    pub owner_approval_ref: String,
    pub funded_by: String,
    pub funded_capital_minor: i64,
    pub legacy_outstanding_principal_minor: i64,
    pub fee_contingency_minor: i64,
    pub currency: CurrencyCode,
    pub activated_at: DateTime<Utc>,
    pub expires_at: DateTime<Utc>,
}

impl PilotFundingRecord {
    /// Net newly-admittable risk capital after deducting legacy exposure and fee contingency.
    pub fn net_admittable_capital_minor(&self) -> i64 {
        compute_available_risk_capital_minor(
            self.funded_capital_minor,
            self.legacy_outstanding_principal_minor,
            self.fee_contingency_minor,
        )
    }

    pub fn is_active_at(&self, now: DateTime<Utc>) -> bool {
        now < self.expires_at && self.net_admittable_capital_minor() > 0
    }
}

/// Operator-authored, versioned global Breakwater policy. Defaults strictly to $0 / OFF.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BreakwaterPolicy {
    pub policy_version: u64,
    pub global_live_payments_enabled: bool,
    pub global_suspended: bool,
    pub approved_currency: CurrencyCode,
    pub charge_mode: ConnectChargeMode,
    pub global_budget_minor: i64,
    pub max_order_minor: i64,
    pub default_seller_budget_minor: i64,
    pub default_linked_group_budget_minor: i64,
    pub pilot_funding: Option<PilotFundingRecord>,
    pub velocity_thresholds: VelocityThresholds,
    #[serde(default)]
    pub risk_economics: RiskOffsetEconomicsPolicy,
    pub last_reconciliation_at: Option<DateTime<Utc>>,
    pub max_reconciliation_stale_secs: i64,
    pub invariant_breached: bool,
    pub reason: String,
    pub updated_by: String,
    pub updated_at: DateTime<Utc>,
}

impl Default for BreakwaterPolicy {
    fn default() -> Self {
        Self {
            policy_version: 1,
            global_live_payments_enabled: false,
            global_suspended: true,
            approved_currency: CurrencyCode::usd(),
            charge_mode: ConnectChargeMode::Unconfigured,
            global_budget_minor: 0,
            max_order_minor: 0,
            default_seller_budget_minor: 0,
            default_linked_group_budget_minor: 0,
            pilot_funding: None,
            velocity_thresholds: VelocityThresholds::default(),
            risk_economics: RiskOffsetEconomicsPolicy::default(),
            last_reconciliation_at: None,
            max_reconciliation_stale_secs: 86_400,
            invariant_breached: false,
            reason: "default_zero_exposure_policy".to_string(),
            updated_by: "system:default".to_string(),
            updated_at: Utc::now(),
        }
    }
}

impl BreakwaterPolicy {
    /// Returns the effective platform-wide principal budget ceiling (0 when unfunded, stopped, or expired).
    pub fn effective_global_budget_minor(&self, now: DateTime<Utc>) -> i64 {
        if !self.global_live_payments_enabled
            || self.global_suspended
            || self.invariant_breached
            || self.charge_mode == ConnectChargeMode::Unconfigured
        {
            return 0;
        }
        let Some(ref funding) = self.pilot_funding else {
            return 0;
        };
        if !funding.is_active_at(now) || funding.currency != self.approved_currency {
            return 0;
        }
        let net_cap = funding.net_admittable_capital_minor();
        self.global_budget_minor.max(0).min(net_cap)
    }

    pub fn is_reconciliation_stale(&self, now: DateTime<Utc>) -> bool {
        if self.max_reconciliation_stale_secs <= 0 {
            return false;
        }
        let Some(last) = self.last_reconciliation_at else {
            return false;
        };
        now.signed_duration_since(last).num_seconds() > self.max_reconciliation_stale_secs
    }
}

/// Immutable operator audit log record for every policy, suspension, and privilege mutation.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PolicyAuditEntry {
    pub audit_id: String,
    pub actor_id: String,
    pub action: String,
    pub target_scope: String,
    pub reason: String,
    pub prior_state_summary: String,
    pub new_state_summary: String,
    pub policy_version: u64,
    pub occurred_at: DateTime<Utc>,
}

/// High-severity operator alert generated on budget exhaustion, late settlement, or anomaly.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BreakwaterAlert {
    pub alert_id: String,
    pub severity: String,
    pub code: String,
    pub tenant_id: Option<String>,
    pub message: String,
    pub occurred_at: DateTime<Utc>,
}
