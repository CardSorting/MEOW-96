// [LAYER: CORE]
//! Extracted Idempotent Refunds & Multi-Provider HMAC Payment Webhook Reconciliation
//! keeping every core module within Tier-1 Small & Sharp bounds (`<= 800` lines).

use chrono::Utc;
use uuid::Uuid;

use crate::core::commerce_kernel::{CheckoutOutcome, CommerceKernel, RefundInput};
use crate::domain::error::CommerceError;
use crate::domain::inventory::SkuKey;
use crate::domain::ledger::{
    build_order_capture_legs_split, build_order_refund_legs, build_order_refund_legs_split,
    StoreCreditTxKind,
};
use crate::domain::money::{
    compute_channel_platform_fee_minor, Money, SalesChannel, MARKETPLACE_FEE_BPS,
};
use crate::domain::order::{
    compute_line_refund_minor, FulfillmentStatus, Order, OrderStatus, RefundRecord,
};
use crate::domain::payment::{
    PaymentRail, PaymentRefundRequest, PaymentStatus, PaymentWebhookEvent,
};
use crate::domain::tenant::{authorize, Permission, Principal};
use crate::plumbing::crypto::{
    constant_time_eq, verify_adyen_hmac_signature, verify_nowpayments_ipn_signature,
    verify_stripe_signature,
};

/// Cryptographic signature verification scheme for multi-provider payment webhooks.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WebhookSignatureScheme {
    Meow96Sha256,
    StripeV1,
    NowPaymentsSha512,
    AdyenB64Sha256,
}

impl CommerceKernel {
    /// Executes an idempotent, zero-over-refund line-item or order refund with optional restock
    /// and balanced double-entry ledger contra entries.
    pub fn refund_order(
        &self,
        principal: &Principal,
        tenant_id: &str,
        order_id: &str,
        input: RefundInput,
    ) -> Result<Order, CommerceError> {
        authorize(principal, tenant_id, Permission::RefundsWrite)?;
        if input.idempotency_key.trim().is_empty() {
            return Err(CommerceError::BadRequest(
                "refund idempotency_key is required".to_string(),
            ));
        }

        // Per-order mutex closes concurrent double-refund TOCTOU races BEFORE dispatching
        // irreversible money movement to external gateways (e.g. Stripe POST /v1/refunds).
        let refund_lock_key = format!("refund:{tenant_id}:{order_id}");
        let _refund_guard = self.money_locks.lock_key(&refund_lock_key);
        self.refund_order_locked(principal, tenant_id, order_id, input)
    }

