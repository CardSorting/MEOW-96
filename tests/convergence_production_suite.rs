// [LAYER: UI]
//! Production Convergence Verification Suite:
//! 1. SQLite WAL persistence & simulated process-restart durability (`IOrderStore`, `IInventoryStore`, `ILedgerStore`).
//! 2. Live `StripeSandboxPaymentGateway` HTTP integration against a local mock Stripe API server.
//! 3. Live async `OutboxWebhookDispatcher` HTTP delivery, HMAC verification, exponential backoff, DLQ & SSRF guard.
//! 4. Live `axum + tokio` HTTP load/soak benchmark measuring real p50/p95/p99 latency & invariants.

use std::net::IpAddr;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use axum::extract::State;
use axum::http::{HeaderMap, StatusCode};
use axum::routing::post;
use axum::{Json, Router};
use chrono::Utc;
use meow96::core::{
    ActivatePilotInput, AddCartItemInput, ApproveMerchantLiveInput, CheckoutInput,
    CreateTenantInput, RefundInput, UpdateTenantBillingInput,
};
use meow96::domain::breakwater::{ConnectChargeMode, MerchantVerificationEvidence};
use meow96::domain::catalog::{Product, ProductVariant};
use meow96::domain::checkout::CheckoutAdmissionConfig;
use meow96::domain::fulfillment::{
    sign_commerce_event_payload, CommerceEventKind, WebhookEndpointRecord,
    MAX_OUTBOX_DELIVERY_ATTEMPTS,
};
use meow96::domain::interfaces::{
    ICatalogStore, IInventoryStore, ILedgerStore, IOpsStore, IOrderStore, ITenantStore,
};
use meow96::domain::inventory::SkuKey;
use meow96::domain::money::{CurrencyCode, TaxClass};
use meow96::domain::payment::PaymentRail;
use meow96::domain::tenant::{Principal, TenantRole};
use meow96::infrastructure::{
    is_forbidden_ssrf_ip, OutboxDispatcherConfig, OutboxWebhookDispatcher, PartitionedOpsStore,
    SqliteCatalogStore, SqliteInventoryStore, SqliteLedgerStore, SqliteOrderStore,
    SqliteStoreHandle, SqliteTenantStore, StripeSandboxConfig, TenantRegistryStore,
};
use meow96::ui::build_router;
use meow96::{build_kernel, build_kernel_with_options, KernelRuntimeOptions};
use serde_json::json;
use uuid::Uuid;

fn owner_principal(tenant_id: &str) -> Principal {
    Principal {
        tenant_id: tenant_id.to_string(),
        user_id: "owner_conv".to_string(),
        email: Some("owner@meow96.local".to_string()),
        role: TenantRole::TenantOwner,
        segment: None,
    }
}

fn seed_tenant_and_product(
    kernel: &meow96::core::CommerceKernel,
    tenant_id: &str,
    slug: &str,
    stock: i64,
) -> Principal {
    kernel
        .create_tenant(CreateTenantInput {
            tenant_id: tenant_id.to_string(),
            slug: slug.to_string(),
            display_name: "Convergence Flagship".to_string(),
            default_currency: "USD".to_string(),
            default_tax_bps: 800,
            tax_rules: Vec::new(),
            shipping_taxable: false,
            platform_fee_bps: 250,
            webhook_secret: Some("whsec_convergence_test".to_string()),
            quota: None,
        })
        .expect("create tenant");
    let owner = owner_principal(tenant_id);
    kernel
        .upsert_product(
            &owner,
            Product {
                product_id: "prod_conv".to_string(),
                tenant_id: tenant_id.to_string(),
                sku: "CONV-1".to_string(),
                title: "Convergence Jacket".to_string(),
                description: "Production convergence test SKU".to_string(),
                currency: CurrencyCode::usd(),
                base_price_minor: 5_000,
                tax_class: TaxClass::Standard,
                is_digital: false,
                track_inventory: true,
                active: true,
                variants: vec![ProductVariant {
                    variant_id: "var_M".to_string(),
                    sku: "CONV-M".to_string(),
                    label: "Medium".to_string(),
                    price_minor: 5_000,
                    min_qty: 1,
                    max_qty: Some(10),
                    retired: false,
                    version: 1,
                }],
                price_books: Vec::new(),
                version: 1,
                updated_at: Utc::now(),
            },
        )
        .expect("upsert product");
    kernel
        .set_stock(
            &owner,
            SkuKey::new(tenant_id, "prod_conv", Some("var_M".to_string()), "wh_1"),
            stock,
        )
        .expect("set stock");
    owner
}

