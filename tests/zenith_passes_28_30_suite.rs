// [LAYER: UI]
//! Passes 28-30 End-to-End Verification Suite:
//! - Pass 28 (CAP-31): Zero-Truncation Snapshot v4 (>500 Orders) & Per-Customer Promo Anti-Abuse Durability
//! - Pass 30 (CAP-33): Itemized Tax-Compliant Order Receipts (SHA-256) & Outbox Nack/DLQ/Replay Lifecycle

use axum::body::Body;
use axum::http::{header, Request, StatusCode};
use http_body_util::BodyExt;
use tower::ServiceExt;

use meow96::core::{
    AddCartItemInput, CheckoutInput, CommerceKernel, CreateTenantInput, SplitTenderOptions,
};
use meow96::domain::catalog::{Product, ProductVariant};
use meow96::domain::checkout::CheckoutAdmissionConfig;
use meow96::domain::fulfillment::MAX_OUTBOX_DELIVERY_ATTEMPTS;
use meow96::domain::inventory::SkuKey;
use meow96::domain::money::{CurrencyCode, SalesChannel, TaxClass, TaxRule};
use meow96::domain::order::ShippingAddress;
use meow96::domain::payment::PaymentRail;
use meow96::domain::promotion::{Promotion, PromotionRule};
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
        email: Some("alice@gmail.com".to_string()),
        role: TenantRole::Customer,
        segment: None,
    };
    let buyer2 = Principal {
        tenant_id: "t_alpha".to_string(),
        user_id: "buyer_2".to_string(),
        email: Some("bob@alpha.dev".to_string()),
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
            display_name: "Alpha Commerce Co".to_string(),
            default_currency: "USD".to_string(),
            default_tax_bps: 800,
            tax_rules: vec![TaxRule {
                country: "US".to_string(),
                region: Some("CA".to_string()),
                tax_class: TaxClass::Standard,
                rate_bps: 1_000,
                tax_shipping: false,
            }],
            shipping_taxable: false,
            platform_fee_bps: 250,
            webhook_secret: Some("whsec_alpha_p28".to_string()),
            quota: None,
        })
        .unwrap();

    let prod = Product {
        product_id: "prod_widget".to_string(),
        tenant_id: "t_alpha".to_string(),
        sku: "WID-001".to_string(),
        title: "Zenith Widget".to_string(),
        description: "Multi-tenant commerce hardware".to_string(),
        active: true,
        is_digital: false,
        track_inventory: true,
        tax_class: TaxClass::Standard,
        base_price_minor: 5_000,
        currency: CurrencyCode::usd(),
        variants: vec![ProductVariant {
            variant_id: "v_std".to_string(),
            sku: "WID-001-STD".to_string(),
            label: "Standard".to_string(),
            price_minor: 5_000,
            min_qty: 1,
            max_qty: Some(99),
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
                "prod_widget",
                Some("v_std".to_string()),
                "wh_primary",
            ),
            1_000,
        )
        .unwrap();
    (kernel, owner)
}

fn ca_shipping() -> Option<ShippingAddress> {
    Some(ShippingAddress {
        country: "US".to_string(),
        region: Some("CA".to_string()),
        postal_code: Some("94107".to_string()),
        city: Some("San Francisco".to_string()),
        line1: "100 Zenith Way".to_string(),
    })
}

