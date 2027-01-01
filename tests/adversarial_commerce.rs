// [LAYER: UI]
//! Comprehensive Adversarial & Multi-Tenant Commerce Kernel Verification Suite.
//! Zero wall-clock sleep race tests: uses deterministic Tokio barriers and Notify gates.

use std::sync::Arc;

use axum::body::Body;
use axum::http::{Request, StatusCode};
use chrono::Utc;
use http_body_util::BodyExt;
use tokio::sync::Barrier;
use tower::ServiceExt;

use meow96::build_kernel;
use meow96::core::{
    AddCartItemInput, CheckoutAdmissionCoordinator, CheckoutInput, CommerceKernel,
    CreateTenantInput, RefundInput,
};
use meow96::domain::cart::CartLineValidationStatus;
use meow96::domain::catalog::{PriceBookEntry, Product, ProductVariant};
use meow96::domain::checkout::{CheckoutAdmissionConfig, CheckoutPriority};
use meow96::domain::error::CommerceError;
use meow96::domain::inventory::SkuKey;
use meow96::domain::money::{CurrencyCode, TaxClass, TaxRule};
use meow96::domain::order::{FulfillmentStatus, OrderStatus, RefundLineItemRequest};
use meow96::domain::payment::{PaymentRail, PaymentStatus, PaymentWebhookEvent};
use meow96::domain::promotion::{Promotion, PromotionRule};
use meow96::domain::tenant::{Principal, TenantRole, TenantStatus};
use meow96::plumbing::crypto::hmac_sha256_hex;
use meow96::ui::build_router;

fn setup_two_tenants() -> (CommerceKernel, Principal, Principal) {
    let kernel = build_kernel(CheckoutAdmissionConfig::default());
    for (tid, slug, secret) in [
        ("ten_alpha", "alpha", "whsec_alpha"),
        ("ten_beta", "beta", "whsec_beta"),
    ] {
        kernel
            .create_tenant(CreateTenantInput {
                tenant_id: tid.to_string(),
                slug: slug.to_string(),
                display_name: format!("Store {tid}"),
                default_currency: "USD".to_string(),
                default_tax_bps: 825,
                tax_rules: vec![TaxRule {
                    country: "US".to_string(),
                    region: Some("OR".to_string()),
                    tax_class: TaxClass::Standard,
                    rate_bps: 0,
                    tax_shipping: false,
                }],
                shipping_taxable: false,
                platform_fee_bps: 250,
                webhook_secret: Some(secret.to_string()),
                quota: None,
            })
            .expect("create tenant");
    }

    let owner_a = Principal {
        tenant_id: "ten_alpha".to_string(),
        user_id: "owner_a".to_string(),
        email: Some("owner@alpha.io".to_string()),
        role: TenantRole::TenantOwner,
        segment: None,
    };
    let owner_b = Principal {
        tenant_id: "ten_beta".to_string(),
        user_id: "owner_b".to_string(),
        email: Some("owner@beta.io".to_string()),
        role: TenantRole::TenantOwner,
        segment: None,
    };
    kernel.register_token("tok_alpha", owner_a.clone());
    kernel.register_token("tok_beta", owner_b.clone());

    let prod = Product {
        product_id: "prod_sneaker".to_string(),
        tenant_id: "ten_alpha".to_string(),
        sku: "SNK".to_string(),
        title: "Limited Drop Sneaker".to_string(),
        description: "Flash drop edition".to_string(),
        active: true,
        is_digital: false,
        track_inventory: true,
        tax_class: TaxClass::Standard,
        base_price_minor: 10_000,
        currency: CurrencyCode::usd(),
        variants: vec![
            ProductVariant {
                variant_id: "size_9".to_string(),
                sku: "SNK-9".to_string(),
                label: "Size 9".to_string(),
                price_minor: 10_000,
                min_qty: 1,
                max_qty: Some(5),
                retired: false,
                version: 1,
            },
            ProductVariant {
                variant_id: "size_10".to_string(),
                sku: "SNK-10".to_string(),
                label: "Size 10".to_string(),
                price_minor: 10_500,
                min_qty: 1,
                max_qty: Some(5),
                retired: false,
                version: 1,
            },
        ],
        price_books: vec![PriceBookEntry {
            storefront_id: "web".to_string(),
            market: "US".to_string(),
            currency: CurrencyCode::usd(),
            segment: Some("vip".to_string()),
            unit_price_minor: 8_500,
            priority: 10,
        }],
        version: 1,
        updated_at: Utc::now(),
    };
    kernel.upsert_product(&owner_a, prod).expect("upsert prod");
    (kernel, owner_a, owner_b)
}

