// [LAYER: DOMAIN]
//! Tenant-Scoped, HMAC-SHA256 Signed Commerce Event Outbox Value Objects (0% I/O).

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use crate::plumbing::crypto::{encode_hex_32, hmac_sha256_slices};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CommerceEventKind {
    OrderConfirmed,
    OrderRefunded,
    OrderDisputed,
    ReturnCompleted,
    ShipmentDelivered,
    PayoutSettled,
}

impl CommerceEventKind {
    #[inline]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::OrderConfirmed => "order_confirmed",
            Self::OrderRefunded => "order_refunded",
            Self::OrderDisputed => "order_disputed",
            Self::ReturnCompleted => "return_completed",
            Self::ShipmentDelivered => "shipment_delivered",
            Self::PayoutSettled => "payout_settled",
        }
    }
}

pub const MAX_OUTBOX_DELIVERY_ATTEMPTS: u32 = 5;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CommerceEventRecord {
    pub event_id: String,
    pub tenant_id: String,
    pub kind: CommerceEventKind,
    pub aggregate_id: String,
    pub payload_json: String,
    pub signature_hmac_sha256: String,
    pub acked: bool,
    pub created_at: DateTime<Utc>,
    pub acked_at: Option<DateTime<Utc>>,
    #[serde(default)]
    pub delivery_attempts: u32,
    #[serde(default)]
    pub last_error: Option<String>,
    #[serde(default)]
    pub dead_lettered: bool,
}

/// Signs an outbound commerce event payload using streaming HMAC-SHA256 (`{event_id}.{payload}`, 0 concat alloc).
pub fn sign_commerce_event_payload(secret: &str, event_id: &str, payload_json: &str) -> String {
    let digest = hmac_sha256_slices(
        secret.as_bytes(),
        &[event_id.as_bytes(), b".", payload_json.as_bytes()],
    );
    let hex_buf = encode_hex_32(&digest);
    String::from_utf8(hex_buf.to_vec()).expect("valid ascii hex")
}
