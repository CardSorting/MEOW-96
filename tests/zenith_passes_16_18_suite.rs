// [LAYER: UI]
//! Zenith Passes 16–18 Verification Suite:
//! - Pass 16: Wired `IDurableSnapshotStore` persistence (`persist_configured_snapshot`)
//! - Pass 17: Chargeback Dispute Auto-Revocation + Loss Journaling & Cart Promo CAS Apply/Remove
//! - Pass 18: Abandoned Cart Recovery Feed (sorted by highest subtotal).

use std::sync::Arc;

use chrono::Utc;
use uuid::Uuid;

use meow96::build_kernel_with_snapshot_store;
use meow96::core::{AddCartItemInput, CheckoutInput, CreateTenantInput};
use meow96::domain::catalog::Product;
use meow96::domain::checkout::CheckoutAdmissionConfig;
use meow96::domain::fulfillment::{EntitlementStatus, ExceptionKind};
use meow96::domain::money::{CurrencyCode, TaxClass};
use meow96::domain::order::OrderStatus;
use meow96::domain::payment::PaymentRail;
use meow96::domain::promotion::{Promotion, PromotionRule};
use meow96::domain::tenant::{Principal, TenantRole};
use meow96::infrastructure::FileSnapshotStore;

#[tokio::test]
async fn passes_16_18_wired_snapshot_disputes_cart_promos_and_abandoned_carts() {
    let snap_path = std::env::temp_dir().join(format!("meow96_p16_{}.json", Uuid::new_v4()));
    let store = Arc::new(FileSnapshotStore::new(&snap_path));
    let kernel =
        build_kernel_with_snapshot_store(CheckoutAdmissionConfig::default(), Some(store.clone()));
    kernel
        .create_tenant(CreateTenantInput {
            tenant_id: "ten_p16".to_string(),
            slug: "p16".to_string(),
            display_name: "Pass 16 Store".to_string(),
            default_currency: "USD".to_string(),
            default_tax_bps: 0,
            tax_rules: Vec::new(),
            shipping_taxable: false,
            platform_fee_bps: 250,
            webhook_secret: Some("whsec_p16".to_string()),
            quota: None,
        })
        .unwrap();
    let owner = Principal {
        tenant_id: "ten_p16".to_string(),
        user_id: "owner_p16".to_string(),
        email: Some("owner@p16.dev".to_string()),
        role: TenantRole::TenantOwner,
        segment: None,
    };
    kernel
        .upsert_product(
            &owner,
            Product {
                product_id: "prod_course".to_string(),
                tenant_id: "ten_p16".to_string(),
                sku: "CRS-01".to_string(),
                title: "Digital Course".to_string(),
                description: "Instant access".to_string(),
                active: true,
                is_digital: true,
                track_inventory: false,
                tax_class: TaxClass::Standard,
                base_price_minor: 10_000,
                currency: CurrencyCode::usd(),
                variants: Vec::new(),
                price_books: Vec::new(),
                version: 1,
                updated_at: Utc::now(),
            },
        )
        .unwrap();
    kernel
        .upsert_promotion(
            &owner,
            Promotion {
                code: "VIP10".to_string(),
                tenant_id: "ten_p16".to_string(),
                currency: CurrencyCode::usd(),
                rule: PromotionRule::PercentOff { bps: 1_000 },
                min_subtotal_minor: 5_000,
                max_discount_minor: None,
                stackable: true,
                active: true,
                max_uses_total: Some(10),
                max_uses_per_customer: Some(2),
                used_count: 0,
                starts_at: None,
                expires_at: None,
            },
        )
        .unwrap();

    // Pass 17: Cart promo live apply/remove with CAS version checks!
    let c1 = kernel
        .add_cart_item(
            "ten_p16",
            "user:buyer1",
            false,
            None,
            AddCartItemInput {
                product_id: "prod_course".to_string(),
                variant_id: None,
                quantity: 1,
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                currency: Some("USD".to_string()),
                expected_version: None,
            },
        )
        .unwrap();
    let c2 = kernel
        .apply_cart_promo(
            "ten_p16",
            "user:buyer1",
            "vip10",
            Some("buyer1@p16.dev"),
            Some(c1.version),
        )
        .expect("promo attached");
    assert_eq!(c2.promo_codes, vec!["VIP10".to_string()]);
    assert!(kernel
        .apply_cart_promo("ten_p16", "user:buyer1", "FAKECODE", None, Some(c2.version))
        .is_err());
    let c3 = kernel
        .remove_cart_promo("ten_p16", "user:buyer1", "VIP10", Some(c2.version))
        .expect("promo removed");
    assert!(c3.promo_codes.is_empty());

    // Pass 18: Abandoned cart recovery feed surfaces highest-value carts first!
    kernel
        .add_cart_item(
            "ten_p16",
            "guest:high_value",
            true,
            None,
            AddCartItemInput {
                product_id: "prod_course".to_string(),
                variant_id: None,
                quantity: 3,
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                currency: Some("USD".to_string()),
                expected_version: None,
            },
        )
        .unwrap();
    let abandoned = kernel
        .list_abandoned_carts(&owner, "ten_p16", 0, 50)
        .unwrap();
    assert_eq!(abandoned.len(), 2);
    assert_eq!(abandoned[0].owner_scope, "guest:high_value");
    assert_eq!(abandoned[0].subtotal_minor, 30_000);

    // Checkout digital course -> Dispute auto-revokes entitlement & opens ChargebackDispute -> Lost dispute posts contra journal!
    let out = kernel
        .checkout(
            "ten_p16",
            "user:buyer1",
            Some("buyer1".to_string()),
            None,
            CheckoutInput {
                idempotency_key: "disp_ord_1".to_string(),
                warehouse_id: "wh_primary".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: Some("buyer1@p16.dev".to_string()),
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
    let exc = kernel
        .record_order_dispute(
            &owner,
            "ten_p16",
            &out.order.order_id,
            "dp_stripe_1",
            10_000,
            "fraudulent",
        )
        .unwrap();
    assert_eq!(exc.kind, ExceptionKind::ChargebackDispute);
    let ents = kernel
        .list_customer_entitlements("ten_p16", "user:buyer1")
        .unwrap();
    assert_eq!(ents[0].status, EntitlementStatus::Revoked);

    let lost = kernel
        .resolve_order_dispute(
            &owner,
            "ten_p16",
            &out.order.order_id,
            false,
            None,
            "issuer_ruled_for_cardholder".to_string(),
        )
        .unwrap();
    assert_eq!(lost.status, OrderStatus::Refunded);
    assert!(kernel.verify_ledger_chain(&owner, "ten_p16").unwrap().valid);

    // Pass 16: Wired IDurableSnapshotStore atomically persists on persist_configured_snapshot()!
    let (env, persisted) = kernel.persist_configured_snapshot().unwrap();
    assert!(persisted);
    assert_eq!(env.schema_version, 4);
    assert!(snap_path.exists());
    let _ = std::fs::remove_file(&snap_path);
}
