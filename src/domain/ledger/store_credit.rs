// [LAYER: DOMAIN]
//! Auditable Customer Store-Credit Wallet Ledger Value Objects (0% I/O).

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use crate::domain::money::CurrencyCode;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum StoreCreditTxKind {
    Issue,
    Redeem,
    RefundCredit,
    Reversal,
    Adjustment,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StoreCreditEntry {
    pub entry_id: String,
    pub tenant_id: String,
    pub owner_scope: String,
    pub currency: CurrencyCode,
    pub kind: StoreCreditTxKind,
    pub delta_minor: i64,
    pub balance_after_minor: i64,
    pub reference_id: String,
    pub memo: String,
    pub reversed_by_entry_id: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StoreCreditAccountSummary {
    pub tenant_id: String,
    pub owner_scope: String,
    pub currency: CurrencyCode,
    pub balance_minor: i64,
    pub entries: Vec<StoreCreditEntry>,
}
