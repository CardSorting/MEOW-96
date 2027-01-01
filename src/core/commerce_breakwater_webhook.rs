// [LAYER: CORE]
//! Phase 3 Signed Breakwater Webhook Ingestion, Account-Context Verification,
//! Raw-Event Persistence Before Processing, Out-of-Order & Unmatched Payment Handling,
//! Late-Settlement-After-Stop Escalation, and Idempotent Case Adjustment Linking.

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::core::commerce_kernel::CommerceKernel;
use crate::core::commerce_settlement::{verify_webhook_signature_bytes, WebhookSignatureScheme};
use crate::domain::breakwater::{
    BreakwaterAlert, CaseAdjustmentKind, CaseAdjustmentRecord, CaseAdjustmentStatus,
    ConnectChargeMode, DurableWebhookLogRecord, PaymentIncidentCase, PayoutAttribution,
    UnmatchedPaymentRecord,
};
use crate::domain::error::CommerceError;
use crate::domain::fulfillment::ExceptionKind;
use crate::domain::money::CurrencyCode;
use crate::domain::order::{FulfillmentStatus, OrderStatus};
use crate::domain::payment::PaymentStatus;
use crate::plumbing::crypto::sha256_hex;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum BreakwaterWebhookKind {
    PaymentCaptured,
    PaymentFailedTerminal,
    PaymentCancelledTerminal,
    RefundSucceeded,
    TransferReversalSucceeded,
    TransferReversalFailed,
    DisputeOpened,
    DisputeWon,
    DisputeLost,
}

/// Signed provider webhook envelope carrying account context, adjustment IDs & dispute deadlines.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BreakwaterWebhookEvent {
    pub event_id: String,
    pub provider: String,
    pub tenant_id: String,
    #[serde(default)]
    pub account_id: Option<String>,
    pub kind: BreakwaterWebhookKind,
    #[serde(default)]
    pub order_id: Option<String>,
    pub provider_ref: String,
    #[serde(default)]
    pub adjustment_id: Option<String>,
    pub amount_minor: i64,
    pub currency: String,
    #[serde(default)]
    pub fee_minor: i64,
    #[serde(default)]
    pub dispute_deadline_utc: Option<DateTime<Utc>>,
    pub timestamp_secs: i64,
}

#[derive(Debug, Clone, Serialize)]
pub struct BreakwaterWebhookOutcome {
    pub ok: bool,
    pub duplicate: bool,
    pub matched_order_id: Option<String>,
    pub late_after_suspension: bool,
    pub unmatched_payment_recorded: bool,
    pub effect: String,
}

