// [LAYER: UI]
use super::common::*;

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn test_01_default_policy_admits_zero_for_new_sellers_five_100_purchases() {
    #[derive(Clone)]
    struct MockStripeCounter {
        pi_requests: Arc<AtomicUsize>,
    }
    let counter = MockStripeCounter {
        pi_requests: Arc::new(AtomicUsize::new(0)),
    };
    let app = Router::new()
        .route(
            "/v1/payment_intents",
            post(|State(c): State<MockStripeCounter>| async move {
                c.pi_requests.fetch_add(1, Ordering::SeqCst);
                (
                    StatusCode::OK,
                    Json(json!({ "id": "pi_unexpected", "status": "succeeded" })),
                )
            }),
        )
        .with_state(counter.clone());
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let server = tokio::spawn(async move {
        let _ = axum::serve(listener, app).await;
    });

    let fixture_key = format!("mock_bw_key_{}", Uuid::new_v4().simple());
    let bundle = build_kernel_with_options(KernelRuntimeOptions {
        stripe_sandbox: Some(StripeSandboxConfig {
            secret_key: fixture_key,
            api_base_url: format!("http://{addr}"),
            timeout_ms: 2_000,
        }),
        breakwater_live_default: true,
        ..Default::default()
    })
    .unwrap();
    let kernel = bundle.kernel;
    let admin = admin_principal();
    let seller = seed_seller_store(&kernel, "ten_new", "new-shop", 10_000, 20, false);

    // Even after Connect onboarding succeeds, Stripe verification alone NEVER grants live approval!
    kernel
        .update_tenant_billing_profile(
            &admin,
            "ten_new",
            UpdateTenantBillingInput {
                plan_tier: Default::default(),
                subscription_status: SubscriptionStatus::Active,
                connect_account_id: Some("acct_onboarded_unapproved".to_string()),
                connect_charges_enabled: true,
                connect_payouts_enabled: true,
                cancel_at_period_end: false,
            },
        )
        .unwrap();

    // Seller cannot edit Breakwater policy or self-approve!
    let self_approve_err = kernel.activate_breakwater_pilot(
        &seller,
        ActivatePilotInput {
            expected_policy_version: None,
            funding_ref: "fake".to_string(),
            owner_approval_ref: "fake".to_string(),
            funded_capital_minor: 100_000,
            legacy_outstanding_principal_minor: 0,
            fee_contingency_minor: 0,
            currency: "USD".to_string(),
            charge_mode: ConnectChargeMode::DestinationCharge,
            global_budget_minor: 100_000,
            max_order_minor: 50_000,
            default_seller_budget_minor: 50_000,
            default_linked_group_budget_minor: 50_000,
            expires_at: Utc::now() + Duration::hours(1),
            velocity_thresholds: None,
            reason: "self-grant".to_string(),
        },
    );
    assert!(matches!(self_approve_err, Err(CommerceError::Forbidden(_))));

    // Attempt five $100 purchases via both PaymentIntent creation and direct checkout.
    for i in 0..5 {
        let buyer = format!("guest:buyer_{i}");
        add_item_to_cart(&kernel, "ten_new", "new-shop", &buyer);
        let pi_res = kernel.create_payment_intent(
            "ten_new",
            &buyer,
            PaymentRail::Stripe,
            10_000,
            &CurrencyCode::usd(),
            &format!("pi_denied_{i}"),
        );
        assert!(
            pi_res.is_err(),
            "intent {i} must be denied by default $0 policy"
        );

        let chk_res = kernel
            .checkout(
                "ten_new",
                &buyer,
                None,
                None,
                CheckoutInput {
                    idempotency_key: format!("chk_denied_{i}"),
                    warehouse_id: "wh_1".to_string(),
                    storefront_id: "web".to_string(),
                    market: "US".to_string(),
                    customer_email: Some(format!("b{i}@example.com")),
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
            chk_res.is_err(),
            "checkout {i} must be denied by default $0 policy"
        );
    }

    // Platform-controlled payout release also denied by default!
    let payout_err = kernel.create_merchant_payout(
        &seller,
        "ten_new",
        meow96::core::CreatePayoutInput {
            idempotency_key: "po_denied_default".to_string(),
            amount_minor: 100,
            currency: "USD".to_string(),
            destination_label: "bank_0001".to_string(),
            memo: "blocked".to_string(),
        },
    );
    assert!(matches!(payout_err, Err(CommerceError::Forbidden(_))));

    // ZERO provider requests sent, ZERO exposure admitted!
    assert_eq!(counter.pi_requests.load(Ordering::SeqCst), 0);
    let summary = kernel.breakwater_status(&admin).unwrap();
    assert_eq!(summary.effective_global_budget_minor, 0);
    assert_eq!(summary.captured_minor, 0);
    assert_eq!(summary.reserved_minor, 0);

    // Article I: Test-mode checkout on isolated sandbox kernel remains allowed!
    let sandbox_kernel = build_kernel(CheckoutAdmissionConfig::default());
    seed_seller_store(&sandbox_kernel, "ten_rd", "rd-shop", 10_000, 10, false);
    add_item_to_cart(&sandbox_kernel, "ten_rd", "rd-shop", "guest:rd_buyer");
    let rd_ok = sandbox_kernel
        .checkout(
            "ten_rd",
            "guest:rd_buyer",
            None,
            None,
            CheckoutInput {
                idempotency_key: "rd_test_ok".to_string(),
                warehouse_id: "wh_1".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: Some("rd@example.com".to_string()),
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
        rd_ok.is_ok(),
        "Article I test-mode checkout must remain operational"
    );
    server.abort();
}

#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn test_02_approved_sellers_race_100_ten_dollar_orders_against_50_capacity_and_survive_restart(
) {
    let db_path = std::env::temp_dir().join(format!("meow96_bw_race_{}.sqlite", Uuid::new_v4()));
    let db_str = db_path.to_string_lossy().to_string();
    let admin = admin_principal();

    // Process 1: Persistent SQLite WAL with $50 aggregate pilot capacity across 4 approved sellers.
    let first_order_ref = {
        let bundle = build_kernel_with_options(KernelRuntimeOptions {
            sqlite_path: Some(db_str.clone()),
            breakwater_live_default: true,
            ..Default::default()
        })
        .unwrap();
        let kernel = bundle.kernel;
        kernel
            .activate_breakwater_pilot(
                &admin,
                ActivatePilotInput {
                    expected_policy_version: None,
                    funding_ref: "fund_pilot_50".to_string(),
                    owner_approval_ref: "eo_pilot_50".to_string(),
                    funded_capital_minor: 10_000, // $100 funded - $30 legacy - $20 fee contingency = $50 net!
                    legacy_outstanding_principal_minor: 3_000,
                    fee_contingency_minor: 2_000,
                    currency: "USD".to_string(),
                    charge_mode: ConnectChargeMode::DestinationCharge,
                    global_budget_minor: 5_000, // $50 aggregate cap
                    max_order_minor: 1_000,     // $10 max individual order
                    default_seller_budget_minor: 2_500, // $25 per seller
                    default_linked_group_budget_minor: 2_500,
                    expires_at: Utc::now() + Duration::hours(24),
                    velocity_thresholds: Some(VelocityThresholds {
                        max_attempts_global_window: 500,
                        max_attempts_per_seller_window: 200,
                        max_attempts_per_group_window: 200,
                        max_attempts_per_session_window: 200,
                        ..Default::default()
                    }),
                    reason: "synthetic $50 concurrency proof".to_string(),
                },
            )
            .unwrap();

        let mut owners = Vec::new();
        for s in 0..4 {
            let tid = format!("ten_s{s}");
            let slug = format!("seller-{s}");
            let owner = seed_seller_store(&kernel, &tid, &slug, 1_000, 100, false);
            enable_connect_and_approve(
                &kernel,
                &admin,
                &tid,
                &slug,
                &format!("acct_s{s}"),
                None,
                2_500,
                1_000,
                &format!("fulfill_s{s}"),
            );
            owners.push((tid, slug, owner));
        }

        // Pre-populate 100 distinct buyer carts across all 4 sellers.
        let total_racers = 100usize;
        for i in 0..total_racers {
            let s = i % 4;
            add_item_to_cart(
                &kernel,
                &format!("ten_s{s}"),
                &format!("seller-{s}"),
                &format!("guest:racer_{i}"),
            );
        }

        let barrier = Arc::new(Barrier::new(total_racers));
        let mut handles = Vec::with_capacity(total_racers);
        for i in 0..total_racers {
            let k = kernel.clone();
            let b = Arc::clone(&barrier);
            handles.push(tokio::spawn(async move {
                let s = i % 4;
                b.wait().await;
                k.checkout(
                    &format!("ten_s{s}"),
                    &format!("guest:racer_{i}"),
                    None,
                    None,
                    CheckoutInput {
                        idempotency_key: format!("race_100_{i}"),
                        warehouse_id: "wh_1".to_string(),
                        storefront_id: "web".to_string(),
                        market: "US".to_string(),
                        customer_email: Some(format!("racer{i}@buyers.test")),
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

        let mut admitted_orders = Vec::new();
        for h in handles {
            if let Ok(out) = h.await.unwrap() {
                admitted_orders.push(out.order);
            }
        }
        assert_eq!(
            admitted_orders.len(),
            5,
            "EXACTLY 5 x $10 orders may be admitted against $50 global capacity across 100 racers"
        );
        let summary = kernel.breakwater_status(&admin).unwrap();
        assert_eq!(summary.captured_minor, 5_000);
        assert_eq!(summary.remaining_minor, 0);

        // Refunding a captured order MUST NOT replenish the pilot budget!
        let first = admitted_orders[0].clone();
        kernel
            .refund_order(
                &admin,
                &first.tenant_id,
                &first.order_id,
                RefundInput {
                    idempotency_key: "ref_no_replenish".to_string(),
                    lines: Vec::new(),
                    amount_minor: Some(1_000),
                    reason: "customer_refund".to_string(),
                    restock: true,
                    to_store_credit: false,
                },
            )
            .unwrap();
        let after_refund = kernel.breakwater_status(&admin).unwrap();
        assert_eq!(
            after_refund.remaining_minor, 0,
            "refund must never auto-replenish captured pilot allowance"
        );
        (first.tenant_id, first.order_id)
    };

    // Process 2: Restart a brand-new kernel against the EXACT same SQLite WAL file!
    let restarted = build_kernel_with_options(KernelRuntimeOptions {
        sqlite_path: Some(db_str.clone()),
        breakwater_live_default: true,
        ..Default::default()
    })
    .unwrap()
    .kernel;
    let persisted_summary = restarted.breakwater_status(&admin).unwrap();
    assert_eq!(persisted_summary.captured_minor, 5_000);
    assert_eq!(persisted_summary.remaining_minor, 0);
    assert!(restarted
        .get_order(&first_order_ref.0, &first_order_ref.1)
        .is_ok());

    // Re-attach billing profile on fresh ops store & retry checkout -> MUST STILL BE DENIED!
    restarted
        .update_tenant_billing_profile(
            &admin,
            "ten_s0",
            UpdateTenantBillingInput {
                plan_tier: Default::default(),
                subscription_status: SubscriptionStatus::Active,
                connect_account_id: Some("acct_s0".to_string()),
                connect_charges_enabled: true,
                connect_payouts_enabled: true,
                cancel_at_period_end: false,
            },
        )
        .unwrap();
    add_item_to_cart(&restarted, "ten_s0", "seller-0", "guest:post_restart");
    let post_restart_err = restarted
        .checkout(
            "ten_s0",
            "guest:post_restart",
            None,
            None,
            CheckoutInput {
                idempotency_key: "post_restart_retry".to_string(),
                warehouse_id: "wh_1".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: Some("after@restart.test".to_string()),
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
        post_restart_err.is_err(),
        "restart and retry must NEVER increase global pilot total above $50"
    );

    let _ = std::fs::remove_file(&db_path);
    let _ = std::fs::remove_file(format!("{db_str}-wal"));
    let _ = std::fs::remove_file(format!("{db_str}-shm"));
}

#[tokio::test]
async fn test_03_many_small_attempts_across_new_stores_trigger_attempt_controls_without_reset() {
    let kernel = build_kernel_with_options(KernelRuntimeOptions {
        breakwater_live_default: true,
        ..Default::default()
    })
    .unwrap()
    .kernel;
    let admin = admin_principal();

    // High dollar cap ($500), tight attempt limits (global max 5 attempts, max 3 distinct cards/listing).
    kernel
        .activate_breakwater_pilot(
            &admin,
            ActivatePilotInput {
                expected_policy_version: None,
                funding_ref: "fund_vel".to_string(),
                owner_approval_ref: "eo_vel".to_string(),
                funded_capital_minor: 100_000,
                legacy_outstanding_principal_minor: 0,
                fee_contingency_minor: 10_000,
                currency: "USD".to_string(),
                charge_mode: ConnectChargeMode::DestinationCharge,
                global_budget_minor: 50_000,
                max_order_minor: 10_000,
                default_seller_budget_minor: 25_000,
                default_linked_group_budget_minor: 2_500, // Linked-seller group cap $25
                expires_at: Utc::now() + Duration::hours(12),
                velocity_thresholds: Some(VelocityThresholds {
                    window_secs: 300,
                    max_attempts_global_window: 5,
                    max_attempts_per_seller_window: 10,
                    max_attempts_per_group_window: 10,
                    max_attempts_per_session_window: 10,
                    max_declines_per_seller_window: 3,
                    max_declines_per_pm_window: 2,
                    max_distinct_cards_per_listing_window: 3,
                    rapid_sale_after_activation_secs: 0,
                }),
                reason: "attempt velocity test".to_string(),
            },
        )
        .unwrap();

    // Spin up 8 distinct stores attempting tiny $1 purchases -> attempt control fires at attempt 6!
    let mut allowed = 0usize;
    let mut velocity_blocked = 0usize;
    for i in 0..8 {
        let tid = format!("ten_micro_{i}");
        let slug = format!("micro-{i}");
        seed_seller_store(&kernel, &tid, &slug, 100, 10, false);
        enable_connect_and_approve(
            &kernel,
            &admin,
            &tid,
            &slug,
            &format!("acct_m{i}"),
            Some("grp_ring"),
            5_000,
            1_000,
            &format!("ev_m{i}"),
        );
        let buyer = format!("guest:smurf_{i}");
        add_item_to_cart(&kernel, &tid, &slug, &buyer);
        let res = kernel
            .checkout_with_live_context(
                &tid,
                &buyer,
                None,
                None,
                CheckoutInput {
                    idempotency_key: format!("micro_idem_{i}"),
                    warehouse_id: "wh_1".to_string(),
                    storefront_id: "web".to_string(),
                    market: "US".to_string(),
                    customer_email: Some(format!("smurf{i}@test.dev")),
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
                    payment_method_fingerprint: Some(format!("pm_card_{i}")),
                    ..Default::default()
                },
            )
            .await;
        match res {
            Ok(_) => allowed += 1,
            Err(CommerceError::RateLimited { .. }) => velocity_blocked += 1,
            Err(other) => panic!("unexpected error: {other:?}"),
        }
    }
    assert_eq!(
        allowed, 5,
        "global attempt velocity must cap at 5 even across brand-new stores"
    );
    assert_eq!(velocity_blocked, 3);

    // Distinct-card burst on ONE listing triggers auto-quarantine!
    let kernel2 = build_kernel_with_options(KernelRuntimeOptions {
        breakwater_live_default: true,
        ..Default::default()
    })
    .unwrap()
    .kernel;
    kernel2
        .activate_breakwater_pilot(
            &admin,
            ActivatePilotInput {
                expected_policy_version: None,
                funding_ref: "fund_ct".to_string(),
                owner_approval_ref: "eo_ct".to_string(),
                funded_capital_minor: 50_000,
                legacy_outstanding_principal_minor: 0,
                fee_contingency_minor: 5_000,
                currency: "USD".to_string(),
                charge_mode: ConnectChargeMode::DestinationCharge,
                global_budget_minor: 40_000,
                max_order_minor: 10_000,
                default_seller_budget_minor: 20_000,
                default_linked_group_budget_minor: 20_000,
                expires_at: Utc::now() + Duration::hours(12),
                velocity_thresholds: Some(VelocityThresholds {
                    max_distinct_cards_per_listing_window: 3,
                    ..Default::default()
                }),
                reason: "card-testing burst test".to_string(),
            },
        )
        .unwrap();
    seed_seller_store(&kernel2, "ten_ct", "ct-shop", 100, 20, false);
    enable_connect_and_approve(
        &kernel2, &admin, "ten_ct", "ct-shop", "acct_ct", None, 20_000, 1_000, "ev_ct",
    );
    let mut quarantined = false;
    for card_idx in 0..4 {
        let buyer = format!("guest:card_{card_idx}");
        add_item_to_cart(&kernel2, "ten_ct", "ct-shop", &buyer);
        let res = kernel2
            .checkout_with_live_context(
                "ten_ct",
                &buyer,
                None,
                None,
                CheckoutInput {
                    idempotency_key: format!("ct_idem_{card_idx}"),
                    warehouse_id: "wh_1".to_string(),
                    storefront_id: "web".to_string(),
                    market: "US".to_string(),
                    customer_email: Some(format!("c{card_idx}@test.dev")),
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
                    payment_method_fingerprint: Some(format!("pm_distinct_{card_idx}")),
                    ..Default::default()
                },
            )
            .await;
        if matches!(res, Err(CommerceError::TenantQuarantined { .. })) {
            quarantined = true;
        }
    }
    assert!(
        quarantined,
        "4th distinct card on one listing must auto-quarantine seller"
    );
    assert_eq!(
        kernel2.get_tenant("ten_ct").unwrap().status,
        TenantStatus::Quarantined
    );
}
