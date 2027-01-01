// [LAYER: UI]
//! Passes 34-36 End-to-End Verification Suite:
//! - Pass 34 (CAP-37): 2-Opt Local Delivery Route Optimization, Driver Token Rotation & Stop Delivery Progression
//! - Pass 35 (CAP-38): Pure-Commerce Tenant Billing Profile & Connect Payout Readiness Guard
//! - Pass 36 (CAP-39): Snapshot v4 Durability for Delivery Routes & Billing Profiles

use axum::body::Body;
use axum::http::{header, Request, StatusCode};
use http_body_util::BodyExt;
use tower::ServiceExt;

use meow96::core::{AddCartItemInput, CheckoutInput, CommerceKernel, CreateTenantInput};
use meow96::domain::catalog::{Product, ProductVariant};
use meow96::domain::checkout::CheckoutAdmissionConfig;
use meow96::domain::inventory::SkuKey;
use meow96::domain::money::{CurrencyCode, SalesChannel, TaxClass};
use meow96::domain::order::ShippingAddress;
use meow96::domain::payment::PaymentRail;
use meow96::domain::tenant::{Principal, TenantRole};
use meow96::ui::build_router;
use meow96::{build_kernel, build_kernel_with_snapshot_store};

fn seed_store() -> (CommerceKernel, Principal) {
    let kernel = build_kernel(CheckoutAdmissionConfig::default());
    let owner = Principal {
        tenant_id: "t_alpha".to_string(),
        user_id: "owner_1".to_string(),
        email: Some("owner@alpha.dev".to_string()),
        role: TenantRole::TenantOwner,
        segment: None,
    };
    let buyer = Principal {
        tenant_id: "t_alpha".to_string(),
        user_id: "buyer_1".to_string(),
        email: Some("alice@example.com".to_string()),
        role: TenantRole::Customer,
        segment: None,
    };
    kernel.register_token("tok_owner", owner.clone());
    kernel.register_token("tok_buyer", buyer);

    kernel
        .create_tenant(CreateTenantInput {
            tenant_id: "t_alpha".to_string(),
            slug: "alpha".to_string(),
            display_name: "Alpha Local Goods".to_string(),
            default_currency: "USD".to_string(),
            default_tax_bps: 800,
            tax_rules: vec![],
            shipping_taxable: false,
            platform_fee_bps: 250,
            webhook_secret: Some("whsec_alpha_p34".to_string()),
            quota: None,
        })
        .unwrap();

    let prod = Product {
        product_id: "prod_crate".to_string(),
        tenant_id: "t_alpha".to_string(),
        sku: "CRT-01".to_string(),
        title: "Local Crate".to_string(),
        description: "Same-day local delivery item".to_string(),
        active: true,
        is_digital: false,
        track_inventory: true,
        tax_class: TaxClass::Standard,
        base_price_minor: 10_000,
        currency: CurrencyCode::usd(),
        variants: vec![ProductVariant {
            variant_id: "v_std".to_string(),
            sku: "CRT-01-STD".to_string(),
            label: "Standard".to_string(),
            price_minor: 10_000,
            min_qty: 1,
            max_qty: Some(50),
            retired: false,
            version: 1,
        }],
        price_books: vec![],
        version: 1,
        updated_at: chrono::Utc::now(),
    };
    kernel.upsert_product(&owner, prod).unwrap();
    kernel
        .set_stock(
            &owner,
            SkuKey::new(
                "t_alpha",
                "prod_crate",
                Some("v_std".to_string()),
                "wh_primary",
            ),
            50,
        )
        .unwrap();
    (kernel, owner)
}

