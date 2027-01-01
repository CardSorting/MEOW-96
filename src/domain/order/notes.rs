// [LAYER: DOMAIN]
//! Bounded Multi-Tenant Order Support Notes & Audit Timeline Value Objects (0% I/O).

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

pub const MAX_NOTES_PER_ORDER: usize = 64;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OrderNoteRecord {
    pub note_id: String,
    pub tenant_id: String,
    pub order_id: String,
    pub author_id: String,
    pub body: String,
    pub internal_only: bool,
    pub created_at: DateTime<Utc>,
}
