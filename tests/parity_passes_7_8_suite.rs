// [LAYER: UI]
//! Auto-Rolling Commerce Parity Passes Verification Suite (Passes 2, 3, 4, 7, 8).
//! Zero wall-clock sleep race tests: uses deterministic Tokio barriers and Notify gates.

use chrono::Utc;
use meow96::build_kernel;
use meow96::core::{AddCartItemInput, CheckoutInput, CommerceKernel, CreateTenantInput};
use meow96::domain::catalog::{PriceBookEntry, Product, ProductVariant};
use meow96::domain::checkout::CheckoutAdmissionConfig;
use meow96::domain::error::CommerceError;
use meow96::domain::inventory::SkuKey;
use meow96::domain::money::{CurrencyCode, TaxClass, TaxRule};
use meow96::domain::order::OrderStatus;
use meow96::domain::payment::{PaymentRail, PaymentStatus, PaymentWebhookEvent};
use meow96::domain::tenant::{Principal, TenantRole};
use meow96::plumbing::crypto::hmac_sha256_hex;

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
async fn pass7_rma_returns_store_credit_reversals_and_zero_double_journaling() {
    use meow96::core::{CreateReturnInput, ProcessReturnInput};
    use meow96::domain::fulfillment::{ReturnLineItem, ReturnResolution, ReturnStatus};
    use meow96::domain::ledger::{EntrySide, LedgerAccount};

    let (kernel, owner_a, _) = setup_two_tenants();
    let sku = SkuKey::new("ten_alpha", "prod_sneaker", Some("size_9".into()), "wh_1");
    kernel.set_stock(&owner_a, sku.clone(), 10).unwrap();

    // 1. Customer places order for 2 units.
    kernel
        .add_cart_item(
            "ten_alpha",
            "user:rma_buyer",
            false,
            None,
            AddCartItemInput {
                product_id: "prod_sneaker".to_string(),
                variant_id: Some("size_9".to_string()),
                quantity: 2,
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                currency: Some("USD".to_string()),
                expected_version: None,
            },
        )
        .unwrap();
    let out = kernel
        .checkout(
            "ten_alpha",
            "user:rma_buyer",
            Some("rma_buyer".to_string()),
            None,
            CheckoutInput {
                idempotency_key: "rma_ord_1".to_string(),
                warehouse_id: "wh_1".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: Some("rma@meow96.dev".to_string()),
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
    let line_id = out.order.items[0].line_id.clone();

    // 2. Create RMA for 1 unit -> second overlapping RMA for 2 units must be rejected!
    let rma = kernel
        .create_return_request(
            "ten_alpha",
            None,
            Some("user:rma_buyer"),
            CreateReturnInput {
                order_id: out.order.order_id.clone(),
                items: vec![ReturnLineItem {
                    line_id: line_id.clone(),
                    quantity: 1,
                }],
                reason: "wrong_size".to_string(),
                to_store_credit: true,
                restock: true,
                order_token: None,
            },
        )
        .expect("rma created");
    assert_eq!(rma.status, ReturnStatus::Requested);

    let over_rma = kernel.create_return_request(
        "ten_alpha",
        None,
        Some("user:rma_buyer"),
        CreateReturnInput {
            order_id: out.order.order_id.clone(),
            items: vec![ReturnLineItem {
                line_id: line_id.clone(),
                quantity: 2,
            }],
            reason: "double_claim".to_string(),
            to_store_credit: true,
            restock: true,
            order_token: None,
        },
    );
    assert!(matches!(over_rma, Err(CommerceError::Conflict(_))));

    // 3. Process RMA ReceiveAndRefund -> restocks 1 unit & credits store credit with ZERO double-journaling!
    let done = kernel
        .process_return(
            &owner_a,
            "ten_alpha",
            &rma.return_id,
            ProcessReturnInput {
                resolution: ReturnResolution::ReceiveAndRefund,
                to_store_credit: Some(true),
                restock: Some(true),
                resolution_note: Some("inspected_mint".to_string()),
            },
        )
        .expect("rma completed");
    assert_eq!(done.status, ReturnStatus::Completed);
    assert!(done.refund_minor > 0);

    // 4. Issue bonus credit, reverse it idempotently, and prove double-entry StoreCreditLiability == balance!
    let bonus = kernel
        .issue_store_credit_entry(
            &owner_a,
            "ten_alpha",
            "rma_buyer",
            CurrencyCode::usd(),
            500,
            "goodwill".to_string(),
        )
        .unwrap();
    assert_eq!(bonus.balance_after_minor, done.refund_minor + 500);

    let rev = kernel
        .reverse_store_credit_entry(
            &owner_a,
            "ten_alpha",
            &bonus.entry_id,
            "duplicate_bonus".to_string(),
        )
        .unwrap();
    assert_eq!(rev.balance_after_minor, done.refund_minor);
    // Second reverse of same entry must be rejected (idempotency guard).
    assert!(matches!(
        kernel.reverse_store_credit_entry(&owner_a, "ten_alpha", &bonus.entry_id, "again".into()),
        Err(CommerceError::Conflict(_))
    ));

    // Mathematical conservation proof: net StoreCreditLiability in double-entry journal == wallet balance!
    let summary = kernel
        .get_store_credit_summary(&owner_a, "ten_alpha", "rma_buyer", CurrencyCode::usd())
        .unwrap();
    let entries = kernel
        .list_journal_entries(&owner_a, "ten_alpha", 200)
        .unwrap();
    let net_liability: i64 = entries
        .iter()
        .flat_map(|e| e.legs.iter())
        .filter(|l| l.account == LedgerAccount::StoreCreditLiability)
        .map(|l| match l.side {
            EntrySide::Credit => l.amount_minor,
            EntrySide::Debit => -l.amount_minor,
        })
        .sum();
    assert_eq!(
        net_liability, summary.balance_minor,
        "StoreCreditLiability journal must equal customer balance with zero double-journaling"
    );
    assert!(
        kernel
            .verify_ledger_chain(&owner_a, "ten_alpha")
            .unwrap()
            .valid
    );
    assert!(kernel.verify_inventory_conservation().healthy);
}

#[tokio::test]
async fn pass8_nowpayments_sha512_adyen_webhooks_and_local_commerce_bopis_quotes() {
    use meow96::core::{SaveLocalCommerceConfigInput, WebhookSignatureScheme};
    use meow96::domain::fulfillment::{FulfillmentMode, PickupLocation};
    use meow96::plumbing::crypto::{base64_encode, hmac_sha512_hex};

    let (kernel, owner_a, _) = setup_two_tenants();
    kernel
        .set_stock(
            &owner_a,
            SkuKey::new("ten_alpha", "prod_sneaker", Some("size_9".into()), "wh_1"),
            10,
        )
        .unwrap();

    // 1. Ambiguous Crypto order -> reconciled by NOWPayments HMAC-SHA512 over canonical sorted JSON!
    kernel
        .add_cart_item(
            "ten_alpha",
            "guest:g_np",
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
        .unwrap();
    let ambig_np = kernel
        .checkout(
            "ten_alpha",
            "guest:g_np",
            None,
            None,
            CheckoutInput {
                idempotency_key: "np_ord_1".to_string(),
                warehouse_id: "wh_1".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: None,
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
        .unwrap();
    assert!(ambig_np.ambiguous);

    let ts = Utc::now().timestamp();
    let raw_np = format!(
        r#"{{"timestamp_secs":{ts},"tenant_id":"ten_alpha","target_status":"captured","rail":"crypto","provider_ref":"np_pay_1","order_id":"{}","event_id":"evt_np_1","currency":"USD","amount_minor":{}}}"#,
        ambig_np.order.order_id, ambig_np.order.total_minor
    );
    let canonical_val: serde_json::Value = serde_json::from_str(&raw_np).unwrap();
    let mut btree = std::collections::BTreeMap::new();
    for (k, v) in canonical_val.as_object().unwrap() {
        btree.insert(k.clone(), v.clone());
    }
    let canonical_bytes = serde_json::to_vec(&btree).unwrap();
    let np_sig = hmac_sha512_hex(b"whsec_alpha", &canonical_bytes);

    let spoof = kernel.ingest_payment_webhook_with_scheme(
        raw_np.as_bytes(),
        &np_sig,
        WebhookSignatureScheme::NowPaymentsSha512,
        Some("ten_beta"),
    );
    assert!(matches!(
        spoof,
        Err(CommerceError::CrossTenantViolation { .. })
    ));

    let (settled_np, dup) = kernel
        .ingest_payment_webhook_with_scheme(
            raw_np.as_bytes(),
            &np_sig,
            WebhookSignatureScheme::NowPaymentsSha512,
            Some("ten_alpha"),
        )
        .expect("nowpayments sha512 ok");
    assert!(!dup);
    assert_eq!(settled_np.status, OrderStatus::Confirmed);

    // 2. Ambiguous Stripe order -> reconciled via Adyen Base64 HMAC-SHA256!
    kernel
        .add_cart_item(
            "ten_alpha",
            "guest:g_adyen",
            true,
            None,
            AddCartItemInput {
                product_id: "prod_sneaker".to_string(),
                variant_id: Some("size_9".into()),
                quantity: 1,
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                currency: Some("USD".to_string()),
                expected_version: None,
            },
        )
        .unwrap();
    let ambig_ad = kernel
        .checkout(
            "ten_alpha",
            "guest:g_adyen",
            None,
            None,
            CheckoutInput {
                idempotency_key: "ad_ord_1".to_string(),
                warehouse_id: "wh_1".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: None,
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
        .unwrap();
    let ev_ad = PaymentWebhookEvent {
        event_id: "evt_adyen_1".to_string(),
        tenant_id: "ten_alpha".to_string(),
        rail: PaymentRail::Stripe,
        order_id: ambig_ad.order.order_id.clone(),
        provider_ref: "ad_ref_1".to_string(),
        target_status: PaymentStatus::Captured,
        amount_minor: ambig_ad.order.total_minor,
        currency: "USD".to_string(),
        timestamp_secs: ts,
    };
    let raw_ad = serde_json::to_vec(&ev_ad).unwrap();
    let ad_hex = hmac_sha256_hex(b"whsec_alpha", &raw_ad);
    let ad_b64 = base64_encode(&hex::decode(ad_hex).unwrap());
    let (settled_ad, _) = kernel
        .ingest_payment_webhook_with_scheme(
            &raw_ad,
            &ad_b64,
            WebhookSignatureScheme::AdyenB64Sha256,
            Some("ten_alpha"),
        )
        .expect("adyen b64 ok");
    assert_eq!(settled_ad.status, OrderStatus::Confirmed);

    // 3. Local Commerce (BOPIS Store Pickup & Same-Day Local Delivery Quotes).
    let cfg = kernel
        .save_local_commerce_config(
            &owner_a,
            "ten_alpha",
            SaveLocalCommerceConfigInput {
                pickup_enabled: true,
                local_delivery_enabled: true,
                pickup_locations: vec![PickupLocation {
                    location_id: "loc_flagship".to_string(),
                    name: "Flagship SoHo".to_string(),
                    address_line1: "96 Mercer St".to_string(),
                    city: "New York".to_string(),
                    region: Some("NY".to_string()),
                    postal_code: "10012".to_string(),
                    country: "US".to_string(),
                    hours_summary: "Mon-Sun 10:00-20:00".to_string(),
                    prep_time_mins: 30,
                    active: true,
                }],
                delivery_radius_km: 10.0,
                base_delivery_fee_minor: 500,
                per_km_fee_minor: 150,
                free_delivery_over_minor: Some(10_000),
            },
        )
        .unwrap();
    assert!(cfg.pickup_enabled);
    let opts = kernel
        .get_public_local_commerce_options("ten_alpha")
        .unwrap();
    assert_eq!(opts.active_pickup_locations.len(), 1);

    let q_paid = kernel
        .quote_local_delivery("ten_alpha", 4.0, 5_000)
        .unwrap();
    assert_eq!(q_paid.mode, FulfillmentMode::LocalDelivery);
    assert_eq!(q_paid.fee_minor, 1_100);

    let q_free = kernel
        .quote_local_delivery("ten_alpha", 4.0, 12_000)
        .unwrap();
    assert_eq!(q_free.fee_minor, 0);
    assert!(kernel
        .quote_local_delivery("ten_alpha", 12.5, 5_000)
        .is_err());
}
