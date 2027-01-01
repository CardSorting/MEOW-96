// [LAYER: DOMAIN]
//! Phase 2 Funded Financial Exposure Budget, Atomic Reservation State Machine &
//! Non-Replenishing Pilot Accounting Invariants (0% I/O).

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use crate::domain::breakwater::{
    BreakwaterAlert, BreakwaterPolicy, ConnectChargeMode, MerchantAuthorizationRecord,
};
use crate::domain::error::CommerceError;
use crate::domain::money::CurrencyCode;

/// Computes net risk capital available for new live admissions after deducting legacy exposure
/// and fee contingency. Non-positive values deny all new live payments.
pub fn compute_available_risk_capital_minor(
    funded_capital_minor: i64,
    legacy_outstanding_principal_minor: i64,
    fee_contingency_minor: i64,
) -> i64 {
    if funded_capital_minor <= 0 {
        return 0;
    }
    funded_capital_minor
        .saturating_sub(legacy_outstanding_principal_minor.max(0))
        .saturating_sub(fee_contingency_minor.max(0))
        .max(0)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ReservationStatus {
    /// Budget reserved locally BEFORE provider call; counts at full value.
    Reserved,
    /// Provider request dispatched / intent created; counts at full value.
    Dispatched,
    /// Provider confirmed capture; permanently consumes pilot allowance (never auto-replenishes).
    Captured,
    /// Ambiguous provider outcome (timeout/network error); retained at full value until reconciled.
    UnknownAmbiguous,
    /// Provider confirmed terminal cancellation/failure with zero ability to settle; budget released.
    CancelledReleased,
    /// Late settlement arrived after global or seller suspension; recorded, escalated, fulfillment held.
    LateSettledAfterStop,
}

impl ReservationStatus {
    /// Whether this reservation consumes funded exposure capacity right now.
    pub fn consumes_exposure(self) -> bool {
        !matches!(self, Self::CancelledReleased)
    }

    /// Whether this reservation represents unresolved in-flight exposure on suspension.
    pub fn is_unresolved(self) -> bool {
        matches!(self, Self::Dispatched | Self::UnknownAmbiguous)
    }
}

/// Durable reservation record binding operation key, provider idempotency key, amount, destination & policy.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ExposureReservation {
    pub operation_key: String,
    pub provider_idempotency_key: String,
    pub tenant_id: String,
    pub linked_group_id: Option<String>,
    pub order_or_ref_id: String,
    pub owner_scope: String,
    pub amount_minor: i64,
    pub captured_minor: i64,
    pub currency: CurrencyCode,
    pub destination_account_id: String,
    pub charge_mode: ConnectChargeMode,
    pub policy_version: u64,
    pub approval_version: u64,
    pub listing_fingerprint: String,
    pub provider_intent_id: Option<String>,
    pub status: ReservationStatus,
    pub status_reason: Option<String>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

/// Atomic reservation request checked in one strongly consistent transaction before provider dispatch.
#[derive(Debug, Clone)]
pub struct ReserveExposureRequest {
    pub operation_key: String,
    pub provider_idempotency_key: String,
    pub tenant_id: String,
    pub order_or_ref_id: String,
    pub owner_scope: String,
    pub amount_minor: i64,
    pub currency: CurrencyCode,
    pub destination_account_id: String,
    pub charge_mode: ConnectChargeMode,
    pub listing_fingerprint: String,
    pub connect_charges_enabled: bool,
    pub now: DateTime<Utc>,
}

/// Result of an atomic reservation check.
#[derive(Debug, Clone)]
pub struct ReserveExposureOutcome {
    pub reservation: ExposureReservation,
    pub idempotent_replay: bool,
    pub global_remaining_minor: i64,
    pub seller_remaining_minor: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SuspensionScope {
    Global,
    Seller(String),
}

/// Report returned on suspension distinguishing pre-dispatch revocations, provider-confirmed
/// cancellations, and remaining unresolved in-flight exposure.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SuspensionReport {
    pub scope: SuspensionScope,
    pub policy_version: u64,
    pub suspended_at: DateTime<Utc>,
    pub revoked_pre_dispatch_keys: Vec<String>,
    pub provider_cancel_candidate_intents: Vec<(String, String, String)>,
    pub provider_confirmed_cancelled_intents: Vec<String>,
    pub unresolved_in_flight_intents: Vec<String>,
    pub unresolved_exposure_minor: i64,
}

/// Operator exposure telemetry strictly separating reserved, captured, remaining, legacy, fees,
/// posted impact, and unmatched external records.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExposureTelemetrySummary {
    pub policy_version: u64,
    pub global_live_payments_enabled: bool,
    pub global_suspended: bool,
    pub currency: CurrencyCode,
    pub charge_mode: ConnectChargeMode,
    pub pilot_active: bool,
    pub pilot_expires_at: Option<DateTime<Utc>>,
    pub funded_capital_minor: i64,
    pub legacy_outstanding_principal_minor: i64,
    pub fee_contingency_minor: i64,
    pub effective_global_budget_minor: i64,
    pub reserved_minor: i64,
    pub captured_minor: i64,
    pub unknown_ambiguous_minor: i64,
    pub late_settled_minor: i64,
    pub remaining_minor: i64,
    pub actual_fees_minor: i64,
    pub net_posted_impact_minor: i64,
    pub unmatched_external_minor: i64,
    pub unmatched_records_count: usize,
    pub invariant_breached: bool,
    pub active_alerts: Vec<BreakwaterAlert>,
}

