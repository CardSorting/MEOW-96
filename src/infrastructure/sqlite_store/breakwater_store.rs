// [LAYER: INFRASTRUCTURE]
//! Persistent SQLite WAL Implementation of `IBreakwaterStore` using `BEGIN IMMEDIATE`
//! Linearizable Transactions so Exposure Caps, Approvals, Stops, Webhooks & Incident Cases
//! Survive Process Crashes and Restarts with Zero Budget Drift.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use chrono::{DateTime, Utc};
use rusqlite::{params, Connection, OptionalExtension};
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
use crate::infrastructure::sqlite_store::{serde_err, sqlite_err, SqliteStoreHandle};

/// Durable SQLite WAL financial exposure control store implementing `IBreakwaterStore`.
#[derive(Clone)]
pub struct SqliteBreakwaterStore {
    pub(crate) db: SqliteStoreHandle,
    available: Arc<AtomicBool>,
}

impl SqliteBreakwaterStore {
    pub fn new(db: SqliteStoreHandle) -> Self {
        Self {
            db,
            available: Arc::new(AtomicBool::new(true)),
        }
    }

    pub(crate) fn load_policy_conn(conn: &Connection) -> Result<BreakwaterPolicy, CommerceError> {
        let raw: Option<String> = conn
            .query_row(
                "SELECT policy_json FROM meow96_breakwater_policy WHERE singleton_id = 1",
                [],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| sqlite_err("load breakwater policy", e))?;
        match raw {
            Some(j) => {
                serde_json::from_str(&j).map_err(|e| serde_err("parse breakwater policy", e))
            }
            None => Ok(BreakwaterPolicy::default()),
        }
    }

    pub(crate) fn save_policy_conn(
        conn: &Connection,
        policy: &BreakwaterPolicy,
    ) -> Result<(), CommerceError> {
        let json = serde_json::to_string(policy).map_err(|e| serde_err("encode policy", e))?;
        conn.execute(
            "INSERT INTO meow96_breakwater_policy (singleton_id, policy_version, policy_json, updated_at)
             VALUES (1, ?1, ?2, ?3)
             ON CONFLICT(singleton_id) DO UPDATE SET
               policy_version = excluded.policy_version,
               policy_json = excluded.policy_json,
               updated_at = excluded.updated_at",
            params![policy.policy_version as i64, &json, policy.updated_at.to_rfc3339()],
        )
        .map_err(|e| sqlite_err("save breakwater policy", e))?;
        Ok(())
    }

    pub(crate) fn load_merchant_conn(
        conn: &Connection,
        tenant_id: &str,
    ) -> Result<Option<MerchantAuthorizationRecord>, CommerceError> {
        let raw: Option<String> = conn
            .query_row(
                "SELECT auth_json FROM meow96_breakwater_merchants WHERE tenant_id = ?1",
                params![tenant_id],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| sqlite_err("load breakwater merchant", e))?;
        match raw {
            Some(j) => Ok(Some(
                serde_json::from_str(&j).map_err(|e| serde_err("parse merchant auth", e))?,
            )),
            None => Ok(None),
        }
    }

    pub(crate) fn save_merchant_conn(
        conn: &Connection,
        rec: &MerchantAuthorizationRecord,
    ) -> Result<(), CommerceError> {
        let json = serde_json::to_string(rec).map_err(|e| serde_err("encode merchant auth", e))?;
        conn.execute(
            "INSERT INTO meow96_breakwater_merchants (tenant_id, approval_version, auth_json, updated_at)
             VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT(tenant_id) DO UPDATE SET
               approval_version = excluded.approval_version,
               auth_json = excluded.auth_json,
               updated_at = excluded.updated_at",
            params![
                &rec.tenant_id,
                rec.approval_version as i64,
                &json,
                rec.updated_at.to_rfc3339(),
            ],
        )
        .map_err(|e| sqlite_err("save breakwater merchant", e))?;
        Ok(())
    }

    pub(crate) fn load_reservation_by_key_conn(
        conn: &Connection,
        operation_key: &str,
    ) -> Result<Option<ExposureReservation>, CommerceError> {
        let mut stmt = conn
            .prepare_cached(
                "SELECT reservation_json FROM meow96_breakwater_reservations WHERE operation_key = ?1",
            )
            .map_err(|e| sqlite_err("prepare load reservation", e))?;
        let raw: Option<String> = stmt
            .query_row(params![operation_key], |r| r.get(0))
            .optional()
            .map_err(|e| sqlite_err("load reservation", e))?;
        match raw {
            Some(j) => Ok(Some(
                serde_json::from_str(&j).map_err(|e| serde_err("parse reservation", e))?,
            )),
            None => Ok(None),
        }
    }

