// [LAYER: CORE]
//! Project Breakwater Live Admission Gate, Server-Derived Intent Creation,
//! Stale Grant Re-Verification, and Live Checkout Settlement Accounting (`<= 800` lines).

use std::collections::BTreeMap;

use chrono::Utc;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::core::commerce_kernel::{CheckoutInput, CommerceKernel};
use crate::domain::breakwater::{
    compute_listing_fingerprint, AttemptOutcome, BreakwaterAlert, ConnectChargeMode,
    ExposureReservation, FraudAction, PaymentAttemptRecord, PaymentExecutionMode,
    PaymentIncidentCase, PayoutAttribution, ReservationStatus, ReserveExposureOutcome,
    ReserveExposureRequest, SuspensionScope,
};
use crate::domain::cart::Cart;
use crate::domain::catalog::{resolve_offer, OfferContext};
use crate::domain::error::CommerceError;
use crate::domain::fulfillment::ExceptionKind;
use crate::domain::money::CurrencyCode;
use crate::domain::order::{
    price_order_lines, ComputedOrderPricing, FulfillmentStatus, Order, OrderStatus, PricedLineInput,
};
use crate::domain::payment::{
    PaymentIntentRecord, PaymentRail, PaymentRoutingContext, PaymentSettlementResult, PaymentStatus,
};
use crate::domain::tenant::{enforce_tenant_active, Tenant, TenantStatus};
use crate::plumbing::crypto::{canonical_email_identity, sha256_hex};

pub(crate) type DerivedCartPricing = (Vec<PricedLineInput>, BTreeMap<String, u64>, i64);

/// Optional execution mode, buyer network/session signals & fault-injection context for checkout/intents.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct CheckoutLiveContext {
    #[serde(default)]
    pub execution_mode: Option<PaymentExecutionMode>,
    #[serde(default)]
    pub session_id: Option<String>,
    #[serde(default)]
    pub client_ip: Option<String>,
    #[serde(default)]
    pub payment_method_fingerprint: Option<String>,
    #[serde(default)]
    pub simulate_pre_dispatch_crash: bool,
    #[serde(default)]
    pub simulate_provider_decline: bool,
}

