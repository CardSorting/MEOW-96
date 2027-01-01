// [LAYER: INFRASTRUCTURE]
//! Extracted SQLite WAL Abuse-Attempt, Raw Webhook Log, Unmatched Payment, Incident Case &
//! Snapshot persistence helpers for `SqliteBreakwaterStore` (strictly `<= 800` lines).

use chrono::Utc;
use rusqlite::{params, OptionalExtension};
use uuid::Uuid;

use crate::domain::interfaces::{
    evaluate_attempt_fraud, reconcile_incident_cases, BreakwaterAlert, BreakwaterSnapshotState,
    CaseAdjustmentKind, CaseAdjustmentRecord, CommerceError, CurrencyCode, DurableWebhookLogRecord,
    ExposureReservation, FraudEvaluationResult, IBreakwaterStore, IncidentReconciliationSummary,
    MerchantAuthorizationRecord, PaymentAttemptRecord, PaymentIncidentCase, PolicyAuditEntry,
    ReservationStatus, SuspensionReport, SuspensionScope, UnmatchedPaymentRecord,
};
use crate::infrastructure::sqlite_store::breakwater_store::SqliteBreakwaterStore;
use crate::infrastructure::sqlite_store::{serde_err, sqlite_err};

type InvalidatedReservations = (Vec<String>, Vec<(String, String, String)>, i64);

impl SqliteBreakwaterStore {
    pub(crate) fn record_late_settlement_after_stop_sql(
        &self,
        operation_key: Option<&str>,
        tenant_id: &str,
        amount_minor: i64,
        currency: CurrencyCode,
        provider_ref: &str,
    ) -> Result<ExposureReservation, CommerceError> {
        let conn = self.db.lock_conn();
        conn.execute_batch("BEGIN IMMEDIATE;")
            .map_err(|e| sqlite_err("begin late settle tx", e))?;
        let res = (|| {
            let now = Utc::now();
            let pol = Self::load_policy_conn(&conn)?;
            let merchant = Self::load_merchant_conn(&conn, tenant_id)?;
            let key = operation_key
                .map(ToString::to_string)
                .unwrap_or_else(|| format!("late:{tenant_id}:{provider_ref}"));
            let existing: Option<String> = conn
                .query_row(
                    "SELECT reservation_json FROM meow96_breakwater_reservations WHERE operation_key = ?1",
                    params![&key],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|e| sqlite_err("load late reservation", e))?;
            let rec = if let Some(j) = existing {
                let mut r: ExposureReservation =
                    serde_json::from_str(&j).map_err(|e| serde_err("parse late", e))?;
                r.provider_intent_id = Some(provider_ref.to_string());
                r.captured_minor = amount_minor.max(0);
                r.status = ReservationStatus::LateSettledAfterStop;
                r.status_reason = Some("late_settlement_after_suspension".to_string());
                r.updated_at = now;
                r
            } else {
                ExposureReservation {
                    operation_key: key,
                    provider_idempotency_key: provider_ref.to_string(),
                    tenant_id: tenant_id.to_string(),
                    linked_group_id: merchant.as_ref().and_then(|m| m.linked_group_id.clone()),
                    order_or_ref_id: provider_ref.to_string(),
                    owner_scope: "external:late_settlement".to_string(),
                    amount_minor: amount_minor.max(0),
                    captured_minor: amount_minor.max(0),
                    currency,
                    destination_account_id: merchant
                        .and_then(|m| m.approved_connect_account_id)
                        .unwrap_or_else(|| "unknown".to_string()),
                    charge_mode: pol.charge_mode,
                    policy_version: pol.policy_version,
                    approval_version: 0,
                    listing_fingerprint: "late_settlement".to_string(),
                    provider_intent_id: Some(provider_ref.to_string()),
                    status: ReservationStatus::LateSettledAfterStop,
                    status_reason: Some("late_settlement_after_suspension".to_string()),
                    created_at: now,
                    updated_at: now,
                }
            };
            Self::save_reservation_conn(&conn, &rec)?;
            Self::append_alert_conn(
                &conn,
                &BreakwaterAlert {
                    alert_id: format!("alt_{}", Uuid::new_v4().simple()),
                    severity: "critical".to_string(),
                    code: "late_settlement_after_stop".to_string(),
                    tenant_id: Some(tenant_id.to_string()),
                    message: format!(
                        "late payment '{provider_ref}' ({amount_minor} minor) settled after suspension; fulfillment held"
                    ),
                    occurred_at: now,
                },
            )?;
            Ok(rec)
        })();
        match res {
            Ok(saved) => {
                conn.execute_batch("COMMIT;")
                    .map_err(|e| sqlite_err("commit late settle tx", e))?;
                Ok(saved)
            }
            Err(err) => {
                let _ = conn.execute_batch("ROLLBACK;");
                Err(err)
            }
        }
    }