/// Decision produced by pure atomic reservation validation (`0% I/O`), shared identically by
/// `InMemoryBreakwaterStore` and `SqliteBreakwaterStore` to eliminate policy drift.
pub enum ReservationCheckDecision {
    Replay(ReserveExposureOutcome),
    Admit {
        reservation: ExposureReservation,
        global_remaining_minor: i64,
        seller_remaining_minor: i64,
    },
}

fn positive_min(a: i64, b: i64) -> i64 {
    match (a > 0, b > 0) {
        (true, true) => a.min(b),
        (true, false) => a,
        (false, true) => b,
        (false, false) => 0,
    }
}

fn validate_policy_active(
    policy: &BreakwaterPolicy,
    req: &ReserveExposureRequest,
) -> Result<i64, CommerceError> {
    if !policy.global_live_payments_enabled || policy.global_suspended {
        return Err(CommerceError::Forbidden(
            "global live seller payments are suspended ($0 default allowance)".to_string(),
        ));
    }
    if policy.invariant_breached {
        return Err(CommerceError::Forbidden(
            "exposure invariant breach recorded; live admissions halted pending reconciliation"
                .to_string(),
        ));
    }
    if policy.charge_mode == ConnectChargeMode::Unconfigured {
        return Err(CommerceError::Forbidden(
            "connect charge_mode is unconfigured; failing closed".to_string(),
        ));
    }
    if policy.is_reconciliation_stale(req.now) {
        return Err(CommerceError::Forbidden(
            "exposure reconciliation is stale; live admissions halted".to_string(),
        ));
    }
    let Some(ref funding) = policy.pilot_funding else {
        return Err(CommerceError::Forbidden(
            "no owner-approved pilot funding record; default allowance is $0".to_string(),
        ));
    };
    if req.now >= funding.expires_at {
        return Err(CommerceError::Forbidden(
            "pilot funding authorization expired; allowance reverted to $0".to_string(),
        ));
    }
    if funding.net_admittable_capital_minor() <= 0 {
        return Err(CommerceError::Forbidden(
            "available risk capital after legacy exposure and fee contingency is non-positive"
                .to_string(),
        ));
    }
    let effective_global = policy.effective_global_budget_minor(req.now);
    if effective_global <= 0 {
        return Err(CommerceError::Forbidden(
            "effective platform exposure budget is $0".to_string(),
        ));
    }
    Ok(effective_global)
}

