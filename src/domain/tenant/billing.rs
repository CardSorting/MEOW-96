// [LAYER: DOMAIN]
//! Multi-Tenant Pure-Commerce Subscription Tier & Connect Payout Readiness Profile (0% AI, 0% I/O).

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CommercePlanTier {
    #[default]
    Starter,
    Growth,
    Enterprise,
}

impl CommercePlanTier {
    pub fn default_platform_fee_bps(self) -> i64 {
        match self {
            Self::Starter => 250,
            Self::Growth => 150,
            Self::Enterprise => 75,
        }
    }

    pub fn max_active_products(self) -> usize {
        match self {
            Self::Starter => 100,
            Self::Growth => 5_000,
            Self::Enterprise => 100_000,
        }
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SubscriptionStatus {
    #[default]
    Free,
    Trialing,
    Active,
    PastDue,
    Paused,
    Cancelled,
}

impl SubscriptionStatus {
    pub fn is_entitled(self) -> bool {
        matches!(
            self,
            Self::Free | Self::Trialing | Self::Active | Self::PastDue
        )
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TenantBillingProfile {
    pub tenant_id: String,
    pub plan_tier: CommercePlanTier,
    pub subscription_status: SubscriptionStatus,
    pub connect_account_id: Option<String>,
    pub connect_charges_enabled: bool,
    pub connect_payouts_enabled: bool,
    pub cancel_at_period_end: bool,
    pub updated_at: DateTime<Utc>,
}

impl TenantBillingProfile {
    pub fn default_for_tenant(tenant_id: &str) -> Self {
        Self {
            tenant_id: tenant_id.to_string(),
            plan_tier: CommercePlanTier::Starter,
            subscription_status: SubscriptionStatus::Active,
            connect_account_id: None,
            connect_charges_enabled: true,
            connect_payouts_enabled: true,
            cancel_at_period_end: false,
            updated_at: Utc::now(),
        }
    }
}
