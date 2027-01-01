// [LAYER: CORE]
//! Atomic Multi-Tenant Checkout, Line-Item Refund, and Signed HMAC Webhook Reconciliation
//! methods for `CommerceKernel` (kept cleanly modular under Tier-1 line budget).

use std::collections::BTreeMap;

use chrono::Utc;
use uuid::Uuid;

use crate::core::commerce_breakwater_admission::CheckoutLiveContext;
use crate::core::commerce_kernel::{CheckoutInput, CheckoutOutcome, CommerceKernel};
use crate::core::work_coordinator::{BeginWorkDecision, EndpointWorkClaim};
use crate::domain::cart::{CartLine, CartStatus};
use crate::domain::catalog::{resolve_offer, OfferContext};
use crate::domain::checkout::CheckoutPriority;
use crate::domain::error::CommerceError;
use crate::domain::inventory::SkuKey;
use crate::domain::ledger::{build_order_capture_legs_split, StoreCreditTxKind};
use crate::domain::money::{compute_channel_platform_fee_minor, Money, MARKETPLACE_FEE_BPS};
use crate::domain::order::{price_order_lines, PricedLineInput};
use crate::domain::payment::{
    PaymentRail, PaymentRoutingContext, PaymentSettlementRequest, PaymentSettlementResult,
    PaymentStatus,
};
use crate::domain::promotion::{evaluate_promotions, Promotion};
use crate::domain::tenant::{enforce_tenant_active, Tenant};
use crate::domain::workload::{SideEffectClass, WorkloadLane};
use crate::plumbing::crypto::{canonical_email_identity, fnv1a_64_delimited, sha256_hex};

#[derive(Debug, Clone, Copy, Default)]
pub struct SplitTenderOptions {
    pub apply_store_credit: bool,
    pub max_store_credit_minor: Option<i64>,
}

struct CheckoutExecCtx<'a> {
    tenant: &'a Tenant,
    owner_scope: &'a str,
    customer_id: Option<String>,
    segment: Option<String>,
    split_tender: SplitTenderOptions,
    live_ctx: CheckoutLiveContext,
    claim: &'a EndpointWorkClaim,
}

struct SettlePaymentCtx<'a> {
    tenant: &'a Tenant,
    owner_scope: &'a str,
    order_id: &'a str,
    effective_rail: PaymentRail,
    total_minor: i64,
    currency: &'a crate::domain::money::CurrencyCode,
    input: &'a CheckoutInput,
    split_tender: SplitTenderOptions,
    hold_ids: &'a [String],
    routing: PaymentRoutingContext,
    simulate_pre_dispatch_crash: bool,
    simulate_provider_decline: bool,
}

struct ResolvedCheckoutLines {
    priced_inputs: Vec<PricedLineInput>,
    stock_requests: Vec<(SkuKey, i64)>,
    promo_lines: Vec<CartLine>,
    products_versions: BTreeMap<String, u64>,
    raw_subtotal: i64,
}

impl CommerceKernel {
    /// Executes an atomic, fair-admitted, fenced-idempotent multi-tenant checkout.
    pub async fn checkout(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        customer_id: Option<String>,
        segment: Option<String>,
        input: CheckoutInput,
    ) -> Result<CheckoutOutcome, CommerceError> {
        self.checkout_with_split_tender(
            tenant_id,
            owner_scope,
            customer_id,
            segment,
            input,
            SplitTenderOptions::default(),
        )
        .await
    }

    /// Executes checkout with optional split-tender Store Credit + Gateway settlement.
    pub async fn checkout_with_split_tender(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        customer_id: Option<String>,
        segment: Option<String>,
        input: CheckoutInput,
        split_tender: SplitTenderOptions,
    ) -> Result<CheckoutOutcome, CommerceError> {
        self.checkout_with_live_context(
            tenant_id,
            owner_scope,
            customer_id,
            segment,
            input,
            split_tender,
            CheckoutLiveContext::default(),
        )
        .await
    }