fn validate_merchant_and_destination<'a>(
    policy: &BreakwaterPolicy,
    merchant: Option<&'a MerchantAuthorizationRecord>,
    req: &ReserveExposureRequest,
) -> Result<&'a MerchantAuthorizationRecord, CommerceError> {
    if req.amount_minor <= 0 {
        return Err(CommerceError::BadRequest(
            "live exposure reservation amount_minor must be positive".to_string(),
        ));
    }
    if req.currency != policy.approved_currency {
        return Err(CommerceError::CurrencyMismatch {
            expected: policy.approved_currency.as_str().to_string(),
            actual: req.currency.as_str().to_string(),
        });
    }
    if req.charge_mode == ConnectChargeMode::Unconfigured || req.charge_mode != policy.charge_mode {
        return Err(CommerceError::Forbidden(format!(
            "charge_mode {:?} does not match approved policy charge_mode {:?}",
            req.charge_mode, policy.charge_mode
        )));
    }
    if req.destination_account_id.trim().is_empty() || !req.connect_charges_enabled {
        return Err(CommerceError::Forbidden(
            "missing or disabled Connect destination account; refusing platform-only fallback"
                .to_string(),
        ));
    }
    let auth = merchant.ok_or_else(|| {
        CommerceError::Forbidden(format!(
            "seller '{}' has no explicit operator live-payment approval ($0 default)",
            req.tenant_id
        ))
    })?;
    if auth.suspended || auth.quarantined {
        return Err(CommerceError::TenantQuarantined {
            tenant_id: req.tenant_id.clone(),
            reason: auth
                .suspension_reason
                .clone()
                .unwrap_or_else(|| "seller live payments suspended or quarantined".to_string()),
        });
    }
    if auth.needs_rereview || !auth.is_live_eligible() {
        return Err(CommerceError::Forbidden(format!(
            "seller '{}' is not approved for live payments or requires operator re-review",
            req.tenant_id
        )));
    }
    if auth.approved_connect_account_id.as_deref() != Some(req.destination_account_id.as_str())
        || auth.charge_mode != req.charge_mode
    {
        return Err(CommerceError::Conflict(
            "destination Connect account or charge_mode changed after approval; stale grant denied"
                .to_string(),
        ));
    }
    Ok(auth)
}

fn compute_scope_consumed_minor(
    all_reservations: &[ExposureReservation],
    tenant_id: &str,
    linked_group_id: Option<&str>,
) -> (i64, i64, i64) {
    let mut global_used = 0i64;
    let mut seller_used = 0i64;
    let mut group_used = 0i64;
    for r in all_reservations {
        if !r.status.consumes_exposure() {
            continue;
        }
        let weight = r.amount_minor.max(r.captured_minor).max(0);
        global_used = global_used.saturating_add(weight);
        if r.tenant_id == tenant_id {
            seller_used = seller_used.saturating_add(weight);
        }
        if linked_group_id.is_some() && r.linked_group_id.as_deref() == linked_group_id {
            group_used = group_used.saturating_add(weight);
        }
    }
    (global_used, seller_used, group_used)
}

fn check_existing_operation_replay(
    ex: &ExposureReservation,
    policy_version: u64,
    approval_version: u64,
    req: &ReserveExposureRequest,
    global_remaining_minor: i64,
    seller_remaining_minor: i64,
) -> Result<ReservationCheckDecision, CommerceError> {
    let identical = ex.tenant_id == req.tenant_id
        && ex.order_or_ref_id == req.order_or_ref_id
        && ex.amount_minor == req.amount_minor
        && ex.currency == req.currency
        && ex.destination_account_id == req.destination_account_id
        && ex.charge_mode == req.charge_mode
        && ex.listing_fingerprint == req.listing_fingerprint
        && ex.policy_version == policy_version
        && ex.approval_version == approval_version;
    if !identical {
        return Err(CommerceError::Conflict(format!(
            "altered or stale retry rejected for operation_key '{}'",
            req.operation_key
        )));
    }
    if matches!(
        ex.status,
        ReservationStatus::UnknownAmbiguous | ReservationStatus::CancelledReleased
    ) {
        return Err(CommerceError::Conflict(format!(
            "operation '{}' is {:?}; reconcile before any new dispatch",
            req.operation_key, ex.status
        )));
    }
    Ok(ReservationCheckDecision::Replay(ReserveExposureOutcome {
        reservation: ex.clone(),
        idempotent_replay: true,
        global_remaining_minor,
        seller_remaining_minor,
    }))
}