    /// Computes `(global_used, seller_used, group_used)` directly in SQL via indexed `status` scan
    /// without loading or JSON-deserializing historical reservation rows.
    pub(crate) fn aggregate_consumed_exposure_conn(
        conn: &Connection,
        tenant_id: &str,
        linked_group_id: Option<&str>,
    ) -> Result<(i64, i64, i64), CommerceError> {
        let mut stmt = conn
            .prepare_cached(
                "SELECT
                   COALESCE(SUM(MAX(amount_minor, captured_minor, 0)), 0),
                   COALESCE(SUM(CASE WHEN tenant_id = ?1 THEN MAX(amount_minor, captured_minor, 0) ELSE 0 END), 0),
                   COALESCE(SUM(CASE WHEN ?2 IS NOT NULL AND linked_group_id = ?2 THEN MAX(amount_minor, captured_minor, 0) ELSE 0 END), 0)
                 FROM meow96_breakwater_reservations
                 WHERE status != 'CancelledReleased'",
            )
            .map_err(|e| sqlite_err("prepare aggregate exposure", e))?;
        stmt.query_row(params![tenant_id, linked_group_id], |r| {
            Ok((
                r.get::<_, i64>(0)?,
                r.get::<_, i64>(1)?,
                r.get::<_, i64>(2)?,
            ))
        })
        .map_err(|e| sqlite_err("aggregate exposure", e))
    }

    pub(crate) fn load_all_reservations_conn(
        conn: &Connection,
    ) -> Result<Vec<ExposureReservation>, CommerceError> {
        let mut stmt = conn
            .prepare_cached(
                "SELECT reservation_json FROM meow96_breakwater_reservations ORDER BY created_at ASC",
            )
            .map_err(|e| sqlite_err("prepare load reservations", e))?;
        let rows = stmt
            .query_map([], |r| r.get::<_, String>(0))
            .map_err(|e| sqlite_err("query reservations", e))?;
        let mut out = Vec::new();
        for row in rows {
            let j = row.map_err(|e| sqlite_err("read reservation row", e))?;
            out.push(serde_json::from_str(&j).map_err(|e| serde_err("parse reservation", e))?);
        }
        Ok(out)
    }

    pub(crate) fn save_reservation_conn(
        conn: &Connection,
        res: &ExposureReservation,
    ) -> Result<(), CommerceError> {
        let json = serde_json::to_string(res).map_err(|e| serde_err("encode reservation", e))?;
        let status_str = format!("{:?}", res.status);
        conn.execute(
            "INSERT INTO meow96_breakwater_reservations
               (operation_key, tenant_id, linked_group_id, provider_intent_id, status,
                amount_minor, captured_minor, created_at, reservation_json)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
             ON CONFLICT(operation_key) DO UPDATE SET
               provider_intent_id = excluded.provider_intent_id,
               status = excluded.status,
               captured_minor = excluded.captured_minor,
               reservation_json = excluded.reservation_json",
            params![
                &res.operation_key,
                &res.tenant_id,
                &res.linked_group_id,
                &res.provider_intent_id,
                &status_str,
                res.amount_minor,
                res.captured_minor,
                res.created_at.to_rfc3339(),
                &json,
            ],
        )
        .map_err(|e| sqlite_err("save reservation", e))?;
        Ok(())
    }

    pub(crate) fn append_audit_conn(
        conn: &Connection,
        audit: &PolicyAuditEntry,
    ) -> Result<(), CommerceError> {
        let json = serde_json::to_string(audit).map_err(|e| serde_err("encode audit", e))?;
        conn.execute(
            "INSERT INTO meow96_breakwater_audit (audit_id, occurred_at, audit_json) VALUES (?1, ?2, ?3)",
            params![&audit.audit_id, audit.occurred_at.to_rfc3339(), &json],
        )
        .map_err(|e| sqlite_err("insert breakwater audit", e))?;
        Ok(())
    }

