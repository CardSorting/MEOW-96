// [LAYER: UI]
//! Multi-Tenant Axum HTTP Gateway strictly delegating all logic through `CommerceKernel`
//! with 6-lane workload isolation, zero-trust auth boundaries, `If-Match`/`ETag` CAS cart headers,
//! and verified HMAC webhooks (Tier-1 Small & Sharp `<= 800` lines).

use std::time::Duration;

use axum::{
    extract::{DefaultBodyLimit, Request, State},
    http::{header, HeaderName, HeaderValue, Method, StatusCode},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{delete, get, post, put},
    Router,
};

use crate::core::{CommerceKernel, ExtensionCoordinator};
use crate::domain::resource_profile::ResourceBudgetProfile;
use crate::ui::admin_api::{
    create_tenant, get_product_availability, get_product_detail, healthz, list_ledger,
    list_products, list_tenants, prometheus_metrics, set_inventory, set_tenant_status,
    sre_diagnostics, sre_export_snapshot, sre_governance, sre_sweep, transfer_inventory,
    upsert_product, upsert_promotion, verify_ledger,
};
use crate::ui::analytics_entitlements_api::{
    ack_outbox_event_handler, export_orders_csv_handler, get_order_receipt_handler,
    list_abandoned_carts_handler, list_my_entitlements_handler, list_order_entitlements_handler,
    list_outbox_events_handler, merchant_analytics_handler, nack_outbox_event_handler,
    redeem_entitlement_download_handler, replay_outbox_event_handler,
};
use crate::ui::breakwater_api::build_breakwater_router;
use crate::ui::bundles_notes_api::{
    add_bundle_to_cart_handler, append_order_note_handler, list_bundles_handler,
    list_order_notes_handler, upsert_bundle_handler,
};
use crate::ui::extensions::build_extensions_router;
use crate::ui::gift_cards_api::{
    disable_gift_card_handler, issue_gift_card_handler, list_gift_cards_handler,
    lookup_gift_card_handler, redeem_gift_card_handler,
};
use crate::ui::local_commerce_api::{
    get_local_commerce_config_handler, get_local_commerce_options_handler,
    quote_local_delivery_handler, save_local_commerce_config_handler,
};
use crate::ui::ops_api::{
    batch_products_handler, create_shipment_handler, expire_reservations_handler,
    get_containment_handler, get_fee_schedule_handler, list_exceptions_handler,
    list_order_shipments_handler, record_order_dispute_handler, record_shipment_event_handler,
    recover_stale_orders_handler, resolve_exception_handler, resolve_order_dispute_handler,
    update_containment_handler,
};
use crate::ui::payouts_api::{
    create_merchant_payout_handler, delete_my_address_handler, get_merchant_balance_handler,
    list_merchant_payouts_handler, list_my_addresses_handler, preview_tax_handler,
    upsert_my_address_handler,
};
use crate::ui::retention_api::{
    delete_saved_for_later_handler, issue_cart_recovery_token_handler, list_customers_ltv_handler,
    list_saved_for_later_handler, move_saved_for_later_to_cart_handler,
    recover_abandoned_cart_handler, save_for_later_handler, update_product_price_books_handler,
};
use crate::ui::returns_credit_api::{
    create_return_handler, get_store_credit_handler, issue_store_credit_handler,
    list_returns_handler, process_return_handler, redeem_store_credit_handler,
    reverse_store_credit_handler,
};
use crate::ui::risk_api::{
    create_webhook_endpoint_handler, delete_webhook_endpoint_handler, get_merchant_risk_handler,
    list_webhook_endpoints_handler, set_merchant_risk_override_handler,
};
use crate::ui::routes_api::{
    create_delivery_route_handler, dispatch_delivery_route_handler, get_billing_profile_handler,
    list_delivery_routes_handler, rotate_delivery_route_token_handler,
    update_billing_profile_handler, update_delivery_stop_status_handler,
};
use crate::ui::self_service_api::{
    apply_cart_promo_handler, customer_cancel_order_handler, customer_update_shipping_handler,
    get_order_tracking_handler, list_my_orders_handler, remove_cart_item_handler,
    remove_cart_promo_handler, reorder_into_cart_handler, update_cart_item_handler,
    validate_promo_handler,
};
use crate::ui::setup_api::build_setup_router;
use crate::ui::shipping_api::{
    buy_order_shipping_label_handler, delete_byoc_shipping_handler, get_byoc_shipping_handler,
    quote_order_shipping_rates_handler, save_byoc_shipping_handler,
};
use crate::ui::storefront_api::{
    add_cart_item, checkout, create_payment_intent, get_cart, get_order, ingest_payment_webhook,
    list_orders, merge_cart, refund_order, revalidate_cart, sync_cart, update_fulfillment,
};