    /// Internal refund execution assuming the caller already holds `money_locks` for
    /// `refund:{tenant_id}:{order_id}` (prevents same-stripe self-deadlocks from `process_return`).
    pub(crate) fn refund_order_locked(
        &self,
        principal: &Principal,
        tenant_id: &str,
        order_id: &str,
        input: RefundInput,
    ) -> Result<Order, CommerceError> {
        authorize(principal, tenant_id, Permission::RefundsWrite)?;
        if input.idempotency_key.trim().is_empty() {
            return Err(CommerceError::BadRequest(
                "refund idempotency_key is required".to_string(),
            ));
        }

        let mut order = self.orders.get_order(tenant_id, order_id)?;
        if order
            .refunds
            .iter()
            .any(|r| r.idempotency_key == input.idempotency_key)
        {
            return Ok(order);
        }
        if !matches!(
            order.payment_status,
            PaymentStatus::Captured | PaymentStatus::PartiallyRefunded
        ) {
            return Err(CommerceError::Conflict(format!(
                "order '{}' payment status {:?} is not refundable",
                order_id, order.payment_status
            )));
        }

        let expected_ver = order.version;
        let (refund_minor, restock_skus) =
            compute_refund_amount_and_restock(tenant_id, &mut order, &input)?;

        let to_credit = input.to_store_credit || order.payment_rail == PaymentRail::StoreCredit;
        // Anti-laundering split-tender guard: NEVER refund more cash to the payment gateway
        // than was actually collected on that gateway; return any store-credit portion to store credit.
        let (gateway_refund_minor, credit_refund_minor) = if to_credit {
            (0, refund_minor)
        } else {
            let gw_part = refund_minor.min(order.remaining_gateway_refundable_minor());
            (gw_part, refund_minor.saturating_sub(gw_part))
        };
        let gw_ref = if gateway_refund_minor > 0 {
            let gw = self.gateways.get(&order.payment_rail).ok_or_else(|| {
                CommerceError::PaymentProvider(format!("rail {:?} missing", order.payment_rail))
            })?;
            Some(
                gw.refund(&PaymentRefundRequest {
                    tenant_id: tenant_id.to_string(),
                    order_id: order_id.to_string(),
                    provider_ref: order
                        .payment_intent_id
                        .clone()
                        .unwrap_or_else(|| order_id.to_string()),
                    amount: Money::new(gateway_refund_minor, order.currency),
                    idempotency_key: input.idempotency_key.clone(),
                    reason: input.reason.clone(),
                })?,
            )
        } else {
            None
        };
        let credit_ref = if credit_refund_minor > 0 {
            let entry = self.ledger.record_store_credit_tx(
                tenant_id,
                &order.owner_scope,
                order.currency,
                StoreCreditTxKind::RefundCredit,
                credit_refund_minor,
                &format!("refund:{order_id}"),
                format!("order_refund_credit:{order_id}"),
                false, // Refund double-entry journal below credits StoreCreditLiability once!
            )?;
            Some(entry.entry_id)
        } else {
            None
        };
        let provider_ref = gw_ref
            .or(credit_ref)
            .unwrap_or_else(|| format!("void_{order_id}"));

        if !restock_skus.is_empty() {
            self.inventory
                .restock_items(&restock_skus, order_id, &principal.user_id)?;
        }

        order.gateway_refunded_minor = order
            .gateway_refunded_minor
            .saturating_add(gateway_refund_minor);
        order.refunded_minor = order.refunded_minor.saturating_add(refund_minor);
        let fully_refunded = order.remaining_refundable_minor() == 0;
        let next_pay_status = if fully_refunded {
            PaymentStatus::Refunded
        } else {
            PaymentStatus::PartiallyRefunded
        };
        order.payment_status.validate_transition(next_pay_status)?;
        order.payment_status = next_pay_status;
        order.status = if fully_refunded {
            OrderStatus::Refunded
        } else {
            OrderStatus::PartiallyRefunded
        };
        order.refunds.push(RefundRecord {
            refund_id: format!("ref_{}", Uuid::new_v4().simple()),
            idempotency_key: input.idempotency_key,
            amount_minor: refund_minor,
            reason: input.reason,
            restock: input.restock,
            provider_ref,
            created_at: Utc::now(),
        });

        let updated = self.orders.update_order(order, expected_ver)?;
        let refunded_pids: Option<Vec<String>> = if fully_refunded {
            None
        } else if !input.lines.is_empty() {
            let pids: Vec<String> = input
                .lines
                .iter()
                .filter_map(|rl| {
                    updated
                        .items
                        .iter()
                        .find(|l| l.line_id == rl.line_id && l.is_digital)
                        .map(|l| l.product_id.clone())
                })
                .collect();
            if pids.is_empty() {
                None
            } else {
                Some(pids)
            }
        } else {
            None
        };
        if fully_refunded || refunded_pids.is_some() {
            self.ops.revoke_order_entitlements(
                tenant_id,
                order_id,
                refunded_pids.as_deref(),
                "refund_succeeded",
            );
        }
        let refund_legs = build_order_refund_legs_split(gateway_refund_minor, credit_refund_minor);
        if !refund_legs.is_empty() {
            self.ledger.append_entry(
                tenant_id,
                order_id,
                updated.currency,
                format!("order_refund:{order_id}"),
                refund_legs,
            )?;
        }
        self.emit_commerce_event(
            tenant_id,
            crate::domain::fulfillment::CommerceEventKind::OrderRefunded,
            order_id,
            serde_json::json!({
                "order_id": order_id,
                "refund_minor": refund_minor,
                "total_refunded_minor": updated.refunded_minor,
            }),
        );
        Ok(updated)
    }

    /// Ingests an HMAC-verified payment webhook (auto-detecting Stripe `t=,v1=` vs MEOW96 SHA-256).
    pub fn ingest_payment_webhook(
        &self,
        raw_payload: &[u8],
        signature_header: &str,
    ) -> Result<(Order, bool), CommerceError> {
        let trimmed = signature_header.trim();
        let scheme = if trimmed.contains("t=") && trimmed.contains("v1=") {
            WebhookSignatureScheme::StripeV1
        } else {
            WebhookSignatureScheme::Meow96Sha256
        };
        self.ingest_payment_webhook_with_scheme(raw_payload, signature_header, scheme, None)
    }

