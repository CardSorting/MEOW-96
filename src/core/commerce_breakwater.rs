// [LAYER: CORE]
//! Project Breakwater — Operator Policy, Pilot Funding, Global/Seller Stop Controls,
//! Merchant Authorization & Restricted Incident Ledger Orchestration (`<= 800` lines).

use std::collections::BTreeMap;

use chrono::{DateTime, Utc};
use serde::Deserialize;
use uuid::Uuid;

use crate::core::commerce_kernel::CommerceKernel;
use crate::domain::breakwater::{
    compute_listing_fingerprint, screen_prohibited_high_risk_listing, BreakwaterPolicy,
    CaseAdjustmentRecord, ConnectChargeMode, ExposureReservation, ExposureTelemetrySummary,
    IncidentReconciliationSummary, MerchantAuthorizationRecord, MerchantCapabilities,
    MerchantVerificationEvidence, PaymentIncidentCase, PilotFundingRecord, PolicyAuditEntry,
    ProductApprovalSnapshot, RiskOffsetEconomicsPolicy, StorefrontOpeningFeeReceipt,
    StripeFeePayer, StripeLossLiabilityController, SuspensionReport, SuspensionScope,
    VelocityThresholds,
};
use crate::domain::error::CommerceError;
use crate::domain::money::CurrencyCode;
use crate::domain::payment::PaymentRail;
use crate::domain::tenant::{Principal, TenantRole, TenantStatus};
use crate::plumbing::crypto::canonical_email_identity;

/// Owner-approved funded pilot activation input (`PlatformAdmin` only).
#[derive(Debug, Clone, Deserialize)]
pub struct ActivatePilotInput {
    pub expected_policy_version: Option<u64>,
    pub funding_ref: String,
    pub owner_approval_ref: String,
    pub funded_capital_minor: i64,
    #[serde(default)]
    pub legacy_outstanding_principal_minor: i64,
    #[serde(default)]
    pub fee_contingency_minor: i64,
    #[serde(default = "default_usd")]
    pub currency: String,
    pub charge_mode: ConnectChargeMode,
    pub global_budget_minor: i64,
    pub max_order_minor: i64,
    pub default_seller_budget_minor: i64,
    pub default_linked_group_budget_minor: i64,
    pub expires_at: DateTime<Utc>,
    #[serde(default)]
    pub velocity_thresholds: Option<VelocityThresholds>,
    pub reason: String,
}

fn default_usd() -> String {
    "USD".to_string()
}