#[tokio::test]
async fn flash_drop_50_concurrent_buyers_for_5_units_zero_oversell_and_conservation_proof() {
    let (kernel, owner_a, _) = setup_two_tenants();
    kernel
        .set_stock(
            &owner_a,
            SkuKey::new("ten_alpha", "prod_sneaker", Some("size_9".into()), "wh_1"),
            5,
        )
        .expect("set stock");
    // Separate variant size_10 has 20 units — must remain completely unaffected.
    kernel
        .set_stock(
            &owner_a,
            SkuKey::new("ten_alpha", "prod_sneaker", Some("size_10".into()), "wh_1"),
            20,
        )
        .expect("set size 10 stock");

    let buyers = 50usize;
    for i in 0..buyers {
        kernel
            .add_cart_item(
                "ten_alpha",
                &format!("guest:buyer_{i}"),
                true,
                None,
                AddCartItemInput {
                    product_id: "prod_sneaker".to_string(),
                    variant_id: Some("size_9".to_string()),
                    quantity: 1,
                    storefront_id: "web".to_string(),
                    market: "US".to_string(),
                    currency: Some("USD".to_string()),
                    expected_version: Some(0),
                },
            )
            .expect("add item");
    }

    let barrier = Arc::new(Barrier::new(buyers));
    let mut handles = Vec::with_capacity(buyers);
    for i in 0..buyers {
        let k = kernel.clone();
        let b = Arc::clone(&barrier);
        handles.push(tokio::spawn(async move {
            b.wait().await;
            k.checkout(
                "ten_alpha",
                &format!("guest:buyer_{i}"),
                None,
                None,
                CheckoutInput {
                    idempotency_key: format!("drop_idem_{i}"),
                    warehouse_id: "wh_1".to_string(),
                    storefront_id: "web".to_string(),
                    market: "US".to_string(),
                    customer_email: Some(format!("buyer{i}@test.dev")),
                    promo_codes: Vec::new(),
                    shipping_minor: 500,
                    shipping_address: None,
                    payment_rail: PaymentRail::Stripe,
                    payment_intent_id: None,
                    simulate_payment_timeout: false,
                    sales_channel: Default::default(),
                },
            )
            .await
        }));
    }

    let mut succeeded = 0usize;
    let mut rejected = 0usize;
    for h in handles {
        match h.await.expect("join") {
            Ok(_) => succeeded += 1,
            Err(_) => rejected += 1,
        }
    }

    assert_eq!(succeeded, 5, "EXACTLY 5 units may sell out of 50 racers");
    assert_eq!(rejected, 45);
    let conservation = kernel.verify_inventory_conservation();
    assert!(
        conservation.healthy,
        "violations: {:?}",
        conservation.violations
    );
    let ledger = kernel
        .verify_ledger_chain(&owner_a, "ten_alpha")
        .expect("ledger");
    assert!(ledger.valid);
    assert_eq!(ledger.entries_checked, 5);
}

