// [LAYER: DOMAIN]
//! SHA-256-Hashed Multi-Tenant Gift Cards / Prepaid Vouchers Value Objects (0% I/O).
//! Plaintext gift-card codes are NEVER persisted at rest — only `code_hash` + `last4`.

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use crate::domain::money::CurrencyCode;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum GiftCardStatus {
    #[default]
    Active,
    Depleted,
    Disabled,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GiftCardRecord {
    pub card_id: String,
    pub tenant_id: String,
    pub code_hash: String,
    pub last4: String,
    pub currency: CurrencyCode,
    pub initial_minor: i64,
    pub balance_minor: i64,
    pub status: GiftCardStatus,
    pub recipient_email: Option<String>,
    pub expires_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize)]
pub struct IssuedGiftCardResponse {
    pub card: GiftCardRecord,
    /// Returned strictly once upon issuance; never persisted in plaintext.
    pub plaintext_code: String,
}
