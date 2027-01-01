// [LAYER: DOMAIN]
//! Formal `IBreakwaterStore` Contractual Interface decoupling `CORE` from concrete
//! in-memory / SQLite WAL / distributed financial exposure control stores (0% I/O).

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use crate::domain::breakwater::{
    BreakwaterAlert, BreakwaterPolicy, CaseAdjustmentRecord, DurableWebhookLogRecord,
    ExposureReservation, ExposureTelemetrySummary, FraudEvaluationResult,
    IncidentReconciliationSummary, MerchantAuthorizationRecord, PaymentAttemptRecord,
    PaymentIncidentCase, PolicyAuditEntry, ReserveExposureOutcome, ReserveExposureRequest,
    SuspensionReport, SuspensionScope, UnmatchedPaymentRecord,
};
use crate::domain::error::CommerceError;
use crate::domain::money::CurrencyCode;

/// Complete serializable Breakwater state for crash-safe snapshots.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct BreakwaterSnapshotState {
    pub policy: BreakwaterPolicy,
    pub merchant_auths: Vec<MerchantAuthorizationRecord>,
    pub reservations: Vec<ExposureReservation>,
    pub audit_log: Vec<PolicyAuditEntry>,
    pub alerts: Vec<BreakwaterAlert>,
    pub webhook_log: Vec<DurableWebhookLogRecord>,
    pub unmatched_payments: Vec<UnmatchedPaymentRecord>,
    pub incident_cases: Vec<PaymentIncidentCase>,
}

/// Strongly consistent, crash-safe financial exposure, authorization, fraud, and incident store.
pub trait IBreakwaterStore: Send + Sync {
    /// Fail-closed availability check (returns `false` when risk store is unreachable).
    fn is_available(&self) -> bool;
    /// Test/operations hook to simulate risk store outage and recovery.
    fn set_available(&self, available: bool);

    fn get_policy(&self) -> Result<BreakwaterPolicy, CommerceError>;
    fn update_policy(
        &self,
        next_policy: BreakwaterPolicy,
        expected_version: Option<u64>,
        audit: PolicyAuditEntry,
    ) -> Result<BreakwaterPolicy, CommerceError>;
    fn list_audit_log(&self, limit: usize) -> Result<Vec<PolicyAuditEntry>, CommerceError>;

    fn get_merchant_auth(
        &self,
        tenant_id: &str,
    ) -> Result<Option<MerchantAuthorizationRecord>, CommerceError>;
    fn upsert_merchant_auth(
        &self,
        record: MerchantAuthorizationRecord,
        audit: PolicyAuditEntry,
    ) -> Result<MerchantAuthorizationRecord, CommerceError>;
    fn invalidate_merchant_approval(
        &self,
        tenant_id: &str,
        reason: &str,
        actor_id: &str,
    ) -> Result<Option<MerchantAuthorizationRecord>, CommerceError>;
    fn list_merchant_auths(&self) -> Result<Vec<MerchantAuthorizationRecord>, CommerceError>;

    /// Lightweight hot-path lookup returning only other merchants' `ip_hash:*` tokens
    /// without cloning full `MerchantAuthorizationRecord` structs or listing approval maps.
    fn list_other_merchant_ip_hashes(
        &self,
        exclude_tenant_id: &str,
    ) -> Result<Vec<String>, CommerceError> {
        Ok(self
            .list_merchant_auths()?
            .into_iter()
            .filter(|m| m.tenant_id != exclude_tenant_id)
            .filter_map(|m| m.verification_evidence.fulfillment_evidence_ref)
            .filter_map(|r| r.strip_prefix("ip_hash:").map(ToString::to_string))
            .collect())
    }

    /// Atomically checks global, group, seller, order, currency, expiry, and seller approval
    /// constraints and persists a durable reservation BEFORE provider dispatch.
    fn try_reserve_exposure(
        &self,
        req: ReserveExposureRequest,
    ) -> Result<ReserveExposureOutcome, CommerceError>;

    fn mark_reservation_dispatched(
        &self,
        operation_key: &str,
        provider_intent_id: &str,
    ) -> Result<ExposureReservation, CommerceError>;

    /// Idempotently converts a reservation to captured exposure ONCE. Never discards evidence on breach.
    fn convert_reservation_to_captured(
        &self,
        operation_key: &str,
        actual_amount_minor: i64,
        provider_ref: &str,
    ) -> Result<ExposureReservation, CommerceError>;

