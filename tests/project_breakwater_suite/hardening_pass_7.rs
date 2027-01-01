// [LAYER: UI]
use super::common::*;

#[tokio::test]
async fn test_22_pass7_hardening_intent_hijack_promo_race_webhook_credit_and_guest_token() {
    let kernel = build_kernel_with_options(KernelRuntimeOptions {
        breakwater_live_default: true,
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
                funding_ref: "fund_p7".into(),
                owner_approval_ref: "eo_p7".into(),
                funded_capital_minor: 50_000,
                legacy_outstanding_principal_minor: 0,
                fee_contingency_minor: 0,
                currency: "USD".into(),
                charge_mode: ConnectChargeMode::DestinationCharge,
                global_budget_minor: 50_000,
                max_order_minor: 10_000,
                default_seller_budget_minor: 50_000,
                default_linked_group_budget_minor: 50_000,
                expires_at: Utc::now() + Duration::hours(12),
                velocity_thresholds: Some(VelocityThresholds {
                    max_attempts_global_window: 100,
                    max_attempts_per_seller_window: 100,
                    max_attempts_per_group_window: 100,
                    max_attempts_per_session_window: 100,
                    max_declines_per_seller_window: 100,
                    max_declines_per_pm_window: 100,
                    max_distinct_cards_per_listing_window: 100,
                    ..Default::default()
                }),
                reason: "p7 adversarial suite".into(),
            },
        )
        .unwrap();

    let seller = seed_seller_store(&kernel, "ten_p7", "p7-shop", 1_000, 50, false);
    let unapproved_seller = seed_seller_store(&kernel, "ten_p7_unapp", "p7-unapp", 1_000, 5, false);
    enable_connect_and_approve(
        &kernel, &admin, "ten_p7", "p7-shop", "acct_p7", None, 50_000, 10_000, "ev_p7",
    );

    let mk_live_ctx = |sess: &str, ip: &str, pm: &str| CheckoutLiveContext {
        execution_mode: Some(PaymentExecutionMode::Live),
        session_id: Some(sess.to_string()),
        client_ip: Some(ip.to_string()),
        payment_method_fingerprint: Some(pm.to_string()),
        simulate_pre_dispatch_crash: false,
        simulate_provider_decline: false,
    };

    // 1. Cross-buyer payment_intent_id hijacking AND already-captured intent replay are blocked!
    add_item_to_cart(&kernel, "ten_p7", "p7-shop", "guest:buyer_p7_a");
    add_item_to_cart(&kernel, "ten_p7", "p7-shop", "guest:buyer_p7_b");
    let pi_a = kernel
        .create_payment_intent_with_context(
            "ten_p7",
            "guest:buyer_p7_a",
            None,
            Some("a@example.com"),
            PaymentRail::Stripe,
            1_000,
            &CurrencyCode::usd(),
            "pi_p7_a_1",
            mk_live_ctx("sess_p7_a", "203.0.113.10", "pm_p7_a"),
        )
        .expect("buyer A live intent");

    let hijack = kernel
        .checkout_with_live_context(
            "ten_p7",
            "guest:buyer_p7_b",
            None,
            None,
            CheckoutInput {
                idempotency_key: "chk_p7_hijack".into(),
                warehouse_id: "wh_1".into(),
                storefront_id: "web".into(),
                market: "US".into(),
                customer_email: Some("b@example.com".into()),
                promo_codes: Vec::new(),
                shipping_minor: 0,
                shipping_address: None,
                payment_rail: PaymentRail::Stripe,
                payment_intent_id: Some(pi_a.intent_id.clone()),
                simulate_payment_timeout: false,
                sales_channel: Default::default(),
            },
            SplitTenderOptions::default(),
            mk_live_ctx("sess_p7_b", "203.0.113.11", "pm_p7_b"),
        )
        .await;
    assert!(
        matches!(hijack, Err(CommerceError::Forbidden(_))),
        "Buyer B MUST NOT hijack Buyer A's payment_intent_id: got {hijack:?}"
    );

    let first_ok = kernel
        .checkout_with_live_context(
            "ten_p7",
            "guest:buyer_p7_a",
            None,
            None,
            CheckoutInput {
                idempotency_key: "chk_p7_legit_1".into(),
                warehouse_id: "wh_1".into(),
                storefront_id: "web".into(),
                market: "US".into(),
                customer_email: Some("a@example.com".into()),
                promo_codes: Vec::new(),
                shipping_minor: 0,
                shipping_address: None,
                payment_rail: PaymentRail::Stripe,
                payment_intent_id: Some(pi_a.intent_id.clone()),
                simulate_payment_timeout: false,
                sales_channel: Default::default(),
            },
            SplitTenderOptions::default(),
            mk_live_ctx("sess_p7_a", "203.0.113.10", "pm_p7_a"),
        )
        .await
        .expect("Buyer A legitimate checkout succeeds");
    assert_eq!(
        first_ok.order.status,
        meow96::domain::order::OrderStatus::Confirmed
    );

    // Re-populate Buyer A cart and attempt to replay the ALREADY-CAPTURED payment_intent_id!
    add_item_to_cart(&kernel, "ten_p7", "p7-shop", "guest:buyer_p7_a");
    let replay = kernel
        .checkout_with_live_context(
            "ten_p7",
            "guest:buyer_p7_a",
            None,
            None,
            CheckoutInput {
                idempotency_key: "chk_p7_replay_2".into(),
                warehouse_id: "wh_1".into(),
                storefront_id: "web".into(),
                market: "US".into(),
                customer_email: Some("a@example.com".into()),
                promo_codes: Vec::new(),
                shipping_minor: 0,
                shipping_address: None,
                payment_rail: PaymentRail::Stripe,
                payment_intent_id: Some(pi_a.intent_id.clone()),
                simulate_payment_timeout: false,
                sales_channel: Default::default(),
            },
            SplitTenderOptions::default(),
            mk_live_ctx("sess_p7_a", "203.0.113.10", "pm_p7_a"),
        )
        .await;
    assert!(
        matches!(replay, Err(CommerceError::Conflict(_))),
        "Replaying an already-settled payment_intent_id under a new idempotency_key MUST fail with Conflict: got {replay:?}"
    );

    // 2. 16-way concurrent single-use promo code storm (`max_uses_total = 1`) admits AT MOST 1!
    kernel
        .upsert_promotion(
            &seller,
            meow96::domain::promotion::Promotion {
                code: "ONCE50".into(),
                tenant_id: "ten_p7".into(),
                currency: CurrencyCode::usd(),
                rule: meow96::domain::promotion::PromotionRule::PercentOff { bps: 5_000 },
                min_subtotal_minor: 0,
                max_discount_minor: None,
                stackable: false,
                active: true,
                max_uses_total: Some(1),
                max_uses_per_customer: Some(1),
                used_count: 0,
                starts_at: None,
                expires_at: None,
            },
        )
        .unwrap();
    let barrier = Arc::new(Barrier::new(16));
    let mut storm_tasks = Vec::new();
    for i in 0..16 {
        let k = kernel.clone();
        let b = Arc::clone(&barrier);
        let scope = format!("guest:promo_storm_{i}");
        add_item_to_cart(&k, "ten_p7", "p7-shop", &scope);
        storm_tasks.push(tokio::spawn(async move {
            b.wait().await;
            k.checkout_with_live_context(
                "ten_p7",
                &scope,
                None,
                None,
                CheckoutInput {
                    idempotency_key: format!("chk_promo_storm_{i}"),
                    warehouse_id: "wh_1".into(),
                    storefront_id: "web".into(),
                    market: "US".into(),
                    customer_email: Some(format!("storm{i}@example.com")),
                    promo_codes: vec!["ONCE50".into()],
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
                    session_id: Some(format!("sess_storm_{i}")),
                    client_ip: Some(format!("198.51.100.{}", 10 + i)),
                    payment_method_fingerprint: Some(format!("pm_storm_{i}")),
                    simulate_pre_dispatch_crash: false,
                    simulate_provider_decline: false,
                },
            )
            .await
        }));
    }
    let mut promo_wins = 0usize;
    for t in storm_tasks {
        if t.await.unwrap().is_ok() {
            promo_wins += 1;
        }
    }
    assert_eq!(
        promo_wins, 1,
        "16-way concurrent single-use promo storm MUST admit exactly 1 order, got {promo_wins}"
    );

    // 3. Split-tender ambiguous checkout + Failed webhook restores debited store credit & rejects negative amounts!
    kernel
        .issue_store_credit(
            &admin,
            "ten_p7",
            "guest:split_amb_p7",
            CurrencyCode::usd(),
            800,
            "seed_p7_credit",
        )
        .unwrap();
    add_item_to_cart(&kernel, "ten_p7", "p7-shop", "guest:split_amb_p7");
    let amb = kernel
        .checkout_with_live_context(
            "ten_p7",
            "guest:split_amb_p7",
            None,
            None,
            CheckoutInput {
                idempotency_key: "chk_split_amb_p7".into(),
                warehouse_id: "wh_1".into(),
                storefront_id: "web".into(),
                market: "US".into(),
                customer_email: Some("amb@example.com".into()),
                promo_codes: Vec::new(),
                shipping_minor: 0,
                shipping_address: None,
                payment_rail: PaymentRail::Stripe,
                payment_intent_id: None,
                simulate_payment_timeout: true,
                sales_channel: Default::default(),
            },
            SplitTenderOptions {
                apply_store_credit: true,
                max_store_credit_minor: Some(800),
            },
            mk_live_ctx("sess_amb_p7", "203.0.113.55", "pm_amb_p7"),
        )
        .await
        .expect("ambiguous split-tender checkout");
    assert!(amb.ambiguous);
    assert_eq!(
        kernel.get_store_credit_balance("ten_p7", "guest:split_amb_p7", &CurrencyCode::usd()),
        0
    );

    let now_ts = Utc::now().timestamp();
    let neg_ev = meow96::domain::payment::PaymentWebhookEvent {
        event_id: "evt_p7_neg_1".into(),
        tenant_id: "ten_p7".into(),
        rail: PaymentRail::Stripe,
        order_id: amb.order.order_id.clone(),
        provider_ref: amb.order.payment_intent_id.clone().unwrap(),
        target_status: PaymentStatus::Failed,
        amount_minor: -100,
        currency: "USD".into(),
        timestamp_secs: now_ts,
    };
    let neg_raw = serde_json::to_vec(&neg_ev).unwrap();
    let neg_sig = sign_meow96_webhook("whsec_p7-shop", now_ts, &neg_raw);
    assert!(
        matches!(
            kernel.ingest_payment_webhook(&neg_raw, &neg_sig),
            Err(CommerceError::BadRequest(_))
        ),
        "webhook with negative amount_minor MUST be rejected"
    );

    let fail_ev = meow96::domain::payment::PaymentWebhookEvent {
        event_id: "evt_p7_fail_1".into(),
        tenant_id: "ten_p7".into(),
        rail: PaymentRail::Stripe,
        order_id: amb.order.order_id.clone(),
        provider_ref: amb.order.payment_intent_id.clone().unwrap(),
        target_status: PaymentStatus::Failed,
        amount_minor: 200,
        currency: "USD".into(),
        timestamp_secs: now_ts,
    };
    let fail_raw = serde_json::to_vec(&fail_ev).unwrap();
    let fail_sig = sign_meow96_webhook("whsec_p7-shop", now_ts, &fail_raw);
    let (failed_ord, _) = kernel
        .ingest_payment_webhook(&fail_raw, &fail_sig)
        .expect("failed payment webhook");
    assert_eq!(
        failed_ord.status,
        meow96::domain::order::OrderStatus::Cancelled
    );
    assert_eq!(
        kernel.get_store_credit_balance("ten_p7", "guest:split_amb_p7", &CurrencyCode::usd()),
        800,
        "Failed webhook on split-tender ambiguous order MUST restore buyer's $8.00 store credit"
    );

    // 4. Live issue_store_credit unapproved guard, cross-tenant transfer_stock guard, & malformed X-Guest-Token!
    let unapp_credit = kernel.issue_store_credit(
        &unapproved_seller,
        "ten_p7_unapp",
        "guest:buyer_x",
        CurrencyCode::usd(),
        500,
        "unapp_ref",
    );
    assert!(
        matches!(unapp_credit, Err(CommerceError::Forbidden(_))),
        "unapproved seller MUST NOT issue store credit via issue_store_credit in Live mode"
    );

    let cross_xfer = kernel.transfer_stock(
        &seller,
        &SkuKey::new("ten_p7", "prod_p7-shop", Some("var_default".into()), "wh_1"),
        &SkuKey::new(
            "ten_p7_unapp",
            "prod_p7-unapp",
            Some("var_default".into()),
            "wh_1",
        ),
        1,
    );
    assert!(
        matches!(cross_xfer, Err(CommerceError::CrossTenantViolation { .. })),
        "transfer_stock across tenants MUST be rejected at CORE boundary"
    );

    let app = build_router(kernel.clone());
    for bad_tok in ["abc", "bad token!@#", &"x".repeat(200)] {
        let req = Request::builder()
            .method(axum::http::Method::GET)
            .uri("/api/v1/stores/p7-shop/cart")
            .header("x-guest-token", bad_tok)
            .body(Body::empty())
            .unwrap();
        let resp = app.clone().oneshot(req).await.unwrap();
        assert_eq!(
            resp.status(),
            StatusCode::BAD_REQUEST,
            "malformed X-Guest-Token '{bad_tok}' MUST return 400 Bad Request"
        );
    }
}