impl CheckoutLiveContext {
    /// Resolves authoritative execution mode. A server configured in `Live` mode can NEVER
    /// be downgraded to `TestSandbox` by an untrusted caller-supplied override.
    pub fn effective_mode(&self, default_mode: PaymentExecutionMode) -> PaymentExecutionMode {
        match default_mode {
            PaymentExecutionMode::Live => PaymentExecutionMode::Live,
            PaymentExecutionMode::TestSandbox => self.execution_mode.unwrap_or(default_mode),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct LiveAdmissionGrant {
    pub reservation: ExposureReservation,
    pub routing: PaymentRoutingContext,
    pub idempotent_replay: bool,
}

/// Deterministic cart listing fingerprint combining sorted approved `(product_id, version, price, currency)`.
pub(crate) fn build_cart_listing_fingerprint(
    tenant_id: &str,
    priced_inputs: &[PricedLineInput],
    products_versions: &BTreeMap<String, u64>,
    currency: &CurrencyCode,
) -> String {
    let mut parts: Vec<String> = priced_inputs
        .iter()
        .map(|l| {
            let ver = products_versions.get(&l.product_id).copied().unwrap_or(0);
            compute_listing_fingerprint(tenant_id, &l.product_id, ver, l.unit_price_minor, currency)
        })
        .collect();
    parts.sort();
    sha256_hex(parts.join("|").as_bytes())
}

impl CommerceKernel {
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn build_order_record(
        order_id: String,
        tenant_id: String,
        customer_id: Option<String>,
        owner_scope: String,
        canonical_email: Option<String>,
        currency: CurrencyCode,
        pricing: ComputedOrderPricing,
        store_credit_applied_minor: i64,
        codes: Vec<String>,
        effective_rail: PaymentRail,
        payment_status: PaymentStatus,
        provider_ref: String,
        tracking_token_hash: String,
        input: CheckoutInput,
    ) -> Order {
        let now = Utc::now();
        let status = if payment_status == PaymentStatus::Captured {
            OrderStatus::Confirmed
        } else {
            OrderStatus::Pending
        };
        Order {
            order_id,
            tenant_id,
            customer_id,
            owner_scope,
            customer_email_canonical: canonical_email,
            warehouse_id: input.warehouse_id,
            currency,
            items: pricing.lines,
            promo_codes: codes,
            subtotal_minor: pricing.subtotal_minor,
            discount_minor: pricing.discount_minor,
            tax_minor: pricing.tax_minor,
            shipping_minor: pricing.shipping_minor,
            total_minor: pricing.total_minor,
            store_credit_applied_minor,
            gateway_refunded_minor: 0,
            refunded_minor: 0,
            payment_rail: effective_rail,
            payment_status,
            payment_intent_id: Some(provider_ref),
            idempotency_key: input.idempotency_key,
            tracking_token_hash,
            shipping_address: input.shipping_address,
            status,
            fulfillment_status: FulfillmentStatus::Pending,
            refunds: Vec::new(),
            version: 1,
            created_at: now,
            updated_at: now,
        }
    }

    /// Creates a payment intent with explicit Breakwater execution mode and abuse context.
    /// In Live mode, derives authoritative amount/currency from server cart & catalog records.
    #[allow(clippy::too_many_arguments)]
    pub fn create_payment_intent_with_context(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        buyer_user_id: Option<&str>,
        buyer_email: Option<&str>,
        rail: PaymentRail,
        amount_minor: i64,
        currency: &CurrencyCode,
        idempotency_key: &str,
        live_ctx: CheckoutLiveContext,
    ) -> Result<PaymentIntentRecord, CommerceError> {
        let tenant = self.tenants.get_tenant(tenant_id)?;
        enforce_tenant_active(&tenant)?;
        let gw = self
            .gateways
            .get(&rail)
            .ok_or_else(|| CommerceError::PaymentProvider(format!("rail {rail:?} unavailable")))?;
        let is_live = !matches!(rail, PaymentRail::FreeOrder | PaymentRail::StoreCredit)
            && (live_ctx.effective_mode(self.default_execution_mode) == PaymentExecutionMode::Live
                || gw.is_external_provider());

        if is_live {
            let cart = self.carts.get_cart(tenant_id, owner_scope).ok_or_else(|| {
                CommerceError::BadRequest(
                    "live payment intent requires a server-side cart with approved listings"
                        .to_string(),
                )
            })?;
            if cart.items.is_empty() {
                return Err(CommerceError::BadRequest(
                    "cannot create live payment intent for empty cart".to_string(),
                ));
            }
            let (priced_inputs, versions, server_total_minor) =
                self.derive_server_cart_pricing(&tenant, &cart, "web", "US", None)?;
            if &cart.currency != currency {
                return Err(CommerceError::CurrencyMismatch {
                    expected: cart.currency.as_str().to_string(),
                    actual: currency.as_str().to_string(),
                });
            }
            if amount_minor > 0 && amount_minor != server_total_minor {
                return Err(CommerceError::Conflict(format!(
                    "client amount {amount_minor} mismatches server-derived cart total {server_total_minor}"
                )));
            }
            let canonical_email = buyer_email
                .map(canonical_email_identity)
                .filter(|s| !s.is_empty());
            let op_key = format!(
                "intent:{tenant_id}:{owner_scope}:{}",
                idempotency_key.trim()
            );
            let grant = self.enforce_live_payment_admission(
                tenant_id,
                owner_scope,
                buyer_user_id,
                canonical_email.as_deref(),
                &op_key,
                &op_key,
                idempotency_key,
                server_total_minor,
                &cart.currency,
                &priced_inputs,
                &versions,
                &live_ctx,
            )?;
            let cart_hash = sha256_hex(
                format!("{}:{}:{}", cart.cart_id, cart.version, server_total_minor).as_bytes(),
            );
            let rec = gw
                .create_intent_routed(
                    tenant_id,
                    owner_scope,
                    server_total_minor,
                    &cart.currency,
                    idempotency_key,
                    &cart_hash,
                    grant.routing,
                )
                .inspect_err(|err| {
                    let _ = self.breakwater.release_reservation_confirmed_terminal(
                        &op_key,
                        "intent_create_failed",
                        &err.to_string(),
                    );
                })?;
            let _ = self
                .breakwater
                .mark_reservation_dispatched(&op_key, &rec.intent_id);
            self.orders.save_payment_intent(rec.clone())?;
            return Ok(rec);
        }

        let cart_hash = self
            .carts
            .get_cart(tenant_id, owner_scope)
            .map(|c| {
                sha256_hex(format!("{}:{}:{}", c.cart_id, c.version, c.subtotal_minor).as_bytes())
            })
            .unwrap_or_else(|| "direct".to_string());
        let rec = gw.create_intent(
            tenant_id,
            owner_scope,
            amount_minor,
            currency,
            idempotency_key,
            &cart_hash,
        )?;
        self.orders.save_payment_intent(rec.clone())?;
        Ok(rec)
    }

    pub(crate) fn derive_server_cart_pricing(
        &self,
        tenant: &Tenant,
        cart: &Cart,
        storefront_id: &str,
        market: &str,
        segment: Option<&str>,
    ) -> Result<DerivedCartPricing, CommerceError> {
        let mut priced_inputs = Vec::with_capacity(cart.items.len());
        let mut versions = BTreeMap::new();
        for (idx, line) in cart.items.iter().enumerate() {
            let product = self
                .catalog
                .get_product(&tenant.tenant_id, &line.product_id)?;
            versions.insert(product.product_id.clone(), product.version);
            let offer = resolve_offer(
                &product,
                &OfferContext {
                    storefront_id: storefront_id.to_string(),
                    market: market.to_string(),
                    currency: cart.currency,
                    customer_segment: segment.map(ToString::to_string),
                    variant_id: line.variant_id.clone(),
                    quantity: line.quantity,
                },
            )?;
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
        let pricing = price_order_lines(
            priced_inputs.clone(),
            0,
            0,
            &tenant.tax_policy(),
            market,
            None,
        )?;
        Ok((priced_inputs, versions, pricing.total_minor))
    }

    /// Resolves & enforces live Breakwater admission or stale-grant verification for checkout.
    #[allow(clippy::too_many_arguments)]
    pub(crate) fn prepare_live_checkout_grant(
        &self,
        tenant: &Tenant,
        owner_scope: &str,
        customer_id: Option<&str>,
        canonical_email: Option<&str>,
        effective_rail: PaymentRail,
        total_minor: i64,
        currency: &CurrencyCode,
        priced_inputs: &[PricedLineInput],
        products_versions: &BTreeMap<String, u64>,
        input: &CheckoutInput,
        live_ctx: &CheckoutLiveContext,
    ) -> Result<Option<LiveAdmissionGrant>, CommerceError> {
        let gw_is_external = self
            .gateways
            .get(&effective_rail)
            .is_some_and(|g| g.is_external_provider());
        let is_live = !matches!(
            effective_rail,
            PaymentRail::FreeOrder | PaymentRail::StoreCredit
        ) && (live_ctx.effective_mode(self.default_execution_mode)
            == PaymentExecutionMode::Live
            || gw_is_external);
        if !is_live {
            return Ok(None);
        }

        let listing_fp = build_cart_listing_fingerprint(
            &tenant.tenant_id,
            priced_inputs,
            products_versions,
            currency,
        );
        if let Some(ref pi_id) = input.payment_intent_id {
            let intent = self
                .orders
                .get_payment_intent(&tenant.tenant_id, pi_id)
                .ok_or_else(|| {
                    CommerceError::Forbidden(format!(
                        "payment_intent '{pi_id}' not found for live verification"
                    ))
                })?;
            return Ok(Some(self.reverify_existing_live_intent(
                &tenant.tenant_id,
                owner_scope,
                &intent,
                total_minor,
                currency,
                &listing_fp,
            )?));
        }

        let op_key = format!(
            "chk:{}:{}:{}",
            tenant.tenant_id,
            owner_scope,
            input.idempotency_key.trim()
        );
        Ok(Some(self.enforce_live_payment_admission(
            &tenant.tenant_id,
            owner_scope,
            customer_id,
            canonical_email,
            &op_key,
            &op_key,
            &input.idempotency_key,
            total_minor,
            currency,
            priced_inputs,
            products_versions,
            live_ctx,
        )?))
    }

    #[allow(clippy::too_many_arguments)]
    pub(crate) fn handle_live_checkout_failure(
        &self,
        grant: &LiveAdmissionGrant,
        tenant_id: &str,
        owner_scope: &str,
        customer_id: Option<String>,
        canonical_email: Option<String>,
        listing_id: Option<String>,
        total_minor: i64,
        live_ctx: &CheckoutLiveContext,
        err: &CommerceError,
    ) {
        if live_ctx.simulate_pre_dispatch_crash {
            return;
        }
        let _ = self
            .breakwater
            .record_attempt_outcome(PaymentAttemptRecord {
                attempt_id: format!("dec_{}", Uuid::new_v4().simple()),
                tenant_id: tenant_id.to_string(),
                linked_group_id: grant.reservation.linked_group_id.clone(),
                listing_id,
                owner_scope: owner_scope.to_string(),
                buyer_user_id: customer_id,
                buyer_email_canonical: canonical_email,
                session_id: live_ctx.session_id.clone(),
                client_ip_hash: live_ctx
                    .client_ip
                    .as_deref()
                    .map(|ip| sha256_hex(ip.as_bytes())),
                payment_method_fingerprint: live_ctx.payment_method_fingerprint.clone(),
                amount_minor: total_minor,
                outcome: AttemptOutcome::Declined,
                occurred_at: Utc::now(),
            });
        if matches!(
            grant.reservation.status,
            ReservationStatus::Reserved | ReservationStatus::Dispatched
        ) {
            let _ = self.breakwater.release_reservation_confirmed_terminal(
                &grant.reservation.operation_key,
                "provider_rejected_terminal",
                &err.to_string(),
            );
        }
    }

    pub(crate) fn finalize_live_checkout_settlement(
        &self,
        grant: &LiveAdmissionGrant,
        tenant_id: &str,
        listing_id: Option<String>,
        currency: CurrencyCode,
        settlement: &PaymentSettlementResult,
    ) {
        if settlement.status == PaymentStatus::Ambiguous {
            let _ = self.breakwater.mark_reservation_unknown(
                &grant.reservation.operation_key,
                Some(&settlement.provider_ref),
                "provider_timeout_ambiguous",
            );
        } else if settlement.status == PaymentStatus::Captured {
            let _ = self.breakwater.convert_reservation_to_captured(
                &grant.reservation.operation_key,
                settlement.settled_minor,
                &settlement.provider_ref,
            );
            self.record_live_capture_case(
                tenant_id,
                listing_id,
                grant.routing.destination_account_id.clone(),
                grant.routing.charge_mode,
                &settlement.provider_ref,
                settlement.settled_minor,
                currency,
            );
        } else {
            let _ = self.breakwater.mark_reservation_dispatched(
                &grant.reservation.operation_key,
                &settlement.provider_ref,
            );
        }
    }

    #[allow(clippy::too_many_arguments)]
    pub(crate) fn enforce_live_payment_admission(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        buyer_user_id: Option<&str>,
        buyer_email_canonical: Option<&str>,
        order_or_ref_id: &str,
        operation_key: &str,
        provider_idempotency_key: &str,
        amount_minor: i64,
        currency: &CurrencyCode,
        priced_inputs: &[PricedLineInput],
        products_versions: &BTreeMap<String, u64>,
        live_ctx: &CheckoutLiveContext,
    ) -> Result<LiveAdmissionGrant, CommerceError> {
        if !self.breakwater.is_available() {
            return Err(CommerceError::Overloaded {
                retry_after_secs: 30,
                message: "breakwater risk/exposure store unavailable; live admissions halted"
                    .to_string(),
            });
        }

        let auth = self.breakwater.get_merchant_auth(tenant_id)?;
        let bp = self.ops.get_billing_profile(tenant_id);
        let now = Utc::now();

        let ip_hash = live_ctx
            .client_ip
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|ip| sha256_hex(ip.as_bytes()));
        let attempt = PaymentAttemptRecord {
            attempt_id: format!("att_{}", Uuid::new_v4().simple()),
            tenant_id: tenant_id.to_string(),
            linked_group_id: auth.as_ref().and_then(|a| a.linked_group_id.clone()),
            listing_id: priced_inputs.first().map(|l| l.product_id.clone()),
            owner_scope: owner_scope.to_string(),
            buyer_user_id: buyer_user_id.map(ToString::to_string),
            buyer_email_canonical: buyer_email_canonical.map(ToString::to_string),
            session_id: live_ctx.session_id.clone(),
            client_ip_hash: ip_hash,
            payment_method_fingerprint: live_ctx.payment_method_fingerprint.clone(),
            amount_minor,
            outcome: AttemptOutcome::Allowed,
            occurred_at: now,
        };
        let shared_seller_ips = self
            .breakwater
            .list_other_merchant_ip_hashes(tenant_id)
            .unwrap_or_default();
        let fraud_eval = self
            .breakwater
            .record_and_evaluate_attempt(attempt, &shared_seller_ips)?;
        match fraud_eval.action {
            FraudAction::QuarantineAndStop => {
                let why = format!("breakwater_fraud_signal:{}", fraud_eval.signals.join(","));
                let _ = self.tenants.set_tenant_status(
                    tenant_id,
                    TenantStatus::Quarantined,
                    Some(why.clone()),
                );
                let _ = self.execute_scope_suspension(
                    SuspensionScope::Seller(tenant_id.to_string()),
                    "system:breakwater_fraud",
                    &why,
                );
                let _ = self.open_system_exception(
                    tenant_id,
                    Some(order_or_ref_id.to_string()),
                    ExceptionKind::FraudHold,
                    "critical",
                    why.clone(),
                );
                return Err(CommerceError::TenantQuarantined {
                    tenant_id: tenant_id.to_string(),
                    reason: why,
                });
            }
            FraudAction::BlockAttempt => {
                return Err(CommerceError::RateLimited {
                    retry_after_secs: 60,
                    message: format!(
                        "payment attempt velocity limit triggered: {}",
                        fraud_eval.signals.join(", ")
                    ),
                });
            }
            FraudAction::ManualReview => {
                let _ = self.breakwater.record_alert(BreakwaterAlert {
                    alert_id: format!("alt_{}", Uuid::new_v4().simple()),
                    severity: "medium".to_string(),
                    code: "fraud_review_signal".to_string(),
                    tenant_id: Some(tenant_id.to_string()),
                    message: format!(
                        "attempt routed to review telemetry (not banned): {}",
                        fraud_eval.signals.join(", ")
                    ),
                    occurred_at: now,
                });
            }
            FraudAction::Allow => {}
        }

        let Some(ref merchant_auth) = auth else {
            return Err(CommerceError::Forbidden(format!(
                "seller '{tenant_id}' is not approved for live payments ($0 default allowance)"
            )));
        };
        if !merchant_auth.approved_listings.is_empty() {
            for line in priced_inputs {
                let prod_ver = products_versions
                    .get(&line.product_id)
                    .copied()
                    .unwrap_or(0);
                let Some(snap) = merchant_auth.approved_listings.get(&line.product_id) else {
                    return Err(CommerceError::Forbidden(format!(
                        "listing '{}' is not approved for live sales",
                        line.product_id
                    )));
                };
                if snap.approved_version != prod_ver
                    || snap.approved_price_minor != line.unit_price_minor
                    || &snap.currency != currency
                {
                    return Err(CommerceError::Conflict(format!(
                        "listing '{}' changed price or revision after approval; stale grant denied",
                        line.product_id
                    )));
                }
            }
        }

        let listing_fp =
            build_cart_listing_fingerprint(tenant_id, priced_inputs, products_versions, currency);
        let (dest_acct, connect_charges_enabled) = match bp {
            Some(ref profile) => (
                profile.connect_account_id.clone().unwrap_or_default(),
                profile.connect_charges_enabled,
            ),
            None => (String::new(), false),
        };

        let ReserveExposureOutcome {
            reservation,
            idempotent_replay,
            ..
        } = self
            .breakwater
            .try_reserve_exposure(ReserveExposureRequest {
                operation_key: operation_key.to_string(),
                provider_idempotency_key: provider_idempotency_key.to_string(),
                tenant_id: tenant_id.to_string(),
                order_or_ref_id: order_or_ref_id.to_string(),
                owner_scope: owner_scope.to_string(),
                amount_minor,
                currency: *currency,
                destination_account_id: dest_acct,
                charge_mode: merchant_auth.charge_mode,
                listing_fingerprint: listing_fp.clone(),
                connect_charges_enabled,
                now,
            })?;

        let routing = PaymentRoutingContext {
            execution_mode: PaymentExecutionMode::Live,
            charge_mode: reservation.charge_mode,
            destination_account_id: Some(reservation.destination_account_id.clone()),
            operation_key: Some(reservation.operation_key.clone()),
            policy_version: Some(reservation.policy_version),
            approval_version: Some(reservation.approval_version),
            listing_fingerprint: Some(listing_fp),
            application_fee_minor: self.compute_live_application_fee_minor(
                amount_minor,
                priced_inputs
                    .iter()
                    .map(|l| l.quantity.max(1))
                    .fold(0i64, i64::saturating_add),
            ),
        };
        Ok(LiveAdmissionGrant {
            reservation,
            routing,
            idempotent_replay,
        })
    }

    pub(crate) fn reverify_existing_live_intent(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        intent: &PaymentIntentRecord,
        expected_amount_minor: i64,
        expected_currency: &CurrencyCode,
        current_listing_fp: &str,
    ) -> Result<LiveAdmissionGrant, CommerceError> {
        if !self.breakwater.is_available() {
            return Err(CommerceError::Overloaded {
                retry_after_secs: 30,
                message: "breakwater risk/exposure store unavailable; confirmation halted"
                    .to_string(),
            });
        }
        if intent.owner_scope != owner_scope {
            return Err(CommerceError::Forbidden(
                "payment_intent belongs to a different buyer scope".to_string(),
            ));
        }
        if intent.order_id.is_some()
            || !matches!(
                intent.status,
                PaymentStatus::Created | PaymentStatus::Authorized
            )
        {
            return Err(CommerceError::Conflict(format!(
                "payment_intent '{}' is already settled or terminal ({:?}); replay denied",
                intent.intent_id, intent.status
            )));
        }
        let now = Utc::now();
        let policy = self.breakwater.get_policy()?;
        if policy.effective_global_budget_minor(now) <= 0 {
            return Err(CommerceError::Forbidden(
                "global live payments stopped or pilot expired; previously issued intent denied"
                    .to_string(),
            ));
        }
        let auth = self
            .breakwater
            .get_merchant_auth(tenant_id)?
            .ok_or_else(|| {
                CommerceError::Forbidden("seller live approval missing; intent denied".to_string())
            })?;
        if !auth.is_live_eligible() {
            return Err(CommerceError::Forbidden(
                "seller suspended, quarantined, or pending re-review; stale intent denied"
                    .to_string(),
            ));
        }
        if intent.routing.policy_version != Some(policy.policy_version) {
            return Err(CommerceError::Conflict(
                "policy version changed since intent creation; stale grant denied".to_string(),
            ));
        }
        if intent.routing.approval_version != Some(auth.approval_version) {
            return Err(CommerceError::Conflict(
                "seller approval changed since intent creation; stale grant denied".to_string(),
            ));
        }
        let bp = self.ops.get_billing_profile(tenant_id);
        let live_acct = bp
            .as_ref()
            .and_then(|b| b.connect_account_id.as_deref())
            .unwrap_or("");
        if !bp.as_ref().is_some_and(|b| b.connect_charges_enabled)
            || auth.approved_connect_account_id.as_deref() != Some(live_acct)
            || intent.routing.destination_account_id.as_deref() != Some(live_acct)
        {
            return Err(CommerceError::Conflict(
                "destination Connect account changed or disabled; stale grant denied".to_string(),
            ));
        }
        if intent.amount.minor != expected_amount_minor
            || &intent.amount.currency != expected_currency
            || intent.routing.listing_fingerprint.as_deref() != Some(current_listing_fp)
        {
            return Err(CommerceError::Conflict(
                "listing price, currency, or revision changed since intent creation; stale grant denied"
                    .to_string(),
            ));
        }
        let op_key = intent.routing.operation_key.as_deref().ok_or_else(|| {
            CommerceError::Forbidden("intent lacks bound Breakwater reservation".to_string())
        })?;
        let res = self.breakwater.get_reservation(op_key)?.ok_or_else(|| {
            CommerceError::Forbidden("intent exposure reservation not found".to_string())
        })?;
        if !matches!(
            res.status,
            ReservationStatus::Reserved | ReservationStatus::Dispatched
        ) {
            return Err(CommerceError::Conflict(format!(
                "intent reservation '{}' is {:?} and cannot be confirmed or replayed",
                op_key, res.status
            )));
        }
        Ok(LiveAdmissionGrant {
            reservation: res,
            routing: intent.routing.clone(),
            idempotent_replay: true,
        })
    }

    #[allow(clippy::too_many_arguments)]
    pub(crate) fn record_live_capture_case(
        &self,
        tenant_id: &str,
        listing_id: Option<String>,
        destination_account_id: Option<String>,
        charge_mode: ConnectChargeMode,
        provider_ref: &str,
        amount_minor: i64,
        currency: CurrencyCode,
    ) {
        if self
            .breakwater
            .find_incident_case_by_intent(provider_ref)
            .ok()
            .flatten()
            .is_some()
        {
            return;
        }
        let now = Utc::now();
        let _ = self.breakwater.upsert_incident_case(PaymentIncidentCase {
            case_id: format!("case_{}", Uuid::new_v4().simple()),
            created_at_utc: now,
            charge_at_utc: now,
            tenant_id: tenant_id.to_string(),
            listing_id,
            connected_account_ref: destination_account_id,
            charge_type: charge_mode,
            payment_intent_ref: provider_ref.to_string(),
            charge_ref: None,
            transfer_ref: None,
            payout_attribution: PayoutAttribution::Unknown,
            currency,
            gross_captured_minor: amount_minor.max(0),
            transferred_minor: 0,
            paid_out_minor: 0,
            balance_transaction_ids: Vec::new(),
            adjustments: Vec::new(),
            dispute_id: None,
            dispute_deadline_utc: None,
            owner: "unassigned".to_string(),
            next_action: "monitor_settlement_and_reconcile".to_string(),
            updated_at_utc: now,
        });
    }
}
