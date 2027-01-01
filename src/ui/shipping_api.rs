// [LAYER: UI]
//! Multi-Tenant BYOC Shipping Credentials, Carrier Rate Quoting & Label Purchase HTTP Handlers.

use axum::{
    extract::{Path, State},
    http::{header, HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    Json,
};

use crate::core::{
    BuyShippingLabelInput, CommerceKernel, QuoteOrderShippingInput, SaveByocShippingInput,
};
use crate::ui::error_map::{map_error, require_principal};

pub(crate) async fn get_byoc_shipping_handler(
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
    match kernel.get_byoc_shipping_summary(&principal, &tenant.tenant_id) {
        Ok(summary) => ([(header::CACHE_CONTROL, "no-store")], Json(summary)).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn save_byoc_shipping_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
    Json(input): Json<SaveByocShippingInput>,
) -> Response {
    let principal = match require_principal(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    match kernel.save_byoc_shipping_config(&principal, &tenant.tenant_id, input) {
        Ok(summary) => ([(header::CACHE_CONTROL, "no-store")], Json(summary)).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn delete_byoc_shipping_handler(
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
    match kernel.delete_byoc_shipping_config(&principal, &tenant.tenant_id) {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn quote_order_shipping_rates_handler(
    State(kernel): State<CommerceKernel>,
    Path((slug, order_id)): Path<(String, String)>,
    headers: HeaderMap,
    Json(input): Json<QuoteOrderShippingInput>,
) -> Response {
    let principal = match require_principal(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    match kernel.quote_order_shipping_rates(&principal, &tenant.tenant_id, &order_id, input) {
        Ok(rates) => ([(header::CACHE_CONTROL, "no-store")], Json(rates)).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn buy_order_shipping_label_handler(
    State(kernel): State<CommerceKernel>,
    Path((slug, order_id)): Path<(String, String)>,
    headers: HeaderMap,
    Json(input): Json<BuyShippingLabelInput>,
) -> Response {
    let principal = match require_principal(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    match kernel.buy_order_shipping_label(&principal, &tenant.tenant_id, &order_id, input) {
        Ok(outcome) => (
            StatusCode::CREATED,
            [(header::CACHE_CONTROL, "no-store")],
            Json(outcome),
        )
            .into_response(),
        Err(e) => map_error(e),
    }
}
