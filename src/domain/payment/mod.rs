// [LAYER: DOMAIN]
//! Unified Payment Rail State Machine, Legal Transition Guard, and Gateway Telemetry Contracts (0% I/O).

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use crate::domain::breakwater::{ConnectChargeMode, PaymentExecutionMode};
use crate::domain::error::CommerceError;
use crate::domain::money::Money;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PaymentRail {
    #[default]
    Stripe,
    Crypto,
    StoreCredit,
    FreeOrder,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PaymentStatus {
    #[default]
    Created,
    Authorized,
    Captured,
    PartiallyRefunded,
    Refunded,
    Voided,
    Ambiguous,
    Failed,
}

impl PaymentStatus {
    pub fn can_transition_to(self, next: Self) -> bool {
        if self == next {
            return true;
        }
        matches!(
            (self, next),
            (
                Self::Created,
                Self::Authorized | Self::Captured | Self::Ambiguous | Self::Failed | Self::Voided
            ) | (
                Self::Authorized,
                Self::Captured | Self::Voided | Self::Failed | Self::Ambiguous
            ) | (
                Self::Ambiguous,
                Self::Captured | Self::Failed | Self::Voided
            ) | (Self::Captured, Self::PartiallyRefunded | Self::Refunded)
                | (Self::PartiallyRefunded, Self::Refunded)
        )
    }

    pub fn validate_transition(self, next: Self) -> Result<(), CommerceError> {
        if self.can_transition_to(next) {
            Ok(())
        } else {
            Err(CommerceError::Conflict(format!(
                "illegal payment state transition: {self:?} -> {next:?}"
            )))
        }
    }
}

/// Explicit seller Connect routing & Breakwater grant binding attached to payment intents & settlements.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct PaymentRoutingContext {
    #[serde(default)]
    pub execution_mode: PaymentExecutionMode,
    #[serde(default)]
    pub charge_mode: ConnectChargeMode,
    #[serde(default)]
    pub destination_account_id: Option<String>,
    #[serde(default)]
    pub operation_key: Option<String>,
    #[serde(default)]
    pub policy_version: Option<u64>,
    #[serde(default)]
    pub approval_version: Option<u64>,
    #[serde(default)]
    pub listing_fingerprint: Option<String>,
    #[serde(default)]
    pub application_fee_minor: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PaymentIntentRecord {
    pub intent_id: String,
    pub tenant_id: String,
    pub order_id: Option<String>,
    pub owner_scope: String,
    pub rail: PaymentRail,
    pub amount: Money,
    pub status: PaymentStatus,
    pub idempotency_key: String,
    pub cart_snapshot_hash: String,
    #[serde(default)]
    pub routing: PaymentRoutingContext,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PaymentSettlementRequest {
    pub tenant_id: String,
    pub order_id: String,
    pub owner_scope: String,
    pub rail: PaymentRail,
    pub amount: Money,
    pub idempotency_key: String,
    pub existing_intent_id: Option<String>,
    pub simulate_timeout: bool,
    #[serde(default)]
    pub routing: PaymentRoutingContext,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PaymentSettlementResult {
    pub provider_ref: String,
    pub status: PaymentStatus,
    pub settled_minor: i64,
    pub fee_minor: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PaymentRefundRequest {
    pub tenant_id: String,
    pub order_id: String,
    pub provider_ref: String,
    pub amount: Money,
    pub idempotency_key: String,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PaymentWebhookEvent {
    pub event_id: String,
    pub tenant_id: String,
    pub rail: PaymentRail,
    pub order_id: String,
    pub provider_ref: String,
    pub target_status: PaymentStatus,
    pub amount_minor: i64,
    pub currency: String,
    pub timestamp_secs: i64,
}