    /// Ingests a payment webhook under an explicit provider cryptographic scheme (`Stripe`,
    /// `NOWPayments HMAC-SHA512`, `Adyen Base64 HMAC-SHA256`, or `MEOW96 HMAC-SHA256`) with
    /// optional cross-tenant metadata pinning and bounded deduplication.
    pub fn ingest_payment_webhook_with_scheme(
        &self,
        raw_payload: &[u8],
        signature_header: &str,
        scheme: WebhookSignatureScheme,
        expected_tenant_id: Option<&str>,
    ) -> Result<(Order, bool), CommerceError> {
        let event: PaymentWebhookEvent = serde_json::from_slice(raw_payload)
            .map_err(|e| CommerceError::BadRequest(format!("invalid webhook json: {e}")))?;
        if event.amount_minor < 0 {
            return Err(CommerceError::BadRequest(
                "webhook amount_minor cannot be negative".to_string(),
            ));
        }
        if let Some(expected) = expected_tenant_id {
            if event.tenant_id != expected {
                return Err(CommerceError::CrossTenantViolation {
                    expected: expected.to_string(),
                    actual: event.tenant_id,
                });
            }
        }
        let tenant = self.tenants.get_tenant(&event.tenant_id)?;
        verify_webhook_signature_bytes(
            tenant.webhook_secret.as_bytes(),
            raw_payload,
            signature_header,
            event.timestamp_secs,
            scheme,
        )?;

        // Phase 3: Persist raw webhook event BEFORE processing/acknowledgment.
        let bw_log_key = format!("pay:{}:{}", event.tenant_id, event.event_id);
        let (_, bw_dup) = self.breakwater.persist_raw_webhook_event(
            crate::domain::breakwater::DurableWebhookLogRecord {
                event_id: bw_log_key.clone(),
                provider: format!("{:?}", event.rail).to_ascii_lowercase(),
                tenant_id: Some(event.tenant_id.clone()),
                account_id: None,
                event_type: format!("{:?}", event.target_status),
                payload_sha256: crate::plumbing::crypto::sha256_hex(raw_payload),
                raw_payload_json: String::from_utf8_lossy(raw_payload).to_string(),
                received_at: Utc::now(),
                processed: false,
                effect_summary: None,
            },
        )?;

        // Per-order mutex serializes payment webhook reconciliation against concurrent
        // buyer self-cancel, merchant refund, and fulfillment mutations.
        let order_lock_key = format!("refund:{}:{}", event.tenant_id, event.order_id);
        let _order_guard = self.money_locks.lock_key(&order_lock_key);

        let order = match self.orders.get_order(&event.tenant_id, &event.order_id) {
            Ok(o) => o,
            Err(CommerceError::NotFound(_)) if event.target_status == PaymentStatus::Captured => {
                if !bw_dup {
                    let curr = crate::domain::money::CurrencyCode::parse(&event.currency)
                        .unwrap_or(tenant.default_currency);
                    let _ = self.breakwater.record_unmatched_payment(
                        crate::domain::breakwater::UnmatchedPaymentRecord {
                            record_id: format!("unm_{}", Uuid::new_v4().simple()),
                            provider_event_id: event.event_id.clone(),
                            tenant_id: Some(event.tenant_id.clone()),
                            account_id: None,
                            provider_ref: event.provider_ref.clone(),
                            amount_minor: event.amount_minor,
                            currency: curr,
                            observed_at: Utc::now(),
                            notes: "payment_webhook_without_local_order".to_string(),
                        },
                    );
                }
                return Err(CommerceError::NotFound(format!(
                    "order '{}' not found; recorded as unmatched external payment",
                    event.order_id
                )));
            }
            Err(e) => return Err(e),
        };
        if bw_dup
            || !self
                .orders
                .claim_webhook_event(&format!("{}:{}", event.tenant_id, event.event_id))
        {
            return Ok((order, true));
        }

        let expected_ver = order.version;
        let mut updated = order;
        updated
            .payment_status
            .validate_transition(event.target_status)?;

        let hold_ids = self
            .active_holds_by_order
            .lock()
            .remove(&updated.order_id)
            .unwrap_or_default();

        let outcome = match event.target_status {
            PaymentStatus::Captured if updated.payment_status != PaymentStatus::Captured => {
                let res_opt = self
                    .breakwater
                    .find_reservation_by_intent(&event.provider_ref)
                    .ok()
                    .flatten();
                let is_live_res = res_opt.is_some();
                let pol = self.breakwater.get_policy().unwrap_or_default();
                let auth = self
                    .breakwater
                    .get_merchant_auth(&event.tenant_id)
                    .ok()
                    .flatten();
                let stopped = is_live_res
                    && (pol.global_suspended
                        || !pol.global_live_payments_enabled
                        || auth.as_ref().is_some_and(|a| a.suspended || a.quarantined));
                if stopped {
                    let curr = crate::domain::money::CurrencyCode::parse(&event.currency)
                        .unwrap_or(updated.currency);
                    let _ = self.breakwater.record_late_settlement_after_stop(
                        res_opt.as_ref().map(|r| r.operation_key.as_str()),
                        &event.tenant_id,
                        event.amount_minor,
                        curr,
                        &event.provider_ref,
                    );
                    if !hold_ids.is_empty() {
                        let _ = self
                            .inventory
                            .release_holds(&hold_ids, "system:late_settlement_hold");
                    }
                    updated.payment_status = PaymentStatus::Captured;
                    updated.status = OrderStatus::Confirmed;
                    updated.fulfillment_status = FulfillmentStatus::SuspendedHold;
                    let saved = self.orders.update_order(updated, expected_ver)?;
                    let _ = self.open_system_exception(
                        &saved.tenant_id,
                        Some(saved.order_id.clone()),
                        crate::domain::fulfillment::ExceptionKind::FraudHold,
                        "critical",
                        format!(
                            "late settlement '{}' arrived after suspension; fulfillment suspended",
                            event.provider_ref
                        ),
                    );
                    Ok((saved, false))
                } else {
                    if let Some(ref res) = res_opt {
                        let _ = self.breakwater.convert_reservation_to_captured(
                            &res.operation_key,
                            event.amount_minor,
                            &event.provider_ref,
                        );
                    }
                    self.finalize_captured_webhook_order(
                        &tenant,
                        updated,
                        expected_ver,
                        &hold_ids,
                        is_live_res,
                    )
                }
            }
            PaymentStatus::Failed | PaymentStatus::Voided => {
                if let Ok(Some(res)) = self
                    .breakwater
                    .find_reservation_by_intent(&event.provider_ref)
                {
                    let _ = self.breakwater.release_reservation_confirmed_terminal(
                        &res.operation_key,
                        &event.provider_ref,
                        "webhook_terminal_failure",
                    );
                }
                if !hold_ids.is_empty() {
                    let _ = self
                        .inventory
                        .release_holds(&hold_ids, "system:webhook_failed");
                }
                if updated.store_credit_applied_minor > 0 {
                    let _ = self.ledger.record_store_credit_tx(
                        &updated.tenant_id,
                        &updated.owner_scope,
                        updated.currency,
                        StoreCreditTxKind::RefundCredit,
                        updated.store_credit_applied_minor,
                        &updated.order_id,
                        format!("webhook_failed_credit_restore:{}", updated.order_id),
                        false,
                    );
                }
                updated.payment_status = event.target_status;
                updated.status = OrderStatus::Cancelled;
                updated.fulfillment_status = FulfillmentStatus::Cancelled;
                let saved = self.orders.update_order(updated, expected_ver)?;
                Ok((saved, false))
            }
            _ => Ok((updated, false)),
        };
        if outcome.is_ok() {
            let _ = self
                .breakwater
                .mark_webhook_event_processed(&bw_log_key, "reconciled");
        }
        outcome
    }

