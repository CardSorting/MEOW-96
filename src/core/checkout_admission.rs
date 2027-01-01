// [LAYER: CORE]
//! Priority-Aware Fair Checkout Admission Coordinator (`CheckoutAdmissionCoordinator`):
//! - Dedicated `express_reserve_slots` for `CheckoutPriority::ExpressSettling` buyers
//! - Anti-monopoly `fair_reserve_slots` protecting quiet storefronts during flash drops
//! - Strict round-robin per-tenant wait queue with express-priority wakeup
//! - Dynamic storage-pressure scaling (`pressure_scale_pct`)
//! - Cancellation-safe and panic-safe RAII permit & waiter guards (zero permit leaks).

use std::collections::{HashMap, HashSet, VecDeque};
use std::sync::Arc;
use std::time::{Duration, Instant};

use parking_lot::Mutex;
use tokio::sync::oneshot;

use crate::domain::checkout::{
    compute_checkout_retry_after, evaluate_immediate_checkout_slot, CheckoutAdmissionConfig,
    CheckoutAdmissionSnapshot, CheckoutPriority, CheckoutRejectionKind, CheckoutTenantFairnessRow,
};
use crate::plumbing::crypto::{fmt_u64_stack, fnv1a_64_delimited};
use crate::plumbing::telemetry::{DefaultStaticLatencyWindow, StoragePressureLevel};

const MAX_COHORT_TENANTS: usize = 256;

#[derive(Debug, Clone)]
pub struct CheckoutAdmissionRejection {
    pub kind: CheckoutRejectionKind,
    pub message: String,
    pub retry_after_secs: u64,
    pub retry_jitter_ms: u64,
}

#[derive(Default)]
struct TenantCohort {
    attempts: u64,
    admitted_immediate: u64,
    admitted_queued: u64,
    admitted_express: u64,
    rejected_capacity: u64,
    settled_ok: u64,
    touched_seq: u64,
}

struct Waiter {
    id: u64,
    priority: CheckoutPriority,
    enqueued_at: Instant,
    tx: oneshot::Sender<CheckoutAdmissionPermit>,
}

struct AdmissionInner {
    cfg: CheckoutAdmissionConfig,
    pressure_scale_pct: u32,
    global_active: u32,
    per_tenant_active: HashMap<String, u32>,
    rr_order: VecDeque<String>,
    in_rr: HashSet<String>,
    waiters: HashMap<String, VecDeque<Waiter>>,
    queue_total: usize,
    next_waiter_id: u64,
    seq: u64,
    attempts_total: u64,
    admitted_immediate_total: u64,
    admitted_queued_total: u64,
    admitted_express_total: u64,
    rejected_capacity_global: u64,
    rejected_capacity_tenant: u64,
    rejected_capacity_queue_full: u64,
    rejected_capacity_timeout: u64,
    queue_expired_total: u64,
    queue_cancelled_total: u64,
    permits_acquired_total: u64,
    permits_released_total: u64,
    max_wait_ms: u64,
    wait_window: DefaultStaticLatencyWindow,
    cohorts: HashMap<String, TenantCohort>,
}

impl AdmissionInner {
    fn new(cfg: CheckoutAdmissionConfig) -> Self {
        Self {
            cfg,
            pressure_scale_pct: 100,
            global_active: 0,
            per_tenant_active: HashMap::new(),
            rr_order: VecDeque::new(),
            in_rr: HashSet::new(),
            waiters: HashMap::new(),
            queue_total: 0,
            next_waiter_id: 1,
            seq: 0,
            attempts_total: 0,
            admitted_immediate_total: 0,
            admitted_queued_total: 0,
            admitted_express_total: 0,
            rejected_capacity_global: 0,
            rejected_capacity_tenant: 0,
            rejected_capacity_queue_full: 0,
            rejected_capacity_timeout: 0,
            queue_expired_total: 0,
            queue_cancelled_total: 0,
            permits_acquired_total: 0,
            permits_released_total: 0,
            max_wait_ms: 0,
            wait_window: DefaultStaticLatencyWindow::new(),
            cohorts: HashMap::new(),
        }
    }

    fn effective_cfg(&self) -> CheckoutAdmissionConfig {
        let mut cfg = self.cfg;
        if self.pressure_scale_pct < 100 {
            let scaled = (u64::from(cfg.global_max) * u64::from(self.pressure_scale_pct)) / 100;
            cfg.global_max = (scaled as u32)
                .max(cfg.express_reserve_slots.saturating_add(2))
                .min(self.cfg.global_max);
            cfg.per_tenant_max = cfg.per_tenant_max.min(cfg.global_max);
        }
        cfg
    }