async fn send_req(
    app: &axum::Router,
    method: &str,
    uri: &str,
    token: Option<&str>,
    driver_token: Option<&str>,
    body: Option<serde_json::Value>,
) -> (StatusCode, serde_json::Value) {
    let mut builder = Request::builder().method(method).uri(uri);
    if let Some(t) = token {
        builder = builder.header(header::AUTHORIZATION, format!("Bearer {t}"));
    }
    if let Some(dt) = driver_token {
        builder = builder.header("x-driver-token", dt);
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
    let bytes = resp.into_body().collect().await.unwrap().to_bytes();
    let json = serde_json::from_slice(&bytes).unwrap_or(serde_json::Value::Null);
    (status, json)
}

#[tokio::test]
async fn passes_34_36_two_opt_delivery_routes_billing_payout_guard_and_snapshot_v4() {
    let (kernel, _owner) = seed_store();
    let mut order_ids = Vec::new();
    for i in 0..2 {
        kernel
            .add_cart_item(
                "t_alpha",
                "user:buyer_1",
                false,
                None,
                AddCartItemInput {
                    product_id: "prod_crate".to_string(),
                    variant_id: Some("v_std".to_string()),
                    quantity: 1,
                    storefront_id: "web".to_string(),
                    market: "US".to_string(),
                    currency: Some("USD".to_string()),
                    expected_version: None,
                },
            )
            .unwrap();
        let out = kernel
            .checkout(
                "t_alpha",
                "user:buyer_1",
                Some("buyer_1".to_string()),
                None,
                CheckoutInput {
                    idempotency_key: format!("p34_ord_{i}"),
                    warehouse_id: "wh_primary".to_string(),
                    storefront_id: "web".to_string(),
                    market: "US".to_string(),
                    customer_email: Some("alice@example.com".to_string()),
                    promo_codes: vec![],
                    shipping_minor: 0,
                    shipping_address: Some(ShippingAddress {
                        country: "US".to_string(),
                        region: Some("CA".to_string()),
                        postal_code: Some("94107".to_string()),
                        city: Some("San Francisco".to_string()),
                        line1: "100 Local Way".to_string(),
                    }),
                    payment_rail: PaymentRail::Stripe,
                    payment_intent_id: None,
                    simulate_payment_timeout: false,
                    sales_channel: SalesChannel::DirectStorefront,
                },
            )
            .await
            .unwrap();
        order_ids.push(out.order.order_id);
    }

    let app = build_router(kernel.clone());

    // 1. Pass 34: Create route with deliberately reversed stops (far first, near second).
    // Optimizer must place the near stop first (sequence 1) and far stop second (sequence 2).
    let (st_crt, created) = send_req(
        &app,
        "POST",
        "/api/v1/stores/alpha/local-commerce/routes",
        Some("tok_owner"),
        None,
        Some(serde_json::json!({
            "driver_name": "Alex Courier",
            "origin_lat": 37.7749,
            "origin_lng": -122.4194,
            "stops": [
                {
                    "order_id": order_ids[1],
                    "recipient_name": "Far Buyer",
                    "address_line1": "Oakland Drop",
                    "lat": 37.8044,
                    "lng": -122.2712
                },
                {
                    "order_id": order_ids[0],
                    "recipient_name": "Near Buyer",
                    "address_line1": "SoMa Drop",
                    "lat": 37.7785,
                    "lng": -122.4056
                }
            ]
        })),
    )
    .await;
    assert_eq!(st_crt, StatusCode::CREATED);
    let route_id = created["route"]["route_id"].as_str().unwrap().to_string();
    let old_driver_tok = created["driver_token"].as_str().unwrap().to_string();
    let stops = created["route"]["stops"].as_array().unwrap();
    assert_eq!(
        stops[0]["order_id"], order_ids[0],
        "nearest stop must be sequenced first"
    );
    assert_eq!(stops[1]["order_id"], order_ids[1]);
    let stop0_id = stops[0]["stop_id"].as_str().unwrap().to_string();
    let stop1_id = stops[1]["stop_id"].as_str().unwrap().to_string();

    // Dispatch route -> advances orders to in_transit.
    let (st_disp, disp_route) = send_req(
        &app,
        "POST",
        &format!("/api/v1/stores/alpha/local-commerce/routes/{route_id}/dispatch"),
        Some("tok_owner"),
        None,
        None,
    )
    .await;
    assert_eq!(st_disp, StatusCode::OK);
    assert_eq!(disp_route["status"], "dispatched");

    // Rotate driver token -> old token immediately rejected (401), new token succeeds!
    let (st_rot, rot) = send_req(
        &app,
        "POST",
        &format!("/api/v1/stores/alpha/local-commerce/routes/{route_id}/rotate-token"),
        Some("tok_owner"),
        None,
        None,
    )
    .await;
    assert_eq!(st_rot, StatusCode::OK);
    let new_driver_tok = rot["driver_token"].as_str().unwrap().to_string();
    assert_ne!(old_driver_tok, new_driver_tok);

    let (st_old, _) = send_req(
        &app,
        "POST",
        &format!("/api/v1/stores/alpha/local-commerce/routes/{route_id}/stops/{stop0_id}/status"),
        None,
        Some(&old_driver_tok),
        Some(serde_json::json!({ "status": "delivered", "proof_note": "left at porch" })),
    )
    .await;
    assert_eq!(st_old, StatusCode::UNAUTHORIZED);

    for sid in [&stop0_id, &stop1_id] {
        let (st_ok, _) = send_req(
            &app,
            "POST",
            &format!("/api/v1/stores/alpha/local-commerce/routes/{route_id}/stops/{sid}/status"),
            None,
            Some(&new_driver_tok),
            Some(serde_json::json!({ "status": "delivered", "proof_note": "signed" })),
        )
        .await;
        assert_eq!(st_ok, StatusCode::OK);
    }

    // All stops delivered -> route automatically Completed & order fulfillment_status == delivered.
    let (st_ord, ord0) = send_req(
        &app,
        "GET",
        &format!("/api/v1/stores/alpha/orders/{}", order_ids[0]),
        Some("tok_owner"),
        None,
        None,
    )
    .await;
    assert_eq!(st_ord, StatusCode::OK);
    assert_eq!(ord0["fulfillment_status"], "delivered");

    // 2. Pass 35: Billing Profile Connect Payout Readiness Guard.
    let (st_bp, bp) = send_req(
        &app,
        "PUT",
        "/api/v1/stores/alpha/billing/profile",
        Some("tok_owner"),
        None,
        Some(serde_json::json!({
            "plan_tier": "growth",
            "subscription_status": "active",
            "connect_account_id": "acct_alpha_01",
            "connect_charges_enabled": false,
            "connect_payouts_enabled": false,
            "cancel_at_period_end": false
        })),
    )
    .await;
    assert_eq!(st_bp, StatusCode::OK);
    assert_eq!(bp["plan_tier"], "growth");
    assert_eq!(bp["connect_payouts_enabled"], false);

    // Attempting payout while connect_payouts_enabled=false MUST fail closed with 403 Forbidden.
    let (st_pay_blocked, _) = send_req(
        &app,
        "POST",
        "/api/v1/stores/alpha/payouts",
        Some("tok_owner"),
        None,
        Some(serde_json::json!({
            "idempotency_key": "p35_pay_blocked",
            "amount_minor": 1_000,
            "destination_label": "Bank ****1234"
        })),
    )
    .await;
    assert_eq!(st_pay_blocked, StatusCode::FORBIDDEN);

    // 3. Pass 36: Snapshot v4 persists delivery_routes & billing_profiles across restart.
    let snap = kernel.export_snapshot().unwrap();
    let restored = build_kernel_with_snapshot_store(CheckoutAdmissionConfig::default(), None);
    let rep = restored.restore_snapshot(&snap).unwrap();
    assert_eq!(rep.delivery_routes_restored, 1);
    assert_eq!(rep.billing_profiles_restored, 1);
}
