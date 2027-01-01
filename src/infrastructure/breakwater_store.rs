// [LAYER: INFRASTRUCTURE]
//! Linearizable, Mutex-Serialized In-Memory Implementation of `IBreakwaterStore`
//! with Deterministic Bounded Collections and Fail-Closed Outage Simulation.

use std::collections::{HashMap, VecDeque};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use chrono::{DateTime, Utc};
use parking_lot::Mutex;
use uuid::Uuid;

use crate::domain::interfaces::{
    aggregate_exposure_summary, validate_exposure_reservation_with_totals, BreakwaterAlert,
    BreakwaterPolicy, BreakwaterSnapshotState, CaseAdjustmentRecord, CommerceError, CurrencyCode,
    DurableWebhookLogRecord, ExposureReservation, ExposureTelemetrySummary, FraudEvaluationResult,
    IBreakwaterStore, IncidentReconciliationSummary, MerchantAuthorizationRecord,
    PaymentAttemptRecord, PaymentIncidentCase, PolicyAuditEntry, ReservationCheckDecision,
    ReservationStatus, ReserveExposureOutcome, ReserveExposureRequest, SuspensionReport,
    SuspensionScope, UnmatchedPaymentRecord,
};

const MAX_AUDIT_LOG: usize = 16_384;
const MAX_ALERTS: usize = 4_096;
const MAX_ATTEMPTS: usize = 16_384;
pub(crate) const MAX_WEBHOOK_LOG: usize = 16_384;
pub(crate) const MAX_UNMATCHED: usize = 8_192;

#[derive(Default)]
pub(crate) struct BreakwaterMemState {
    pub(crate) policy: BreakwaterPolicy,
    pub(crate) merchants: HashMap<String, MerchantAuthorizationRecord>,
    pub(crate) reservations: HashMap<String, ExposureReservation>,
    pub(crate) audit_log: VecDeque<PolicyAuditEntry>,
    pub(crate) alerts: VecDeque<BreakwaterAlert>,
    pub(crate) attempts: VecDeque<PaymentAttemptRecord>,
    pub(crate) webhook_log: HashMap<String, DurableWebhookLogRecord>,
    pub(crate) webhook_order: VecDeque<String>,
    pub(crate) unmatched: VecDeque<UnmatchedPaymentRecord>,
    pub(crate) incidents: HashMap<String, PaymentIncidentCase>,
}

impl BreakwaterMemState {
    pub(crate) fn push_audit(&mut self, entry: PolicyAuditEntry) {
        while self.audit_log.len() >= MAX_AUDIT_LOG {
            self.audit_log.pop_front();
        }
        self.audit_log.push_back(entry);
    }

    pub(crate) fn push_alert(&mut self, alert: BreakwaterAlert) {
        while self.alerts.len() >= MAX_ALERTS {
            self.alerts.pop_front();
        }
        self.alerts.push_back(alert);
    }

    pub(crate) fn push_attempt(&mut self, attempt: PaymentAttemptRecord) {
        while self.attempts.len() >= MAX_ATTEMPTS {
            self.attempts.pop_front();
        }
        self.attempts.push_back(attempt);
    }
}

/// Strictly serialized in-memory `IBreakwaterStore` (zero raceable lock-free budget counters).
#[derive(Clone)]
pub struct InMemoryBreakwaterStore {
    pub(crate) state: Arc<Mutex<BreakwaterMemState>>,
    available: Arc<AtomicBool>,
}

impl Default for InMemoryBreakwaterStore {
    fn default() -> Self {
        Self::new()
    }
}

impl InMemoryBreakwaterStore {
    pub fn new() -> Self {
        Self {
            state: Arc::new(Mutex::new(BreakwaterMemState::default())),
            available: Arc::new(AtomicBool::new(true)),
        }
    }
}

impl IBreakwaterStore for InMemoryBreakwaterStore {
    fn is_available(&self) -> bool {
        self.available.load(Ordering::SeqCst)
    }

    fn set_available(&self, available: bool) {
        self.available.store(available, Ordering::SeqCst);
    }

    fn get_policy(&self) -> Result<BreakwaterPolicy, CommerceError> {
        Ok(self.state.lock().policy.clone())
    }

