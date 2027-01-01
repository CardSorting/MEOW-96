// [LAYER: UI]
//! Zenith Passes 10–12 Verification Suite:
//! - Pass 10: Digital Entitlements, Download Caps, Webhook Grant, and Refund Auto-Revocation
//! - Pass 11: Merchant Commerce Analytics (GMV/AOV/Low-Stock) & Formula-Injection-Safe CSV Export
//! - Pass 12: Crash-Safe SHA-256-Sealed Atomic FileSnapshotStore Persistence & Tamper Detection.

use chrono::Utc;
use uuid::Uuid;

use meow96::build_kernel;
use meow96::core::{
    AddCartItemInput, CheckoutInput, CreateTenantInput, RefundInput, SaveLocalCommerceConfigInput,
};
use meow96::domain::catalog::Product;
use meow96::domain::checkout::CheckoutAdmissionConfig;
use meow96::domain::error::CommerceError;
use meow96::domain::fulfillment::{EntitlementStatus, PickupLocation};
use meow96::domain::inventory::SkuKey;
use meow96::domain::money::{CurrencyCode, TaxClass};
use meow96::domain::payment::{PaymentRail, PaymentStatus, PaymentWebhookEvent};
use meow96::domain::security::UpdateContainmentRequest;
use meow96::domain::tenant::{Principal, TenantRole};
use meow96::infrastructure::FileSnapshotStore;
use meow96::plumbing::crypto::hmac_sha256_hex;

fn setup_store() -> (meow96::core::CommerceKernel, Principal, Principal) {
    let kernel = build_kernel(CheckoutAdmissionConfig::default());
    kernel
        .create_tenant(CreateTenantInput {
            tenant_id: "ten_zen".to_string(),
            slug: "zen".to_string(),
            display_name: "Zen Commerce".to_string(),
            default_currency: "USD".to_string(),
            default_tax_bps: 0,
            tax_rules: Vec::new(),
            shipping_taxable: false,
            platform_fee_bps: 250,
            webhook_secret: Some("whsec_zen".to_string()),
            quota: None,
        })
        .unwrap();
    let admin = Principal {
        tenant_id: "_platform".to_string(),
        user_id: "plat_1".to_string(),
        email: Some("admin@meow96.dev".to_string()),
        role: TenantRole::PlatformAdmin,
        segment: None,
    };
    let owner = Principal {
        tenant_id: "ten_zen".to_string(),
        user_id: "owner_zen".to_string(),
        email: Some("owner@zen.dev".to_string()),
        role: TenantRole::TenantOwner,
        segment: None,
    };
    kernel
        .upsert_product(
            &owner,
            Product {
                product_id: "prod_ebook".to_string(),
                tenant_id: "ten_zen".to_string(),
                sku: "EBK-01".to_string(),
                title: "Commerce Kernel Handbook".to_string(),
                description: "Digital PDF edition".to_string(),
                active: true,
                is_digital: true,
                track_inventory: false,
                tax_class: TaxClass::Standard,
                base_price_minor: 3_000,
                currency: CurrencyCode::usd(),
                variants: Vec::new(),
                price_books: Vec::new(),
                version: 1,
                updated_at: Utc::now(),
            },
        )
        .unwrap();
    kernel
        .upsert_product(
            &owner,
            Product {
                product_id: "prod_hoodie".to_string(),
                tenant_id: "ten_zen".to_string(),
                sku: "HDY-01".to_string(),
                title: "Heavyweight Hoodie".to_string(),
                description: "Physical merch".to_string(),
                active: true,
                is_digital: false,
                track_inventory: true,
                tax_class: TaxClass::Standard,
                base_price_minor: 8_000,
                currency: CurrencyCode::usd(),
                variants: Vec::new(),
                price_books: Vec::new(),
                version: 1,
                updated_at: Utc::now(),
            },
        )
        .unwrap();
    kernel
        .set_stock(
            &owner,
            SkuKey::new("ten_zen", "prod_hoodie", None, "wh_primary"),
            2,
        )
        .unwrap();
    (kernel, admin, owner)
}