    fn apply_scope_stop_conn(
        conn: &rusqlite::Connection,
        scope: &SuspensionScope,
        actor_id: &str,
        reason: &str,
        now: chrono::DateTime<Utc>,
    ) -> Result<(u64, String, String), CommerceError> {
        let mut pol = Self::load_policy_conn(conn)?;
        match scope {
            SuspensionScope::Global => {
                let prior = format!(
                    "enabled={} suspended={} ver={}",
                    pol.global_live_payments_enabled, pol.global_suspended, pol.policy_version
                );
                pol.global_live_payments_enabled = false;
                pol.global_suspended = true;
                pol.reason = reason.to_string();
                pol.updated_by = actor_id.to_string();
                pol.updated_at = now;
                pol.policy_version = pol.policy_version.saturating_add(1);
                Self::save_policy_conn(conn, &pol)?;
                let next = format!("enabled=false suspended=true ver={}", pol.policy_version);
                Ok((pol.policy_version, prior, next))
            }
            SuspensionScope::Seller(tid) => {
                let mut auth = Self::load_merchant_conn(conn, tid)?
                    .unwrap_or_else(|| MerchantAuthorizationRecord::default_for_tenant(tid));
                let prior = format!(
                    "approved={} suspended={} ver={}",
                    auth.operator_approved, auth.suspended, auth.approval_version
                );
                auth.suspended = true;
                auth.operator_approved = false;
                auth.capabilities.can_accept_live_payments = false;
                auth.capabilities.can_receive_platform_payouts = false;
                auth.suspension_reason = Some(reason.to_string());
                auth.approval_version = auth.approval_version.saturating_add(1);
                auth.updated_by = actor_id.to_string();
                auth.updated_at = now;
                Self::save_merchant_conn(conn, &auth)?;
                let next = format!(
                    "approved=false suspended=true ver={}",
                    auth.approval_version
                );
                Ok((pol.policy_version, prior, next))
            }
        }
    }

    fn invalidate_scope_reservations_conn(
        conn: &rusqlite::Connection,
        scope: &SuspensionScope,
        reason: &str,
        now: chrono::DateTime<Utc>,
    ) -> Result<InvalidatedReservations, CommerceError> {
        let mut revoked = Vec::new();
        let mut candidates = Vec::new();
        let mut unresolved_minor = 0i64;
        for mut r in Self::load_all_reservations_conn(conn)? {
            let matched = match scope {
                SuspensionScope::Global => true,
                SuspensionScope::Seller(tid) => &r.tenant_id == tid,
            };
            if !matched {
                continue;
            }
            if r.status == ReservationStatus::Reserved {
                r.status = ReservationStatus::CancelledReleased;
                r.status_reason = Some(format!("revoked_pre_dispatch_on_stop:{reason}"));
                r.updated_at = now;
                Self::save_reservation_conn(conn, &r)?;
                revoked.push(r.operation_key);
            } else if matches!(
                r.status,
                ReservationStatus::Dispatched | ReservationStatus::UnknownAmbiguous
            ) {
                unresolved_minor = unresolved_minor.saturating_add(r.amount_minor.max(0));
                if let Some(ref pi) = r.provider_intent_id {
                    candidates.push((r.tenant_id, r.operation_key, pi.clone()));
                }
            }
        }
        Ok((revoked, candidates, unresolved_minor))
    }

