// [LAYER: CORE]
//! Deterministic Multi-Tenant Merchant Risk Assessment, PlatformAdmin Risk Overrides,
//! and SSRF-Guarded Outbound Webhook Endpoint Subscriptions on `CommerceKernel`.

use chrono::Utc;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::core::commerce_kernel::CommerceKernel;
use crate::domain::error::CommerceError;
use crate::domain::fulfillment::{
    mask_key_last4, validate_webhook_target_url, CommerceEventKind, WebhookEndpointRecord,
    WebhookEndpointSummary,
};
use crate::domain::order::compute_merchant_analytics;
use crate::domain::security::{
    evaluate_merchant_risk, MerchantRiskAssessment, MerchantRiskInput, RiskOverrideAction,
    RiskOverrideRecord,
};
use crate::domain::tenant::{authorize, Permission, Principal, TenantRole};
use crate::plumbing::crypto::sha256_hex;

#[derive(Debug, Clone, Deserialize)]
pub struct SetRiskOverrideInput {
    pub action: RiskOverrideAction,
    pub reason: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreateWebhookEndpointInput {
    pub target_url: String,
    pub subscribed_events: Vec<CommerceEventKind>,
}

#[derive(Debug, Clone, Serialize)]
pub struct CreatedWebhookEndpointOutcome {
    pub endpoint: WebhookEndpointSummary,
    /// One-time plaintext HMAC signing secret (only SHA-256 hash is stored at rest).
    pub signing_secret: String,
}

impl CommerceKernel {
    /// Evaluates live deterministic merchant risk across lifecycle, refund bps, ops exceptions,
    /// dead-letter outbox backlog, and Connect payout readiness.
    pub fn assess_merchant_risk(
        &self,
        principal: &Principal,
        tenant_id: &str,
    ) -> Result<MerchantRiskAssessment, CommerceError> {
        authorize(principal, tenant_id, Permission::OrdersReadAll)?;
        let tenant = self.tenants.get_tenant(tenant_id)?;
        let orders = self.orders.export_all_orders(tenant_id);
        let open_exceptions_count = self.ops.list_exceptions(tenant_id, true, 500).len();
        let analytics = compute_merchant_analytics(
            tenant_id,
            tenant.default_currency.as_str(),
            &orders,
            open_exceptions_count,
            0,
            0,
            Vec::new(),
        );
        let dead_letter_outbox_count = self
            .ops
            .list_outbox_events(tenant_id, true, 500)
            .into_iter()
            .filter(|e| e.dead_lettered)
            .count();
        let default_payouts_ready =
            self.default_execution_mode != crate::domain::breakwater::PaymentExecutionMode::Live;
        let connect_payouts_enabled = self
            .ops
            .get_billing_profile(tenant_id)
            .map(|bp| bp.connect_payouts_enabled)
            .unwrap_or(default_payouts_ready);
        let active_override = self.ops.get_risk_override(tenant_id);

        Ok(evaluate_merchant_risk(&MerchantRiskInput {
            tenant_id: tenant_id.to_string(),
            tenant_status: tenant.status,
            total_orders: analytics.total_orders,
            refund_rate_bps: analytics.refund_rate_bps,
            open_exceptions_count,
            dead_letter_outbox_count,
            connect_payouts_enabled,
            active_override,
        }))
    }

    /// Sets an auditable PlatformAdmin risk override (`allow_override` or `force_block`).
    pub fn set_merchant_risk_override(
        &self,
        principal: &Principal,
        tenant_id: &str,
        input: SetRiskOverrideInput,
    ) -> Result<RiskOverrideRecord, CommerceError> {
        if principal.role != TenantRole::PlatformAdmin {
            return Err(CommerceError::Forbidden(
                "only PlatformAdmin may set merchant risk overrides".to_string(),
            ));
        }
        if input.reason.trim().is_empty() {
            return Err(CommerceError::BadRequest(
                "override reason is required".to_string(),
            ));
        }
        let _ = self.tenants.get_tenant(tenant_id)?;
        self.ops.save_risk_override(RiskOverrideRecord {
            tenant_id: tenant_id.to_string(),
            action: input.action,
            reason: input.reason.trim().to_string(),
            actor_id: principal.user_id.clone(),
            updated_at: Utc::now(),
        })
    }

    /// Registers an SSRF-validated HTTPS outbound webhook endpoint and issues a one-time secret.
    pub fn create_webhook_endpoint(
        &self,
        principal: &Principal,
        tenant_id: &str,
        input: CreateWebhookEndpointInput,
    ) -> Result<CreatedWebhookEndpointOutcome, CommerceError> {
        authorize(principal, tenant_id, Permission::OrdersWrite)?;
        if input.subscribed_events.is_empty() {
            return Err(CommerceError::BadRequest(
                "at least one subscribed_events kind is required".to_string(),
            ));
        }
        let target_url = validate_webhook_target_url(&input.target_url)?;
        let signing_secret = format!("whsec_{}", Uuid::new_v4().simple());
        let now = Utc::now();
        let rec = self.ops.save_webhook_endpoint(WebhookEndpointRecord {
            endpoint_id: format!("whe_{}", Uuid::new_v4().simple()),
            tenant_id: tenant_id.to_string(),
            target_url,
            subscribed_events: input.subscribed_events,
            secret_hash: sha256_hex(signing_secret.as_bytes()),
            secret_last4: mask_key_last4(&signing_secret),
            active: true,
            created_at: now,
            updated_at: now,
        })?;
        Ok(CreatedWebhookEndpointOutcome {
            endpoint: WebhookEndpointSummary::from_record(&rec),
            signing_secret,
        })
    }

    pub fn list_webhook_endpoints(
        &self,
        principal: &Principal,
        tenant_id: &str,
    ) -> Result<Vec<WebhookEndpointSummary>, CommerceError> {
        authorize(principal, tenant_id, Permission::OrdersReadAll)?;
        Ok(self
            .ops
            .list_webhook_endpoints(tenant_id)
            .iter()
            .map(WebhookEndpointSummary::from_record)
            .collect())
    }

    pub fn delete_webhook_endpoint(
        &self,
        principal: &Principal,
        tenant_id: &str,
        endpoint_id: &str,
    ) -> Result<(), CommerceError> {
        authorize(principal, tenant_id, Permission::OrdersWrite)?;
        self.ops.delete_webhook_endpoint(tenant_id, endpoint_id)
    }
}
