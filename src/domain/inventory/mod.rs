// [LAYER: DOMAIN]
//! Variant-Aware Multi-Warehouse Inventory Model, Two-Phase Soft-Hold Leases,
//! and Mathematical Conservation Invariant Verifier (0% I/O).

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use crate::domain::error::CommerceError;

/// Exact composite stock key eliminating GALXAI's product-only variant blindspot.
#[derive(Debug, Clone, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
pub struct SkuKey {
    pub tenant_id: String,
    pub product_id: String,
    pub variant_id: Option<String>,
    pub warehouse_id: String,
}

impl SkuKey {
    pub fn new(
        tenant_id: impl Into<String>,
        product_id: impl Into<String>,
        variant_id: Option<String>,
        warehouse_id: impl Into<String>,
    ) -> Self {
        let vid = variant_id
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());
        Self {
            tenant_id: tenant_id.into(),
            product_id: product_id.into(),
            variant_id: vid,
            warehouse_id: warehouse_id.into(),
        }
    }

    pub fn stripe_key(&self) -> String {
        format!(
            "{}:{}:{}:{}",
            self.tenant_id,
            self.product_id,
            self.variant_id.as_deref().unwrap_or("_"),
            self.warehouse_id
        )
    }
}

/// Authoritative stock bucket maintaining `on_hand == available + reserved` (>= 0).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StockBucket {
    pub key: SkuKey,
    pub on_hand: i64,
    pub reserved: i64,
    pub committed_total: i64,
    pub version: u64,
    pub updated_at: DateTime<Utc>,
}

impl StockBucket {
    pub fn available(&self) -> i64 {
        self.on_hand.saturating_sub(self.reserved).max(0)
    }

    pub fn verify_invariant(&self) -> Result<(), CommerceError> {
        if self.on_hand < 0 || self.reserved < 0 || self.reserved > self.on_hand {
            return Err(CommerceError::InvariantViolation(format!(
                "stock conservation violated for {}: on_hand={}, reserved={}",
                self.key.stripe_key(),
                self.on_hand,
                self.reserved
            )));
        }
        Ok(())
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum HoldStatus {
    Active,
    Committed,
    Released,
    Expired,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StockHold {
    pub hold_id: String,
    pub fence_token: u64,
    pub tenant_id: String,
    pub owner_scope: String,
    pub order_id: Option<String>,
    pub key: SkuKey,
    pub quantity: i64,
    pub status: HoldStatus,
    pub expires_at: DateTime<Utc>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum MovementKind {
    Restock,
    Hold,
    Commit,
    Release,
    ExpireRelease,
    TransferOut,
    TransferIn,
    RefundRestock,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InventoryMovement {
    pub movement_id: String,
    pub key: SkuKey,
    pub kind: MovementKind,
    pub delta: i64,
    pub reference_id: Option<String>,
    pub actor_id: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConservationReport {
    pub healthy: bool,
    pub buckets_checked: usize,
    pub active_holds_checked: usize,
    pub violations: Vec<String>,
}