/// Pure single-transaction admission check using pre-aggregated `(global_used, seller_used, group_used)`
/// totals, eliminating full-table reservation cloning or JSON deserialization on hot paths.
#[allow(clippy::too_many_arguments)]
pub fn validate_exposure_reservation_with_totals(
    policy: &BreakwaterPolicy,
    merchant: Option<&MerchantAuthorizationRecord>,
    existing_for_op: Option<&ExposureReservation>,
    global_used: i64,
    seller_used: i64,
    group_used: i64,
    req: &ReserveExposureRequest,
) -> Result<ReservationCheckDecision, CommerceError> {
    let effective_global_budget = validate_policy_active(policy, req)?;
    let auth = validate_merchant_and_destination(policy, merchant, req)?;
    let effective_seller_cap = if auth.seller_budget_minor > 0 {
        auth.seller_budget_minor
    } else {
        policy.default_seller_budget_minor
    };
    if let Some(ex) = existing_for_op {
        return check_existing_operation_replay(
            ex,
            policy.policy_version,
            auth.approval_version,
            req,
            effective_global_budget.saturating_sub(global_used).max(0),
            effective_seller_cap.saturating_sub(seller_used).max(0),
        );
    }

    let effective_max_order = positive_min(policy.max_order_minor, auth.max_order_minor);
    if effective_max_order <= 0 || req.amount_minor > effective_max_order {
        return Err(CommerceError::Forbidden(format!(
            "order amount {} exceeds max individual order limit {}",
            req.amount_minor, effective_max_order
        )));
    }
    if effective_seller_cap <= 0
        || seller_used.saturating_add(req.amount_minor) > effective_seller_cap
    {
        return Err(CommerceError::Forbidden(format!(
            "seller '{}' exposure budget exhausted (used={} + req={} > cap={})",
            req.tenant_id, seller_used, req.amount_minor, effective_seller_cap
        )));
    }
    if let Some(ref gid) = auth.linked_group_id {
        let group_cap = policy.default_linked_group_budget_minor;
        if group_cap <= 0 || group_used.saturating_add(req.amount_minor) > group_cap {
            return Err(CommerceError::Forbidden(format!(
                "linked merchant group '{gid}' exposure budget exhausted"
            )));
        }
    }
    if global_used.saturating_add(req.amount_minor) > effective_global_budget {
        return Err(CommerceError::Forbidden(format!(
            "platform-wide exposure budget exhausted (used={} + req={} > cap={})",
            global_used, req.amount_minor, effective_global_budget
        )));
    }

    let reservation = ExposureReservation {
        operation_key: req.operation_key.clone(),
        provider_idempotency_key: req.provider_idempotency_key.clone(),
        tenant_id: req.tenant_id.clone(),
        linked_group_id: auth.linked_group_id.clone(),
        order_or_ref_id: req.order_or_ref_id.clone(),
        owner_scope: req.owner_scope.clone(),
        amount_minor: req.amount_minor,
        captured_minor: 0,
        currency: req.currency,
        destination_account_id: req.destination_account_id.clone(),
        charge_mode: req.charge_mode,
        policy_version: policy.policy_version,
        approval_version: auth.approval_version,
        listing_fingerprint: req.listing_fingerprint.clone(),
        provider_intent_id: None,
        status: ReservationStatus::Reserved,
        status_reason: None,
        created_at: req.now,
        updated_at: req.now,
    };
    Ok(ReservationCheckDecision::Admit {
        reservation,
        global_remaining_minor: effective_global_budget
            .saturating_sub(global_used.saturating_add(req.amount_minor))
            .max(0),
        seller_remaining_minor: effective_seller_cap
            .saturating_sub(seller_used.saturating_add(req.amount_minor))
            .max(0),
    })
}