#[tokio::test]
async fn pass10_digital_entitlements_webhook_grant_download_caps_and_refund_revocation() {
    let (kernel, _, owner) = setup_store();

    // 1. Direct captured digital checkout automatically grants Active entitlement.
    kernel
        .add_cart_item(
            "ten_zen",
            "user:dig_buyer",
            false,
            None,
            AddCartItemInput {
                product_id: "prod_ebook".to_string(),
                variant_id: None,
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
            "ten_zen",
            "user:dig_buyer",
            Some("dig_buyer".to_string()),
            None,
            CheckoutInput {
                idempotency_key: "dig_1".to_string(),
                warehouse_id: "wh_primary".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: Some("dig@meow96.dev".to_string()),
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

    let ents = kernel
        .list_customer_entitlements("ten_zen", "user:dig_buyer")
        .unwrap();
    assert_eq!(ents.len(), 1);
    assert_eq!(ents[0].status, EntitlementStatus::Active);
    let ent_id = ents[0].entitlement_id.clone();

    // Download succeeds for owner, fails for other buyer.
    let dl = kernel
        .redeem_digital_download("ten_zen", &ent_id, "user:dig_buyer")
        .unwrap();
    assert_eq!(dl.download_count, 1);
    assert!(matches!(
        kernel.redeem_digital_download("ten_zen", &ent_id, "user:intruder"),
        Err(CommerceError::Forbidden(_))
    ));

    // Full refund automatically revokes entitlement & blocks further downloads!
    kernel
        .refund_order(
            &owner,
            "ten_zen",
            &out.order.order_id,
            RefundInput {
                idempotency_key: "ref_dig_1".to_string(),
                lines: Vec::new(),
                amount_minor: None,
                reason: "buyer_remorse".to_string(),
                restock: false,
                to_store_credit: false,
            },
        )
        .unwrap();
    let revoked_ents = kernel
        .list_customer_entitlements("ten_zen", "user:dig_buyer")
        .unwrap();
    assert_eq!(revoked_ents[0].status, EntitlementStatus::Revoked);
    assert!(matches!(
        kernel.redeem_digital_download("ten_zen", &ent_id, "user:dig_buyer"),
        Err(CommerceError::Forbidden(_))
    ));

    // 2. Ambiguous digital order does NOT grant entitlement until webhook confirms capture.
    kernel
        .add_cart_item(
            "ten_zen",
            "user:ambig_dig",
            false,
            None,
            AddCartItemInput {
                product_id: "prod_ebook".to_string(),
                variant_id: None,
                quantity: 1,
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                currency: Some("USD".to_string()),
                expected_version: None,
            },
        )
        .unwrap();
    let ambig = kernel
        .checkout(
            "ten_zen",
            "user:ambig_dig",
            Some("ambig_dig".to_string()),
            None,
            CheckoutInput {
                idempotency_key: "dig_ambig".to_string(),
                warehouse_id: "wh_primary".to_string(),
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
    assert!(kernel
        .list_customer_entitlements("ten_zen", "user:ambig_dig")
        .unwrap()
        .is_empty());

    let ts = Utc::now().timestamp();
    let ev = PaymentWebhookEvent {
        event_id: "evt_dig_cap".to_string(),
        tenant_id: "ten_zen".to_string(),
        rail: PaymentRail::Stripe,
        order_id: ambig.order.order_id.clone(),
        provider_ref: "pi_dig".to_string(),
        target_status: PaymentStatus::Captured,
        amount_minor: ambig.order.total_minor,
        currency: "USD".to_string(),
        timestamp_secs: ts,
    };
    let raw = serde_json::to_vec(&ev).unwrap();
    let mut signed = format!("{ts}.").into_bytes();
    signed.extend_from_slice(&raw);
    let sig = hmac_sha256_hex(b"whsec_zen", &signed);
    kernel.ingest_payment_webhook(&raw, &sig).unwrap();
    assert_eq!(
        kernel
            .list_customer_entitlements("ten_zen", "user:ambig_dig")
            .unwrap()
            .len(),
        1
    );
}

#[tokio::test]
async fn pass11_and_pass12_analytics_safe_csv_and_crash_safe_sha256_snapshot_restore() {
    let (kernel, admin, owner) = setup_store();

    // Place a physical order with a malicious formula-injection email to prove CSV neutralization.
    kernel
        .add_cart_item(
            "ten_zen",
            "user:csv_buyer",
            false,
            None,
            AddCartItemInput {
                product_id: "prod_hoodie".to_string(),
                variant_id: None,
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
            "ten_zen",
            "user:csv_buyer",
            Some("csv_buyer".to_string()),
            None,
            CheckoutInput {
                idempotency_key: "csv_ord_1".to_string(),
                warehouse_id: "wh_primary".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: Some("=CMD|' /C calc'!A0@evil.test".to_string()),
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
        .unwrap();

    // Pass 11: Analytics KPIs & low-stock alerts (remaining stock = 1 <= threshold 5).
    let report = kernel.get_merchant_analytics(&owner, "ten_zen", 5).unwrap();
    assert_eq!(report.total_orders, 1);
    assert_eq!(report.gross_merchandise_value_minor, 8_500);
    assert_eq!(report.net_revenue_minor, 8_500);
    assert_eq!(report.low_stock_skus.len(), 1);
    assert_eq!(report.low_stock_skus[0].available_qty, 1);

    let csv = kernel
        .export_orders_csv_report(&owner, "ten_zen", 50)
        .unwrap();
    assert!(csv.contains("order_id,status,payment_status"));
    assert!(
        csv.contains("'=cmd|"),
        "CSV export must neutralize leading '=' formula injection: {csv}"
    );

    // Pass 12: Persist SHA-256-sealed snapshot atomically -> restore into fresh kernel -> verify tamper rejection!
    kernel
        .save_local_commerce_config(
            &owner,
            "ten_zen",
            SaveLocalCommerceConfigInput {
                pickup_enabled: true,
                local_delivery_enabled: false,
                pickup_locations: vec![PickupLocation {
                    location_id: "loc_1".to_string(),
                    name: "HQ Pickup".to_string(),
                    address_line1: "1 Main St".to_string(),
                    city: "Austin".to_string(),
                    region: Some("TX".to_string()),
                    postal_code: "78701".to_string(),
                    country: "US".to_string(),
                    hours_summary: "9-5".to_string(),
                    prep_time_mins: 15,
                    active: true,
                }],
                delivery_radius_km: 10.0,
                base_delivery_fee_minor: 500,
                per_km_fee_minor: 100,
                free_delivery_over_minor: None,
            },
        )
        .unwrap();
    kernel
        .update_containment_policy(
            &admin,
            UpdateContainmentRequest {
                expected_revision: Some(0),
                pause_checkouts: None,
                pause_new_carts: None,
                emergency_shed_percent: Some(20),
                throttle_tenant_id: None,
                unthrottle_tenant_id: None,
                reason: Some("snapshot_drill".to_string()),
            },
        )
        .unwrap();

    let snap_path = std::env::temp_dir().join(format!("meow96_snap_{}.json", Uuid::new_v4()));
    let store = FileSnapshotStore::new(&snap_path);
    let env = kernel.persist_snapshot_to(&store).expect("persist ok");
    assert_eq!(env.sha256_checksum.len(), 64);

    let fresh_kernel = build_kernel(CheckoutAdmissionConfig::default());
    let restored = fresh_kernel
        .load_snapshot_from(&store)
        .expect("restore ok")
        .expect("snapshot present");
    assert_eq!(restored.schema_version, 4);
    assert_eq!(restored.tenants_restored, 1);
    assert_eq!(restored.products_restored, 2);
    assert_eq!(restored.stock_buckets_restored, 1);
    assert_eq!(restored.orders_restored, 1);
    assert!(restored.journal_entries_restored >= 1);
    assert_eq!(restored.local_configs_restored, 1);
    assert!(fresh_kernel.verify_inventory_conservation().healthy);
    assert!(
        fresh_kernel
            .verify_ledger_chain(&owner, "ten_zen")
            .unwrap()
            .valid
    );
    assert_eq!(
        fresh_kernel
            .get_order("ten_zen", &out.order.order_id)
            .unwrap()
            .total_minor,
        8_500
    );
    assert_eq!(
        fresh_kernel.get_containment_policy().emergency_shed_percent,
        20
    );

    // Tampering with 1 byte on disk MUST be caught by SHA-256 checksum verification!
    let mut raw_disk = std::fs::read_to_string(&snap_path).unwrap();
    raw_disk = raw_disk.replacen("snapshot_drill", "snapshot_HACK!", 1);
    std::fs::write(&snap_path, raw_disk).unwrap();
    let tampered = fresh_kernel.load_snapshot_from(&store);
    assert!(matches!(
        tampered,
        Err(CommerceError::InvariantViolation(_))
    ));
    let _ = std::fs::remove_file(&snap_path);

    // Pass 14: Stale ambiguous order recovery releases holds and auto-resolves PaymentAmbiguous exception!
    kernel
        .add_cart_item(
            "ten_zen",
            "user:stale_buyer",
            false,
            None,
            AddCartItemInput {
                product_id: "prod_hoodie".to_string(),
                variant_id: None,
                quantity: 1,
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                currency: Some("USD".to_string()),
                expected_version: None,
            },
        )
        .unwrap();
    let stale_out = kernel
        .checkout(
            "ten_zen",
            "user:stale_buyer",
            Some("stale_buyer".to_string()),
            None,
            CheckoutInput {
                idempotency_key: "stale_ambig_1".to_string(),
                warehouse_id: "wh_primary".to_string(),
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
    assert!(stale_out.ambiguous);

    let rec = kernel
        .recover_stale_ambiguous_orders(&owner, "ten_zen", 0)
        .unwrap();
    assert_eq!(
        rec.recovered_order_ids,
        vec![stale_out.order.order_id.clone()]
    );
    assert!(rec.holds_released >= 1);
    assert!(rec.exceptions_resolved >= 1);
    assert!(kernel.verify_inventory_conservation().healthy);
}