    /// Executes checkout with explicit Breakwater execution mode & abuse-telemetry context.
    #[allow(clippy::too_many_arguments)]
    pub async fn checkout_with_live_context(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        customer_id: Option<String>,
        segment: Option<String>,
        input: CheckoutInput,
        split_tender: SplitTenderOptions,
        live_ctx: CheckoutLiveContext,
    ) -> Result<CheckoutOutcome, CommerceError> {
        if input.idempotency_key.trim().is_empty() {
            return Err(CommerceError::BadRequest(
                "idempotency_key is required for checkout".to_string(),
            ));
        }

        if let Some(existing) =
            self.orders
                .find_by_idempotency(tenant_id, owner_scope, &input.idempotency_key)
        {
            return Ok(CheckoutOutcome {
                ambiguous: existing.payment_status == PaymentStatus::Ambiguous,
                order: existing,
                replayed: true,
                hold_ids: Vec::new(),
                tracking_token: None,
            });
        }

        let tenant = self.tenants.get_tenant(tenant_id)?;
        enforce_tenant_active(&tenant)?;

        let priority = if let Some(ref pi_id) = input.payment_intent_id {
            if self
                .orders
                .get_payment_intent(tenant_id, pi_id)
                .is_some_and(|pi| {
                    pi.owner_scope == owner_scope
                        && pi.order_id.is_none()
                        && pi.status == PaymentStatus::Authorized
                })
            {
                CheckoutPriority::ExpressSettling
            } else {
                CheckoutPriority::Standard
            }
        } else {
            CheckoutPriority::Standard
        };

        let sample_hash = fnv1a_64_delimited(
            b':',
            &[
                tenant_id.as_bytes(),
                owner_scope.as_bytes(),
                input.idempotency_key.as_bytes(),
            ],
        );
        self.containment.read().enforce_checkout(
            tenant_id,
            priority == CheckoutPriority::ExpressSettling,
            sample_hash,
        )?;

        // Lock-free O(1) Variant-Aware Sold-Out Preflight BEFORE acquiring Checkout permits.
        if priority == CheckoutPriority::Standard {
            self.preflight_cart_stock(tenant_id, owner_scope, Some(&input.warehouse_id))?;
        }

        // Acquire priority fair checkout admission BEFORE the Checkout lane bulkhead.
        let admission_permit =
            self.admission
                .acquire(tenant_id, priority)
                .await
                .map_err(|rej| CommerceError::Overloaded {
                    retry_after_secs: rej.retry_after_secs,
                    message: rej.message,
                })?;
        let lane_permit = self
            .isolation
            .acquire(WorkloadLane::Checkout, tenant_id)
            .await
            .map_err(|rej| CommerceError::Overloaded {
                retry_after_secs: rej.retry_after_secs,
                message: rej.message,
            })?;

        let work_key = format!(
            "checkout:{tenant_id}:{owner_scope}:{}",
            input.idempotency_key.trim()
        );
        let claim = match self.work_coordinator.begin(
            WorkloadLane::Checkout,
            tenant_id,
            &work_key,
            SideEffectClass::ExternalMutating,
        ) {
            BeginWorkDecision::Claimed(c) => c,
            BeginWorkDecision::Replay(receipt) => {
                if let Ok(mut out) = serde_json::from_str::<CheckoutOutcome>(&receipt.body_json) {
                    out.replayed = true;
                    return Ok(out);
                }
                return Err(CommerceError::Internal(
                    "corrupt verified checkout receipt".to_string(),
                ));
            }
            BeginWorkDecision::UncertainNeedsReconcile(unc) => {
                return Err(CommerceError::Conflict(format!(
                    "prior checkout '{}' ended with uncertain payment status ({}); reconcile via webhook before retrying",
                    unc.work_key, unc.reason
                )));
            }
        };

        let result = self.execute_checkout_inner(
            CheckoutExecCtx {
                tenant: &tenant,
                owner_scope,
                customer_id,
                segment,
                split_tender,
                live_ctx,
                claim: &claim,
            },
            input,
        );

        match result {
            Ok(outcome) => {
                lane_permit.mark_success();
                if !outcome.ambiguous {
                    admission_permit.mark_settled_ok();
                    if let Ok(json) = serde_json::to_string(&outcome) {
                        self.work_coordinator.commit_verified(&claim, 201, json);
                    }
                }
                Ok(outcome)
            }
            Err(err) => {
                lane_permit.record_commerce_error(&err);
                self.work_coordinator.abort_claim(&claim, &err.to_string());
                Err(err)
            }
        }
    }

