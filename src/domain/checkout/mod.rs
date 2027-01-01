// [LAYER: DOMAIN]
//! Priority-Aware Fair Checkout Admission Policy & Jittered Retry-After Math (0% I/O).
//!
//! Raises GALXAI's admission ceiling by separating `ExpressSettling` (buyers already holding a
//! verified PaymentIntent) from `Standard` checkout traffic so paid buyers are never shed behind
//! uncharged flash-drop speculators.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CheckoutPriority {
    /// Buyers presenting an already-verified PaymentIntent or completing settlement.
    ExpressSettling,
    /// Standard uncharged checkout attempts.
    #[default]
    Standard,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CheckoutRejectionKind {
    CapacityGlobalSaturated,
    CapacityTenantSaturated,
    CapacityQueueFull,
    CapacityQueueTimeout,
    PolicyContainmentPaused,
    AbuseRateLimit,
    BusinessRule,
    PaymentProvider,
    SettlementFailure,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct CheckoutAdmissionConfig {
    pub global_max: u32,
    pub per_tenant_max: u32,
    /// Reserved global slots exclusively available to low-concurrency tenants (`< fair_reserve_tenant_threshold`).
    pub fair_reserve_slots: u32,
    pub fair_reserve_tenant_threshold: u32,
    /// Dedicated express slots reserved for already-paid `ExpressSettling` checkouts.
    pub express_reserve_slots: u32,
    pub max_wait_queue_global: usize,
    pub max_wait_queue_per_tenant: usize,
    pub max_wait_ms: u64,
    pub retry_base_secs: u64,
    pub retry_max_secs: u64,
}

impl Default for CheckoutAdmissionConfig {
    fn default() -> Self {
        Self {
            global_max: 32,
            per_tenant_max: 8,
            fair_reserve_slots: 6,
            fair_reserve_tenant_threshold: 2,
            express_reserve_slots: 4,
            max_wait_queue_global: 64,
            max_wait_queue_per_tenant: 8,
            max_wait_ms: 1_500,
            retry_base_secs: 1,
            retry_max_secs: 8,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CheckoutTenantFairnessRow {
    pub tenant_id: String,
    pub attempts: u64,
    pub admitted_immediate: u64,
    pub admitted_queued: u64,
    pub admitted_express: u64,
    pub rejected_capacity: u64,
    pub settled_ok: u64,
    pub active_permits: u32,
    pub queued_waiters: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CheckoutAdmissionSnapshot {
    pub global_active: u32,
    pub global_max: u32,
    pub per_tenant_max: u32,
    pub fair_reserve_slots: u32,
    pub express_reserve_slots: u32,
    pub queue_depth: usize,
    pub queue_max: usize,
    pub pressure_scale_pct: u32,
    pub attempts_total: u64,
    pub admitted_immediate_total: u64,
    pub admitted_queued_total: u64,
    pub admitted_express_total: u64,
    pub rejected_capacity_global: u64,
    pub rejected_capacity_tenant: u64,
    pub rejected_capacity_queue_full: u64,
    pub rejected_capacity_timeout: u64,
    pub queue_expired_total: u64,
    pub queue_cancelled_total: u64,
    pub permits_acquired_total: u64,
    pub permits_released_total: u64,
    pub p50_wait_ms: u64,
    pub p95_wait_ms: u64,
    pub p99_wait_ms: u64,
    pub max_wait_ms: u64,
    pub top_tenants: Vec<CheckoutTenantFairnessRow>,
}

/// Evaluates whether a request may take an immediate checkout slot, honoring:
/// 1. Hard `global_max` ceiling.
/// 2. Dedicated `express_reserve_slots` protected from `Standard` checkout traffic.
/// 3. Anti-monopoly `fair_reserve_slots` protecting quiet storefronts during a flash drop.
/// 4. Per-tenant concurrency ceiling (relaxed by +2 for `ExpressSettling` buyers).
pub fn evaluate_immediate_checkout_slot(
    cfg: &CheckoutAdmissionConfig,
    global_active: u32,
    tenant_active: u32,
    priority: CheckoutPriority,
) -> Result<(), CheckoutRejectionKind> {
    if global_active >= cfg.global_max {
        return Err(CheckoutRejectionKind::CapacityGlobalSaturated);
    }

    let remaining_global = cfg.global_max.saturating_sub(global_active);
    if priority == CheckoutPriority::Standard && remaining_global <= cfg.express_reserve_slots {
        return Err(CheckoutRejectionKind::CapacityGlobalSaturated);
    }

    let effective_tenant_cap = if priority == CheckoutPriority::ExpressSettling {
        cfg.per_tenant_max.saturating_add(2).min(cfg.global_max)
    } else {
        cfg.per_tenant_max
    };
    if tenant_active >= effective_tenant_cap {
        return Err(CheckoutRejectionKind::CapacityTenantSaturated);
    }

    if priority == CheckoutPriority::Standard {
        let non_reserved_limit = cfg
            .global_max
            .saturating_sub(cfg.fair_reserve_slots)
            .saturating_sub(cfg.express_reserve_slots);
        if global_active >= non_reserved_limit && tenant_active >= cfg.fair_reserve_tenant_threshold
        {
            return Err(CheckoutRejectionKind::CapacityTenantSaturated);
        }
    }

    Ok(())
}

/// Deterministic FNV-seeded jittered `Retry-After` preventing synchronized client retry storms.
pub fn compute_checkout_retry_after(
    cfg: &CheckoutAdmissionConfig,
    kind: CheckoutRejectionKind,
    global_active: u32,
    queue_depth: usize,
    seed: u64,
) -> (u64, u64) {
    let load_factor = if cfg.global_max == 0 {
        1
    } else {
        let pct = ((u64::from(global_active) + queue_depth as u64) * 100)
            / u64::from(cfg.global_max).max(1);
        (pct / 60).clamp(1, 4)
    };
    let kind_mult = match kind {
        CheckoutRejectionKind::PolicyContainmentPaused => 3,
        CheckoutRejectionKind::CapacityGlobalSaturated
        | CheckoutRejectionKind::CapacityQueueFull => 2,
        _ => 1,
    };
    let base = cfg
        .retry_base_secs
        .max(1)
        .saturating_mul(load_factor)
        .saturating_mul(kind_mult)
        .min(cfg.retry_max_secs.max(1));
    let jitter_ms = (seed % 750) + 150;
    (base, jitter_ms)
}