pub fn build_router(kernel: CommerceKernel) -> Router {
    build_router_with_profile(
        kernel,
        crate::build_extension_coordinator(),
        ResourceBudgetProfile::Desktop,
    )
}

pub fn build_router_with_extensions(
    kernel: CommerceKernel,
    extensions: ExtensionCoordinator,
) -> Router {
    build_router_with_profile(kernel, extensions, ResourceBudgetProfile::Desktop)
}

pub fn build_router_with_profile(
    kernel: CommerceKernel,
    extensions: ExtensionCoordinator,
    profile: ResourceBudgetProfile,
) -> Router {
    let limits = profile.limits();
    let request_timeout_ms = limits.http_request_timeout_ms;
    Router::new()
        .route("/healthz", get(healthz))
        .route("/metrics", get(prometheus_metrics))
        .route("/api/v1/sre/diagnostics", get(sre_diagnostics))
        .route("/api/v1/sre/governance", get(sre_governance))
        .route(
            "/api/v1/sre/containment",
            get(get_containment_handler).put(update_containment_handler),
        )
        .route("/api/v1/sre/sweep", post(sre_sweep))
        .route("/api/v1/sre/snapshot", post(sre_export_snapshot))
        .route("/api/v1/tenants", post(create_tenant).get(list_tenants))
        .route("/api/v1/tenants/:tenant_id/status", post(set_tenant_status))
        .route(
            "/api/v1/stores/:slug/products",
            get(list_products).post(upsert_product),
        )
        .route(
            "/api/v1/stores/:slug/products/:product_id",
            get(get_product_detail),
        )
        .route(
            "/api/v1/stores/:slug/products/:product_id/availability",
            get(get_product_availability),
        )
        .route(
            "/api/v1/stores/:slug/products/:product_id/price-books",
            put(update_product_price_books_handler),
        )
        .route(
            "/api/v1/stores/:slug/products/batch",
            post(batch_products_handler),
        )
        .route(
            "/api/v1/stores/:slug/bundles",
            get(list_bundles_handler).post(upsert_bundle_handler),
        )
        .route(
            "/api/v1/stores/:slug/bundles/:bundle_id/add-to-cart",
            post(add_bundle_to_cart_handler),
        )
        .route("/api/v1/stores/:slug/inventory", put(set_inventory))
        .route(
            "/api/v1/stores/:slug/inventory/transfer",
            post(transfer_inventory),
        )
        .route(
            "/api/v1/stores/:slug/inventory/expire-reservations",
            post(expire_reservations_handler),
        )
        .route("/api/v1/stores/:slug/promotions", post(upsert_promotion))
        .route(
            "/api/v1/stores/:slug/promotions/validate",
            post(validate_promo_handler),
        )
        .route("/api/v1/stores/:slug/cart", get(get_cart))
        .route("/api/v1/stores/:slug/cart/items", post(add_cart_item))
        .route(
            "/api/v1/stores/:slug/cart/items/:product_id",
            put(update_cart_item_handler).delete(remove_cart_item_handler),
        )
        .route(
            "/api/v1/stores/:slug/cart/promos",
            post(apply_cart_promo_handler),
        )
        .route(
            "/api/v1/stores/:slug/cart/promos/:code",
            delete(remove_cart_promo_handler),
        )
        .route(
            "/api/v1/stores/:slug/carts/abandoned",
            get(list_abandoned_carts_handler),
        )
        .route(
            "/api/v1/stores/:slug/carts/recovery-token",
            post(issue_cart_recovery_token_handler),
        )
        .route(
            "/api/v1/stores/:slug/cart/recover",
            post(recover_abandoned_cart_handler),
        )
        .route(
            "/api/v1/stores/:slug/cart/saved-for-later",
            get(list_saved_for_later_handler).post(save_for_later_handler),
        )
        .route(
            "/api/v1/stores/:slug/cart/saved-for-later/:item_id",
            delete(delete_saved_for_later_handler),
        )
        .route(
            "/api/v1/stores/:slug/cart/saved-for-later/:item_id/move-to-cart",
            post(move_saved_for_later_to_cart_handler),
        )
        .route(
            "/api/v1/stores/:slug/customers",
            get(list_customers_ltv_handler),
        )
        .route("/api/v1/stores/:slug/cart/sync", put(sync_cart))
        .route("/api/v1/stores/:slug/cart/merge", post(merge_cart))
        .route(
            "/api/v1/stores/:slug/cart/revalidate",
            post(revalidate_cart),
        )
        .route(
            "/api/v1/stores/:slug/payment-intents",
            post(create_payment_intent),
        )
        .route("/api/v1/stores/:slug/checkout", post(checkout))
        .route(
            "/api/v1/stores/:slug/customers/me/orders",
            get(list_my_orders_handler),
        )
        .route(
            "/api/v1/stores/:slug/customers/me/entitlements",
            get(list_my_entitlements_handler),
        )
        .route(
            "/api/v1/stores/:slug/customers/me/addresses",
            get(list_my_addresses_handler).post(upsert_my_address_handler),
        )
        .route(
            "/api/v1/stores/:slug/customers/me/addresses/:address_id",
            delete(delete_my_address_handler),
        )
        .route(
            "/api/v1/stores/:slug/tax/preview",
            post(preview_tax_handler),
        )
        .route(
            "/api/v1/stores/:slug/payouts/balance",
            get(get_merchant_balance_handler),
        )
        .route(
            "/api/v1/stores/:slug/payouts",
            get(list_merchant_payouts_handler).post(create_merchant_payout_handler),
        )
        .route(
            "/api/v1/stores/:slug/entitlements/:entitlement_id/download",
            post(redeem_entitlement_download_handler),
        )
        .route(
            "/api/v1/stores/:slug/analytics",
            get(merchant_analytics_handler),
        )
        .route(
            "/api/v1/stores/:slug/events",
            get(list_outbox_events_handler),
        )
        .route(
            "/api/v1/stores/:slug/events/:event_id/ack",
            post(ack_outbox_event_handler),
        )
        .route(
            "/api/v1/stores/:slug/events/:event_id/nack",
            post(nack_outbox_event_handler),
        )
        .route(
            "/api/v1/stores/:slug/events/:event_id/replay",
            post(replay_outbox_event_handler),
        )
        .route(
            "/api/v1/stores/:slug/orders/export.csv",
            get(export_orders_csv_handler),
        )
        .route(
            "/api/v1/stores/:slug/orders/recover-stale",
            post(recover_stale_orders_handler),
        )
        .route("/api/v1/stores/:slug/orders", get(list_orders))
        .route("/api/v1/stores/:slug/orders/:order_id", get(get_order))
        .route(
            "/api/v1/stores/:slug/orders/:order_id/receipt",
            get(get_order_receipt_handler),
        )
        .route(
            "/api/v1/stores/:slug/orders/:order_id/notes",
            get(list_order_notes_handler).post(append_order_note_handler),
        )
        .route(
            "/api/v1/stores/:slug/orders/:order_id/entitlements",
            get(list_order_entitlements_handler),
        )
        .route(
            "/api/v1/stores/:slug/orders/:order_id/tracking",
            get(get_order_tracking_handler),
        )
        .route(
            "/api/v1/stores/:slug/orders/:order_id/reorder",
            post(reorder_into_cart_handler),
        )
        .route(
            "/api/v1/stores/:slug/orders/:order_id/customer-cancel",
            post(customer_cancel_order_handler),
        )
        .route(
            "/api/v1/stores/:slug/orders/:order_id/shipping-address",
            put(customer_update_shipping_handler),
        )
        .route(
            "/api/v1/stores/:slug/orders/:order_id/fulfillment",
            post(update_fulfillment),
        )
        .route(
            "/api/v1/stores/:slug/orders/:order_id/refunds",
            post(refund_order),
        )
        .route(
            "/api/v1/stores/:slug/orders/:order_id/dispute",
            post(record_order_dispute_handler),
        )
        .route(
            "/api/v1/stores/:slug/orders/:order_id/dispute/resolve",
            post(resolve_order_dispute_handler),
        )
        .route(
            "/api/v1/stores/:slug/orders/:order_id/shipments",
            get(list_order_shipments_handler).post(create_shipment_handler),
        )
        .route(
            "/api/v1/stores/:slug/shipping/credentials",
            get(get_byoc_shipping_handler)
                .put(save_byoc_shipping_handler)
                .delete(delete_byoc_shipping_handler),
        )
        .route(
            "/api/v1/stores/:slug/orders/:order_id/shipping/rates",
            post(quote_order_shipping_rates_handler),
        )
        .route(
            "/api/v1/stores/:slug/orders/:order_id/shipping/buy-label",
            post(buy_order_shipping_label_handler),
        )
        .route(
            "/api/v1/stores/:slug/local-commerce/routes",
            get(list_delivery_routes_handler).post(create_delivery_route_handler),
        )
        .route(
            "/api/v1/stores/:slug/local-commerce/routes/:route_id/dispatch",
            post(dispatch_delivery_route_handler),
        )
        .route(
            "/api/v1/stores/:slug/local-commerce/routes/:route_id/rotate-token",
            post(rotate_delivery_route_token_handler),
        )
        .route(
            "/api/v1/stores/:slug/local-commerce/routes/:route_id/stops/:stop_id/status",
            post(update_delivery_stop_status_handler),
        )
        .route(
            "/api/v1/stores/:slug/billing/profile",
            get(get_billing_profile_handler).put(update_billing_profile_handler),
        )
        .route(
            "/api/v1/stores/:slug/risk/assessment",
            get(get_merchant_risk_handler),
        )
        .route(
            "/api/v1/stores/:slug/risk/override",
            post(set_merchant_risk_override_handler),
        )
        .route(
            "/api/v1/stores/:slug/webhooks/endpoints",
            get(list_webhook_endpoints_handler).post(create_webhook_endpoint_handler),
        )
        .route(
            "/api/v1/stores/:slug/webhooks/endpoints/:endpoint_id",
            delete(delete_webhook_endpoint_handler),
        )
        .route(
            "/api/v1/stores/:slug/shipments/:shipment_id/events",
            post(record_shipment_event_handler),
        )
        .route(
            "/api/v1/stores/:slug/exceptions",
            get(list_exceptions_handler),
        )
        .route(
            "/api/v1/stores/:slug/exceptions/:exception_id/resolve",
            post(resolve_exception_handler),
        )
        .route(
            "/api/v1/stores/:slug/returns",
            get(list_returns_handler).post(create_return_handler),
        )
        .route(
            "/api/v1/stores/:slug/returns/:return_id/process",
            post(process_return_handler),
        )
        .route(
            "/api/v1/stores/:slug/customers/:customer_id/store-credit",
            get(get_store_credit_handler),
        )
        .route(
            "/api/v1/stores/:slug/customers/:customer_id/store-credit/issue",
            post(issue_store_credit_handler),
        )
        .route(
            "/api/v1/stores/:slug/customers/:customer_id/store-credit/redeem",
            post(redeem_store_credit_handler),
        )
        .route(
            "/api/v1/stores/:slug/store-credit/:entry_id/reverse",
            post(reverse_store_credit_handler),
        )
        .route(
            "/api/v1/stores/:slug/gift-cards",
            get(list_gift_cards_handler).post(issue_gift_card_handler),
        )
        .route(
            "/api/v1/stores/:slug/gift-cards/lookup",
            post(lookup_gift_card_handler),
        )
        .route(
            "/api/v1/stores/:slug/gift-cards/redeem",
            post(redeem_gift_card_handler),
        )
        .route(
            "/api/v1/stores/:slug/gift-cards/:card_id/disable",
            post(disable_gift_card_handler),
        )
        .route(
            "/api/v1/stores/:slug/fees/schedule",
            get(get_fee_schedule_handler),
        )
        .route(
            "/api/v1/stores/:slug/local-commerce/config",
            get(get_local_commerce_config_handler).put(save_local_commerce_config_handler),
        )
        .route(
            "/api/v1/stores/:slug/local-commerce/options",
            get(get_local_commerce_options_handler),
        )
        .route(
            "/api/v1/stores/:slug/local-commerce/quote",
            post(quote_local_delivery_handler),
        )
        .route("/api/v1/stores/:slug/ledger", get(list_ledger))
        .route("/api/v1/stores/:slug/ledger/verify", get(verify_ledger))
        .route("/api/v1/webhooks/payments", post(ingest_payment_webhook))
        .with_state(kernel.clone())
        .merge(build_breakwater_router(kernel.clone()))
        .merge(build_setup_router(kernel.clone()))
        .nest(
            "/api/v1/extensions",
            build_extensions_router(extensions).layer(middleware::from_fn_with_state(
                kernel,
                require_live_extensions_write_auth,
            )),
        )
        .layer(DefaultBodyLimit::max(limits.max_http_body_bytes))
        .layer(middleware::from_fn_with_state(
            request_timeout_ms,
            security_and_request_id_middleware,
        ))
}