    fn resolve_checkout_lines(
        &self,
        tenant_id: &str,
        cart: &crate::domain::cart::Cart,
        input: &CheckoutInput,
        segment: Option<&str>,
    ) -> Result<ResolvedCheckoutLines, CommerceError> {
        let mut priced_inputs = Vec::with_capacity(cart.items.len());
        let mut stock_requests = Vec::new();
        let mut promo_lines = Vec::with_capacity(cart.items.len());
        let mut products_versions = BTreeMap::new();
        let mut raw_subtotal = 0i64;

        for (idx, line) in cart.items.iter().enumerate() {
            let product = self.catalog.get_product(tenant_id, &line.product_id)?;
            products_versions.insert(product.product_id.clone(), product.version);
            let offer = resolve_offer(
                &product,
                &OfferContext {
                    storefront_id: input.storefront_id.clone(),
                    market: input.market.clone(),
                    currency: cart.currency,
                    customer_segment: segment.map(ToString::to_string),
                    variant_id: line.variant_id.clone(),
                    quantity: line.quantity,
                },
            )?;
            raw_subtotal =
                raw_subtotal.saturating_add(offer.unit_price.minor.saturating_mul(line.quantity));

            if offer.track_inventory {
                stock_requests.push((
                    SkuKey::new(
                        tenant_id,
                        &offer.product_id,
                        offer.variant_id.clone(),
                        &input.warehouse_id,
                    ),
                    line.quantity,
                ));
            }
            promo_lines.push(CartLine {
                product_id: offer.product_id.clone(),
                variant_id: offer.variant_id.clone(),
                sku: offer.sku.clone(),
                title: offer.title.clone(),
                unit_price_minor: offer.unit_price.minor,
                quantity: line.quantity,
                tax_class: offer.tax_class,
                is_digital: offer.is_digital,
                offer_fingerprint: offer.offer_key.clone(),
            });
            priced_inputs.push(PricedLineInput {
                line_id: format!("ln_{}", idx + 1),
                product_id: offer.product_id,
                variant_id: offer.variant_id,
                sku: offer.sku,
                title: offer.title,
                quantity: line.quantity,
                unit_price_minor: offer.unit_price.minor,
                tax_class: offer.tax_class,
                is_digital: offer.is_digital,
                offer_fingerprint: offer.offer_key,
            });
        }
        Ok(ResolvedCheckoutLines {
            priced_inputs,
            stock_requests,
            promo_lines,
            products_versions,
            raw_subtotal,
        })
    }

    fn evaluate_checkout_promos(
        &self,
        tenant_id: &str,
        codes: &[String],
        promo_customer_key: &str,
        promo_lines: &[CartLine],
        raw_subtotal: i64,
        currency: &crate::domain::money::CurrencyCode,
    ) -> Result<crate::domain::promotion::PromotionEvaluation, CommerceError> {
        let mut loaded = Vec::with_capacity(codes.len());
        for code in codes {
            let p = self
                .promotions
                .get_by_code(tenant_id, code)
                .ok_or_else(|| {
                    CommerceError::BadRequest(format!("unknown promotion code '{code}'"))
                })?;
            let used = self
                .promotions
                .customer_usage_count(tenant_id, code, promo_customer_key);
            loaded.push((p, used));
        }
        let promo_refs: Vec<(&Promotion, u32)> = loaded.iter().map(|(p, u)| (p, *u)).collect();
        evaluate_promotions(&promo_refs, promo_lines, raw_subtotal, currency, Utc::now())
    }

