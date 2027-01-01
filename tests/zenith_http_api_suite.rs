// [LAYER: UI]
//! End-to-End Axum HTTP Gateway Integration Suite for MEOW96 Commerce Kernel (`/api/v1/*`).

use axum::body::Body;
use axum::http::{header, Method, Request, StatusCode};
use http_body_util::BodyExt;
use tower::ServiceExt;

use meow96::{
    build_kernel,
    domain::{
        checkout::CheckoutAdmissionConfig,
        tenant::{Principal, TenantRole},
    },
    ui::build_router,
};

async fn send_json(
    app: &axum::Router,
    method: Method,
    uri: &str,
    auth: Option<&str>,
    extra_headers: &[(&str, &str)],
    body: Option<serde_json::Value>,
) -> (StatusCode, axum::http::HeaderMap, serde_json::Value) {
    let mut builder = Request::builder().method(method).uri(uri);
    if let Some(tok) = auth {
        builder = builder.header(header::AUTHORIZATION, format!("Bearer {tok}"));
    }
    for (k, v) in extra_headers {
        builder = builder.header(*k, *v);
    }
    let req = if let Some(b) = body {
        builder
            .header(header::CONTENT_TYPE, "application/json")
            .body(Body::from(b.to_string()))
            .unwrap()
    } else {
        builder.body(Body::empty()).unwrap()
    };
    let resp = app.clone().oneshot(req).await.unwrap();
    let status = resp.status();
    let headers = resp.headers().clone();
    let bytes = resp.into_body().collect().await.unwrap().to_bytes();
    let val = serde_json::from_slice(&bytes).unwrap_or(serde_json::Value::Null);
    (status, headers, val)
}

