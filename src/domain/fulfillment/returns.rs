// [LAYER: DOMAIN]
//! Return Merchandise Authorization (RMA) Lifecycle Value Objects (0% I/O).

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ReturnStatus {
    #[default]
    Requested,
    Approved,
    Rejected,
    Completed,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ReturnResolution {
    Approve,
    Reject,
    ReceiveAndRefund,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ReturnLineItem {
    pub line_id: String,
    pub quantity: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReturnRecord {
    pub return_id: String,
    pub tenant_id: String,
    pub order_id: String,
    pub owner_scope: String,
    pub items: Vec<ReturnLineItem>,
    pub reason: String,
    pub status: ReturnStatus,
    pub to_store_credit: bool,
    pub restock: bool,
    pub refund_minor: i64,
    pub processed_by: Option<String>,
    pub resolution_note: Option<String>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}