    pub(crate) fn suspend_and_invalidate_scope_sql(
        &self,
        scope: SuspensionScope,
        actor_id: &str,
        reason: &str,
    ) -> Result<SuspensionReport, CommerceError> {
        let conn = self.db.lock_conn();
        conn.execute_batch("BEGIN IMMEDIATE;")
            .map_err(|e| sqlite_err("begin suspend tx", e))?;
        let now = Utc::now();
        let tx_res = (|| {
            let (pol_ver, prior, next) =
                Self::apply_scope_stop_conn(&conn, &scope, actor_id, reason, now)?;
            let (revoked, candidates, unresolved_minor) =
                Self::invalidate_scope_reservations_conn(&conn, &scope, reason, now)?;
            let target_scope = match &scope {
                SuspensionScope::Global => "global".to_string(),
                SuspensionScope::Seller(tid) => format!("tenant:{tid}"),
            };
            Self::append_audit_conn(
                &conn,
                &PolicyAuditEntry {
                    audit_id: format!("aud_{}", Uuid::new_v4().simple()),
                    actor_id: actor_id.to_string(),
                    action: "suspend_scope".to_string(),
                    target_scope,
                    reason: reason.to_string(),
                    prior_state_summary: prior,
                    new_state_summary: next,
                    policy_version: pol_ver,
                    occurred_at: now,
                },
            )?;
            Ok(SuspensionReport {
                scope,
                policy_version: pol_ver,
                suspended_at: now,
                revoked_pre_dispatch_keys: revoked,
                provider_cancel_candidate_intents: candidates,
                provider_confirmed_cancelled_intents: Vec::new(),
                unresolved_in_flight_intents: Vec::new(),
                unresolved_exposure_minor: unresolved_minor,
            })
        })();
        match tx_res {
            Ok(rep) => {
                conn.execute_batch("COMMIT;")
                    .map_err(|e| sqlite_err("commit suspend tx", e))?;
                Ok(rep)
            }
            Err(err) => {
                let _ = conn.execute_batch("ROLLBACK;");
                Err(err)
            }
        }
    }

    pub(crate) fn list_audit_log_sql(
        &self,
        limit: usize,
    ) -> Result<Vec<PolicyAuditEntry>, CommerceError> {
        let conn = self.db.lock_read();
        let cap = limit.clamp(1, 500) as i64;
        let mut stmt = conn
            .prepare("SELECT audit_json FROM meow96_breakwater_audit ORDER BY seq DESC LIMIT ?1")
            .map_err(|e| sqlite_err("prepare audit list", e))?;
        let rows = stmt
            .query_map(params![cap], |r| r.get::<_, String>(0))
            .map_err(|e| sqlite_err("query audit list", e))?;
        Ok(rows
            .filter_map(Result::ok)
            .filter_map(|j| serde_json::from_str(&j).ok())
            .collect())
    }

    pub(crate) fn record_and_evaluate_attempt_sql(
        &self,
        attempt: PaymentAttemptRecord,
        seller_shared_ip_hashes: &[String],
    ) -> Result<FraudEvaluationResult, CommerceError> {
        let conn = self.db.lock_conn();
        let policy = Self::load_policy_conn(&conn)?;
        let merchant = Self::load_merchant_conn(&conn, &attempt.tenant_id)?;
        let cutoff_ms = (attempt.occurred_at
            - chrono::Duration::seconds(policy.velocity_thresholds.window_secs.max(1)))
        .timestamp_millis();
        let mut stmt = conn
            .prepare(
                "SELECT attempt_json FROM meow96_breakwater_attempts WHERE occurred_at_ms >= ?1",
            )
            .map_err(|e| sqlite_err("prepare attempts", e))?;
        let recent: Vec<PaymentAttemptRecord> = stmt
            .query_map(params![cutoff_ms], |r| r.get::<_, String>(0))
            .map_err(|e| sqlite_err("query attempts", e))?
            .filter_map(Result::ok)
            .filter_map(|j| serde_json::from_str(&j).ok())
            .collect();
        let (owner_ids, owner_emails, activated_at) = merchant
            .map(|m| {
                (
                    m.owner_user_ids,
                    m.owner_emails_canonical,
                    if m.operator_approved {
                        Some(m.updated_at)
                    } else {
                        None
                    },
                )
            })
            .unwrap_or_default();
        let eval = evaluate_attempt_fraud(
            &attempt,
            &recent,
            &policy.velocity_thresholds,
            &owner_ids,
            &owner_emails,
            seller_shared_ip_hashes,
            activated_at,
        );
        let json = serde_json::to_string(&attempt).map_err(|e| serde_err("encode attempt", e))?;
        conn.execute(
            "INSERT INTO meow96_breakwater_attempts (attempt_id, occurred_at_ms, attempt_json) VALUES (?1, ?2, ?3)",
            params![&attempt.attempt_id, attempt.occurred_at.timestamp_millis(), &json],
        )
        .map_err(|e| sqlite_err("insert attempt", e))?;
        Self::prune_attempts_conn(&conn);
        Ok(eval)
    }

