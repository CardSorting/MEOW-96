// [LAYER: UI]
//! Extracted Buyer Self-Service, Cart Line CRUD, Promo Validation Preview,
//! and Anti-Enumeration Order Tracking Axum HTTP handlers.

use axum::{
    extract::{Path, Query, State},
    http::{header, HeaderMap, HeaderValue},
    response::{IntoResponse, Response},
    Json,
};
use serde::Deserialize;

use crate::core::{AddCartItemInput, CommerceKernel};
use crate::domain::error::CommerceError;
use crate::domain::order::ShippingAddress;
use crate::domain::workload::WorkloadLane;
use crate::ui::error_map::{
    map_error, parse_if_match_version, require_principal, resolve_buyer_scope,
};

fn cart_etag_response(cart: crate::domain::cart::Cart) -> Response {
    let ver = cart.version;
    let mut resp = Json(cart).into_response();
    if let Ok(etag) = HeaderValue::from_str(&format!("\"v{ver}\"")) {
        resp.headers_mut().insert(header::ETAG, etag);
    }
    resp
}

#[derive(Deserialize)]
pub(crate) struct UpdateLineReq {
    #[serde(default)]
    variant_id: Option<String>,
    quantity: i64,
    #[serde(default = "default_sf")]
    storefront_id: String,
    #[serde(default = "default_mkt")]
    market: String,
    #[serde(default)]
    currency: Option<String>,
    #[serde(default)]
    expected_version: Option<u64>,
}
fn default_sf() -> String {
    "web".to_string()
}
fn default_mkt() -> String {
    "US".to_string()
}

pub(crate) async fn update_cart_item_handler(
    State(kernel): State<CommerceKernel>,
    Path((slug, product_id)): Path<(String, String)>,
    headers: HeaderMap,
    Json(req): Json<UpdateLineReq>,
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
    let _permit = match kernel
        .isolation()
        .acquire(WorkloadLane::CartWrite, &tenant.tenant_id)
        .await
    {
        Ok(p) => p,
        Err(rej) => {
            return map_error(CommerceError::Overloaded {
                retry_after_secs: rej.retry_after_secs,
                message: rej.message,
            });
        }
    };
    let expected_version = req
        .expected_version
        .or_else(|| parse_if_match_version(&headers));
    let input = AddCartItemInput {
        product_id,
        variant_id: req.variant_id,
        quantity: req.quantity,
        storefront_id: req.storefront_id,
        market: req.market,
        currency: req.currency,
        expected_version,
    };
    match kernel.update_cart_item(&tenant.tenant_id, &owner_scope, is_guest, segment, input) {
        Ok(cart) => cart_etag_response(cart),
        Err(e) => map_error(e),
    }
}

#[derive(Deserialize)]
pub(crate) struct RemoveLineQuery {
    #[serde(default)]
    variant_id: Option<String>,
}

pub(crate) async fn remove_cart_item_handler(
    State(kernel): State<CommerceKernel>,
    Path((slug, product_id)): Path<(String, String)>,
    Query(q): Query<RemoveLineQuery>,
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
    let _permit = match kernel
        .isolation()
        .acquire(WorkloadLane::CartWrite, &tenant.tenant_id)
        .await
    {
        Ok(p) => p,
        Err(rej) => {
            return map_error(CommerceError::Overloaded {
                retry_after_secs: rej.retry_after_secs,
                message: rej.message,
            });
        }
    };
    let expected_version = parse_if_match_version(&headers);
    match kernel.remove_cart_item(
        &tenant.tenant_id,
        &owner_scope,
        &product_id,
        q.variant_id.as_deref(),
        expected_version,
    ) {
        Ok(cart) => cart_etag_response(cart),
        Err(e) => map_error(e),
    }
}

#[derive(Deserialize)]
pub(crate) struct ValidatePromoReq {
    codes: Vec<String>,
    #[serde(default)]
    customer_email: Option<String>,
}