impl CommerceKernel {
    /// Ingests a signed Breakwater payment/dispute/refund/reversal webhook.
    /// Remains operational during global stop, seller suspension, risk-store outage, or rollback.
    pub fn ingest_breakwater_webhook(
        &self,
        raw_payload: &[u8],
        signature_header: &str,
        scheme: WebhookSignatureScheme,
    ) -> Result<BreakwaterWebhookOutcome, CommerceError> {
        let event: BreakwaterWebhookEvent = serde_json::from_slice(raw_payload)
            .map_err(|e| CommerceError::BadRequest(format!("invalid breakwater webhook: {e}")))?;
        let tenant = self.tenants.get_tenant(&event.tenant_id)?;
        verify_webhook_signature_bytes(
            tenant.webhook_secret.as_bytes(),
            raw_payload,
            signature_header,
            event.timestamp_secs,
            scheme,
        )?;

        // Verify Stripe Connect account context when present on merchant auth / billing profile.
        if let Some(ref acct) = event.account_id {
            let expected_acct = self
                .breakwater
                .get_merchant_auth(&event.tenant_id)?
                .and_then(|m| m.approved_connect_account_id)
                .or_else(|| {
                    self.ops
                        .get_billing_profile(&event.tenant_id)
                        .and_then(|b| b.connect_account_id)
                });
            if let Some(exp) = expected_acct {
                if !exp.is_empty() && exp != *acct {
                    return Err(CommerceError::CrossTenantViolation {
                        expected: exp,
                        actual: acct.clone(),
                    });
                }
            }
        }

        // Persist raw event BEFORE processing/acknowledgment (Phase 3 invariant).
        let now = Utc::now();
        let raw_text = String::from_utf8_lossy(raw_payload).to_string();
        let (_, duplicate) =
            self.breakwater
                .persist_raw_webhook_event(DurableWebhookLogRecord {
                    event_id: format!("{}:{}", event.provider, event.event_id),
                    provider: event.provider.clone(),
                    tenant_id: Some(event.tenant_id.clone()),
                    account_id: event.account_id.clone(),
                    event_type: format!("{:?}", event.kind),
                    payload_sha256: sha256_hex(raw_payload),
                    raw_payload_json: raw_text,
                    received_at: now,
                    processed: false,
                    effect_summary: None,
                })?;
        if duplicate {
            return Ok(BreakwaterWebhookOutcome {
                ok: true,
                duplicate: true,
                matched_order_id: event.order_id,
                late_after_suspension: false,
                unmatched_payment_recorded: false,
                effect: "duplicate_event_ignored".to_string(),
            });
        }

        let currency = CurrencyCode::parse(&event.currency)?;
        let log_key = format!("{}:{}", event.provider, event.event_id);
        let outcome = match event.kind {
            BreakwaterWebhookKind::PaymentCaptured => {
                self.handle_breakwater_capture_webhook(&event, &currency, now)?
            }
            BreakwaterWebhookKind::PaymentFailedTerminal
            | BreakwaterWebhookKind::PaymentCancelledTerminal => {
                self.handle_breakwater_terminal_cancel_webhook(&event)?
            }
            BreakwaterWebhookKind::RefundSucceeded
            | BreakwaterWebhookKind::TransferReversalSucceeded
            | BreakwaterWebhookKind::TransferReversalFailed
            | BreakwaterWebhookKind::DisputeOpened
            | BreakwaterWebhookKind::DisputeWon
            | BreakwaterWebhookKind::DisputeLost => {
                self.handle_breakwater_adjustment_webhook(&event, &currency, now)?
            }
        };
        let _ = self
            .breakwater
            .mark_webhook_event_processed(&log_key, &outcome.effect);
        Ok(outcome)
    }