    fn update_policy(
        &self,
        mut next_policy: BreakwaterPolicy,
        expected_version: Option<u64>,
        mut audit: PolicyAuditEntry,
    ) -> Result<BreakwaterPolicy, CommerceError> {
        let mut st = self.state.lock();
        if let Some(exp) = expected_version {
            if st.policy.policy_version != exp {
                return Err(CommerceError::Conflict(format!(
                    "breakwater policy version conflict: expected {exp}, got {}",
                    st.policy.policy_version
                )));
            }
        }
        next_policy.policy_version = st.policy.policy_version.saturating_add(1);
        next_policy.updated_at = Utc::now();
        audit.policy_version = next_policy.policy_version;
        st.policy = next_policy.clone();
        st.push_audit(audit);
        Ok(next_policy)
    }

    fn list_audit_log(&self, limit: usize) -> Result<Vec<PolicyAuditEntry>, CommerceError> {
        let st = self.state.lock();
        Ok(st
            .audit_log
            .iter()
            .rev()
            .take(limit.clamp(1, 500))
            .cloned()
            .collect())
    }

    fn get_merchant_auth(
        &self,
        tenant_id: &str,
    ) -> Result<Option<MerchantAuthorizationRecord>, CommerceError> {
        Ok(self.state.lock().merchants.get(tenant_id).cloned())
    }

    fn upsert_merchant_auth(
        &self,
        mut record: MerchantAuthorizationRecord,
        mut audit: PolicyAuditEntry,
    ) -> Result<MerchantAuthorizationRecord, CommerceError> {
        let mut st = self.state.lock();
        let next_ver = st
            .merchants
            .get(&record.tenant_id)
            .map(|m| m.approval_version.saturating_add(1))
            .unwrap_or(1);
        record.approval_version = next_ver;
        record.updated_at = Utc::now();
        audit.policy_version = st.policy.policy_version;
        st.merchants
            .insert(record.tenant_id.clone(), record.clone());
        st.push_audit(audit);
        Ok(record)
    }

    fn invalidate_merchant_approval(
        &self,
        tenant_id: &str,
        reason: &str,
        actor_id: &str,
    ) -> Result<Option<MerchantAuthorizationRecord>, CommerceError> {
        let mut st = self.state.lock();
        let pol_ver = st.policy.policy_version;
        let updated_opt = if let Some(auth) = st.merchants.get_mut(tenant_id) {
            let prior = format!(
                "approved={} ver={} acct={:?}",
                auth.operator_approved, auth.approval_version, auth.approved_connect_account_id
            );
            auth.operator_approved = false;
            auth.capabilities.can_accept_live_payments = false;
            auth.needs_rereview = true;
            auth.rereview_reason = Some(reason.to_string());
            auth.approval_version = auth.approval_version.saturating_add(1);
            auth.updated_by = actor_id.to_string();
            auth.updated_at = Utc::now();
            Some((auth.clone(), prior))
        } else {
            None
        };
        if let Some((saved, prior)) = updated_opt {
            st.push_audit(PolicyAuditEntry {
                audit_id: format!("aud_{}", Uuid::new_v4().simple()),
                actor_id: actor_id.to_string(),
                action: "invalidate_merchant_approval".to_string(),
                target_scope: format!("tenant:{tenant_id}"),
                reason: reason.to_string(),
                prior_state_summary: prior,
                new_state_summary: format!(
                    "approved=false needs_rereview=true ver={}",
                    saved.approval_version
                ),
                policy_version: pol_ver,
                occurred_at: Utc::now(),
            });
            return Ok(Some(saved));
        }
        Ok(None)
    }

    fn list_merchant_auths(&self) -> Result<Vec<MerchantAuthorizationRecord>, CommerceError> {
        let st = self.state.lock();
        let mut out: Vec<_> = st.merchants.values().cloned().collect();
        out.sort_by(|a, b| a.tenant_id.cmp(&b.tenant_id));
        Ok(out)
    }