pub(crate) async fn validate_promo_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
    Json(req): Json<ValidatePromoReq>,
) -> Response {
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    let (owner_scope, _, _, _) = match resolve_buyer_scope(&kernel, &headers, &tenant.tenant_id) {
        Ok(v) => v,
        Err(e) => return map_error(e),
    };
    let _permit = match kernel
        .isolation()
        .acquire(WorkloadLane::CartRead, &tenant.tenant_id)
        .await
    {
        Ok(p) => p,
        Err(rej) => {
            return map_error(CommerceError::Overloaded {
                retry_after_secs: rej.retry_after_secs,
                message: rej.message,
            });
        }
    };
    match kernel.validate_promotions_preview(
        &tenant.tenant_id,
        &owner_scope,
        &req.codes,
        req.customer_email.as_deref(),
    ) {
        Ok(eval) => Json(eval).into_response(),
        Err(e) => map_error(e),
    }
}

#[derive(Deserialize)]
pub(crate) struct TrackingQuery {
    #[serde(default)]
    order_token: Option<String>,
}

pub(crate) async fn get_order_tracking_handler(
    State(kernel): State<CommerceKernel>,
    Path((slug, order_id)): Path<(String, String)>,
    Query(q): Query<TrackingQuery>,
    headers: HeaderMap,
) -> Response {
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    let ip = crate::ui::error_map::extract_client_ip(&headers).unwrap_or_else(|| "local".into());
    if let Err(retry) =
        kernel
            .rate_limiter()
            .check_and_record(&format!("track:{}:{ip}", tenant.tenant_id), 30, 60)
    {
        return map_error(CommerceError::RateLimited {
            retry_after_secs: retry,
            message: "order tracking rate limit exceeded".to_string(),
        });
    }
    let _permit = match kernel
        .isolation()
        .acquire(WorkloadLane::CartRead, &tenant.tenant_id)
        .await
    {
        Ok(p) => p,
        Err(rej) => {
            return map_error(CommerceError::Overloaded {
                retry_after_secs: rej.retry_after_secs,
                message: rej.message,
            });
        }
    };
    let caller_scope = resolve_buyer_scope(&kernel, &headers, &tenant.tenant_id)
        .ok()
        .map(|(s, _, _, _)| s);
    match kernel.get_order_tracking(
        &tenant.tenant_id,
        &order_id,
        caller_scope.as_deref(),
        q.order_token.as_deref(),
    ) {
        Ok(view) => ([(header::CACHE_CONTROL, "no-store")], Json(view)).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn list_my_orders_handler(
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
        return map_error(CommerceError::CrossTenantViolation {
            expected: tenant.tenant_id,
            actual: principal.tenant_id,
        });
    }
    let owner_scope = format!("user:{}", principal.user_id);
    match kernel.list_customer_orders(&tenant.tenant_id, &owner_scope) {
        Ok(orders) => ([(header::CACHE_CONTROL, "no-store")], Json(orders)).into_response(),
        Err(e) => map_error(e),
    }
}

#[derive(Deserialize, Default)]
pub(crate) struct ReorderReq {
    #[serde(default)]
    order_token: Option<String>,
}

pub(crate) async fn reorder_into_cart_handler(
    State(kernel): State<CommerceKernel>,
    Path((slug, order_id)): Path<(String, String)>,
    headers: HeaderMap,
    req: Option<Json<ReorderReq>>,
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
    // Routed onto CartWrite (NOT Checkout like legacy GALXAI!) so reorders never starve paid checkouts.
    let _permit = match kernel
        .isolation()
        .acquire(WorkloadLane::CartWrite, &tenant.tenant_id)
        .await
    {
        Ok(p) => p,
        Err(rej) => {
            return map_error(CommerceError::Overloaded {
                retry_after_secs: rej.retry_after_secs,
                message: rej.message,
            });
        }
    };
    let token = req.and_then(|Json(r)| r.order_token);
    match kernel.reorder_into_cart(
        &tenant.tenant_id,
        &order_id,
        &owner_scope,
        is_guest,
        token.as_deref(),
        segment,
    ) {
        Ok(cart) => cart_etag_response(cart),
        Err(e) => map_error(e),
    }
}

#[derive(Deserialize, Default)]
pub(crate) struct CustomerCancelReq {
    #[serde(default)]
    order_token: Option<String>,
    #[serde(default)]
    reason: Option<String>,
}

pub(crate) async fn customer_cancel_order_handler(
    State(kernel): State<CommerceKernel>,
    Path((slug, order_id)): Path<(String, String)>,
    headers: HeaderMap,
    req: Option<Json<CustomerCancelReq>>,
) -> Response {
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    let ip = crate::ui::error_map::extract_client_ip(&headers).unwrap_or_else(|| "local".into());
    if let Err(retry) = kernel.rate_limiter().check_and_record(
        &format!("ord_cancel:{}:{ip}", tenant.tenant_id),
        20,
        60,
    ) {
        return map_error(CommerceError::RateLimited {
            retry_after_secs: retry,
            message: "order cancellation rate limit exceeded".to_string(),
        });
    }
    let _permit = match kernel
        .isolation()
        .acquire(WorkloadLane::Checkout, &tenant.tenant_id)
        .await
    {
        Ok(p) => p,
        Err(rej) => {
            return map_error(CommerceError::Overloaded {
                retry_after_secs: rej.retry_after_secs,
                message: rej.message,
            });
        }
    };
    let caller_scope = resolve_buyer_scope(&kernel, &headers, &tenant.tenant_id)
        .ok()
        .map(|(s, _, _, _)| s);
    let body = req.map(|Json(r)| r).unwrap_or_default();
    match kernel.customer_cancel_order(
        &tenant.tenant_id,
        &order_id,
        caller_scope.as_deref(),
        body.order_token.as_deref(),
        body.reason,
    ) {
        Ok(order) => ([(header::CACHE_CONTROL, "no-store")], Json(order)).into_response(),
        Err(e) => map_error(e),
    }
}

#[derive(Deserialize)]
pub(crate) struct UpdateShippingReq {
    #[serde(default)]
    order_token: Option<String>,
    shipping_address: ShippingAddress,
}

pub(crate) async fn customer_update_shipping_handler(
    State(kernel): State<CommerceKernel>,
    Path((slug, order_id)): Path<(String, String)>,
    headers: HeaderMap,
    Json(req): Json<UpdateShippingReq>,
) -> Response {
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    let ip = crate::ui::error_map::extract_client_ip(&headers).unwrap_or_else(|| "local".into());
    if let Err(retry) = kernel.rate_limiter().check_and_record(
        &format!("ord_ship:{}:{ip}", tenant.tenant_id),
        20,
        60,
    ) {
        return map_error(CommerceError::RateLimited {
            retry_after_secs: retry,
            message: "shipping address update rate limit exceeded".to_string(),
        });
    }
    let _permit = match kernel
        .isolation()
        .acquire(WorkloadLane::CartWrite, &tenant.tenant_id)
        .await
    {
        Ok(p) => p,
        Err(rej) => {
            return map_error(CommerceError::Overloaded {
                retry_after_secs: rej.retry_after_secs,
                message: rej.message,
            });
        }
    };
    let caller_scope = resolve_buyer_scope(&kernel, &headers, &tenant.tenant_id)
        .ok()
        .map(|(s, _, _, _)| s);
    match kernel.customer_update_shipping_address(
        &tenant.tenant_id,
        &order_id,
        caller_scope.as_deref(),
        req.order_token.as_deref(),
        req.shipping_address,
    ) {
        Ok(order) => ([(header::CACHE_CONTROL, "no-store")], Json(order)).into_response(),
        Err(e) => map_error(e),
    }
}

#[derive(Deserialize)]
pub(crate) struct ApplyCartPromoReq {
    code: String,
    #[serde(default)]
    customer_email: Option<String>,
    #[serde(default)]
    expected_version: Option<u64>,
}

pub(crate) async fn apply_cart_promo_handler(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
    Json(req): Json<ApplyCartPromoReq>,
) -> Response {
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    let (owner_scope, _, _, _) = match resolve_buyer_scope(&kernel, &headers, &tenant.tenant_id) {
        Ok(v) => v,
        Err(e) => return map_error(e),
    };
    let expected = req
        .expected_version
        .or_else(|| parse_if_match_version(&headers));
    match kernel.apply_cart_promo(
        &tenant.tenant_id,
        &owner_scope,
        &req.code,
        req.customer_email.as_deref(),
        expected,
    ) {
        Ok(cart) => cart_etag_response(cart),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn remove_cart_promo_handler(
    State(kernel): State<CommerceKernel>,
    Path((slug, code)): Path<(String, String)>,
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
    let expected = parse_if_match_version(&headers);
    match kernel.remove_cart_promo(&tenant.tenant_id, &owner_scope, &code, expected) {
        Ok(cart) => cart_etag_response(cart),
        Err(e) => map_error(e),
    }
}