    fn handle_breakwater_capture_webhook(
        &self,
        event: &BreakwaterWebhookEvent,
        currency: &CurrencyCode,
        now: DateTime<Utc>,
    ) -> Result<BreakwaterWebhookOutcome, CommerceError> {
        let pol = self.breakwater.get_policy()?;
        let auth = self.breakwater.get_merchant_auth(&event.tenant_id)?;
        let stopped = pol.global_suspended
            || !pol.global_live_payments_enabled
            || auth.as_ref().is_some_and(|a| a.suspended || a.quarantined);
        let res_opt = self
            .breakwater
            .find_reservation_by_intent(&event.provider_ref)?;

        let matched_order = event
            .order_id
            .as_deref()
            .and_then(|oid| self.orders.get_order(&event.tenant_id, oid).ok())
            .or_else(|| {
                self.orders
                    .find_by_payment_intent(&event.tenant_id, &event.provider_ref)
            });

        // Record exposure update (preserving all evidence even if stopped or unmatched!).
        if stopped {
            let _ = self.breakwater.record_late_settlement_after_stop(
                res_opt.as_ref().map(|r| r.operation_key.as_str()),
                &event.tenant_id,
                event.amount_minor,
                *currency,
                &event.provider_ref,
            )?;
        } else if let Some(ref res) = res_opt {
            let _ = self.breakwater.convert_reservation_to_captured(
                &res.operation_key,
                event.amount_minor,
                &event.provider_ref,
            )?;
        }

        // Ensure restricted per-charge incident case exists.
        self.record_live_capture_case(
            &event.tenant_id,
            None,
            event.account_id.clone(),
            pol.charge_mode,
            &event.provider_ref,
            event.amount_minor,
            *currency,
        );

        let Some(mut order) = matched_order else {
            // Payment without local order: record unmatched payment, stop admissions if over budget, alert!
            let _ = self
                .breakwater
                .record_unmatched_payment(UnmatchedPaymentRecord {
                    record_id: format!("unm_{}", Uuid::new_v4().simple()),
                    provider_event_id: event.event_id.clone(),
                    tenant_id: Some(event.tenant_id.clone()),
                    account_id: event.account_id.clone(),
                    provider_ref: event.provider_ref.clone(),
                    amount_minor: event.amount_minor,
                    currency: *currency,
                    observed_at: now,
                    notes: "captured_payment_without_local_order".to_string(),
                })?;
            let _ = self.open_system_exception(
                &event.tenant_id,
                None,
                ExceptionKind::FraudHold,
                "critical",
                format!(
                    "unmatched external payment '{}' ({} {}) recorded without local order",
                    event.provider_ref,
                    event.amount_minor,
                    currency.as_str()
                ),
            );
            return Ok(BreakwaterWebhookOutcome {
                ok: true,
                duplicate: false,
                matched_order_id: None,
                late_after_suspension: stopped,
                unmatched_payment_recorded: true,
                effect: "unmatched_payment_recorded_and_escalated".to_string(),
            });
        };

        let expected_ver = order.version;
        let hold_ids = self
            .active_holds_by_order
            .lock()
            .remove(&order.order_id)
            .unwrap_or_default();

        if stopped {
            // Late settlement after suspension: record payment, HOLD fulfillment, NO digital grants, alert!
            if !hold_ids.is_empty() {
                let _ = self
                    .inventory
                    .release_holds(&hold_ids, "system:late_settlement_hold");
            }
            if order.payment_status != PaymentStatus::Captured {
                order.payment_status = PaymentStatus::Captured;
            }
            order.status = OrderStatus::Confirmed;
            order.fulfillment_status = FulfillmentStatus::SuspendedHold;
            let saved = self.orders.update_order(order, expected_ver)?;
            let _ = self.open_system_exception(
                &event.tenant_id,
                Some(saved.order_id.clone()),
                ExceptionKind::FraudHold,
                "critical",
                format!(
                    "late settlement '{}' ({} {}) arrived after suspension; fulfillment set to SuspendedHold",
                    event.provider_ref,
                    event.amount_minor,
                    currency.as_str()
                ),
            );
            return Ok(BreakwaterWebhookOutcome {
                ok: true,
                duplicate: false,
                matched_order_id: Some(saved.order_id),
                late_after_suspension: true,
                unmatched_payment_recorded: false,
                effect: "late_settlement_recorded_fulfillment_suspended_hold".to_string(),
            });
        }

        if order.payment_status != PaymentStatus::Captured {
            if !hold_ids.is_empty() {
                let _ = self.inventory.commit_holds(
                    &hold_ids,
                    &order.order_id,
                    "system:breakwater_webhook",
                );
            }
            order.payment_status = PaymentStatus::Captured;
            order.status = OrderStatus::Confirmed;
            let saved = self.orders.update_order(order, expected_ver)?;
            self.grant_digital_entitlements_for_order(&saved);
            return Ok(BreakwaterWebhookOutcome {
                ok: true,
                duplicate: false,
                matched_order_id: Some(saved.order_id),
                late_after_suspension: false,
                unmatched_payment_recorded: false,
                effect: "capture_reconciled".to_string(),
            });
        }

        Ok(BreakwaterWebhookOutcome {
            ok: true,
            duplicate: false,
            matched_order_id: Some(order.order_id),
            late_after_suspension: false,
            unmatched_payment_recorded: false,
            effect: "already_captured_idempotent".to_string(),
        })
    }