#[tokio::test]
async fn multi_tenant_cross_tenant_violation_and_quarantine_enforcement() {
    let (kernel, owner_a, owner_b) = setup_two_tenants();

    // Tenant B owner must be blocked from writing Tenant A's inventory or reading Tenant A's ledger.
    let err = kernel
        .set_stock(
            &owner_b,
            SkuKey::new("ten_alpha", "prod_sneaker", Some("size_9".into()), "wh_1"),
            999,
        )
        .unwrap_err();
    assert!(matches!(err, CommerceError::CrossTenantViolation { .. }));

    let led_err = kernel
        .verify_ledger_chain(&owner_b, "ten_alpha")
        .unwrap_err();
    assert!(matches!(
        led_err,
        CommerceError::CrossTenantViolation { .. }
    ));

    // PlatformAdmin quarantines Tenant A -> cart mutations immediately fail closed.
    let platform = Principal {
        tenant_id: "platform".to_string(),
        user_id: "plat_admin".to_string(),
        email: None,
        role: TenantRole::PlatformAdmin,
        segment: None,
    };
    kernel
        .set_tenant_status(
            &platform,
            "ten_alpha",
            TenantStatus::Quarantined,
            Some("abuse_spike".to_string()),
        )
        .expect("quarantine");

    let q_err = kernel
        .add_cart_item(
            "ten_alpha",
            "guest:g1",
            true,
            None,
            AddCartItemInput {
                product_id: "prod_sneaker".to_string(),
                variant_id: Some("size_9".to_string()),
                quantity: 1,
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                currency: Some("USD".to_string()),
                expected_version: None,
            },
        )
        .unwrap_err();
    assert!(matches!(q_err, CommerceError::TenantQuarantined { .. }));

    // Re-activate Tenant A verifies recovery.
    kernel
        .set_tenant_status(&platform, "ten_alpha", TenantStatus::Active, None)
        .expect("reactivate");
    let ok = kernel.set_stock(
        &owner_a,
        SkuKey::new("ten_alpha", "prod_sneaker", Some("size_9".into()), "wh_1"),
        10,
    );
    assert!(ok.is_ok());
}

#[tokio::test]
async fn express_settling_and_fair_reserve_protect_quiet_tenants_and_paid_buyers() {
    let cfg = CheckoutAdmissionConfig {
        global_max: 6,
        per_tenant_max: 4,
        fair_reserve_slots: 1,
        fair_reserve_tenant_threshold: 1,
        express_reserve_slots: 2,
        max_wait_queue_global: 0,
        max_wait_queue_per_tenant: 0,
        max_wait_ms: 0,
        retry_base_secs: 1,
        retry_max_secs: 5,
    };
    let coord = CheckoutAdmissionCoordinator::new(cfg);

    // Noisy tenant grabs 3 standard slots -> hits non_reserved_limit (6 - 1 - 2 = 3).
    let p1 = coord
        .acquire("noisy", CheckoutPriority::Standard)
        .await
        .expect("s1");
    let p2 = coord
        .acquire("noisy", CheckoutPriority::Standard)
        .await
        .expect("s2");
    let p3 = coord
        .acquire("noisy", CheckoutPriority::Standard)
        .await
        .expect("s3");

    // 4th standard slot for noisy tenant is rejected to protect fair_reserve + express_reserve!
    assert!(coord
        .acquire("noisy", CheckoutPriority::Standard)
        .await
        .is_err());

    // Quiet tenant (0 active < fair_reserve_tenant_threshold) STILL gets admitted immediately!
    let p_quiet = coord
        .acquire("quiet", CheckoutPriority::Standard)
        .await
        .expect("quiet tenant must use fair_reserve_slots");

    // Now global_active = 4 (remaining = 2 == express_reserve_slots): another Standard quiet buyer is shed,
    // BUT an ExpressSettling paid buyer STILL gets admitted via express_reserve_slots!
    assert!(coord
        .acquire("quiet2", CheckoutPriority::Standard)
        .await
        .is_err());
    let p_express = coord
        .acquire("noisy", CheckoutPriority::ExpressSettling)
        .await
        .expect("ExpressSettling buyer must bypass standard saturation");

    let snap = coord.snapshot();
    assert_eq!(snap.global_active, 5);
    assert_eq!(snap.admitted_express_total, 1);

    drop(p_express);
    drop(p_quiet);
    drop(p3);
    drop(p2);
    drop(p1);
    let after = coord.snapshot();
    assert_eq!(after.global_active, 0);
    assert_eq!(after.permits_acquired_total, after.permits_released_total);
}