    pub(crate) fn record_attempt_outcome_sql(
        &self,
        attempt: PaymentAttemptRecord,
    ) -> Result<(), CommerceError> {
        let conn = self.db.lock_conn();
        let json = serde_json::to_string(&attempt).map_err(|e| serde_err("encode attempt", e))?;
        conn.execute(
            "INSERT INTO meow96_breakwater_attempts (attempt_id, occurred_at_ms, attempt_json) VALUES (?1, ?2, ?3)",
            params![&attempt.attempt_id, attempt.occurred_at.timestamp_millis(), &json],
        )
        .map_err(|e| sqlite_err("insert attempt outcome", e))?;
        Self::prune_attempts_conn(&conn);
        Ok(())
    }

    fn prune_attempts_conn(conn: &rusqlite::Connection) {
        let _ = conn.execute(
            "DELETE FROM meow96_breakwater_attempts
             WHERE seq IN (
               SELECT seq FROM meow96_breakwater_attempts
               ORDER BY seq DESC
               LIMIT -1 OFFSET 16384
             )",
            [],
        );
    }

    pub(crate) fn persist_raw_webhook_event_sql(
        &self,
        record: DurableWebhookLogRecord,
    ) -> Result<(DurableWebhookLogRecord, bool), CommerceError> {
        let conn = self.db.lock_conn();
        let existing: Option<String> = conn
            .query_row(
                "SELECT record_json FROM meow96_breakwater_webhook_log WHERE event_id = ?1",
                params![&record.event_id],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| sqlite_err("check webhook log", e))?;
        if let Some(j) = existing {
            let ex = serde_json::from_str(&j).map_err(|e| serde_err("parse webhook log", e))?;
            return Ok((ex, true));
        }
        let json =
            serde_json::to_string(&record).map_err(|e| serde_err("encode webhook log", e))?;
        conn.execute(
            "INSERT INTO meow96_breakwater_webhook_log (event_id, received_at_ms, record_json)
             VALUES (?1, ?2, ?3)",
            params![
                &record.event_id,
                record.received_at.timestamp_millis(),
                &json
            ],
        )
        .map_err(|e| sqlite_err("insert webhook log", e))?;
        Ok((record, false))
    }

    pub(crate) fn mark_webhook_event_processed_sql(
        &self,
        event_id: &str,
        effect_summary: &str,
    ) -> Result<(), CommerceError> {
        let conn = self.db.lock_conn();
        let raw: Option<String> = conn
            .query_row(
                "SELECT record_json FROM meow96_breakwater_webhook_log WHERE event_id = ?1",
                params![event_id],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| sqlite_err("load webhook log update", e))?;
        if let Some(j) = raw {
            let mut rec: DurableWebhookLogRecord =
                serde_json::from_str(&j).map_err(|e| serde_err("parse webhook log", e))?;
            rec.processed = true;
            rec.effect_summary = Some(effect_summary.to_string());
            let updated =
                serde_json::to_string(&rec).map_err(|e| serde_err("encode webhook log", e))?;
            conn.execute(
                "UPDATE meow96_breakwater_webhook_log SET record_json = ?1 WHERE event_id = ?2",
                params![&updated, event_id],
            )
            .map_err(|e| sqlite_err("update webhook log", e))?;
        }
        Ok(())
    }

    pub(crate) fn record_unmatched_payment_sql(
        &self,
        record: UnmatchedPaymentRecord,
    ) -> Result<UnmatchedPaymentRecord, CommerceError> {
        let conn = self.db.lock_conn();
        let json = serde_json::to_string(&record).map_err(|e| serde_err("encode unmatched", e))?;
        conn.execute(
            "INSERT OR IGNORE INTO meow96_breakwater_unmatched (record_id, provider_event_id, record_json)
             VALUES (?1, ?2, ?3)",
            params![&record.record_id, &record.provider_event_id, &json],
        )
        .map_err(|e| sqlite_err("insert unmatched payment", e))?;
        Self::append_alert_conn(
            &conn,
            &BreakwaterAlert {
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
            },
        )?;
        Ok(record)
    }

