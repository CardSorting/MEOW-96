// [LAYER: CORE]
//! 6-Lane Adaptive Fair-Share Bulkhead (`LaneBulkhead`) + `WorkloadIsolationEngine`:
//! - Per-tenant fair-share concurrency caps (blocks noisy-neighbor starvation)
//! - Netflix Gradient2 + AIMD adaptive concurrency (`1.8x` baseline RTT inflation proactive backoff)
//! - Half-Open Circuit Breaker (fast-fails during outages, admits 1 probe after cooldown)
//! - Lock-free CAS slot acquisition with panic-safe RAII `LanePermit`.

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use parking_lot::Mutex;
use tokio::sync::Notify;

use crate::domain::workload::{
    BulkheadRejection, LaneBulkheadPolicy, LaneCircuitState, LaneSaturationSnapshot, WorkloadLane,
};
use crate::plumbing::adaptive_math::{compute_gradient2_aimd, Gradient2StepInput};
use crate::plumbing::now_ms;

struct AdaptiveState {
    effective_limit: usize,
    baseline_rtt_ms: f64,
    short_rtt_ms: f64,
    consecutive_failures: u32,
    breaker_open_until_ms: Option<u64>,
    half_open_probe_in_flight: bool,
    circuit_trips_total: u64,
    last_adjustment_reason: &'static str,
}

struct LaneBulkheadInner {
    lane: WorkloadLane,
    policy: LaneBulkheadPolicy,
    tenants: Mutex<HashMap<String, usize>>,
    adaptive: Mutex<AdaptiveState>,
    notify: Notify,
    active: AtomicUsize,
    queued: AtomicUsize,
    admitted_total: AtomicU64,
    rejected_total: AtomicU64,
    coalesced_total: AtomicU64,
}

impl LaneBulkheadInner {
    fn circuit_state_locked(&self, st: &AdaptiveState, now: u64) -> LaneCircuitState {
        match st.breaker_open_until_ms {
            Some(until) if now < until => LaneCircuitState::Open,
            Some(_) => LaneCircuitState::HalfOpen,
            None => LaneCircuitState::Closed,
        }
    }

    fn try_claim_tenant(&self, tenant_id: &str) -> Result<(), usize> {
        let mut guard = self.tenants.lock();
        if let Some(cur) = guard.get_mut(tenant_id) {
            if *cur >= self.policy.max_per_tenant_inflight {
                return Err(*cur);
            }
            *cur += 1;
            return Ok(());
        }
        if self.policy.max_per_tenant_inflight == 0 {
            return Err(0);
        }
        guard.insert(tenant_id.to_string(), 1);
        Ok(())
    }

    fn release_tenant(&self, tenant_id: &str) {
        let mut guard = self.tenants.lock();
        if let Some(cur) = guard.get_mut(tenant_id) {
            if *cur <= 1 {
                guard.remove(tenant_id);
            } else {
                *cur -= 1;
            }
        }
    }

    fn try_acquire_global(&self, now: u64) -> Result<bool, Option<u64>> {
        let (limit, is_probe) = {
            let mut st = self.adaptive.lock();
            if let Some(until) = st.breaker_open_until_ms {
                if now < until {
                    return Err(Some(until.saturating_sub(now)));
                }
                if st.half_open_probe_in_flight {
                    return Err(Some(200));
                }
                st.half_open_probe_in_flight = true;
                (1usize, true)
            } else {
                (st.effective_limit.max(1), false)
            }
        };

        let mut cur = self.active.load(Ordering::Acquire);
        loop {
            if cur >= limit {
                if is_probe {
                    self.adaptive.lock().half_open_probe_in_flight = false;
                }
                return Err(None);
            }
            match self.active.compare_exchange_weak(
                cur,
                cur + 1,
                Ordering::AcqRel,
                Ordering::Acquire,
            ) {
                Ok(_) => return Ok(is_probe),
                Err(next) => cur = next,
            }
        }
    }

