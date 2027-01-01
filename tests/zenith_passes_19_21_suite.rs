// [LAYER: UI]
//! Zenith Passes 19–21 Verification Suite:
//! - Pass 19: Storefront Catalog Search/Pagination, Single-Product Detail & Variant Availability
//! - Pass 20: Tenant-Scoped HMAC-SHA256 Signed Commerce Event Outbox & Ack Lifecycle
//! - Pass 21: Prometheus / OpenMetrics `GET /metrics` Scrape Verification.

use axum::body::Body;
use axum::http::{header, Method, Request, StatusCode};
use chrono::Utc;
use http_body_util::BodyExt;
use tower::ServiceExt;

use meow96::build_kernel;
use meow96::core::{AddCartItemInput, CheckoutInput, CreateTenantInput};
use meow96::domain::catalog::{Product, ProductVariant};
use meow96::domain::checkout::CheckoutAdmissionConfig;
use meow96::domain::fulfillment::{sign_commerce_event_payload, CommerceEventKind};
use meow96::domain::inventory::SkuKey;
use meow96::domain::money::{CurrencyCode, TaxClass};
use meow96::domain::payment::PaymentRail;
use meow96::domain::tenant::{Principal, TenantRole};
use meow96::ui::build_router;

#[tokio::test]
async fn passes_19_21_catalog_search_availability_signed_outbox_and_prometheus_metrics() {
    let kernel = build_kernel(CheckoutAdmissionConfig::default());
    kernel
        .create_tenant(CreateTenantInput {
            tenant_id: "ten_p19".to_string(),
            slug: "p19".to_string(),
            display_name: "Pass 19 Store".to_string(),
            default_currency: "USD".to_string(),
            default_tax_bps: 0,
            tax_rules: Vec::new(),
            shipping_taxable: false,
            platform_fee_bps: 250,
            webhook_secret: Some("whsec_outbox_secret".to_string()),
            quota: None,
        })
        .unwrap();
    let owner = Principal {
        tenant_id: "ten_p19".to_string(),
        user_id: "owner_p19".to_string(),
        email: Some("owner@p19.dev".to_string()),
        role: TenantRole::TenantOwner,
        segment: None,
    };
    kernel.register_token("tok_owner_p19", owner.clone());

    for (pid, title, active) in [
        ("p_alpha", "Alpha Titanium Watch", true),
        ("p_beta", "Beta Leather Strap", true),
        ("p_archived", "Alpha Retired Prototype", false),
    ] {
        kernel
            .upsert_product(
                &owner,
                Product {
                    product_id: pid.to_string(),
                    tenant_id: "ten_p19".to_string(),
                    sku: pid.to_ascii_uppercase(),
                    title: title.to_string(),
                    description: "Precision commerce item".to_string(),
                    active,
                    is_digital: false,
                    track_inventory: true,
                    tax_class: TaxClass::Standard,
                    base_price_minor: 5_000,
                    currency: CurrencyCode::usd(),
                    variants: vec![ProductVariant {
                        variant_id: "v_std".to_string(),
                        sku: format!("{}-STD", pid.to_ascii_uppercase()),
                        label: "Standard".to_string(),
                        price_minor: 5_000,
                        min_qty: 1,
                        max_qty: Some(5),
                        retired: false,
                        version: 1,
                    }],
                    price_books: Vec::new(),
                    version: 1,
                    updated_at: Utc::now(),
                },
            )
            .unwrap();
    }
    kernel
        .set_stock(
            &owner,
            SkuKey::new("ten_p19", "p_alpha", Some("v_std".into()), "wh_primary"),
            7,
        )
        .unwrap();

    // Pass 19: Catalog search + active_only + pagination + single detail + variant availability!
    let app = build_router(kernel.clone());
    let search_resp = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::GET)
                .uri("/api/v1/stores/p19/products?q=alpha&active_only=true&limit=10&offset=0")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(search_resp.status(), StatusCode::OK);
    let search_json: serde_json::Value =
        serde_json::from_slice(&search_resp.into_body().collect().await.unwrap().to_bytes())
            .unwrap();
    assert_eq!(search_json.as_array().unwrap().len(), 1);
    assert_eq!(search_json[0]["product_id"], "p_alpha");

    let avail_resp = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::GET)
                .uri("/api/v1/stores/p19/products/p_alpha/availability")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(avail_resp.status(), StatusCode::OK);
    let avail_json: serde_json::Value =
        serde_json::from_slice(&avail_resp.into_body().collect().await.unwrap().to_bytes())
            .unwrap();
    assert_eq!(avail_json["variants"][0]["available_qty"], 7);
    assert_eq!(avail_json["variants"][0]["in_stock"], true);

    // Pass 20: Checkout emits HMAC-SHA256 signed OrderConfirmed outbox event -> verify signature & ack!
    kernel
        .add_cart_item(
            "ten_p19",
            "guest:g_p19",
            true,
            None,
            AddCartItemInput {
                product_id: "p_alpha".to_string(),
                variant_id: Some("v_std".to_string()),
                quantity: 1,
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                currency: Some("USD".to_string()),
                expected_version: None,
            },
        )
        .unwrap();
    let _out = kernel
        .checkout(
            "ten_p19",
            "guest:g_p19",
            None,
            None,
            CheckoutInput {
                idempotency_key: "outbox_ord_1".to_string(),
                warehouse_id: "wh_primary".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: None,
                promo_codes: Vec::new(),
                shipping_minor: 0,
                shipping_address: None,
                payment_rail: PaymentRail::Stripe,
                payment_intent_id: None,
                simulate_payment_timeout: false,
                sales_channel: Default::default(),
            },
        )
        .await
        .unwrap();

    let events = kernel
        .list_outbox_events(&owner, "ten_p19", true, 50)
        .unwrap();
    assert_eq!(events.len(), 1);
    assert_eq!(events[0].kind, CommerceEventKind::OrderConfirmed);
    let expected_sig = sign_commerce_event_payload(
        "whsec_outbox_secret",
        &events[0].event_id,
        &events[0].payload_json,
    );
    assert_eq!(events[0].signature_hmac_sha256, expected_sig);

    let ack_resp = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::POST)
                .uri(format!(
                    "/api/v1/stores/p19/events/{}/ack",
                    events[0].event_id
                ))
                .header(header::AUTHORIZATION, "Bearer tok_owner_p19")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(ack_resp.status(), StatusCode::OK);
    assert!(kernel
        .list_outbox_events(&owner, "ten_p19", true, 50)
        .unwrap()
        .is_empty());

    // Pass 21: Prometheus /metrics endpoint returns valid OpenMetrics text telemetry!
    let metrics_resp = app
        .oneshot(
            Request::builder()
                .method(Method::GET)
                .uri("/metrics")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(metrics_resp.status(), StatusCode::OK);
    let metrics_body = String::from_utf8(
        metrics_resp
            .into_body()
            .collect()
            .await
            .unwrap()
            .to_bytes()
            .to_vec(),
    )
    .unwrap();
    assert!(metrics_body.contains("meow96_lane_active{lane=\"checkout\"}"));
    assert!(metrics_body.contains("meow96_inventory_conservation_healthy 1"));
    assert!(metrics_body.contains("meow96_containment_emergency_shed_percent 0"));
}