    /// Retains full reserved exposure for ambiguous/timed-out provider outcomes until reconciled.
    fn mark_reservation_unknown(
        &self,
        operation_key: &str,
        provider_ref: Option<&str>,
        reason: &str,
    ) -> Result<ExposureReservation, CommerceError>;

    /// Releases unused exposure ONLY after confirmed terminal failure/cancellation with zero ability to settle.
    fn release_reservation_confirmed_terminal(
        &self,
        operation_key: &str,
        provider_confirm_ref: &str,
        reason: &str,
    ) -> Result<ExposureReservation, CommerceError>;

    /// Records a late capture arriving after global or seller suspension and raises a critical alert.
    fn record_late_settlement_after_stop(
        &self,
        operation_key: Option<&str>,
        tenant_id: &str,
        amount_minor: i64,
        currency: CurrencyCode,
        provider_ref: &str,
    ) -> Result<ExposureReservation, CommerceError>;

    /// Atomically suspends global or seller live payments, bumps version, revokes pre-dispatch
    /// grants, and identifies in-flight intents requiring provider cancellation or tracking.
    fn suspend_and_invalidate_scope(
        &self,
        scope: SuspensionScope,
        actor_id: &str,
        reason: &str,
    ) -> Result<SuspensionReport, CommerceError>;

    fn get_reservation(
        &self,
        operation_key: &str,
    ) -> Result<Option<ExposureReservation>, CommerceError>;
    fn find_reservation_by_intent(
        &self,
        provider_intent_id: &str,
    ) -> Result<Option<ExposureReservation>, CommerceError>;
    fn list_reservations(
        &self,
        tenant_id: Option<&str>,
    ) -> Result<Vec<ExposureReservation>, CommerceError>;

    fn compute_exposure_summary(
        &self,
        now: DateTime<Utc>,
    ) -> Result<ExposureTelemetrySummary, CommerceError>;

    /// Records an attempt and evaluates velocity, card-testing burst, self-purchase & shared-IP signals.
    fn record_and_evaluate_attempt(
        &self,
        attempt: PaymentAttemptRecord,
        seller_shared_ip_hashes: &[String],
    ) -> Result<FraudEvaluationResult, CommerceError>;
    fn record_attempt_outcome(&self, attempt: PaymentAttemptRecord) -> Result<(), CommerceError>;

    /// Persists raw webhook event BEFORE acknowledgment/processing. Returns `(record, is_duplicate)`.
    fn persist_raw_webhook_event(
        &self,
        record: DurableWebhookLogRecord,
    ) -> Result<(DurableWebhookLogRecord, bool), CommerceError>;
    fn mark_webhook_event_processed(
        &self,
        event_id: &str,
        effect_summary: &str,
    ) -> Result<(), CommerceError>;

    fn record_unmatched_payment(
        &self,
        record: UnmatchedPaymentRecord,
    ) -> Result<UnmatchedPaymentRecord, CommerceError>;
    fn list_unmatched_payments(&self) -> Result<Vec<UnmatchedPaymentRecord>, CommerceError>;

    fn upsert_incident_case(
        &self,
        case: PaymentIncidentCase,
    ) -> Result<PaymentIncidentCase, CommerceError>;
    fn get_incident_case(&self, case_id: &str) -> Result<PaymentIncidentCase, CommerceError>;
    fn find_incident_case_by_intent(
        &self,
        payment_intent_ref: &str,
    ) -> Result<Option<PaymentIncidentCase>, CommerceError>;
    fn list_incident_cases(
        &self,
        tenant_id: Option<&str>,
    ) -> Result<Vec<PaymentIncidentCase>, CommerceError>;
    fn append_case_adjustment(
        &self,
        case_id: &str,
        adjustment: CaseAdjustmentRecord,
    ) -> Result<(PaymentIncidentCase, bool), CommerceError>;
    fn reconcile_incident_ledger(
        &self,
        reported_gross_minor: i64,
    ) -> Result<IncidentReconciliationSummary, CommerceError>;

    fn record_alert(&self, alert: BreakwaterAlert) -> Result<(), CommerceError>;
    fn list_alerts(&self, limit: usize) -> Result<Vec<BreakwaterAlert>, CommerceError>;

    fn export_state(&self) -> BreakwaterSnapshotState;
    fn import_state(&self, state: BreakwaterSnapshotState);
}