    pub(crate) fn append_alert_conn(
        conn: &Connection,
        alert: &BreakwaterAlert,
    ) -> Result<(), CommerceError> {
        let json = serde_json::to_string(alert).map_err(|e| serde_err("encode alert", e))?;
        conn.execute(
            "INSERT INTO meow96_breakwater_alerts (alert_id, occurred_at, alert_json) VALUES (?1, ?2, ?3)",
            params![&alert.alert_id, alert.occurred_at.to_rfc3339(), &json],
        )
        .map_err(|e| sqlite_err("insert breakwater alert", e))?;
        Ok(())
    }
}

impl IBreakwaterStore for SqliteBreakwaterStore {
    fn is_available(&self) -> bool {
        self.available.load(Ordering::SeqCst)
    }

    fn set_available(&self, available: bool) {
        self.available.store(available, Ordering::SeqCst);
    }

    fn get_policy(&self) -> Result<BreakwaterPolicy, CommerceError> {
        let conn = self.db.lock_read();
        Self::load_policy_conn(&conn)
    }

    fn update_policy(
        &self,
        mut next_policy: BreakwaterPolicy,
        expected_version: Option<u64>,
        mut audit: PolicyAuditEntry,
    ) -> Result<BreakwaterPolicy, CommerceError> {
        let conn = self.db.lock_conn();
        conn.execute_batch("BEGIN IMMEDIATE;")
            .map_err(|e| sqlite_err("begin policy tx", e))?;
        let res = (|| {
            let cur = Self::load_policy_conn(&conn)?;
            if let Some(exp) = expected_version {
                if cur.policy_version != exp {
                    return Err(CommerceError::Conflict(format!(
                        "breakwater policy version conflict: expected {exp}, got {}",
                        cur.policy_version
                    )));
                }
            }
            next_policy.policy_version = cur.policy_version.saturating_add(1);
            next_policy.updated_at = Utc::now();
            audit.policy_version = next_policy.policy_version;
            Self::save_policy_conn(&conn, &next_policy)?;
            Self::append_audit_conn(&conn, &audit)?;
            Ok(next_policy)
        })();
        match res {
            Ok(pol) => {
                conn.execute_batch("COMMIT;")
                    .map_err(|e| sqlite_err("commit policy tx", e))?;
                Ok(pol)
            }
            Err(err) => {
                let _ = conn.execute_batch("ROLLBACK;");
                Err(err)
            }
        }
    }

    fn list_audit_log(&self, limit: usize) -> Result<Vec<PolicyAuditEntry>, CommerceError> {
        self.list_audit_log_sql(limit)
    }

    fn get_merchant_auth(
        &self,
        tenant_id: &str,
    ) -> Result<Option<MerchantAuthorizationRecord>, CommerceError> {
        let conn = self.db.lock_read();
        Self::load_merchant_conn(&conn, tenant_id)
    }

    fn upsert_merchant_auth(
        &self,
        mut record: MerchantAuthorizationRecord,
        mut audit: PolicyAuditEntry,
    ) -> Result<MerchantAuthorizationRecord, CommerceError> {
        let conn = self.db.lock_conn();
        conn.execute_batch("BEGIN IMMEDIATE;")
            .map_err(|e| sqlite_err("begin merchant tx", e))?;
        let res = (|| {
            let pol = Self::load_policy_conn(&conn)?;
            let next_ver = Self::load_merchant_conn(&conn, &record.tenant_id)?
                .map(|m| m.approval_version.saturating_add(1))
                .unwrap_or(1);
            record.approval_version = next_ver;
            record.updated_at = Utc::now();
            audit.policy_version = pol.policy_version;
            Self::save_merchant_conn(&conn, &record)?;
            Self::append_audit_conn(&conn, &audit)?;
            Ok(record)
        })();
        match res {
            Ok(saved) => {
                conn.execute_batch("COMMIT;")
                    .map_err(|e| sqlite_err("commit merchant tx", e))?;
                Ok(saved)
            }
            Err(err) => {
                let _ = conn.execute_batch("ROLLBACK;");
                Err(err)
            }
        }
    }

