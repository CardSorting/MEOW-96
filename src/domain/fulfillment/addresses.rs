// [LAYER: DOMAIN]
//! Bounded Multi-Tenant Buyer Address Book Value Objects (0% I/O).

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use crate::domain::order::ShippingAddress;

pub const MAX_SAVED_ADDRESSES_PER_BUYER: usize = 16;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SavedAddress {
    pub address_id: String,
    pub tenant_id: String,
    pub owner_scope: String,
    pub label: String,
    pub recipient_name: String,
    pub address: ShippingAddress,
    pub is_default: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}