async fn require_live_extensions_write_auth(
    State(kernel): State<CommerceKernel>,
    req: Request,
    next: Next,
) -> Response {
    let path = req.uri().path();
    // Extension portability export/import ALWAYS requires PlatformAdmin regardless of execution mode.
    if path.starts_with("/portability/") || path.contains("/extensions/portability/") {
        if let Err(err) = crate::ui::admin_api::require_platform_admin(&kernel, req.headers()) {
            return crate::ui::error_map::map_error(err);
        }
        return next.run(req).await;
    }

    let is_write = !matches!(*req.method(), Method::GET | Method::HEAD | Method::OPTIONS);
    if is_write
        && kernel.default_execution_mode() == crate::domain::breakwater::PaymentExecutionMode::Live
    {
        let principal = match crate::ui::error_map::require_principal(&kernel, req.headers()) {
            Ok(p) => p,
            Err(err) => return crate::ui::error_map::map_error(err),
        };
        if principal.role != crate::domain::tenant::TenantRole::PlatformAdmin {
            let store_slug = path
                .split("/stores/")
                .nth(1)
                .and_then(|rest| rest.split('/').next())
                .map(str::trim)
                .filter(|s| !s.is_empty());
            let Some(slug) = store_slug else {
                return crate::ui::error_map::map_error(
                    crate::domain::error::CommerceError::Forbidden(
                        "store slug scope required for extension write".to_string(),
                    ),
                );
            };
            let tenant = match kernel.get_tenant_by_slug(slug) {
                Ok(t) => t,
                Err(err) => return crate::ui::error_map::map_error(err),
            };
            if let Err(err) = crate::domain::tenant::authorize(
                &principal,
                &tenant.tenant_id,
                crate::domain::tenant::Permission::CatalogWrite,
            ) {
                return crate::ui::error_map::map_error(err);
            }
        }
    }
    next.run(req).await
}