    fn cohort_mut(&mut self, tenant_id: &str) -> &mut TenantCohort {
        self.seq = self.seq.saturating_add(1);
        let seq = self.seq;
        // Fast path: avoid allocating `tenant_id.to_string()` on warm hits.
        if self.cohorts.contains_key(tenant_id) {
            let c = self.cohorts.get_mut(tenant_id).expect("checked");
            c.touched_seq = seq;
            return c;
        }
        if self.cohorts.len() >= MAX_COHORT_TENANTS {
            if let Some(evict) = self
                .cohorts
                .iter()
                .min_by_key(|(_, c)| c.touched_seq)
                .map(|(k, _)| k.clone())
            {
                self.cohorts.remove(&evict);
            }
        }
        let c = self.cohorts.entry(tenant_id.to_string()).or_default();
        c.touched_seq = seq;
        c
    }

    fn grant_counters(
        &mut self,
        tenant_id: &str,
        priority: CheckoutPriority,
        queued_wait_ms: Option<u64>,
    ) {
        self.global_active = self.global_active.saturating_add(1);
        if let Some(cnt) = self.per_tenant_active.get_mut(tenant_id) {
            *cnt = cnt.saturating_add(1);
        } else {
            self.per_tenant_active.insert(tenant_id.to_string(), 1);
        }
        self.permits_acquired_total = self.permits_acquired_total.saturating_add(1);
        if priority == CheckoutPriority::ExpressSettling {
            self.admitted_express_total = self.admitted_express_total.saturating_add(1);
            self.cohort_mut(tenant_id).admitted_express += 1;
        }
        if let Some(wait_ms) = queued_wait_ms {
            self.admitted_queued_total = self.admitted_queued_total.saturating_add(1);
            self.max_wait_ms = self.max_wait_ms.max(wait_ms);
            self.wait_window.record_us(wait_ms.saturating_mul(1_000));
            self.cohort_mut(tenant_id).admitted_queued += 1;
        } else {
            self.admitted_immediate_total = self.admitted_immediate_total.saturating_add(1);
            self.cohort_mut(tenant_id).admitted_immediate += 1;
        }
    }

    fn release_counters_unlocked(&mut self, tenant_id: &str) {
        self.global_active = self.global_active.saturating_sub(1);
        self.permits_released_total = self.permits_released_total.saturating_add(1);
        if let Some(cnt) = self.per_tenant_active.get_mut(tenant_id) {
            if *cnt <= 1 {
                self.per_tenant_active.remove(tenant_id);
            } else {
                *cnt -= 1;
            }
        }
    }

    fn remove_waiter(&mut self, tenant_id: &str, waiter_id: u64) -> bool {
        let mut removed = false;
        if let Some(q) = self.waiters.get_mut(tenant_id) {
            if let Some(pos) = q.iter().position(|w| w.id == waiter_id) {
                q.remove(pos);
                self.queue_total = self.queue_total.saturating_sub(1);
                removed = true;
            }
            if q.is_empty() {
                self.waiters.remove(tenant_id);
                if self.in_rr.remove(tenant_id) {
                    self.rr_order.retain(|t| t != tenant_id);
                }
            }
        }
        removed
    }

    fn prune_dead_waiters(&mut self) {
        if self.queue_total == 0 {
            return;
        }
        let max_wait = self.cfg.max_wait_ms;
        let mut empties = Vec::new();
        for (tid, q) in self.waiters.iter_mut() {
            let before = q.len();
            q.retain(|w| {
                if w.tx.is_closed() {
                    self.queue_cancelled_total = self.queue_cancelled_total.saturating_add(1);
                    return false;
                }
                if max_wait > 0 && (w.enqueued_at.elapsed().as_millis() as u64) >= max_wait {
                    self.queue_expired_total = self.queue_expired_total.saturating_add(1);
                    return false;
                }
                true
            });
            self.queue_total = self
                .queue_total
                .saturating_sub(before.saturating_sub(q.len()));
            if q.is_empty() {
                empties.push(tid.clone());
            }
        }
        for tid in empties {
            self.waiters.remove(&tid);
            if self.in_rr.remove(&tid) {
                self.rr_order.retain(|t| t != &tid);
            }
        }
    }

