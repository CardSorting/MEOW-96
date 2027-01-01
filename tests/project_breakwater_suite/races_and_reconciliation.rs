// [LAYER: UI]
use super::common::*;

#[tokio::test]
async fn test_04_seller_changes_price_destination_or_account_after_approval_denies_stale_grant() {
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
                funding_ref: "fund_t4".to_string(),
                owner_approval_ref: "eo_t4".to_string(),
                funded_capital_minor: 50_000,
                legacy_outstanding_principal_minor: 0,
                fee_contingency_minor: 5_000,
                currency: "USD".to_string(),
                charge_mode: ConnectChargeMode::DestinationCharge,
                global_budget_minor: 40_000,
                max_order_minor: 20_000,
                default_seller_budget_minor: 20_000,
                default_linked_group_budget_minor: 20_000,
                expires_at: Utc::now() + Duration::hours(12),
                velocity_thresholds: None,
                reason: "post-approval mutation test".to_string(),
            },
        )
        .unwrap();

    let seller = seed_seller_store(&kernel, "ten_mut", "mut-shop", 1_000, 20, false);
    enable_connect_and_approve(
        &kernel,
        &admin,
        "ten_mut",
        "mut-shop",
        "acct_original",
        None,
        20_000,
        10_000,
        "ev_mut",
    );

    // 1. Mint a live PaymentIntent while approved at $10.00.
    add_item_to_cart(&kernel, "ten_mut", "mut-shop", "guest:buyer_p1");
    let pi1 = kernel
        .create_payment_intent(
            "ten_mut",
            "guest:buyer_p1",
            PaymentRail::Stripe,
            1_000,
            &CurrencyCode::usd(),
            "pi_before_price_change",
        )
        .expect("approved intent ok");

    // 2. Seller silently raises product price to $15.00 after approval -> approval auto-invalidated!
    let mut prod = kernel.list_products("ten_mut").unwrap().pop().unwrap();
    prod.base_price_minor = 1_500;
    prod.variants[0].price_minor = 1_500;
    prod.version += 1;
    kernel.upsert_product(&seller, prod).unwrap();

    let auth_after_price = kernel
        .get_merchant_breakwater_auth(&admin, "ten_mut")
        .unwrap();
    assert!(!auth_after_price.operator_approved);
    assert!(auth_after_price.needs_rereview);

    let stale_price_err = kernel
        .checkout(
            "ten_mut",
            "guest:buyer_p1",
            None,
            None,
            CheckoutInput {
                idempotency_key: "chk_stale_price".to_string(),
                warehouse_id: "wh_1".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: Some("b@test.dev".to_string()),
                promo_codes: Vec::new(),
                shipping_minor: 0,
                shipping_address: None,
                payment_rail: PaymentRail::Stripe,
                payment_intent_id: Some(pi1.intent_id),
                simulate_payment_timeout: false,
                sales_channel: Default::default(),
            },
        )
        .await;
    assert!(
        stale_price_err.is_err(),
        "stale intent after seller price change must be denied"
    );

    // 3. Re-approve at $15.00, mint intent, then swap Connect destination account -> DENIED!
    enable_connect_and_approve(
        &kernel,
        &admin,
        "ten_mut",
        "mut-shop",
        "acct_original",
        None,
        20_000,
        10_000,
        "ev_mut_2",
    );
    add_item_to_cart(&kernel, "ten_mut", "mut-shop", "guest:buyer_p2");
    let pi2 = kernel
        .create_payment_intent(
            "ten_mut",
            "guest:buyer_p2",
            PaymentRail::Stripe,
            1_500,
            &CurrencyCode::usd(),
            "pi_before_acct_swap",
        )
        .expect("re-approved intent ok");

    // Change destination Connect account -> invalidates approval & blocks stale grant!
    kernel
        .update_tenant_billing_profile(
            &seller,
            "ten_mut",
            UpdateTenantBillingInput {
                plan_tier: Default::default(),
                subscription_status: SubscriptionStatus::Active,
                connect_account_id: Some("acct_hijacked".to_string()),
                connect_charges_enabled: true,
                connect_payouts_enabled: true,
                cancel_at_period_end: false,
            },
        )
        .unwrap();
    let stale_acct_err = kernel
        .checkout(
            "ten_mut",
            "guest:buyer_p2",
            None,
            None,
            CheckoutInput {
                idempotency_key: "chk_stale_acct".to_string(),
                warehouse_id: "wh_1".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: Some("b2@test.dev".to_string()),
                promo_codes: Vec::new(),
                shipping_minor: 0,
                shipping_address: None,
                payment_rail: PaymentRail::Stripe,
                payment_intent_id: Some(pi2.intent_id),
                simulate_payment_timeout: false,
                sales_channel: Default::default(),
            },
        )
        .await;
    assert!(
        stale_acct_err.is_err(),
        "stale intent after Connect destination swap must be denied"
    );

    // 4. Direct gateway guard: StripeSandboxPaymentGateway MUST NEVER fall back to platform-only charge!
    let gw = StripeSandboxPaymentGateway::new(StripeSandboxConfig {
        secret_key: format!("mock_gw_never_called_{}", Uuid::new_v4().simple()),
        api_base_url: "http://127.0.0.1:9".to_string(),
        timeout_ms: 500,
    })
    .unwrap();
    use meow96::domain::interfaces::IPaymentGateway;
    let fallback_err = gw.create_intent(
        "ten_mut",
        "guest:x",
        1_000,
        &CurrencyCode::usd(),
        "idem_no_dest",
        "hash",
    );
    assert!(
        matches!(fallback_err, Err(CommerceError::Forbidden(_))),
        "gateway must fail closed without destination Connect account"
    );
}