    fn invalidate_merchant_approval(
        &self,
        tenant_id: &str,
        reason: &str,
        actor_id: &str,
    ) -> Result<Option<MerchantAuthorizationRecord>, CommerceError> {
        let conn = self.db.lock_conn();
        conn.execute_batch("BEGIN IMMEDIATE;")
            .map_err(|e| sqlite_err("begin invalidate tx", e))?;
        let res = (|| {
            let pol = Self::load_policy_conn(&conn)?;
            let Some(mut auth) = Self::load_merchant_conn(&conn, tenant_id)? else {
                return Ok(None);
            };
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
            Self::save_merchant_conn(&conn, &auth)?;
            Self::append_audit_conn(
                &conn,
                &PolicyAuditEntry {
                    audit_id: format!("aud_{}", Uuid::new_v4().simple()),
                    actor_id: actor_id.to_string(),
                    action: "invalidate_merchant_approval".to_string(),
                    target_scope: format!("tenant:{tenant_id}"),
                    reason: reason.to_string(),
                    prior_state_summary: prior,
                    new_state_summary: format!(
                        "approved=false needs_rereview=true ver={}",
                        auth.approval_version
                    ),
                    policy_version: pol.policy_version,
                    occurred_at: Utc::now(),
                },
            )?;
            Ok(Some(auth))
        })();
        match res {
            Ok(out) => {
                conn.execute_batch("COMMIT;")
                    .map_err(|e| sqlite_err("commit invalidate tx", e))?;
                Ok(out)
            }
            Err(err) => {
                let _ = conn.execute_batch("ROLLBACK;");
                Err(err)
            }
        }
    }

    fn list_merchant_auths(&self) -> Result<Vec<MerchantAuthorizationRecord>, CommerceError> {
        let conn = self.db.lock_read();
        let mut stmt = conn
            .prepare_cached(
                "SELECT auth_json FROM meow96_breakwater_merchants ORDER BY tenant_id ASC",
            )
            .map_err(|e| sqlite_err("prepare list merchants", e))?;
        let rows = stmt
            .query_map([], |r| r.get::<_, String>(0))
            .map_err(|e| sqlite_err("query list merchants", e))?;
        Ok(rows
            .filter_map(Result::ok)
            .filter_map(|j| serde_json::from_str(&j).ok())
            .collect())
    }