    fn handle_breakwater_terminal_cancel_webhook(
        &self,
        event: &BreakwaterWebhookEvent,
    ) -> Result<BreakwaterWebhookOutcome, CommerceError> {
        if let Some(res) = self
            .breakwater
            .find_reservation_by_intent(&event.provider_ref)?
        {
            let _ = self.breakwater.release_reservation_confirmed_terminal(
                &res.operation_key,
                &event.provider_ref,
                &format!("webhook_{:?}", event.kind),
            );
        }
        let matched_order = event
            .order_id
            .as_deref()
            .and_then(|oid| self.orders.get_order(&event.tenant_id, oid).ok())
            .or_else(|| {
                self.orders
                    .find_by_payment_intent(&event.tenant_id, &event.provider_ref)
            });
        if let Some(mut order) = matched_order {
            if !matches!(
                order.payment_status,
                PaymentStatus::Captured
                    | PaymentStatus::PartiallyRefunded
                    | PaymentStatus::Refunded
            ) {
                let ver = order.version;
                let hold_ids = self
                    .active_holds_by_order
                    .lock()
                    .remove(&order.order_id)
                    .unwrap_or_default();
                if !hold_ids.is_empty() {
                    let _ = self
                        .inventory
                        .release_holds(&hold_ids, "system:breakwater_terminal_fail");
                }
                order.payment_status = if event.kind == BreakwaterWebhookKind::PaymentFailedTerminal
                {
                    PaymentStatus::Failed
                } else {
                    PaymentStatus::Voided
                };
                order.status = OrderStatus::Cancelled;
                order.fulfillment_status = FulfillmentStatus::Cancelled;
                let saved = self.orders.update_order(order, ver)?;
                return Ok(BreakwaterWebhookOutcome {
                    ok: true,
                    duplicate: false,
                    matched_order_id: Some(saved.order_id),
                    late_after_suspension: false,
                    unmatched_payment_recorded: false,
                    effect: "terminal_failure_released_reservation".to_string(),
                });
            }
        }
        Ok(BreakwaterWebhookOutcome {
            ok: true,
            duplicate: false,
            matched_order_id: None,
            late_after_suspension: false,
            unmatched_payment_recorded: false,
            effect: "terminal_failure_recorded".to_string(),
        })
    }