    fn finalize_captured_webhook_order(
        &self,
        tenant: &crate::domain::tenant::Tenant,
        mut updated: Order,
        expected_ver: u64,
        hold_ids: &[String],
        is_live_res: bool,
    ) -> Result<(Order, bool), CommerceError> {
        if !hold_ids.is_empty() {
            self.inventory
                .commit_holds(hold_ids, &updated.order_id, "system:webhook")?;
        }
        updated.payment_status = PaymentStatus::Captured;
        updated.status = OrderStatus::Confirmed;
        let saved = self.orders.update_order(updated, expected_ver)?;
        if !saved.promo_codes.is_empty() {
            let promo_key = saved
                .customer_email_canonical
                .as_deref()
                .unwrap_or(&saved.owner_scope);
            let _ = self
                .promotions
                .consume_codes(&saved.tenant_id, &saved.promo_codes, promo_key);
        }
        self.grant_digital_entitlements_for_order(&saved);
        self.emit_commerce_event(
            &saved.tenant_id,
            crate::domain::fulfillment::CommerceEventKind::OrderConfirmed,
            &saved.order_id,
            serde_json::json!({
                "order_id": saved.order_id,
                "total_minor": saved.total_minor,
                "source": "webhook_reconcile",
            }),
        );

        let base_platform_fee = compute_channel_platform_fee_minor(
            saved.subtotal_minor,
            saved.discount_minor,
            saved.shipping_minor,
            SalesChannel::DirectStorefront,
            tenant.platform_fee_bps,
            MARKETPLACE_FEE_BPS,
        );
        let platform_fee = if is_live_res {
            self.compute_live_risk_split_for_order(
                &saved,
                base_platform_fee,
                SalesChannel::DirectStorefront,
            )
            .map(|s| s.effective_platform_fee_minor)
            .unwrap_or(base_platform_fee)
        } else {
            base_platform_fee
        };
        let effective_sc = if saved.store_credit_applied_minor > 0 {
            saved.store_credit_applied_minor
        } else if saved.payment_rail == PaymentRail::StoreCredit {
            saved.total_minor
        } else {
            0
        };
        let legs = build_order_capture_legs_split(
            saved.total_minor,
            effective_sc,
            saved.subtotal_minor,
            saved.discount_minor,
            saved.tax_minor,
            saved.shipping_minor,
            platform_fee,
        );
        if !legs.is_empty() {
            self.ledger.append_entry(
                &saved.tenant_id,
                &saved.order_id,
                saved.currency,
                format!("webhook_reconcile_capture:{}", saved.order_id),
                legs,
            )?;
        }
        let work_key = format!(
            "checkout:{}:{}:{}",
            saved.tenant_id, saved.owner_scope, saved.idempotency_key
        );
        let reconciled_outcome = CheckoutOutcome {
            order: saved.clone(),
            replayed: false,
            ambiguous: false,
            hold_ids: Vec::new(),
            tracking_token: None,
        };
        if let Ok(json) = serde_json::to_string(&reconciled_outcome) {
            self.work_coordinator
                .reconcile_uncertain(&work_key, 200, json);
        }
        Ok((saved, false))
    }