#[tokio::test]
async fn full_multi_tenant_http_cart_checkout_quarantine_and_sre_journey() {
    let kernel = build_kernel(CheckoutAdmissionConfig::default());
    kernel.register_token(
        "tok_platform_admin",
        Principal {
            tenant_id: "_platform".to_string(),
            user_id: "plat_1".to_string(),
            email: Some("admin@meow96.local".to_string()),
            role: TenantRole::PlatformAdmin,
            segment: None,
        },
    );
    kernel.register_token(
        "tok_owner_a",
        Principal {
            tenant_id: "ten_a".to_string(),
            user_id: "owner_a".to_string(),
            email: Some("owner@alpha.test".to_string()),
            role: TenantRole::TenantOwner,
            segment: None,
        },
    );
    kernel.register_token(
        "tok_cust_a",
        Principal {
            tenant_id: "ten_a".to_string(),
            user_id: "cust_a".to_string(),
            email: Some("shopper@alpha.test".to_string()),
            role: TenantRole::Customer,
            segment: None,
        },
    );
    let app = build_router(kernel);

    // 1. Health & Tenant Provisioning.
    let (st, _, health) = send_json(&app, Method::GET, "/healthz", None, &[], None).await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(health["status"], "ok");

    let (st, _, _) = send_json(
        &app,
        Method::POST,
        "/api/v1/tenants",
        Some("tok_platform_admin"),
        &[],
        Some(serde_json::json!({
            "tenant_id": "ten_a",
            "slug": "alpha",
            "display_name": "Alpha Commerce",
            "default_currency": "USD"
        })),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED);

    // 2. Create multi-variant product & set variant inventory.
    let (st, _, _) = send_json(
        &app,
        Method::POST,
        "/api/v1/stores/alpha/products",
        Some("tok_owner_a"),
        &[],
        Some(serde_json::json!({
            "product_id": "p_mug",
            "tenant_id": "ten_a",
            "sku": "MUG-01",
            "title": "Ceramic Mug",
            "description": "Matte black",
            "currency": "USD",
            "base_price_minor": 2400,
            "tax_class": "standard",
            "is_digital": false,
            "track_inventory": true,
            "active": true,
            "variants": [
                { "variant_id": "v_12oz", "sku": "MUG-12", "label": "12oz", "price_minor": 2400, "min_qty": 1, "max_qty": 10, "retired": false, "version": 1 },
                { "variant_id": "v_16oz", "sku": "MUG-16", "label": "16oz", "price_minor": 2800, "min_qty": 1, "max_qty": 10, "retired": false, "version": 1 }
            ],
            "price_books": [],
            "version": 1,
            "updated_at": "2026-01-01T00:00:00Z"
        })),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED);

    for (vid, qty) in [("v_12oz", 5), ("v_16oz", 5)] {
        let (st, _, _) = send_json(
            &app,
            Method::PUT,
            "/api/v1/stores/alpha/inventory",
            Some("tok_owner_a"),
            &[],
            Some(serde_json::json!({
                "product_id": "p_mug",
                "variant_id": vid,
                "warehouse_id": "wh_primary",
                "on_hand": qty
            })),
        )
        .await;
        assert_eq!(st, StatusCode::OK);
    }

    // 3. Guest adds item with x-cart-token & receives ETag.
    let guest_hdr = [("x-cart-token", "guest_session_token_123456")];
    let (st, _, cart) = send_json(
        &app,
        Method::POST,
        "/api/v1/stores/alpha/cart/items",
        None,
        &guest_hdr,
        Some(serde_json::json!({ "product_id": "p_mug", "variant_id": "v_12oz", "quantity": 2 })),
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(cart["version"], 1);

    // 4. Stale If-Match triggers 409 Conflict!
    let (st, _, _) = send_json(
        &app,
        Method::POST,
        "/api/v1/stores/alpha/cart/items",
        None,
        &[
            ("x-cart-token", "guest_session_token_123456"),
            ("if-match", "W/\"99\""),
        ],
        Some(serde_json::json!({ "product_id": "p_mug", "variant_id": "v_12oz", "quantity": 1 })),
    )
    .await;
    assert_eq!(st, StatusCode::CONFLICT);

    // 5. Guest logs in and merges guest cart into authenticated member cart!
    let (st, _, merged) = send_json(
        &app,
        Method::POST,
        "/api/v1/stores/alpha/cart/merge",
        Some("tok_cust_a"),
        &[],
        Some(serde_json::json!({ "guest_token": "guest_session_token_123456" })),
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(merged["item_count"], 2);

    // 6. Create PaymentIntent -> ExpressSettling Checkout -> Idempotent Replay!
    let (st, _, intent) = send_json(
        &app,
        Method::POST,
        "/api/v1/stores/alpha/payment-intents",
        Some("tok_cust_a"),
        &[],
        Some(serde_json::json!({
            "rail": "stripe",
            "amount_minor": 5196,
            "currency": "USD",
            "idempotency_key": "pi_http_1"
        })),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED);
    let pi_id = intent["intent_id"].as_str().unwrap().to_string();

    let (st, _, outcome) = send_json(
        &app,
        Method::POST,
        "/api/v1/stores/alpha/checkout",
        Some("tok_cust_a"),
        &[],
        Some(serde_json::json!({
            "idempotency_key": "chk_http_1",
            "payment_rail": "stripe",
            "payment_intent_id": pi_id,
            "warehouse_id": "wh_primary"
        })),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED);
    assert_eq!(outcome["order"]["status"], "confirmed");

    let (st, _, replayed) = send_json(
        &app,
        Method::POST,
        "/api/v1/stores/alpha/checkout",
        Some("tok_cust_a"),
        &[],
        Some(serde_json::json!({
            "idempotency_key": "chk_http_1",
            "payment_rail": "stripe",
            "warehouse_id": "wh_primary"
        })),
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(replayed["replayed"], true);
    assert_eq!(replayed["order"]["order_id"], outcome["order"]["order_id"]);

    // 7. Verify SHA-256 ledger chain + quarantine fencing + SRE diagnostics!
    let (st, _, verify) = send_json(
        &app,
        Method::GET,
        "/api/v1/stores/alpha/ledger/verify",
        Some("tok_owner_a"),
        &[],
        None,
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(verify["valid"], true);

    let (st, _, _) = send_json(
        &app,
        Method::POST,
        "/api/v1/tenants/ten_a/status",
        Some("tok_platform_admin"),
        &[],
        Some(serde_json::json!({ "status": "quarantined", "reason": "risk_drill" })),
    )
    .await;
    assert_eq!(st, StatusCode::OK);

    let (st, _, _) = send_json(
        &app,
        Method::POST,
        "/api/v1/stores/alpha/cart/items",
        Some("tok_cust_a"),
        &[],
        Some(serde_json::json!({ "product_id": "p_mug", "variant_id": "v_16oz", "quantity": 1 })),
    )
    .await;
    assert_eq!(st, StatusCode::FORBIDDEN);

    let (st, _, diag) = send_json(
        &app,
        Method::GET,
        "/api/v1/sre/diagnostics",
        Some("tok_platform_admin"),
        &[],
        None,
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(diag["inventory_conservation"]["healthy"], true);

    // 8. Verify Economic Containment CAS, Fee Schedule, and 256 KiB Webhook Payload Guard.
    let (st, _, fees) = send_json(
        &app,
        Method::GET,
        "/api/v1/stores/alpha/fees/schedule",
        None,
        &[],
        None,
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(fees["direct_storefront_fee_bps"], 250);
    assert_eq!(fees["marketplace_fee_bps"], 450);
    assert_eq!(fees["exclude_tax_from_platform_fee"], true);

    let (st, _, policy) = send_json(
        &app,
        Method::GET,
        "/api/v1/sre/containment",
        Some("tok_platform_admin"),
        &[],
        None,
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(policy["revision"], 0);

    let (st, _, updated_policy) = send_json(
        &app,
        Method::PUT,
        "/api/v1/sre/containment",
        Some("tok_platform_admin"),
        &[],
        Some(serde_json::json!({
            "expected_revision": 0,
            "emergency_shed_percent": 15,
            "reason": "http_drill"
        })),
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(updated_policy["revision"], 1);
    assert_eq!(updated_policy["emergency_shed_percent"], 15);

    let oversized = Request::builder()
        .method(Method::POST)
        .uri("/api/v1/webhooks/payments")
        .header(header::CONTENT_TYPE, "application/json")
        .body(Body::from(vec![b'x'; 262_145]))
        .unwrap();
    let oversized_resp = app.clone().oneshot(oversized).await.unwrap();
    assert_eq!(oversized_resp.status(), StatusCode::PAYLOAD_TOO_LARGE);

    // 9. Pass 6 Zero-Trust Auth Boundaries: unauthenticated /tenants, /sre/sweep, and /orders/:id blocked!
    let order_id = outcome["order"]["order_id"].as_str().unwrap();
    let (st, _, _) = send_json(&app, Method::GET, "/api/v1/tenants", None, &[], None).await;
    assert_eq!(st, StatusCode::UNAUTHORIZED);
    let (st, _, _) = send_json(
        &app,
        Method::GET,
        "/api/v1/tenants",
        Some("tok_cust_a"),
        &[],
        None,
    )
    .await;
    assert_eq!(st, StatusCode::FORBIDDEN);
    let (st, _, _) = send_json(
        &app,
        Method::GET,
        "/api/v1/tenants",
        Some("tok_platform_admin"),
        &[],
        None,
    )
    .await;
    assert_eq!(st, StatusCode::OK);

    let (st, _, _) = send_json(&app, Method::POST, "/api/v1/sre/sweep", None, &[], None).await;
    assert_eq!(st, StatusCode::UNAUTHORIZED);
    let (st, _, _) = send_json(
        &app,
        Method::POST,
        "/api/v1/sre/sweep",
        Some("tok_platform_admin"),
        &[],
        None,
    )
    .await;
    assert_eq!(st, StatusCode::OK);

    // Unauthenticated full order lookup must be rejected (prevents PII enumeration).
    let order_uri = format!("/api/v1/stores/alpha/orders/{order_id}");
    let (st, _, _) = send_json(&app, Method::GET, &order_uri, None, &[], None).await;
    assert_eq!(st, StatusCode::UNAUTHORIZED);
    // Order owner and tenant owner are permitted.
    let (st, _, ord_owner) =
        send_json(&app, Method::GET, &order_uri, Some("tok_cust_a"), &[], None).await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(ord_owner["order_id"], order_id);

    // 10. Pass 13–15 End-to-End HTTP Verification: Analytics, Safe CSV Export, Snapshot v2 & Local Delivery Quote Binding!
    let (st, _, _) = send_json(
        &app,
        Method::POST,
        "/api/v1/tenants/ten_a/status",
        Some("tok_platform_admin"),
        &[],
        Some(serde_json::json!({ "status": "active" })),
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    let (st, _, _) = send_json(
        &app,
        Method::PUT,
        "/api/v1/sre/containment",
        Some("tok_platform_admin"),
        &[],
        Some(serde_json::json!({
            "expected_revision": 1,
            "emergency_shed_percent": 0,
            "reason": "drill_complete"
        })),
    )
    .await;
    assert_eq!(st, StatusCode::OK);

    let (st, _, analytics) = send_json(
        &app,
        Method::GET,
        "/api/v1/stores/alpha/analytics",
        Some("tok_owner_a"),
        &[],
        None,
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(analytics["total_orders"], 1);

    let csv_req = Request::builder()
        .method(Method::GET)
        .uri("/api/v1/stores/alpha/orders/export.csv")
        .header(header::AUTHORIZATION, "Bearer tok_owner_a")
        .body(Body::empty())
        .unwrap();
    let csv_resp = app.clone().oneshot(csv_req).await.unwrap();
    assert_eq!(csv_resp.status(), StatusCode::OK);
    assert_eq!(
        csv_resp.headers().get(header::CONTENT_TYPE).unwrap(),
        "text/csv; charset=utf-8"
    );

    let (st, _, _) = send_json(&app, Method::POST, "/api/v1/sre/snapshot", None, &[], None).await;
    assert_eq!(st, StatusCode::UNAUTHORIZED);
    let (st, _, snap) = send_json(
        &app,
        Method::POST,
        "/api/v1/sre/snapshot",
        Some("tok_platform_admin"),
        &[],
        None,
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(snap["schema_version"], 4);
    assert_eq!(snap["sha256_checksum"].as_str().unwrap().len(), 64);

    // Configure local delivery -> quote -> bind server-authoritative quote fee in HTTP checkout!
    let (st, _, _) = send_json(
        &app,
        Method::PUT,
        "/api/v1/stores/alpha/local-commerce/config",
        Some("tok_owner_a"),
        &[],
        Some(serde_json::json!({
            "pickup_enabled": true,
            "local_delivery_enabled": true,
            "pickup_locations": [{
                "location_id": "loc_1",
                "name": "Alpha Flagship",
                "address_line1": "100 Main St",
                "city": "Austin",
                "region": "TX",
                "postal_code": "78701",
                "country": "US",
                "hours_summary": "10-19",
                "prep_time_mins": 20,
                "active": true
            }],
            "delivery_radius_km": 10.0,
            "base_delivery_fee_minor": 400,
            "per_km_fee_minor": 100
        })),
    )
    .await;
    assert_eq!(st, StatusCode::OK);

    let (st, _, quote) = send_json(
        &app,
        Method::POST,
        "/api/v1/stores/alpha/local-commerce/quote",
        None,
        &[],
        Some(serde_json::json!({ "distance_km": 3.0, "order_subtotal_minor": 2400 })),
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(quote["fee_minor"], 700);
    let quote_id = quote["quote_id"].as_str().unwrap().to_string();

    let (st, _, _) = send_json(
        &app,
        Method::POST,
        "/api/v1/stores/alpha/cart/items",
        Some("tok_cust_a"),
        &[],
        Some(serde_json::json!({ "product_id": "p_mug", "variant_id": "v_16oz", "quantity": 1 })),
    )
    .await;
    assert_eq!(st, StatusCode::OK);

    // Client passes shipping_minor=0, but local_delivery quote_id enforces exact server fee (700)!
    let (st, _, ld_out) = send_json(
        &app,
        Method::POST,
        "/api/v1/stores/alpha/checkout",
        Some("tok_cust_a"),
        &[],
        Some(serde_json::json!({
            "idempotency_key": "chk_ld_1",
            "payment_rail": "stripe",
            "warehouse_id": "wh_primary",
            "shipping_minor": 0,
            "fulfillment_mode": "local_delivery",
            "delivery_quote_id": quote_id
        })),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED);
    assert_eq!(ld_out["order"]["shipping_minor"], 700);
}