    fn list_other_merchant_ip_hashes(
        &self,
        exclude_tenant_id: &str,
    ) -> Result<Vec<String>, CommerceError> {
        let st = self.state.lock();
        Ok(st
            .merchants
            .values()
            .filter(|m| m.tenant_id != exclude_tenant_id)
            .filter_map(|m| m.verification_evidence.fulfillment_evidence_ref.as_deref())
            .filter_map(|r| r.strip_prefix("ip_hash:").map(ToString::to_string))
            .collect())
    }

    fn try_reserve_exposure(
        &self,
        req: ReserveExposureRequest,
    ) -> Result<ReserveExposureOutcome, CommerceError> {
        if !self.is_available() {
            return Err(CommerceError::Overloaded {
                retry_after_secs: 30,
                message: "breakwater risk/exposure store unavailable; live admissions halted"
                    .to_string(),
            });
        }
        let mut st = self.state.lock();
        let merchant = st.merchants.get(&req.tenant_id);
        let linked_group = merchant.and_then(|m| m.linked_group_id.as_deref());
        // Single zero-clone pass computing `(global_used, seller_used, group_used)` directly in place.
        let mut global_used = 0i64;
        let mut seller_used = 0i64;
        let mut group_used = 0i64;
        for r in st.reservations.values() {
            if !r.status.consumes_exposure() {
                continue;
            }
            let weight = r.amount_minor.max(r.captured_minor).max(0);
            global_used = global_used.saturating_add(weight);
            if r.tenant_id == req.tenant_id {
                seller_used = seller_used.saturating_add(weight);
            }
            if linked_group.is_some() && r.linked_group_id.as_deref() == linked_group {
                group_used = group_used.saturating_add(weight);
            }
        }
        let existing = st.reservations.get(&req.operation_key);

        match validate_exposure_reservation_with_totals(
            &st.policy,
            merchant,
            existing,
            global_used,
            seller_used,
            group_used,
            &req,
        ) {
            Ok(ReservationCheckDecision::Replay(outcome)) => Ok(outcome),
            Ok(ReservationCheckDecision::Admit {
                reservation,
                global_remaining_minor,
                seller_remaining_minor,
            }) => {
                st.reservations
                    .insert(reservation.operation_key.clone(), reservation.clone());
                if global_remaining_minor == 0 {
                    st.push_alert(BreakwaterAlert {
                        alert_id: format!("alt_{}", Uuid::new_v4().simple()),
                        severity: "critical".to_string(),
                        code: "global_budget_exhausted".to_string(),
                        tenant_id: Some(req.tenant_id),
                        message: "platform-wide pilot exposure budget reached 0 remaining"
                            .to_string(),
                        occurred_at: req.now,
                    });
                }
                Ok(ReserveExposureOutcome {
                    reservation,
                    idempotent_replay: false,
                    global_remaining_minor,
                    seller_remaining_minor,
                })
            }
            Err(err) => {
                if err.to_string().contains("budget exhausted") {
                    st.push_alert(BreakwaterAlert {
                        alert_id: format!("alt_{}", Uuid::new_v4().simple()),
                        severity: "high".to_string(),
                        code: "exposure_limit_denied".to_string(),
                        tenant_id: Some(req.tenant_id),
                        message: err.to_string(),
                        occurred_at: req.now,
                    });
                }
                Err(err)
            }
        }
    }

    fn mark_reservation_dispatched(
        &self,
        operation_key: &str,
        provider_intent_id: &str,
    ) -> Result<ExposureReservation, CommerceError> {
        let mut st = self.state.lock();
        let res = st.reservations.get_mut(operation_key).ok_or_else(|| {
            CommerceError::NotFound(format!("reservation '{operation_key}' not found"))
        })?;
        res.provider_intent_id = Some(provider_intent_id.to_string());
        if res.status == ReservationStatus::Reserved {
            res.status = ReservationStatus::Dispatched;
        }
        res.updated_at = Utc::now();
        Ok(res.clone())
    }

