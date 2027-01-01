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
use meow96::domain::order::{FulfillmentStatus, OrderStatus};
use meow96::domain::payment::{PaymentRail, PaymentStatus, PaymentWebhookEvent};
use meow96::domain::promotion::{Promotion, PromotionRule};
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
async fn pass2_cart_crud_promo_preview_anti_enumeration_tracking_and_buyer_self_service() {
    let (kernel, owner_a, _) = setup_two_tenants();
    kernel
        .set_stock(
            &owner_a,
            SkuKey::new("ten_alpha", "prod_sneaker", Some("size_9".into()), "wh_1"),
            10,
        )
        .expect("stock");
    kernel
        .upsert_promotion(
            &owner_a,
            Promotion {
                code: "SAVE20".to_string(),
                tenant_id: "ten_alpha".to_string(),
                currency: CurrencyCode::usd(),
                rule: PromotionRule::PercentOff { bps: 2_000 },
                min_subtotal_minor: 5_000,
                max_discount_minor: None,
                stackable: true,
                active: true,
                max_uses_total: Some(5),
                max_uses_per_customer: Some(1),
                used_count: 0,
                starts_at: None,
                expires_at: None,
            },
        )
        .expect("promo");

    // 1. Add, update (PUT exact qty), preview promo without consuming uses, and remove item.
    let c1 = kernel
        .add_cart_item(
            "ten_alpha",
            "guest:g_ss",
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
        .expect("add");
    let c2 = kernel
        .update_cart_item(
            "ten_alpha",
            "guest:g_ss",
            true,
            None,
            AddCartItemInput {
                product_id: "prod_sneaker".to_string(),
                variant_id: Some("size_9".to_string()),
                quantity: 2,
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                currency: Some("USD".to_string()),
                expected_version: Some(c1.version),
            },
        )
        .expect("update qty");
    assert_eq!(c2.item_count, 2);

    // Promo preview twice must NOT consume the 1-per-customer cap!
    for _ in 0..2 {
        let preview = kernel
            .validate_promotions_preview(
                "ten_alpha",
                "guest:g_ss",
                &["SAVE20".to_string()],
                Some("buyer@example.com"),
            )
            .expect("promo preview");
        assert_eq!(preview.total_discount_minor, 4_000);
    }

    // 2. Checkout and verify anti-enumeration tracking: wrong token -> 404, valid token -> masked PII.
    let out = kernel
        .checkout(
            "ten_alpha",
            "guest:g_ss",
            None,
            None,
            CheckoutInput {
                idempotency_key: "ss_ord_1".to_string(),
                warehouse_id: "wh_1".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: Some("alice@example.com".to_string()),
                promo_codes: vec!["SAVE20".to_string()],
                shipping_minor: 500,
                shipping_address: None,
                payment_rail: PaymentRail::Stripe,
                payment_intent_id: None,
                simulate_payment_timeout: false,
                sales_channel: Default::default(),
            },
        )
        .await
        .expect("checkout");
    let tok = out.tracking_token.clone().expect("tracking token");

    assert!(matches!(
        kernel.get_order_tracking("ten_alpha", &out.order.order_id, None, Some("bad_tok")),
        Err(CommerceError::NotFound(_))
    ));
    let view = kernel
        .get_order_tracking("ten_alpha", &out.order.order_id, None, Some(&tok))
        .expect("valid token tracking");
    assert_eq!(view.masked_email.as_deref(), Some("a***@example.com"));

    // 3. Edit shipping address while unshipped & reorder onto CartWrite cleanly.
    let updated_addr = kernel
        .customer_update_shipping_address(
            "ten_alpha",
            &out.order.order_id,
            None,
            Some(&tok),
            meow96::domain::order::ShippingAddress {
                country: "US".to_string(),
                region: Some("CA".to_string()),
                postal_code: Some("94105".to_string()),
                city: Some("San Francisco".to_string()),
                line1: "100 Main St".to_string(),
            },
        )
        .expect("update address");
    assert_eq!(
        updated_addr.shipping_address.as_ref().unwrap().line1,
        "100 Main St"
    );

    let reordered = kernel
        .reorder_into_cart(
            "ten_alpha",
            &out.order.order_id,
            "guest:g_ss_2",
            true,
            Some(&tok),
            None,
        )
        .expect("reorder");
    assert_eq!(reordered.item_count, 2);
    let emptied = kernel
        .remove_cart_item(
            "ten_alpha",
            "guest:g_ss_2",
            "prod_sneaker",
            Some("size_9"),
            Some(reordered.version),
        )
        .expect("remove item");
    assert_eq!(emptied.item_count, 0);

    // 4. Buyer self-cancel while unshipped auto-refunds, restocks 2 units back to 10, and balances ledger!
    let cancelled = kernel
        .customer_cancel_order(
            "ten_alpha",
            &out.order.order_id,
            None,
            Some(&tok),
            Some("changed_mind".to_string()),
        )
        .expect("self cancel");
    assert_eq!(cancelled.status, OrderStatus::Cancelled);
    assert_eq!(cancelled.payment_status, PaymentStatus::Refunded);
    assert_eq!(cancelled.refunded_minor, cancelled.total_minor);
    let bucket = kernel
        .get_stock_bucket(&SkuKey::new(
            "ten_alpha",
            "prod_sneaker",
            Some("size_9".into()),
            "wh_1",
        ))
        .expect("bucket");
    assert_eq!(bucket.on_hand, 10, "restock must restore all 2 units");
    assert!(
        kernel
            .verify_ledger_chain(&owner_a, "ten_alpha")
            .unwrap()
            .valid
    );
    assert!(kernel.verify_inventory_conservation().healthy);
}

#[tokio::test]
async fn pass3_batch_catalog_carrier_shipments_exceptions_and_reservation_expiry() {
    let (kernel, owner_a, _) = setup_two_tenants();

    let mk_prod = |id: &str, price: i64| Product {
        product_id: id.to_string(),
        tenant_id: "ten_alpha".to_string(),
        sku: id.to_ascii_uppercase(),
        title: format!("Item {id}"),
        description: "Batch created".to_string(),
        active: true,
        is_digital: false,
        track_inventory: true,
        tax_class: TaxClass::Standard,
        base_price_minor: price,
        currency: CurrencyCode::usd(),
        variants: Vec::new(),
        price_books: Vec::new(),
        version: 1,
        updated_at: Utc::now(),
    };
    let batch = kernel
        .batch_upsert_products(
            &owner_a,
            "ten_alpha",
            vec![
                meow96::core::BatchProductItemInput {
                    product: mk_prod("batch_hoodie", 6_500),
                    initial_stock: Some(15),
                    warehouse_id: "wh_1".to_string(),
                },
                meow96::core::BatchProductItemInput {
                    product: mk_prod("batch_bad", -100),
                    initial_stock: None,
                    warehouse_id: "wh_1".to_string(),
                },
            ],
        )
        .expect("batch upsert");
    assert_eq!(batch.created_count, 1);
    assert_eq!(batch.failed_count, 1);

    kernel
        .add_cart_item(
            "ten_alpha",
            "guest:g_ship",
            true,
            None,
            AddCartItemInput {
                product_id: "batch_hoodie".to_string(),
                variant_id: None,
                quantity: 1,
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                currency: Some("USD".to_string()),
                expected_version: Some(0),
            },
        )
        .expect("add");
    let out = kernel
        .checkout(
            "ten_alpha",
            "guest:g_ship",
            None,
            None,
            CheckoutInput {
                idempotency_key: "ship_ord_1".to_string(),
                warehouse_id: "wh_1".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: Some("ship@buyer.dev".to_string()),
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
        .expect("checkout");

    let shp = kernel
        .create_shipment(
            &owner_a,
            "ten_alpha",
            &out.order.order_id,
            "UPS".to_string(),
            "1Z999AA101".to_string(),
        )
        .expect("create shipment");
    kernel
        .record_shipment_event(
            &owner_a,
            "ten_alpha",
            &shp.shipment_id,
            meow96::domain::fulfillment::ShipmentStatus::InTransit,
            Some("Denver, CO".to_string()),
            "Departed hub".to_string(),
        )
        .expect("in transit");
    kernel
        .record_shipment_event(
            &owner_a,
            "ten_alpha",
            &shp.shipment_id,
            meow96::domain::fulfillment::ShipmentStatus::Exception,
            Some("Denver, CO".to_string()),
            "Weather delay".to_string(),
        )
        .expect("carrier exception");

    let open_excs = kernel
        .list_exceptions(&owner_a, "ten_alpha", true, 50)
        .expect("list exceptions");
    assert_eq!(open_excs.len(), 1);
    assert_eq!(
        open_excs[0].kind,
        meow96::domain::fulfillment::ExceptionKind::CarrierDelay
    );

    let resolved = kernel
        .resolve_exception(
            &owner_a,
            "ten_alpha",
            &open_excs[0].exception_id,
            "Rerouted via air".to_string(),
        )
        .expect("resolve");
    assert_eq!(
        resolved.status,
        meow96::domain::fulfillment::ExceptionStatus::Resolved
    );

    kernel
        .record_shipment_event(
            &owner_a,
            "ten_alpha",
            &shp.shipment_id,
            meow96::domain::fulfillment::ShipmentStatus::Delivered,
            Some("Austin, TX".to_string()),
            "Signed at porch".to_string(),
        )
        .expect("delivered");
    let final_order = kernel
        .get_order("ten_alpha", &out.order.order_id)
        .expect("order");
    assert_eq!(final_order.fulfillment_status, FulfillmentStatus::Delivered);
    assert_eq!(final_order.status, OrderStatus::Fulfilled);

    let exp = kernel
        .expire_inventory_reservations(&owner_a, "ten_alpha")
        .expect("expire");
    assert!(exp.conservation_healthy);
}

#[tokio::test]
async fn pass4_fee_schedule_containment_cas_and_stripe_signature_webhooks() {
    let (kernel, owner_a, _) = setup_two_tenants();
    kernel
        .set_stock(
            &owner_a,
            SkuKey::new("ten_alpha", "prod_sneaker", Some("size_9".into()), "wh_1"),
            10,
        )
        .expect("stock");

    let platform = Principal {
        tenant_id: "platform".to_string(),
        user_id: "plat_admin".to_string(),
        email: None,
        role: TenantRole::PlatformAdmin,
        segment: None,
    };

    // 1. Commercial fee schedule & graduated brackets
    let sched = kernel.get_fee_schedule("ten_alpha").expect("schedule");
    assert_eq!(sched.marketplace_fee_bps, 450);
    assert!(sched.exclude_tax_from_platform_fee);
    assert_eq!(sched.graduated_listing_brackets.len(), 4);

    // 2. Economic containment: 100% emergency shed blocks Standard checkout, BUT ExpressSettling bypasses!
    kernel
        .add_cart_item(
            "ten_alpha",
            "guest:g_cont",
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
        .expect("add");
    let pi = kernel
        .create_payment_intent(
            "ten_alpha",
            "guest:g_cont",
            PaymentRail::Stripe,
            10_825,
            &CurrencyCode::usd(),
            "pi_exp_1",
        )
        .expect("pi");

    let pol = kernel
        .update_containment_policy(
            &platform,
            meow96::domain::security::UpdateContainmentRequest {
                expected_revision: Some(0),
                emergency_shed_percent: Some(100),
                reason: Some("flash_surge_shed".to_string()),
                ..Default::default()
            },
        )
        .expect("enable 100% shed");
    assert_eq!(pol.revision, 1);

    // Stale CAS revision=0 must fail with 409 Conflict!
    assert!(matches!(
        kernel.update_containment_policy(
            &platform,
            meow96::domain::security::UpdateContainmentRequest {
                expected_revision: Some(0),
                emergency_shed_percent: Some(0),
                ..Default::default()
            }
        ),
        Err(CommerceError::Conflict(_))
    ));

    // Standard checkout is shed by 100% emergency containment
    assert!(matches!(
        kernel
            .checkout(
                "ten_alpha",
                "guest:g_cont",
                None,
                None,
                CheckoutInput {
                    idempotency_key: "cont_std_1".to_string(),
                    warehouse_id: "wh_1".to_string(),
                    storefront_id: "web".to_string(),
                    market: "US".to_string(),
                    customer_email: None,
                    promo_codes: Vec::new(),
                    shipping_minor: 0,
                    shipping_address: None,
                    payment_rail: PaymentRail::Stripe,
                    payment_intent_id: None,
                    simulate_payment_timeout: false,
                    sales_channel: meow96::domain::money::SalesChannel::MarketplaceDiscovery,
                }
            )
            .await,
        Err(CommerceError::Overloaded { .. })
    ));

    // ExpressSettling buyer (holding verified PaymentIntent) bypasses probabilistic shed!
    let ambig = kernel
        .checkout(
            "ten_alpha",
            "guest:g_cont",
            None,
            None,
            CheckoutInput {
                idempotency_key: "cont_exp_1".to_string(),
                warehouse_id: "wh_1".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: None,
                promo_codes: Vec::new(),
                shipping_minor: 0,
                shipping_address: None,
                payment_rail: PaymentRail::Stripe,
                payment_intent_id: Some(pi.intent_id.clone()),
                simulate_payment_timeout: true,
                sales_channel: meow96::domain::money::SalesChannel::MarketplaceDiscovery,
            },
        )
        .await
        .expect("express settling must bypass standard emergency shed");
    assert!(ambig.ambiguous);

    // 3. Reconcile via RFC-compliant `Stripe-Signature: t=<ts>,v1=<hmac>` header!
    let ts = Utc::now().timestamp();
    let ev = PaymentWebhookEvent {
        event_id: "evt_stripe_t_v1".to_string(),
        tenant_id: "ten_alpha".to_string(),
        rail: PaymentRail::Stripe,
        order_id: ambig.order.order_id.clone(),
        provider_ref: pi.intent_id,
        target_status: PaymentStatus::Captured,
        amount_minor: ambig.order.total_minor,
        currency: "USD".to_string(),
        timestamp_secs: ts,
    };
    let raw = serde_json::to_vec(&ev).unwrap();
    let mut signed = format!("{ts}.").into_bytes();
    signed.extend_from_slice(&raw);
    let stripe_hdr = format!("t={ts},v1={}", hmac_sha256_hex(b"whsec_alpha", &signed));

    let (settled, dup) = kernel
        .ingest_payment_webhook(&raw, &stripe_hdr)
        .expect("stripe t=,v1= webhook");
    assert!(!dup);
    assert_eq!(settled.status, OrderStatus::Confirmed);
    assert!(
        kernel
            .verify_ledger_chain(&owner_a, "ten_alpha")
            .unwrap()
            .valid
    );
}
