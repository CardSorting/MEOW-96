// [LAYER: CORE]
//! Bounded Runtime Sweeper (`RuntimeSweeper`) guarded by `IoCycleGuard` so maintenance sweeps
//! of expired inventory holds, stale carts, and rate-limiter buckets can never spiral unboundedly.

use std::sync::Arc;

use chrono::Utc;
use serde::{Deserialize, Serialize};

use crate::domain::interfaces::{ICartStore, IInventoryStore};
use crate::plumbing::io_loop_guard::{IoCycleBudget, IoCycleGuard};
use crate::plumbing::sync::SlidingWindowRateLimiter;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SweepReport {
    pub expired_holds_released: usize,
    pub guest_carts_evicted: usize,
    pub member_carts_evicted: usize,
    pub rate_limit_buckets_pruned: usize,
    pub guard_tripped: Option<String>,
}

#[derive(Clone)]
pub struct RuntimeSweeper {
    inventory: Arc<dyn IInventoryStore>,
    carts: Arc<dyn ICartStore>,
    rate_limiter: Arc<SlidingWindowRateLimiter>,
}

impl RuntimeSweeper {
    pub fn new(
        inventory: Arc<dyn IInventoryStore>,
        carts: Arc<dyn ICartStore>,
        rate_limiter: Arc<SlidingWindowRateLimiter>,
    ) -> Self {
        Self {
            inventory,
            carts,
            rate_limiter,
        }
    }

    pub fn sweep_once(
        &self,
        max_guest_cart_idle_secs: u64,
        max_member_cart_idle_secs: u64,
    ) -> SweepReport {
        let mut guard = IoCycleGuard::new(IoCycleBudget::default());
        let mut report = SweepReport {
            expired_holds_released: 0,
            guest_carts_evicted: 0,
            member_carts_evicted: 0,
            rate_limit_buckets_pruned: 0,
            guard_tripped: None,
        };

        if guard.try_record_read(4_096).is_ok() {
            let released = self.inventory.sweep_expired_holds(Utc::now());
            report.expired_holds_released = released;
            let _ = guard.try_record_write((released as u64) * 128, (released as u64) * 128);
            let _ = guard.try_record_progress(true);
        }

        if guard.tripped_reason().is_none() && guard.try_record_read(4_096).is_ok() {
            let (g, m) = self
                .carts
                .sweep_stale(max_guest_cart_idle_secs, max_member_cart_idle_secs);
            report.guest_carts_evicted = g;
            report.member_carts_evicted = m;
            let total = (g + m) as u64;
            let _ = guard.try_record_write(total * 128, total * 128);
            let _ = guard.try_record_progress(true);
        }

        if guard.tripped_reason().is_none() && guard.try_record_read(2_048).is_ok() {
            report.rate_limit_buckets_pruned = self.rate_limiter.sweep_expired();
            let _ = guard.try_record_progress(true);
        }

        report.guard_tripped = guard.tripped_reason().map(ToString::to_string);
        report
    }
}