    fn convert_reservation_to_captured(
        &self,
        operation_key: &str,
        actual_amount_minor: i64,
        provider_ref: &str,
    ) -> Result<ExposureReservation, CommerceError> {
        let mut st = self.state.lock();
        let now = Utc::now();
        let effective_cap = st.policy.effective_global_budget_minor(now);
        let (saved, check_breach) = {
            let res = st.reservations.get_mut(operation_key).ok_or_else(|| {
                CommerceError::NotFound(format!("reservation '{operation_key}' not found"))
            })?;
            if res.status == ReservationStatus::Captured {
                return Ok(res.clone());
            }
            res.provider_intent_id = Some(provider_ref.to_string());
            res.captured_minor = actual_amount_minor.max(0);
            res.status = ReservationStatus::Captured;
            res.status_reason = Some("provider_captured".to_string());
            res.updated_at = now;
            let exceeded_reserved = actual_amount_minor > res.amount_minor;
            (res.clone(), exceeded_reserved)
        };
        let total_consumed: i64 = st
            .reservations
            .values()
            .filter(|r| r.status.consumes_exposure())
            .map(|r| r.amount_minor.max(r.captured_minor).max(0))
            .fold(0i64, i64::saturating_add);
        if check_breach || (effective_cap > 0 && total_consumed > effective_cap) {
            st.policy.invariant_breached = true;
            st.policy.global_suspended = true;
            st.policy.global_live_payments_enabled = false;
            st.policy.policy_version = st.policy.policy_version.saturating_add(1);
            st.push_alert(BreakwaterAlert {
                alert_id: format!("alt_{}", Uuid::new_v4().simple()),
                severity: "critical".to_string(),
                code: "exposure_invariant_breached".to_string(),
                tenant_id: Some(saved.tenant_id.clone()),
                message: format!(
                    "captured exposure ({total_consumed}) exceeded allocation ({effective_cap}); evidence preserved and admissions stopped"
                ),
                occurred_at: now,
            });
        }
        Ok(saved)
    }

    fn mark_reservation_unknown(
        &self,
        operation_key: &str,
        provider_ref: Option<&str>,
        reason: &str,
    ) -> Result<ExposureReservation, CommerceError> {
        let mut st = self.state.lock();
        let res = st.reservations.get_mut(operation_key).ok_or_else(|| {
            CommerceError::NotFound(format!("reservation '{operation_key}' not found"))
        })?;
        if matches!(
            res.status,
            ReservationStatus::Captured | ReservationStatus::LateSettledAfterStop
        ) {
            return Ok(res.clone());
        }
        if let Some(pref) = provider_ref {
            res.provider_intent_id = Some(pref.to_string());
        }
        res.status = ReservationStatus::UnknownAmbiguous;
        res.status_reason = Some(reason.to_string());
        res.updated_at = Utc::now();
        Ok(res.clone())
    }

    fn release_reservation_confirmed_terminal(
        &self,
        operation_key: &str,
        provider_confirm_ref: &str,
        reason: &str,
    ) -> Result<ExposureReservation, CommerceError> {
        let mut st = self.state.lock();
        let res = st.reservations.get_mut(operation_key).ok_or_else(|| {
            CommerceError::NotFound(format!("reservation '{operation_key}' not found"))
        })?;
        if matches!(
            res.status,
            ReservationStatus::Captured | ReservationStatus::LateSettledAfterStop
        ) {
            return Err(CommerceError::Conflict(
                "cannot release a captured or late-settled exposure reservation; pilot budgets never auto-replenish"
                    .to_string(),
            ));
        }
        res.status = ReservationStatus::CancelledReleased;
        res.status_reason = Some(format!("{reason}:{provider_confirm_ref}"));
        res.updated_at = Utc::now();
        Ok(res.clone())
    }

