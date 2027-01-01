// [LAYER: DOMAIN]
//! REAP Constrained-Environment Resource Profiles (`Desktop | Constrained | MicroEdge`)
//! and Runtime Capabilities Manifest (0% I/O).

use serde::{Deserialize, Serialize};

use crate::domain::error::CommerceError;

/// Forward-deployment compute & memory budget tier governing store caps, body limits,
/// rate-limiter cardinality, SQLite reader concurrency, and background sweep cadence.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ResourceBudgetProfile {
    /// Full workstation / cloud server tier (512 MiB+ RAM).
    #[default]
    Desktop,
    /// Constrained container / SBC / 1-2 vCPU VM tier (64-256 MiB RAM).
    Constrained,
    /// Ultra-scarce micro-edge node / microVM tier (<= 48 MiB RAM).
    MicroEdge,
}

impl ResourceBudgetProfile {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Desktop => "desktop",
            Self::Constrained => "constrained",
            Self::MicroEdge => "micro-edge",
        }
    }

    pub fn parse_str(raw: &str) -> Result<Self, CommerceError> {
        let trimmed = raw.trim();
        if trimmed.eq_ignore_ascii_case("desktop") || trimmed.eq_ignore_ascii_case("full") {
            Ok(Self::Desktop)
        } else if trimmed.eq_ignore_ascii_case("constrained")
            || trimmed.eq_ignore_ascii_case("headless-edge")
            || trimmed.eq_ignore_ascii_case("edge")
        {
            Ok(Self::Constrained)
        } else if trimmed.eq_ignore_ascii_case("micro-edge")
            || trimmed.eq_ignore_ascii_case("micro_edge")
            || trimmed.eq_ignore_ascii_case("micro")
        {
            Ok(Self::MicroEdge)
        } else {
            Err(CommerceError::BadRequest(format!(
                "invalid resource profile '{raw}' (expected desktop | constrained | micro-edge)"
            )))
        }
    }

    pub const fn limits(self) -> ResourceBudgetLimits {
        match self {
            Self::Desktop => ResourceBudgetLimits {
                memory_budget_mb: 512,
                max_carts_per_shard: 512,
                max_rate_limit_keys: 16_384,
                max_http_body_bytes: 1_048_576,
                max_webhook_body_bytes: 262_144,
                max_portability_body_bytes: 16 * 1024 * 1024,
                http_request_timeout_ms: 30_000,
                sqlite_reader_pool_size: 4,
                sweep_interval_ms: 15_000,
                outbox_poll_ms: 2_000,
            },
            Self::Constrained => ResourceBudgetLimits {
                memory_budget_mb: 128,
                max_carts_per_shard: 128,
                max_rate_limit_keys: 4_096,
                max_http_body_bytes: 524_288,
                max_webhook_body_bytes: 131_072,
                max_portability_body_bytes: 8 * 1024 * 1024,
                http_request_timeout_ms: 15_000,
                sqlite_reader_pool_size: 2,
                sweep_interval_ms: 30_000,
                outbox_poll_ms: 5_000,
            },
            Self::MicroEdge => ResourceBudgetLimits {
                memory_budget_mb: 48,
                max_carts_per_shard: 32,
                max_rate_limit_keys: 1_024,
                max_http_body_bytes: 262_144,
                max_webhook_body_bytes: 65_536,
                max_portability_body_bytes: 4 * 1024 * 1024,
                http_request_timeout_ms: 10_000,
                sqlite_reader_pool_size: 1,
                sweep_interval_ms: 60_000,
                outbox_poll_ms: 10_000,
            },
        }
    }
}

/// Deterministic hard resource caps derived from a `ResourceBudgetProfile`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct ResourceBudgetLimits {
    pub memory_budget_mb: u32,
    pub max_carts_per_shard: usize,
    pub max_rate_limit_keys: usize,
    pub max_http_body_bytes: usize,
    pub max_webhook_body_bytes: usize,
    pub max_portability_body_bytes: usize,
    pub http_request_timeout_ms: u64,
    pub sqlite_reader_pool_size: usize,
    pub sweep_interval_ms: u64,
    pub outbox_poll_ms: u64,
}

/// Machine-readable probe manifest emitted by `meow96 --headless-probe` in `< 1 ms`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RuntimeCapabilitiesManifest {
    pub service: String,
    pub version: String,
    pub profile: ResourceBudgetProfile,
    pub limits: ResourceBudgetLimits,
    pub compile_features: Vec<String>,
    pub degraded_fallbacks: Vec<String>,
    pub probe_duration_us: u64,
}