/// Explicit operator approval input for an individual merchant (`PlatformAdmin` only).
#[derive(Debug, Clone, Deserialize)]
pub struct ApproveMerchantLiveInput {
    pub approved_connect_account_id: String,
    pub charge_mode: ConnectChargeMode,
    #[serde(default)]
    pub losses_controller: StripeLossLiabilityController,
    #[serde(default)]
    pub fee_payer: StripeFeePayer,
    #[serde(default)]
    pub can_accept_live_payments: bool,
    #[serde(default)]
    pub can_receive_platform_payouts: bool,
    #[serde(default)]
    pub linked_group_id: Option<String>,
    #[serde(default)]
    pub owner_user_ids: Vec<String>,
    #[serde(default)]
    pub owner_emails: Vec<String>,
    pub seller_budget_minor: i64,
    pub max_order_minor: i64,
    #[serde(default)]
    pub approved_product_ids: Vec<String>,
    pub verification_evidence: MerchantVerificationEvidence,
    #[serde(default)]
    pub opening_fee_receipt: Option<StorefrontOpeningFeeReceipt>,
    pub reason: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ReconcileResolution {
    ConfirmedCaptured,
    ConfirmedTerminalCancelled,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ReconcileReservationInput {
    pub operation_key: String,
    pub resolution: ReconcileResolution,
    pub provider_ref: String,
    #[serde(default)]
    pub actual_amount_minor: Option<i64>,
    pub reason: String,
}

fn require_breakwater_operator(principal: &Principal) -> Result<(), CommerceError> {
    if principal.role != TenantRole::PlatformAdmin {
        return Err(CommerceError::Forbidden(
            "Project Breakwater controls require PlatformAdmin role; sellers may not edit exposure limits or approvals"
                .to_string(),
        ));
    }
    Ok(())
}

impl CommerceKernel {
    pub fn breakwater_status(
        &self,
        principal: &Principal,
    ) -> Result<ExposureTelemetrySummary, CommerceError> {
        require_breakwater_operator(principal)?;
        self.breakwater.compute_exposure_summary(Utc::now())
    }

    pub fn breakwater_policy(
        &self,
        principal: &Principal,
    ) -> Result<BreakwaterPolicy, CommerceError> {
        require_breakwater_operator(principal)?;
        self.breakwater.get_policy()
    }

    pub fn breakwater_audit_log(
        &self,
        principal: &Principal,
        limit: usize,
    ) -> Result<Vec<PolicyAuditEntry>, CommerceError> {
        require_breakwater_operator(principal)?;
        self.breakwater.list_audit_log(limit)
    }

    pub fn get_merchant_breakwater_auth(
        &self,
        principal: &Principal,
        tenant_id: &str,
    ) -> Result<MerchantAuthorizationRecord, CommerceError> {
        require_breakwater_operator(principal)?;
        let _ = self.tenants.get_tenant(tenant_id)?;
        Ok(self
            .breakwater
            .get_merchant_auth(tenant_id)?
            .unwrap_or_else(|| MerchantAuthorizationRecord::default_for_tenant(tenant_id)))
    }

    /// Activates an owner-approved funded pilot policy. Fails closed if net capital <= 0 or expired.
    pub fn activate_breakwater_pilot(
        &self,
        principal: &Principal,
        input: ActivatePilotInput,
    ) -> Result<BreakwaterPolicy, CommerceError> {
        require_breakwater_operator(principal)?;
        if input.funding_ref.trim().is_empty()
            || input.owner_approval_ref.trim().is_empty()
            || input.reason.trim().is_empty()
        {
            return Err(CommerceError::BadRequest(
                "funding_ref, owner_approval_ref, and reason are required".to_string(),
            ));
        }
        if input.charge_mode == ConnectChargeMode::Unconfigured {
            return Err(CommerceError::BadRequest(
                "explicit ConnectChargeMode (destination_charge or direct_charge_verified) is required"
                    .to_string(),
            ));
        }
        let currency = CurrencyCode::parse(&input.currency)?;
        let now = Utc::now();
        if input.expires_at <= now {
            return Err(CommerceError::BadRequest(
                "pilot expires_at must be in the future".to_string(),
            ));
        }
        let funding = PilotFundingRecord {
            funding_ref: input.funding_ref.trim().to_string(),
            owner_approval_ref: input.owner_approval_ref.trim().to_string(),
            funded_by: principal.user_id.clone(),
            funded_capital_minor: input.funded_capital_minor,
            legacy_outstanding_principal_minor: input.legacy_outstanding_principal_minor.max(0),
            fee_contingency_minor: input.fee_contingency_minor.max(0),
            currency,
            activated_at: now,
            expires_at: input.expires_at,
        };
        if funding.net_admittable_capital_minor() <= 0 {
            return Err(CommerceError::BadRequest(format!(
                "net admittable risk capital ({} - legacy {} - fee_contingency {}) must be positive",
                funding.funded_capital_minor,
                funding.legacy_outstanding_principal_minor,
                funding.fee_contingency_minor
            )));
        }
        if input.global_budget_minor <= 0
            || input.max_order_minor <= 0
            || input.default_seller_budget_minor <= 0
            || input.default_linked_group_budget_minor <= 0
        {
            return Err(CommerceError::BadRequest(
                "pilot exposure limits must be positive integer minor units".to_string(),
            ));
        }

        let prior = self.breakwater.get_policy()?;
        prior.risk_economics.validate(input.charge_mode)?;
        let next = BreakwaterPolicy {
            policy_version: prior.policy_version,
            global_live_payments_enabled: true,
            global_suspended: false,
            approved_currency: currency,
            charge_mode: input.charge_mode,
            global_budget_minor: input
                .global_budget_minor
                .min(funding.net_admittable_capital_minor()),
            max_order_minor: input.max_order_minor,
            default_seller_budget_minor: input.default_seller_budget_minor,
            default_linked_group_budget_minor: input.default_linked_group_budget_minor,
            pilot_funding: Some(funding),
            velocity_thresholds: input
                .velocity_thresholds
                .unwrap_or(prior.velocity_thresholds.clone()),
            risk_economics: prior.risk_economics.clone(),
            last_reconciliation_at: Some(now),
            max_reconciliation_stale_secs: prior.max_reconciliation_stale_secs,
            invariant_breached: false,
            reason: input.reason.trim().to_string(),
            updated_by: principal.user_id.clone(),
            updated_at: now,
        };
        let audit = PolicyAuditEntry {
            audit_id: format!("aud_{}", Uuid::new_v4().simple()),
            actor_id: principal.user_id.clone(),
            action: "activate_funded_pilot".to_string(),
            target_scope: "global".to_string(),
            reason: input.reason.trim().to_string(),
            prior_state_summary: format!(
                "enabled={} suspended={} budget={}",
                prior.global_live_payments_enabled,
                prior.global_suspended,
                prior.global_budget_minor
            ),
            new_state_summary: format!(
                "enabled=true suspended=false budget={} currency={} mode={:?}",
                next.global_budget_minor,
                next.approved_currency.as_str(),
                next.charge_mode
            ),
            policy_version: prior.policy_version + 1,
            occurred_at: now,
        };
        self.breakwater
            .update_policy(next, input.expected_policy_version, audit)
    }

    /// Rehearsable rollback to $0 default live policy while preserving ALL reservation & event history.
    pub fn rollback_breakwater_to_zero(
        &self,
        principal: &Principal,
        reason: String,
    ) -> Result<BreakwaterPolicy, CommerceError> {
        require_breakwater_operator(principal)?;
        if reason.trim().is_empty() {
            return Err(CommerceError::BadRequest(
                "rollback reason is required".to_string(),
            ));
        }
        let prior = self.breakwater.get_policy()?;
        let now = Utc::now();
        let next = BreakwaterPolicy {
            policy_version: prior.policy_version,
            global_live_payments_enabled: false,
            global_suspended: true,
            approved_currency: prior.approved_currency,
            charge_mode: ConnectChargeMode::Unconfigured,
            global_budget_minor: 0,
            max_order_minor: 0,
            default_seller_budget_minor: 0,
            default_linked_group_budget_minor: 0,
            pilot_funding: None,
            velocity_thresholds: prior.velocity_thresholds.clone(),
            risk_economics: prior.risk_economics.clone(),
            last_reconciliation_at: prior.last_reconciliation_at,
            max_reconciliation_stale_secs: prior.max_reconciliation_stale_secs,
            invariant_breached: prior.invariant_breached,
            reason: reason.trim().to_string(),
            updated_by: principal.user_id.clone(),
            updated_at: now,
        };
        let audit = PolicyAuditEntry {
            audit_id: format!("aud_{}", Uuid::new_v4().simple()),
            actor_id: principal.user_id.clone(),
            action: "rollback_to_zero".to_string(),
            target_scope: "global".to_string(),
            reason: reason.trim().to_string(),
            prior_state_summary: format!(
                "enabled={} budget={}",
                prior.global_live_payments_enabled, prior.global_budget_minor
            ),
            new_state_summary: "enabled=false suspended=true budget=0 mode=Unconfigured"
                .to_string(),
            policy_version: prior.policy_version + 1,
            occurred_at: now,
        };
        self.breakwater.update_policy(next, None, audit)
    }

    /// Updates the Breakwater Free-Listing Risk-Offset Economics policy (`PlatformAdmin` only).
    /// Fails closed if platform fee, rolling reserve, or payout hold violates the active charge-mode floor.
    pub fn update_breakwater_risk_economics(
        &self,
        principal: &Principal,
        risk_economics: RiskOffsetEconomicsPolicy,
        reason: String,
    ) -> Result<BreakwaterPolicy, CommerceError> {
        require_breakwater_operator(principal)?;
        if reason.trim().is_empty() {
            return Err(CommerceError::BadRequest(
                "risk economics update reason is required".to_string(),
            ));
        }
        let prior = self.breakwater.get_policy()?;
        risk_economics.validate(prior.charge_mode)?;
        let now = Utc::now();
        let next = BreakwaterPolicy {
            risk_economics: risk_economics.clone(),
            reason: reason.trim().to_string(),
            updated_by: principal.user_id.clone(),
            updated_at: now,
            ..prior.clone()
        };
        let audit = PolicyAuditEntry {
            audit_id: format!("aud_{}", Uuid::new_v4().simple()),
            actor_id: principal.user_id.clone(),
            action: "update_risk_economics".to_string(),
            target_scope: "global".to_string(),
            reason: reason.trim().to_string(),
            prior_state_summary: format!(
                "fee_bps={} reserve_bps={} hold_days={}",
                prior.risk_economics.probationary_platform_fee_bps,
                prior.risk_economics.rolling_reserve_bps,
                prior.risk_economics.payout_hold_days
            ),
            new_state_summary: format!(
                "fee_bps={} fixed={} reserve_bps={} hold_days={}",
                risk_economics.probationary_platform_fee_bps,
                risk_economics.fixed_risk_fee_minor,
                risk_economics.rolling_reserve_bps,
                risk_economics.payout_hold_days
            ),
            policy_version: prior.policy_version + 1,
            occurred_at: now,
        };
        self.breakwater.update_policy(next, None, audit)
    }

    pub(crate) fn compute_live_risk_split_for_order(
        &self,
        order: &crate::domain::order::Order,
        base_channel_fee_minor: i64,
        sales_channel: crate::domain::money::SalesChannel,
    ) -> Result<crate::domain::breakwater::LiveRiskOffsetSplit, CommerceError> {
        let risk_pol = self.breakwater.get_policy()?.risk_economics;
        let fee_basis = order
            .subtotal_minor
            .saturating_sub(order.discount_minor)
            .max(0)
            .saturating_add(order.shipping_minor.max(0));
        let qty_sold: i64 = order
            .items
            .iter()
            .map(|l| l.quantity.max(1))
            .fold(0i64, i64::saturating_add)
            .max(1);
        let is_discovery =
            sales_channel == crate::domain::money::SalesChannel::MarketplaceDiscovery;
        Ok(risk_pol.compute_live_split(
            fee_basis,
            order.total_minor,
            base_channel_fee_minor,
            qty_sold,
            is_discovery,
        ))
    }

    pub(crate) fn compute_live_application_fee_minor(
        &self,
        amount_minor: i64,
        qty_sold: i64,
    ) -> Option<i64> {
        let risk_pol = self.breakwater.get_policy().ok()?.risk_economics;
        let fee = risk_pol
            .compute_live_split(amount_minor, amount_minor, 0, qty_sold.max(1), false)
            .effective_platform_fee_minor;
        (fee > 0 && fee < amount_minor).then_some(fee)
    }

    /// Explicitly grants or updates a merchant's live payment & payout privileges (`PlatformAdmin` only).
    /// Requires verified business/product/pricing/fulfillment evidence and active Connect readiness.
    pub fn approve_merchant_live_payments(
        &self,
        principal: &Principal,
        tenant_id: &str,
        input: ApproveMerchantLiveInput,
    ) -> Result<MerchantAuthorizationRecord, CommerceError> {
        require_breakwater_operator(principal)?;
        if input.reason.trim().is_empty() {
            return Err(CommerceError::BadRequest(
                "approval reason is required".to_string(),
            ));
        }
        let tenant = self.tenants.get_tenant(tenant_id)?;
        if matches!(
            tenant.status,
            TenantStatus::Quarantined | TenantStatus::Suspended
        ) {
            return Err(CommerceError::TenantQuarantined {
                tenant_id: tenant_id.to_string(),
                reason: "cannot approve quarantined or suspended tenant".to_string(),
            });
        }
        let acct = input.approved_connect_account_id.trim();
        if acct.is_empty() || input.charge_mode == ConnectChargeMode::Unconfigured {
            return Err(CommerceError::BadRequest(
                "approved_connect_account_id and explicit charge_mode are required".to_string(),
            ));
        }
        if input.charge_mode == ConnectChargeMode::DirectChargeVerified
            && (input.losses_controller != StripeLossLiabilityController::StripeOwned
                || input.fee_payer != StripeFeePayer::ConnectedAccount)
        {
            return Err(CommerceError::Forbidden(
                "direct_charge_verified_requires_stripe_losses_controller: Direct Charge approval requires verified controller.losses.payments=stripe and controller.fees.payer=account"
                    .to_string(),
            ));
        }
        let bp = self.ops.get_billing_profile(tenant_id).ok_or_else(|| {
            CommerceError::BadRequest(
                "tenant billing profile with verified Connect account must exist before approval"
                    .to_string(),
            )
        })?;
        if bp.connect_account_id.as_deref() != Some(acct) || !bp.connect_charges_enabled {
            return Err(CommerceError::Conflict(
                "Connect account mismatch or charges_enabled is false on tenant billing profile"
                    .to_string(),
            ));
        }
        if input.can_accept_live_payments
            && (!input.verification_evidence.business_verified
                || !input.verification_evidence.product_verified
                || !input.verification_evidence.pricing_verified
                || input
                    .verification_evidence
                    .fulfillment_evidence_ref
                    .as_deref()
                    .is_none_or(|s| s.trim().is_empty()))
        {
            return Err(CommerceError::BadRequest(
                "business, product, pricing, and fulfillment evidence are mandatory before live activation"
                    .to_string(),
            ));
        }

        let now = Utc::now();
        let prior = self
            .breakwater
            .get_merchant_auth(tenant_id)?
            .unwrap_or_else(|| MerchantAuthorizationRecord::default_for_tenant(tenant_id));
        let opening_receipt = input
            .opening_fee_receipt
            .clone()
            .or_else(|| prior.opening_fee_receipt.clone());
        if input.can_accept_live_payments {
            let risk_pol = self.breakwater.get_policy()?.risk_economics;
            let receipt = opening_receipt.as_ref().ok_or_else(|| {
                CommerceError::Forbidden(
                    "store_opening_fee_required: seller must pay the mandatory one-time storefront opening purchase and wait 7 days before live activation"
                        .to_string(),
                )
            })?;
            receipt.validate_eligible_at(
                now,
                risk_pol.store_opening_fee_minor,
                risk_pol.store_opening_seasoning_days,
            )?;
        }
        let mut approved_listings = BTreeMap::new();
        for pid in &input.approved_product_ids {
            let prod = self.catalog.get_product(tenant_id, pid)?;
            screen_prohibited_high_risk_listing(&prod.title, &prod.description)?;
            let unit_price = prod
                .variants
                .first()
                .map(|v| v.price_minor)
                .unwrap_or(prod.base_price_minor);
            let fp = compute_listing_fingerprint(
                tenant_id,
                &prod.product_id,
                prod.version,
                unit_price,
                &prod.currency,
            );
            approved_listings.insert(
                prod.product_id.clone(),
                ProductApprovalSnapshot {
                    product_id: prod.product_id,
                    approved_version: prod.version,
                    approved_price_minor: unit_price,
                    currency: prod.currency,
                    listing_fingerprint: fp,
                    approved_at: now,
                    approved_by: principal.user_id.clone(),
                },
            );
        }

        let owner_emails_canonical: Vec<String> = input
            .owner_emails
            .iter()
            .map(|e| canonical_email_identity(e))
            .filter(|e| !e.is_empty())
            .collect();
        let rec = MerchantAuthorizationRecord {
            tenant_id: tenant_id.to_string(),
            capabilities: MerchantCapabilities {
                can_create_account: true,
                can_create_storefront: true,
                can_create_products: true,
                can_run_test_checkout: true,
                can_accept_live_payments: input.can_accept_live_payments,
                can_increase_limits: false,
                can_receive_platform_payouts: input.can_receive_platform_payouts,
            },
            operator_approved: input.can_accept_live_payments,
            approval_version: prior.approval_version,
            suspended: false,
            quarantined: false,
            suspension_reason: None,
            approved_connect_account_id: Some(acct.to_string()),
            charge_mode: input.charge_mode,
            losses_controller: input.losses_controller,
            fee_payer: input.fee_payer,
            linked_group_id: input
                .linked_group_id
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty()),
            owner_user_ids: input.owner_user_ids,
            owner_emails_canonical,
            seller_budget_minor: input.seller_budget_minor.max(0),
            max_order_minor: input.max_order_minor.max(0),
            approved_listings,
            verification_evidence: input.verification_evidence,
            opening_fee_receipt: opening_receipt,
            needs_rereview: false,
            rereview_reason: None,
            updated_by: principal.user_id.clone(),
            updated_at: now,
        };
        let audit = PolicyAuditEntry {
            audit_id: format!("aud_{}", Uuid::new_v4().simple()),
            actor_id: principal.user_id.clone(),
            action: "approve_merchant_live_payments".to_string(),
            target_scope: format!("tenant:{tenant_id}"),
            reason: input.reason.trim().to_string(),
            prior_state_summary: format!(
                "approved={} budget={} acct={:?}",
                prior.operator_approved,
                prior.seller_budget_minor,
                prior.approved_connect_account_id
            ),
            new_state_summary: format!(
                "approved={} payouts={} budget={} max_order={} acct={} mode={:?}",
                rec.operator_approved,
                rec.capabilities.can_receive_platform_payouts,
                rec.seller_budget_minor,
                rec.max_order_minor,
                acct,
                rec.charge_mode
            ),
            policy_version: self.breakwater.get_policy()?.policy_version,
            occurred_at: now,
        };
        self.breakwater.upsert_merchant_auth(rec, audit)
    }

    /// Immediately suspends live payments globally, cancels eligible provider intents,
    /// and distinguishes provider-confirmed cancellations from unresolved in-flight exposure.
    pub fn suspend_global_live_payments(
        &self,
        principal: &Principal,
        reason: String,
    ) -> Result<SuspensionReport, CommerceError> {
        require_breakwater_operator(principal)?;
        self.execute_scope_suspension(SuspensionScope::Global, &principal.user_id, &reason)
    }

    /// Immediately suspends a single seller's live payments without stopping other approved sellers.
    pub fn suspend_seller_live_payments(
        &self,
        principal: &Principal,
        tenant_id: &str,
        reason: String,
    ) -> Result<SuspensionReport, CommerceError> {
        require_breakwater_operator(principal)?;
        let _ = self.tenants.get_tenant(tenant_id)?;
        self.execute_scope_suspension(
            SuspensionScope::Seller(tenant_id.to_string()),
            &principal.user_id,
            &reason,
        )
    }

    /// Quarantines a seller on credible fraud signals, revokes stale approvals, and executes stop.
    pub fn quarantine_seller_for_fraud(
        &self,
        principal: &Principal,
        tenant_id: &str,
        reason: String,
    ) -> Result<SuspensionReport, CommerceError> {
        require_breakwater_operator(principal)?;
        let _ = self.tenants.set_tenant_status(
            tenant_id,
            TenantStatus::Quarantined,
            Some(reason.clone()),
        )?;
        let mut auth = self
            .breakwater
            .get_merchant_auth(tenant_id)?
            .unwrap_or_else(|| MerchantAuthorizationRecord::default_for_tenant(tenant_id));
        auth.quarantined = true;
        auth.suspended = true;
        auth.operator_approved = false;
        auth.capabilities.can_accept_live_payments = false;
        auth.capabilities.can_receive_platform_payouts = false;
        auth.suspension_reason = Some(reason.clone());
        let now = Utc::now();
        let audit = PolicyAuditEntry {
            audit_id: format!("aud_{}", Uuid::new_v4().simple()),
            actor_id: principal.user_id.clone(),
            action: "quarantine_seller_for_fraud".to_string(),
            target_scope: format!("tenant:{tenant_id}"),
            reason: reason.clone(),
            prior_state_summary: "active_or_pending".to_string(),
            new_state_summary: "quarantined=true suspended=true approved=false".to_string(),
            policy_version: self.breakwater.get_policy()?.policy_version,
            occurred_at: now,
        };
        let _ = self.breakwater.upsert_merchant_auth(auth, audit)?;
        self.execute_scope_suspension(
            SuspensionScope::Seller(tenant_id.to_string()),
            &principal.user_id,
            &reason,
        )
    }

    pub(crate) fn execute_scope_suspension(
        &self,
        scope: SuspensionScope,
        actor_id: &str,
        reason: &str,
    ) -> Result<SuspensionReport, CommerceError> {
        let mut report = self
            .breakwater
            .suspend_and_invalidate_scope(scope, actor_id, reason)?;
        let mut confirmed_cancelled = Vec::new();
        let mut unresolved = Vec::new();
        let mut unresolved_exposure = 0i64;

        for (tid, op_key, intent_id) in &report.provider_cancel_candidate_intents {
            let cancel_ok = self
                .gateways
                .get(&PaymentRail::Stripe)
                .and_then(|gw| {
                    gw.cancel_intent(tid, intent_id, &format!("cancel:{op_key}"))
                        .ok()
                })
                .unwrap_or(false);
            if cancel_ok {
                let _ = self.breakwater.release_reservation_confirmed_terminal(
                    op_key,
                    intent_id,
                    "provider_confirmed_cancel_on_suspension",
                );
                confirmed_cancelled.push(intent_id.clone());
            } else {
                if let Ok(Some(res)) = self.breakwater.get_reservation(op_key) {
                    unresolved_exposure = unresolved_exposure.saturating_add(res.amount_minor);
                }
                unresolved.push(intent_id.clone());
            }
        }
        report.provider_confirmed_cancelled_intents = confirmed_cancelled;
        report.unresolved_in_flight_intents = unresolved;
        report.unresolved_exposure_minor = unresolved_exposure;
        Ok(report)
    }

    /// Operator-confirmed reconciliation for ambiguous or in-flight exposure reservations.
    pub fn reconcile_exposure_reservation(
        &self,
        principal: &Principal,
        input: ReconcileReservationInput,
    ) -> Result<ExposureReservation, CommerceError> {
        require_breakwater_operator(principal)?;
        let res = match input.resolution {
            ReconcileResolution::ConfirmedCaptured => {
                let existing = self
                    .breakwater
                    .get_reservation(&input.operation_key)?
                    .ok_or_else(|| {
                        CommerceError::NotFound(format!(
                            "reservation '{}' not found",
                            input.operation_key
                        ))
                    })?;
                let amt = input.actual_amount_minor.unwrap_or(existing.amount_minor);
                self.breakwater.convert_reservation_to_captured(
                    &input.operation_key,
                    amt,
                    &input.provider_ref,
                )?
            }
            ReconcileResolution::ConfirmedTerminalCancelled => {
                self.breakwater.release_reservation_confirmed_terminal(
                    &input.operation_key,
                    &input.provider_ref,
                    &input.reason,
                )?
            }
        };
        let mut pol = self.breakwater.get_policy()?;
        pol.last_reconciliation_at = Some(Utc::now());
        let audit = PolicyAuditEntry {
            audit_id: format!("aud_{}", Uuid::new_v4().simple()),
            actor_id: principal.user_id.clone(),
            action: "reconcile_exposure_reservation".to_string(),
            target_scope: format!("op:{}", input.operation_key),
            reason: input.reason,
            prior_state_summary: "ambiguous_or_dispatched".to_string(),
            new_state_summary: format!("{:?}", res.status),
            policy_version: pol.policy_version + 1,
            occurred_at: Utc::now(),
        };
        let _ = self.breakwater.update_policy(pol, None, audit)?;
        Ok(res)
    }

    pub fn upsert_incident_case(
        &self,
        principal: &Principal,
        case: PaymentIncidentCase,
    ) -> Result<PaymentIncidentCase, CommerceError> {
        require_breakwater_operator(principal)?;
        self.breakwater.upsert_incident_case(case)
    }

    pub fn append_incident_adjustment(
        &self,
        principal: &Principal,
        case_id: &str,
        adjustment: CaseAdjustmentRecord,
    ) -> Result<(PaymentIncidentCase, bool), CommerceError> {
        require_breakwater_operator(principal)?;
        self.breakwater.append_case_adjustment(case_id, adjustment)
    }

    pub fn list_incident_cases(
        &self,
        principal: &Principal,
        tenant_id: Option<&str>,
    ) -> Result<Vec<PaymentIncidentCase>, CommerceError> {
        require_breakwater_operator(principal)?;
        self.breakwater.list_incident_cases(tenant_id)
    }

    pub fn reconcile_incident_ledger(
        &self,
        principal: &Principal,
        reported_gross_minor: i64,
    ) -> Result<IncidentReconciliationSummary, CommerceError> {
        require_breakwater_operator(principal)?;
        self.breakwater
            .reconcile_incident_ledger(reported_gross_minor)
    }
}