    fn record_late_settlement_after_stop(
        &self,
        operation_key: Option<&str>,
        tenant_id: &str,
        amount_minor: i64,
        currency: CurrencyCode,
        provider_ref: &str,
    ) -> Result<ExposureReservation, CommerceError> {
        let mut st = self.state.lock();
        let now = Utc::now();
        let pol_ver = st.policy.policy_version;
        let charge_mode = st.policy.charge_mode;
        let saved = if let Some(key) = operation_key {
            if let Some(res) = st.reservations.get_mut(key) {
                res.provider_intent_id = Some(provider_ref.to_string());
                res.captured_minor = amount_minor.max(0);
                res.status = ReservationStatus::LateSettledAfterStop;
                res.status_reason = Some("late_settlement_after_suspension".to_string());
                res.updated_at = now;
                res.clone()
            } else {
                let rec = ExposureReservation {
                    operation_key: key.to_string(),
                    provider_idempotency_key: provider_ref.to_string(),
                    tenant_id: tenant_id.to_string(),
                    linked_group_id: st
                        .merchants
                        .get(tenant_id)
                        .and_then(|m| m.linked_group_id.clone()),
                    order_or_ref_id: provider_ref.to_string(),
                    owner_scope: "external:late_settlement".to_string(),
                    amount_minor: amount_minor.max(0),
                    captured_minor: amount_minor.max(0),
                    currency,
                    destination_account_id: st
                        .merchants
                        .get(tenant_id)
                        .and_then(|m| m.approved_connect_account_id.clone())
                        .unwrap_or_else(|| "unknown".to_string()),
                    charge_mode,
                    policy_version: pol_ver,
                    approval_version: 0,
                    listing_fingerprint: "late_settlement".to_string(),
                    provider_intent_id: Some(provider_ref.to_string()),
                    status: ReservationStatus::LateSettledAfterStop,
                    status_reason: Some("late_settlement_after_suspension".to_string()),
                    created_at: now,
                    updated_at: now,
                };
                st.reservations
                    .insert(rec.operation_key.clone(), rec.clone());
                rec
            }
        } else {
            let key = format!("late:{tenant_id}:{provider_ref}");
            let rec = ExposureReservation {
                operation_key: key.clone(),
                provider_idempotency_key: provider_ref.to_string(),
                tenant_id: tenant_id.to_string(),
                linked_group_id: st
                    .merchants
                    .get(tenant_id)
                    .and_then(|m| m.linked_group_id.clone()),
                order_or_ref_id: provider_ref.to_string(),
                owner_scope: "external:late_settlement".to_string(),
                amount_minor: amount_minor.max(0),
                captured_minor: amount_minor.max(0),
                currency,
                destination_account_id: "unknown".to_string(),
                charge_mode,
                policy_version: pol_ver,
                approval_version: 0,
                listing_fingerprint: "late_settlement".to_string(),
                provider_intent_id: Some(provider_ref.to_string()),
                status: ReservationStatus::LateSettledAfterStop,
                status_reason: Some("late_settlement_after_suspension".to_string()),
                created_at: now,
                updated_at: now,
            };
            st.reservations.insert(key, rec.clone());
            rec
        };
        st.push_alert(BreakwaterAlert {
            alert_id: format!("alt_{}", Uuid::new_v4().simple()),
            severity: "critical".to_string(),
            code: "late_settlement_after_stop".to_string(),
            tenant_id: Some(tenant_id.to_string()),
            message: format!(
                "late payment '{provider_ref}' ({amount_minor} minor) settled after suspension; fulfillment held"
            ),
            occurred_at: now,
        });
        Ok(saved)
    }