    fn record_outcome(&self, succeeded: bool, throttled: bool, latency_ms: f64, is_probe: bool) {
        let now = now_ms();
        let queued = self.queued.load(Ordering::Acquire);
        let mut st = self.adaptive.lock();
        if is_probe {
            st.half_open_probe_in_flight = false;
            if succeeded && !throttled {
                st.breaker_open_until_ms = None;
                st.consecutive_failures = 0;
                st.last_adjustment_reason = "half_open_probe_closed";
            } else {
                st.breaker_open_until_ms =
                    Some(now.saturating_add(self.policy.breaker_cooldown_ms));
                st.circuit_trips_total = st.circuit_trips_total.saturating_add(1);
                st.last_adjustment_reason = "half_open_probe_reopened";
            }
        } else if succeeded && !throttled {
            st.consecutive_failures = 0;
            // Exponential moving averages for baseline (slow) & short-window (fast) RTT.
            let sample = latency_ms.max(0.5);
            if st.baseline_rtt_ms <= 0.0 {
                st.baseline_rtt_ms = sample;
                st.short_rtt_ms = sample;
            } else {
                st.baseline_rtt_ms = st.baseline_rtt_ms * 0.95 + sample * 0.05;
                st.short_rtt_ms = st.short_rtt_ms * 0.70 + sample * 0.30;
            }
        } else {
            st.consecutive_failures = st.consecutive_failures.saturating_add(1);
            if st.consecutive_failures >= self.policy.breaker_threshold.max(1) {
                st.breaker_open_until_ms =
                    Some(now.saturating_add(self.policy.breaker_cooldown_ms));
                st.circuit_trips_total = st.circuit_trips_total.saturating_add(1);
                st.last_adjustment_reason = "circuit_breaker_tripped";
            }
        }

        let step = compute_gradient2_aimd(Gradient2StepInput {
            current_limit: st.effective_limit,
            min_limit: self.policy.min_global_inflight,
            max_limit: self.policy.max_global_inflight,
            baseline_rtt_ms: st.baseline_rtt_ms,
            short_rtt_ms: st.short_rtt_ms,
            queued_waiters: queued,
            throttled,
            succeeded,
        });
        st.effective_limit = step.next_limit;
        if st.breaker_open_until_ms.is_none() {
            st.last_adjustment_reason = step.reason;
        }
    }
}

/// Cancellation-safe RAII rollback guard ensuring async task drop during bulkhead
/// wait NEVER leaks a claimed per-tenant slot or `queued` counter.
struct PendingAcquireGuard<'a> {
    inner: &'a LaneBulkheadInner,
    tenant_id: &'a str,
    tenant_armed: bool,
    queued_armed: bool,
}

impl<'a> PendingAcquireGuard<'a> {
    fn new(inner: &'a LaneBulkheadInner, tenant_id: &'a str) -> Self {
        Self {
            inner,
            tenant_id,
            tenant_armed: true,
            queued_armed: false,
        }
    }

    fn enter_queue(&mut self) {
        self.inner.queued.fetch_add(1, Ordering::AcqRel);
        self.queued_armed = true;
    }

    fn leave_queue(&mut self) {
        if self.queued_armed {
            self.queued_armed = false;
            self.inner.queued.fetch_sub(1, Ordering::AcqRel);
        }
    }

    fn disarm(mut self) {
        self.leave_queue();
        self.tenant_armed = false;
    }
}

impl Drop for PendingAcquireGuard<'_> {
    fn drop(&mut self) {
        if self.queued_armed {
            self.queued_armed = false;
            self.inner.queued.fetch_sub(1, Ordering::AcqRel);
        }
        if self.tenant_armed {
            self.tenant_armed = false;
            self.inner.release_tenant(self.tenant_id);
        }
    }
}

/// Panic-safe RAII permit bound to a specific workload lane and tenant.
pub struct LanePermit {
    inner: Arc<LaneBulkheadInner>,
    tenant_id: String,
    started_at: Instant,
    is_probe: bool,
    recorded: AtomicBool,
}

impl LanePermit {
    pub fn mark_success(&self) {
        if !self.recorded.swap(true, Ordering::AcqRel) {
            let ms = self.started_at.elapsed().as_secs_f64() * 1_000.0;
            self.inner.record_outcome(true, false, ms, self.is_probe);
        }
    }

    pub fn mark_failure(&self, throttled: bool) {
        if !self.recorded.swap(true, Ordering::AcqRel) {
            let ms = self.started_at.elapsed().as_secs_f64() * 1_000.0;
            self.inner
                .record_outcome(false, throttled, ms, self.is_probe);
        }
    }

