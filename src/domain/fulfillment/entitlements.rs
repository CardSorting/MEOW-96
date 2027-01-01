// [LAYER: DOMAIN]
//! Digital Product Entitlements & Download License Grants (0% I/O).

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum EntitlementStatus {
    #[default]
    Active,
    Revoked,
    Expired,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DigitalEntitlement {
    pub entitlement_id: String,
    pub tenant_id: String,
    pub order_id: String,
    pub line_id: String,
    pub product_id: String,
    pub variant_id: Option<String>,
    pub owner_scope: String,
    pub license_key_hash: String,
    pub download_count: u32,
    pub max_downloads: u32,
    pub status: EntitlementStatus,
    pub revoked_reason: Option<String>,
    pub granted_at: DateTime<Utc>,
    pub revoked_at: Option<DateTime<Utc>>,
}
