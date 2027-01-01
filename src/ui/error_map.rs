// [LAYER: UI]
//! HTTP error algebra mapping (`CommerceError` -> status + structured JSON + `Retry-After`),
//! header extraction, and principal/guest scope resolution.

use axum::{
    http::{header, HeaderMap, HeaderValue, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use serde::Serialize;

use crate::core::CommerceKernel;
use crate::domain::error::CommerceError;
use crate::domain::tenant::Principal;

#[derive(Serialize)]
struct ErrorBody<'a> {
    code: &'static str,
    message: &'a str,
    retry_after_secs: Option<u64>,
}

#[derive(Serialize)]
struct ErrorEnvelope<'a> {
    error: ErrorBody<'a>,
}

fn classify_commerce_error(err: &CommerceError) -> (StatusCode, &'static str, Option<u64>) {
    match err {
        CommerceError::Unauthorized(_) => (StatusCode::UNAUTHORIZED, "unauthorized", None),
        CommerceError::Forbidden(_) => (StatusCode::FORBIDDEN, "forbidden", None),
        CommerceError::TenantQuarantined { .. } => {
            (StatusCode::FORBIDDEN, "tenant_quarantined", None)
        }
        CommerceError::CrossTenantViolation { .. } => {
            (StatusCode::FORBIDDEN, "cross_tenant_violation", None)
        }
        CommerceError::NotFound(_) => (StatusCode::NOT_FOUND, "not_found", None),
        CommerceError::BadRequest(_) => (StatusCode::BAD_REQUEST, "bad_request", None),
        CommerceError::CurrencyMismatch { .. } => {
            (StatusCode::BAD_REQUEST, "currency_mismatch", None)
        }
        CommerceError::Conflict(_) => (StatusCode::CONFLICT, "conflict", None),
        CommerceError::RateLimited {
            retry_after_secs, ..
        } => (
            StatusCode::TOO_MANY_REQUESTS,
            "rate_limited",
            Some(*retry_after_secs),
        ),
        CommerceError::Overloaded {
            retry_after_secs, ..
        } => (
            StatusCode::SERVICE_UNAVAILABLE,
            "service_overloaded",
            Some(*retry_after_secs),
        ),
        CommerceError::PaymentProvider(_) => (StatusCode::BAD_GATEWAY, "payment_provider", None),
        CommerceError::InvariantViolation(_) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            "invariant_violation",
            None,
        ),
        CommerceError::Internal(_) => (StatusCode::INTERNAL_SERVER_ERROR, "internal_error", None),
    }
}

pub fn map_error(err: CommerceError) -> Response {
    let (status, code, retry_after) = classify_commerce_error(&err);
    let msg = err.to_string();
    let mut resp = (
        status,
        Json(ErrorEnvelope {
            error: ErrorBody {
                code,
                message: &msg,
                retry_after_secs: retry_after,
            },
        }),
    )
        .into_response();

    if let Some(secs) = retry_after {
        let mut buf = [0u8; 20];
        let s = crate::plumbing::crypto::fmt_u64_stack(secs.max(1), &mut buf);
        if let Ok(val) = HeaderValue::from_bytes(s) {
            resp.headers_mut().insert(header::RETRY_AFTER, val);
        }
    }
    resp
}

/// Zero-allocation borrowed Bearer token extraction.
#[inline]
pub fn extract_bearer_ref(headers: &HeaderMap) -> Option<&str> {
    let raw = headers.get(header::AUTHORIZATION)?.to_str().ok()?;
    let stripped = raw
        .strip_prefix("Bearer ")
        .or_else(|| raw.strip_prefix("bearer "))?;
    let trimmed = stripped.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed)
    }
}

pub fn extract_bearer(headers: &HeaderMap) -> Option<String> {
    extract_bearer_ref(headers).map(ToString::to_string)
}

pub fn require_principal(
    kernel: &CommerceKernel,
    headers: &HeaderMap,
) -> Result<Principal, CommerceError> {
    let tok = extract_bearer_ref(headers)
        .ok_or_else(|| CommerceError::Unauthorized("missing Bearer token".to_string()))?;
    kernel
        .resolve_token(tok)
        .ok_or_else(|| CommerceError::Unauthorized("invalid or expired Bearer token".to_string()))
}

pub fn optional_principal(kernel: &CommerceKernel, headers: &HeaderMap) -> Option<Principal> {
    let tok = extract_bearer_ref(headers)?;
    kernel.resolve_token(tok)
}

/// Resolves `(owner_scope, is_guest, customer_id, segment)` for a storefront buyer request.
pub fn resolve_buyer_scope(
    kernel: &CommerceKernel,
    headers: &HeaderMap,
    tenant_id: &str,
) -> Result<(String, bool, Option<String>, Option<String>), CommerceError> {
    if let Some(p) = optional_principal(kernel, headers) {
        if p.role != crate::domain::tenant::TenantRole::PlatformAdmin && p.tenant_id != tenant_id {
            return Err(CommerceError::CrossTenantViolation {
                expected: tenant_id.to_string(),
                actual: p.tenant_id,
            });
        }
        return Ok((
            format!("user:{}", p.user_id),
            false,
            Some(p.user_id),
            p.segment,
        ));
    }
    if let Some(guest) = headers
        .get("x-guest-token")
        .or_else(|| headers.get("x-cart-token"))
        .and_then(|v| v.to_str().ok())
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        let valid_guest = (6..=128).contains(&guest.len())
            && guest
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b':' | b'-'));
        if !valid_guest {
            return Err(CommerceError::BadRequest(
                "invalid X-Guest-Token: must be 6-128 chars of [A-Za-z0-9._:-]".to_string(),
            ));
        }
        return Ok((format!("guest:{guest}"), true, None, None));
    }
    Err(CommerceError::Unauthorized(
        "provide Authorization Bearer token or X-Guest-Token header".to_string(),
    ))
}

pub fn parse_if_match_version(headers: &HeaderMap) -> Option<u64> {
    let raw = headers.get(header::IF_MATCH)?.to_str().ok()?.trim();
    let cleaned = raw
        .trim_matches('"')
        .trim_start_matches("W/\"")
        .trim_end_matches('"')
        .trim_start_matches('v');
    cleaned.parse::<u64>().ok()
}

/// Zero-allocation borrowed header extraction.
#[inline]
pub fn extract_header_ref<'a>(headers: &'a HeaderMap, name: &str) -> Option<&'a str> {
    headers
        .get(name)
        .and_then(|v| v.to_str().ok())
        .map(str::trim)
        .filter(|s| !s.is_empty())
}

pub fn extract_header_str(headers: &HeaderMap, name: &str) -> Option<String> {
    extract_header_ref(headers, name).map(ToString::to_string)
}

/// Extracts a bounded, sanitized client IP token (`cf-connecting-ip` preferred, else the
/// first comma-separated entry of `x-forwarded-for`), preventing header-stuffing spoofing.
pub fn extract_client_ip(headers: &HeaderMap) -> Option<String> {
    let raw = extract_header_ref(headers, "cf-connecting-ip").or_else(|| {
        extract_header_ref(headers, "x-forwarded-for")
            .and_then(|v| v.split(',').next().map(str::trim))
    })?;
    if raw.is_empty()
        || raw.len() > 64
        || raw
            .bytes()
            .any(|b| !(b.is_ascii_hexdigit() || b == b'.' || b == b':' || b == b'-'))
    {
        return None;
    }
    Some(raw.to_string())
}