    /// Records a payment chargeback/dispute: opens a `ChargebackDispute` operational exception
    /// and immediately revokes active digital entitlements for the disputed order.
    pub fn record_order_dispute(
        &self,
        principal: &Principal,
        tenant_id: &str,
        order_id: &str,
        dispute_id: &str,
        amount_minor: i64,
        reason: &str,
    ) -> Result<crate::domain::fulfillment::OperationalException, CommerceError> {
        authorize(principal, tenant_id, Permission::RefundsWrite)?;
        if self.default_execution_mode == crate::domain::breakwater::PaymentExecutionMode::Live
            && principal.role != crate::domain::tenant::TenantRole::PlatformAdmin
        {
            return Err(CommerceError::Forbidden(
                "live chargeback dispute recording requires PlatformAdmin role".to_string(),
            ));
        }
        let order = self.orders.get_order(tenant_id, order_id)?;
        if amount_minor <= 0 || amount_minor > order.total_minor {
            return Err(CommerceError::BadRequest(format!(
                "dispute amount {amount_minor} must be between 1 and order total {}",
                order.total_minor
            )));
        }
        self.ops.revoke_order_entitlements(
            tenant_id,
            order_id,
            None,
            &format!("chargeback_dispute:{dispute_id}"),
        );
        // Iron Citadel 1-Strike Freeze: in Live mode, ANY recorded chargeback dispute
        // immediately quarantines the seller and suspends live payments & withdrawals.
        if self.default_execution_mode == crate::domain::breakwater::PaymentExecutionMode::Live {
            let freeze_reason = format!("one_strike_order_dispute:{dispute_id}:{reason}");
            let _ = self.tenants.set_tenant_status(
                tenant_id,
                crate::domain::tenant::TenantStatus::Quarantined,
                Some(freeze_reason.clone()),
            );
            let _ = self.execute_scope_suspension(
                crate::domain::breakwater::SuspensionScope::Seller(tenant_id.to_string()),
                &principal.user_id,
                &freeze_reason,
            );
        }
        self.emit_commerce_event(
            tenant_id,
            crate::domain::fulfillment::CommerceEventKind::OrderDisputed,
            order_id,
            serde_json::json!({
                "order_id": order_id,
                "dispute_id": dispute_id,
                "amount_minor": amount_minor,
                "reason": reason,
            }),
        );
        self.open_system_exception(
            tenant_id,
            Some(order_id.to_string()),
            crate::domain::fulfillment::ExceptionKind::ChargebackDispute,
            "critical",
            format!("dispute '{dispute_id}' ({amount_minor} minor): {reason}"),
        )
    }