    pub(crate) fn list_unmatched_payments_conn(
        conn: &rusqlite::Connection,
    ) -> Result<Vec<UnmatchedPaymentRecord>, CommerceError> {
        let mut stmt = conn
            .prepare_cached(
                "SELECT record_json FROM meow96_breakwater_unmatched ORDER BY rowid ASC",
            )
            .map_err(|e| sqlite_err("prepare list unmatched", e))?;
        let rows = stmt
            .query_map([], |r| r.get::<_, String>(0))
            .map_err(|e| sqlite_err("query list unmatched", e))?;
        Ok(rows
            .filter_map(Result::ok)
            .filter_map(|j| serde_json::from_str(&j).ok())
            .collect())
    }

    pub(crate) fn list_unmatched_payments_sql(
        &self,
    ) -> Result<Vec<UnmatchedPaymentRecord>, CommerceError> {
        let conn = self.db.lock_read();
        Self::list_unmatched_payments_conn(&conn)
    }

    pub(crate) fn upsert_incident_case_sql(
        &self,
        case: PaymentIncidentCase,
    ) -> Result<PaymentIncidentCase, CommerceError> {
        let conn = self.db.lock_conn();
        let json =
            serde_json::to_string(&case).map_err(|e| serde_err("encode incident case", e))?;
        conn.execute(
            "INSERT INTO meow96_breakwater_incidents (case_id, payment_intent_ref, tenant_id, case_json)
             VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(case_id) DO UPDATE SET
               payment_intent_ref = excluded.payment_intent_ref,
               case_json = excluded.case_json",
            params![&case.case_id, &case.payment_intent_ref, &case.tenant_id, &json],
        )
        .map_err(|e| sqlite_err("upsert incident case", e))?;
        Ok(case)
    }

    pub(crate) fn get_incident_case_sql(
        &self,
        case_id: &str,
    ) -> Result<PaymentIncidentCase, CommerceError> {
        let conn = self.db.lock_read();
        let raw: Option<String> = conn
            .query_row(
                "SELECT case_json FROM meow96_breakwater_incidents WHERE case_id = ?1",
                params![case_id],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| sqlite_err("get incident case", e))?;
        let json = raw.ok_or_else(|| {
            CommerceError::NotFound(format!("incident case '{case_id}' not found"))
        })?;
        serde_json::from_str(&json).map_err(|e| serde_err("parse incident case", e))
    }

    pub(crate) fn find_incident_case_by_intent_sql(
        &self,
        payment_intent_ref: &str,
    ) -> Result<Option<PaymentIncidentCase>, CommerceError> {
        let conn = self.db.lock_read();
        let raw: Option<String> = conn
            .query_row(
                "SELECT case_json FROM meow96_breakwater_incidents WHERE payment_intent_ref = ?1 LIMIT 1",
                params![payment_intent_ref],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| sqlite_err("find incident by intent", e))?;
        match raw {
            Some(j) => Ok(Some(
                serde_json::from_str(&j).map_err(|e| serde_err("parse incident case", e))?,
            )),
            None => Ok(None),
        }
    }

    pub(crate) fn list_incident_cases_conn(
        conn: &rusqlite::Connection,
        tenant_id: Option<&str>,
    ) -> Result<Vec<PaymentIncidentCase>, CommerceError> {
        if let Some(tid) = tenant_id {
            let mut stmt = conn
                .prepare_cached(
                    "SELECT case_json FROM meow96_breakwater_incidents WHERE tenant_id = ?1 ORDER BY rowid ASC",
                )
                .map_err(|e| sqlite_err("prepare incident list tenant", e))?;
            let rows = stmt
                .query_map(params![tid], |r| r.get::<_, String>(0))
                .map_err(|e| sqlite_err("query incident list tenant", e))?;
            return Ok(rows
                .filter_map(Result::ok)
                .filter_map(|j| serde_json::from_str::<PaymentIncidentCase>(&j).ok())
                .collect());
        }
        let mut stmt = conn
            .prepare_cached("SELECT case_json FROM meow96_breakwater_incidents ORDER BY rowid ASC")
            .map_err(|e| sqlite_err("prepare incident list", e))?;
        let rows = stmt
            .query_map([], |r| r.get::<_, String>(0))
            .map_err(|e| sqlite_err("query incident list", e))?;
        Ok(rows
            .filter_map(Result::ok)
            .filter_map(|j| serde_json::from_str::<PaymentIncidentCase>(&j).ok())
            .collect())
    }