    fn list_other_merchant_ip_hashes(
        &self,
        exclude_tenant_id: &str,
    ) -> Result<Vec<String>, CommerceError> {
        let conn = self.db.lock_read();
        let mut stmt = conn
            .prepare_cached(
                "SELECT auth_json FROM meow96_breakwater_merchants
                 WHERE tenant_id != ?1 AND auth_json LIKE '%ip_hash:%'",
            )
            .map_err(|e| sqlite_err("prepare list other merchant ips", e))?;
        let rows = stmt
            .query_map(params![exclude_tenant_id], |r| r.get::<_, String>(0))
            .map_err(|e| sqlite_err("query list other merchant ips", e))?;
        Ok(rows
            .filter_map(Result::ok)
            .filter_map(|j| serde_json::from_str::<MerchantAuthorizationRecord>(&j).ok())
            .filter_map(|m| m.verification_evidence.fulfillment_evidence_ref)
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
        let conn = self.db.lock_conn();
        conn.execute_batch("BEGIN IMMEDIATE;")
            .map_err(|e| sqlite_err("begin reserve tx", e))?;
        let res = (|| {
            let policy = Self::load_policy_conn(&conn)?;
            let merchant = Self::load_merchant_conn(&conn, &req.tenant_id)?;
            let existing = Self::load_reservation_by_key_conn(&conn, &req.operation_key)?;
            let linked_group = merchant.as_ref().and_then(|m| m.linked_group_id.as_deref());
            let (global_used, seller_used, group_used) =
                Self::aggregate_consumed_exposure_conn(&conn, &req.tenant_id, linked_group)?;
            match validate_exposure_reservation_with_totals(
                &policy,
                merchant.as_ref(),
                existing.as_ref(),
                global_used,
                seller_used,
                group_used,
                &req,
            ) {
                Ok(ReservationCheckDecision::Replay(out)) => Ok(out),
                Ok(ReservationCheckDecision::Admit {
                    reservation,
                    global_remaining_minor,
                    seller_remaining_minor,
                }) => {
                    Self::save_reservation_conn(&conn, &reservation)?;
                    if global_remaining_minor == 0 {
                        Self::append_alert_conn(
                            &conn,
                            &BreakwaterAlert {
                                alert_id: format!("alt_{}", Uuid::new_v4().simple()),
                                severity: "critical".to_string(),
                                code: "global_budget_exhausted".to_string(),
                                tenant_id: Some(req.tenant_id.clone()),
                                message: "platform-wide pilot exposure budget reached 0 remaining"
                                    .to_string(),
                                occurred_at: req.now,
                            },
                        )?;
                    }
                    Ok(ReserveExposureOutcome {
                        reservation,
                        idempotent_replay: false,
                        global_remaining_minor,
                        seller_remaining_minor,
                    })
                }
                Err(err) => Err(err),
            }
        })();
        match res {
            Ok(out) => {
                conn.execute_batch("COMMIT;")
                    .map_err(|e| sqlite_err("commit reserve tx", e))?;
                Ok(out)
            }
            Err(err) => {
                let _ = conn.execute_batch("ROLLBACK;");
                Err(err)
            }
        }
    }

    fn mark_reservation_dispatched(
        &self,
        operation_key: &str,
        provider_intent_id: &str,
    ) -> Result<ExposureReservation, CommerceError> {
        let conn = self.db.lock_conn();
        let raw: Option<String> = conn
            .query_row(
                "SELECT reservation_json FROM meow96_breakwater_reservations WHERE operation_key = ?1",
                params![operation_key],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| sqlite_err("load reservation dispatch", e))?;
        let mut rec: ExposureReservation = serde_json::from_str(&raw.ok_or_else(|| {
            CommerceError::NotFound(format!("reservation '{operation_key}' not found"))
        })?)
        .map_err(|e| serde_err("parse reservation", e))?;
        rec.provider_intent_id = Some(provider_intent_id.to_string());
        if rec.status == ReservationStatus::Reserved {
            rec.status = ReservationStatus::Dispatched;
        }
        rec.updated_at = Utc::now();
        Self::save_reservation_conn(&conn, &rec)?;
        Ok(rec)
    }

    fn convert_reservation_to_captured(
        &self,
        operation_key: &str,
        actual_amount_minor: i64,
        provider_ref: &str,
    ) -> Result<ExposureReservation, CommerceError> {
        let conn = self.db.lock_conn();
        conn.execute_batch("BEGIN IMMEDIATE;")
            .map_err(|e| sqlite_err("begin capture tx", e))?;
        let res = (|| {
            let mut policy = Self::load_policy_conn(&conn)?;
            let mut rec =
                Self::load_reservation_by_key_conn(&conn, operation_key)?.ok_or_else(|| {
                    CommerceError::NotFound(format!("reservation '{operation_key}' not found"))
                })?;
            if rec.status == ReservationStatus::Captured {
                return Ok(rec);
            }
            let now = Utc::now();
            let exceeded_reserved = actual_amount_minor > rec.amount_minor;
            rec.provider_intent_id = Some(provider_ref.to_string());
            rec.captured_minor = actual_amount_minor.max(0);
            rec.status = ReservationStatus::Captured;
            rec.status_reason = Some("provider_captured".to_string());
            rec.updated_at = now;
            Self::save_reservation_conn(&conn, &rec)?;

            let effective_cap = policy.effective_global_budget_minor(now);
            let (total_consumed, _, _) =
                Self::aggregate_consumed_exposure_conn(&conn, &rec.tenant_id, None)?;
            if exceeded_reserved || (effective_cap > 0 && total_consumed > effective_cap) {
                policy.invariant_breached = true;
                policy.global_suspended = true;
                policy.global_live_payments_enabled = false;
                policy.policy_version = policy.policy_version.saturating_add(1);
                Self::save_policy_conn(&conn, &policy)?;
                Self::append_alert_conn(
                    &conn,
                    &BreakwaterAlert {
                        alert_id: format!("alt_{}", Uuid::new_v4().simple()),
                        severity: "critical".to_string(),
                        code: "exposure_invariant_breached".to_string(),
                        tenant_id: Some(rec.tenant_id.clone()),
                        message: format!(
                            "captured exposure ({total_consumed}) exceeded allocation ({effective_cap}); evidence preserved and admissions stopped"
                        ),
                        occurred_at: now,
                    },
                )?;
            }
            Ok(rec)
        })();
        match res {
            Ok(saved) => {
                conn.execute_batch("COMMIT;")
                    .map_err(|e| sqlite_err("commit capture tx", e))?;
                Ok(saved)
            }
            Err(err) => {
                let _ = conn.execute_batch("ROLLBACK;");
                Err(err)
            }
        }
    }

    fn mark_reservation_unknown(
        &self,
        operation_key: &str,
        provider_ref: Option<&str>,
        reason: &str,
    ) -> Result<ExposureReservation, CommerceError> {
        let conn = self.db.lock_conn();
        let raw: Option<String> = conn
            .query_row(
                "SELECT reservation_json FROM meow96_breakwater_reservations WHERE operation_key = ?1",
                params![operation_key],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| sqlite_err("load reservation unknown", e))?;
        let mut rec: ExposureReservation = serde_json::from_str(&raw.ok_or_else(|| {
            CommerceError::NotFound(format!("reservation '{operation_key}' not found"))
        })?)
        .map_err(|e| serde_err("parse reservation", e))?;
        if matches!(
            rec.status,
            ReservationStatus::Captured | ReservationStatus::LateSettledAfterStop
        ) {
            return Ok(rec);
        }
        if let Some(pref) = provider_ref {
            rec.provider_intent_id = Some(pref.to_string());
        }
        rec.status = ReservationStatus::UnknownAmbiguous;
        rec.status_reason = Some(reason.to_string());
        rec.updated_at = Utc::now();
        Self::save_reservation_conn(&conn, &rec)?;
        Ok(rec)
    }

    fn release_reservation_confirmed_terminal(
        &self,
        operation_key: &str,
        provider_confirm_ref: &str,
        reason: &str,
    ) -> Result<ExposureReservation, CommerceError> {
        let conn = self.db.lock_conn();
        let raw: Option<String> = conn
            .query_row(
                "SELECT reservation_json FROM meow96_breakwater_reservations WHERE operation_key = ?1",
                params![operation_key],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| sqlite_err("load reservation release", e))?;
        let mut rec: ExposureReservation = serde_json::from_str(&raw.ok_or_else(|| {
            CommerceError::NotFound(format!("reservation '{operation_key}' not found"))
        })?)
        .map_err(|e| serde_err("parse reservation", e))?;
        if matches!(
            rec.status,
            ReservationStatus::Captured | ReservationStatus::LateSettledAfterStop
        ) {
            return Err(CommerceError::Conflict(
                "cannot release a captured or late-settled exposure reservation; pilot budgets never auto-replenish"
                    .to_string(),
            ));
        }
        rec.status = ReservationStatus::CancelledReleased;
        rec.status_reason = Some(format!("{reason}:{provider_confirm_ref}"));
        rec.updated_at = Utc::now();
        Self::save_reservation_conn(&conn, &rec)?;
        Ok(rec)
    }

    fn record_late_settlement_after_stop(
        &self,
        operation_key: Option<&str>,
        tenant_id: &str,
        amount_minor: i64,
        currency: CurrencyCode,
        provider_ref: &str,
    ) -> Result<ExposureReservation, CommerceError> {
        self.record_late_settlement_after_stop_sql(
            operation_key,
            tenant_id,
            amount_minor,
            currency,
            provider_ref,
        )
    }

    fn suspend_and_invalidate_scope(
        &self,
        scope: SuspensionScope,
        actor_id: &str,
        reason: &str,
    ) -> Result<SuspensionReport, CommerceError> {
        self.suspend_and_invalidate_scope_sql(scope, actor_id, reason)
    }

    fn get_reservation(
        &self,
        operation_key: &str,
    ) -> Result<Option<ExposureReservation>, CommerceError> {
        let conn = self.db.lock_read();
        let raw: Option<String> = conn
            .query_row(
                "SELECT reservation_json FROM meow96_breakwater_reservations WHERE operation_key = ?1",
                params![operation_key],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| sqlite_err("get reservation", e))?;
        match raw {
            Some(j) => Ok(Some(
                serde_json::from_str(&j).map_err(|e| serde_err("parse reservation", e))?,
            )),
            None => Ok(None),
        }
    }

    fn find_reservation_by_intent(
        &self,
        provider_intent_id: &str,
    ) -> Result<Option<ExposureReservation>, CommerceError> {
        let conn = self.db.lock_read();
        let raw: Option<String> = conn
            .query_row(
                "SELECT reservation_json FROM meow96_breakwater_reservations WHERE provider_intent_id = ?1 LIMIT 1",
                params![provider_intent_id],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| sqlite_err("find reservation by intent", e))?;
        match raw {
            Some(j) => Ok(Some(
                serde_json::from_str(&j).map_err(|e| serde_err("parse reservation", e))?,
            )),
            None => Ok(None),
        }
    }

    fn list_reservations(
        &self,
        tenant_id: Option<&str>,
    ) -> Result<Vec<ExposureReservation>, CommerceError> {
        let conn = self.db.lock_read();
        let all = Self::load_all_reservations_conn(&conn)?;
        Ok(all
            .into_iter()
            .filter(|r| tenant_id.is_none_or(|tid| r.tenant_id == tid))
            .collect())
    }

    fn compute_exposure_summary(
        &self,
        now: DateTime<Utc>,
    ) -> Result<ExposureTelemetrySummary, CommerceError> {
        // Single connection read prevents self-deadlock on open_in_memory() and circular pool
        // deadlock under concurrent WAL queries.
        let conn = self.db.lock_read();
        let policy = Self::load_policy_conn(&conn)?;
        let reservations = Self::load_all_reservations_conn(&conn)?;
        let unmatched = Self::list_unmatched_payments_conn(&conn)?;
        let cases = Self::list_incident_cases_conn(&conn, None)?;
        let alerts = Self::list_alerts_conn(&conn, 50)?;
        Ok(aggregate_exposure_summary(
            &policy,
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
        self.record_and_evaluate_attempt_sql(attempt, seller_shared_ip_hashes)
    }

    fn record_attempt_outcome(&self, attempt: PaymentAttemptRecord) -> Result<(), CommerceError> {
        self.record_attempt_outcome_sql(attempt)
    }

    fn persist_raw_webhook_event(
        &self,
        record: DurableWebhookLogRecord,
    ) -> Result<(DurableWebhookLogRecord, bool), CommerceError> {
        self.persist_raw_webhook_event_sql(record)
    }

    fn mark_webhook_event_processed(
        &self,
        event_id: &str,
        effect_summary: &str,
    ) -> Result<(), CommerceError> {
        self.mark_webhook_event_processed_sql(event_id, effect_summary)
    }

    fn record_unmatched_payment(
        &self,
        record: UnmatchedPaymentRecord,
    ) -> Result<UnmatchedPaymentRecord, CommerceError> {
        self.record_unmatched_payment_sql(record)
    }

    fn list_unmatched_payments(&self) -> Result<Vec<UnmatchedPaymentRecord>, CommerceError> {
        self.list_unmatched_payments_sql()
    }

    fn upsert_incident_case(
        &self,
        case: PaymentIncidentCase,
    ) -> Result<PaymentIncidentCase, CommerceError> {
        self.upsert_incident_case_sql(case)
    }

    fn get_incident_case(&self, case_id: &str) -> Result<PaymentIncidentCase, CommerceError> {
        self.get_incident_case_sql(case_id)
    }

    fn find_incident_case_by_intent(
        &self,
        payment_intent_ref: &str,
    ) -> Result<Option<PaymentIncidentCase>, CommerceError> {
        self.find_incident_case_by_intent_sql(payment_intent_ref)
    }

    fn list_incident_cases(
        &self,
        tenant_id: Option<&str>,
    ) -> Result<Vec<PaymentIncidentCase>, CommerceError> {
        self.list_incident_cases_sql(tenant_id)
    }

    fn append_case_adjustment(
        &self,
        case_id: &str,
        adjustment: CaseAdjustmentRecord,
    ) -> Result<(PaymentIncidentCase, bool), CommerceError> {
        self.append_case_adjustment_sql(case_id, adjustment)
    }

    fn reconcile_incident_ledger(
        &self,
        reported_gross_minor: i64,
    ) -> Result<IncidentReconciliationSummary, CommerceError> {
        self.reconcile_incident_ledger_sql(reported_gross_minor)
    }

    fn record_alert(&self, alert: BreakwaterAlert) -> Result<(), CommerceError> {
        let conn = self.db.lock_conn();
        Self::append_alert_conn(&conn, &alert)
    }

    fn list_alerts(&self, limit: usize) -> Result<Vec<BreakwaterAlert>, CommerceError> {
        self.list_alerts_sql(limit)
    }

    fn export_state(&self) -> BreakwaterSnapshotState {
        self.export_state_sql()
    }

    fn import_state(&self, state: BreakwaterSnapshotState) {
        self.import_state_sql(state);
    }
}
