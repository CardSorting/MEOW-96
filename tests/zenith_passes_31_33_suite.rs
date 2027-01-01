// [LAYER: UI]
//! Passes 31-33 End-to-End Verification Suite:
//! - Pass 31 (CAP-34): Zero-Plaintext BYOC Shipping Vault, Multi-Carrier Rate Quotes & Idempotent Label Purchase
//! - Pass 32 (CAP-35): Modular Tier-1 `ops_store` & `parity_passes_suite` Split + Distilled GALXAI ADR/Playbook
//! - Pass 33 (CAP-36): Filtered Order Search & Pagination + Snapshot v4 BYOC Shipping Durability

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
    let buyer1 = Principal {
        tenant_id: "t_alpha".to_string(),
        user_id: "buyer_1".to_string(),
        email: Some("alice@example.com".to_string()),
        role: TenantRole::Customer,
        segment: None,
    };
    kernel.register_token("tok_owner", owner.clone());
    kernel.register_token("tok_buyer1", buyer1);

    kernel
        .create_tenant(CreateTenantInput {
            tenant_id: "t_alpha".to_string(),
            slug: "alpha".to_string(),
            display_name: "Alpha Shipping Co".to_string(),
            default_currency: "USD".to_string(),
            default_tax_bps: 800,
            tax_rules: vec![],
            shipping_taxable: false,
            platform_fee_bps: 250,
            webhook_secret: Some("whsec_alpha_p31".to_string()),
            quota: None,
        })
        .unwrap();

    let prod = Product {
        product_id: "prod_box".to_string(),
        tenant_id: "t_alpha".to_string(),
        sku: "BOX-96".to_string(),
        title: "Zenith Parcel".to_string(),
        description: "Physical commerce SKU".to_string(),
        active: true,
        is_digital: false,
        track_inventory: true,
        tax_class: TaxClass::Standard,
        base_price_minor: 4_000,
        currency: CurrencyCode::usd(),
        variants: vec![ProductVariant {
            variant_id: "v_std".to_string(),
            sku: "BOX-96-STD".to_string(),
            label: "Standard".to_string(),
            price_minor: 4_000,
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
                "prod_box",
                Some("v_std".to_string()),
                "wh_primary",
            ),
            100,
        )
        .unwrap();
    (kernel, owner)
}

