// [LAYER: DOMAIN]
//! 6-Lane Dedicated Commerce Workload Isolation Topology (0% I/O).
//!
//! Raises GALXAI's bulkhead ceiling by separating `CartWrite` from `Checkout` so flash-drop
//! add-to-cart waves never starve paying buyers finalizing checkout or payment webhooks!

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WorkloadLane {
    CartRead,
    CartWrite,
    Checkout,
    PaymentWebhook,
    CatalogRead,
    AdminControl,
}

impl WorkloadLane {
    pub const ALL: [Self; 6] = [
        Self::CartRead,
        Self::CartWrite,
        Self::Checkout,
        Self::PaymentWebhook,
        Self::CatalogRead,
        Self::AdminControl,
    ];

    pub fn as_str(self) -> &'static str {
        match self {
            Self::CartRead => "cart_read",
            Self::CartWrite => "cart_write",
            Self::Checkout => "checkout",
            Self::PaymentWebhook => "payment_webhook",
            Self::CatalogRead => "catalog_read",
            Self::AdminControl => "admin_control",
        }
    }

    pub fn default_policy(self) -> LaneBulkheadPolicy {
        match self {
            Self::CartRead => LaneBulkheadPolicy {
                max_global_inflight: 128,
                min_global_inflight: 16,
                max_per_tenant_inflight: 64,
                queue_wait_ms: 80,
                retry_after_secs: 1,
                breaker_threshold: 12,
                breaker_cooldown_ms: 5_000,
                start_to_close_timeout_ms: 8_000,
            },
            Self::CartWrite => LaneBulkheadPolicy {
                max_global_inflight: 96,
                min_global_inflight: 12,
                max_per_tenant_inflight: 32,
                queue_wait_ms: 120,
                retry_after_secs: 1,
                breaker_threshold: 10,
                breaker_cooldown_ms: 5_000,
                start_to_close_timeout_ms: 10_000,
            },
            Self::Checkout => LaneBulkheadPolicy {
                max_global_inflight: 48,
                min_global_inflight: 8,
                max_per_tenant_inflight: 16,
                queue_wait_ms: 250,
                retry_after_secs: 2,
                breaker_threshold: 8,
                breaker_cooldown_ms: 10_000,
                start_to_close_timeout_ms: 20_000,
            },
            Self::PaymentWebhook => LaneBulkheadPolicy {
                max_global_inflight: 64,
                min_global_inflight: 16,
                max_per_tenant_inflight: 24,
                queue_wait_ms: 300,
                retry_after_secs: 2,
                breaker_threshold: 15,
                breaker_cooldown_ms: 5_000,
                start_to_close_timeout_ms: 15_000,
            },
            Self::CatalogRead => LaneBulkheadPolicy {
                max_global_inflight: 256,
                min_global_inflight: 32,
                max_per_tenant_inflight: 96,
                queue_wait_ms: 50,
                retry_after_secs: 1,
                breaker_threshold: 15,
                breaker_cooldown_ms: 5_000,
                start_to_close_timeout_ms: 6_000,
            },
            Self::AdminControl => LaneBulkheadPolicy {
                max_global_inflight: 32,
                min_global_inflight: 4,
                max_per_tenant_inflight: 12,
                queue_wait_ms: 200,
                retry_after_secs: 2,
                breaker_threshold: 10,
                breaker_cooldown_ms: 5_000,
                start_to_close_timeout_ms: 15_000,
            },
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct LaneBulkheadPolicy {
    pub max_global_inflight: usize,
    pub min_global_inflight: usize,
    pub max_per_tenant_inflight: usize,
    pub queue_wait_ms: u64,
    pub retry_after_secs: u64,
    pub breaker_threshold: u32,
    pub breaker_cooldown_ms: u64,
    pub start_to_close_timeout_ms: u64,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LaneCircuitState {
    #[default]
    Closed,
    Open,
    HalfOpen,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SideEffectClass {
    ReadOnly,
    Idempotent,
    ExternalMutating,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BulkheadRejection {
    pub lane: WorkloadLane,
    pub per_tenant_capped: bool,
    pub circuit_open: bool,
    pub retry_after_secs: u64,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LaneSaturationSnapshot {
    pub lane: WorkloadLane,
    pub active: usize,
    pub effective_global_limit: usize,
    pub max_global_limit: usize,
    pub max_per_tenant_limit: usize,
    pub circuit_state: LaneCircuitState,
    pub circuit_trips_total: u64,
    pub admitted_total: u64,
    pub rejected_total: u64,
    pub coalesced_total: u64,
    pub baseline_rtt_ms: f64,
    pub short_rtt_ms: f64,
    pub last_adjustment_reason: String,
}

pub const ENDPOINT_WORK_AUDIT_GENESIS_HASH: &str = "meow96_work_audit_genesis";
pub const MAX_ENDPOINT_WORK_AUDIT_EVENTS: usize = 512;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum EndpointWorkState {
    Claimed,
    Verified,
    Replayed,
    UncertainCompletion,
    Reconciled,
    Failed,
}

impl EndpointWorkState {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Claimed => "claimed",
            Self::Verified => "verified",
            Self::Replayed => "replayed",
            Self::UncertainCompletion => "uncertain_completion",
            Self::Reconciled => "reconciled",
            Self::Failed => "failed",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EndpointWorkAuditEvent {
    pub seq: u64,
    pub at_ms: u64,
    pub lane: WorkloadLane,
    pub work_key: String,
    pub action: String,
    pub generation: u64,
    pub state: EndpointWorkState,
    pub detail: String,
    pub prev_hash: String,
    pub chain_hash: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EndpointWorkReconciliation {
    pub active_claims: usize,
    pub verified_receipts: usize,
    pub uncertain_pending: usize,
    pub claims_total: u64,
    pub verified_total: u64,
    pub replayed_total: u64,
    pub stale_commits_rejected: u64,
    pub uncertain_total: u64,
    pub uncertain_reconciled_total: u64,
    pub audit_events_retained: usize,
    pub audit_chain_valid: bool,
}
