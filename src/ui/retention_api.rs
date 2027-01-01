// [LAYER: UI]
//! Buyer Saved-for-Later, Abandoned-Cart Recovery, Multi-Currency Price-Books,
//! and Merchant Customer LTV CRM HTTP Handlers.

use axum::{
    extract::{Path, Query, State},
    http::{header, HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use serde::Deserialize;

use crate::core::{
    CommerceKernel, IssueCartRecoveryInput, RecoverCartInput, SaveForLaterInput,
    UpdatePriceBooksInput,
};
use crate::ui::error_map::{map_error, require_principal, resolve_buyer_scope};

pub(crate) async fn list_saved_for_later_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
) -> Response {
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    let (owner_scope, _, _, _) = match resolve_buyer_scope(&kernel, &headers, &tenant.tenant_id) {
        Ok(v) => v,
        Err(e) => return map_error(e),
    };
    match kernel.list_saved_for_later(&tenant.tenant_id, &owner_scope) {
        Ok(items) => ([(header::CACHE_CONTROL, "no-store")], Json(items)).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn save_for_later_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
    Json(input): Json<SaveForLaterInput>,
) -> Response {
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    let (owner_scope, _, _, _) = match resolve_buyer_scope(&kernel, &headers, &tenant.tenant_id) {
        Ok(v) => v,
        Err(e) => return map_error(e),
    };
    match kernel.save_item_for_later(&tenant.tenant_id, &owner_scope, input) {
        Ok(item) => (
            StatusCode::CREATED,
            [(header::CACHE_CONTROL, "no-store")],
            Json(item),
        )
            .into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn delete_saved_for_later_handler(
    State(kernel): State<CommerceKernel>,
    Path((slug, item_id)): Path<(String, String)>,
    headers: HeaderMap,
) -> Response {
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    let (owner_scope, _, _, _) = match resolve_buyer_scope(&kernel, &headers, &tenant.tenant_id) {
        Ok(v) => v,
        Err(e) => return map_error(e),
    };
    match kernel.delete_saved_for_later(&tenant.tenant_id, &owner_scope, &item_id) {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn move_saved_for_later_to_cart_handler(
    State(kernel): State<CommerceKernel>,
    Path((slug, item_id)): Path<(String, String)>,
    headers: HeaderMap,
) -> Response {
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    let (owner_scope, is_guest, _, segment) =
        match resolve_buyer_scope(&kernel, &headers, &tenant.tenant_id) {
            Ok(v) => v,
            Err(e) => return map_error(e),
        };
    match kernel.move_saved_for_later_to_cart(
        &tenant.tenant_id,
        &owner_scope,
        is_guest,
        segment,
        &item_id,
    ) {
        Ok(cart) => ([(header::CACHE_CONTROL, "no-store")], Json(cart)).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn issue_cart_recovery_token_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
    Json(input): Json<IssueCartRecoveryInput>,
) -> Response {
    let principal = match require_principal(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    match kernel.issue_cart_recovery_token(&principal, &tenant.tenant_id, input) {
        Ok(out) => ([(header::CACHE_CONTROL, "no-store")], Json(out)).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn recover_abandoned_cart_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
    Json(input): Json<RecoverCartInput>,
) -> Response {
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    let ip = crate::ui::error_map::extract_client_ip(&headers).unwrap_or_else(|| "local".into());
    if let Err(retry) = kernel.rate_limiter().check_and_record(
        &format!("cart_recover:{}:{ip}", tenant.tenant_id),
        20,
        60,
    ) {
        return map_error(crate::domain::error::CommerceError::RateLimited {
            retry_after_secs: retry,
            message: "cart recovery rate limit exceeded".to_string(),
        });
    }
    let (owner_scope, is_guest, _, segment) =
        match resolve_buyer_scope(&kernel, &headers, &tenant.tenant_id) {
            Ok(v) => v,
            Err(e) => return map_error(e),
        };
    match kernel.recover_abandoned_cart(&tenant.tenant_id, &owner_scope, is_guest, segment, input) {
        Ok(cart) => ([(header::CACHE_CONTROL, "no-store")], Json(cart)).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn update_product_price_books_handler(
    State(kernel): State<CommerceKernel>,
    Path((slug, product_id)): Path<(String, String)>,
    headers: HeaderMap,
    Json(input): Json<UpdatePriceBooksInput>,
) -> Response {
    let principal = match require_principal(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    match kernel.update_product_price_books(&principal, &tenant.tenant_id, &product_id, input) {
        Ok(prod) => ([(header::CACHE_CONTROL, "no-store")], Json(prod)).into_response(),
        Err(e) => map_error(e),
    }
}

#[derive(Deserialize)]
pub(crate) struct CustomersLtvQuery {
    #[serde(default = "default_crm_limit")]
    limit: usize,
}
fn default_crm_limit() -> usize {
    100
}

pub(crate) async fn list_customers_ltv_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    Query(q): Query<CustomersLtvQuery>,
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
    match kernel.list_customers_ltv(&principal, &tenant.tenant_id, q.limit) {
        Ok(list) => ([(header::CACHE_CONTROL, "no-store")], Json(list)).into_response(),
        Err(e) => map_error(e),
    }
}