    /// Resolves an open chargeback dispute (`won=true` closes without loss; `won=false` posts
    /// balanced double-entry contra-revenue loss legs and updates order refund totals).
    pub fn resolve_order_dispute(
        &self,
        principal: &Principal,
        tenant_id: &str,
        order_id: &str,
        won: bool,
        loss_amount_minor: Option<i64>,
        note: String,
    ) -> Result<Order, CommerceError> {
        authorize(principal, tenant_id, Permission::RefundsWrite)?;
        if self.default_execution_mode == crate::domain::breakwater::PaymentExecutionMode::Live
            && principal.role != crate::domain::tenant::TenantRole::PlatformAdmin
        {
            return Err(CommerceError::Forbidden(
                "live chargeback dispute resolution requires PlatformAdmin role; sellers may not self-resolve disputes"
                    .to_string(),
            ));
        }
        let mut order = self.orders.get_order(tenant_id, order_id)?;
        let open_disputes: Vec<_> = self
            .ops
            .list_exceptions(tenant_id, true, 500)
            .into_iter()
            .filter(|e| {
                e.kind == crate::domain::fulfillment::ExceptionKind::ChargebackDispute
                    && e.order_id.as_deref() == Some(order_id)
            })
            .collect();
        for exc in open_disputes {
            let _ = self.ops.resolve_exception(
                tenant_id,
                &exc.exception_id,
                &principal.user_id,
                format!("dispute_{}: {note}", if won { "won" } else { "lost" }),
            );
        }
        if !won {
            let expected_ver = order.version;
            let amt = loss_amount_minor
                .unwrap_or_else(|| order.remaining_refundable_minor())
                .clamp(0, order.remaining_refundable_minor());
            if amt > 0 {
                order.refunded_minor = order.refunded_minor.saturating_add(amt);
                let fully_lost = order.remaining_refundable_minor() == 0;
                order.payment_status = if fully_lost {
                    PaymentStatus::Refunded
                } else {
                    PaymentStatus::PartiallyRefunded
                };
                order.status = if fully_lost {
                    OrderStatus::Refunded
                } else {
                    OrderStatus::PartiallyRefunded
                };
                let saved = self.orders.update_order(order, expected_ver)?;
                let legs = build_order_refund_legs(amt, false);
                if !legs.is_empty() {
                    self.ledger.append_entry(
                        tenant_id,
                        order_id,
                        saved.currency,
                        format!("chargeback_loss:{order_id}"),
                        legs,
                    )?;
                }
                return Ok(saved);
            }
        }
        Ok(order)
    }

    #[allow(clippy::too_many_arguments)]
    pub(crate) fn rollback_holds_and_credit(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        currency: &crate::domain::money::CurrencyCode,
        order_id: &str,
        hold_ids: &[String],
        sc_applied: i64,
        actor: &str,
    ) {
        let _ = self.inventory.release_holds(hold_ids, actor);
        if sc_applied > 0 {
            let _ = self.ledger.record_store_credit_tx(
                tenant_id,
                owner_scope,
                *currency,
                crate::domain::ledger::StoreCreditTxKind::Reversal,
                sc_applied,
                order_id,
                format!("checkout_store_credit_rollback:{order_id}"),
                false,
            );
        }
    }
}

