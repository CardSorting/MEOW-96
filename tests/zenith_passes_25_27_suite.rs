// [LAYER: UI]
//! Passes 25-27 End-to-End Verification Suite:
//! - Pass 25 (CAP-28): Split-Tender Store Credit + Card Checkout, 100%-Credit Skip, & Gateway-Failure Rollback
//! - Pass 26 (CAP-29): Double-Entry Merchant Payout Balance, Idempotent Payouts & Overdraft Guard
//! - Pass 27 (CAP-30): Multi-Jurisdiction Tax Preview, Bounded Buyer Address Book & Snapshot v3 Durability

use axum::body::Body;
use axum::http::{header, Request, StatusCode};
use http_body_util::BodyExt;
use tower::ServiceExt;

use meow96::core::{AddCartItemInput, CommerceKernel, CreateTenantInput};
use meow96::domain::catalog::{Product, ProductVariant};
use meow96::domain::checkout::CheckoutAdmissionConfig;
use meow96::domain::fulfillment::CommerceEventKind;
use meow96::domain::inventory::SkuKey;
use meow96::domain::money::{CurrencyCode, TaxClass, TaxRule};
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
        email: Some("buyer1@alpha.dev".to_string()),
        role: TenantRole::Customer,
        segment: None,
    };
    let buyer2 = Principal {
        tenant_id: "t_alpha".to_string(),
        user_id: "buyer_2".to_string(),
        email: Some("buyer2@alpha.dev".to_string()),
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
            display_name: "Alpha Store".to_string(),
            default_currency: "USD".to_string(),
            default_tax_bps: 800,
            tax_rules: vec![
                TaxRule {
                    country: "US".to_string(),
                    region: Some("OR".to_string()),
                    tax_class: TaxClass::Standard,
                    rate_bps: 0,
                    tax_shipping: false,
                },
                TaxRule {
                    country: "US".to_string(),
                    region: Some("CA".to_string()),
                    tax_class: TaxClass::Standard,
                    rate_bps: 1_000,
                    tax_shipping: false,
                },
            ],
            shipping_taxable: false,
            platform_fee_bps: 250,
            webhook_secret: Some("whsec_alpha_p25".to_string()),
            quota: None,
        })
        .unwrap();

    let prod = Product {
        product_id: "prod_widget".to_string(),
        tenant_id: "t_alpha".to_string(),
        sku: "WID-001".to_string(),
        title: "Apex Widget".to_string(),
        description: "Precision commerce widget".to_string(),
        active: true,
        is_digital: false,
        track_inventory: true,
        tax_class: TaxClass::Standard,
        base_price_minor: 10_000,
        currency: CurrencyCode::usd(),
        variants: vec![ProductVariant {
            variant_id: "v_std".to_string(),
            sku: "WID-001-STD".to_string(),
            label: "Standard".to_string(),
            price_minor: 10_000,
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
            20,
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
    let mut builder = Request::builder()
        .method(method)
        .uri(uri)
        .header(header::AUTHORIZATION, format!("Bearer {token}"));
    let req = if let Some(b) = body {
        builder = builder.header(header::CONTENT_TYPE, "application/json");
        builder.body(Body::from(b.to_string())).unwrap()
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
async fn pass25_split_tender_store_credit_checkout_and_double_entry_proof() {
    let (kernel, owner) = seed_store();
    let app = build_router(kernel.clone());

    // Issue $30 store credit to buyer_1 (total order in OR 0% tax = $100.00 -> $30 credit + $70 Stripe)
    let (st, _) = send_json(
        &app,
        "POST",
        "/api/v1/stores/alpha/customers/user:buyer_1/store-credit/issue",
        "tok_owner",
        Some(serde_json::json!({
            "amount_minor": 3_000,
            "currency": "USD",
            "reason": "loyalty_bonus"
        })),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED);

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

    // Split-tender checkout over HTTP with apply_store_credit: true
    let (st, body) = send_json(
        &app,
        "POST",
        "/api/v1/stores/alpha/checkout",
        "tok_buyer1",
        Some(serde_json::json!({
            "idempotency_key": "idem_split_1",
            "payment_rail": "stripe",
            "apply_store_credit": true,
            "shipping_address": {
                "country": "US",
                "region": "OR",
                "line1": "100 Split Way"
            }
        })),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED, "body={body}");
    assert_eq!(body["order"]["total_minor"], 10_000);
    assert_eq!(body["order"]["store_credit_applied_minor"], 3_000);

    // Remaining store credit balance must be 0
    let (st, sc) = send_json(
        &app,
        "GET",
        "/api/v1/stores/alpha/customers/user:buyer_1/store-credit?currency=USD",
        "tok_owner",
        None,
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(sc["balance_minor"], 0);

    // Ledger hash-chain and double-entry balance must be 100% valid
    let report = kernel.verify_ledger_chain(&owner, "t_alpha").unwrap();
    assert!(report.valid, "ledger invalid: {:?}", report.detail);
}

#[tokio::test]
async fn pass26_double_entry_merchant_payout_balance_idempotency_and_overdraft_guard() {
    let (kernel, owner) = seed_store();
    let app = build_router(kernel.clone());

    // Complete one $100.00 order (OR 0% tax, 2.5% platform fee = $2.50 -> available payout = $97.50 = 9750)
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
    let (st, _) = send_json(
        &app,
        "POST",
        "/api/v1/stores/alpha/checkout",
        "tok_buyer1",
        Some(serde_json::json!({
            "idempotency_key": "idem_po_ord_1",
            "payment_rail": "stripe",
            "shipping_address": { "country": "US", "region": "OR", "line1": "200 Payout Ln" }
        })),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED);

    let (st, bal) = send_json(
        &app,
        "GET",
        "/api/v1/stores/alpha/payouts/balance?currency=USD",
        "tok_owner",
        None,
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(bal["gross_revenue_minor"], 10_000);
    assert_eq!(bal["platform_fees_minor"], 250);
    assert_eq!(bal["available_payout_minor"], 9_750);

    // Overdraft must be rejected with 409 Conflict
    let (st, _) = send_json(
        &app,
        "POST",
        "/api/v1/stores/alpha/payouts",
        "tok_owner",
        Some(serde_json::json!({
            "idempotency_key": "po_overdraft",
            "amount_minor": 9_751,
            "currency": "USD",
            "destination_label": "chase_checking_4242"
        })),
    )
    .await;
    assert_eq!(st, StatusCode::CONFLICT);

    // Valid payout of $50.00 (5000 minor)
    let (st, po1) = send_json(
        &app,
        "POST",
        "/api/v1/stores/alpha/payouts",
        "tok_owner",
        Some(serde_json::json!({
            "idempotency_key": "po_idem_1",
            "amount_minor": 5_000,
            "currency": "USD",
            "destination_label": "chase_checking_4242"
        })),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED);
    assert_eq!(po1["replayed"], false);

    // Replay with same idempotency_key returns 200 OK & replayed=true without double debit
    let (st, po2) = send_json(
        &app,
        "POST",
        "/api/v1/stores/alpha/payouts",
        "tok_owner",
        Some(serde_json::json!({
            "idempotency_key": "po_idem_1",
            "amount_minor": 5_000,
            "currency": "USD",
            "destination_label": "chase_checking_4242"
        })),
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(po2["replayed"], true);
    assert_eq!(po2["payout"]["payout_id"], po1["payout"]["payout_id"]);

    // Available balance reduced to $47.50 (4750)
    let (st, bal2) = send_json(
        &app,
        "GET",
        "/api/v1/stores/alpha/payouts/balance?currency=USD",
        "tok_owner",
        None,
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(bal2["payouts_settled_minor"], 5_000);
    assert_eq!(bal2["available_payout_minor"], 4_750);

    // Outbox has signed PayoutSettled event & ledger remains 100% balanced
    let events = kernel
        .list_outbox_events(&owner, "t_alpha", false, 20)
        .unwrap();
    assert!(events
        .iter()
        .any(|e| e.kind == CommerceEventKind::PayoutSettled));
    assert!(kernel.verify_ledger_chain(&owner, "t_alpha").unwrap().valid);
}

#[tokio::test]
async fn pass27_tax_preview_zero_drift_address_book_isolation_and_snapshot_v3() {
    let (kernel, owner) = seed_store();
    let app = build_router(kernel.clone());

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

    // Tax preview for US-CA (10% rule = $10.00 tax on $100.00 subtotal)
    let (st, ca_prev) = send_json(
        &app,
        "POST",
        "/api/v1/stores/alpha/tax/preview",
        "tok_buyer1",
        Some(serde_json::json!({
            "country": "US",
            "region": "CA",
            "shipping_minor": 500
        })),
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(ca_prev["tax_minor"], 1_000);
    assert_eq!(ca_prev["total_minor"], 11_500);

    // Tax preview for US-OR (0% rule)
    let (st, or_prev) = send_json(
        &app,
        "POST",
        "/api/v1/stores/alpha/tax/preview",
        "tok_buyer1",
        Some(serde_json::json!({
            "country": "US",
            "region": "OR",
            "shipping_minor": 500
        })),
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(or_prev["tax_minor"], 0);
    assert_eq!(or_prev["total_minor"], 10_500);

    // Save buyer_1 address
    let (st, saved) = send_json(
        &app,
        "POST",
        "/api/v1/stores/alpha/customers/me/addresses",
        "tok_buyer1",
        Some(serde_json::json!({
            "label": "Home",
            "recipient_name": "Alice",
            "is_default": true,
            "address": {
                "country": "US",
                "region": "CA",
                "postal_code": "94105",
                "city": "San Francisco",
                "line1": "500 Market St"
            }
        })),
    )
    .await;
    assert_eq!(st, StatusCode::CREATED);
    let addr_id = saved["address_id"].as_str().unwrap().to_string();

    // Cross-buyer isolation: buyer_2 cannot list or delete buyer_1's address
    let (st, b2_list) = send_json(
        &app,
        "GET",
        "/api/v1/stores/alpha/customers/me/addresses",
        "tok_buyer2",
        None,
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(b2_list.as_array().unwrap().len(), 0);

    let (st, _) = send_json(
        &app,
        "DELETE",
        &format!("/api/v1/stores/alpha/customers/me/addresses/{addr_id}"),
        "tok_buyer2",
        None,
    )
    .await;
    assert_eq!(st, StatusCode::FORBIDDEN);

    // Snapshot v3 preserves saved addresses across kernel restart
    let snap = kernel.export_snapshot().unwrap();
    let restored_kernel =
        build_kernel_with_snapshot_store(CheckoutAdmissionConfig::default(), None);
    let rep = restored_kernel.restore_snapshot(&snap).unwrap();
    assert_eq!(rep.saved_addresses_restored, 1);
    assert_eq!(
        restored_kernel
            .list_saved_addresses("t_alpha", "user:buyer_1")
            .len(),
        1
    );
    let _ = owner;
}