    fn dispatch_next_waiter(&mut self, coordinator: &Arc<Mutex<AdmissionInner>>) {
        self.prune_dead_waiters();
        let eff = self.effective_cfg();
        // Two passes: prioritize ExpressSettling waiters first, then fair round-robin Standard waiters.
        for target_prio in [
            CheckoutPriority::ExpressSettling,
            CheckoutPriority::Standard,
        ] {
            let rounds = self.rr_order.len();
            for _ in 0..rounds {
                let Some(tid) = self.rr_order.pop_front() else {
                    break;
                };
                let mut dispatched = false;
                loop {
                    let t_active = self.per_tenant_active.get(&tid).copied().unwrap_or(0);
                    let has_prio = self
                        .waiters
                        .get(&tid)
                        .is_some_and(|q| q.iter().any(|w| w.priority == target_prio));
                    if !has_prio
                        || evaluate_immediate_checkout_slot(
                            &eff,
                            self.global_active,
                            t_active,
                            target_prio,
                        )
                        .is_err()
                    {
                        break;
                    }
                    let waiter_opt = self.waiters.get_mut(&tid).and_then(|q| {
                        let pos = q.iter().position(|w| w.priority == target_prio)?;
                        q.remove(pos)
                    });
                    let Some(waiter) = waiter_opt else {
                        break;
                    };
                    self.queue_total = self.queue_total.saturating_sub(1);
                    if waiter.tx.is_closed() {
                        self.queue_cancelled_total = self.queue_cancelled_total.saturating_add(1);
                        continue;
                    }
                    let permit = CheckoutAdmissionPermit {
                        inner: Arc::clone(coordinator),
                        tenant_id: tid.clone(),
                        released: false,
                    };
                    match waiter.tx.send(permit) {
                        Ok(()) => {
                            // Still holding `self.inner.lock()`, so `permit::drop` cannot run
                            // before `grant_counters` completes; cancelled sends never pollute metrics.
                            let wait_ms = waiter.enqueued_at.elapsed().as_millis() as u64;
                            self.grant_counters(&tid, waiter.priority, Some(wait_ms));
                            dispatched = true;
                            break;
                        }
                        Err(mut failed_permit) => {
                            // Receiver dropped concurrently while we hold `self.inner.lock()`:
                            // disarm BEFORE drop so `failed_permit::drop` does NOT re-enter
                            // the non-reentrant mutex, then continue draining this tenant's queue
                            // in the SAME round so live sibling waiters are never stranded.
                            failed_permit.released = true;
                            self.queue_cancelled_total =
                                self.queue_cancelled_total.saturating_add(1);
                            continue;
                        }
                    }
                }
                if self.waiters.get(&tid).is_some_and(|q| !q.is_empty()) {
                    self.rr_order.push_back(tid);
                } else {
                    self.waiters.remove(&tid);
                    self.in_rr.remove(&tid);
                }
                if dispatched {
                    return;
                }
            }
        }
    }
}

/// Panic-safe, cancellation-safe RAII checkout permit.
pub struct CheckoutAdmissionPermit {
    inner: Arc<Mutex<AdmissionInner>>,
    tenant_id: String,
    released: bool,
}

impl CheckoutAdmissionPermit {
    pub fn mark_settled_ok(&self) {
        self.inner.lock().cohort_mut(&self.tenant_id).settled_ok += 1;
    }
}

impl Drop for CheckoutAdmissionPermit {
    fn drop(&mut self) {
        if self.released {
            return;
        }
        self.released = true;
        let mut st = self.inner.lock();
        st.release_counters_unlocked(&self.tenant_id);
        st.dispatch_next_waiter(&self.inner);
    }
}

struct WaiterCleanupGuard {
    inner: Arc<Mutex<AdmissionInner>>,
    tenant_id: String,
    waiter_id: u64,
    armed: bool,
}

impl Drop for WaiterCleanupGuard {
    fn drop(&mut self) {
        if self.armed {
            let mut st = self.inner.lock();
            if st.remove_waiter(&self.tenant_id, self.waiter_id) {
                st.queue_cancelled_total = st.queue_cancelled_total.saturating_add(1);
            }
        }
    }
}

#[derive(Clone)]
pub struct CheckoutAdmissionCoordinator {
    inner: Arc<Mutex<AdmissionInner>>,
}

impl Default for CheckoutAdmissionCoordinator {
    fn default() -> Self {
        Self::new(CheckoutAdmissionConfig::default())
    }
}

