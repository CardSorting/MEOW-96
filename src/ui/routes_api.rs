// [LAYER: UI]
//! In-House Local Delivery Route Optimization, Driver Run-Sheet Stop Updates,
//! and Pure-Commerce Tenant Billing Profile HTTP Handlers.

use axum::{
    extract::{Path, State},
    http::{header, HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    Json,
};

use crate::core::{
    CommerceKernel, CreateDeliveryRouteInput, UpdateRouteStopStatusInput, UpdateTenantBillingInput,
};
use crate::ui::error_map::{extract_header_str, map_error, require_principal};

pub(crate) async fn create_delivery_route_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
    Json(input): Json<CreateDeliveryRouteInput>,
) -> Response {
    let principal = match require_principal(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    match kernel.create_delivery_route(&principal, &tenant.tenant_id, input) {
        Ok(out) => (
            StatusCode::CREATED,
            [(header::CACHE_CONTROL, "no-store")],
            Json(out),
        )
            .into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn list_delivery_routes_handler(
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
    match kernel.list_delivery_routes(&principal, &tenant.tenant_id, 100) {
        Ok(routes) => ([(header::CACHE_CONTROL, "no-store")], Json(routes)).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn dispatch_delivery_route_handler(
    State(kernel): State<CommerceKernel>,
    Path((slug, route_id)): Path<(String, String)>,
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
    match kernel.dispatch_delivery_route(&principal, &tenant.tenant_id, &route_id) {
        Ok(route) => ([(header::CACHE_CONTROL, "no-store")], Json(route)).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn rotate_delivery_route_token_handler(
    State(kernel): State<CommerceKernel>,
    Path((slug, route_id)): Path<(String, String)>,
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
    match kernel.rotate_delivery_route_token(&principal, &tenant.tenant_id, &route_id) {
        Ok(out) => ([(header::CACHE_CONTROL, "no-store")], Json(out)).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn update_delivery_stop_status_handler(
    State(kernel): State<CommerceKernel>,
    Path((slug, route_id, stop_id)): Path<(String, String, String)>,
    headers: HeaderMap,
    Json(input): Json<UpdateRouteStopStatusInput>,
) -> Response {
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    let ip = crate::ui::error_map::extract_client_ip(&headers).unwrap_or_else(|| "local".into());
    if let Err(retry) = kernel.rate_limiter().check_and_record(
        &format!("driver_stop:{}:{ip}", tenant.tenant_id),
        30,
        60,
    ) {
        return map_error(crate::domain::error::CommerceError::RateLimited {
            retry_after_secs: retry,
            message: "driver stop update rate limit exceeded".to_string(),
        });
    }
    let principal = require_principal(&kernel, &headers).ok();
    let driver_token = extract_header_str(&headers, "x-driver-token");
    match kernel.update_delivery_stop_status(
        principal.as_ref(),
        driver_token.as_deref(),
        &tenant.tenant_id,
        &route_id,
        &stop_id,
        input,
    ) {
        Ok(route) => ([(header::CACHE_CONTROL, "no-store")], Json(route)).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn get_billing_profile_handler(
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
    match kernel.get_tenant_billing_profile(&principal, &tenant.tenant_id) {
        Ok(profile) => ([(header::CACHE_CONTROL, "no-store")], Json(profile)).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn update_billing_profile_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
    Json(input): Json<UpdateTenantBillingInput>,
) -> Response {
    let principal = match require_principal(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    match kernel.update_tenant_billing_profile(&principal, &tenant.tenant_id, input) {
        Ok(profile) => ([(header::CACHE_CONTROL, "no-store")], Json(profile)).into_response(),
        Err(e) => map_error(e),
    }
}