#[tokio::test]
async fn test_05_crash_before_dispatch_timeout_after_acceptance_duplicate_and_reordered_events() {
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
                funding_ref: "fund_t5".to_string(),
                owner_approval_ref: "eo_t5".to_string(),
                funded_capital_minor: 50_000,
                legacy_outstanding_principal_minor: 0,
                fee_contingency_minor: 5_000,
                currency: "USD".to_string(),
                charge_mode: ConnectChargeMode::DestinationCharge,
                global_budget_minor: 30_000,
                max_order_minor: 10_000,
                default_seller_budget_minor: 30_000,
                default_linked_group_budget_minor: 30_000,
                expires_at: Utc::now() + Duration::hours(12),
                velocity_thresholds: None,
                reason: "crash & webhook idempotency proof".to_string(),
            },
        )
        .unwrap();
    let seller = seed_seller_store(&kernel, "ten_t5", "t5-shop", 1_000, 20, false);
    enable_connect_and_approve(
        &kernel, &admin, "ten_t5", "t5-shop", "acct_t5", None, 30_000, 10_000, "ev_t5",
    );

    // 1. Crash BEFORE provider dispatch -> reservation persisted, 0 orders created.
    add_item_to_cart(&kernel, "ten_t5", "t5-shop", "guest:crash_b");
    let crash_err = kernel
        .checkout_with_live_context(
            "ten_t5",
            "guest:crash_b",
            None,
            None,
            CheckoutInput {
                idempotency_key: "op_crash_1".to_string(),
                warehouse_id: "wh_1".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: Some("crash@test.dev".to_string()),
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
                simulate_pre_dispatch_crash: true,
                ..Default::default()
            },
        )
        .await;
    assert!(crash_err.is_err());
    assert_eq!(
        kernel.breakwater_status(&admin).unwrap().reserved_minor,
        1_000
    );

    // Altered retry with DIFFERENT shipping/amount under SAME operation_key -> REJECTED!
    let altered_err = kernel
        .checkout(
            "ten_t5",
            "guest:crash_b",
            None,
            None,
            CheckoutInput {
                idempotency_key: "op_crash_1".to_string(),
                warehouse_id: "wh_1".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: Some("crash@test.dev".to_string()),
                promo_codes: Vec::new(),
                shipping_minor: 500, // Altered amount!
                shipping_address: None,
                payment_rail: PaymentRail::Stripe,
                payment_intent_id: None,
                simulate_payment_timeout: false,
                sales_channel: Default::default(),
            },
        )
        .await;
    assert!(matches!(altered_err, Err(CommerceError::Conflict(_))));

    // Identical retry succeeds cleanly -> strictly ONE economic effect ($10 captured, $0 reserved)!
    let recovered = kernel
        .checkout(
            "ten_t5",
            "guest:crash_b",
            None,
            None,
            CheckoutInput {
                idempotency_key: "op_crash_1".to_string(),
                warehouse_id: "wh_1".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: Some("crash@test.dev".to_string()),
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
        .expect("identical retry succeeds");
    assert_eq!(recovered.order.total_minor, 1_000);
    let st1 = kernel.breakwater_status(&admin).unwrap();
    assert_eq!(st1.captured_minor, 1_000);
    assert_eq!(st1.reserved_minor, 0);

    // 2. Timeout after provider acceptance -> UnknownAmbiguous stays reserved until reconciled!
    add_item_to_cart(&kernel, "ten_t5", "t5-shop", "guest:timeout_b");
    let ambig = kernel
        .checkout(
            "ten_t5",
            "guest:timeout_b",
            None,
            None,
            CheckoutInput {
                idempotency_key: "op_timeout_1".to_string(),
                warehouse_id: "wh_1".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: Some("timeout@test.dev".to_string()),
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
        .expect("ambiguous outcome");
    assert!(ambig.ambiguous);
    assert_eq!(
        kernel
            .breakwater_status(&admin)
            .unwrap()
            .unknown_ambiguous_minor,
        1_000
    );
    // Seller cannot auto-void unknown live exposure via recover_stale_ambiguous_orders!
    let stale_rep = kernel
        .recover_stale_ambiguous_orders(&seller, "ten_t5", 0)
        .unwrap();
    assert!(stale_rep.recovered_order_ids.is_empty());

    // 3. Reordered & duplicate signed webhooks + unmatched payment without local order.
    let now_ts = Utc::now().timestamp();
    let pi_ref = ambig.order.payment_intent_id.clone().unwrap();
    // Out-of-order: partial refund webhook arrives BEFORE capture webhook!
    let ev_refund = BreakwaterWebhookEvent {
        event_id: "evt_oo_refund_1".to_string(),
        provider: "stripe".to_string(),
        tenant_id: "ten_t5".to_string(),
        account_id: Some("acct_t5".to_string()),
        kind: BreakwaterWebhookKind::RefundSucceeded,
        order_id: Some(ambig.order.order_id.clone()),
        provider_ref: pi_ref.clone(),
        adjustment_id: Some("re_oo_1".to_string()),
        amount_minor: 400,
        currency: "USD".to_string(),
        fee_minor: 0,
        dispute_deadline_utc: None,
        timestamp_secs: now_ts,
    };
    let raw_r = serde_json::to_vec(&ev_refund).unwrap();
    let sig_r = sign_meow96_webhook("whsec_t5-shop", now_ts, &raw_r);
    let r_out = kernel
        .ingest_breakwater_webhook(&raw_r, &sig_r, WebhookSignatureScheme::Meow96Sha256)
        .unwrap();
    assert!(!r_out.duplicate);

    // Capture webhook arrives next + duplicate replay -> captured counted ONCE!
    let ev_cap = BreakwaterWebhookEvent {
        event_id: "evt_cap_ambig_1".to_string(),
        provider: "stripe".to_string(),
        tenant_id: "ten_t5".to_string(),
        account_id: Some("acct_t5".to_string()),
        kind: BreakwaterWebhookKind::PaymentCaptured,
        order_id: Some(ambig.order.order_id.clone()),
        provider_ref: pi_ref,
        adjustment_id: None,
        amount_minor: 1_000,
        currency: "USD".to_string(),
        fee_minor: 59,
        dispute_deadline_utc: None,
        timestamp_secs: now_ts,
    };
    let raw_c = serde_json::to_vec(&ev_cap).unwrap();
    let sig_c = sign_meow96_webhook("whsec_t5-shop", now_ts, &raw_c);
    let c1 = kernel
        .ingest_breakwater_webhook(&raw_c, &sig_c, WebhookSignatureScheme::Meow96Sha256)
        .unwrap();
    assert!(!c1.duplicate);
    let c2 = kernel
        .ingest_breakwater_webhook(&raw_c, &sig_c, WebhookSignatureScheme::Meow96Sha256)
        .unwrap();
    assert!(c2.duplicate);

    // Payment WITHOUT any local order -> recorded as UnmatchedPaymentRecord!
    let ev_unmatched = BreakwaterWebhookEvent {
        event_id: "evt_unmatched_1".to_string(),
        provider: "stripe".to_string(),
        tenant_id: "ten_t5".to_string(),
        account_id: Some("acct_t5".to_string()),
        kind: BreakwaterWebhookKind::PaymentCaptured,
        order_id: None,
        provider_ref: "pi_external_orphan_99".to_string(),
        adjustment_id: None,
        amount_minor: 2_500,
        currency: "USD".to_string(),
        fee_minor: 0,
        dispute_deadline_utc: None,
        timestamp_secs: now_ts,
    };
    let raw_u = serde_json::to_vec(&ev_unmatched).unwrap();
    let sig_u = sign_meow96_webhook("whsec_t5-shop", now_ts, &raw_u);
    let u_out = kernel
        .ingest_breakwater_webhook(&raw_u, &sig_u, WebhookSignatureScheme::Meow96Sha256)
        .unwrap();
    assert!(u_out.unmatched_payment_recorded);

    let st_final = kernel.breakwater_status(&admin).unwrap();
    assert_eq!(st_final.captured_minor, 2_000, "2 x $10 captured once each");
    assert_eq!(st_final.unknown_ambiguous_minor, 0);
    assert_eq!(st_final.unmatched_external_minor, 2_500);
    assert_eq!(st_final.unmatched_records_count, 1);
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn test_06_suspension_races_outstanding_intent_and_queued_retry_late_settlement_escalated() {
    // Mock Stripe server cancels pi_cancel_ok cleanly, refuses cancel on pi_in_flight_unconfirmed.
    let mock_stripe = Router::new()
        .route(
            "/v1/payment_intents",
            post(|| async {
                (
                    StatusCode::OK,
                    Json(json!({ "id": format!("pi_live_{}", Uuid::new_v4().simple()), "status": "requires_confirmation" })),
                )
            }),
        )
        .route(
            "/v1/payment_intents/:id/cancel",
            post(|AxumPath(id): AxumPath<String>| async move {
                if id.contains("unconfirmed") {
                    (
                        StatusCode::CONFLICT,
                        Json(json!({ "error": { "message": "already_processing" } })),
                    )
                } else {
                    (
                        StatusCode::OK,
                        Json(json!({ "id": id, "status": "canceled" })),
                    )
                }
            }),
        );
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let server = tokio::spawn(async move {
        let _ = axum::serve(listener, mock_stripe).await;
    });

    let kernel = build_kernel_with_options(KernelRuntimeOptions {
        stripe_sandbox: Some(StripeSandboxConfig {
            secret_key: format!("mock_susp_key_{}", Uuid::new_v4().simple()),
            api_base_url: format!("http://{addr}"),
            timeout_ms: 2_000,
        }),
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
                funding_ref: "fund_t6".to_string(),
                owner_approval_ref: "eo_t6".to_string(),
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
                velocity_thresholds: None,
                reason: "suspension race test".to_string(),
            },
        )
        .unwrap();

    // Digital product so we can prove ZERO digital entitlements are granted on late post-stop capture!
    seed_seller_store(&kernel, "ten_s_stop", "s-stop", 1_000, 0, true);
    seed_seller_store(&kernel, "ten_s_keep", "s-keep", 1_000, 0, true);
    enable_connect_and_approve(
        &kernel,
        &admin,
        "ten_s_stop",
        "s-stop",
        "acct_stop",
        None,
        20_000,
        10_000,
        "ev_stop",
    );
    enable_connect_and_approve(
        &kernel,
        &admin,
        "ten_s_keep",
        "s-keep",
        "acct_keep",
        None,
        20_000,
        10_000,
        "ev_keep",
    );

    // Create 1 cancellable PaymentIntent AND 1 ambiguous in-flight order (unconfirmed cancel).
    add_item_to_cart(&kernel, "ten_s_stop", "s-stop", "guest:b_cancel");
    let pi_cancel = kernel
        .create_payment_intent(
            "ten_s_stop",
            "guest:b_cancel",
            PaymentRail::Stripe,
            1_000,
            &CurrencyCode::usd(),
            "pi_cancellable_1",
        )
        .unwrap();

    add_item_to_cart(&kernel, "ten_s_stop", "s-stop", "guest:b_inflight");
    let inflight = kernel
        .checkout(
            "ten_s_stop",
            "guest:b_inflight",
            None,
            None,
            CheckoutInput {
                idempotency_key: "op_inflight_unconfirmed".to_string(),
                warehouse_id: "wh_1".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: Some("late@test.dev".to_string()),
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
    let inflight_pi = inflight.order.payment_intent_id.clone().unwrap();
    // Mark intent ID containing "unconfirmed" so mock Stripe refuses cancel, proving separation!
    kernel
        .breakwater_store()
        .mark_reservation_unknown(
            "chk:ten_s_stop:guest:b_inflight:op_inflight_unconfirmed",
            Some("pi_unconfirmed_late_1"),
            "still_processing_at_stripe",
        )
        .unwrap();

    // Seller-only suspension: cancels pi_cancel, keeps pi_unconfirmed tracked as unresolved!
    let rep = kernel
        .suspend_seller_live_payments(&admin, "ten_s_stop", "suspected_fraud".to_string())
        .unwrap();
    assert!(
        rep.provider_confirmed_cancelled_intents
            .contains(&pi_cancel.intent_id),
        "cancellable intent must be provider-confirmed cancelled"
    );
    assert!(
        rep.unresolved_in_flight_intents
            .iter()
            .any(|id| id == "pi_unconfirmed_late_1"),
        "uncancellable in-flight intent must remain tracked as unresolved exposure"
    );
    assert_eq!(rep.unresolved_exposure_minor, 1_000);

    // Queued retry on suspended seller's previously issued intent MUST BE BLOCKED!
    let retry_err = kernel
        .checkout(
            "ten_s_stop",
            "guest:b_cancel",
            None,
            None,
            CheckoutInput {
                idempotency_key: "queued_retry_after_stop".to_string(),
                warehouse_id: "wh_1".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: Some("retry@test.dev".to_string()),
                promo_codes: Vec::new(),
                shipping_minor: 0,
                shipping_address: None,
                payment_rail: PaymentRail::Stripe,
                payment_intent_id: Some(pi_cancel.intent_id),
                simulate_payment_timeout: false,
                sales_channel: Default::default(),
            },
        )
        .await;
    assert!(
        retry_err.is_err(),
        "queued retry on suspended seller must be blocked"
    );

    // Other approved seller (`ten_s_keep`) is NOT blocked by seller-only stop!
    add_item_to_cart(&kernel, "ten_s_keep", "s-keep", "guest:ok_other");
    assert!(kernel
        .create_payment_intent(
            "ten_s_keep",
            "guest:ok_other",
            PaymentRail::Stripe,
            1_000,
            &CurrencyCode::usd(),
            "pi_keep_ok",
        )
        .is_ok());

    // Now trigger GLOBAL stop -> `ten_s_keep` is ALSO stopped immediately!
    let _ = kernel
        .suspend_global_live_payments(&admin, "global_emergency_stop".to_string())
        .unwrap();
    add_item_to_cart(&kernel, "ten_s_keep", "s-keep", "guest:blocked_global");
    assert!(kernel
        .create_payment_intent(
            "ten_s_keep",
            "guest:blocked_global",
            PaymentRail::Stripe,
            1_000,
            &CurrencyCode::usd(),
            "pi_global_blocked",
        )
        .is_err());

    // Late signed settlement webhook arrives for the unresolved order AFTER suspension!
    let now_ts = Utc::now().timestamp();
    let late_ev = BreakwaterWebhookEvent {
        event_id: "evt_late_capture_1".to_string(),
        provider: "stripe".to_string(),
        tenant_id: "ten_s_stop".to_string(),
        account_id: Some("acct_stop".to_string()),
        kind: BreakwaterWebhookKind::PaymentCaptured,
        order_id: Some(inflight.order.order_id.clone()),
        provider_ref: inflight_pi,
        adjustment_id: None,
        amount_minor: 1_000,
        currency: "USD".to_string(),
        fee_minor: 59,
        dispute_deadline_utc: None,
        timestamp_secs: now_ts,
    };
    let raw_late = serde_json::to_vec(&late_ev).unwrap();
    let sig_late = sign_meow96_webhook("whsec_s-stop", now_ts, &raw_late);
    let late_out = kernel
        .ingest_breakwater_webhook(&raw_late, &sig_late, WebhookSignatureScheme::Meow96Sha256)
        .unwrap();
    assert!(late_out.late_after_suspension);

    // Order is recorded as Captured, fulfillment is SuspendedHold, ZERO digital entitlements granted!
    let ord = kernel
        .get_order("ten_s_stop", &inflight.order.order_id)
        .unwrap();
    assert_eq!(ord.payment_status, PaymentStatus::Captured);
    assert_eq!(ord.fulfillment_status, FulfillmentStatus::SuspendedHold);
    let ents = kernel
        .list_order_entitlements(&admin, "ten_s_stop", &inflight.order.order_id)
        .unwrap();
    assert!(
        ents.is_empty(),
        "late post-stop settlement must NEVER auto-grant digital fulfillment"
    );
    let status = kernel.breakwater_status(&admin).unwrap();
    assert!(status.late_settled_minor >= 1_000);
    assert!(status
        .active_alerts
        .iter()
        .any(|a| a.code == "late_settlement_after_stop"));
    server.abort();
}
