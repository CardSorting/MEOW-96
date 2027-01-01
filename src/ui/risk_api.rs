// [LAYER: UI]
//! Merchant Risk Assessment, PlatformAdmin Risk Override, and SSRF-Guarded Outbound Webhook
//! Endpoint Subscription Axum HTTP Handlers.

use axum::{
    extract::{Path, State},
    http::{header, HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    Json,
};

use crate::core::{CommerceKernel, CreateWebhookEndpointInput, SetRiskOverrideInput};
use crate::ui::error_map::{map_error, require_principal};

pub(crate) async fn get_merchant_risk_handler(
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
    match kernel.assess_merchant_risk(&principal, &tenant.tenant_id) {
        Ok(report) => ([(header::CACHE_CONTROL, "no-store")], Json(report)).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn set_merchant_risk_override_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
    Json(input): Json<SetRiskOverrideInput>,
) -> Response {
    let principal = match require_principal(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    match kernel.set_merchant_risk_override(&principal, &tenant.tenant_id, input) {
        Ok(rec) => ([(header::CACHE_CONTROL, "no-store")], Json(rec)).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn create_webhook_endpoint_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
    Json(input): Json<CreateWebhookEndpointInput>,
) -> Response {
    let principal = match require_principal(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    match kernel.create_webhook_endpoint(&principal, &tenant.tenant_id, input) {
        Ok(out) => (
            StatusCode::CREATED,
            [(header::CACHE_CONTROL, "no-store")],
            Json(out),
        )
            .into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn list_webhook_endpoints_handler(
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
    match kernel.list_webhook_endpoints(&principal, &tenant.tenant_id) {
        Ok(list) => ([(header::CACHE_CONTROL, "no-store")], Json(list)).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn delete_webhook_endpoint_handler(
    State(kernel): State<CommerceKernel>,
    Path((slug, endpoint_id)): Path<(String, String)>,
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
    match kernel.delete_webhook_endpoint(&principal, &tenant.tenant_id, &endpoint_id) {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(e) => map_error(e),
    }
}
