// [LAYER: PLUMBING]
//! Stateless leaf plumbing utilities (zero upward imports, 0% I/O).

pub mod adaptive_math;
pub mod crc32;
pub mod crypto;
pub mod io_loop_guard;
pub mod sync;
pub mod telemetry;

use std::time::{SystemTime, UNIX_EPOCH};

pub use crc32::{crc32_ieee, crc32_update};
pub use crypto::{fnv1a_128_parts, fnv1a_64, fnv1a_64_parts};

/// Current UTC wall-clock timestamp in milliseconds since Unix epoch.
#[inline]
pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis().min(u64::MAX as u128) as u64)
        .unwrap_or(0)
}
