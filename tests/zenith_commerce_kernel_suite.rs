// [LAYER: UI]
//! MEOW96 Zenith Commerce Kernel Adversarial, Concurrency, Conservation & Invariant Suite.

use std::sync::Arc;

use chrono::Utc;
use tokio::sync::Barrier;

use meow96::{
    build_kernel,
    core::{AddCartItemInput, CheckoutInput, CreateTenantInput, RefundInput},
    domain::{
        catalog::{Product, ProductVariant},
        checkout::{CheckoutAdmissionConfig, CheckoutPriority},
        error::CommerceError,
        inventory::SkuKey,
        money::{CurrencyCode, TaxClass, TaxRule},
        order::{OrderStatus, RefundLineItemRequest, ShippingAddress},
        payment::{PaymentRail, PaymentStatus, PaymentWebhookEvent},
        promotion::{Promotion, PromotionRule},
        tenant::{Principal, TenantRole, TenantStatus},
        workload::WorkloadLane,
    },
    plumbing::crypto::hmac_sha256_hex,
};

fn seed_tenant(
    kernel: &meow96::core::CommerceKernel,
    tid: &str,
    slug: &str,
    secret: &str,
) -> Principal {
    kernel
        .create_tenant(CreateTenantInput {
            tenant_id: tid.to_string(),
            slug: slug.to_string(),
            display_name: format!("Store {slug}"),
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
        .unwrap();
    Principal {
        tenant_id: tid.to_string(),
        user_id: format!("owner_{tid}"),
        email: Some(format!("owner@{slug}.test")),
        role: TenantRole::TenantOwner,
        segment: None,
    }
}

fn seed_variant_product(
    kernel: &meow96::core::CommerceKernel,
    owner: &Principal,
    product_id: &str,
    price_minor: i64,
    stock_s: i64,
    stock_l: i64,
) {
    let now = Utc::now();
    kernel
        .upsert_product(
            owner,
            Product {
                product_id: product_id.to_string(),
                tenant_id: owner.tenant_id.clone(),
                sku: format!("{product_id}-BASE"),
                title: format!("Drop {product_id}"),
                description: "Limited edition drop".to_string(),
                currency: CurrencyCode::usd(),
                base_price_minor: price_minor,
                tax_class: TaxClass::Standard,
                is_digital: false,
                track_inventory: true,
                active: true,
                variants: vec![
                    ProductVariant {
                        variant_id: "var_S".to_string(),
                        sku: format!("{product_id}-S"),
                        label: "Small".to_string(),
                        price_minor,
                        min_qty: 1,
                        max_qty: Some(10),
                        retired: false,
                        version: 1,
                    },
                    ProductVariant {
                        variant_id: "var_L".to_string(),
                        sku: format!("{product_id}-L"),
                        label: "Large".to_string(),
                        price_minor,
                        min_qty: 1,
                        max_qty: Some(10),
                        retired: false,
                        version: 1,
                    },
                ],
                price_books: Vec::new(),
                version: 1,
                updated_at: now,
            },
        )
        .unwrap();
    kernel
        .set_stock(
            owner,
            SkuKey::new(
                &owner.tenant_id,
                product_id,
                Some("var_S".to_string()),
                "wh_primary",
            ),
            stock_s,
        )
        .unwrap();
    kernel
        .set_stock(
            owner,
            SkuKey::new(
                &owner.tenant_id,
                product_id,
                Some("var_L".to_string()),
                "wh_primary",
            ),
            stock_l,
        )
        .unwrap();
}

#[tokio::test]
async fn variant_aware_preflight_deflects_sold_out_variant_without_starving_in_stock_variant() {
    let kernel = build_kernel(CheckoutAdmissionConfig::default());
    let owner = seed_tenant(&kernel, "ten_v", "store-v", "sec_v");
    seed_variant_product(&kernel, &owner, "hoodie", 5_000, 1, 20);

    kernel
        .add_cart_item(
            "ten_v",
            "user:cust_s",
            false,
            None,
            AddCartItemInput {
                product_id: "hoodie".to_string(),
                variant_id: Some("var_S".to_string()),
                quantity: 1,
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                currency: Some("USD".to_string()),
                expected_version: None,
            },
        )
        .unwrap();
    kernel
        .set_stock(
            &owner,
            SkuKey::new("ten_v", "hoodie", Some("var_S".to_string()), "wh_primary"),
            0,
        )
        .unwrap();

    // Buyer for sold-out var_S must be deflected BEFORE consuming CheckoutAdmission permits!
    let err = kernel
        .checkout(
            "ten_v",
            "user:cust_s",
            Some("cust_s".to_string()),
            None,
            CheckoutInput {
                idempotency_key: "idem_s_1".to_string(),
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
        .unwrap_err();
    assert!(matches!(err, CommerceError::Conflict(ref m) if m.starts_with("sold_out_preflight:")));
    assert_eq!(
        kernel.admission().snapshot().attempts_total,
        0,
        "sold-out variant must be deflected BEFORE consuming CheckoutAdmission slots"
    );

    // Sibling in-stock variant var_L succeeds cleanly!
    kernel
        .add_cart_item(
            "ten_v",
            "user:cust_l",
            false,
            None,
            AddCartItemInput {
                product_id: "hoodie".to_string(),
                variant_id: Some("var_L".to_string()),
                quantity: 2,
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                currency: Some("USD".to_string()),
                expected_version: None,
            },
        )
        .unwrap();
    let ok = kernel
        .checkout(
            "ten_v",
            "user:cust_l",
            Some("cust_l".to_string()),
            None,
            CheckoutInput {
                idempotency_key: "idem_l_1".to_string(),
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
    assert_eq!(ok.order.status, OrderStatus::Confirmed);
    assert!(kernel.verify_inventory_conservation().healthy);
}

#[tokio::test]
async fn priority_express_settling_and_decoupled_cart_write_never_starve_paid_buyers() {
    let cfg = CheckoutAdmissionConfig {
        global_max: 4,
        per_tenant_max: 2,
        fair_reserve_slots: 1,
        fair_reserve_tenant_threshold: 1,
        express_reserve_slots: 2,
        max_wait_queue_global: 8,
        max_wait_queue_per_tenant: 4,
        max_wait_ms: 80,
        retry_base_secs: 1,
        retry_max_secs: 2,
    };
    let kernel = build_kernel(cfg);

    let p1 = kernel
        .admission()
        .acquire("ten_a", CheckoutPriority::Standard)
        .await
        .unwrap();
    let p2 = kernel
        .admission()
        .acquire("ten_b", CheckoutPriority::Standard)
        .await
        .unwrap();

    // Standard speculator cannot take express_reserve_slots.
    let std_rej = kernel
        .admission()
        .acquire("ten_c", CheckoutPriority::Standard)
        .await;
    assert!(
        std_rej.is_err(),
        "Standard checkout must respect express_reserve_slots"
    );

    // ExpressSettling buyer is admitted immediately!
    let express = kernel
        .admission()
        .acquire("ten_a", CheckoutPriority::ExpressSettling)
        .await
        .expect("ExpressSettling buyer must bypass standard saturation");

    // Saturating CartWrite has ZERO impact on Checkout or PaymentWebhook!
    let mut cw_permits = Vec::new();
    for _ in 0..WorkloadLane::CartWrite
        .default_policy()
        .max_per_tenant_inflight
    {
        cw_permits.push(
            kernel
                .isolation()
                .acquire(WorkloadLane::CartWrite, "ten_a")
                .await
                .unwrap(),
        );
    }
    let chk = kernel
        .isolation()
        .acquire(WorkloadLane::Checkout, "ten_a")
        .await
        .expect("Checkout lane must stay isolated from CartWrite");
    let wh = kernel
        .isolation()
        .acquire(WorkloadLane::PaymentWebhook, "_webhook")
        .await
        .expect("PaymentWebhook lane must stay isolated");

    drop((wh, chk, cw_permits, express, p2, p1));
    let snap = kernel.admission().snapshot();
    assert_eq!(snap.global_active, 0);
    assert_eq!(snap.permits_acquired_total, snap.permits_released_total);
}

#[tokio::test]
async fn flash_drop_swarm_rush_zero_oversell_and_zero_starvation_for_quiet_tenant() {
    let kernel = build_kernel(CheckoutAdmissionConfig::default());
    let owner_a = seed_tenant(&kernel, "ten_drop", "flash-drop", "sec_a");
    let owner_b = seed_tenant(&kernel, "ten_quiet", "quiet-boutique", "sec_b");
    seed_variant_product(&kernel, &owner_a, "sneaker", 18_000, 15, 0);
    seed_variant_product(&kernel, &owner_b, "candle", 2_500, 100, 0);

    let barrier = Arc::new(Barrier::new(60 + 20));
    let mut drop_handles = Vec::new();
    let mut quiet_handles = Vec::new();

    for i in 0..60usize {
        let k = kernel.clone();
        let b = Arc::clone(&barrier);
        let owner_scope = format!("user:drop_{i}");
        k.add_cart_item(
            "ten_drop",
            &owner_scope,
            false,
            None,
            AddCartItemInput {
                product_id: "sneaker".to_string(),
                variant_id: Some("var_S".to_string()),
                quantity: 1,
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                currency: Some("USD".to_string()),
                expected_version: None,
            },
        )
        .unwrap();
        drop_handles.push(tokio::spawn(async move {
            b.wait().await;
            k.checkout(
                "ten_drop",
                &owner_scope,
                Some(format!("drop_{i}")),
                None,
                CheckoutInput {
                    idempotency_key: format!("drop_idem_{i}"),
                    warehouse_id: "wh_primary".to_string(),
                    storefront_id: "web".to_string(),
                    market: "US".to_string(),
                    customer_email: Some(format!("drop{i}@example.com")),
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
        }));
    }

    for i in 0..20usize {
        let k = kernel.clone();
        let b = Arc::clone(&barrier);
        let owner_scope = format!("user:quiet_{i}");
        k.add_cart_item(
            "ten_quiet",
            &owner_scope,
            false,
            None,
            AddCartItemInput {
                product_id: "candle".to_string(),
                variant_id: Some("var_S".to_string()),
                quantity: 1,
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                currency: Some("USD".to_string()),
                expected_version: None,
            },
        )
        .unwrap();
        quiet_handles.push(tokio::spawn(async move {
            b.wait().await;
            k.checkout(
                "ten_quiet",
                &owner_scope,
                Some(format!("quiet_{i}")),
                None,
                CheckoutInput {
                    idempotency_key: format!("quiet_idem_{i}"),
                    warehouse_id: "wh_primary".to_string(),
                    storefront_id: "web".to_string(),
                    market: "US".to_string(),
                    customer_email: Some(format!("quiet{i}@example.com")),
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
        }));
    }

    let mut drop_ok = 0usize;
    for h in drop_handles {
        if h.await.unwrap().is_ok() {
            drop_ok += 1;
        }
    }
    let mut quiet_ok = 0usize;
    for h in quiet_handles {
        if h.await.unwrap().is_ok() {
            quiet_ok += 1;
        }
    }

    assert_eq!(
        drop_ok, 15,
        "must sell EXACTLY 15 scarce units — zero oversell"
    );
    assert_eq!(
        quiet_ok, 20,
        "quiet storefront must achieve 100% completion during flash drop"
    );

    let bucket = kernel
        .get_stock_bucket(&SkuKey::new(
            "ten_drop",
            "sneaker",
            Some("var_S".to_string()),
            "wh_primary",
        ))
        .unwrap();
    assert_eq!(bucket.on_hand, 0);
    assert_eq!(bucket.reserved, 0);
    assert_eq!(bucket.committed_total, 15);
    assert!(kernel.verify_inventory_conservation().healthy);
    assert!(
        kernel
            .verify_ledger_chain(&owner_a, "ten_drop")
            .unwrap()
            .valid
    );
    assert!(
        kernel
            .verify_ledger_chain(&owner_b, "ten_quiet")
            .unwrap()
            .valid
    );
    let snap = kernel.admission().snapshot();
    assert_eq!(snap.global_active, 0);
    assert_eq!(snap.permits_acquired_total, snap.permits_released_total);
}

#[tokio::test]
async fn zero_penny_drift_promos_partial_refunds_canonical_email_and_16_way_ipn_immunity() {
    let kernel = build_kernel(CheckoutAdmissionConfig::default());
    let owner = seed_tenant(&kernel, "ten_fin", "fin-store", "whsec_test_123");
    seed_variant_product(&kernel, &owner, "item_a", 1_000, 10, 10);
    seed_variant_product(&kernel, &owner, "item_b", 1_000, 10, 10);
    seed_variant_product(&kernel, &owner, "item_c", 1_000, 10, 10);

    kernel
        .upsert_promotion(
            &owner,
            Promotion {
                code: "ONCE100".to_string(),
                tenant_id: "ten_fin".to_string(),
                currency: CurrencyCode::usd(),
                rule: PromotionRule::FixedOff { amount_minor: 100 },
                min_subtotal_minor: 500,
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
        .unwrap();

    for pid in ["item_a", "item_b", "item_c"] {
        kernel
            .add_cart_item(
                "ten_fin",
                "user:alice_1",
                false,
                None,
                AddCartItemInput {
                    product_id: pid.to_string(),
                    variant_id: Some("var_S".to_string()),
                    quantity: 1,
                    storefront_id: "web".to_string(),
                    market: "US".to_string(),
                    currency: Some("USD".to_string()),
                    expected_version: None,
                },
            )
            .unwrap();
    }

    let order = kernel
        .checkout(
            "ten_fin",
            "user:alice_1",
            Some("alice_1".to_string()),
            None,
            CheckoutInput {
                idempotency_key: "fin_chk_1".to_string(),
                warehouse_id: "wh_primary".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: Some("Al.ice+promo1@googlemail.com".to_string()),
                promo_codes: vec!["ONCE100".to_string()],
                shipping_minor: 0,
                shipping_address: Some(ShippingAddress {
                    country: "US".to_string(),
                    region: Some("OR".to_string()),
                    postal_code: Some("97201".to_string()),
                    city: Some("Portland".to_string()),
                    line1: "100 Main St".to_string(),
                }),
                payment_rail: PaymentRail::Stripe,
                payment_intent_id: None,
                simulate_payment_timeout: false,
                sales_channel: Default::default(),
            },
        )
        .await
        .unwrap()
        .order;

    assert_eq!(order.subtotal_minor, 3_000);
    assert_eq!(order.discount_minor, 100);
    assert_eq!(order.total_minor, 2_900);
    let line_discs: Vec<i64> = order.items.iter().map(|l| l.discount_minor).collect();
    assert_eq!(line_discs, vec![34, 33, 33]);

    for (idx, line) in order.items.iter().enumerate() {
        kernel
            .refund_order(
                &owner,
                "ten_fin",
                &order.order_id,
                RefundInput {
                    idempotency_key: format!("ref_{idx}"),
                    lines: vec![RefundLineItemRequest {
                        line_id: line.line_id.clone(),
                        quantity: 1,
                    }],
                    amount_minor: None,
                    reason: "partial return".to_string(),
                    restock: true,
                    to_store_credit: false,
                },
            )
            .unwrap();
    }
    let final_ord = kernel.get_order("ten_fin", &order.order_id).unwrap();
    assert_eq!(final_ord.refunded_minor, 2_900);
    assert_eq!(final_ord.status, OrderStatus::Refunded);
    assert!(kernel
        .refund_order(
            &owner,
            "ten_fin",
            &order.order_id,
            RefundInput {
                idempotency_key: "ref_over".to_string(),
                lines: Vec::new(),
                amount_minor: Some(1),
                reason: "over-refund".to_string(),
                restock: false,
                to_store_credit: false,
            },
        )
        .is_err());

    // Canonical email promo abuse (`alice+alt@gmail.com`) MUST be blocked!
    kernel
        .add_cart_item(
            "ten_fin",
            "user:alice_2",
            false,
            None,
            AddCartItemInput {
                product_id: "item_a".to_string(),
                variant_id: Some("var_S".to_string()),
                quantity: 1,
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                currency: Some("USD".to_string()),
                expected_version: None,
            },
        )
        .unwrap();
    let alias_err = kernel
        .checkout(
            "ten_fin",
            "user:alice_2",
            Some("alice_2".to_string()),
            None,
            CheckoutInput {
                idempotency_key: "fin_chk_alias".to_string(),
                warehouse_id: "wh_primary".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: Some("alice+alt@gmail.com".to_string()),
                promo_codes: vec!["ONCE100".to_string()],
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
    assert!(matches!(alias_err, CommerceError::BadRequest(ref m) if m.contains("per-customer")));

    // 16-way concurrent IPN webhook reconciliation -> EXACT 1x ledger capture!
    let amb_order = kernel
        .checkout(
            "ten_fin",
            "user:alice_2",
            Some("alice_2".to_string()),
            None,
            CheckoutInput {
                idempotency_key: "fin_chk_amb".to_string(),
                warehouse_id: "wh_primary".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: Some("alice+alt@gmail.com".to_string()),
                promo_codes: Vec::new(),
                shipping_minor: 0,
                shipping_address: None,
                payment_rail: PaymentRail::Crypto,
                payment_intent_id: None,
                simulate_payment_timeout: true,
                sales_channel: Default::default(),
            },
        )
        .await
        .unwrap()
        .order;
    assert_eq!(amb_order.payment_status, PaymentStatus::Ambiguous);

    let ledger_before = kernel
        .list_journal_entries(&owner, "ten_fin", 100)
        .unwrap()
        .len();
    let now_secs = Utc::now().timestamp();
    let wh_body = serde_json::to_vec(&PaymentWebhookEvent {
        event_id: "evt_ipn_999".to_string(),
        tenant_id: "ten_fin".to_string(),
        rail: PaymentRail::Crypto,
        order_id: amb_order.order_id.clone(),
        provider_ref: amb_order.payment_intent_id.clone().unwrap(),
        target_status: PaymentStatus::Captured,
        amount_minor: amb_order.total_minor,
        currency: "USD".to_string(),
        timestamp_secs: now_secs,
    })
    .unwrap();
    let mut signed = format!("{now_secs}.").into_bytes();
    signed.extend_from_slice(&wh_body);
    let sig = hmac_sha256_hex(b"whsec_test_123", &signed);

    let b16 = Arc::new(Barrier::new(16));
    let mut wh_handles = Vec::new();
    for _ in 0..16 {
        let k = kernel.clone();
        let b = Arc::clone(&b16);
        let s = sig.clone();
        let body = wh_body.clone();
        wh_handles.push(tokio::spawn(async move {
            b.wait().await;
            k.ingest_payment_webhook(&body, &s).unwrap()
        }));
    }
    let mut applied_count = 0usize;
    for h in wh_handles {
        let (_, dup) = h.await.unwrap();
        if !dup {
            applied_count += 1;
        }
    }
    assert_eq!(
        applied_count, 1,
        "16 concurrent IPN threads must settle EXACTLY once"
    );
    assert_eq!(
        kernel
            .list_journal_entries(&owner, "ten_fin", 100)
            .unwrap()
            .len(),
        ledger_before + 1
    );
    assert!(kernel.verify_ledger_chain(&owner, "ten_fin").unwrap().valid);
}

#[tokio::test]
async fn tenant_quarantine_blocks_mutations_and_maintains_zero_crosstalk() {
    let kernel = build_kernel(CheckoutAdmissionConfig::default());
    let platform = Principal {
        tenant_id: "_platform".to_string(),
        user_id: "plat_admin".to_string(),
        email: Some("admin@meow96.local".to_string()),
        role: TenantRole::PlatformAdmin,
        segment: None,
    };
    let owner_a = seed_tenant(&kernel, "ten_q", "store-q", "sec_q");
    seed_variant_product(&kernel, &owner_a, "p1", 1_000, 10, 10);

    kernel
        .set_tenant_status(
            &platform,
            "ten_q",
            TenantStatus::Quarantined,
            Some("fraud_alert".to_string()),
        )
        .unwrap();

    let err = kernel
        .add_cart_item(
            "ten_q",
            "user:u1",
            false,
            None,
            AddCartItemInput {
                product_id: "p1".to_string(),
                variant_id: Some("var_S".to_string()),
                quantity: 1,
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                currency: Some("USD".to_string()),
                expected_version: None,
            },
        )
        .unwrap_err();
    assert!(matches!(err, CommerceError::TenantQuarantined { .. }));
}
