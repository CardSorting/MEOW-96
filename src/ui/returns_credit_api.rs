// [LAYER: UI]
//! Returns (RMA) Lifecycle & Customer Store-Credit Wallet HTTP Handlers.

use axum::{
    extract::{Path, Query, State},
    http::{header, HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use serde::Deserialize;

use crate::core::{CommerceKernel, CreateReturnInput, ProcessReturnInput};
use crate::domain::money::CurrencyCode;
use crate::ui::error_map::{map_error, optional_principal, require_principal, resolve_buyer_scope};

#[derive(Deserialize)]
pub(crate) struct ListReturnsQuery {
    #[serde(default)]
    order_id: Option<String>,
}

pub(crate) async fn list_returns_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    Query(q): Query<ListReturnsQuery>,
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
    match kernel.list_returns(&principal, &tenant.tenant_id, q.order_id.as_deref(), 200) {
        Ok(list) => ([(header::CACHE_CONTROL, "no-store")], Json(list)).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn create_return_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
    Json(input): Json<CreateReturnInput>,
) -> Response {
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    let ip = crate::ui::error_map::extract_client_ip(&headers).unwrap_or_else(|| "local".into());
    if let Err(retry) = kernel.rate_limiter().check_and_record(
        &format!("rma_create:{}:{ip}", tenant.tenant_id),
        20,
        60,
    ) {
        return map_error(crate::domain::error::CommerceError::RateLimited {
            retry_after_secs: retry,
            message: "return request rate limit exceeded".to_string(),
        });
    }
    let principal = optional_principal(&kernel, &headers);
    let caller_scope = resolve_buyer_scope(&kernel, &headers, &tenant.tenant_id)
        .ok()
        .map(|(s, _, _, _)| s);
    match kernel.create_return_request(
        &tenant.tenant_id,
        principal.as_ref(),
        caller_scope.as_deref(),
        input,
    ) {
        Ok(rma) => (
            StatusCode::CREATED,
            [(header::CACHE_CONTROL, "no-store")],
            Json(rma),
        )
            .into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn process_return_handler(
    State(kernel): State<CommerceKernel>,
    Path((slug, return_id)): Path<(String, String)>,
    headers: HeaderMap,
    Json(input): Json<ProcessReturnInput>,
) -> Response {
    let principal = match require_principal(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    match kernel.process_return(&principal, &tenant.tenant_id, &return_id, input) {
        Ok(rma) => ([(header::CACHE_CONTROL, "no-store")], Json(rma)).into_response(),
        Err(e) => map_error(e),
    }
}

#[derive(Deserialize)]
pub(crate) struct CreditCurrencyQuery {
    #[serde(default)]
    currency: Option<String>,
}

pub(crate) async fn get_store_credit_handler(
    State(kernel): State<CommerceKernel>,
    Path((slug, customer_id)): Path<(String, String)>,
    Query(q): Query<CreditCurrencyQuery>,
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
    let currency = match q.currency.as_deref() {
        Some(c) => match CurrencyCode::parse(c) {
            Ok(code) => code,
            Err(e) => return map_error(e),
        },
        None => tenant.default_currency,
    };
    match kernel.get_store_credit_summary(&principal, &tenant.tenant_id, &customer_id, currency) {
        Ok(summary) => ([(header::CACHE_CONTROL, "no-store")], Json(summary)).into_response(),
        Err(e) => map_error(e),
    }
}

#[derive(Deserialize)]
pub(crate) struct IssueCreditReq {
    amount_minor: i64,
    #[serde(default)]
    currency: Option<String>,
    #[serde(default = "default_issue_memo")]
    memo: String,
}
fn default_issue_memo() -> String {
    "manual_issue".to_string()
}

pub(crate) async fn issue_store_credit_handler(
    State(kernel): State<CommerceKernel>,
    Path((slug, customer_id)): Path<(String, String)>,
    headers: HeaderMap,
    Json(req): Json<IssueCreditReq>,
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
    match kernel.issue_store_credit_entry(
        &principal,
        &tenant.tenant_id,
        &customer_id,
        currency,
        req.amount_minor,
        req.memo,
    ) {
        Ok(entry) => (
            StatusCode::CREATED,
            [(header::CACHE_CONTROL, "no-store")],
            Json(entry),
        )
            .into_response(),
        Err(e) => map_error(e),
    }
}

#[derive(Deserialize)]
pub(crate) struct RedeemCreditReq {
    amount_minor: i64,
    #[serde(default)]
    currency: Option<String>,
    #[serde(default = "default_redeem_ref")]
    reference_id: String,
    #[serde(default = "default_redeem_memo")]
    memo: String,
}
fn default_redeem_ref() -> String {
    "manual_redeem".to_string()
}
fn default_redeem_memo() -> String {
    "manual_redeem".to_string()
}

pub(crate) async fn redeem_store_credit_handler(
    State(kernel): State<CommerceKernel>,
    Path((slug, customer_id)): Path<(String, String)>,
    headers: HeaderMap,
    Json(req): Json<RedeemCreditReq>,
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
    match kernel.redeem_store_credit_entry(
        &principal,
        &tenant.tenant_id,
        &customer_id,
        currency,
        req.amount_minor,
        req.reference_id,
        req.memo,
    ) {
        Ok(entry) => ([(header::CACHE_CONTROL, "no-store")], Json(entry)).into_response(),
        Err(e) => map_error(e),
    }
}

#[derive(Deserialize)]
pub(crate) struct ReverseCreditReq {
    #[serde(default = "default_rev_reason")]
    reason: String,
}
fn default_rev_reason() -> String {
    "operator_reversal".to_string()
}

pub(crate) async fn reverse_store_credit_handler(
    State(kernel): State<CommerceKernel>,
    Path((slug, entry_id)): Path<(String, String)>,
    headers: HeaderMap,
    req: Option<Json<ReverseCreditReq>>,
) -> Response {
    let principal = match require_principal(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    let reason = req
        .map(|Json(r)| r.reason)
        .unwrap_or_else(default_rev_reason);
    match kernel.reverse_store_credit_entry(&principal, &tenant.tenant_id, &entry_id, reason) {
        Ok(entry) => ([(header::CACHE_CONTROL, "no-store")], Json(entry)).into_response(),
        Err(e) => map_error(e),
    }
}
