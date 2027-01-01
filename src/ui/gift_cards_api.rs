// [LAYER: UI]
//! SHA-256 Gift Card Issuance, Balance Lookup, Redemption & Disable Axum HTTP Handlers.

use axum::{
    extract::{Path, State},
    http::{header, HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use chrono::{DateTime, Utc};
use serde::Deserialize;

use crate::core::CommerceKernel;
use crate::domain::error::CommerceError;
use crate::domain::money::CurrencyCode;
use crate::ui::error_map::{extract_client_ip, map_error, require_principal, resolve_buyer_scope};

#[derive(Deserialize)]
pub(crate) struct IssueGiftCardReq {
    amount_minor: i64,
    #[serde(default)]
    currency: Option<String>,
    #[serde(default)]
    recipient_email: Option<String>,
    #[serde(default)]
    expires_at: Option<DateTime<Utc>>,
}

pub(crate) async fn issue_gift_card_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
    Json(req): Json<IssueGiftCardReq>,
) -> Response {
    let principal = match require_principal(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    let currency = match req.currency.as_deref() {
        Some(c) => match CurrencyCode::parse(c) {
            Ok(code) => code,
            Err(e) => return map_error(e),
        },
        None => tenant.default_currency,
    };
    match kernel.issue_gift_card(
        &principal,
        &tenant.tenant_id,
        currency,
        req.amount_minor,
        req.recipient_email,
        req.expires_at,
    ) {
        Ok(issued) => (
            StatusCode::CREATED,
            [(header::CACHE_CONTROL, "no-store")],
            Json(issued),
        )
            .into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn list_gift_cards_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
) -> Response {
    let principal = match require_principal(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    match kernel.list_gift_cards(&principal, &tenant.tenant_id) {
        Ok(cards) => ([(header::CACHE_CONTROL, "no-store")], Json(cards)).into_response(),
        Err(e) => map_error(e),
    }
}

#[derive(Deserialize)]
pub(crate) struct LookupGiftCardReq {
    code: String,
}

pub(crate) async fn lookup_gift_card_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
    Json(req): Json<LookupGiftCardReq>,
) -> Response {
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    let ip = extract_client_ip(&headers).unwrap_or_else(|| "unknown".to_string());
    if let Err(retry) = kernel.rate_limiter().check_and_record(
        &format!("gc_lookup:{}:{ip}", tenant.tenant_id),
        10,
        60,
    ) {
        return map_error(CommerceError::RateLimited {
            retry_after_secs: retry,
            message: "gift card lookup rate limit exceeded".to_string(),
        });
    }
    match kernel.lookup_gift_card(&tenant.tenant_id, &req.code) {
        Ok(card) => ([(header::CACHE_CONTROL, "no-store")], Json(card)).into_response(),
        Err(e) => map_error(e),
    }
}

#[derive(Deserialize)]
pub(crate) struct RedeemGiftCardReq {
    code: String,
    #[serde(default)]
    amount_minor: Option<i64>,
}

pub(crate) async fn redeem_gift_card_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
    Json(req): Json<RedeemGiftCardReq>,
) -> Response {
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    let (owner_scope, _, _, _) = match resolve_buyer_scope(&kernel, &headers, &tenant.tenant_id) {
        Ok(v) => v,
        Err(e) => return map_error(e),
    };
    let ip = extract_client_ip(&headers).unwrap_or_else(|| "unknown".to_string());
    if let Err(retry) = kernel.rate_limiter().check_and_record(
        &format!("gc_redeem:{}:{ip}:{owner_scope}", tenant.tenant_id),
        10,
        60,
    ) {
        return map_error(CommerceError::RateLimited {
            retry_after_secs: retry,
            message: "gift card redemption rate limit exceeded".to_string(),
        });
    }
    match kernel.redeem_gift_card(&tenant.tenant_id, &owner_scope, &req.code, req.amount_minor) {
        Ok(card) => ([(header::CACHE_CONTROL, "no-store")], Json(card)).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn disable_gift_card_handler(
    State(kernel): State<CommerceKernel>,
    Path((slug, card_id)): Path<(String, String)>,
    headers: HeaderMap,
) -> Response {
    let principal = match require_principal(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    match kernel.disable_gift_card(&principal, &tenant.tenant_id, &card_id) {
        Ok(card) => ([(header::CACHE_CONTROL, "no-store")], Json(card)).into_response(),
        Err(e) => map_error(e),
    }
}
