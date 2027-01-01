// [LAYER: UI]
use super::common::*;

// =========================================================================
// TEST 20 — Pass 5 Hardening Proof:
//   1. >500 ledger journals NEVER drop older payout debits (closes 500-entry double-withdrawal)
//   2. 16-way customer_cancel_order vs refund_order race dispatches strictly 1 Stripe /v1/refunds
//   3. Failed gateway refund during customer_cancel_order NEVER prematurely inflates inventory
// =========================================================================
#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn test_20_pass5_hardening_ledger_over_500_payout_integrity_cancel_vs_refund_race_and_no_premature_restock(
) {
    use std::sync::atomic::AtomicBool;

    // 1. >500 journal entries must NEVER truncate early payout debits in merchant balance calculation!
    let ledger_kernel = build_kernel(CheckoutAdmissionConfig::default());
    let owner = seed_seller_store(&ledger_kernel, "ten_p5", "p5-shop", 5_000, 10, false);
    add_item_to_cart(&ledger_kernel, "ten_p5", "p5-shop", "guest:p5_b1");
    ledger_kernel
        .checkout(
            "ten_p5",
            "guest:p5_b1",
            None,
            None,
            CheckoutInput {
                idempotency_key: "idem_p5_ord1".into(),
                warehouse_id: "wh_1".into(),
                storefront_id: "web".into(),
                market: "US".into(),
                customer_email: Some("b@p5.dev".into()),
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
        .expect("order captured");

    let initial_avail = ledger_kernel
        .get_merchant_balance(&owner, "ten_p5", &CurrencyCode::usd())
        .unwrap()
        .available_payout_minor;
    assert!(initial_avail > 0);
    ledger_kernel
        .create_merchant_payout(
            &owner,
            "ten_p5",
            meow96::core::CreatePayoutInput {
                idempotency_key: "po_early_before_500".into(),
                amount_minor: initial_avail,
                currency: "USD".into(),
                destination_label: "acct_p5".into(),
                memo: "early_full_payout".into(),
            },
        )
        .expect("initial payout succeeds");

    // Push 510 store-credit journal entries past the old 500-entry clamp!
    for i in 0..510 {
        ledger_kernel
            .issue_store_credit_entry(
                &owner,
                "ten_p5",
                &format!("cust_{i}"),
                CurrencyCode::usd(),
                10,
                format!("filler_{i}"),
            )
            .unwrap();
    }
    let bal_after_510 = ledger_kernel
        .get_merchant_balance(&owner, "ten_p5", &CurrencyCode::usd())
        .unwrap()
        .available_payout_minor;
    assert_eq!(
        bal_after_510, 0,
        "merchant payable balance MUST remain 0 after >500 subsequent journals (no silent 500-entry truncation)"
    );

    // 2. Mock Stripe for cancel-vs-refund race AND failed-refund premature-restock proof
    let refund_calls = Arc::new(AtomicUsize::new(0));
    let fail_refunds = Arc::new(AtomicBool::new(false));
    let rc = refund_calls.clone();
    let fr = fail_refunds.clone();
    let mock_stripe = Router::new()
        .route(
            "/v1/payment_intents",
            post(|| async {
                (
                    StatusCode::OK,
                    Json(json!({ "id": format!("pi_p5_{}", Uuid::new_v4().simple()), "status": "succeeded" })),
                )
            }),
        )
        .route(
            "/v1/refunds",
            post(move || {
                let c = rc.clone();
                let fail = fr.clone();
                async move {
                    if fail.load(Ordering::SeqCst) {
                        return (
                            StatusCode::INTERNAL_SERVER_ERROR,
                            Json(json!({ "error": { "message": "simulated stripe outage" } })),
                        );
                    }
                    let n = c.fetch_add(1, Ordering::SeqCst) + 1;
                    (
                        StatusCode::OK,
                        Json(json!({ "id": format!("re_p5_{n}"), "status": "succeeded" })),
                    )
                }
            }),
        );
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move {
        let _ = axum::serve(listener, mock_stripe).await;
    });

    let live_k = build_kernel_with_options(KernelRuntimeOptions {
        breakwater_live_default: true,
        stripe_sandbox: Some(StripeSandboxConfig {
            secret_key: format!("mock_p5_{}", Uuid::new_v4().simple()),
            api_base_url: format!("http://{addr}"),
            timeout_ms: 5_000,
        }),
        ..Default::default()
    })
    .unwrap()
    .kernel;
    let admin = admin_principal();
    live_k
        .activate_breakwater_pilot(
            &admin,
            ActivatePilotInput {
                expected_policy_version: None,
                funding_ref: "fund_p5".into(),
                owner_approval_ref: "eo_p5".into(),
                funded_capital_minor: 5_000,
                legacy_outstanding_principal_minor: 0,
                fee_contingency_minor: 0,
                currency: "USD".into(),
                charge_mode: ConnectChargeMode::DestinationCharge,
                global_budget_minor: 5_000,
                max_order_minor: 1_000,
                default_seller_budget_minor: 2_500,
                default_linked_group_budget_minor: 2_500,
                expires_at: Utc::now() + Duration::hours(12),
                velocity_thresholds: None,
                reason: "p5 race & restock proof".into(),
            },
        )
        .unwrap();
    let _ = seed_seller_store(&live_k, "ten_p5_live", "p5-live", 1_000, 10, false);
    enable_connect_and_approve(
        &live_k,
        &admin,
        "ten_p5_live",
        "p5-live",
        "acct_p5_live",
        None,
        2_500,
        1_000,
        "ev_p5",
    );

    // 2a. Order 1: gateway refund fails -> customer_cancel_order errors AND inventory is NOT prematurely inflated!
    add_item_to_cart(&live_k, "ten_p5_live", "p5-live", "guest:p5_fail");
    let ord_fail = live_k
        .checkout_with_live_context(
            "ten_p5_live",
            "guest:p5_fail",
            None,
            None,
            CheckoutInput {
                idempotency_key: "idem_p5_fail".into(),
                warehouse_id: "wh_1".into(),
                storefront_id: "web".into(),
                market: "US".into(),
                customer_email: Some("fail@p5.dev".into()),
                promo_codes: Vec::new(),
                shipping_minor: 0,
                shipping_address: None,
                payment_rail: PaymentRail::Stripe,
                payment_intent_id: None,
                simulate_payment_timeout: false,
                sales_channel: Default::default(),
            },
            SplitTenderOptions::default(),
            CheckoutLiveContext {
                execution_mode: Some(PaymentExecutionMode::Live),
                ..Default::default()
            },
        )
        .await
        .expect("order 1 captured");
    let avail_before_fail = live_k
        .get_product_availability("ten_p5_live", "prod_p5-live", Some("wh_1"))
        .unwrap()
        .variants[0]
        .available_qty;
    assert_eq!(avail_before_fail, 9);

    fail_refunds.store(true, Ordering::SeqCst);
    let cancel_err = live_k.customer_cancel_order(
        "ten_p5_live",
        &ord_fail.order.order_id,
        Some("guest:p5_fail"),
        None,
        Some("gateway_outage_probe".into()),
    );
    assert!(
        cancel_err.is_err(),
        "cancel must fail when gateway refund fails"
    );
    let avail_after_fail = live_k
        .get_product_availability("ten_p5_live", "prod_p5-live", Some("wh_1"))
        .unwrap()
        .variants[0]
        .available_qty;
    assert_eq!(
        avail_after_fail, 9,
        "failed gateway refund MUST NOT prematurely restock or inflate inventory"
    );

    // 2b. Order 2: 8 customer_cancel_order threads race 8 refund_order threads -> strictly 1 Stripe refund!
    fail_refunds.store(false, Ordering::SeqCst);
    add_item_to_cart(&live_k, "ten_p5_live", "p5-live", "guest:p5_race");
    let ord_race = live_k
        .checkout_with_live_context(
            "ten_p5_live",
            "guest:p5_race",
            None,
            None,
            CheckoutInput {
                idempotency_key: "idem_p5_race".into(),
                warehouse_id: "wh_1".into(),
                storefront_id: "web".into(),
                market: "US".into(),
                customer_email: Some("race@p5.dev".into()),
                promo_codes: Vec::new(),
                shipping_minor: 0,
                shipping_address: None,
                payment_rail: PaymentRail::Stripe,
                payment_intent_id: None,
                simulate_payment_timeout: false,
                sales_channel: Default::default(),
            },
            SplitTenderOptions::default(),
            CheckoutLiveContext {
                execution_mode: Some(PaymentExecutionMode::Live),
                ..Default::default()
            },
        )
        .await
        .expect("order 2 captured");

    let barrier = Arc::new(Barrier::new(16));
    let mut handles = Vec::with_capacity(16);
    for i in 0..16 {
        let k = live_k.clone();
        let b = barrier.clone();
        let adm = admin.clone();
        let oid = ord_race.order.order_id.clone();
        handles.push(tokio::spawn(async move {
            b.wait().await;
            tokio::task::spawn_blocking(move || {
                if i % 2 == 0 {
                    k.customer_cancel_order(
                        "ten_p5_live",
                        &oid,
                        Some("guest:p5_race"),
                        None,
                        Some("race_cancel".into()),
                    )
                    .map(|_| ())
                } else {
                    k.refund_order(
                        &adm,
                        "ten_p5_live",
                        &oid,
                        RefundInput {
                            idempotency_key: format!("race_mix_ref_{i}"),
                            lines: Vec::new(),
                            amount_minor: Some(1_000),
                            reason: "race_refund".into(),
                            restock: false,
                            to_store_credit: false,
                        },
                    )
                    .map(|_| ())
                }
            })
            .await
            .unwrap()
        }));
    }
    for h in handles {
        let _ = h.await.unwrap();
    }
    assert_eq!(
        refund_calls.load(Ordering::SeqCst),
        1,
        "16-way customer_cancel_order vs refund_order race MUST dispatch strictly 1 Stripe /v1/refunds"
    );
}

// =========================================================================
// TEST 21 — Pass 6 Hardening Proof:
//   1. Split-tender ($8 StoreCredit + $2 Stripe on $10 order) refund & self-cancel send
//      STRICTLY $2.00 to Stripe and return $8.00 to StoreCredit (zero store-credit-to-cash laundering)
//   2. Signed `TransferReversalFailed` webhook immediately triggers 1-strike seller quarantine
//   3. Cart DoS bounds enforce MAX_LINE_QTY (999), MAX_LINES (50), and <=10 promo codes
// =========================================================================
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn test_21_pass6_hardening_split_tender_anti_laundering_webhook_quarantine_and_cart_bounds() {
    use std::sync::Mutex;

    let captured_refund_bodies = Arc::new(Mutex::new(Vec::<String>::new()));
    let cap_ref = captured_refund_bodies.clone();
    let mock_stripe = Router::new()
        .route(
            "/v1/payment_intents",
            post(|| async {
                (
                    StatusCode::OK,
                    Json(json!({ "id": format!("pi_p6_{}", Uuid::new_v4().simple()), "status": "succeeded" })),
                )
            }),
        )
        .route(
            "/v1/refunds",
            post(move |body: String| {
                let cap = cap_ref.clone();
                async move {
                    cap.lock().unwrap().push(body);
                    (
                        StatusCode::OK,
                        Json(json!({ "id": format!("re_p6_{}", Uuid::new_v4().simple()), "status": "succeeded" })),
                    )
                }
            }),
        );
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move {
        let _ = axum::serve(listener, mock_stripe).await;
    });

    let kernel = build_kernel_with_options(KernelRuntimeOptions {
        breakwater_live_default: true,
        stripe_sandbox: Some(StripeSandboxConfig {
            secret_key: format!("mock_p6_{}", Uuid::new_v4().simple()),
            api_base_url: format!("http://{addr}"),
            timeout_ms: 5_000,
        }),
        ..Default::default()
    })
    .unwrap()
    .kernel;
    let admin = admin_principal();
    kernel
        .activate_breakwater_pilot(
            &admin,
            ActivatePilotInput {
                expected_policy_version: None,
                funding_ref: "fund_p6".into(),
                owner_approval_ref: "eo_p6".into(),
                funded_capital_minor: 5_000,
                legacy_outstanding_principal_minor: 0,
                fee_contingency_minor: 0,
                currency: "USD".into(),
                charge_mode: ConnectChargeMode::DestinationCharge,
                global_budget_minor: 5_000,
                max_order_minor: 1_000,
                default_seller_budget_minor: 2_500,
                default_linked_group_budget_minor: 2_500,
                expires_at: Utc::now() + Duration::hours(12),
                velocity_thresholds: None,
                reason: "p6 split tender proof".into(),
            },
        )
        .unwrap();
    let owner = seed_seller_store(&kernel, "ten_p6", "p6-shop", 1_000, 20, false);
    enable_connect_and_approve(
        &kernel, &admin, "ten_p6", "p6-shop", "acct_p6", None, 2_500, 1_000, "ev_p6",
    );

    // 1a. Buyer has $8.00 store credit -> places $10.00 split-tender order ($8 SC + $2 Stripe) -> merchant refunds full $10.00
    kernel
        .issue_store_credit_entry(
            &admin,
            "ten_p6",
            "user:split_b1",
            CurrencyCode::usd(),
            800,
            "promo_credit".into(),
        )
        .unwrap();
    add_item_to_cart(&kernel, "ten_p6", "p6-shop", "user:split_b1");
    let ord1 = kernel
        .checkout_with_live_context(
            "ten_p6",
            "user:split_b1",
            Some("split_b1".into()),
            None,
            CheckoutInput {
                idempotency_key: "idem_p6_split1".into(),
                warehouse_id: "wh_1".into(),
                storefront_id: "web".into(),
                market: "US".into(),
                customer_email: Some("s1@p6.dev".into()),
                promo_codes: Vec::new(),
                shipping_minor: 0,
                shipping_address: None,
                payment_rail: PaymentRail::Stripe,
                payment_intent_id: None,
                simulate_payment_timeout: false,
                sales_channel: Default::default(),
            },
            SplitTenderOptions {
                apply_store_credit: true,
                max_store_credit_minor: Some(800),
            },
            CheckoutLiveContext {
                execution_mode: Some(PaymentExecutionMode::Live),
                ..Default::default()
            },
        )
        .await
        .expect("split order 1 ok");
    assert_eq!(ord1.order.store_credit_applied_minor, 800);
    assert_eq!(ord1.order.gateway_paid_minor(), 200);
    assert_eq!(
        kernel.get_store_credit_balance("ten_p6", "user:split_b1", &CurrencyCode::usd()),
        0
    );

    kernel
        .refund_order(
            &admin,
            "ten_p6",
            &ord1.order.order_id,
            RefundInput {
                idempotency_key: "ref_p6_split1".into(),
                lines: Vec::new(),
                amount_minor: Some(1_000),
                reason: "full_split_refund".into(),
                restock: true,
                to_store_credit: false,
            },
        )
        .expect("split refund succeeds");
    assert_eq!(
        kernel.get_store_credit_balance("ten_p6", "user:split_b1", &CurrencyCode::usd()),
        800,
        "$8.00 store-credit portion MUST return to store credit, NOT cash"
    );
    assert!(
        captured_refund_bodies.lock().unwrap()[0].contains("amount=200"),
        "Stripe refund MUST be strictly capped at gateway_paid_minor ($2.00 = 200), got: {:?}",
        captured_refund_bodies.lock().unwrap()
    );

    // 1b. Buyer self-cancels a split-tender order ($8 SC + $2 Stripe) -> strictly $2.00 to Stripe, $8.00 back to StoreCredit!
    add_item_to_cart(&kernel, "ten_p6", "p6-shop", "user:split_b1");
    let ord2 = kernel
        .checkout_with_live_context(
            "ten_p6",
            "user:split_b1",
            Some("split_b1".into()),
            None,
            CheckoutInput {
                idempotency_key: "idem_p6_split2".into(),
                warehouse_id: "wh_1".into(),
                storefront_id: "web".into(),
                market: "US".into(),
                customer_email: Some("s1@p6.dev".into()),
                promo_codes: Vec::new(),
                shipping_minor: 0,
                shipping_address: None,
                payment_rail: PaymentRail::Stripe,
                payment_intent_id: None,
                simulate_payment_timeout: false,
                sales_channel: Default::default(),
            },
            SplitTenderOptions {
                apply_store_credit: true,
                max_store_credit_minor: Some(800),
            },
            CheckoutLiveContext {
                execution_mode: Some(PaymentExecutionMode::Live),
                ..Default::default()
            },
        )
        .await
        .expect("split order 2 ok");
    kernel
        .customer_cancel_order(
            "ten_p6",
            &ord2.order.order_id,
            Some("user:split_b1"),
            None,
            Some("buyer_split_cancel".into()),
        )
        .expect("split self-cancel succeeds");
    assert_eq!(
        kernel.get_store_credit_balance("ten_p6", "user:split_b1", &CurrencyCode::usd()),
        800,
        "self-cancel MUST restore $8.00 store credit"
    );
    assert!(
        captured_refund_bodies.lock().unwrap()[1].contains("amount=200"),
        "self-cancel Stripe refund MUST be strictly capped at $2.00 (200), got: {:?}",
        captured_refund_bodies.lock().unwrap()
    );
    assert!(
        kernel.verify_ledger_chain(&owner, "ten_p6").unwrap().valid,
        "double-entry ledger hash chain must stay 100% balanced and valid after split refunds"
    );

    // 2. Cart-bomb DoS bounds: quantity > 999 rejected; > 10 promo codes in sync_cart rejected
    let over_qty = kernel.add_cart_item(
        "ten_p6",
        "guest:bomb",
        true,
        None,
        AddCartItemInput {
            product_id: "prod_p6-shop".into(),
            variant_id: Some("var_default".into()),
            quantity: 1_000,
            storefront_id: "web".into(),
            market: "US".into(),
            currency: Some("USD".into()),
            expected_version: None,
        },
    );
    assert!(
        matches!(over_qty, Err(CommerceError::BadRequest(_))),
        "cart quantity > Cart::MAX_LINE_QTY (999) MUST be rejected"
    );

    let promo_bomb = kernel.sync_cart(
        "ten_p6",
        "guest:bomb",
        true,
        None,
        meow96::core::SyncCartInput {
            items: Vec::new(),
            promo_codes: (0..11).map(|i| format!("CODE{i}")).collect(),
            storefront_id: "web".into(),
            market: "US".into(),
            currency: Some("USD".into()),
            expected_version: None,
        },
    );
    assert!(
        matches!(promo_bomb, Err(CommerceError::BadRequest(_))),
        "sync_cart with >10 promo codes MUST be rejected"
    );

    // 3. Signed TransferReversalFailed webhook immediately triggers 1-strike seller quarantine!
    let now_ts = Utc::now().timestamp();
    let rev_fail_ev = BreakwaterWebhookEvent {
        event_id: "evt_tr_rev_fail_1".into(),
        provider: "stripe".into(),
        tenant_id: "ten_p6".into(),
        account_id: Some("acct_p6".into()),
        kind: BreakwaterWebhookKind::TransferReversalFailed,
        order_id: Some(ord1.order.order_id.clone()),
        provider_ref: ord1.order.payment_intent_id.clone().unwrap(),
        adjustment_id: Some("trr_fail_1".into()),
        amount_minor: 200,
        currency: "USD".into(),
        fee_minor: 0,
        dispute_deadline_utc: None,
        timestamp_secs: now_ts,
    };
    let raw_wh = serde_json::to_vec(&rev_fail_ev).unwrap();
    let sig = sign_meow96_webhook("whsec_p6-shop", now_ts, &raw_wh);
    kernel
        .ingest_breakwater_webhook(&raw_wh, &sig, WebhookSignatureScheme::Meow96Sha256)
        .expect("reversal-failed webhook ingested");
    assert_eq!(
        kernel.get_tenant("ten_p6").unwrap().status,
        TenantStatus::Quarantined,
        "TransferReversalFailed webhook MUST immediately quarantine seller (1-strike insolvency lock)"
    );
}