    fn handle_breakwater_adjustment_webhook(
        &self,
        event: &BreakwaterWebhookEvent,
        currency: &CurrencyCode,
        now: DateTime<Utc>,
    ) -> Result<BreakwaterWebhookOutcome, CommerceError> {
        // Out-of-order support: create placeholder incident case if adjustment arrives before capture!
        let case = match self
            .breakwater
            .find_incident_case_by_intent(&event.provider_ref)?
        {
            Some(c) => c,
            None => self.breakwater.upsert_incident_case(PaymentIncidentCase {
                case_id: format!("case_{}", Uuid::new_v4().simple()),
                created_at_utc: now,
                charge_at_utc: now,
                tenant_id: event.tenant_id.clone(),
                listing_id: None,
                connected_account_ref: event.account_id.clone(),
                charge_type: ConnectChargeMode::Unconfigured,
                payment_intent_ref: event.provider_ref.clone(),
                charge_ref: None,
                transfer_ref: None,
                payout_attribution: PayoutAttribution::Unknown,
                currency: *currency,
                gross_captured_minor: event.amount_minor.max(0),
                transferred_minor: 0,
                paid_out_minor: 0,
                balance_transaction_ids: Vec::new(),
                adjustments: Vec::new(),
                dispute_id: None,
                dispute_deadline_utc: event.dispute_deadline_utc,
                owner: "unassigned".to_string(),
                next_action: "reconcile_out_of_order_adjustment".to_string(),
                updated_at_utc: now,
            })?,
        };

        let (adj_kind, adj_status) = match event.kind {
            BreakwaterWebhookKind::RefundSucceeded => {
                (CaseAdjustmentKind::Refund, CaseAdjustmentStatus::Succeeded)
            }
            BreakwaterWebhookKind::TransferReversalSucceeded => (
                CaseAdjustmentKind::TransferReversal,
                CaseAdjustmentStatus::Succeeded,
            ),
            BreakwaterWebhookKind::TransferReversalFailed => (
                CaseAdjustmentKind::TransferReversal,
                CaseAdjustmentStatus::Failed,
            ),
            BreakwaterWebhookKind::DisputeOpened => (
                CaseAdjustmentKind::DisputeOpened,
                CaseAdjustmentStatus::Pending,
            ),
            BreakwaterWebhookKind::DisputeWon => (
                CaseAdjustmentKind::DisputeWon,
                CaseAdjustmentStatus::Succeeded,
            ),
            BreakwaterWebhookKind::DisputeLost => (
                CaseAdjustmentKind::DisputeLost,
                CaseAdjustmentStatus::Succeeded,
            ),
            _ => unreachable!(),
        };
        let adj_id = event
            .adjustment_id
            .clone()
            .unwrap_or_else(|| format!("adj_{}", event.event_id));
        let (_, dup_adj) = self.breakwater.append_case_adjustment(
            &case.case_id,
            CaseAdjustmentRecord {
                adjustment_id: adj_id,
                kind: adj_kind,
                status: adj_status,
                amount_minor: event.amount_minor.max(0),
                currency: *currency,
                provider_ref: Some(event.provider_ref.clone()),
                dispute_deadline_utc: event.dispute_deadline_utc,
                occurred_at: now,
                notes: format!("webhook:{:?}", event.kind),
            },
        )?;
        if event.fee_minor > 0 && !dup_adj {
            let _ = self.breakwater.append_case_adjustment(
                &case.case_id,
                CaseAdjustmentRecord {
                    adjustment_id: format!("fee_{}", event.event_id),
                    kind: CaseAdjustmentKind::PlatformFee,
                    status: CaseAdjustmentStatus::Succeeded,
                    amount_minor: event.fee_minor,
                    currency: *currency,
                    provider_ref: Some(event.provider_ref.clone()),
                    dispute_deadline_utc: None,
                    occurred_at: now,
                    notes: "provider_fee".to_string(),
                },
            );
        }
        if matches!(
            event.kind,
            BreakwaterWebhookKind::DisputeOpened
                | BreakwaterWebhookKind::DisputeLost
                | BreakwaterWebhookKind::TransferReversalFailed
        ) {
            if let Some(ref oid) = event.order_id {
                self.ops.revoke_order_entitlements(
                    &event.tenant_id,
                    oid,
                    None,
                    &format!("breakwater_{:?}:{}", event.kind, event.event_id),
                );
            }
            let freeze_reason = format!("webhook_one_strike_{:?}:{}", event.kind, event.event_id);
            let _ = self.tenants.set_tenant_status(
                &event.tenant_id,
                crate::domain::tenant::TenantStatus::Quarantined,
                Some(freeze_reason.clone()),
            );
            let _ = self.execute_scope_suspension(
                crate::domain::breakwater::SuspensionScope::Seller(event.tenant_id.clone()),
                "system:breakwater_webhook",
                &freeze_reason,
            );
            let _ = self.breakwater.record_alert(BreakwaterAlert {
                alert_id: format!("alt_{}", Uuid::new_v4().simple()),
                severity: "critical".to_string(),
                code: format!("{:?}", event.kind).to_ascii_lowercase(),
                tenant_id: Some(event.tenant_id.clone()),
                message: format!(
                    "1-strike freeze triggered by {:?} on '{}' ({} {}) deadline={:?}",
                    event.kind,
                    event.provider_ref,
                    event.amount_minor,
                    currency.as_str(),
                    event.dispute_deadline_utc
                ),
                occurred_at: now,
            });
        }
        Ok(BreakwaterWebhookOutcome {
            ok: true,
            duplicate: dup_adj,
            matched_order_id: event.order_id.clone(),
            late_after_suspension: false,
            unmatched_payment_recorded: false,
            effect: format!("adjustment_{:?}_linked", event.kind),
        })
    }
}