async fn security_and_request_id_middleware(
    State(timeout_ms): State<u64>,
    req: Request,
    next: Next,
) -> Response {
    let req_id = req
        .headers()
        .get("x-request-id")
        .and_then(|v| v.to_str().ok())
        .map(str::trim)
        .filter(|s| !s.is_empty() && s.len() <= 128)
        .map(ToString::to_string)
        .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
    // Hard per-request execution ceiling protecting against slow/stalled handlers.
    let mut resp =
        match tokio::time::timeout(Duration::from_millis(timeout_ms), next.run(req)).await {
            Ok(r) => r,
            Err(_) => (
                StatusCode::GATEWAY_TIMEOUT,
                axum::Json(serde_json::json!({
                    "error": {
                        "code": "request_timeout",
                        "message": format!("request exceeded {}ms execution deadline", timeout_ms)
                    }
                })),
            )
                .into_response(),
        };
    let headers = resp.headers_mut();
    if let Ok(val) = HeaderValue::from_str(&req_id) {
        headers.insert(HeaderName::from_static("x-request-id"), val);
    }
    headers.insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    headers.insert(header::X_FRAME_OPTIONS, HeaderValue::from_static("DENY"));
    headers.insert(
        header::REFERRER_POLICY,
        HeaderValue::from_static("strict-origin-when-cross-origin"),
    );
    headers.insert(
        header::STRICT_TRANSPORT_SECURITY,
        HeaderValue::from_static("max-age=63072000; includeSubDomains"),
    );
    headers.insert(
        header::CONTENT_SECURITY_POLICY,
        HeaderValue::from_static("default-src 'none'; frame-ancestors 'none'"),
    );
    headers.insert(
        HeaderName::from_static("permissions-policy"),
        HeaderValue::from_static("camera=(), microphone=(), geolocation=()"),
    );
    resp
}