    fn suspend_and_invalidate_scope(
        &self,
        scope: SuspensionScope,
        actor_id: &str,
        reason: &str,
    ) -> Result<SuspensionReport, CommerceError> {
        let mut st = self.state.lock();
        let now = Utc::now();
        let prior_summary;
        let new_summary;
        match &scope {
            SuspensionScope::Global => {
                prior_summary = format!(
                    "enabled={} suspended={} ver={}",
                    st.policy.global_live_payments_enabled,
                    st.policy.global_suspended,
                    st.policy.policy_version
                );
                st.policy.global_live_payments_enabled = false;
                st.policy.global_suspended = true;
                st.policy.reason = reason.to_string();
                st.policy.updated_by = actor_id.to_string();
                st.policy.updated_at = now;
                st.policy.policy_version = st.policy.policy_version.saturating_add(1);
                new_summary = format!(
                    "enabled=false suspended=true ver={}",
                    st.policy.policy_version
                );
            }
            SuspensionScope::Seller(tid) => {
                let entry = st
                    .merchants
                    .entry(tid.clone())
                    .or_insert_with(|| MerchantAuthorizationRecord::default_for_tenant(tid));
                prior_summary = format!(
                    "approved={} suspended={} ver={}",
                    entry.operator_approved, entry.suspended, entry.approval_version
                );
                entry.suspended = true;
                entry.operator_approved = false;
                entry.capabilities.can_accept_live_payments = false;
                entry.capabilities.can_receive_platform_payouts = false;
                entry.suspension_reason = Some(reason.to_string());
                entry.approval_version = entry.approval_version.saturating_add(1);
                entry.updated_by = actor_id.to_string();
                entry.updated_at = now;
                new_summary = format!(
                    "approved=false suspended=true ver={}",
                    entry.approval_version
                );
            }
        }

        let mut revoked_pre_dispatch = Vec::new();
        let mut cancel_candidates = Vec::new();
        let mut unresolved_exposure_minor = 0i64;
        for r in st.reservations.values_mut() {
            let matches_scope = match &scope {
                SuspensionScope::Global => true,
                SuspensionScope::Seller(tid) => &r.tenant_id == tid,
            };
            if !matches_scope {
                continue;
            }
            match r.status {
                ReservationStatus::Reserved => {
                    r.status = ReservationStatus::CancelledReleased;
                    r.status_reason = Some(format!("revoked_pre_dispatch_on_stop:{reason}"));
                    r.updated_at = now;
                    revoked_pre_dispatch.push(r.operation_key.clone());
                }
                ReservationStatus::Dispatched | ReservationStatus::UnknownAmbiguous => {
                    unresolved_exposure_minor =
                        unresolved_exposure_minor.saturating_add(r.amount_minor.max(0));
                    if let Some(ref pi) = r.provider_intent_id {
                        cancel_candidates.push((
                            r.tenant_id.clone(),
                            r.operation_key.clone(),
                            pi.clone(),
                        ));
                    }
                }
                _ => {}
            }
        }
        let pol_ver = st.policy.policy_version;
        st.push_audit(PolicyAuditEntry {
            audit_id: format!("aud_{}", Uuid::new_v4().simple()),
            actor_id: actor_id.to_string(),
            action: "suspend_scope".to_string(),
            target_scope: match &scope {
                SuspensionScope::Global => "global".to_string(),
                SuspensionScope::Seller(tid) => format!("tenant:{tid}"),
            },
            reason: reason.to_string(),
            prior_state_summary: prior_summary,
            new_state_summary: new_summary,
            policy_version: pol_ver,
            occurred_at: now,
        });
        Ok(SuspensionReport {
            scope,
            policy_version: pol_ver,
            suspended_at: now,
            revoked_pre_dispatch_keys: revoked_pre_dispatch,
            provider_cancel_candidate_intents: cancel_candidates,
            provider_confirmed_cancelled_intents: Vec::new(),
            unresolved_in_flight_intents: Vec::new(),
            unresolved_exposure_minor,
        })
    }

    fn get_reservation(
        &self,
        operation_key: &str,
    ) -> Result<Option<ExposureReservation>, CommerceError> {
        Ok(self.state.lock().reservations.get(operation_key).cloned())
    }

    fn find_reservation_by_intent(
        &self,
        provider_intent_id: &str,
    ) -> Result<Option<ExposureReservation>, CommerceError> {
        Ok(self
            .state
            .lock()
            .reservations
            .values()
            .find(|r| r.provider_intent_id.as_deref() == Some(provider_intent_id))
            .cloned())
    }

    fn list_reservations(
        &self,
        tenant_id: Option<&str>,
    ) -> Result<Vec<ExposureReservation>, CommerceError> {
        let st = self.state.lock();
        let mut out: Vec<_> = st
            .reservations
            .values()
            .filter(|r| tenant_id.is_none_or(|tid| r.tenant_id == tid))
            .cloned()
            .collect();
        out.sort_by(|a, b| a.created_at.cmp(&b.created_at));
        Ok(out)
    }

    fn compute_exposure_summary(
        &self,
        now: DateTime<Utc>,
    ) -> Result<ExposureTelemetrySummary, CommerceError> {
        let st = self.state.lock();
        let reservations: Vec<_> = st.reservations.values().cloned().collect();
        let unmatched: Vec<_> = st.unmatched.iter().cloned().collect();
        let cases: Vec<_> = st.incidents.values().cloned().collect();
        let alerts: Vec<_> = st.alerts.iter().rev().take(50).cloned().collect();
        Ok(aggregate_exposure_summary(
            &st.policy,
            &reservations,
            &unmatched,
            &cases,
            alerts,
            now,
        ))
    }

