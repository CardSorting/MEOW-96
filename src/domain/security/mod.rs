// [LAYER: DOMAIN]
//! Commerce-Only Economic Containment Policy, Reversible Circuit Breakers & Merchant Risk Engine (0% I/O).

pub mod risk;
pub use risk::{
    evaluate_merchant_risk, MerchantRiskAssessment, MerchantRiskInput, RiskDecision, RiskFinding,
    RiskOverrideAction, RiskOverrideRecord,
};

use std::collections::BTreeMap;

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use crate::domain::error::CommerceError;

pub const MAX_THROTTLED_TENANTS: usize = 512;

/// Reversible, CAS-versioned commerce economic containment policy.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct EconomicContainmentPolicy {
    pub revision: u64,
    pub pause_checkouts: bool,
    pub pause_new_carts: bool,
    /// Emergency probabilistic shed percentage (`0..=100`) applied to Standard checkouts.
    pub emergency_shed_percent: u8,
    pub throttled_tenants: BTreeMap<String, String>,
    pub reason: Option<String>,
    pub updated_by: Option<String>,
    pub updated_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct UpdateContainmentRequest {
    #[serde(default)]
    pub expected_revision: Option<u64>,
    #[serde(default)]
    pub pause_checkouts: Option<bool>,
    #[serde(default)]
    pub pause_new_carts: Option<bool>,
    #[serde(default)]
    pub emergency_shed_percent: Option<u8>,
    #[serde(default)]
    pub throttle_tenant_id: Option<String>,
    #[serde(default)]
    pub unthrottle_tenant_id: Option<String>,
    #[serde(default)]
    pub reason: Option<String>,
}

impl EconomicContainmentPolicy {
    pub fn apply_update(
        &mut self,
        req: UpdateContainmentRequest,
        actor_id: &str,
    ) -> Result<(), CommerceError> {
        if let Some(expected) = req.expected_revision {
            if self.revision != expected {
                return Err(CommerceError::Conflict(format!(
                    "containment policy revision conflict: expected {expected}, got {}",
                    self.revision
                )));
            }
        }
        if let Some(v) = req.pause_checkouts {
            self.pause_checkouts = v;
        }
        if let Some(v) = req.pause_new_carts {
            self.pause_new_carts = v;
        }
        if let Some(pct) = req.emergency_shed_percent {
            self.emergency_shed_percent = pct.min(100);
        }
        if let Some(tid) = req.throttle_tenant_id.filter(|s| !s.trim().is_empty()) {
            if self.throttled_tenants.len() >= MAX_THROTTLED_TENANTS
                && !self.throttled_tenants.contains_key(&tid)
            {
                if let Some(first) = self.throttled_tenants.keys().next().cloned() {
                    self.throttled_tenants.remove(&first);
                }
            }
            self.throttled_tenants.insert(
                tid,
                req.reason
                    .clone()
                    .unwrap_or_else(|| "economic_containment".to_string()),
            );
        }
        if let Some(tid) = req.unthrottle_tenant_id.filter(|s| !s.trim().is_empty()) {
            self.throttled_tenants.remove(&tid);
        }
        self.reason = req.reason;
        self.updated_by = Some(actor_id.to_string());
        self.updated_at = Some(Utc::now());
        self.revision = self.revision.saturating_add(1);
        Ok(())
    }

    pub fn enforce_cart_write(&self, tenant_id: &str) -> Result<(), CommerceError> {
        if self.pause_new_carts {
            return Err(CommerceError::Overloaded {
                retry_after_secs: 10,
                message: "cart writes paused by platform economic containment".to_string(),
            });
        }
        if let Some(why) = self.throttled_tenants.get(tenant_id) {
            return Err(CommerceError::RateLimited {
                retry_after_secs: 5,
                message: format!("tenant '{tenant_id}' throttled by containment: {why}"),
            });
        }
        Ok(())
    }

    pub fn enforce_checkout(
        &self,
        tenant_id: &str,
        is_express: bool,
        deterministic_hash: u64,
    ) -> Result<(), CommerceError> {
        if self.pause_checkouts {
            return Err(CommerceError::Overloaded {
                retry_after_secs: 15,
                message: "checkouts paused by platform economic containment".to_string(),
            });
        }
        if let Some(why) = self.throttled_tenants.get(tenant_id) {
            return Err(CommerceError::RateLimited {
                retry_after_secs: 5,
                message: format!("tenant '{tenant_id}' throttled by containment: {why}"),
            });
        }
        // ExpressSettling buyers (already paid PaymentIntents) bypass probabilistic standard shedding.
        if !is_express && self.emergency_shed_percent > 0 {
            let bucket = (deterministic_hash % 100) as u8;
            if bucket < self.emergency_shed_percent {
                return Err(CommerceError::Overloaded {
                    retry_after_secs: 3,
                    message: format!(
                        "checkout shed by {}% emergency containment",
                        self.emergency_shed_percent
                    ),
                });
            }
        }
        Ok(())
    }
}