    /// Records failure for infrastructure/provider/overloaded errors while treating
    /// caller validation errors (`4xx`) as healthy lane execution.
    pub fn record_commerce_error(&self, err: &crate::domain::error::CommerceError) {
        match err {
            crate::domain::error::CommerceError::Overloaded { .. }
            | crate::domain::error::CommerceError::RateLimited { .. } => {
                self.mark_failure(true);
            }
            crate::domain::error::CommerceError::PaymentProvider(_)
            | crate::domain::error::CommerceError::Internal(_)
            | crate::domain::error::CommerceError::InvariantViolation(_) => {
                self.mark_failure(false);
            }
            _ => self.mark_success(),
        }
    }
}

impl Drop for LanePermit {
    fn drop(&mut self) {
        if !self.recorded.swap(true, Ordering::AcqRel) {
            let ms = self.started_at.elapsed().as_secs_f64() * 1_000.0;
            self.inner.record_outcome(true, false, ms, self.is_probe);
        }
        self.inner.active.fetch_sub(1, Ordering::AcqRel);
        self.inner.release_tenant(&self.tenant_id);
        self.inner.notify.notify_one();
    }
}

/// Per-lane adaptive fair-share bulkhead.
#[derive(Clone)]
pub struct LaneBulkhead {
    inner: Arc<LaneBulkheadInner>,
}

impl LaneBulkhead {
    pub fn new(lane: WorkloadLane, policy: LaneBulkheadPolicy) -> Self {
        Self {
            inner: Arc::new(LaneBulkheadInner {
                lane,
                policy,
                tenants: Mutex::new(HashMap::new()),
                adaptive: Mutex::new(AdaptiveState {
                    effective_limit: policy.max_global_inflight.max(1),
                    baseline_rtt_ms: 0.0,
                    short_rtt_ms: 0.0,
                    consecutive_failures: 0,
                    breaker_open_until_ms: None,
                    half_open_probe_in_flight: false,
                    circuit_trips_total: 0,
                    last_adjustment_reason: "initialized",
                }),
                notify: Notify::new(),
                active: AtomicUsize::new(0),
                queued: AtomicUsize::new(0),
                admitted_total: AtomicU64::new(0),
                rejected_total: AtomicU64::new(0),
                coalesced_total: AtomicU64::new(0),
            }),
        }
    }

    pub async fn acquire(&self, tenant_id: &str) -> Result<LanePermit, BulkheadRejection> {
        if self.inner.try_claim_tenant(tenant_id).is_err() {
            self.inner.rejected_total.fetch_add(1, Ordering::Relaxed);
            return Err(BulkheadRejection {
                lane: self.inner.lane,
                per_tenant_capped: true,
                circuit_open: false,
                retry_after_secs: self.inner.policy.retry_after_secs.max(1),
                message: format!(
                    "lane '{}' per-tenant concurrency cap ({}) reached",
                    self.inner.lane.as_str(),
                    self.inner.policy.max_per_tenant_inflight
                ),
            });
        }

        let mut pending_guard = PendingAcquireGuard::new(&self.inner, tenant_id);
        let deadline = Instant::now() + Duration::from_millis(self.inner.policy.queue_wait_ms);
        loop {
            match self.inner.try_acquire_global(now_ms()) {
                Ok(is_probe) => {
                    pending_guard.disarm();
                    self.inner.admitted_total.fetch_add(1, Ordering::Relaxed);
                    return Ok(LanePermit {
                        inner: Arc::clone(&self.inner),
                        tenant_id: tenant_id.to_string(),
                        started_at: Instant::now(),
                        is_probe,
                        recorded: AtomicBool::new(false),
                    });
                }
                Err(Some(open_remaining_ms)) => {
                    drop(pending_guard);
                    self.inner.rejected_total.fetch_add(1, Ordering::Relaxed);
                    return Err(BulkheadRejection {
                        lane: self.inner.lane,
                        per_tenant_capped: false,
                        circuit_open: true,
                        retry_after_secs: (open_remaining_ms / 1_000).max(1),
                        message: format!(
                            "lane '{}' circuit breaker open",
                            self.inner.lane.as_str()
                        ),
                    });
                }
                Err(None) => {
                    let now_inst = Instant::now();
                    if now_inst >= deadline {
                        drop(pending_guard);
                        self.inner.rejected_total.fetch_add(1, Ordering::Relaxed);
                        return Err(BulkheadRejection {
                            lane: self.inner.lane,
                            per_tenant_capped: false,
                            circuit_open: false,
                            retry_after_secs: self.inner.policy.retry_after_secs.max(1),
                            message: format!(
                                "lane '{}' global concurrency saturated",
                                self.inner.lane.as_str()
                            ),
                        });
                    }
                    pending_guard.enter_queue();
                    let remaining = deadline.saturating_duration_since(now_inst);
                    let _ = tokio::time::timeout(remaining, self.inner.notify.notified()).await;
                    pending_guard.leave_queue();
                }
            }
        }
    }