    fn settle_checkout_payment(
        &self,
        ctx: SettlePaymentCtx<'_>,
    ) -> Result<(PaymentSettlementResult, i64), CommerceError> {
        let SettlePaymentCtx {
            tenant,
            owner_scope,
            order_id,
            effective_rail,
            total_minor,
            currency,
            input,
            split_tender,
            hold_ids,
            routing,
            simulate_pre_dispatch_crash,
            simulate_provider_decline,
        } = ctx;
        if effective_rail == PaymentRail::StoreCredit {
            if let Err(err) = self.ledger.record_store_credit_tx(
                &tenant.tenant_id,
                owner_scope,
                *currency,
                StoreCreditTxKind::Redeem,
                -total_minor,
                order_id,
                format!("checkout_store_credit:{order_id}"),
                false, // Order capture journal debits StoreCreditLiability once!
            ) {
                let _ = self.inventory.release_holds(hold_ids, "system:rollback");
                return Err(err);
            }
            return Ok((
                PaymentSettlementResult {
                    provider_ref: format!("sc_{order_id}"),
                    status: PaymentStatus::Captured,
                    settled_minor: total_minor,
                    fee_minor: 0,
                },
                total_minor,
            ));
        }

        let sc_applied = if split_tender.apply_store_credit && total_minor > 0 {
            let avail = self
                .ledger
                .get_store_credit_balance(&tenant.tenant_id, owner_scope, currency)
                .max(0);
            let cap = split_tender
                .max_store_credit_minor
                .map(|c| c.max(0))
                .unwrap_or(total_minor);
            avail.min(cap).min(total_minor)
        } else {
            0
        };

        if sc_applied > 0 {
            if let Err(err) = self.ledger.record_store_credit_tx(
                &tenant.tenant_id,
                owner_scope,
                *currency,
                StoreCreditTxKind::Redeem,
                -sc_applied,
                order_id,
                format!("checkout_store_credit:{order_id}"),
                false,
            ) {
                let _ = self.inventory.release_holds(hold_ids, "system:rollback");
                return Err(err);
            }
        }

        let gateway_due = total_minor.saturating_sub(sc_applied);
        if gateway_due == 0 && sc_applied > 0 {
            return Ok((
                PaymentSettlementResult {
                    provider_ref: format!("sc_{order_id}"),
                    status: PaymentStatus::Captured,
                    settled_minor: 0,
                    fee_minor: 0,
                },
                sc_applied,
            ));
        }

        let Some(gw) = self.gateways.get(&effective_rail) else {
            self.rollback_holds_and_credit(
                &tenant.tenant_id,
                owner_scope,
                currency,
                order_id,
                hold_ids,
                sc_applied,
                "system:rollback",
            );
            return Err(CommerceError::PaymentProvider(format!(
                "rail {effective_rail:?} unavailable"
            )));
        };
        if simulate_pre_dispatch_crash {
            self.rollback_holds_and_credit(
                &tenant.tenant_id,
                owner_scope,
                currency,
                order_id,
                hold_ids,
                sc_applied,
                "system:pre_dispatch_crash",
            );
            return Err(CommerceError::Internal(
                "simulated_crash_before_provider_dispatch".to_string(),
            ));
        }
        if simulate_provider_decline {
            self.rollback_holds_and_credit(
                &tenant.tenant_id,
                owner_scope,
                currency,
                order_id,
                hold_ids,
                sc_applied,
                "system:provider_decline",
            );
            return Err(CommerceError::PaymentProvider(
                "provider_declined_card_terminal".to_string(),
            ));
        }

        let res = gw
            .settle(&PaymentSettlementRequest {
                tenant_id: tenant.tenant_id.clone(),
                order_id: order_id.to_string(),
                owner_scope: owner_scope.to_string(),
                rail: effective_rail,
                amount: Money::new(gateway_due, *currency),
                idempotency_key: input.idempotency_key.clone(),
                existing_intent_id: input.payment_intent_id.clone(),
                simulate_timeout: input.simulate_payment_timeout,
                routing,
            })
            .inspect_err(|_| {
                self.rollback_holds_and_credit(
                    &tenant.tenant_id,
                    owner_scope,
                    currency,
                    order_id,
                    hold_ids,
                    sc_applied,
                    "system:rollback",
                );
            })?;
        Ok((res, sc_applied))
    }