#[tokio::test]
async fn sqlite_wal_adapters_persist_orders_inventory_and_ledger_across_restart() {
    let db_path = std::env::temp_dir().join(format!("meow96_conv_{}.sqlite", Uuid::new_v4()));
    let db_path_str = db_path.to_string_lossy().to_string();

    // Process 1: Run checkout and store credit against SQLite WAL adapters.
    let order_id = {
        let bundle = build_kernel_with_options(KernelRuntimeOptions {
            sqlite_path: Some(db_path_str.clone()),
            ..Default::default()
        })
        .expect("build sqlite kernel");
        let kernel = bundle.kernel;
        let owner = seed_tenant_and_product(&kernel, "ten_sql", "sql-store", 25);

        kernel
            .issue_store_credit(
                &owner,
                "ten_sql",
                "user:buyer_sql",
                CurrencyCode::usd(),
                1_500,
                "welcome_credit",
            )
            .expect("issue store credit");

        kernel
            .add_cart_item(
                "ten_sql",
                "user:buyer_sql",
                false,
                None,
                AddCartItemInput {
                    product_id: "prod_conv".to_string(),
                    variant_id: Some("var_M".to_string()),
                    quantity: 3,
                    storefront_id: "web".to_string(),
                    market: "US".to_string(),
                    currency: Some("USD".to_string()),
                    expected_version: None,
                },
            )
            .expect("add cart item");

        let outcome = kernel
            .checkout(
                "ten_sql",
                "user:buyer_sql",
                Some("buyer_sql".to_string()),
                None,
                CheckoutInput {
                    idempotency_key: "sql_idem_1".to_string(),
                    warehouse_id: "wh_1".to_string(),
                    storefront_id: "web".to_string(),
                    market: "US".to_string(),
                    customer_email: Some("buyer@meow96.local".to_string()),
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
            .expect("sqlite checkout");
        assert!(kernel.verify_inventory_conservation().healthy);
        assert!(
            kernel
                .verify_ledger_chain(&owner, "ten_sql")
                .expect("verify ledger")
                .valid
        );
        outcome.order.order_id
    };

    // Process 2: Re-open the exact same SQLite file with a fresh WAL R/W split pool and verify all stores survive restart.
    let reopened = SqliteStoreHandle::open(&db_path).expect("reopen sqlite db");
    assert_eq!(reopened.reader_pool_size(), 4);
    let tenant_store = SqliteTenantStore::new(reopened.clone());
    let catalog_store = SqliteCatalogStore::new(reopened.clone());
    let order_store = SqliteOrderStore::new(reopened.clone());
    let inv_store = SqliteInventoryStore::new(reopened.clone());
    let ledger_store = SqliteLedgerStore::new(reopened);

    assert_eq!(
        tenant_store
            .get_tenant_by_slug("sql-store")
            .expect("tenant persisted across restart")
            .tenant_id,
        "ten_sql"
    );
    assert_eq!(
        catalog_store
            .get_product("ten_sql", "prod_conv")
            .expect("catalog product persisted across restart")
            .sku,
        "CONV-1"
    );

    let persisted_order = order_store
        .get_order("ten_sql", &order_id)
        .expect("order persisted across restart");
    assert_eq!(persisted_order.idempotency_key, "sql_idem_1");
    assert!(order_store
        .find_by_idempotency("ten_sql", "user:buyer_sql", "sql_idem_1")
        .is_some());

    let bucket = inv_store
        .get_bucket(&SkuKey::new(
            "ten_sql",
            "prod_conv",
            Some("var_M".to_string()),
            "wh_1",
        ))
        .expect("bucket persisted");
    assert_eq!(bucket.on_hand, 22);
    assert_eq!(bucket.committed_total, 3);
    assert_eq!(bucket.reserved, 0);
    assert!(inv_store.verify_conservation().healthy);

    let ledger_report = ledger_store.verify_tenant_chain("ten_sql");
    assert!(ledger_report.valid);
    assert!(ledger_report.entries_checked >= 2);
    assert_eq!(
        ledger_store.get_store_credit_balance("ten_sql", "user:buyer_sql", &CurrencyCode::usd()),
        1_500
    );

    let _ = std::fs::remove_file(&db_path);
    let _ = std::fs::remove_file(format!("{db_path_str}-wal"));
    let _ = std::fs::remove_file(format!("{db_path_str}-shm"));
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn stripe_sandbox_gateway_executes_real_http_settle_and_refund() {
    #[derive(Clone)]
    struct MockStripeState {
        expected_auth: String,
        auth_ok: Arc<AtomicUsize>,
        idem_ok: Arc<AtomicUsize>,
        refunds: Arc<AtomicUsize>,
    }

    let fixture_key = format!("mock_stripe_fixture_{}", Uuid::new_v4().simple());
    let state = MockStripeState {
        expected_auth: format!("Bearer {fixture_key}"),
        auth_ok: Arc::new(AtomicUsize::new(0)),
        idem_ok: Arc::new(AtomicUsize::new(0)),
        refunds: Arc::new(AtomicUsize::new(0)),
    };
    let app = Router::new()
        .route(
            "/v1/payment_intents",
            post(
                |State(st): State<MockStripeState>, headers: HeaderMap| async move {
                    if headers.get("authorization").and_then(|v| v.to_str().ok())
                        == Some(st.expected_auth.as_str())
                    {
                        st.auth_ok.fetch_add(1, Ordering::Relaxed);
                    }
                    if headers.get("idempotency-key").is_some() {
                        st.idem_ok.fetch_add(1, Ordering::Relaxed);
                    }
                    (
                        StatusCode::OK,
                        Json(json!({
                            "id": format!("pi_live_{}", Uuid::new_v4().simple()),
                            "status": "succeeded"
                        })),
                    )
                },
            ),
        )
        .route(
            "/v1/refunds",
            post(
                |State(st): State<MockStripeState>, headers: HeaderMap| async move {
                    if headers.get("idempotency-key").is_some() {
                        st.idem_ok.fetch_add(1, Ordering::Relaxed);
                    }
                    st.refunds.fetch_add(1, Ordering::Relaxed);
                    (
                        StatusCode::OK,
                        Json(json!({
                            "id": format!("re_live_{}", Uuid::new_v4().simple()),
                            "status": "succeeded"
                        })),
                    )
                },
            ),
        )
        .with_state(state.clone());

    let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
        .await
        .expect("bind mock stripe");
    let addr = listener.local_addr().expect("local addr");
    let server = tokio::spawn(async move {
        let _ = axum::serve(listener, app).await;
    });

    let bundle = build_kernel_with_options(KernelRuntimeOptions {
        stripe_sandbox: Some(StripeSandboxConfig {
            secret_key: fixture_key,
            api_base_url: format!("http://{addr}"),
            timeout_ms: 3_000,
        }),
        ..Default::default()
    })
    .expect("build stripe sandbox kernel");
    let kernel = bundle.kernel;
    let owner = seed_tenant_and_product(&kernel, "ten_stripe", "stripe-store", 10);

    kernel
        .add_cart_item(
            "ten_stripe",
            "user:buyer_s",
            false,
            None,
            AddCartItemInput {
                product_id: "prod_conv".to_string(),
                variant_id: Some("var_M".to_string()),
                quantity: 1,
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                currency: Some("USD".to_string()),
                expected_version: None,
            },
        )
        .expect("add cart item");

    // Project Breakwater default: live Stripe gateway MUST admit $0 and send 0 HTTP requests!
    let blocked = kernel
        .checkout(
            "ten_stripe",
            "user:buyer_s",
            Some("buyer_s".to_string()),
            None,
            CheckoutInput {
                idempotency_key: "stripe_blocked_default".to_string(),
                warehouse_id: "wh_1".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: Some("buyer@meow96.local".to_string()),
                promo_codes: Vec::new(),
                shipping_minor: 0,
                shipping_address: None,
                payment_rail: PaymentRail::Stripe,
                payment_intent_id: None,
                simulate_payment_timeout: false,
                sales_channel: Default::default(),
            },
        )
        .await;
    assert!(
        blocked.is_err(),
        "default $0 policy must deny live Stripe checkout"
    );
    assert_eq!(state.auth_ok.load(Ordering::Relaxed), 0);

    // Operator funds pilot & explicitly approves merchant + Connect destination -> live HTTP succeeds!
    let admin = Principal {
        tenant_id: "platform".to_string(),
        user_id: "plat_admin".to_string(),
        email: None,
        role: TenantRole::PlatformAdmin,
        segment: None,
    };
    kernel
        .update_tenant_billing_profile(
            &admin,
            "ten_stripe",
            UpdateTenantBillingInput {
                plan_tier: Default::default(),
                subscription_status: meow96::domain::tenant::SubscriptionStatus::Active,
                connect_account_id: Some("acct_conv_live_01".to_string()),
                connect_charges_enabled: true,
                connect_payouts_enabled: true,
                cancel_at_period_end: false,
            },
        )
        .expect("configure connect account");
    kernel
        .activate_breakwater_pilot(
            &admin,
            ActivatePilotInput {
                expected_policy_version: None,
                funding_ref: "fund_conv_sandbox".to_string(),
                owner_approval_ref: "eo_sandbox_test".to_string(),
                funded_capital_minor: 50_000,
                legacy_outstanding_principal_minor: 0,
                fee_contingency_minor: 5_000,
                currency: "USD".to_string(),
                charge_mode: ConnectChargeMode::DestinationCharge,
                global_budget_minor: 20_000,
                max_order_minor: 10_000,
                default_seller_budget_minor: 10_000,
                default_linked_group_budget_minor: 10_000,
                expires_at: Utc::now() + chrono::Duration::hours(24),
                velocity_thresholds: None,
                reason: "convergence sandbox mock stripe test".to_string(),
            },
        )
        .expect("activate pilot");
    kernel
        .approve_merchant_live_payments(
            &admin,
            "ten_stripe",
            ApproveMerchantLiveInput {
                approved_connect_account_id: "acct_conv_live_01".to_string(),
                charge_mode: ConnectChargeMode::DestinationCharge,
                losses_controller: Default::default(),
                fee_payer: Default::default(),
                can_accept_live_payments: true,
                can_receive_platform_payouts: false,
                linked_group_id: None,
                owner_user_ids: vec!["owner_conv".to_string()],
                owner_emails: vec!["owner@meow96.local".to_string()],
                seller_budget_minor: 10_000,
                max_order_minor: 10_000,
                approved_product_ids: vec!["prod_conv".to_string()],
                verification_evidence: MerchantVerificationEvidence {
                    business_verified: true,
                    product_verified: true,
                    pricing_verified: true,
                    fulfillment_evidence_ref: Some("ev_conv_ok".to_string()),
                    notes: "sandbox fixture".to_string(),
                },
                opening_fee_receipt: Some(
                    meow96::domain::breakwater::StorefrontOpeningFeeReceipt {
                        payment_ref: "pi_open_conv_01".to_string(),
                        paid_minor: 4_900,
                        currency: CurrencyCode::usd(),
                        settled: true,
                        disputed: false,
                        settled_at: Utc::now() - chrono::Duration::days(10),
                    },
                ),
                reason: "sandbox approval".to_string(),
            },
        )
        .expect("approve merchant");

    let outcome = kernel
        .checkout(
            "ten_stripe",
            "user:buyer_s",
            Some("buyer_s".to_string()),
            None,
            CheckoutInput {
                idempotency_key: "stripe_live_1".to_string(),
                warehouse_id: "wh_1".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: Some("buyer@meow96.local".to_string()),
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
        .expect("live stripe checkout");

    assert!(outcome
        .order
        .payment_intent_id
        .as_deref()
        .unwrap_or("")
        .starts_with("pi_live_"));

    kernel
        .refund_order(
            &owner,
            "ten_stripe",
            &outcome.order.order_id,
            RefundInput {
                idempotency_key: "refund_live_1".to_string(),
                lines: Vec::new(),
                amount_minor: Some(1_000),
                reason: "partial_refund_test".to_string(),
                restock: false,
                to_store_credit: false,
            },
        )
        .expect("live stripe refund");

    assert_eq!(state.auth_ok.load(Ordering::Relaxed), 1);
    assert_eq!(state.idem_ok.load(Ordering::Relaxed), 2);
    assert_eq!(state.refunds.load(Ordering::Relaxed), 1);
    server.abort();
}

#[tokio::test]
async fn outbox_webhook_dispatcher_delivers_verifies_hmac_backs_off_and_enforces_ssrf() {
    #[derive(Clone)]
    struct ReceiverState {
        fail_mode: Arc<AtomicUsize>,
        received_valid_sig: Arc<AtomicUsize>,
    }

    let receiver_state = ReceiverState {
        fail_mode: Arc::new(AtomicUsize::new(0)),
        received_valid_sig: Arc::new(AtomicUsize::new(0)),
    };

    let app = Router::new()
        .route(
            "/webhook",
            post(
                |State(st): State<ReceiverState>, headers: HeaderMap, body: String| async move {
                    if st.fail_mode.load(Ordering::Relaxed) == 1 {
                        return StatusCode::INTERNAL_SERVER_ERROR;
                    }
                    let event_id = headers
                        .get("x-meow96-event-id")
                        .and_then(|v| v.to_str().ok())
                        .unwrap_or("");
                    let sig = headers
                        .get("x-meow96-signature")
                        .and_then(|v| v.to_str().ok())
                        .unwrap_or("");
                    let expected =
                        sign_commerce_event_payload("whsec_convergence_test", event_id, &body);
                    if sig == expected {
                        st.received_valid_sig.fetch_add(1, Ordering::Relaxed);
                    }
                    StatusCode::OK
                },
            ),
        )
        .with_state(receiver_state.clone());

    let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
        .await
        .expect("bind webhook receiver");
    let addr = listener.local_addr().expect("local addr");
    let server = tokio::spawn(async move {
        let _ = axum::serve(listener, app).await;
    });

    // Build shared stores directly to verify dispatcher behavior deterministically.
    let tenants = Arc::new(TenantRegistryStore::new());
    let ops = Arc::new(PartitionedOpsStore::new());
    let bundle = build_kernel_with_options(KernelRuntimeOptions {
        outbox_dispatcher: OutboxDispatcherConfig {
            timeout_ms: 2_000,
            base_backoff_ms: 10,
            max_backoff_ms: 50,
            max_events_per_tenant: 50,
            max_concurrent_deliveries: 8,
            allow_loopback_for_tests: true,
        },
        ..Default::default()
    })
    .expect("build kernel");

    // 0) Verify connect-time DNS-rebinding IP classifier blocks all private/loopback/link-local/mapped IPs.
    for blocked in [
        "127.0.0.1",
        "10.0.0.1",
        "172.16.5.1",
        "192.168.1.1",
        "169.254.169.254",
        "100.64.0.1",
        "::1",
        "fc00::1",
        "fe80::1",
        "::ffff:127.0.0.1",
        "::ffff:169.254.169.254",
    ] {
        let ip: IpAddr = blocked.parse().expect("valid ip");
        assert!(is_forbidden_ssrf_ip(ip), "expected {blocked} to be blocked");
    }
    for allowed in ["1.1.1.1", "8.8.8.8", "2606:4700:4700::1111"] {
        let ip: IpAddr = allowed.parse().expect("valid ip");
        assert!(
            !is_forbidden_ssrf_ip(ip),
            "expected {allowed} to be allowed"
        );
    }

    // 1) Verify production SSRF guard rejects loopback endpoints by default.
    let prod_dispatcher = OutboxWebhookDispatcher::new(
        tenants.clone(),
        ops.clone(),
        OutboxDispatcherConfig::default(),
    )
    .expect("prod dispatcher");

    let _ = tenants.create_tenant(meow96::domain::tenant::Tenant {
        tenant_id: "ten_wh".to_string(),
        slug: "wh-store".to_string(),
        display_name: "WH Store".to_string(),
        status: meow96::domain::tenant::TenantStatus::Active,
        quarantine_reason: None,
        default_currency: CurrencyCode::usd(),
        default_tax_bps: 0,
        tax_rules: Vec::new(),
        shipping_taxable: false,
        platform_fee_bps: 250,
        webhook_secret: "whsec_convergence_test".to_string(),
        quota: Default::default(),
        created_at: Utc::now(),
        updated_at: Utc::now(),
    });
    let now = Utc::now();
    ops.save_webhook_endpoint(WebhookEndpointRecord {
        endpoint_id: "whep_local".to_string(),
        tenant_id: "ten_wh".to_string(),
        target_url: format!("http://{addr}/webhook"),
        subscribed_events: vec![CommerceEventKind::OrderConfirmed],
        secret_hash: "hash".to_string(),
        secret_last4: "test".to_string(),
        active: true,
        created_at: now,
        updated_at: now,
    })
    .expect("save webhook endpoint");

    let payload = r#"{"order_id":"ord_1"}"#.to_string();
    let sig = sign_commerce_event_payload("whsec_convergence_test", "cev_1", &payload);
    ops.append_outbox_event(meow96::domain::fulfillment::CommerceEventRecord {
        event_id: "cev_1".to_string(),
        tenant_id: "ten_wh".to_string(),
        kind: CommerceEventKind::OrderConfirmed,
        aggregate_id: "ord_1".to_string(),
        payload_json: payload.clone(),
        signature_hmac_sha256: sig,
        acked: false,
        created_at: now,
        acked_at: None,
        delivery_attempts: 0,
        last_error: None,
        dead_lettered: false,
    });

    let ssrf_rep = prod_dispatcher.dispatch_once().await;
    assert_eq!(ssrf_rep.events_nacked, 1);
    assert_eq!(ssrf_rep.events_delivered_acked, 0);

    // 2) Now dispatch with test-mode loopback allowed -> 200 OK & valid HMAC -> auto-acked.
    let test_dispatcher = OutboxWebhookDispatcher::new(
        tenants.clone(),
        ops.clone(),
        OutboxDispatcherConfig {
            timeout_ms: 2_000,
            base_backoff_ms: 15,
            max_backoff_ms: 50,
            max_events_per_tenant: 50,
            max_concurrent_deliveries: 8,
            allow_loopback_for_tests: true,
        },
    )
    .expect("test dispatcher");

    let ok_rep = test_dispatcher.dispatch_once().await;
    assert_eq!(ok_rep.events_delivered_acked, 1);
    assert_eq!(receiver_state.received_valid_sig.load(Ordering::Relaxed), 1);
    assert!(ops.list_outbox_events("ten_wh", true, 10).is_empty());

    // 3) Failure mode -> nack, backoff skip, then DLQ at MAX_OUTBOX_DELIVERY_ATTEMPTS.
    receiver_state.fail_mode.store(1, Ordering::Relaxed);
    let sig2 = sign_commerce_event_payload("whsec_convergence_test", "cev_fail", &payload);
    ops.append_outbox_event(meow96::domain::fulfillment::CommerceEventRecord {
        event_id: "cev_fail".to_string(),
        tenant_id: "ten_wh".to_string(),
        kind: CommerceEventKind::OrderConfirmed,
        aggregate_id: "ord_fail".to_string(),
        payload_json: payload,
        signature_hmac_sha256: sig2,
        acked: false,
        created_at: now,
        acked_at: None,
        delivery_attempts: 0,
        last_error: None,
        dead_lettered: false,
    });

    let first_fail = test_dispatcher.dispatch_once().await;
    assert_eq!(first_fail.events_nacked, 1);
    // Immediate retry should be skipped by exponential backoff.
    let skipped = test_dispatcher.dispatch_once().await;
    assert_eq!(skipped.events_skipped_backoff, 1);

    for _ in 1..MAX_OUTBOX_DELIVERY_ATTEMPTS {
        tokio::time::sleep(Duration::from_millis(60)).await;
        let _ = test_dispatcher.dispatch_once().await;
    }
    let all_events = ops.list_outbox_events("ten_wh", false, 10);
    let failed_ev = all_events
        .iter()
        .find(|e| e.event_id == "cev_fail")
        .expect("cev_fail present");
    assert!(failed_ev.dead_lettered);

    drop(bundle);
    server.abort();
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn live_axum_http_soak_benchmark_measures_p95_p99_and_preserves_invariants() {
    let duration_secs = std::env::var("MEOW96_SOAK_SECS")
        .ok()
        .and_then(|v| v.parse::<u64>().ok())
        .unwrap_or(2)
        .clamp(1, 600);
    let concurrency = std::env::var("MEOW96_SOAK_CONCURRENCY")
        .ok()
        .and_then(|v| v.parse::<usize>().ok())
        .unwrap_or(8)
        .clamp(1, 64);

    let kernel = build_kernel(CheckoutAdmissionConfig::default());
    let owner = seed_tenant_and_product(&kernel, "ten_soak", "soak-store", 100_000);
    let app = build_router(kernel.clone());

    let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
        .await
        .expect("bind soak server");
    let addr = listener.local_addr().expect("soak addr");
    let server = tokio::spawn(async move {
        let _ = axum::serve(listener, app).await;
    });

    let base_url = format!("http://{addr}");
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(5))
        .build()
        .expect("soak client");
    let deadline = Instant::now() + Duration::from_secs(duration_secs);
    let server_errors = Arc::new(AtomicUsize::new(0));
    let completed_orders = Arc::new(AtomicUsize::new(0));

    let mut handles = Vec::with_capacity(concurrency);
    for worker_id in 0..concurrency {
        let client = client.clone();
        let base_url = base_url.clone();
        let server_errors = server_errors.clone();
        let completed_orders = completed_orders.clone();
        handles.push(tokio::spawn(async move {
            let mut latencies_us: Vec<u64> = Vec::with_capacity(512);
            let mut iter = 0usize;
            while Instant::now() < deadline {
                let guest = format!("soak_guest_{worker_id}_{iter}");
                let started = Instant::now();

                let r1 = client
                    .get(format!("{base_url}/api/v1/stores/soak-store/products"))
                    .send()
                    .await;
                if let Ok(resp) = r1 {
                    if resp.status().is_server_error() {
                        server_errors.fetch_add(1, Ordering::Relaxed);
                    }
                } else {
                    server_errors.fetch_add(1, Ordering::Relaxed);
                }

                let r2 = client
                    .post(format!("{base_url}/api/v1/stores/soak-store/cart/items"))
                    .header("x-guest-token", &guest)
                    .json(&json!({
                        "product_id": "prod_conv",
                        "variant_id": "var_M",
                        "quantity": 1,
                        "storefront_id": "web",
                        "market": "US"
                    }))
                    .send()
                    .await;
                if let Ok(resp) = r2 {
                    if resp.status().is_server_error() {
                        server_errors.fetch_add(1, Ordering::Relaxed);
                    }
                } else {
                    server_errors.fetch_add(1, Ordering::Relaxed);
                }

                let r3 = client
                    .post(format!("{base_url}/api/v1/stores/soak-store/checkout"))
                    .header("x-guest-token", &guest)
                    .header("idempotency-key", format!("soak_chk_{worker_id}_{iter}"))
                    .json(&json!({
                        "idempotency_key": format!("soak_chk_{worker_id}_{iter}"),
                        "warehouse_id": "wh_1",
                        "customer_email": format!("soak{worker_id}@meow96.local"),
                        "promo_codes": [],
                        "payment_rail": "stripe"
                    }))
                    .send()
                    .await;
                if let Ok(resp) = r3 {
                    if resp.status().is_success() {
                        completed_orders.fetch_add(1, Ordering::Relaxed);
                    } else if resp.status().is_server_error() {
                        server_errors.fetch_add(1, Ordering::Relaxed);
                    }
                } else {
                    server_errors.fetch_add(1, Ordering::Relaxed);
                }

                latencies_us.push(started.elapsed().as_micros() as u64);
                iter += 1;
            }
            latencies_us
        }));
    }

    let mut all_latencies: Vec<u64> = Vec::new();
    for h in handles {
        all_latencies.extend(h.await.expect("soak worker join"));
    }
    all_latencies.sort_unstable();
    let total_flows = all_latencies.len().max(1);
    let p50 = all_latencies[total_flows / 2];
    let p95 = all_latencies[(total_flows * 95) / 100];
    let p99 = all_latencies[(total_flows * 99) / 100];
    let rps = (total_flows as f64 * 3.0) / (duration_secs as f64);

    println!(
        "MEOW96 LIVE HTTP SOAK: duration={}s concurrency={} flows={} orders={} rps={:.1} p50={}us p95={}us p99={}us errors={}",
        duration_secs,
        concurrency,
        total_flows,
        completed_orders.load(Ordering::Relaxed),
        rps,
        p50,
        p95,
        p99,
        server_errors.load(Ordering::Relaxed)
    );

    assert_eq!(server_errors.load(Ordering::Relaxed), 0);
    assert!(completed_orders.load(Ordering::Relaxed) > 0);
    assert!(kernel.verify_inventory_conservation().healthy);
    assert!(
        kernel
            .verify_ledger_chain(&owner, "ten_soak")
            .expect("verify soak ledger")
            .valid
    );

    server.abort();
}