    pub(crate) fn list_incident_cases_sql(
        &self,
        tenant_id: Option<&str>,
    ) -> Result<Vec<PaymentIncidentCase>, CommerceError> {
        let conn = self.db.lock_read();
        Self::list_incident_cases_conn(&conn, tenant_id)
    }

    pub(crate) fn append_case_adjustment_sql(
        &self,
        case_id: &str,
        adjustment: CaseAdjustmentRecord,
    ) -> Result<(PaymentIncidentCase, bool), CommerceError> {
        let conn = self.db.lock_conn();
        let raw: Option<String> = conn
            .query_row(
                "SELECT case_json FROM meow96_breakwater_incidents WHERE case_id = ?1",
                params![case_id],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| sqlite_err("load incident for adjustment", e))?;
        let mut case: PaymentIncidentCase = serde_json::from_str(&raw.ok_or_else(|| {
            CommerceError::NotFound(format!("incident case '{case_id}' not found"))
        })?)
        .map_err(|e| serde_err("parse incident case", e))?;
        if case
            .adjustments
            .iter()
            .any(|a| a.adjustment_id == adjustment.adjustment_id)
        {
            return Ok((case, true));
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
        let json = serde_json::to_string(&case).map_err(|e| serde_err("encode incident", e))?;
        conn.execute(
            "UPDATE meow96_breakwater_incidents SET case_json = ?1 WHERE case_id = ?2",
            params![&json, case_id],
        )
        .map_err(|e| sqlite_err("update incident adjustment", e))?;
        Ok((case, false))
    }

    pub(crate) fn reconcile_incident_ledger_sql(
        &self,
        reported_gross_minor: i64,
    ) -> Result<IncidentReconciliationSummary, CommerceError> {
        let cases = self.list_incident_cases_sql(None)?;
        Ok(reconcile_incident_cases(&cases, reported_gross_minor))
    }

    pub(crate) fn list_alerts_conn(
        conn: &rusqlite::Connection,
        limit: usize,
    ) -> Result<Vec<BreakwaterAlert>, CommerceError> {
        let cap = limit.clamp(1, 500) as i64;
        let mut stmt = conn
            .prepare_cached(
                "SELECT alert_json FROM meow96_breakwater_alerts ORDER BY seq DESC LIMIT ?1",
            )
            .map_err(|e| sqlite_err("prepare alerts list", e))?;
        let rows = stmt
            .query_map(params![cap], |r| r.get::<_, String>(0))
            .map_err(|e| sqlite_err("query alerts list", e))?;
        Ok(rows
            .filter_map(Result::ok)
            .filter_map(|j| serde_json::from_str(&j).ok())
            .collect())
    }

    pub(crate) fn list_alerts_sql(
        &self,
        limit: usize,
    ) -> Result<Vec<BreakwaterAlert>, CommerceError> {
        let conn = self.db.lock_read();
        Self::list_alerts_conn(&conn, limit)
    }

    pub(crate) fn export_state_sql(&self) -> BreakwaterSnapshotState {
        BreakwaterSnapshotState {
            policy: self.get_policy().unwrap_or_default(),
            merchant_auths: self.list_merchant_auths().unwrap_or_default(),
            reservations: self.list_reservations(None).unwrap_or_default(),
            audit_log: self.list_audit_log(500).unwrap_or_default(),
            alerts: self.list_alerts(500).unwrap_or_default(),
            webhook_log: Vec::new(),
            unmatched_payments: self.list_unmatched_payments().unwrap_or_default(),
            incident_cases: self.list_incident_cases(None).unwrap_or_default(),
        }
    }

    pub(crate) fn import_state_sql(&self, state: BreakwaterSnapshotState) {
        let conn = self.db.lock_conn();
        let _ = Self::save_policy_conn(&conn, &state.policy);
        for m in state.merchant_auths {
            let _ = Self::save_merchant_conn(&conn, &m);
        }
        for r in state.reservations {
            let _ = Self::save_reservation_conn(&conn, &r);
        }
        for a in state.audit_log {
            let _ = Self::append_audit_conn(&conn, &a);
        }
        for al in state.alerts {
            let _ = Self::append_alert_conn(&conn, &al);
        }
        drop(conn);
        for w in state.webhook_log {
            let _ = self.persist_raw_webhook_event(w);
        }
        for u in state.unmatched_payments {
            let _ = self.record_unmatched_payment(u);
        }
        for c in state.incident_cases {
            let _ = self.upsert_incident_case(c);
        }
    }
}