    fn execute_checkout_inner(
        &self,
        ctx: CheckoutExecCtx<'_>,
        input: CheckoutInput,
    ) -> Result<CheckoutOutcome, CommerceError> {
        let CheckoutExecCtx {
            tenant,
            owner_scope,
            customer_id,
            segment,
            split_tender,
            live_ctx,
            claim,
        } = ctx;
        // Serialize concurrent checkouts for the same buyer (preventing double-cart checkout
        // & store-credit races) and, when promo codes are present, serialize per-tenant promo
        // evaluation + consumption in deterministic stripe order (zero-alloc stack stripe locking).
        let buyer_parts: [&[u8]; 3] = [
            b"checkout_buyer",
            tenant.tenant_id.as_bytes(),
            owner_scope.as_bytes(),
        ];
        let promo_parts: [&[u8]; 2] = [b"checkout_promo", tenant.tenant_id.as_bytes()];
        let mut need_promo_lock = !input.promo_codes.is_empty()
            || self
                .carts
                .get_cart(&tenant.tenant_id, owner_scope)
                .is_some_and(|c| !c.promo_codes.is_empty());
        let mut _single_guard = None;
        let mut _pair_guards = None;
        if need_promo_lock {
            _pair_guards = Some(self.money_locks.lock_pair_parts(&buyer_parts, &promo_parts));
        } else {
            _single_guard = Some(self.money_locks.lock_parts(&buyer_parts));
        }

        let mut cart = self
            .carts
            .get_cart(&tenant.tenant_id, owner_scope)
            .ok_or_else(|| CommerceError::BadRequest("cart is empty or not found".to_string()))?;
        if !need_promo_lock && !cart.promo_codes.is_empty() {
            drop(_single_guard.take());
            need_promo_lock = true;
            _pair_guards = Some(self.money_locks.lock_pair_parts(&buyer_parts, &promo_parts));
            cart = self
                .carts
                .get_cart(&tenant.tenant_id, owner_scope)
                .ok_or_else(|| {
                    CommerceError::BadRequest("cart is empty or not found".to_string())
                })?;
        }
        let _ = need_promo_lock;
        if cart.items.is_empty() {
            return Err(CommerceError::BadRequest(
                "cannot checkout an empty cart".to_string(),
            ));
        }

        if let Some(ref pi_id) = input.payment_intent_id {
            if let Some(pi) = self.orders.get_payment_intent(&tenant.tenant_id, pi_id) {
                if pi.owner_scope != owner_scope {
                    return Err(CommerceError::Forbidden(
                        "payment_intent belongs to a different buyer scope".to_string(),
                    ));
                }
                if pi.order_id.is_some()
                    || !matches!(
                        pi.status,
                        PaymentStatus::Created | PaymentStatus::Authorized
                    )
                {
                    return Err(CommerceError::Conflict(format!(
                        "payment_intent '{}' is already settled or terminal ({:?}); replay denied",
                        pi.intent_id, pi.status
                    )));
                }
            }
        }

        let ResolvedCheckoutLines {
            priced_inputs,
            stock_requests,
            promo_lines,
            products_versions,
            raw_subtotal,
        } = self.resolve_checkout_lines(&tenant.tenant_id, &cart, &input, segment.as_deref())?;

        let mut codes: Vec<String> = if input.promo_codes.is_empty() {
            cart.promo_codes.clone()
        } else {
            input.promo_codes.clone()
        };
        codes.sort();
        codes.dedup();
        let canonical_email = input
            .customer_email
            .as_deref()
            .map(canonical_email_identity)
            .filter(|s| !s.is_empty());
        let promo_customer_key = canonical_email
            .clone()
            .unwrap_or_else(|| owner_scope.to_string());
        let promo_eval = self.evaluate_checkout_promos(
            &tenant.tenant_id,
            &codes,
            &promo_customer_key,
            &promo_lines,
            raw_subtotal,
            &cart.currency,
        )?;

        let effective_shipping = if promo_eval.free_shipping || cart.is_digital_only() {
            0
        } else {
            input.shipping_minor.max(0)
        };
        let country = input
            .shipping_address
            .as_ref()
            .map(|a| a.country.as_str())
            .unwrap_or(&input.market);
        let region = input
            .shipping_address
            .as_ref()
            .and_then(|a| a.region.as_deref());
        let pricing_inputs_snapshot = priced_inputs.clone();
        let pricing = price_order_lines(
            priced_inputs,
            promo_eval.total_discount_minor,
            effective_shipping,
            &tenant.tax_policy(),
            country,
            region,
        )?;

        let effective_rail = if pricing.total_minor == 0 {
            PaymentRail::FreeOrder
        } else {
            input.payment_rail
        };
        let order_id = format!("ord_{}", Uuid::new_v4().simple());
        let live_grant = self.prepare_live_checkout_grant(
            tenant,
            owner_scope,
            customer_id.as_deref(),
            canonical_email.as_deref(),
            effective_rail,
            pricing.total_minor,
            &cart.currency,
            &pricing_inputs_snapshot,
            &products_versions,
            &input,
            &live_ctx,
        )?;

        let holds = self.inventory.reserve_batch(
            &tenant.tenant_id,
            owner_scope,
            Some(order_id.clone()),
            &stock_requests,
            600,
            owner_scope,
        )?;
        let hold_ids: Vec<String> = holds.iter().map(|h| h.hold_id.clone()).collect();
        let routing = live_grant
            .as_ref()
            .map(|g| g.routing.clone())
            .unwrap_or_default();
        let (settlement, store_credit_applied_minor) =
            match self.settle_checkout_payment(SettlePaymentCtx {
                tenant,
                owner_scope,
                order_id: &order_id,
                effective_rail,
                total_minor: pricing.total_minor,
                currency: &cart.currency,
                input: &input,
                split_tender,
                hold_ids: &hold_ids,
                routing,
                simulate_pre_dispatch_crash: live_ctx.simulate_pre_dispatch_crash,
                simulate_provider_decline: live_ctx.simulate_provider_decline,
            }) {
                Ok(v) => v,
                Err(err) => {
                    if let Some(ref grant) = live_grant {
                        self.handle_live_checkout_failure(
                            grant,
                            &tenant.tenant_id,
                            owner_scope,
                            customer_id,
                            canonical_email,
                            pricing_inputs_snapshot
                                .first()
                                .map(|l| l.product_id.clone()),
                            pricing.total_minor,
                            &live_ctx,
                            &err,
                        );
                    }
                    return Err(err);
                }
            };

        if let Some(ref grant) = live_grant {
            self.finalize_live_checkout_settlement(
                grant,
                &tenant.tenant_id,
                pricing_inputs_snapshot
                    .first()
                    .map(|l| l.product_id.clone()),
                cart.currency,
                &settlement,
            );
        }

        if let Some(ref pi_id) = input.payment_intent_id {
            if let Some(mut pi) = self.orders.get_payment_intent(&tenant.tenant_id, pi_id) {
                pi.order_id = Some(order_id.clone());
                pi.status = settlement.status;
                pi.updated_at = Utc::now();
                let _ = self.orders.save_payment_intent(pi);
            }
        }

        let tracking_token = format!("trk_{}", Uuid::new_v4().simple());
        let tracking_token_hash = sha256_hex(tracking_token.as_bytes());
        let is_ambiguous = settlement.status == PaymentStatus::Ambiguous;
        let sales_channel = input.sales_channel;
        let currency = cart.currency;
        let order = Self::build_order_record(
            order_id.clone(),
            tenant.tenant_id.clone(),
            customer_id,
            owner_scope.to_string(),
            canonical_email,
            currency,
            pricing,
            store_credit_applied_minor,
            codes.clone(),
            effective_rail,
            settlement.status,
            settlement.provider_ref,
            tracking_token_hash,
            input,
        );

        if is_ambiguous {
            let inserted = self.orders.insert_order(order)?;
            self.active_holds_by_order
                .lock()
                .insert(order_id.clone(), hold_ids.clone());
            self.work_coordinator
                .mark_uncertain(claim, "payment_gateway_timeout_ambiguous");
            let _ = self.open_system_exception(
                &tenant.tenant_id,
                Some(order_id),
                crate::domain::fulfillment::ExceptionKind::PaymentAmbiguous,
                "high",
                "payment gateway timed out; awaiting signed webhook reconciliation".to_string(),
            );
            return Ok(CheckoutOutcome {
                order: inserted,
                replayed: false,
                ambiguous: true,
                hold_ids,
                tracking_token: Some(tracking_token),
            });
        }

        if let Err(err) = self
            .inventory
            .commit_holds(&hold_ids, &order_id, owner_scope)
        {
            let _ = self
                .inventory
                .release_holds(&hold_ids, "system:commit_fail");
            return Err(err);
        }
        if !codes.is_empty() {
            let _ = self
                .promotions
                .consume_codes(&tenant.tenant_id, &codes, &promo_customer_key);
        }
        let inserted = self.orders.insert_order(order)?;
        self.grant_digital_entitlements_for_order(&inserted);
        let base_platform_fee = compute_channel_platform_fee_minor(
            inserted.subtotal_minor,
            inserted.discount_minor,
            inserted.shipping_minor,
            sales_channel,
            tenant.platform_fee_bps,
            MARKETPLACE_FEE_BPS,
        );
        let live_risk_split = if live_grant.is_some() {
            Some(self.compute_live_risk_split_for_order(
                &inserted,
                base_platform_fee,
                sales_channel,
            )?)
        } else {
            None
        };
        let platform_fee = live_risk_split
            .map(|s| s.effective_platform_fee_minor)
            .unwrap_or(base_platform_fee);
        self.emit_commerce_event(
            &inserted.tenant_id,
            crate::domain::fulfillment::CommerceEventKind::OrderConfirmed,
            &inserted.order_id,
            serde_json::json!({
                "order_id": inserted.order_id,
                "total_minor": inserted.total_minor,
                "currency": inserted.currency.as_str(),
                "platform_fee_minor": platform_fee,
                "offsite_discovery_fee_minor": live_risk_split.map(|s| s.offsite_discovery_fee_minor).unwrap_or(0),
                "auto_relist_fee_minor": live_risk_split.map(|s| s.auto_relist_fee_minor).unwrap_or(0),
                "rolling_reserve_hold_minor": live_risk_split.map(|s| s.rolling_reserve_hold_minor).unwrap_or(0),
                "payout_hold_days": live_risk_split.map(|s| s.payout_hold_days).unwrap_or(0),
            }),
        );
        let legs = build_order_capture_legs_split(
            inserted.total_minor,
            inserted.store_credit_applied_minor,
            inserted.subtotal_minor,
            inserted.discount_minor,
            inserted.tax_minor,
            inserted.shipping_minor,
            platform_fee,
        );
        if !legs.is_empty() {
            self.ledger.append_entry(
                &tenant.tenant_id,
                &order_id,
                currency,
                format!("order_capture:{order_id}"),
                legs,
            )?;
        }

        let mut converted = cart;
        converted.status = CartStatus::Converted;
        converted.items.clear();
        converted.promo_codes.clear();
        let _ = self.carts.save_cart(converted, None);

        Ok(CheckoutOutcome {
            order: inserted,
            replayed: false,
            ambiguous: false,
            hold_ids,
            tracking_token: Some(tracking_token),
        })
    }
}