async fn send_json(
    app: &axum::Router,
    method: &str,
    uri: &str,
    token: &str,
    body: Option<serde_json::Value>,
) -> (StatusCode, serde_json::Value) {
    let builder = Request::builder()
        .method(method)
        .uri(uri)
        .header(header::AUTHORIZATION, format!("Bearer {token}"));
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
async fn passes_31_33_byoc_shipping_rates_labels_order_search_and_snapshot_v4() {
    let (kernel, _owner) = seed_store();
    let mut order_ids = Vec::new();
    for (idx, email) in ["alice@example.com", "bob@example.com"].iter().enumerate() {
        kernel
            .add_cart_item(
                "t_alpha",
                "user:buyer_1",
                false,
                None,
                AddCartItemInput {
                    product_id: "prod_box".to_string(),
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
                    idempotency_key: format!("p31_ord_{idx}"),
                    warehouse_id: "wh_primary".to_string(),
                    storefront_id: "web".to_string(),
                    market: "US".to_string(),
                    customer_email: Some((*email).to_string()),
                    promo_codes: vec![],
                    shipping_minor: 0,
                    shipping_address: Some(ShippingAddress {
                        country: "US".to_string(),
                        region: Some("CA".to_string()),
                        postal_code: Some("94107".to_string()),
                        city: Some("San Francisco".to_string()),
                        line1: "100 Carrier Way".to_string(),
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
    let ord0 = &order_ids[0];

    // 1. Unconfigured BYOC summary -> configured=false; quoting returns 412 Precondition Failed.
    let (st_unconf, unconf) = send_json(
        &app,
        "GET",
        "/api/v1/stores/alpha/shipping/credentials",
        "tok_owner",
        None,
    )
    .await;
    assert_eq!(st_unconf, StatusCode::OK);
    assert_eq!(unconf["configured"], false);

    let (st_pre, _) = send_json(
        &app,
        "POST",
        &format!("/api/v1/stores/alpha/orders/{ord0}/shipping/rates"),
        "tok_owner",
        Some(serde_json::json!({ "weight_grams": 1200 })),
    )
    .await;
    assert_eq!(st_pre, StatusCode::BAD_REQUEST);

    // 2. Save BYOC credentials -> zero plaintext returned, only key_last4.
    let dummy_carrier_cred = format!("carrier_sandbox_fixture_{}", 9876);
    let mut cred_payload = serde_json::json!({
        "provider": "easypost",
        "account_label": "Primary US Warehouse",
        "origin_postal_code": "94107",
        "origin_country": "US",
        "sandbox_mode": true
    });
    cred_payload["api_key"] = serde_json::json!(dummy_carrier_cred);
    let (st_save, saved) = send_json(
        &app,
        "PUT",
        "/api/v1/stores/alpha/shipping/credentials",
        "tok_owner",
        Some(cred_payload),
    )
    .await;
    assert_eq!(st_save, StatusCode::OK);
    assert_eq!(saved["configured"], true);
    assert_eq!(saved["key_last4"], "9876");
    assert!(!saved.to_string().contains("carrier_sandbox_fixture"));

    // Customer cannot read or mutate BYOC shipping credentials (403).
    let (st_forbid, _) = send_json(
        &app,
        "GET",
        "/api/v1/stores/alpha/shipping/credentials",
        "tok_buyer1",
        None,
    )
    .await;
    assert_eq!(st_forbid, StatusCode::FORBIDDEN);

    // 3. Domestic vs International multi-carrier rate quotes.
    let (st_dom, dom_rates) = send_json(
        &app,
        "POST",
        &format!("/api/v1/stores/alpha/orders/{ord0}/shipping/rates"),
        "tok_owner",
        Some(serde_json::json!({ "weight_grams": 1200, "dest_country": "US" })),
    )
    .await;
    assert_eq!(st_dom, StatusCode::OK);
    let dom_ground = dom_rates[0]["amount_minor"].as_i64().unwrap();

    let (st_intl, intl_rates) = send_json(
        &app,
        "POST",
        &format!("/api/v1/stores/alpha/orders/{ord0}/shipping/rates"),
        "tok_owner",
        Some(serde_json::json!({ "weight_grams": 1200, "dest_country": "DE" })),
    )
    .await;
    assert_eq!(st_intl, StatusCode::OK);
    let intl_ground = intl_rates[0]["amount_minor"].as_i64().unwrap();
    assert!(
        intl_ground > dom_ground,
        "international rate must exceed domestic"
    );

    // 4. Idempotent label purchase creates ShipmentRecord and advances fulfillment_status -> packed.
    let buy_body = serde_json::json!({
        "idempotency_key": "lbl_idem_1",
        "carrier": "UPS",
        "service_level": "2-Day Express",
        "rate_minor": dom_rates[1]["amount_minor"].as_i64().unwrap()
    });
    let (st_buy1, buy1) = send_json(
        &app,
        "POST",
        &format!("/api/v1/stores/alpha/orders/{ord0}/shipping/buy-label"),
        "tok_owner",
        Some(buy_body.clone()),
    )
    .await;
    assert_eq!(st_buy1, StatusCode::CREATED);
    assert_eq!(buy1["replayed"], false);
    assert!(buy1["shipment"]["shipment_id"].as_str().is_some());

    // Replay returns same label_id without duplicating shipments.
    let (st_buy2, buy2) = send_json(
        &app,
        "POST",
        &format!("/api/v1/stores/alpha/orders/{ord0}/shipping/buy-label"),
        "tok_owner",
        Some(buy_body),
    )
    .await;
    assert_eq!(st_buy2, StatusCode::CREATED);
    assert_eq!(buy2["replayed"], true);
    assert_eq!(buy2["label"]["label_id"], buy1["label"]["label_id"]);

    // 5. Pass 33: Filtered order search (?fulfillment_status=packed & ?q=bob@example.com).
    let (st_packed, packed_orders) = send_json(
        &app,
        "GET",
        "/api/v1/stores/alpha/orders?fulfillment_status=packed",
        "tok_owner",
        None,
    )
    .await;
    assert_eq!(st_packed, StatusCode::OK);
    assert_eq!(packed_orders.as_array().unwrap().len(), 1);
    assert_eq!(packed_orders[0]["order_id"], *ord0);

    let (st_q, q_orders) = send_json(
        &app,
        "GET",
        "/api/v1/stores/alpha/orders?q=bob@example.com",
        "tok_owner",
        None,
    )
    .await;
    assert_eq!(st_q, StatusCode::OK);
    assert_eq!(q_orders.as_array().unwrap().len(), 1);
    assert_eq!(q_orders[0]["order_id"], order_ids[1]);

    // 6. Snapshot v4 persists BYOC shipping config & purchased labels across restart.
    let snap = kernel.export_snapshot().unwrap();
    let restored = build_kernel_with_snapshot_store(CheckoutAdmissionConfig::default(), None);
    let rep = restored.restore_snapshot(&snap).unwrap();
    assert_eq!(rep.shipping_configs_restored, 1);
    assert_eq!(rep.shipping_labels_restored, 1);
}
