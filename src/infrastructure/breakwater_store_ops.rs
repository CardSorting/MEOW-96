// [LAYER: INFRASTRUCTURE]
//! Extracted Abuse-Attempt, Webhook Log, Unmatched Payment, Incident Case & Snapshot
//! helpers for `InMemoryBreakwaterStore` keeping every module strictly `<= 800` lines.

use chrono::Utc;
use uuid::Uuid;

use crate::domain::interfaces::{
    evaluate_attempt_fraud_slices, reconcile_incident_cases, BreakwaterAlert,
    BreakwaterSnapshotState, CaseAdjustmentKind, CaseAdjustmentRecord, CommerceError,
    DurableWebhookLogRecord, FraudEvaluationResult, IncidentReconciliationSummary,
    PaymentAttemptRecord, PaymentIncidentCase, UnmatchedPaymentRecord,
};
use crate::infrastructure::breakwater_store::{
    InMemoryBreakwaterStore, MAX_UNMATCHED, MAX_WEBHOOK_LOG,
};

impl InMemoryBreakwaterStore {
    pub(crate) fn record_and_evaluate_attempt_impl(
        &self,
        attempt: PaymentAttemptRecord,
        seller_shared_ip_hashes: &[String],
    ) -> Result<FraudEvaluationResult, CommerceError> {
        let mut st = self.state.lock();
        let (owner_ids, owner_emails, activated_at) = st
            .merchants
            .get(&attempt.tenant_id)
            .map(|m| {
                (
                    m.owner_user_ids.as_slice(),
                    m.owner_emails_canonical.as_slice(),
                    if m.operator_approved {
                        Some(m.updated_at)
                    } else {
                        None
                    },
                )
            })
            .unwrap_or((&[], &[], None));
        let (head, tail) = st.attempts.as_slices();
        let eval = evaluate_attempt_fraud_slices(
            &attempt,
            head,
            tail,
            &st.policy.velocity_thresholds,
            owner_ids,
            owner_emails,
            seller_shared_ip_hashes,
            activated_at,
        );
        st.push_attempt(attempt);
        Ok(eval)
    }

    pub(crate) fn persist_raw_webhook_event_impl(
        &self,
        record: DurableWebhookLogRecord,
    ) -> Result<(DurableWebhookLogRecord, bool), CommerceError> {
        let mut st = self.state.lock();
        if let Some(existing) = st.webhook_log.get(&record.event_id) {
            return Ok((existing.clone(), true));
        }
        while st.webhook_log.len() >= MAX_WEBHOOK_LOG {
            if let Some(evict) = st.webhook_order.pop_front() {
                st.webhook_log.remove(&evict);
            } else {
                break;
            }
        }
        st.webhook_order.push_back(record.event_id.clone());
        st.webhook_log
            .insert(record.event_id.clone(), record.clone());
        Ok((record, false))
    }

    pub(crate) fn record_unmatched_payment_impl(
        &self,
        record: UnmatchedPaymentRecord,
    ) -> Result<UnmatchedPaymentRecord, CommerceError> {
        let mut st = self.state.lock();
        if let Some(ex) = st
            .unmatched
            .iter()
            .find(|u| u.provider_event_id == record.provider_event_id)
        {
            return Ok(ex.clone());
        }
        while st.unmatched.len() >= MAX_UNMATCHED {
            st.unmatched.pop_front();
        }
        st.unmatched.push_back(record.clone());
        st.push_alert(BreakwaterAlert {
            alert_id: format!("alt_{}", Uuid::new_v4().simple()),
            severity: "critical".to_string(),
            code: "unmatched_external_payment".to_string(),
            tenant_id: record.tenant_id.clone(),
            message: format!(
                "unmatched provider payment '{}' ({} {}) recorded without local order",
                record.provider_ref,
                record.amount_minor,
                record.currency.as_str()
            ),
            occurred_at: record.observed_at,
        });
        Ok(record)
    }

    pub(crate) fn append_case_adjustment_impl(
        &self,
        case_id: &str,
        adjustment: CaseAdjustmentRecord,
    ) -> Result<(PaymentIncidentCase, bool), CommerceError> {
        let mut st = self.state.lock();
        let case = st.incidents.get_mut(case_id).ok_or_else(|| {
            CommerceError::NotFound(format!("incident case '{case_id}' not found"))
        })?;
        if case
            .adjustments
            .iter()
            .any(|a| a.adjustment_id == adjustment.adjustment_id)
        {
            return Ok((case.clone(), true));
        }
        if let Some(dl) = adjustment.dispute_deadline_utc {
            case.dispute_deadline_utc = Some(dl);
        }
        if adjustment.kind == CaseAdjustmentKind::DisputeOpened {
            if let Some(ref pref) = adjustment.provider_ref {
                case.dispute_id = Some(pref.clone());
            }
        }
        case.adjustments.push(adjustment);
        case.updated_at_utc = Utc::now();
        Ok((case.clone(), false))
    }

    pub(crate) fn reconcile_incident_ledger_impl(
        &self,
        reported_gross_minor: i64,
    ) -> Result<IncidentReconciliationSummary, CommerceError> {
        let st = self.state.lock();
        let cases: Vec<_> = st.incidents.values().cloned().collect();
        Ok(reconcile_incident_cases(&cases, reported_gross_minor))
    }

    pub(crate) fn export_state_impl(&self) -> BreakwaterSnapshotState {
        let st = self.state.lock();
        BreakwaterSnapshotState {
            policy: st.policy.clone(),
            merchant_auths: st.merchants.values().cloned().collect(),
            reservations: st.reservations.values().cloned().collect(),
            audit_log: st.audit_log.iter().cloned().collect(),
            alerts: st.alerts.iter().cloned().collect(),
            webhook_log: st.webhook_log.values().cloned().collect(),
            unmatched_payments: st.unmatched.iter().cloned().collect(),
            incident_cases: st.incidents.values().cloned().collect(),
        }
    }

    pub(crate) fn import_state_impl(&self, state: BreakwaterSnapshotState) {
        let mut st = self.state.lock();
        st.policy = state.policy;
        st.merchants = state
            .merchant_auths
            .into_iter()
            .map(|m| (m.tenant_id.clone(), m))
            .collect();
        st.reservations = state
            .reservations
            .into_iter()
            .map(|r| (r.operation_key.clone(), r))
            .collect();
        st.audit_log = state.audit_log.into_iter().collect();
        st.alerts = state.alerts.into_iter().collect();
        st.webhook_log.clear();
        st.webhook_order.clear();
        for w in state.webhook_log {
            st.webhook_order.push_back(w.event_id.clone());
            st.webhook_log.insert(w.event_id.clone(), w);
        }
        st.unmatched = state.unmatched_payments.into_iter().collect();
        st.incidents = state
            .incident_cases
            .into_iter()
            .map(|c| (c.case_id.clone(), c))
            .collect();
    }
}