async fn send_json(
    app: &axum::Router,
    method: &str,
    uri: &str,
    token: Option<&str>,
    body: Option<serde_json::Value>,
) -> (StatusCode, serde_json::Value) {
    let mut builder = Request::builder().method(method).uri(uri);
    if let Some(t) = token {
        builder = builder.header(header::AUTHORIZATION, format!("Bearer {t}"));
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
    let json = serde_json::from_slice(&bytes).unwrap_or_else(|_| serde_json::json!({}));
    (status, json)
}

#[tokio::test]
async fn pass28_snapshot_v4_zero_truncation_and_promo_customer_anti_abuse_durability() {
    let (kernel, owner) = seed_store();

    // Create a single-use-per-customer promo code.
    kernel
        .upsert_promotion(
            &owner,
            Promotion {
                code: "ONCE10".to_string(),
                tenant_id: "t_alpha".to_string(),
                currency: CurrencyCode::usd(),
                rule: PromotionRule::PercentOff { bps: 1_000 },
                min_subtotal_minor: 1_000,
                max_discount_minor: None,
                stackable: false,
                active: true,
                max_uses_total: Some(100),
                max_uses_per_customer: Some(1),
                used_count: 0,
                starts_at: None,
                expires_at: None,
            },
        )
        .unwrap();

    // Buyer 1 redeems ONCE10 with alice@gmail.com.
    kernel
        .add_cart_item(
            "t_alpha",
            "user:buyer_1",
            false,
            None,
            AddCartItemInput {
                product_id: "prod_widget".to_string(),
                variant_id: Some("v_std".to_string()),
                quantity: 1,
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                currency: Some("USD".to_string()),
                expected_version: None,
            },
        )
        .unwrap();
    let out1 = kernel
        .checkout(
            "t_alpha",
            "user:buyer_1",
            Some("buyer_1".to_string()),
            None,
            CheckoutInput {
                idempotency_key: "p28_order_0".to_string(),
                warehouse_id: "wh_primary".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: Some("alice@gmail.com".to_string()),
                promo_codes: vec!["ONCE10".to_string()],
                shipping_minor: 0,
                shipping_address: ca_shipping(),
                payment_rail: PaymentRail::Stripe,
                payment_intent_id: None,
                simulate_payment_timeout: false,
                sales_channel: SalesChannel::DirectStorefront,
            },
        )
        .await
        .unwrap();
    assert_eq!(out1.order.discount_minor, 500);

    // Execute 505 additional real checkouts (>500 cap) to prove zero silent truncation in Snapshot v4.
    for i in 1..=505 {
        kernel
            .add_cart_item(
                "t_alpha",
                "user:buyer_2",
                false,
                None,
                AddCartItemInput {
                    product_id: "prod_widget".to_string(),
                    variant_id: Some("v_std".to_string()),
                    quantity: 1,
                    storefront_id: "web".to_string(),
                    market: "US".to_string(),
                    currency: Some("USD".to_string()),
                    expected_version: None,
                },
            )
            .unwrap();
        kernel
            .checkout(
                "t_alpha",
                "user:buyer_2",
                Some("buyer_2".to_string()),
                None,
                CheckoutInput {
                    idempotency_key: format!("idem_bulk_{i:04}"),
                    warehouse_id: "wh_primary".to_string(),
                    storefront_id: "web".to_string(),
                    market: "US".to_string(),
                    customer_email: Some("bob@alpha.dev".to_string()),
                    promo_codes: vec![],
                    shipping_minor: 0,
                    shipping_address: ca_shipping(),
                    payment_rail: PaymentRail::Stripe,
                    payment_intent_id: None,
                    simulate_payment_timeout: false,
                    sales_channel: SalesChannel::DirectStorefront,
                },
            )
            .await
            .unwrap();
    }

    let snap = kernel.export_snapshot().unwrap();
    assert_eq!(snap.schema_version, 4);

    // Restore into a completely fresh kernel instance.
    let restored = build_kernel_with_snapshot_store(CheckoutAdmissionConfig::default(), None);
    let report = restored.restore_snapshot(&snap).unwrap();
    assert_eq!(report.schema_version, 4);
    assert_eq!(
        report.orders_restored, 506,
        "all 506 orders (>500) must survive Snapshot v4 without silent truncation"
    );
    assert_eq!(
        report.outbox_events_restored, 506,
        "all 506 outbox events (>500) must survive Snapshot v4 without silent truncation"
    );
    assert_eq!(
        report.promo_customer_uses_restored, 1,
        "per-customer promo redemption anti-abuse state must survive Snapshot v4"
    );

    // Attempting to reuse ONCE10 with Gmail dot/plus alias after restore MUST be rejected!
    restored
        .add_cart_item(
            "t_alpha",
            "user:buyer_1",
            false,
            None,
            AddCartItemInput {
                product_id: "prod_widget".to_string(),
                variant_id: Some("v_std".to_string()),
                quantity: 1,
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                currency: Some("USD".to_string()),
                expected_version: None,
            },
        )
        .unwrap();
    let replay_promo = restored
        .checkout(
            "t_alpha",
            "user:buyer_1",
            Some("buyer_1".to_string()),
            None,
            CheckoutInput {
                idempotency_key: "p28_order_abuse_after_restart".to_string(),
                warehouse_id: "wh_primary".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: Some("a.l.i.c.e+promo2@gmail.com".to_string()),
                promo_codes: vec!["ONCE10".to_string()],
                shipping_minor: 0,
                shipping_address: ca_shipping(),
                payment_rail: PaymentRail::Stripe,
                payment_intent_id: None,
                simulate_payment_timeout: false,
                sales_channel: SalesChannel::DirectStorefront,
            },
        )
        .await;
    assert!(
        replay_promo.is_err(),
        "aliased email must not bypass max_uses_per_customer after snapshot restore"
    );
}

#[tokio::test]
async fn pass30_order_receipt_zero_trust_and_outbox_nack_dlq_replay() {
    let (kernel, owner) = seed_store();
    // Issue $20 store credit to buyer_1 for split-tender checkout receipt verification.
    kernel
        .issue_store_credit(
            &owner,
            "t_alpha",
            "user:buyer_1",
            CurrencyCode::usd(),
            2_000,
            "welcome_credit",
        )
        .unwrap();
    kernel
        .add_cart_item(
            "t_alpha",
            "user:buyer_1",
            false,
            None,
            AddCartItemInput {
                product_id: "prod_widget".to_string(),
                variant_id: Some("v_std".to_string()),
                quantity: 2,
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                currency: Some("USD".to_string()),
                expected_version: None,
            },
        )
        .unwrap();
    let out = kernel
        .checkout_with_split_tender(
            "t_alpha",
            "user:buyer_1",
            Some("buyer_1".to_string()),
            None,
            CheckoutInput {
                idempotency_key: "p30_receipt_ord".to_string(),
                warehouse_id: "wh_primary".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: Some("alice@gmail.com".to_string()),
                promo_codes: vec![],
                shipping_minor: 500,
                shipping_address: ca_shipping(),
                payment_rail: PaymentRail::Stripe,
                payment_intent_id: None,
                simulate_payment_timeout: false,
                sales_channel: SalesChannel::DirectStorefront,
            },
            SplitTenderOptions {
                apply_store_credit: true,
                max_store_credit_minor: None,
            },
        )
        .await
        .unwrap();
    let order_id = out.order.order_id.clone();
    let app = build_router(kernel);

    // 1. Receipt zero-trust: anonymous -> 401, buyer_2 -> 403, buyer_1 & owner -> 200.
    let receipt_uri = format!("/api/v1/stores/alpha/orders/{order_id}/receipt");
    let (st_anon, _) = send_json(&app, "GET", &receipt_uri, None, None).await;
    assert_eq!(st_anon, StatusCode::UNAUTHORIZED);
    let (st_b2, _) = send_json(&app, "GET", &receipt_uri, Some("tok_buyer2"), None).await;
    assert_eq!(st_b2, StatusCode::FORBIDDEN);
    let (st_b1, rcpt) = send_json(&app, "GET", &receipt_uri, Some("tok_buyer1"), None).await;
    assert_eq!(st_b1, StatusCode::OK);
    assert_eq!(rcpt["merchant_name"], "Alpha Commerce Co");
    assert_eq!(rcpt["subtotal_minor"], 10_000);
    assert_eq!(rcpt["tax_minor"], 1_000);
    assert_eq!(rcpt["shipping_minor"], 500);
    assert_eq!(rcpt["total_minor"], 11_500);
    assert_eq!(rcpt["store_credit_applied_minor"], 2_000);
    assert_eq!(rcpt["external_gateway_minor"], 9_500);
    assert_eq!(rcpt["net_paid_minor"], 11_500);
    assert_eq!(rcpt["tax_breakdown"].as_array().unwrap().len(), 1);
    assert_eq!(rcpt["receipt_sha256"].as_str().unwrap().len(), 64);

    // 2. Outbox Nack -> Automatic DLQ at MAX_OUTBOX_DELIVERY_ATTEMPTS -> Replay -> Ack -> Conflict on Nack.
    let (st_ev, ev_list) = send_json(
        &app,
        "GET",
        "/api/v1/stores/alpha/events?only_unacked=true",
        Some("tok_owner"),
        None,
    )
    .await;
    assert_eq!(st_ev, StatusCode::OK);
    let event_id = ev_list.as_array().unwrap()[0]["event_id"]
        .as_str()
        .unwrap()
        .to_string();

    for attempt in 1..=MAX_OUTBOX_DELIVERY_ATTEMPTS {
        let (st_nack, ev) = send_json(
            &app,
            "POST",
            &format!("/api/v1/stores/alpha/events/{event_id}/nack"),
            Some("tok_owner"),
            Some(
                serde_json::json!({ "error_message": format!("downstream 503 attempt {attempt}") }),
            ),
        )
        .await;
        assert_eq!(st_nack, StatusCode::OK);
        assert_eq!(ev["delivery_attempts"], attempt);
        assert_eq!(ev["dead_lettered"], attempt >= MAX_OUTBOX_DELIVERY_ATTEMPTS);
    }

    // Replay resets DLQ state and delivery_attempts back to 0.
    let (st_rep, rep_ev) = send_json(
        &app,
        "POST",
        &format!("/api/v1/stores/alpha/events/{event_id}/replay"),
        Some("tok_owner"),
        None,
    )
    .await;
    assert_eq!(st_rep, StatusCode::OK);
    assert_eq!(rep_ev["dead_lettered"], false);
    assert_eq!(rep_ev["delivery_attempts"], 0);
    assert!(rep_ev["last_error"].is_null());

    // Ack succeeds, and nacking an already-acked event returns 409 Conflict.
    let (st_ack, ack_ev) = send_json(
        &app,
        "POST",
        &format!("/api/v1/stores/alpha/events/{event_id}/ack"),
        Some("tok_owner"),
        None,
    )
    .await;
    assert_eq!(st_ack, StatusCode::OK);
    assert_eq!(ack_ev["acked"], true);

    let (st_nack_after, _) = send_json(
        &app,
        "POST",
        &format!("/api/v1/stores/alpha/events/{event_id}/nack"),
        Some("tok_owner"),
        Some(serde_json::json!({ "error_message": "too late" })),
    )
    .await;
    assert_eq!(st_nack_after, StatusCode::CONFLICT);
}
