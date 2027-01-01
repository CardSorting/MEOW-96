// [LAYER: UI]
//! Passes 43-45 End-to-End Verification Suite:
//! - Pass 43 (CAP-46): Product Bundles / Kits (Validation + Atomic Add-to-Cart Component Expansion)
//! - Pass 44 (CAP-47): Order Internal vs Customer-Visible Support Notes (Zero-Trust Visibility)
//! - Pass 45 (CAP-48): Snapshot v4 Durability for Product Bundles & Order Notes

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
            display_name: "Alpha Kits Co".to_string(),
            default_currency: "USD".to_string(),
            default_tax_bps: 800,
            tax_rules: vec![],
            shipping_taxable: false,
            platform_fee_bps: 250,
            webhook_secret: Some("whsec_alpha_p43".to_string()),
            quota: None,
        })
        .unwrap();

    for (pid, sku, title, price) in [
        ("prod_hub", "HUB-01", "USB-C Hub", 4_000),
        ("prod_cable", "CBL-01", "Braided Cable", 1_500),
    ] {
        kernel
            .upsert_product(
                &owner,
                Product {
                    product_id: pid.to_string(),
                    tenant_id: "t_alpha".to_string(),
                    sku: sku.to_string(),
                    title: title.to_string(),
                    description: "Kit component".to_string(),
                    active: true,
                    is_digital: false,
                    track_inventory: true,
                    tax_class: TaxClass::Standard,
                    base_price_minor: price,
                    currency: CurrencyCode::usd(),
                    variants: vec![ProductVariant {
                        variant_id: "v_std".to_string(),
                        sku: format!("{sku}-STD"),
                        label: "Standard".to_string(),
                        price_minor: price,
                        min_qty: 1,
                        max_qty: Some(50),
                        retired: false,
                        version: 1,
                    }],
                    price_books: vec![],
                    version: 1,
                    updated_at: chrono::Utc::now(),
                },
            )
            .unwrap();
        kernel
            .set_stock(
                &owner,
                SkuKey::new("t_alpha", pid, Some("v_std".to_string()), "wh_primary"),
                100,
            )
            .unwrap();
    }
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
async fn passes_43_45_product_bundles_order_notes_and_snapshot_v4() {
    let (kernel, _owner) = seed_store();
    let app = build_router(kernel.clone());

    // 1. Pass 43: Create a 2-component Product Bundle and expand it into buyer_1's cart (qty=2).
    let (st_bnd, bnd) = send_json(
        &app,
        "POST",
        "/api/v1/stores/alpha/bundles",
        "tok_owner",
        Some(serde_json::json!({
            "sku": "KIT-PRO",
            "title": "Desk Starter Kit",
            "description": "1x Hub + 2x Cables",
            "bundle_price_minor": 6_500,
            "components": [
                { "product_id": "prod_hub", "variant_id": "v_std", "quantity": 1 },
                { "product_id": "prod_cable", "variant_id": "v_std", "quantity": 2 }
            ]
        })),
    )
    .await;
    assert_eq!(st_bnd, StatusCode::CREATED);
    let bundle_id = bnd["bundle_id"].as_str().unwrap().to_string();

    let (st_add, cart) = send_json(
        &app,
        "POST",
        &format!("/api/v1/stores/alpha/bundles/{bundle_id}/add-to-cart"),
        "tok_buyer1",
        Some(serde_json::json!({ "quantity": 2 })),
    )
    .await;
    assert_eq!(st_add, StatusCode::OK);
    let items = cart["items"].as_array().unwrap();
    assert_eq!(items.len(), 2);
    let hub_qty = items
        .iter()
        .find(|i| i["product_id"] == "prod_hub")
        .unwrap()["quantity"]
        .as_i64()
        .unwrap();
    let cable_qty = items
        .iter()
        .find(|i| i["product_id"] == "prod_cable")
        .unwrap()["quantity"]
        .as_i64()
        .unwrap();
    assert_eq!(hub_qty, 2);
    assert_eq!(cable_qty, 4);

    // 2. Pass 44: Checkout -> append 1 internal-only note + 1 customer-visible note.
    let out = kernel
        .checkout(
            "t_alpha",
            "user:buyer_1",
            Some("buyer_1".to_string()),
            None,
            CheckoutInput {
                idempotency_key: "p44_notes_ord".to_string(),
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
                    line1: "1 Kit Way".to_string(),
                }),
                payment_rail: PaymentRail::Stripe,
                payment_intent_id: None,
                simulate_payment_timeout: false,
                sales_channel: SalesChannel::DirectStorefront,
            },
        )
        .await
        .unwrap();
    let order_id = out.order.order_id;
    let notes_uri = format!("/api/v1/stores/alpha/orders/{order_id}/notes");

    let (st_n1, _) = send_json(
        &app,
        "POST",
        &notes_uri,
        "tok_owner",
        Some(serde_json::json!({ "body": "VIP manual fraud check passed", "internal_only": true })),
    )
    .await;
    assert_eq!(st_n1, StatusCode::CREATED);

    let (st_n2, _) = send_json(
        &app,
        "POST",
        &notes_uri,
        "tok_owner",
        Some(
            serde_json::json!({ "body": "Gift wrap included per request", "internal_only": false }),
        ),
    )
    .await;
    assert_eq!(st_n2, StatusCode::CREATED);

    // Staff sees both notes (2); owner buyer_1 sees ONLY customer-visible note (1); buyer_2 gets 403!
    let (st_staff, staff_notes) = send_json(&app, "GET", &notes_uri, "tok_owner", None).await;
    assert_eq!(st_staff, StatusCode::OK);
    assert_eq!(staff_notes.as_array().unwrap().len(), 2);

    let (st_b1, b1_notes) = send_json(&app, "GET", &notes_uri, "tok_buyer1", None).await;
    assert_eq!(st_b1, StatusCode::OK);
    assert_eq!(b1_notes.as_array().unwrap().len(), 1);
    assert_eq!(b1_notes[0]["internal_only"], false);

    let (st_b2, _) = send_json(&app, "GET", &notes_uri, "tok_buyer2", None).await;
    assert_eq!(st_b2, StatusCode::FORBIDDEN);

    // 3. Pass 45: Snapshot v4 persists product_bundles & order_notes across restart.
    let snap = kernel.export_snapshot().unwrap();
    let restored = build_kernel_with_snapshot_store(CheckoutAdmissionConfig::default(), None);
    let rep = restored.restore_snapshot(&snap).unwrap();
    assert_eq!(rep.product_bundles_restored, 1);
    assert_eq!(rep.order_notes_restored, 2);

    // Verify unused import check stays clean by exercising AddCartItemInput type.
    let _ = AddCartItemInput {
        product_id: "prod_hub".to_string(),
        variant_id: None,
        quantity: 1,
        storefront_id: "web".to_string(),
        market: "US".to_string(),
        currency: None,
        expected_version: None,
    };
}