enum EnqueueDecision {
    Admitted(CheckoutAdmissionPermit),
    Queued {
        rx: oneshot::Receiver<CheckoutAdmissionPermit>,
        waiter_id: u64,
        max_wait_ms: u64,
    },
    Rejected(CheckoutAdmissionRejection),
}

impl CheckoutAdmissionCoordinator {
    pub fn new(cfg: CheckoutAdmissionConfig) -> Self {
        Self {
            inner: Arc::new(Mutex::new(AdmissionInner::new(cfg))),
        }
    }

    pub fn set_storage_pressure(&self, level: StoragePressureLevel) {
        self.inner.lock().pressure_scale_pct = level.admission_scale_pct();
    }

    fn reject_capacity_locked(
        st: &mut AdmissionInner,
        eff: &CheckoutAdmissionConfig,
        tenant_id: &str,
        reason_kind: CheckoutRejectionKind,
    ) -> CheckoutAdmissionRejection {
        match reason_kind {
            CheckoutRejectionKind::CapacityGlobalSaturated => st.rejected_capacity_global += 1,
            CheckoutRejectionKind::CapacityTenantSaturated => st.rejected_capacity_tenant += 1,
            _ => {}
        }
        if eff.max_wait_ms > 0 {
            st.rejected_capacity_queue_full += 1;
        }
        st.cohort_mut(tenant_id).rejected_capacity += 1;
        let rej_kind = if eff.max_wait_ms > 0 && st.queue_total >= eff.max_wait_queue_global {
            CheckoutRejectionKind::CapacityQueueFull
        } else {
            reason_kind
        };
        let mut num_buf = [0u8; 20];
        let seed = fnv1a_64_delimited(
            b':',
            &[
                tenant_id.as_bytes(),
                fmt_u64_stack(st.attempts_total, &mut num_buf),
            ],
        );
        let (retry_after_secs, retry_jitter_ms) =
            compute_checkout_retry_after(eff, rej_kind, st.global_active, st.queue_total, seed);
        CheckoutAdmissionRejection {
            kind: rej_kind,
            message: format!("checkout capacity saturated ({rej_kind:?})"),
            retry_after_secs,
            retry_jitter_ms,
        }
    }

    fn try_admit_or_enqueue(&self, tenant_id: &str, priority: CheckoutPriority) -> EnqueueDecision {
        let mut st = self.inner.lock();
        st.prune_dead_waiters();
        st.attempts_total = st.attempts_total.saturating_add(1);
        st.cohort_mut(tenant_id).attempts += 1;

        let eff = st.effective_cfg();
        let t_active = st.per_tenant_active.get(tenant_id).copied().unwrap_or(0);
        let Err(reason_kind) =
            evaluate_immediate_checkout_slot(&eff, st.global_active, t_active, priority)
        else {
            st.grant_counters(tenant_id, priority, None);
            return EnqueueDecision::Admitted(CheckoutAdmissionPermit {
                inner: Arc::clone(&self.inner),
                tenant_id: tenant_id.to_string(),
                released: false,
            });
        };

        let t_q = st.waiters.get(tenant_id).map_or(0, VecDeque::len);
        let queue_full = st.queue_total >= eff.max_wait_queue_global
            || t_q >= eff.max_wait_queue_per_tenant
            || eff.max_wait_ms == 0;
        if queue_full {
            return EnqueueDecision::Rejected(Self::reject_capacity_locked(
                &mut st,
                &eff,
                tenant_id,
                reason_kind,
            ));
        }

        let (tx, rx) = oneshot::channel();
        let waiter_id = st.next_waiter_id;
        st.next_waiter_id = st.next_waiter_id.saturating_add(1);
        st.waiters
            .entry(tenant_id.to_string())
            .or_default()
            .push_back(Waiter {
                id: waiter_id,
                priority,
                enqueued_at: Instant::now(),
                tx,
            });
        if st.in_rr.insert(tenant_id.to_string()) {
            st.rr_order.push_back(tenant_id.to_string());
        }
        st.queue_total = st.queue_total.saturating_add(1);
        EnqueueDecision::Queued {
            rx,
            waiter_id,
            max_wait_ms: eff.max_wait_ms,
        }
    }

