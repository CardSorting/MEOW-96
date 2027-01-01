// [LAYER: UI]
//! Local Commerce (BOPIS Store Pickup & Same-Day Local Delivery Quote) Axum HTTP Handlers.

use axum::{
    extract::{Path, State},
    http::{header, HeaderMap},
    response::{IntoResponse, Response},
    Json,
};
use serde::Deserialize;

use crate::core::{CommerceKernel, SaveLocalCommerceConfigInput};
use crate::domain::error::CommerceError;
use crate::ui::error_map::{extract_header_str, map_error, require_principal};

pub(crate) async fn get_local_commerce_config_handler(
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
    if let Err(e) = crate::domain::tenant::authorize(
        &principal,
        &tenant.tenant_id,
        crate::domain::tenant::Permission::CatalogWrite,
    ) {
        return map_error(e);
    }
    match kernel.get_local_commerce_config(&tenant.tenant_id) {
        Ok(cfg) => ([(header::CACHE_CONTROL, "no-store")], Json(cfg)).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn save_local_commerce_config_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
    Json(input): Json<SaveLocalCommerceConfigInput>,
) -> Response {
    let principal = match require_principal(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    match kernel.save_local_commerce_config(&principal, &tenant.tenant_id, input) {
        Ok(cfg) => ([(header::CACHE_CONTROL, "no-store")], Json(cfg)).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn get_local_commerce_options_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
) -> Response {
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    match kernel.get_public_local_commerce_options(&tenant.tenant_id) {
        Ok(opts) => Json(opts).into_response(),
        Err(e) => map_error(e),
    }
}

#[derive(Deserialize)]
pub(crate) struct LocalQuoteReq {
    distance_km: f64,
    #[serde(default)]
    order_subtotal_minor: i64,
}

pub(crate) async fn quote_local_delivery_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
    Json(req): Json<LocalQuoteReq>,
) -> Response {
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    let caller = extract_header_str(&headers, "cf-connecting-ip")
        .or_else(|| extract_header_str(&headers, "x-guest-token"))
        .unwrap_or_else(|| "anon".to_string());
    if let Err(retry) = kernel.rate_limiter().check_and_record(
        &format!("lc_quote:{}:{caller}", tenant.tenant_id),
        30,
        60,
    ) {
        return map_error(CommerceError::RateLimited {
            retry_after_secs: retry,
            message: "too many local delivery quote requests; retry shortly".to_string(),
        });
    }
    match kernel.quote_local_delivery(&tenant.tenant_id, req.distance_km, req.order_subtotal_minor)
    {
        Ok(quote) => ([(header::CACHE_CONTROL, "no-store")], Json(quote)).into_response(),
        Err(e) => map_error(e),
    }
}
