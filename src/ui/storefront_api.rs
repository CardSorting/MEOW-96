// [LAYER: UI]
//! Storefront Cart, Checkout, Order & Signed Payment Webhook HTTP Handlers.

use axum::{
    body::Bytes,
    extract::{Path, Query, State},
    http::{header, HeaderMap, HeaderValue, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use serde::{Deserialize, Serialize};

use crate::core::{
    AddCartItemInput, CheckoutInput, CheckoutLiveContext, CommerceKernel, OrderSearchFilter,
    RefundInput, SplitTenderOptions, SyncCartInput, WebhookSignatureScheme,
};
use crate::domain::error::CommerceError;
use crate::domain::fulfillment::FulfillmentMode;
use crate::domain::money::{CurrencyCode, SalesChannel};
use crate::domain::order::{FulfillmentStatus, OrderStatus, ShippingAddress};
use crate::domain::payment::{PaymentRail, PaymentStatus};
use crate::domain::tenant::TenantRole;
use crate::domain::workload::WorkloadLane;
use crate::plumbing::crypto::fmt_u64_stack;
use crate::ui::error_map::{
    extract_header_ref, map_error, parse_if_match_version, require_principal, resolve_buyer_scope,
};

#[derive(Serialize)]
struct WebhookOkResponse<'a> {
    ok: bool,
    duplicate: bool,
    order_id: &'a str,
    status: OrderStatus,
    payment_status: PaymentStatus,
}

fn cart_response_with_etag(cart: crate::domain::cart::Cart) -> Response {
    let ver = cart.version;
    let mut resp = Json(cart).into_response();
    let mut num_buf = [0u8; 20];
    let digits = fmt_u64_stack(ver, &mut num_buf);
    let mut etag_buf = [0u8; 24];
    etag_buf[0] = b'"';
    etag_buf[1] = b'v';
    etag_buf[2..2 + digits.len()].copy_from_slice(digits);
    etag_buf[2 + digits.len()] = b'"';
    if let Ok(etag) = HeaderValue::from_bytes(&etag_buf[..3 + digits.len()]) {
        resp.headers_mut().insert(header::ETAG, etag);
    }
    resp.headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    resp
}

pub(crate) async fn get_cart(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
) -> Response {
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    let (owner_scope, is_guest, _, _) =
        match resolve_buyer_scope(&kernel, &headers, &tenant.tenant_id) {
            Ok(v) => v,
            Err(e) => return map_error(e),
        };
    let permit = match kernel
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
    match kernel
        .get_or_init_cart(&tenant.tenant_id, &owner_scope, is_guest)
        .await
    {
        Ok(cart) => {
            permit.mark_success();
            cart_response_with_etag(cart)
        }
        Err(e) => {
            permit.record_commerce_error(&e);
            map_error(e)
        }
    }
}

pub(crate) async fn add_cart_item(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
    Json(mut input): Json<AddCartItemInput>,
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
    if let Err(retry) = kernel.rate_limiter().check_and_record_parts(
        &[
            b"cart_mut",
            tenant.tenant_id.as_bytes(),
            owner_scope.as_bytes(),
        ],
        120,
        60,
    ) {
        return map_error(CommerceError::RateLimited {
            retry_after_secs: retry,
            message: "cart mutation rate limit exceeded".to_string(),
        });
    }
    let permit = match kernel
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
    if input.expected_version.is_none() {
        input.expected_version = parse_if_match_version(&headers);
    }
    match kernel.add_cart_item(&tenant.tenant_id, &owner_scope, is_guest, segment, input) {
        Ok(cart) => {
            permit.mark_success();
            cart_response_with_etag(cart)
        }
        Err(e) => {
            permit.record_commerce_error(&e);
            map_error(e)
        }
    }
}

pub(crate) async fn sync_cart(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
    Json(mut input): Json<SyncCartInput>,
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
    let permit = match kernel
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
    if input.expected_version.is_none() {
        input.expected_version = parse_if_match_version(&headers);
    }
    match kernel.sync_cart(&tenant.tenant_id, &owner_scope, is_guest, segment, input) {
        Ok(cart) => {
            permit.mark_success();
            cart_response_with_etag(cart)
        }
        Err(e) => {
            permit.record_commerce_error(&e);
            map_error(e)
        }
    }
}

#[derive(Deserialize)]
pub(crate) struct MergeCartReq {
    guest_token: String,
}

pub(crate) async fn merge_cart(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
    Json(req): Json<MergeCartReq>,
) -> Response {
    let principal = match require_principal(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    if principal.role != TenantRole::PlatformAdmin && principal.tenant_id != tenant.tenant_id {
        return map_error(CommerceError::CrossTenantViolation {
            expected: tenant.tenant_id,
            actual: principal.tenant_id,
        });
    }
    let member_scope = format!("user:{}", principal.user_id);
    let guest_scope = format!("guest:{}", req.guest_token.trim());
    match kernel.merge_guest_cart(&tenant.tenant_id, &guest_scope, &member_scope) {
        Ok(cart) => cart_response_with_etag(cart),
        Err(e) => map_error(e),
    }
}

#[derive(Deserialize)]
pub(crate) struct RevalidateQuery {
    #[serde(default)]
    warehouse_id: Option<String>,
    #[serde(default = "default_sf")]
    storefront_id: String,
    #[serde(default = "default_mkt")]
    market: String,
}
fn default_sf() -> String {
    "web".to_string()
}
fn default_mkt() -> String {
    "US".to_string()
}

pub(crate) async fn revalidate_cart(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    Query(q): Query<RevalidateQuery>,
    headers: HeaderMap,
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
    match kernel.revalidate_cart(
        &tenant.tenant_id,
        &owner_scope,
        q.warehouse_id.as_deref(),
        &q.storefront_id,
        &q.market,
        segment,
    ) {
        Ok(report) => Json(report).into_response(),
        Err(e) => map_error(e),
    }
}

#[derive(Deserialize)]
pub(crate) struct CreateIntentReq {
    #[serde(default)]
    rail: PaymentRail,
    amount_minor: i64,
    #[serde(default = "default_curr")]
    currency: String,
    idempotency_key: String,
    #[serde(default)]
    session_id: Option<String>,
    #[serde(default)]
    payment_method_fingerprint: Option<String>,
    #[serde(default)]
    customer_email: Option<String>,
}
fn default_curr() -> String {
    "USD".to_string()
}

pub(crate) async fn create_payment_intent(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
    Json(req): Json<CreateIntentReq>,
) -> Response {
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    let (owner_scope, _, customer_id, _) =
        match resolve_buyer_scope(&kernel, &headers, &tenant.tenant_id) {
            Ok(v) => v,
            Err(e) => return map_error(e),
        };
    let currency = match CurrencyCode::parse(&req.currency) {
        Ok(c) => c,
        Err(e) => return map_error(e),
    };
    let client_ip = crate::ui::error_map::extract_client_ip(&headers);
    if kernel.default_execution_mode() == crate::domain::breakwater::PaymentExecutionMode::Live {
        let ip_key = client_ip.as_deref().unwrap_or(&owner_scope);
        if let Err(retry) = kernel.rate_limiter().check_and_record_parts(
            &[b"live_pi", tenant.tenant_id.as_bytes(), ip_key.as_bytes()],
            30,
            60,
        ) {
            return map_error(CommerceError::RateLimited {
                retry_after_secs: retry,
                message: "live payment intent rate limit exceeded".to_string(),
            });
        }
    }
    match kernel.create_payment_intent_with_context(
        &tenant.tenant_id,
        &owner_scope,
        customer_id.as_deref(),
        req.customer_email.as_deref(),
        req.rail,
        req.amount_minor,
        &currency,
        &req.idempotency_key,
        CheckoutLiveContext {
            // Security invariant: never trust client-supplied execution_mode over public HTTP.
            execution_mode: None,
            session_id: req.session_id,
            client_ip,
            payment_method_fingerprint: req.payment_method_fingerprint,
            simulate_pre_dispatch_crash: false,
            simulate_provider_decline: false,
        },
    ) {
        Ok(rec) => (
            StatusCode::CREATED,
            [(header::CACHE_CONTROL, "no-store")],
            Json(rec),
        )
            .into_response(),
        Err(e) => map_error(e),
    }
}

fn default_checkout_warehouse() -> String {
    "wh_primary".to_string()
}

/// Typed zero-`#[serde(flatten)]` checkout HTTP payload eliminating Serde `Content` DOM
/// buffering on every checkout request.
#[derive(Deserialize)]
pub(crate) struct CheckoutHttpReq {
    #[serde(default)]
    idempotency_key: String,
    #[serde(default = "default_checkout_warehouse")]
    warehouse_id: String,
    #[serde(default = "default_sf")]
    storefront_id: String,
    #[serde(default = "default_mkt")]
    market: String,
    #[serde(default)]
    customer_email: Option<String>,
    #[serde(default)]
    promo_codes: Vec<String>,
    #[serde(default)]
    shipping_minor: i64,
    #[serde(default)]
    shipping_address: Option<ShippingAddress>,
    #[serde(default)]
    payment_rail: PaymentRail,
    #[serde(default)]
    payment_intent_id: Option<String>,
    #[serde(default)]
    simulate_payment_timeout: bool,
    #[serde(default)]
    sales_channel: SalesChannel,
    #[serde(default)]
    fulfillment_mode: FulfillmentMode,
    #[serde(default)]
    pickup_location_id: Option<String>,
    #[serde(default)]
    delivery_quote_id: Option<String>,
    #[serde(default)]
    apply_store_credit: bool,
    #[serde(default)]
    max_store_credit_minor: Option<i64>,
    #[serde(default)]
    session_id: Option<String>,
    #[serde(default)]
    payment_method_fingerprint: Option<String>,
}

pub(crate) async fn checkout(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    headers: HeaderMap,
    Json(req): Json<CheckoutHttpReq>,
) -> Response {
    let mut input = CheckoutInput {
        idempotency_key: req.idempotency_key,
        warehouse_id: req.warehouse_id,
        storefront_id: req.storefront_id,
        market: req.market,
        customer_email: req.customer_email,
        promo_codes: req.promo_codes,
        shipping_minor: req.shipping_minor,
        shipping_address: req.shipping_address,
        payment_rail: req.payment_rail,
        payment_intent_id: req.payment_intent_id,
        simulate_payment_timeout: req.simulate_payment_timeout,
        sales_channel: req.sales_channel,
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    let (owner_scope, _, customer_id, segment) =
        match resolve_buyer_scope(&kernel, &headers, &tenant.tenant_id) {
            Ok(v) => v,
            Err(e) => return map_error(e),
        };
    if input.idempotency_key.trim().is_empty() {
        if let Some(hdr) = extract_header_ref(&headers, "idempotency-key") {
            input.idempotency_key = hdr.to_string();
        }
    }
    match kernel.resolve_fulfillment_shipping_minor(
        &tenant.tenant_id,
        req.fulfillment_mode,
        req.pickup_location_id.as_deref(),
        req.delivery_quote_id.as_deref(),
        input.shipping_minor,
    ) {
        Ok(fee) => input.shipping_minor = fee,
        Err(e) => return map_error(e),
    }
    let client_ip = crate::ui::error_map::extract_client_ip(&headers);
    if kernel.default_execution_mode() == crate::domain::breakwater::PaymentExecutionMode::Live {
        let ip_key = client_ip.as_deref().unwrap_or(&owner_scope);
        if let Err(retry) = kernel.rate_limiter().check_and_record_parts(
            &[b"live_chk", tenant.tenant_id.as_bytes(), ip_key.as_bytes()],
            30,
            60,
        ) {
            return map_error(CommerceError::RateLimited {
                retry_after_secs: retry,
                message: "live checkout rate limit exceeded".to_string(),
            });
        }
    }
    match kernel
        .checkout_with_live_context(
            &tenant.tenant_id,
            &owner_scope,
            customer_id,
            segment,
            input,
            SplitTenderOptions {
                apply_store_credit: req.apply_store_credit,
                max_store_credit_minor: req.max_store_credit_minor,
            },
            CheckoutLiveContext {
                // Security invariant: never trust client-supplied execution_mode over public HTTP.
                execution_mode: None,
                session_id: req.session_id,
                client_ip,
                payment_method_fingerprint: req.payment_method_fingerprint,
                simulate_pre_dispatch_crash: false,
                simulate_provider_decline: false,
            },
        )
        .await
    {
        Ok(out) => {
            let status = if out.replayed {
                StatusCode::OK
            } else if out.ambiguous {
                StatusCode::ACCEPTED
            } else {
                StatusCode::CREATED
            };
            (status, [(header::CACHE_CONTROL, "no-store")], Json(out)).into_response()
        }
        Err(e) => map_error(e),
    }
}

pub(crate) async fn list_orders(
    State(kernel): State<CommerceKernel>,
    Path(slug): Path<String>,
    Query(filter): Query<OrderSearchFilter>,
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
    match kernel.search_orders(&principal, &tenant.tenant_id, filter) {
        Ok(orders) => ([(header::CACHE_CONTROL, "no-store")], Json(orders)).into_response(),
        Err(e) => map_error(e),
    }
}

/// Zero-trust authenticated full order lookup (owner or tenant staff/platform admin only).
/// Anonymous buyers must use anti-enumeration `/orders/:order_id/tracking?order_token=...`.
pub(crate) async fn get_order(
    State(kernel): State<CommerceKernel>,
    Path((slug, order_id)): Path<(String, String)>,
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
    if principal.role != TenantRole::PlatformAdmin && principal.tenant_id != tenant.tenant_id {
        return map_error(CommerceError::CrossTenantViolation {
            expected: tenant.tenant_id,
            actual: principal.tenant_id,
        });
    }
    let order = match kernel.get_order(&tenant.tenant_id, &order_id) {
        Ok(o) => o,
        Err(e) => return map_error(e),
    };
    let caller_scope = format!("user:{}", principal.user_id);
    let is_staff_or_admin = matches!(
        principal.role,
        TenantRole::PlatformAdmin | TenantRole::TenantOwner | TenantRole::TenantStaff
    );
    if !is_staff_or_admin && order.owner_scope != caller_scope {
        return map_error(CommerceError::Forbidden(
            "caller does not own this order; use /tracking with order_token".to_string(),
        ));
    }
    ([(header::CACHE_CONTROL, "no-store")], Json(order)).into_response()
}

#[derive(Deserialize)]
pub(crate) struct FulfillmentReq {
    status: FulfillmentStatus,
}

pub(crate) async fn update_fulfillment(
    State(kernel): State<CommerceKernel>,
    Path((slug, order_id)): Path<(String, String)>,
    headers: HeaderMap,
    Json(req): Json<FulfillmentReq>,
) -> Response {
    let principal = match require_principal(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    match kernel.update_fulfillment(&principal, &tenant.tenant_id, &order_id, req.status) {
        Ok(order) => ([(header::CACHE_CONTROL, "no-store")], Json(order)).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn refund_order(
    State(kernel): State<CommerceKernel>,
    Path((slug, order_id)): Path<(String, String)>,
    headers: HeaderMap,
    Json(input): Json<RefundInput>,
) -> Response {
    let principal = match require_principal(&kernel, &headers) {
        Ok(p) => p,
        Err(e) => return map_error(e),
    };
    let tenant = match kernel.get_tenant_by_slug(&slug) {
        Ok(t) => t,
        Err(e) => return map_error(e),
    };
    match kernel.refund_order(&principal, &tenant.tenant_id, &order_id, input) {
        Ok(order) => ([(header::CACHE_CONTROL, "no-store")], Json(order)).into_response(),
        Err(e) => map_error(e),
    }
}

pub(crate) async fn ingest_payment_webhook(
    State(kernel): State<CommerceKernel>,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    const MAX_WEBHOOK_BODY_BYTES: usize = 256 * 1024;
    if body.len() > MAX_WEBHOOK_BODY_BYTES {
        return (
            StatusCode::PAYLOAD_TOO_LARGE,
            Json(serde_json::json!({
                "error": {
                    "code": "payload_too_large",
                    "message": "webhook payload exceeds 256 KiB limit"
                }
            })),
        )
            .into_response();
    }
    let (sig, scheme) = if let Some(s) = extract_header_ref(&headers, "stripe-signature") {
        (s, WebhookSignatureScheme::StripeV1)
    } else if let Some(s) = extract_header_ref(&headers, "x-nowpayments-sig") {
        (s, WebhookSignatureScheme::NowPaymentsSha512)
    } else if let Some(s) = extract_header_ref(&headers, "x-adyen-signature") {
        (s, WebhookSignatureScheme::AdyenB64Sha256)
    } else if let Some(s) = extract_header_ref(&headers, "x-meow96-signature") {
        (s, WebhookSignatureScheme::Meow96Sha256)
    } else {
        return map_error(CommerceError::Unauthorized(
            "missing Stripe-Signature, X-Nowpayments-Sig, X-Adyen-Signature, or X-Meow96-Signature header"
                .to_string(),
        ));
    };
    let permit = match kernel
        .isolation()
        .acquire(WorkloadLane::PaymentWebhook, "webhooks")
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
    match kernel.ingest_payment_webhook_with_scheme(&body, sig, scheme, None) {
        Ok((order, duplicate)) => {
            permit.mark_success();
            Json(WebhookOkResponse {
                ok: true,
                duplicate,
                order_id: &order.order_id,
                status: order.status,
                payment_status: order.payment_status,
            })
            .into_response()
        }
        Err(e) => {
            permit.record_commerce_error(&e);
            map_error(e)
        }
    }
}