    pub fn record_coalesced(&self) {
        self.inner.coalesced_total.fetch_add(1, Ordering::Relaxed);
    }

    pub fn queued_depth(&self) -> usize {
        self.inner.queued.load(Ordering::Acquire)
    }

    pub fn snapshot(&self) -> LaneSaturationSnapshot {
        let now = now_ms();
        let st = self.inner.adaptive.lock();
        LaneSaturationSnapshot {
            lane: self.inner.lane,
            active: self.inner.active.load(Ordering::Acquire),
            effective_global_limit: st.effective_limit,
            max_global_limit: self.inner.policy.max_global_inflight,
            max_per_tenant_limit: self.inner.policy.max_per_tenant_inflight,
            circuit_state: self.inner.circuit_state_locked(&st, now),
            circuit_trips_total: st.circuit_trips_total,
            admitted_total: self.inner.admitted_total.load(Ordering::Relaxed),
            rejected_total: self.inner.rejected_total.load(Ordering::Relaxed),
            coalesced_total: self.inner.coalesced_total.load(Ordering::Relaxed),
            baseline_rtt_ms: st.baseline_rtt_ms,
            short_rtt_ms: st.short_rtt_ms,
            last_adjustment_reason: st.last_adjustment_reason.to_string(),
        }
    }
}

/// Facade owning 6 dedicated commerce workload lanes (`CartRead`, `CartWrite`, `Checkout`,
/// `PaymentWebhook`, `CatalogRead`, `AdminControl`).
#[derive(Clone)]
pub struct WorkloadIsolationEngine {
    cart_read: LaneBulkhead,
    cart_write: LaneBulkhead,
    checkout: LaneBulkhead,
    payment_webhook: LaneBulkhead,
    catalog_read: LaneBulkhead,
    admin_control: LaneBulkhead,
}

impl Default for WorkloadIsolationEngine {
    fn default() -> Self {
        Self::new()
    }
}

impl WorkloadIsolationEngine {
    pub fn new() -> Self {
        Self {
            cart_read: LaneBulkhead::new(
                WorkloadLane::CartRead,
                WorkloadLane::CartRead.default_policy(),
            ),
            cart_write: LaneBulkhead::new(
                WorkloadLane::CartWrite,
                WorkloadLane::CartWrite.default_policy(),
            ),
            checkout: LaneBulkhead::new(
                WorkloadLane::Checkout,
                WorkloadLane::Checkout.default_policy(),
            ),
            payment_webhook: LaneBulkhead::new(
                WorkloadLane::PaymentWebhook,
                WorkloadLane::PaymentWebhook.default_policy(),
            ),
            catalog_read: LaneBulkhead::new(
                WorkloadLane::CatalogRead,
                WorkloadLane::CatalogRead.default_policy(),
            ),
            admin_control: LaneBulkhead::new(
                WorkloadLane::AdminControl,
                WorkloadLane::AdminControl.default_policy(),
            ),
        }
    }

    pub fn lane(&self, lane: WorkloadLane) -> &LaneBulkhead {
        match lane {
            WorkloadLane::CartRead => &self.cart_read,
            WorkloadLane::CartWrite => &self.cart_write,
            WorkloadLane::Checkout => &self.checkout,
            WorkloadLane::PaymentWebhook => &self.payment_webhook,
            WorkloadLane::CatalogRead => &self.catalog_read,
            WorkloadLane::AdminControl => &self.admin_control,
        }
    }

    pub async fn acquire(
        &self,
        lane: WorkloadLane,
        tenant_id: &str,
    ) -> Result<LanePermit, BulkheadRejection> {
        self.lane(lane).acquire(tenant_id).await
    }

    pub fn record_coalesced(&self, lane: WorkloadLane) {
        self.lane(lane).record_coalesced();
    }

    pub fn snapshot_all(&self) -> Vec<LaneSaturationSnapshot> {
        WorkloadLane::ALL
            .iter()
            .map(|l| self.lane(*l).snapshot())
            .collect()
    }
}
