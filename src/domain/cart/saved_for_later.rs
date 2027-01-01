// [LAYER: DOMAIN]
//! Bounded Buyer Saved-for-Later Shelf & Signed Abandoned-Cart Recovery Token Value Objects (0% I/O).

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

use crate::plumbing::crypto::{constant_time_eq, hmac_sha256_hex};

pub const MAX_SAVED_FOR_LATER_PER_BUYER: usize = 64;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SavedForLaterItem {
    pub item_id: String,
    pub tenant_id: String,
    pub owner_scope: String,
    pub product_id: String,
    pub variant_id: Option<String>,
    pub quantity: i64,
    pub saved_at: DateTime<Utc>,
}

/// Generates a stateless, tenant-bound HMAC-SHA256 abandoned-cart recovery token (`{exp_unix}.{sig}`).
pub fn sign_cart_recovery_token(
    tenant_secret: &str,
    tenant_id: &str,
    source_owner_scope: &str,
    expires_at_unix: i64,
) -> String {
    let payload = format!("recover|{tenant_id}|{source_owner_scope}|{expires_at_unix}");
    let sig = hmac_sha256_hex(tenant_secret.as_bytes(), payload.as_bytes());
    format!("{expires_at_unix}.{sig}")
}

/// Verifies a cart recovery token in constant time and enforces expiration.
pub fn verify_cart_recovery_token(
    tenant_secret: &str,
    tenant_id: &str,
    source_owner_scope: &str,
    token: &str,
    now_unix: i64,
) -> bool {
    let Some((exp_str, sig)) = token.trim().split_once('.') else {
        return false;
    };
    let Ok(exp_unix) = exp_str.parse::<i64>() else {
        return false;
    };
    if now_unix > exp_unix {
        return false;
    }
    let payload = format!("recover|{tenant_id}|{source_owner_scope}|{exp_unix}");
    let expected = hmac_sha256_hex(tenant_secret.as_bytes(), payload.as_bytes());
    constant_time_eq(sig.as_bytes(), expected.as_bytes())
}
