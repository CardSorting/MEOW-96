// [LAYER: CORE]
//! Double-Entry Merchant Payout Settlement, Multi-Jurisdiction Tax Preview,
//! and Bounded Buyer Address Book Orchestration for `CommerceKernel`.

use chrono::Utc;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::core::commerce_kernel::CommerceKernel;
use crate::domain::cart::CartLine;
use crate::domain::catalog::{resolve_offer, OfferContext};
use crate::domain::error::CommerceError;
use crate::domain::fulfillment::{CommerceEventKind, SavedAddress};
use crate::domain::ledger::{
    build_merchant_payout_legs, compute_merchant_balance_from_journals, MerchantBalanceSummary,
    MerchantPayoutRecord, PayoutStatus,
};
use crate::domain::money::CurrencyCode;
use crate::domain::order::{price_order_lines, PricedLineInput, ShippingAddress};
use crate::domain::promotion::{evaluate_promotions, Promotion};
use crate::domain::tenant::{authorize, enforce_tenant_active, Permission, Principal};

#[derive(Debug, Clone, Deserialize)]
pub struct CreatePayoutInput {
    pub idempotency_key: String,
    pub amount_minor: i64,
    #[serde(default = "default_usd_str")]
    pub currency: String,
    pub destination_label: String,
    #[serde(default = "default_payout_memo")]
    pub memo: String,
}

fn default_usd_str() -> String {
    "USD".to_string()
}

fn default_payout_memo() -> String {
    "merchant_settlement_payout".to_string()
}

#[derive(Debug, Clone, Deserialize)]
pub struct TaxPreviewInput {
    pub country: String,
    #[serde(default)]
    pub region: Option<String>,
    #[serde(default)]
    pub shipping_minor: i64,
    #[serde(default = "default_sf")]
    pub storefront_id: String,
    #[serde(default)]
    pub promo_codes: Vec<String>,
}