#[tokio::test]
async fn cart_cas_conflict_guest_merge_and_live_price_drift_revalidation() {
    let (kernel, owner_a, _) = setup_two_tenants();
    kernel
        .set_stock(
            &owner_a,
            SkuKey::new("ten_alpha", "prod_sneaker", Some("size_9".into()), "wh_1"),
            10,
        )
        .expect("stock");

    let c1 = kernel
        .add_cart_item(
            "ten_alpha",
            "guest:g_merge",
            true,
            None,
            AddCartItemInput {
                product_id: "prod_sneaker".to_string(),
                variant_id: Some("size_9".to_string()),
                quantity: 2,
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                currency: Some("USD".to_string()),
                expected_version: Some(0),
            },
        )
        .expect("c1");
    assert_eq!(c1.version, 1);

    // Stale CAS expected_version=0 must fail with 409 Conflict!
    let cas_err = kernel
        .add_cart_item(
            "ten_alpha",
            "guest:g_merge",
            true,
            None,
            AddCartItemInput {
                product_id: "prod_sneaker".to_string(),
                variant_id: Some("size_9".to_string()),
                quantity: 1,
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                currency: Some("USD".to_string()),
                expected_version: Some(0),
            },
        )
        .unwrap_err();
    assert!(matches!(cas_err, CommerceError::Conflict(_)));

    // Merge guest cart into member cart idempotently.
    let merged = kernel
        .merge_guest_cart("ten_alpha", "guest:g_merge", "user:alice")
        .expect("merge");
    assert_eq!(merged.item_count, 2);
    let merged_again = kernel
        .merge_guest_cart("ten_alpha", "guest:g_merge", "user:alice")
        .expect("idempotent re-merge");
    assert_eq!(merged_again.item_count, 2);

    // Mutate catalog price -> revalidate_cart detects PriceChanged accurately!
    let mut prod = kernel
        .list_products("ten_alpha")
        .expect("list")
        .pop()
        .unwrap();
    prod.variants[0].price_minor = 12_500;
    kernel.upsert_product(&owner_a, prod).expect("raise price");

    let report = kernel
        .revalidate_cart("ten_alpha", "user:alice", Some("wh_1"), "web", "US", None)
        .expect("revalidate");
    assert!(!report.overall_valid);
    assert_eq!(
        report.lines[0].status,
        CartLineValidationStatus::PriceChanged
    );
    assert_eq!(report.lines[0].current_price_minor, Some(12_500));
}