    fn record_queue_timeout(&self, tenant_id: &str, waiter_id: u64) -> CheckoutAdmissionRejection {
        let mut st = self.inner.lock();
        st.remove_waiter(tenant_id, waiter_id);
        st.rejected_capacity_timeout += 1;
        st.cohort_mut(tenant_id).rejected_capacity += 1;
        let eff = st.effective_cfg();
        let mut num_buf = [0u8; 20];
        let seed = fnv1a_64_delimited(
            b':',
            &[
                tenant_id.as_bytes(),
                b"timeout",
                fmt_u64_stack(st.attempts_total, &mut num_buf),
            ],
        );
        let (retry_after_secs, retry_jitter_ms) = compute_checkout_retry_after(
            &eff,
            CheckoutRejectionKind::CapacityQueueTimeout,
            st.global_active,
            st.queue_total,
            seed,
        );
        CheckoutAdmissionRejection {
            kind: CheckoutRejectionKind::CapacityQueueTimeout,
            message: "checkout wait queue timed out".to_string(),
            retry_after_secs,
            retry_jitter_ms,
        }
    }

    pub async fn acquire(
        &self,
        tenant_id: &str,
        priority: CheckoutPriority,
    ) -> Result<CheckoutAdmissionPermit, CheckoutAdmissionRejection> {
        let (rx, waiter_id, max_wait_ms) = match self.try_admit_or_enqueue(tenant_id, priority) {
            EnqueueDecision::Admitted(permit) => return Ok(permit),
            EnqueueDecision::Rejected(rej) => return Err(rej),
            EnqueueDecision::Queued {
                rx,
                waiter_id,
                max_wait_ms,
            } => (rx, waiter_id, max_wait_ms),
        };

        let mut guard = WaiterCleanupGuard {
            inner: Arc::clone(&self.inner),
            tenant_id: tenant_id.to_string(),
            waiter_id,
            armed: true,
        };

        match tokio::time::timeout(Duration::from_millis(max_wait_ms), rx).await {
            Ok(Ok(permit)) => {
                guard.armed = false;
                Ok(permit)
            }
            Ok(Err(_)) | Err(_) => {
                guard.armed = false;
                Err(self.record_queue_timeout(tenant_id, waiter_id))
            }
        }
    }

    pub fn snapshot(&self) -> CheckoutAdmissionSnapshot {
        let st = self.inner.lock();
        let eff = st.effective_cfg();
        let pcts = st.wait_window.percentiles();
        let mut rows: Vec<CheckoutTenantFairnessRow> = st
            .cohorts
            .iter()
            .map(|(tid, c)| CheckoutTenantFairnessRow {
                tenant_id: tid.clone(),
                attempts: c.attempts,
                admitted_immediate: c.admitted_immediate,
                admitted_queued: c.admitted_queued,
                admitted_express: c.admitted_express,
                rejected_capacity: c.rejected_capacity,
                settled_ok: c.settled_ok,
                active_permits: st.per_tenant_active.get(tid).copied().unwrap_or(0),
                queued_waiters: st.waiters.get(tid).map_or(0, VecDeque::len),
            })
            .collect();
        rows.sort_by(|a, b| b.attempts.cmp(&a.attempts));
        rows.truncate(16);

        CheckoutAdmissionSnapshot {
            global_active: st.global_active,
            global_max: eff.global_max,
            per_tenant_max: eff.per_tenant_max,
            fair_reserve_slots: eff.fair_reserve_slots,
            express_reserve_slots: eff.express_reserve_slots,
            queue_depth: st.queue_total,
            queue_max: eff.max_wait_queue_global,
            pressure_scale_pct: st.pressure_scale_pct,
            attempts_total: st.attempts_total,
            admitted_immediate_total: st.admitted_immediate_total,
            admitted_queued_total: st.admitted_queued_total,
            admitted_express_total: st.admitted_express_total,
            rejected_capacity_global: st.rejected_capacity_global,
            rejected_capacity_tenant: st.rejected_capacity_tenant,
            rejected_capacity_queue_full: st.rejected_capacity_queue_full,
            rejected_capacity_timeout: st.rejected_capacity_timeout,
            queue_expired_total: st.queue_expired_total,
            queue_cancelled_total: st.queue_cancelled_total,
            permits_acquired_total: st.permits_acquired_total,
            permits_released_total: st.permits_released_total,
            p50_wait_ms: pcts.p50_us / 1_000,
            p95_wait_ms: pcts.p95_us / 1_000,
            p99_wait_ms: pcts.p99_us / 1_000,
            max_wait_ms: st.max_wait_ms,
            top_tenants: rows,
        }
    }
}