fn compute_refund_amount_and_restock(
    tenant_id: &str,
    order: &mut Order,
    input: &RefundInput,
) -> Result<(i64, Vec<(SkuKey, i64)>), CommerceError> {
    let mut restock_skus: Vec<(SkuKey, i64)> = Vec::new();
    let refund_minor = if !input.lines.is_empty() {
        let mut sum = 0i64;
        for req_line in &input.lines {
            let line = order
                .items
                .iter_mut()
                .find(|l| l.line_id == req_line.line_id)
                .ok_or_else(|| {
                    CommerceError::NotFound(format!("order line '{}' not found", req_line.line_id))
                })?;
            let amt = compute_line_refund_minor(line, req_line.quantity)?;
            line.refunded_qty = line.refunded_qty.saturating_add(req_line.quantity);
            line.refunded_minor = line.refunded_minor.saturating_add(amt);
            sum = sum.saturating_add(amt);
            if input.restock && !line.is_digital {
                restock_skus.push((
                    SkuKey::new(
                        tenant_id,
                        &line.product_id,
                        line.variant_id.clone(),
                        &order.warehouse_id,
                    ),
                    req_line.quantity,
                ));
            }
        }
        sum
    } else {
        let requested = input
            .amount_minor
            .unwrap_or_else(|| order.remaining_refundable_minor());
        if requested <= 0 || requested > order.remaining_refundable_minor() {
            return Err(CommerceError::Conflict(format!(
                "refund amount {} exceeds remaining refundable {}",
                requested,
                order.remaining_refundable_minor()
            )));
        }
        requested
    };

    if refund_minor <= 0 || refund_minor > order.remaining_refundable_minor() {
        return Err(CommerceError::Conflict(format!(
            "refund amount {refund_minor} exceeds remaining refundable {}",
            order.remaining_refundable_minor()
        )));
    }
    Ok((refund_minor, restock_skus))
}

pub(crate) fn verify_webhook_signature_bytes(
    secret: &[u8],
    raw_payload: &[u8],
    signature_header: &str,
    timestamp_secs: i64,
    scheme: WebhookSignatureScheme,
) -> Result<(), CommerceError> {
    let now_secs = Utc::now().timestamp();
    let trimmed_sig = signature_header.trim();
    match scheme {
        WebhookSignatureScheme::StripeV1 => {
            verify_stripe_signature(secret, trimmed_sig, raw_payload, now_secs, 300)
                .map(|_| ())
                .map_err(|reason| CommerceError::Unauthorized(reason.to_string()))
        }
        WebhookSignatureScheme::NowPaymentsSha512 => {
            if now_secs.abs_diff(timestamp_secs) > 300 {
                return Err(CommerceError::Unauthorized(
                    "NOWPayments webhook timestamp outside 300s replay window".to_string(),
                ));
            }
            verify_nowpayments_ipn_signature(secret, raw_payload, trimmed_sig)
                .map_err(|reason| CommerceError::Unauthorized(reason.to_string()))
        }
        WebhookSignatureScheme::AdyenB64Sha256 => {
            if now_secs.abs_diff(timestamp_secs) > 300 {
                return Err(CommerceError::Unauthorized(
                    "Adyen webhook timestamp outside 300s replay window".to_string(),
                ));
            }
            verify_adyen_hmac_signature(secret, raw_payload, trimmed_sig)
                .map_err(|reason| CommerceError::Unauthorized(reason.to_string()))
        }
        WebhookSignatureScheme::Meow96Sha256 => {
            if now_secs.abs_diff(timestamp_secs) > 300 {
                return Err(CommerceError::Unauthorized(
                    "webhook timestamp outside 300s replay window".to_string(),
                ));
            }
            let mut ts_buf = [0u8; 21];
            let ts_bytes = crate::plumbing::crypto::fmt_i64_stack(timestamp_secs, &mut ts_buf);
            let digest =
                crate::plumbing::crypto::hmac_sha256_slices(secret, &[ts_bytes, b".", raw_payload]);
            let expected_sig = crate::plumbing::crypto::encode_hex_32(&digest);
            if !constant_time_eq(&expected_sig, trimmed_sig.as_bytes()) {
                return Err(CommerceError::Unauthorized(
                    "invalid webhook HMAC-SHA256 signature".to_string(),
                ));
            }
            Ok(())
        }
    }
}