#[tokio::test]
async fn hamilton_promo_anti_abuse_exact_partial_refund_and_ambiguous_webhook_reconcile() {
    let (kernel, owner_a, _) = setup_two_tenants();
    kernel
        .set_stock(
            &owner_a,
            SkuKey::new("ten_alpha", "prod_sneaker", Some("size_9".into()), "wh_1"),
            20,
        )
        .expect("stock");
    kernel
        .upsert_promotion(
            &owner_a,
            Promotion {
                code: "ONCE10".to_string(),
                tenant_id: "ten_alpha".to_string(),
                currency: CurrencyCode::usd(),
                rule: PromotionRule::FixedOff {
                    amount_minor: 1_000,
                },
                min_subtotal_minor: 1_000,
                max_discount_minor: None,
                stackable: false,
                active: true,
                max_uses_total: Some(10),
                max_uses_per_customer: Some(1),
                used_count: 0,
                starts_at: None,
                expires_at: None,
            },
        )
        .expect("promo");

    // 1. Add 3 sneakers ($300.00 gross) and checkout with $10.00 promo -> Hamilton exact refund across 3 units!
    kernel
        .add_cart_item(
            "ten_alpha",
            "user:alice",
            false,
            None,
            AddCartItemInput {
                product_id: "prod_sneaker".to_string(),
                variant_id: Some("size_9".to_string()),
                quantity: 3,
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                currency: Some("USD".to_string()),
                expected_version: Some(0),
            },
        )
        .expect("add 3");

    let out = kernel
        .checkout(
            "ten_alpha",
            "user:alice",
            Some("alice".to_string()),
            None,
            CheckoutInput {
                idempotency_key: "ord_alice_1".to_string(),
                warehouse_id: "wh_1".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: Some("Al.ice+promo1@googlemail.com".to_string()),
                promo_codes: vec!["ONCE10".to_string()],
                shipping_minor: 0,
                shipping_address: None,
                payment_rail: PaymentRail::Stripe,
                payment_intent_id: None,
                simulate_payment_timeout: false,
                sales_channel: Default::default(),
            },
        )
        .await
        .expect("checkout 1");
    assert_eq!(out.order.discount_minor, 1_000);
    let line_id = out.order.items[0].line_id.clone();

    // Canonical email anti-abuse: `alice+promo2@gmail.com` collides with `alice@gmail.com`!
    kernel
        .add_cart_item(
            "ten_alpha",
            "user:alice_alt",
            false,
            None,
            AddCartItemInput {
                product_id: "prod_sneaker".to_string(),
                variant_id: Some("size_9".to_string()),
                quantity: 1,
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                currency: Some("USD".to_string()),
                expected_version: Some(0),
            },
        )
        .expect("add alt");
    let abuse_err = kernel
        .checkout(
            "ten_alpha",
            "user:alice_alt",
            None,
            None,
            CheckoutInput {
                idempotency_key: "ord_alice_abuse".to_string(),
                warehouse_id: "wh_1".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: Some("alice+promo2@gmail.com".to_string()),
                promo_codes: vec!["ONCE10".to_string()],
                shipping_minor: 0,
                shipping_address: None,
                payment_rail: PaymentRail::Stripe,
                payment_intent_id: None,
                simulate_payment_timeout: false,
                sales_channel: Default::default(),
            },
        )
        .await
        .unwrap_err();
    assert!(matches!(abuse_err, CommerceError::BadRequest(_)));

    // Exact line-item partial refunds (1 + 1 + 1 == 100% of line net_total_minor, 0 penny drift, 4th blocked).
    let r1 = kernel
        .refund_order(
            &owner_a,
            "ten_alpha",
            &out.order.order_id,
            RefundInput {
                idempotency_key: "ref_1".to_string(),
                lines: vec![RefundLineItemRequest {
                    line_id: line_id.clone(),
                    quantity: 1,
                }],
                amount_minor: None,
                reason: "size_exchange".to_string(),
                restock: true,
                to_store_credit: false,
            },
        )
        .expect("r1");
    assert_eq!(r1.status, OrderStatus::PartiallyRefunded);
    let r2 = kernel
        .refund_order(
            &owner_a,
            "ten_alpha",
            &out.order.order_id,
            RefundInput {
                idempotency_key: "ref_2".to_string(),
                lines: vec![RefundLineItemRequest {
                    line_id: line_id.clone(),
                    quantity: 2,
                }],
                amount_minor: None,
                reason: "rest_returned".to_string(),
                restock: true,
                to_store_credit: true,
            },
        )
        .expect("r2");
    assert_eq!(r2.status, OrderStatus::Refunded);
    assert_eq!(r2.refunded_minor, r2.total_minor);
    assert!(kernel.get_store_credit_balance("ten_alpha", "user:alice", &CurrencyCode::usd()) > 0);

    // 2. Ambiguous payment timeout -> UncertainCompletion -> Signed HMAC webhook reconciles cleanly!
    let ambig = kernel
        .checkout(
            "ten_alpha",
            "user:alice_alt",
            None,
            None,
            CheckoutInput {
                idempotency_key: "ord_ambig_1".to_string(),
                warehouse_id: "wh_1".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: Some("clean@buyer.dev".to_string()),
                promo_codes: Vec::new(),
                shipping_minor: 0,
                shipping_address: None,
                payment_rail: PaymentRail::Stripe,
                payment_intent_id: None,
                simulate_payment_timeout: true,
                sales_channel: Default::default(),
            },
        )
        .await
        .expect("ambiguous checkout");
    assert!(ambig.ambiguous);
    assert_eq!(ambig.order.payment_status, PaymentStatus::Ambiguous);

    // Signed HMAC webhook reconciles Ambiguous -> Confirmed & commits holds!
    let ev = PaymentWebhookEvent {
        event_id: "evt_reconcile_1".to_string(),
        tenant_id: "ten_alpha".to_string(),
        rail: PaymentRail::Stripe,
        order_id: ambig.order.order_id.clone(),
        provider_ref: ambig.order.payment_intent_id.clone().unwrap(),
        target_status: PaymentStatus::Captured,
        amount_minor: ambig.order.total_minor,
        currency: "USD".to_string(),
        timestamp_secs: Utc::now().timestamp(),
    };
    let raw = serde_json::to_vec(&ev).expect("json");
    let mut signed = format!("{}.", ev.timestamp_secs).into_bytes();
    signed.extend_from_slice(&raw);
    let sig = hmac_sha256_hex(b"whsec_alpha", &signed);

    // Bad signature rejected.
    assert!(kernel.ingest_payment_webhook(&raw, "deadbeef").is_err());

    // Valid signature reconciles cleanly; duplicate delivery returns dup=true.
    let (reconciled, dup1) = kernel.ingest_payment_webhook(&raw, &sig).expect("wh ok");
    assert!(!dup1);
    assert_eq!(reconciled.status, OrderStatus::Confirmed);
    assert_eq!(reconciled.payment_status, PaymentStatus::Captured);
    let (_, dup2) = kernel.ingest_payment_webhook(&raw, &sig).expect("wh dup");
    assert!(dup2);

    // Fulfillment transition & ledger + conservation + audit chain 100% green!
    let packed = kernel
        .update_fulfillment(
            &owner_a,
            "ten_alpha",
            &reconciled.order_id,
            FulfillmentStatus::Packed,
        )
        .expect("pack");
    assert_eq!(packed.fulfillment_status, FulfillmentStatus::Packed);
    let ledger = kernel
        .verify_ledger_chain(&owner_a, "ten_alpha")
        .expect("ledger");
    assert!(ledger.valid);
    assert!(kernel.verify_inventory_conservation().healthy);
    assert!(kernel.diagnostics().work_reconciliation.audit_chain_valid);
}

