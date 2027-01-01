// [LAYER: DOMAIN]
//! Pure domain error algebra for MEOW96 (0% I/O).

use thiserror::Error;

#[derive(Debug, Error, Clone, PartialEq, Eq)]
pub enum CommerceError {
    #[error("unauthorized: {0}")]
    Unauthorized(String),

    #[error("forbidden: {0}")]
    Forbidden(String),

    #[error("tenant '{tenant_id}' is isolated or quarantined: {reason}")]
    TenantQuarantined { tenant_id: String, reason: String },

    #[error("cross-tenant access denied (expected '{expected}', got '{actual}')")]
    CrossTenantViolation { expected: String, actual: String },

    #[error("not found: {0}")]
    NotFound(String),

    #[error("bad request: {0}")]
    BadRequest(String),

    #[error("currency mismatch: expected '{expected}', got '{actual}'")]
    CurrencyMismatch { expected: String, actual: String },

    #[error("conflict: {0}")]
    Conflict(String),

    #[error("rate limited (retry after {retry_after_secs}s): {message}")]
    RateLimited {
        retry_after_secs: u64,
        message: String,
    },

    #[error("service overloaded (retry after {retry_after_secs}s): {message}")]
    Overloaded {
        retry_after_secs: u64,
        message: String,
    },

    #[error("payment provider error: {0}")]
    PaymentProvider(String),

    #[error("invariant violation: {0}")]
    InvariantViolation(String),

    #[error("internal error: {0}")]
    Internal(String),
}
