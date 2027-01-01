// [LAYER: UI]
//! Zenith Passes 22–24 Verification Suite:
//! - Pass 22: Snapshot v3 preserving unacked signed `outbox_events` and `gift_cards` across restart
//! - Pass 23: SHA-256 Gift Card Issuance, Lookup, Partial Redemption into Store Credit & Disable
//! - Pass 24: Origin Security Headers & `X-Request-Id` Correlation Middleware.

use axum::body::Body;
use axum::http::{header, Method, Request, StatusCode};
use chrono::Utc;
use tower::ServiceExt;
use uuid::Uuid;

use meow96::build_kernel;
use meow96::core::{AddCartItemInput, CheckoutInput, CreateTenantInput};
use meow96::domain::catalog::Product;
use meow96::domain::checkout::CheckoutAdmissionConfig;
use meow96::domain::error::CommerceError;
use meow96::domain::fulfillment::GiftCardStatus;
use meow96::domain::money::{CurrencyCode, TaxClass};
use meow96::domain::payment::PaymentRail;
use meow96::domain::tenant::{Principal, TenantRole};
use meow96::infrastructure::FileSnapshotStore;
use meow96::ui::build_router;

#[tokio::test]
async fn passes_22_24_snapshot_v3_gift_cards_and_origin_security_middleware() {
    let kernel = build_kernel(CheckoutAdmissionConfig::default());
    kernel
        .create_tenant(CreateTenantInput {
            tenant_id: "ten_p22".to_string(),
            slug: "p22".to_string(),
            display_name: "Pass 22 Store".to_string(),
            default_currency: "USD".to_string(),
            default_tax_bps: 0,
            tax_rules: Vec::new(),
            shipping_taxable: false,
            platform_fee_bps: 250,
            webhook_secret: Some("whsec_p22".to_string()),
            quota: None,
        })
        .unwrap();
    let owner = Principal {
        tenant_id: "ten_p22".to_string(),
        user_id: "owner_p22".to_string(),
        email: Some("owner@p22.dev".to_string()),
        role: TenantRole::TenantOwner,
        segment: None,
    };
    kernel
        .upsert_product(
            &owner,
            Product {
                product_id: "prod_pass".to_string(),
                tenant_id: "ten_p22".to_string(),
                sku: "PASS-01".to_string(),
                title: "VIP Digital Pass".to_string(),
                description: "Digital pass".to_string(),
                active: true,
                is_digital: true,
                track_inventory: false,
                tax_class: TaxClass::Standard,
                base_price_minor: 2_500,
                currency: CurrencyCode::usd(),
                variants: Vec::new(),
                price_books: Vec::new(),
                version: 1,
                updated_at: Utc::now(),
            },
        )
        .unwrap();

    // Pass 23: Issue SHA-256 gift card ($50) -> plaintext never stored -> partial redeem ($20) -> over-redeem blocked -> disable!
    let issued = kernel
        .issue_gift_card(
            &owner,
            "ten_p22",
            CurrencyCode::usd(),
            5_000,
            Some("giftee@p22.dev".to_string()),
            None,
        )
        .unwrap();
    assert!(issued.plaintext_code.starts_with("MEOW-"));
    assert_ne!(issued.card.code_hash, issued.plaintext_code);

    let looked = kernel
        .lookup_gift_card("ten_p22", &issued.plaintext_code)
        .unwrap();
    assert_eq!(looked.balance_minor, 5_000);

    let after_partial = kernel
        .redeem_gift_card(
            "ten_p22",
            "user:giftee",
            &issued.plaintext_code,
            Some(2_000),
        )
        .unwrap();
    assert_eq!(after_partial.balance_minor, 3_000);
    assert_eq!(
        kernel.get_store_credit_balance("ten_p22", "user:giftee", &CurrencyCode::usd()),
        2_000
    );
    assert!(matches!(
        kernel.redeem_gift_card(
            "ten_p22",
            "user:giftee",
            &issued.plaintext_code,
            Some(4_000)
        ),
        Err(CommerceError::Conflict(_))
    ));

    // Place a digital order so an unacked signed outbox event exists before snapshotting!
    kernel
        .add_cart_item(
            "ten_p22",
            "user:giftee",
            false,
            None,
            AddCartItemInput {
                product_id: "prod_pass".to_string(),
                variant_id: None,
                quantity: 1,
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                currency: Some("USD".to_string()),
                expected_version: None,
            },
        )
        .unwrap();
    let _ord = kernel
        .checkout(
            "ten_p22",
            "user:giftee",
            Some("giftee".to_string()),
            None,
            CheckoutInput {
                idempotency_key: "p22_ord_1".to_string(),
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

    // Pass 22: Snapshot v3 preserves BOTH unacked signed outbox events and gift cards!
    let snap_path = std::env::temp_dir().join(format!("meow96_v3_{}.json", Uuid::new_v4()));
    let store = FileSnapshotStore::new(&snap_path);
    let _ = kernel.persist_snapshot_to(&store).unwrap();

    let fresh = build_kernel(CheckoutAdmissionConfig::default());
    let rep = fresh.load_snapshot_from(&store).unwrap().unwrap();
    assert_eq!(rep.schema_version, 4);
    assert_eq!(rep.outbox_events_restored, 1);
    assert_eq!(rep.gift_cards_restored, 1);
    assert_eq!(
        fresh
            .lookup_gift_card("ten_p22", &issued.plaintext_code)
            .unwrap()
            .balance_minor,
        3_000
    );
    assert_eq!(
        fresh
            .list_outbox_events(&owner, "ten_p22", true, 20)
            .unwrap()
            .len(),
        1
    );
    let disabled = fresh
        .disable_gift_card(&owner, "ten_p22", &issued.card.card_id)
        .unwrap();
    assert_eq!(disabled.status, GiftCardStatus::Disabled);
    assert!(fresh.verify_ledger_chain(&owner, "ten_p22").unwrap().valid);
    let _ = std::fs::remove_file(&snap_path);

    // Pass 24: Origin security headers & X-Request-Id correlation middleware on every HTTP response!
    let app = build_router(fresh);
    let resp = app
        .clone()
        .oneshot(
            Request::builder()
                .method(Method::GET)
                .uri("/healthz")
                .header("x-request-id", "req-trace-96")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    assert_eq!(resp.headers().get("x-request-id").unwrap(), "req-trace-96");
    assert_eq!(
        resp.headers().get(header::X_CONTENT_TYPE_OPTIONS).unwrap(),
        "nosniff"
    );
    assert_eq!(resp.headers().get(header::X_FRAME_OPTIONS).unwrap(), "DENY");
    assert_eq!(
        resp.headers().get(header::REFERRER_POLICY).unwrap(),
        "strict-origin-when-cross-origin"
    );
}