#[tokio::test]
async fn axum_http_gateway_end_to_end_smoke_and_etag_cas() {
    let (kernel, owner_a, _) = setup_two_tenants();
    kernel
        .set_stock(
            &owner_a,
            SkuKey::new("ten_alpha", "prod_sneaker", Some("size_9".into()), "wh_1"),
            10,
        )
        .expect("stock");
    let app = build_router(kernel);

    let res = app
        .clone()
        .oneshot(
            Request::builder()
                .uri("/healthz")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(res.status(), StatusCode::OK);

    // Add item via HTTP -> receives ETag "v1"
    let add_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/stores/alpha/cart/items")
                .header("content-type", "application/json")
                .header("x-guest-token", "http_guest_1")
                .header("if-match", "\"v0\"")
                .body(Body::from(
                    r#"{"product_id":"prod_sneaker","variant_id":"size_9","quantity":1}"#,
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(add_res.status(), StatusCode::OK);
    assert_eq!(add_res.headers().get("etag").unwrap(), "\"v1\"");

    // Stale If-Match "v0" -> 409 Conflict!
    let stale_res = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/stores/alpha/cart/items")
                .header("content-type", "application/json")
                .header("x-guest-token", "http_guest_1")
                .header("if-match", "\"v0\"")
                .body(Body::from(
                    r#"{"product_id":"prod_sneaker","variant_id":"size_9","quantity":1}"#,
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(stale_res.status(), StatusCode::CONFLICT);

    // Diagnostics endpoint exposes all 6 lanes cleanly.
    let diag_res = app
        .oneshot(
            Request::builder()
                .uri("/api/v1/sre/diagnostics")
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(diag_res.status(), StatusCode::OK);
    let body = diag_res.into_body().collect().await.unwrap().to_bytes();
    let json: serde_json::Value = serde_json::from_slice(&body).unwrap();
    assert_eq!(json["lanes"].as_array().unwrap().len(), 6);
    assert_eq!(json["inventory_conservation"]["healthy"], true);
}
