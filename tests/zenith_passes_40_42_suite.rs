// [LAYER: UI]
//! Passes 40-42 End-to-End Verification Suite:
//! - Pass 40 (CAP-43): Saved-for-Later Shelf (Cross-Buyer Isolation + Move-to-Cart) & Signed Cart Recovery
//! - Pass 41 (CAP-44): Multi-Currency Storefront Price-Books CRUD & Customer LTV CRM Directory
//! - Pass 42 (CAP-45): Snapshot v4 Saved-for-Later Durability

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
    let buyer2 = Principal {
        tenant_id: "t_alpha".to_string(),
        user_id: "buyer_2".to_string(),
        email: Some("bob@example.com".to_string()),
        role: TenantRole::Customer,
        segment: None,
    };
    kernel.register_token("tok_owner", owner.clone());
    kernel.register_token("tok_buyer1", buyer1);
    kernel.register_token("tok_buyer2", buyer2);

    kernel
        .create_tenant(CreateTenantInput {
            tenant_id: "t_alpha".to_string(),
            slug: "alpha".to_string(),
            display_name: "Alpha Retention Co".to_string(),
            default_currency: "USD".to_string(),
            default_tax_bps: 800,
            tax_rules: vec![],
            shipping_taxable: false,
            platform_fee_bps: 250,
            webhook_secret: Some("whsec_alpha_p40".to_string()),
            quota: None,
        })
        .unwrap();

    let prod = Product {
        product_id: "prod_jacket".to_string(),
        tenant_id: "t_alpha".to_string(),
        sku: "JKT-01".to_string(),
        title: "Apex Shell Jacket".to_string(),
        description: "Multi-currency catalog product".to_string(),
        active: true,
        is_digital: false,
        track_inventory: true,
        tax_class: TaxClass::Standard,
        base_price_minor: 10_000,
        currency: CurrencyCode::usd(),
        variants: vec![ProductVariant {
            variant_id: "v_lg".to_string(),
            sku: "JKT-01-LG".to_string(),
            label: "Large".to_string(),
            price_minor: 10_000,
            min_qty: 1,
            max_qty: Some(20),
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
                "prod_jacket",
                Some("v_lg".to_string()),
                "wh_primary",
            ),
            50,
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
async fn passes_40_42_saved_for_later_cart_recovery_price_books_and_customer_ltv() {
    let (kernel, _owner) = seed_store();
    let app = build_router(kernel.clone());

    // 1. Pass 40: Buyer 1 saves an item for later; Buyer 2 cannot delete it (403).
    let (st_sfl, sfl) = send_json(
        &app,
        "POST",
        "/api/v1/stores/alpha/cart/saved-for-later",
        "tok_buyer1",
        Some(serde_json::json!({
            "product_id": "prod_jacket",
            "variant_id": "v_lg",
            "quantity": 2
        })),
    )
    .await;
    assert_eq!(st_sfl, StatusCode::CREATED);
    let item_id = sfl["item_id"].as_str().unwrap().to_string();

    let (st_forbid, _) = send_json(
        &app,
        "DELETE",
        &format!("/api/v1/stores/alpha/cart/saved-for-later/{item_id}"),
        "tok_buyer2",
        None,
    )
    .await;
    assert_eq!(st_forbid, StatusCode::FORBIDDEN);

    // Snapshot v4 persists saved_for_later items cleanly!
    let snap = kernel.export_snapshot().unwrap();
    let restored = build_kernel_with_snapshot_store(CheckoutAdmissionConfig::default(), None);
    let rep = restored.restore_snapshot(&snap).unwrap();
    assert_eq!(rep.saved_for_later_restored, 1);

    // Move-to-cart removes from saved-for-later and populates active cart.
    let (st_mv, cart) = send_json(
        &app,
        "POST",
        &format!("/api/v1/stores/alpha/cart/saved-for-later/{item_id}/move-to-cart"),
        "tok_buyer1",
        None,
    )
    .await;
    assert_eq!(st_mv, StatusCode::OK);
    assert_eq!(cart["items"][0]["quantity"], 2);

    // 2. Signed Abandoned-Cart Recovery Token: issue for user:buyer_1 -> recover into user:buyer_2.
    let (st_tok, rec_link) = send_json(
        &app,
        "POST",
        "/api/v1/stores/alpha/carts/recovery-token",
        "tok_owner",
        Some(serde_json::json!({ "source_owner_scope": "user:buyer_1", "ttl_secs": 3600 })),
    )
    .await;
    assert_eq!(st_tok, StatusCode::OK);
    let recovery_token = rec_link["recovery_token"].as_str().unwrap().to_string();

    // Tampered token -> 401.
    let (st_bad, _) = send_json(
        &app,
        "POST",
        "/api/v1/stores/alpha/cart/recover",
        "tok_buyer2",
        Some(serde_json::json!({
            "source_owner_scope": "user:buyer_1",
            "recovery_token": "9999999999.deadbeef"
        })),
    )
    .await;
    assert_eq!(st_bad, StatusCode::UNAUTHORIZED);

    // Valid token restores items + optional promo code into buyer_2's cart!
    let (st_rec, rec_cart) = send_json(
        &app,
        "POST",
        "/api/v1/stores/alpha/cart/recover",
        "tok_buyer2",
        Some(serde_json::json!({
            "source_owner_scope": "user:buyer_1",
            "recovery_token": recovery_token,
            "promo_code": "COMEBACK10"
        })),
    )
    .await;
    assert_eq!(st_rec, StatusCode::OK);
    assert_eq!(rec_cart["items"][0]["product_id"], "prod_jacket");
    assert_eq!(rec_cart["promo_codes"][0], "COMEBACK10");

    // 3. Pass 41: Multi-Currency Storefront Price-Books CRUD + Customer LTV CRM Directory.
    let (st_pb, prod_pb) = send_json(
        &app,
        "PUT",
        "/api/v1/stores/alpha/products/prod_jacket/price-books",
        "tok_owner",
        Some(serde_json::json!({
            "price_books": [
                {
                    "storefront_id": "web",
                    "market": "EU",
                    "currency": "EUR",
                    "segment": null,
                    "unit_price_minor": 8_900,
                    "priority": 10
                }
            ]
        })),
    )
    .await;
    assert_eq!(st_pb, StatusCode::OK);
    assert_eq!(prod_pb["price_books"][0]["unit_price_minor"], 8_900);

    // Checkout for buyer_1 (qty 2 -> $200) and buyer_2 (qty 1 -> $100) and verify LTV order.
    kernel
        .checkout(
            "t_alpha",
            "user:buyer_1",
            Some("buyer_1".to_string()),
            None,
            CheckoutInput {
                idempotency_key: "p41_b1".to_string(),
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
                    city: Some("SF".to_string()),
                    line1: "1 Way".to_string(),
                }),
                payment_rail: PaymentRail::Stripe,
                payment_intent_id: None,
                simulate_payment_timeout: false,
                sales_channel: SalesChannel::DirectStorefront,
            },
        )
        .await
        .unwrap();
    kernel
        .add_cart_item(
            "t_alpha",
            "user:buyer_2",
            false,
            None,
            AddCartItemInput {
                product_id: "prod_jacket".to_string(),
                variant_id: Some("v_lg".to_string()),
                quantity: 1,
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                currency: Some("USD".to_string()),
                expected_version: None,
            },
        )
        .unwrap();
    let (st_crm, crm) = send_json(
        &app,
        "GET",
        "/api/v1/stores/alpha/customers?limit=10",
        "tok_owner",
        None,
    )
    .await;
    assert_eq!(st_crm, StatusCode::OK);
    assert_eq!(crm.as_array().unwrap().len(), 1);
    assert_eq!(crm[0]["owner_scope"], "user:buyer_1");
    assert_eq!(crm[0]["order_count"], 1);
    assert!(crm[0]["net_ltv_minor"].as_i64().unwrap() >= 20_000);
}