/// Pure single-transaction admission check enforcing all Phase 1 & Phase 2 invariants.
pub fn validate_exposure_reservation(
    policy: &BreakwaterPolicy,
    merchant: Option<&MerchantAuthorizationRecord>,
    existing_for_op: Option<&ExposureReservation>,
    all_reservations: &[ExposureReservation],
    req: &ReserveExposureRequest,
) -> Result<ReservationCheckDecision, CommerceError> {
    let linked_group = merchant.and_then(|m| m.linked_group_id.as_deref());
    let (global_used, seller_used, group_used) =
        compute_scope_consumed_minor(all_reservations, &req.tenant_id, linked_group);
    validate_exposure_reservation_with_totals(
        policy,
        merchant,
        existing_for_op,
        global_used,
        seller_used,
        group_used,
        req,
    )
}

/// Pure telemetry aggregator shared by all `IBreakwaterStore` implementations.
pub fn aggregate_exposure_summary(
    policy: &BreakwaterPolicy,
    reservations: &[ExposureReservation],
    unmatched: &[crate::domain::breakwater::UnmatchedPaymentRecord],
    cases: &[crate::domain::breakwater::PaymentIncidentCase],
    alerts: Vec<BreakwaterAlert>,
    now: DateTime<Utc>,
) -> ExposureTelemetrySummary {
    let mut reserved_minor = 0i64;
    let mut captured_minor = 0i64;
    let mut unknown_ambiguous_minor = 0i64;
    let mut late_settled_minor = 0i64;

    for r in reservations {
        match r.status {
            ReservationStatus::Reserved | ReservationStatus::Dispatched => {
                reserved_minor = reserved_minor.saturating_add(r.amount_minor.max(0));
            }
            ReservationStatus::Captured => {
                captured_minor =
                    captured_minor.saturating_add(r.captured_minor.max(r.amount_minor).max(0));
            }
            ReservationStatus::UnknownAmbiguous => {
                unknown_ambiguous_minor =
                    unknown_ambiguous_minor.saturating_add(r.amount_minor.max(0));
            }
            ReservationStatus::LateSettledAfterStop => {
                late_settled_minor =
                    late_settled_minor.saturating_add(r.captured_minor.max(r.amount_minor).max(0));
            }
            ReservationStatus::CancelledReleased => {}
        }
    }

    let unmatched_external_minor = unmatched
        .iter()
        .map(|u| u.amount_minor.max(0))
        .fold(0i64, i64::saturating_add);
    let recon = crate::domain::breakwater::reconcile_incident_cases(cases, 0);
    let effective_global = policy.effective_global_budget_minor(now);
    let total_consumed = reserved_minor
        .saturating_add(captured_minor)
        .saturating_add(unknown_ambiguous_minor)
        .saturating_add(late_settled_minor);
    let remaining_minor = effective_global.saturating_sub(total_consumed).max(0);

    let (funded_cap, legacy_principal, fee_contingency, pilot_active, pilot_expires_at) =
        match policy.pilot_funding.as_ref() {
            Some(f) => (
                f.funded_capital_minor,
                f.legacy_outstanding_principal_minor,
                f.fee_contingency_minor,
                f.is_active_at(now)
                    && policy.global_live_payments_enabled
                    && !policy.global_suspended
                    && !policy.invariant_breached,
                Some(f.expires_at),
            ),
            None => (0, 0, 0, false, None),
        };

    ExposureTelemetrySummary {
        policy_version: policy.policy_version,
        global_live_payments_enabled: policy.global_live_payments_enabled,
        global_suspended: policy.global_suspended,
        currency: policy.approved_currency,
        charge_mode: policy.charge_mode,
        pilot_active,
        pilot_expires_at,
        funded_capital_minor: funded_cap,
        legacy_outstanding_principal_minor: legacy_principal,
        fee_contingency_minor: fee_contingency,
        effective_global_budget_minor: effective_global,
        reserved_minor,
        captured_minor,
        unknown_ambiguous_minor,
        late_settled_minor,
        remaining_minor,
        actual_fees_minor: recon.fees_minor,
        net_posted_impact_minor: recon.net_posted_impact_minor,
        unmatched_external_minor,
        unmatched_records_count: unmatched.len(),
        invariant_breached: policy.invariant_breached,
        active_alerts: alerts,
    }
}
