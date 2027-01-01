// [LAYER: UI]
//! Merchant Payout Settlement, Multi-Jurisdiction Tax Preview & Buyer Address Book HTTP Handlers.

use axum::{
    extract::{Path, Query, State},
    http::{header, HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use serde::Deserialize;

use crate::core::{CommerceKernel, CreatePayoutInput, TaxPreviewInput, UpsertSavedAddressInput};
use crate::domain::money::CurrencyCode;
use crate::ui::error_map::{map_error, require_principal, resolve_buyer_scope};

#[derive(Deserialize)]
pub(crate) struct BalanceQuery {
    #[serde(default = "default_usd")]
    currency: String,
}

fn default_usd() -> String {
    "USD".to_string()
}

pub(crate) async fn get_merchant_balance_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    Query(q): Query<BalanceQuery>,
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
    let currency = match CurrencyCode::parse(&q.currency) {
        Ok(c) => c,
        Err(e) => return map_error(e),
    };
    match kernel.get_merchant_balance(&principal, &tenant.tenant_id, &currency) {
        Ok(summary) => ([(header::CACHE_CONTROL, "no-store")], Json(summary)).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn create_merchant_payout_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
    Json(input): Json<CreatePayoutInput>,
) -> Response {
    let principal = match require_principal(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    match kernel.create_merchant_payout(&principal, &tenant.tenant_id, input) {
        Ok((payout, replayed)) => {
            let status = if replayed {
                StatusCode::OK
            } else {
                StatusCode::CREATED
            };
            (
                status,
                [(header::CACHE_CONTROL, "no-store")],
                Json(serde_json::json!({
                    "payout": payout,
                    "replayed": replayed,
                })),
            )
                .into_response()
        }
        Err(e) => map_error(e),
    }
}

pub(crate) async fn list_merchant_payouts_handler(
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
    match kernel.list_merchant_payouts(&principal, &tenant.tenant_id, 100) {
        Ok(list) => ([(header::CACHE_CONTROL, "no-store")], Json(list)).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn preview_tax_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
    Json(input): Json<TaxPreviewInput>,
) -> Response {
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    let (owner_scope, _, _, segment) =
        match resolve_buyer_scope(&kernel, &headers, &tenant.tenant_id) {
            Ok(v) => v,
            Err(e) => return map_error(e),
        };
    match kernel.preview_cart_tax(&tenant.tenant_id, &owner_scope, segment.as_deref(), input) {
        Ok(report) => ([(header::CACHE_CONTROL, "no-store")], Json(report)).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn list_my_addresses_handler(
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
    if principal.role != crate::domain::tenant::TenantRole::PlatformAdmin
        && principal.tenant_id != tenant.tenant_id
    {
        return map_error(crate::domain::error::CommerceError::CrossTenantViolation {
            expected: tenant.tenant_id,
            actual: principal.tenant_id,
        });
    }
    let owner_scope = format!("user:{}", principal.user_id);
    let addrs = kernel.list_saved_addresses(&tenant.tenant_id, &owner_scope);
    ([(header::CACHE_CONTROL, "no-store")], Json(addrs)).into_response()
}

pub(crate) async fn upsert_my_address_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
    Json(input): Json<UpsertSavedAddressInput>,
) -> Response {
    let principal = match require_principal(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    if principal.role != crate::domain::tenant::TenantRole::PlatformAdmin
        && principal.tenant_id != tenant.tenant_id
    {
        return map_error(crate::domain::error::CommerceError::CrossTenantViolation {
            expected: tenant.tenant_id,
            actual: principal.tenant_id,
        });
    }
    let owner_scope = format!("user:{}", principal.user_id);
    match kernel.upsert_saved_address(&tenant.tenant_id, &owner_scope, input) {
        Ok(addr) => (
            StatusCode::CREATED,
            [(header::CACHE_CONTROL, "no-store")],
            Json(addr),
        )
            .into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn delete_my_address_handler(
    State(kernel): State<CommerceKernel>,
    Path((slug, address_id)): Path<(String, String)>,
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
    if principal.role != crate::domain::tenant::TenantRole::PlatformAdmin
        && principal.tenant_id != tenant.tenant_id
    {
        return map_error(crate::domain::error::CommerceError::CrossTenantViolation {
            expected: tenant.tenant_id,
            actual: principal.tenant_id,
        });
    }
    let owner_scope = format!("user:{}", principal.user_id);
    match kernel.delete_saved_address(&tenant.tenant_id, &owner_scope, &address_id) {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(e) => map_error(e),
    }
}