    fn record_and_evaluate_attempt(
        &self,
        attempt: PaymentAttemptRecord,
        seller_shared_ip_hashes: &[String],
    ) -> Result<FraudEvaluationResult, CommerceError> {
        self.record_and_evaluate_attempt_impl(attempt, seller_shared_ip_hashes)
    }

    fn record_attempt_outcome(&self, attempt: PaymentAttemptRecord) -> Result<(), CommerceError> {
        self.state.lock().push_attempt(attempt);
        Ok(())
    }

    fn persist_raw_webhook_event(
        &self,
        record: DurableWebhookLogRecord,
    ) -> Result<(DurableWebhookLogRecord, bool), CommerceError> {
        self.persist_raw_webhook_event_impl(record)
    }

    fn mark_webhook_event_processed(
        &self,
        event_id: &str,
        effect_summary: &str,
    ) -> Result<(), CommerceError> {
        let mut st = self.state.lock();
        if let Some(rec) = st.webhook_log.get_mut(event_id) {
            rec.processed = true;
            rec.effect_summary = Some(effect_summary.to_string());
        }
        Ok(())
    }

    fn record_unmatched_payment(
        &self,
        record: UnmatchedPaymentRecord,
    ) -> Result<UnmatchedPaymentRecord, CommerceError> {
        self.record_unmatched_payment_impl(record)
    }

    fn list_unmatched_payments(&self) -> Result<Vec<UnmatchedPaymentRecord>, CommerceError> {
        Ok(self.state.lock().unmatched.iter().cloned().collect())
    }

    fn upsert_incident_case(
        &self,
        case: PaymentIncidentCase,
    ) -> Result<PaymentIncidentCase, CommerceError> {
        let mut st = self.state.lock();
        st.incidents.insert(case.case_id.clone(), case.clone());
        Ok(case)
    }

    fn get_incident_case(&self, case_id: &str) -> Result<PaymentIncidentCase, CommerceError> {
        self.state
            .lock()
            .incidents
            .get(case_id)
            .cloned()
            .ok_or_else(|| CommerceError::NotFound(format!("incident case '{case_id}' not found")))
    }

    fn find_incident_case_by_intent(
        &self,
        payment_intent_ref: &str,
    ) -> Result<Option<PaymentIncidentCase>, CommerceError> {
        Ok(self
            .state
            .lock()
            .incidents
            .values()
            .find(|c| c.payment_intent_ref == payment_intent_ref)
            .cloned())
    }

    fn list_incident_cases(
        &self,
        tenant_id: Option<&str>,
    ) -> Result<Vec<PaymentIncidentCase>, CommerceError> {
        let st = self.state.lock();
        let mut out: Vec<_> = st
            .incidents
            .values()
            .filter(|c| tenant_id.is_none_or(|tid| c.tenant_id == tid))
            .cloned()
            .collect();
        out.sort_by(|a, b| a.charge_at_utc.cmp(&b.charge_at_utc));
        Ok(out)
    }

    fn append_case_adjustment(
        &self,
        case_id: &str,
        adjustment: CaseAdjustmentRecord,
    ) -> Result<(PaymentIncidentCase, bool), CommerceError> {
        self.append_case_adjustment_impl(case_id, adjustment)
    }

    fn reconcile_incident_ledger(
        &self,
        reported_gross_minor: i64,
    ) -> Result<IncidentReconciliationSummary, CommerceError> {
        self.reconcile_incident_ledger_impl(reported_gross_minor)
    }

    fn record_alert(&self, alert: BreakwaterAlert) -> Result<(), CommerceError> {
        self.state.lock().push_alert(alert);
        Ok(())
    }

    fn list_alerts(&self, limit: usize) -> Result<Vec<BreakwaterAlert>, CommerceError> {
        Ok(self
            .state
            .lock()
            .alerts
            .iter()
            .rev()
            .take(limit.clamp(1, 500))
            .cloned()
            .collect())
    }

    fn export_state(&self) -> BreakwaterSnapshotState {
        self.export_state_impl()
    }

    fn import_state(&self, state: BreakwaterSnapshotState) {
        self.import_state_impl(state);
    }
}