fn default_sf() -> String {
    "web".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TaxPreviewLine {
    pub product_id: String,
    pub variant_id: Option<String>,
    pub quantity: i64,
    pub gross_minor: i64,
    pub discount_minor: i64,
    pub tax_minor: i64,
    pub net_total_minor: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TaxPreviewReport {
    pub tenant_id: String,
    pub currency: CurrencyCode,
    pub country: String,
    pub region: Option<String>,
    pub subtotal_minor: i64,
    pub discount_minor: i64,
    pub shipping_minor: i64,
    pub tax_minor: i64,
    pub total_minor: i64,
    pub lines: Vec<TaxPreviewLine>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct UpsertSavedAddressInput {
    #[serde(default)]
    pub address_id: Option<String>,
    pub label: String,
    pub recipient_name: String,
    pub address: ShippingAddress,
    #[serde(default)]
    pub is_default: bool,
}

impl CommerceKernel {
    /// Computes deterministic merchant payable balance from hash-chained double-entry journals.
    pub fn get_merchant_balance(
        &self,
        principal: &Principal,
        tenant_id: &str,
        currency: &CurrencyCode,
    ) -> Result<MerchantBalanceSummary, CommerceError> {
        authorize(principal, tenant_id, Permission::LedgerRead)?;
        let _ = self.tenants.get_tenant(tenant_id)?;
        let entries = self.ledger.list_entries(tenant_id, 50_000);
        Ok(compute_merchant_balance_from_journals(
            tenant_id, currency, &entries,
        ))
    }

    /// Creates an idempotent double-entry merchant payout, strictly bounded by `available_payout_minor`.
    pub fn create_merchant_payout(
        &self,
        principal: &Principal,
        tenant_id: &str,
        input: CreatePayoutInput,
    ) -> Result<(MerchantPayoutRecord, bool), CommerceError> {
        authorize(principal, tenant_id, Permission::OrdersWrite)?;
        // Per-tenant mutex closes concurrent double-payout overdraft & cooldown-bypass races.
        let payout_lock_key = format!("payout:{tenant_id}");
        let _payout_guard = self.money_locks.lock_key(&payout_lock_key);

        let tenant = self.tenants.get_tenant(tenant_id)?;
        enforce_tenant_active(&tenant)?;
        if let Some(bp) = self.ops.get_billing_profile(tenant_id) {
            if !bp.connect_payouts_enabled {
                return Err(CommerceError::Forbidden(
                    "merchant Connect payouts are disabled on tenant billing profile".to_string(),
                ));
            }
        }
        // Project Breakwater Article I: platform-controlled fund releases are DENIED by default in Live mode.
        let bw_auth = self.breakwater.get_merchant_auth(tenant_id)?;
        if bw_auth
            .as_ref()
            .is_some_and(|a| a.suspended || a.quarantined)
        {
            return Err(CommerceError::Forbidden(
                "merchant payouts suspended or quarantined by Project Breakwater".to_string(),
            ));
        }
        if self.default_execution_mode == crate::domain::breakwater::PaymentExecutionMode::Live {
            self.enforce_live_withdrawal_fortress(principal, tenant_id, bw_auth.as_ref(), &input)?;
        }

        let idem = input.idempotency_key.trim();
        if idem.is_empty() {
            return Err(CommerceError::BadRequest(
                "idempotency_key is required for payout".to_string(),
            ));
        }
        if let Some(existing) = self.ops.find_payout_by_idempotency(tenant_id, idem) {
            return Ok((existing, true));
        }
        if input.amount_minor <= 0 {
            return Err(CommerceError::BadRequest(
                "payout amount_minor must be positive".to_string(),
            ));
        }
        if input.destination_label.trim().is_empty() {
            return Err(CommerceError::BadRequest(
                "destination_label is required".to_string(),
            ));
        }
        let currency = CurrencyCode::parse(&input.currency)?;
        let entries = self.ledger.list_entries(tenant_id, 50_000);
        let balance = compute_merchant_balance_from_journals(tenant_id, &currency, &entries);
        if input.amount_minor > balance.available_payout_minor {
            return Err(CommerceError::Conflict(format!(
                "payout amount {} exceeds available merchant balance {} {}",
                input.amount_minor,
                balance.available_payout_minor,
                currency.as_str()
            )));
        }

        let payout_id = format!("po_{}", Uuid::new_v4().simple());
        let legs = build_merchant_payout_legs(input.amount_minor);
        self.ledger.append_entry(
            tenant_id,
            &payout_id,
            currency,
            format!("merchant_payout:{payout_id}"),
            legs,
        )?;

        let rec = MerchantPayoutRecord {
            payout_id: payout_id.clone(),
            tenant_id: tenant_id.to_string(),
            idempotency_key: idem.to_string(),
            currency,
            amount_minor: input.amount_minor,
            destination_label: input.destination_label.trim().to_string(),
            memo: input.memo.trim().to_string(),
            status: PayoutStatus::Settled,
            created_at: Utc::now(),
        };
        let saved = self.ops.create_payout(rec)?;
        self.emit_commerce_event(
            tenant_id,
            CommerceEventKind::PayoutSettled,
            &payout_id,
            serde_json::json!({
                "payout_id": payout_id,
                "amount_minor": saved.amount_minor,
                "currency": currency.as_str(),
                "destination_label": saved.destination_label,
            }),
        );
        Ok((saved, false))
    }

    pub fn list_merchant_payouts(
        &self,
        principal: &Principal,
        tenant_id: &str,
        limit: usize,
    ) -> Result<Vec<MerchantPayoutRecord>, CommerceError> {
        authorize(principal, tenant_id, Permission::LedgerRead)?;
        Ok(self.ops.list_payouts(tenant_id, limit))
    }

    /// Pre-checkout tax & total preview using the exact same pricing engine as checkout (zero drift).
    pub fn preview_cart_tax(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        segment: Option<&str>,
        input: TaxPreviewInput,
    ) -> Result<TaxPreviewReport, CommerceError> {
        let tenant = self.tenants.get_tenant(tenant_id)?;
        enforce_tenant_active(&tenant)?;
        let country = input.country.trim().to_ascii_uppercase();
        if country.len() != 2 {
            return Err(CommerceError::BadRequest(
                "country must be a 2-letter ISO code".to_string(),
            ));
        }
        let cart = self
            .carts
            .get_cart(tenant_id, owner_scope)
            .ok_or_else(|| CommerceError::BadRequest("cart is empty or not found".to_string()))?;
        if cart.items.is_empty() {
            return Err(CommerceError::BadRequest(
                "cannot preview tax on an empty cart".to_string(),
            ));
        }

        let mut priced_inputs = Vec::with_capacity(cart.items.len());
        let mut promo_lines = Vec::with_capacity(cart.items.len());
        let mut raw_subtotal = 0i64;
        for (idx, line) in cart.items.iter().enumerate() {
            let product = self.catalog.get_product(tenant_id, &line.product_id)?;
            let offer = resolve_offer(
                &product,
                &OfferContext {
                    storefront_id: input.storefront_id.clone(),
                    market: country.clone(),
                    currency: cart.currency,
                    customer_segment: segment.map(ToString::to_string),
                    variant_id: line.variant_id.clone(),
                    quantity: line.quantity,
                },
            )?;
            raw_subtotal =
                raw_subtotal.saturating_add(offer.unit_price.minor.saturating_mul(line.quantity));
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

        let mut codes = if input.promo_codes.is_empty() {
            cart.promo_codes.clone()
        } else {
            input.promo_codes.clone()
        };
        codes.sort();
        codes.dedup();
        let mut loaded = Vec::with_capacity(codes.len());
        for code in &codes {
            if let Some(p) = self.promotions.get_by_code(tenant_id, code) {
                let used = self
                    .promotions
                    .customer_usage_count(tenant_id, code, owner_scope);
                loaded.push((p, used));
            }
        }
        let promo_refs: Vec<(&Promotion, u32)> = loaded.iter().map(|(p, u)| (p, *u)).collect();
        let promo_eval = evaluate_promotions(
            &promo_refs,
            &promo_lines,
            raw_subtotal,
            &cart.currency,
            Utc::now(),
        )?;

        let effective_shipping = if promo_eval.free_shipping || cart.is_digital_only() {
            0
        } else {
            input.shipping_minor.max(0)
        };
        let region_norm = input
            .region
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(str::to_ascii_uppercase);
        let pricing = price_order_lines(
            priced_inputs,
            promo_eval.total_discount_minor,
            effective_shipping,
            &tenant.tax_policy(),
            &country,
            region_norm.as_deref(),
        )?;

        Ok(TaxPreviewReport {
            tenant_id: tenant_id.to_string(),
            currency: cart.currency,
            country,
            region: region_norm,
            subtotal_minor: pricing.subtotal_minor,
            discount_minor: pricing.discount_minor,
            shipping_minor: pricing.shipping_minor,
            tax_minor: pricing.tax_minor,
            total_minor: pricing.total_minor,
            lines: pricing
                .lines
                .into_iter()
                .map(|l| TaxPreviewLine {
                    product_id: l.product_id,
                    variant_id: l.variant_id,
                    quantity: l.quantity,
                    gross_minor: l.gross_minor,
                    discount_minor: l.discount_minor,
                    tax_minor: l.tax_minor,
                    net_total_minor: l.net_total_minor,
                })
                .collect(),
        })
    }

    pub fn upsert_saved_address(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        input: UpsertSavedAddressInput,
    ) -> Result<SavedAddress, CommerceError> {
        let tenant = self.tenants.get_tenant(tenant_id)?;
        enforce_tenant_active(&tenant)?;
        if input.label.trim().is_empty() || input.recipient_name.trim().is_empty() {
            return Err(CommerceError::BadRequest(
                "label and recipient_name are required".to_string(),
            ));
        }
        if input.address.country.trim().len() != 2 || input.address.line1.trim().is_empty() {
            return Err(CommerceError::BadRequest(
                "valid 2-letter country and line1 address are required".to_string(),
            ));
        }
        let now = Utc::now();
        let addr_id = input
            .address_id
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| format!("addr_{}", Uuid::new_v4().simple()));
        let rec = SavedAddress {
            address_id: addr_id,
            tenant_id: tenant_id.to_string(),
            owner_scope: owner_scope.to_string(),
            label: input.label.trim().to_string(),
            recipient_name: input.recipient_name.trim().to_string(),
            address: ShippingAddress {
                country: input.address.country.trim().to_ascii_uppercase(),
                region: input
                    .address
                    .region
                    .map(|r| r.trim().to_ascii_uppercase())
                    .filter(|r| !r.is_empty()),
                postal_code: input.address.postal_code,
                city: input.address.city,
                line1: input.address.line1.trim().to_string(),
            },
            is_default: input.is_default,
            created_at: now,
            updated_at: now,
        };
        self.ops.upsert_saved_address(rec)
    }

    pub fn list_saved_addresses(&self, tenant_id: &str, owner_scope: &str) -> Vec<SavedAddress> {
        self.ops.list_saved_addresses(tenant_id, owner_scope)
    }

    pub fn delete_saved_address(
        &self,
        tenant_id: &str,
        owner_scope: &str,
        address_id: &str,
    ) -> Result<(), CommerceError> {
        self.ops
            .delete_saved_address(tenant_id, owner_scope, address_id)
    }

    fn enforce_live_withdrawal_fortress(
        &self,
        principal: &Principal,
        tenant_id: &str,
        bw_auth: Option<&crate::domain::breakwater::MerchantAuthorizationRecord>,
        input: &CreatePayoutInput,
    ) -> Result<(), CommerceError> {
        let pol = self.breakwater.get_policy()?;
        if pol.global_suspended || !pol.global_live_payments_enabled {
            return Err(CommerceError::Forbidden(
                "platform-controlled fund releases denied while global live stop is active"
                    .to_string(),
            ));
        }
        let risk = &pol.risk_economics;
        if !risk.self_service_withdrawals_allowed
            && principal.role != crate::domain::tenant::TenantRole::PlatformAdmin
        {
            return Err(CommerceError::Forbidden(
                "self_service_withdrawals_disabled: live withdrawals require PlatformAdmin operator release"
                    .to_string(),
            ));
        }
        let auth = bw_auth.ok_or_else(|| {
            CommerceError::Forbidden(
                "merchant lacks explicit operator grant to receive platform-controlled fund releases"
                    .to_string(),
            )
        })?;
        if auth.charge_mode == crate::domain::breakwater::ConnectChargeMode::DirectChargeVerified {
            return Err(CommerceError::Forbidden(
                "direct_charge_payout_forbidden: Direct Charge merchants are paid directly by Stripe on their own connected account; platform payouts are disabled"
                    .to_string(),
            ));
        }
        if !auth.operator_approved || !auth.capabilities.can_receive_platform_payouts {
            return Err(CommerceError::Forbidden(
                "merchant lacks explicit operator grant to receive platform-controlled fund releases"
                    .to_string(),
            ));
        }
        let cases = self.breakwater.list_incident_cases(Some(tenant_id))?;
        let has_case_dispute = cases.iter().any(|c| {
            c.adjustments.iter().any(|a| {
                matches!(
                    a.kind,
                    crate::domain::breakwater::CaseAdjustmentKind::DisputeOpened
                        | crate::domain::breakwater::CaseAdjustmentKind::DisputeLost
                )
            })
        });
        let has_ops_dispute = self
            .ops
            .list_exceptions(tenant_id, true, 500)
            .iter()
            .any(|e| e.kind == crate::domain::fulfillment::ExceptionKind::ChargebackDispute);
        if has_case_dispute || has_ops_dispute {
            return Err(CommerceError::Forbidden(
                "withdrawal_frozen_one_strike_dispute: merchant has an active or lost dispute; 100% of withdrawals frozen"
                    .to_string(),
            ));
        }
        if input.amount_minor > risk.max_probationary_withdrawal_minor {
            return Err(CommerceError::Forbidden(format!(
                "exceeds_probationary_withdrawal_cap: requested {} exceeds single-withdrawal cap {}",
                input.amount_minor, risk.max_probationary_withdrawal_minor
            )));
        }
        self.enforce_live_reserve_and_hold(tenant_id, risk, input)
    }

    fn enforce_live_reserve_and_hold(
        &self,
        tenant_id: &str,
        risk: &crate::domain::breakwater::RiskOffsetEconomicsPolicy,
        input: &CreatePayoutInput,
    ) -> Result<(), CommerceError> {
        let now = Utc::now();
        let prior_payouts = self.ops.list_payouts(tenant_id, 50);
        if let Some(latest) = prior_payouts.iter().map(|p| p.created_at).max() {
            if now.signed_duration_since(latest)
                < chrono::Duration::days(i64::from(risk.withdrawal_cooldown_days))
            {
                return Err(CommerceError::Forbidden(format!(
                    "withdrawal_cooldown_active: minimum {} days required between live withdrawals",
                    risk.withdrawal_cooldown_days
                )));
            }
        }
        let reservations = self.breakwater.list_reservations(Some(tenant_id))?;
        let captured: Vec<_> = reservations
            .iter()
            .filter(|r| {
                matches!(
                    r.status,
                    crate::domain::breakwater::ReservationStatus::Captured
                        | crate::domain::breakwater::ReservationStatus::LateSettledAfterStop
                )
            })
            .collect();
        let oldest = captured.iter().map(|r| r.created_at).min().ok_or_else(|| {
            CommerceError::Forbidden(
                "first_payout_hold_active: no seasoned captured live orders eligible for release"
                    .to_string(),
            )
        })?;
        if now.signed_duration_since(oldest)
            < chrono::Duration::days(i64::from(risk.payout_hold_days))
        {
            return Err(CommerceError::Forbidden(format!(
                "first_payout_hold_active: first live capture must age at least {} days before withdrawal",
                risk.payout_hold_days
            )));
        }
        let cutoff = now - chrono::Duration::days(i64::from(risk.rolling_reserve_hold_days));
        let recent_minor: i64 = captured
            .iter()
            .filter(|r| r.created_at >= cutoff)
            .map(|r| r.amount_minor.max(0))
            .fold(0i64, i64::saturating_add);
        let locked_reserve = crate::domain::money::apply_bps_half_up(
            recent_minor,
            risk.rolling_reserve_bps.clamp(0, 8_500),
        );
        let cur = CurrencyCode::parse(&input.currency)?;
        let bal = compute_merchant_balance_from_journals(
            tenant_id,
            &cur,
            &self.ledger.list_entries(tenant_id, 50_000),
        );
        let releasable = bal
            .available_payout_minor
            .saturating_sub(locked_reserve)
            .max(0);
        if input.amount_minor > releasable {
            return Err(CommerceError::Forbidden(format!(
                "rolling_reserve_retention: requested {} exceeds post-reserve releasable balance {} (locked {} for {}d)",
                input.amount_minor, releasable, locked_reserve, risk.rolling_reserve_hold_days
            )));
        }
        Ok(())
    }
}
