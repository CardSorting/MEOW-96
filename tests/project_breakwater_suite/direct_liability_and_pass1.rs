// [LAYER: UI]
use super::common::*;

// =========================================================================
// TEST 15 — Hybrid Option B + Option C ("Iron Citadel Direct-Liability"):
//   1. Connect account creation sends controller[losses][payments]=stripe,
//      controller[fees][payer]=account, controller[stripe_dashboard][type]=full (ZERO type=express)
//   2. DirectChargeVerified approval rejects Unverified/PlatformOwned loss controller
//      and STILL requires paid $49 7-day seasoned shop setup
//   3. Live checkout sends Stripe-Account header + application_fee_amount + 3DS2
//      and ZERO transfer_data[destination]
//   4. Refund on Direct Charge sends Stripe-Account header and ZERO reverse_transfer
// =========================================================================
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn test_15_hybrid_direct_charge_stripe_losses_with_iron_citadel_friction() {
    use axum::http::HeaderMap;
    use std::sync::Mutex;

    let acct_body = Arc::new(Mutex::new(String::new()));
    let pi_body = Arc::new(Mutex::new(String::new()));
    let pi_acct_hdr = Arc::new(Mutex::new(Option::<String>::None));
    let ref_body = Arc::new(Mutex::new(String::new()));
    let ref_acct_hdr = Arc::new(Mutex::new(Option::<String>::None));

    let ab = acct_body.clone();
    let pb = pi_body.clone();
    let ph = pi_acct_hdr.clone();
    let rb = ref_body.clone();
    let rh = ref_acct_hdr.clone();

    let mock_stripe = Router::new()
        .route(
            "/v1/accounts",
            post(move |body: String| {
                let cap = ab.clone();
                async move {
                    *cap.lock().unwrap() = body;
                    (
                        StatusCode::OK,
                        Json(json!({
                            "id": "acct_hybrid_stripe_losses_01",
                            "controller": {
                                "losses": { "payments": "stripe" },
                                "fees": { "payer": "account" },
                                "stripe_dashboard": { "type": "full" }
                            }
                        })),
                    )
                }
            }),
        )
        .route(
            "/v1/payment_intents",
            post(move |headers: HeaderMap, body: String| {
                let cap_b = pb.clone();
                let cap_h = ph.clone();
                async move {
                    *cap_b.lock().unwrap() = body;
                    *cap_h.lock().unwrap() = headers
                        .get("stripe-account")
                        .and_then(|v| v.to_str().ok())
                        .map(ToString::to_string);
                    (
                        StatusCode::OK,
                        Json(json!({ "id": "pi_hybrid_direct_01", "status": "succeeded" })),
                    )
                }
            }),
        )
        .route(
            "/v1/refunds",
            post(move |headers: HeaderMap, body: String| {
                let cap_b = rb.clone();
                let cap_h = rh.clone();
                async move {
                    *cap_b.lock().unwrap() = body;
                    *cap_h.lock().unwrap() = headers
                        .get("stripe-account")
                        .and_then(|v| v.to_str().ok())
                        .map(ToString::to_string);
                    (
                        StatusCode::OK,
                        Json(json!({ "id": "re_hybrid_direct_01", "status": "succeeded" })),
                    )
                }
            }),
        );

    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move {
        let _ = axum::serve(listener, mock_stripe).await;
    });

    let stripe_cfg = StripeSandboxConfig {
        secret_key: format!("mock_hybrid_{}", Uuid::new_v4().simple()),
        api_base_url: format!("http://{addr}"),
        timeout_ms: 5_000,
    };

    // 1. Direct-liability Connect account creation sends controller[losses][payments]=stripe (NO type=express)
    let gw = StripeSandboxPaymentGateway::new(stripe_cfg.clone()).unwrap();
    let created = gw
        .create_direct_liability_connect_account(
            "ten_hybrid",
            Some("seller@hybrid.example"),
            "US",
            "idem_acct_hybrid_1",
        )
        .expect("direct-liability account creation succeeds");
    assert_eq!(created["id"], "acct_hybrid_stripe_losses_01");
    let acct_sent = acct_body.lock().unwrap().clone();
    assert!(
        acct_sent.contains("controller%5Blosses%5D%5Bpayments%5D=stripe")
            || acct_sent.contains("controller[losses][payments]=stripe"),
        "Connect account MUST set controller[losses][payments]=stripe; got: {acct_sent}"
    );
    assert!(
        acct_sent.contains("controller%5Bfees%5D%5Bpayer%5D=account")
            || acct_sent.contains("controller[fees][payer]=account"),
        "Connect account MUST set controller[fees][payer]=account; got: {acct_sent}"
    );
    assert!(
        !acct_sent.contains("type=express"),
        "Connect account MUST NOT use legacy platform-liable type=express; got: {acct_sent}"
    );

    // 2. Boot kernel in Hybrid DirectChargeVerified mode + Iron Citadel v4 friction
    let kernel = build_kernel_with_options(KernelRuntimeOptions {
        breakwater_live_default: true,
        stripe_sandbox: Some(stripe_cfg),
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
                funding_ref: "fund_hybrid_direct".to_string(),
                owner_approval_ref: "eo_hybrid_direct".to_string(),
                funded_capital_minor: 5_000,
                legacy_outstanding_principal_minor: 0,
                fee_contingency_minor: 0,
                currency: "USD".to_string(),
                charge_mode: ConnectChargeMode::DirectChargeVerified,
                global_budget_minor: 5_000,
                max_order_minor: 1_000,
                default_seller_budget_minor: 2_500,
                default_linked_group_budget_minor: 2_500,
                expires_at: Utc::now() + Duration::hours(12),
                velocity_thresholds: None,
                reason: "Hybrid Option B+C direct-charge pilot".to_string(),
            },
        )
        .unwrap();

    let owner = seed_seller_store(&kernel, "ten_hybrid", "hybrid-shop", 1_000, 10, false);
    kernel
        .update_tenant_billing_profile(
            &admin,
            "ten_hybrid",
            UpdateTenantBillingInput {
                plan_tier: Default::default(),
                subscription_status: SubscriptionStatus::Active,
                connect_account_id: Some("acct_hybrid_stripe_losses_01".to_string()),
                connect_charges_enabled: true,
                connect_payouts_enabled: true,
                cancel_at_period_end: false,
            },
        )
        .unwrap();

    let seasoned_receipt = StorefrontOpeningFeeReceipt {
        payment_ref: "pi_open_hybrid_49".to_string(),
        paid_minor: 4_900,
        currency: CurrencyCode::usd(),
        settled: true,
        disputed: false,
        settled_at: Utc::now() - Duration::days(9),
    };

    // 2a. Reject DirectChargeVerified if losses_controller is NOT StripeOwned!
    let bad_losses = kernel.approve_merchant_live_payments(
        &admin,
        "ten_hybrid",
        ApproveMerchantLiveInput {
            approved_connect_account_id: "acct_hybrid_stripe_losses_01".to_string(),
            charge_mode: ConnectChargeMode::DirectChargeVerified,
            losses_controller: StripeLossLiabilityController::PlatformOwned,
            fee_payer: StripeFeePayer::ConnectedAccount,
            can_accept_live_payments: true,
            can_receive_platform_payouts: false,
            linked_group_id: None,
            owner_user_ids: vec![owner.user_id.clone()],
            owner_emails: vec!["owner.hybrid-shop@googlemail.com".to_string()],
            seller_budget_minor: 2_500,
            max_order_minor: 1_000,
            approved_product_ids: vec!["prod_hybrid-shop".to_string()],
            verification_evidence: MerchantVerificationEvidence {
                business_verified: true,
                product_verified: true,
                pricing_verified: true,
                fulfillment_evidence_ref: Some("fulfill_hybrid".to_string()),
                notes: "hybrid test".to_string(),
            },
            opening_fee_receipt: Some(seasoned_receipt.clone()),
            reason: "should fail platform losses".to_string(),
        },
    );
    assert!(
        bad_losses.is_err(),
        "DirectChargeVerified MUST reject PlatformOwned loss liability controller"
    );

    // 2b. Approve with verified StripeOwned + ConnectedAccount + $49 9-day seasoned setup fee!
    kernel
        .approve_merchant_live_payments(
            &admin,
            "ten_hybrid",
            ApproveMerchantLiveInput {
                approved_connect_account_id: "acct_hybrid_stripe_losses_01".to_string(),
                charge_mode: ConnectChargeMode::DirectChargeVerified,
                losses_controller: StripeLossLiabilityController::StripeOwned,
                fee_payer: StripeFeePayer::ConnectedAccount,
                can_accept_live_payments: true,
                can_receive_platform_payouts: false,
                linked_group_id: None,
                owner_user_ids: vec![owner.user_id.clone()],
                owner_emails: vec!["owner.hybrid-shop@googlemail.com".to_string()],
                seller_budget_minor: 2_500,
                max_order_minor: 1_000,
                approved_product_ids: vec!["prod_hybrid-shop".to_string()],
                verification_evidence: MerchantVerificationEvidence {
                    business_verified: true,
                    product_verified: true,
                    pricing_verified: true,
                    fulfillment_evidence_ref: Some("fulfill_hybrid".to_string()),
                    notes: "hybrid direct verified".to_string(),
                },
                opening_fee_receipt: Some(seasoned_receipt),
                reason: "Hybrid direct-liability approval".to_string(),
            },
        )
        .expect("verified direct-liability merchant approves");

    // 3. Live $10.00 checkout sends Stripe-Account header + application_fee_amount + 3DS2 (NO transfer_data[destination])
    let buyer = "guest:hybrid_buyer_1";
    add_item_to_cart(&kernel, "ten_hybrid", "hybrid-shop", buyer);
    let out = kernel
        .checkout_with_live_context(
            "ten_hybrid",
            buyer,
            None,
            None,
            CheckoutInput {
                idempotency_key: "idem_hybrid_chk_1".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                warehouse_id: "wh_1".to_string(),
                customer_email: Some("buyer@hybrid.example".to_string()),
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
        .expect("hybrid direct-charge checkout succeeds");

    assert_eq!(
        pi_acct_hdr.lock().unwrap().as_deref(),
        Some("acct_hybrid_stripe_losses_01"),
        "Direct Charge MUST pass Stripe-Account header"
    );
    let pi_sent = pi_body.lock().unwrap().clone();
    assert!(
        !pi_sent.contains("transfer_data"),
        "Direct Charge MUST NOT send transfer_data[destination]; got: {pi_sent}"
    );
    assert!(
        pi_sent.contains("application_fee_amount="),
        "Direct Charge MUST collect platform application_fee_amount; got: {pi_sent}"
    );
    assert!(
        pi_sent.contains("request_three_d_secure") && pi_sent.contains("any"),
        "Direct Charge MUST mandate 3DS2 authentication; got: {pi_sent}"
    );

    // 4. Refunding that Direct Charge sends Stripe-Account header and ZERO reverse_transfer!
    kernel
        .refund_order(
            &admin,
            "ten_hybrid",
            &out.order.order_id,
            RefundInput {
                idempotency_key: "ref_hybrid_1".to_string(),
                amount_minor: Some(1_000),
                lines: Vec::new(),
                restock: false,
                to_store_credit: false,
                reason: "hybrid_direct_refund".to_string(),
            },
        )
        .expect("direct charge refund succeeds");
    assert_eq!(
        ref_acct_hdr.lock().unwrap().as_deref(),
        Some("acct_hybrid_stripe_losses_01"),
        "Direct Charge refund MUST run on seller's Stripe-Account"
    );
    let ref_sent = ref_body.lock().unwrap().clone();
    assert!(
        !ref_sent.contains("reverse_transfer"),
        "Direct Charge refund MUST NOT send reverse_transfer; got: {ref_sent}"
    );
    assert!(
        ref_sent.contains("refund_application_fee=false"),
        "Direct Charge refund MUST preserve platform application fee; got: {ref_sent}"
    );
}

// =========================================================================
// TEST 16 — Deep Hardening Proof:
//   1. Brand-new seller (prior == None) cannot self-attest Connect readiness
//   2. Stripe gateway rejects cleartext non-loopback http:// URLs
//   3. Direct Charge cancel_intent passes Stripe-Account header
//   4. DirectChargeVerified sellers cannot invoke platform payouts
//   5. Live mode blocks seller self-resolution of disputes & triggers 1-strike quarantine
//   6. Live SRE endpoints require auth; security headers & gift-card brute-force rate limit hold
// =========================================================================
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn test_16_deep_hardening_privilege_escalation_transport_rate_limit_and_one_strike_dispute() {
    use axum::http::HeaderMap;
    use std::sync::Mutex;

    // 1. Cleartext non-loopback Stripe URL MUST be rejected (prevents Bearer key exfiltration)
    let bad_http = StripeSandboxPaymentGateway::new(StripeSandboxConfig {
        secret_key: format!("mock_tls_{}", Uuid::new_v4().simple()),
        api_base_url: "http://api.stripe.com".to_string(),
        timeout_ms: 5_000,
    });
    assert!(
        bad_http.is_err(),
        "StripeSandboxPaymentGateway MUST reject cleartext non-loopback http:// URLs"
    );

    // 2. Direct Charge cancel_intent MUST send Stripe-Account header
    let cancel_hdr = Arc::new(Mutex::new(Option::<String>::None));
    let ch = cancel_hdr.clone();
    let mock_stripe = Router::new()
        .route(
            "/v1/payment_intents",
            post(|| async {
                (
                    StatusCode::OK,
                    Json(json!({ "id": "pi_cancel_direct_01", "status": "requires_confirmation" })),
                )
            }),
        )
        .route(
            "/v1/payment_intents/:id/cancel",
            post(move |headers: HeaderMap| {
                let cap = ch.clone();
                async move {
                    *cap.lock().unwrap() = headers
                        .get("stripe-account")
                        .and_then(|v| v.to_str().ok())
                        .map(ToString::to_string);
                    (
                        StatusCode::OK,
                        Json(json!({ "id": "pi_cancel_direct_01", "status": "canceled" })),
                    )
                }
            }),
        );
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move {
        let _ = axum::serve(listener, mock_stripe).await;
    });

    let gw = StripeSandboxPaymentGateway::new(StripeSandboxConfig {
        secret_key: format!("mock_cancel_{}", Uuid::new_v4().simple()),
        api_base_url: format!("http://{addr}"),
        timeout_ms: 5_000,
    })
    .unwrap();
    use meow96::domain::interfaces::IPaymentGateway;
    use meow96::domain::payment::PaymentRoutingContext;
    let pi = gw
        .create_intent_routed(
            "ten_h16",
            "guest:b1",
            1_000,
            &CurrencyCode::usd(),
            "idem_pi_cancel_1",
            "hash_1",
            PaymentRoutingContext {
                execution_mode: PaymentExecutionMode::Live,
                charge_mode: ConnectChargeMode::DirectChargeVerified,
                destination_account_id: Some("acct_cancel_direct_01".to_string()),
                application_fee_minor: Some(220),
                ..Default::default()
            },
        )
        .expect("create direct intent ok");
    assert!(gw
        .cancel_intent("ten_h16", &pi.intent_id, "idem_cancel_1")
        .expect("cancel direct intent ok"));
    assert_eq!(
        cancel_hdr.lock().unwrap().as_deref(),
        Some("acct_cancel_direct_01"),
        "Direct Charge cancel_intent MUST pass Stripe-Account header"
    );

    // 3. Boot Live kernel to verify privilege escalation, Direct Charge payout lock, 1-strike dispute & HTTP controls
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
                funding_ref: "fund_h16".to_string(),
                owner_approval_ref: "eo_h16".to_string(),
                funded_capital_minor: 5_000,
                legacy_outstanding_principal_minor: 0,
                fee_contingency_minor: 0,
                currency: "USD".to_string(),
                charge_mode: ConnectChargeMode::DirectChargeVerified,
                global_budget_minor: 5_000,
                max_order_minor: 1_000,
                default_seller_budget_minor: 2_500,
                default_linked_group_budget_minor: 2_500,
                expires_at: Utc::now() + Duration::hours(12),
                velocity_thresholds: None,
                reason: "deep hardening proof".to_string(),
            },
        )
        .unwrap();

    let seller = seed_seller_store(&kernel, "ten_h16", "h16-shop", 1_000, 10, false);

    // 3a. Brand-new seller (prior == None) CANNOT self-attest connect_charges_enabled=true!
    let self_attest = kernel.update_tenant_billing_profile(
        &seller,
        "ten_h16",
        UpdateTenantBillingInput {
            plan_tier: Default::default(),
            subscription_status: SubscriptionStatus::Active,
            connect_account_id: Some("acct_self_attest".to_string()),
            connect_charges_enabled: true,
            connect_payouts_enabled: true,
            cancel_at_period_end: false,
        },
    );
    assert!(
        self_attest.is_err(),
        "brand-new seller must NEVER self-attest Connect charges/payouts readiness"
    );

    // Admin provisions Connect + approves DirectChargeVerified
    kernel
        .update_tenant_billing_profile(
            &admin,
            "ten_h16",
            UpdateTenantBillingInput {
                plan_tier: Default::default(),
                subscription_status: SubscriptionStatus::Active,
                connect_account_id: Some("acct_h16_direct".to_string()),
                connect_charges_enabled: true,
                connect_payouts_enabled: true,
                cancel_at_period_end: false,
            },
        )
        .unwrap();
    kernel
        .approve_merchant_live_payments(
            &admin,
            "ten_h16",
            ApproveMerchantLiveInput {
                approved_connect_account_id: "acct_h16_direct".to_string(),
                charge_mode: ConnectChargeMode::DirectChargeVerified,
                losses_controller: StripeLossLiabilityController::StripeOwned,
                fee_payer: StripeFeePayer::ConnectedAccount,
                can_accept_live_payments: true,
                can_receive_platform_payouts: true,
                linked_group_id: None,
                owner_user_ids: vec![seller.user_id.clone()],
                owner_emails: vec!["owner.h16-shop@googlemail.com".to_string()],
                seller_budget_minor: 2_500,
                max_order_minor: 1_000,
                approved_product_ids: vec!["prod_h16-shop".to_string()],
                verification_evidence: MerchantVerificationEvidence {
                    business_verified: true,
                    product_verified: true,
                    pricing_verified: true,
                    fulfillment_evidence_ref: Some("fulfill_h16".to_string()),
                    notes: "h16".to_string(),
                },
                opening_fee_receipt: Some(StorefrontOpeningFeeReceipt {
                    payment_ref: "pi_open_h16".to_string(),
                    paid_minor: 4_900,
                    currency: CurrencyCode::usd(),
                    settled: true,
                    disputed: false,
                    settled_at: Utc::now() - Duration::days(10),
                }),
                reason: "h16 direct approval".to_string(),
            },
        )
        .unwrap();

    // 3b. DirectChargeVerified merchant CANNOT draw platform payouts (Stripe pays seller directly!)
    let direct_payout_err = kernel.create_merchant_payout(
        &admin,
        "ten_h16",
        meow96::core::CreatePayoutInput {
            idempotency_key: "po_direct_forbidden".to_string(),
            amount_minor: 100,
            currency: "USD".to_string(),
            destination_label: "acct_h16_direct".to_string(),
            memo: "should fail".to_string(),
        },
    );
    assert!(
        direct_payout_err.is_err(),
        "DirectChargeVerified merchant must be blocked from platform payouts"
    );

    // 3c. Complete one live order, then verify seller CANNOT record/resolve disputes, and admin dispute quarantines seller!
    add_item_to_cart(&kernel, "ten_h16", "h16-shop", "guest:h16_b1");
    let out = kernel
        .checkout_with_live_context(
            "ten_h16",
            "guest:h16_b1",
            None,
            None,
            CheckoutInput {
                idempotency_key: "idem_h16_ord1".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                warehouse_id: "wh_1".to_string(),
                customer_email: Some("buyer@h16.example".to_string()),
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
        .expect("live order ok");

    assert!(
        kernel
            .record_order_dispute(
                &seller,
                "ten_h16",
                &out.order.order_id,
                "dp_1",
                1_000,
                "fraud"
            )
            .is_err(),
        "seller must NOT be allowed to record live chargeback disputes"
    );
    assert!(
        kernel
            .resolve_order_dispute(
                &seller,
                "ten_h16",
                &out.order.order_id,
                true,
                None,
                "fake win".into()
            )
            .is_err(),
        "seller must NOT be allowed to self-resolve live disputes as won"
    );

    // PlatformAdmin records dispute -> immediate 1-strike seller quarantine!
    kernel
        .record_order_dispute(
            &admin,
            "ten_h16",
            &out.order.order_id,
            "dp_real_1",
            1_000,
            "fraudulent",
        )
        .expect("admin dispute recorded");
    assert_eq!(
        kernel.get_tenant("ten_h16").unwrap().status,
        TenantStatus::Quarantined,
        "live chargeback dispute MUST immediately quarantine seller (1-strike freeze)"
    );

    // 4. HTTP Surface Hardening: Live SRE endpoints require auth + HSTS/CSP headers + gift card brute-force rate limit
    let app = build_router(kernel.clone());
    for sre_uri in [
        "/api/v1/sre/governance",
        "/api/v1/sre/diagnostics",
        "/api/v1/sre/containment",
        "/metrics",
    ] {
        let resp = app
            .clone()
            .oneshot(Request::builder().uri(sre_uri).body(Body::empty()).unwrap())
            .await
            .unwrap();
        assert_eq!(
            resp.status(),
            StatusCode::UNAUTHORIZED,
            "Live SRE endpoint {sre_uri} MUST reject unauthenticated requests"
        );
        assert!(resp.headers().contains_key("strict-transport-security"));
        assert!(resp.headers().contains_key("content-security-policy"));
        assert!(resp.headers().contains_key("permissions-policy"));
    }

    // Gift-card lookup brute-force rate limit (10 req / 60s -> 11th returns 429)
    let mut saw_429 = false;
    for attempt in 0..12 {
        let resp = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/v1/stores/h16-shop/gift-cards/lookup")
                    .header("content-type", "application/json")
                    .header("cf-connecting-ip", "203.0.113.42")
                    .body(Body::from(format!(r#"{{"code":"GC-BRUTE-{attempt}"}}"#)))
                    .unwrap(),
            )
            .await
            .unwrap();
        if resp.status() == StatusCode::TOO_MANY_REQUESTS {
            saw_429 = true;
            break;
        }
    }
    assert!(
        saw_429,
        "unauthenticated gift-card lookup MUST rate-limit brute-force probes with 429"
    );
}
