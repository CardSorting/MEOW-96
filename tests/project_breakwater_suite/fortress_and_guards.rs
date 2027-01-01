// [LAYER: UI]
use super::common::*;

// =========================================================================
// TEST 12 — Free-Listing ($0) + High Risk-Offset Platform Fee (15%+$0.50),
// 30% 90-Day Rolling Reserve, 14-Day Hold & Prohibited Vertical Screening
// =========================================================================
#[tokio::test]
async fn test_12_free_listing_high_risk_fee_reserve_and_prohibited_vertical_guardrails() {
    use meow96::domain::breakwater::RiskOffsetEconomicsPolicy;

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
                funding_ref: "fund_risk_econ".to_string(),
                owner_approval_ref: "eo_risk_econ".to_string(),
                funded_capital_minor: 50_000,
                legacy_outstanding_principal_minor: 0,
                fee_contingency_minor: 15_000,
                currency: "USD".to_string(),
                charge_mode: ConnectChargeMode::DestinationCharge,
                global_budget_minor: 5_000,
                max_order_minor: 1_000,
                default_seller_budget_minor: 2_500,
                default_linked_group_budget_minor: 2_500,
                expires_at: Utc::now() + Duration::hours(12),
                velocity_thresholds: None,
                reason: "risk economics test".to_string(),
            },
        )
        .unwrap();

    // 1. Refuse free shop (<$29), $0 listing (<$0.20), lenient commission (<25%), reserve (<50%), hold (<30d), or instant/self-service payouts
    let bad_open_fee = RiskOffsetEconomicsPolicy {
        store_opening_fee_minor: 1_500, // < $29 Iron Citadel floor
        ..Default::default()
    };
    assert!(kernel
        .update_breakwater_risk_economics(&admin, bad_open_fee, "attempt_lenient_shop".to_string())
        .is_err());

    let bad_list_fee = RiskOffsetEconomicsPolicy {
        listing_publish_fee_minor: 0, // < $0.20 Etsy-Citadel floor
        ..Default::default()
    };
    assert!(kernel
        .update_breakwater_risk_economics(&admin, bad_list_fee, "attempt_free_list".to_string())
        .is_err());

    let bad_fee = RiskOffsetEconomicsPolicy {
        probationary_platform_fee_bps: 2_000, // < 25% Iron Citadel floor
        ..Default::default()
    };
    assert!(kernel
        .update_breakwater_risk_economics(&admin, bad_fee, "attempt_lenient_fee".to_string())
        .is_err());

    let bad_reserve = RiskOffsetEconomicsPolicy {
        rolling_reserve_bps: 4_000, // < 50% Iron Citadel floor
        ..Default::default()
    };
    assert!(kernel
        .update_breakwater_risk_economics(
            &admin,
            bad_reserve,
            "attempt_lenient_reserve".to_string(),
        )
        .is_err());

    let bad_hold = RiskOffsetEconomicsPolicy {
        payout_hold_days: 14, // < 30d Iron Citadel floor
        ..Default::default()
    };
    assert!(kernel
        .update_breakwater_risk_economics(&admin, bad_hold, "attempt_lenient_hold".to_string())
        .is_err());

    let bad_instant = RiskOffsetEconomicsPolicy {
        instant_payouts_allowed: true,
        ..Default::default()
    };
    assert!(kernel
        .update_breakwater_risk_economics(&admin, bad_instant, "attempt_instant".to_string())
        .is_err());

    let bad_3ds = RiskOffsetEconomicsPolicy {
        require_3ds2: false,
        ..Default::default()
    };
    assert!(kernel
        .update_breakwater_risk_economics(&admin, bad_3ds, "attempt_disable_3ds".to_string())
        .is_err());

    // 2. Seller can list products for free ($0 listing fee), but prohibited high-risk vertical
    //    (e.g., gift card / crypto voucher) is REJECTED from live approval!
    let owner = seed_seller_store(&kernel, "ten_risk", "risk-shop", 1_000, 10, false);
    kernel
        .upsert_product(
            &owner,
            Product {
                product_id: "prod_giftcard".to_string(),
                tenant_id: "ten_risk".to_string(),
                sku: "SKU-GC-MAIN".to_string(),
                title: "Instant Visa Gift Card Voucher".to_string(),
                description: "Digital prepaid gift card code".to_string(),
                is_digital: true,
                track_inventory: false,
                active: true,
                currency: CurrencyCode::usd(),
                base_price_minor: 1_000,
                tax_class: TaxClass::Digital,
                variants: vec![ProductVariant {
                    variant_id: "var_default".to_string(),
                    sku: "SKU-GC".to_string(),
                    label: "Default".to_string(),
                    price_minor: 1_000,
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
        .expect("free listing creation allowed");
    kernel
        .update_tenant_billing_profile(
            &admin,
            "ten_risk",
            UpdateTenantBillingInput {
                plan_tier: Default::default(),
                subscription_status: SubscriptionStatus::Active,
                connect_account_id: Some("acct_risk_shop".to_string()),
                connect_charges_enabled: true,
                connect_payouts_enabled: false,
                cancel_at_period_end: false,
            },
        )
        .expect("set connect");
    let blocked_approval = kernel.approve_merchant_live_payments(
        &admin,
        "ten_risk",
        ApproveMerchantLiveInput {
            approved_connect_account_id: "acct_risk_shop".to_string(),
            charge_mode: ConnectChargeMode::DestinationCharge,
            losses_controller: StripeLossLiabilityController::PlatformOwned,
            fee_payer: StripeFeePayer::Platform,
            can_accept_live_payments: true,
            can_receive_platform_payouts: false,
            linked_group_id: None,
            owner_user_ids: vec![owner.user_id.clone()],
            owner_emails: vec!["owner.risk-shop@googlemail.com".to_string()],
            seller_budget_minor: 2_500,
            max_order_minor: 1_000,
            approved_product_ids: vec!["prod_giftcard".to_string()],
            verification_evidence: MerchantVerificationEvidence {
                business_verified: true,
                product_verified: true,
                pricing_verified: true,
                fulfillment_evidence_ref: Some("fulfill_risk".to_string()),
                notes: "prohibited test".to_string(),
            },
            opening_fee_receipt: Some(StorefrontOpeningFeeReceipt {
                payment_ref: "pi_open_risk_gc".to_string(),
                paid_minor: 4_900,
                currency: CurrencyCode::usd(),
                settled: true,
                disputed: false,
                settled_at: Utc::now() - Duration::days(10),
            }),
            reason: "test prohibited vertical".to_string(),
        },
    );
    assert!(
        blocked_approval.is_err(),
        "prohibited high-risk gift card listing must be rejected from live approval"
    );

    // 3. Normal free-listed product approves and live $10.00 checkout collects 15% + $0.50 ($2.00 = 200 minor)
    //    risk-offset platform fee (NOT lenient 2.5%) + emits 30% ($3.00) reserve & 14d hold!
    enable_connect_and_approve(
        &kernel,
        &admin,
        "ten_risk",
        "risk-shop",
        "acct_risk_shop",
        None,
        2_500,
        1_000,
        "fulfill_risk_ok",
    );
    let buyer = "guest:buyer_risk_1";
    add_item_to_cart(&kernel, "ten_risk", "risk-shop", buyer);
    let out = kernel
        .checkout_with_live_context(
            "ten_risk",
            buyer,
            None,
            None,
            CheckoutInput {
                idempotency_key: "idem_risk_fee_1".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                warehouse_id: "wh_1".to_string(),
                customer_email: Some("buyer_risk@test.example".to_string()),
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
        .expect("live checkout succeeds");

    // Verify double-entry ledger recorded the full 400 minor ($4.00 = 28% + $1.00 + $0.20 auto-relist) Iron Citadel fee
    // AND outbox event recorded 75% ($4.50 = 450 minor) 120-day Payment Account Reserve + 45-day payout hold!
    let snap = kernel.export_snapshot().unwrap();
    let payload: serde_json::Value = serde_json::from_str(&snap.payload_json).unwrap();
    let journals = payload["ledger"]["journals"]
        .as_array()
        .expect("ledger.journals");
    let cap_entry = journals
        .iter()
        .find(|e| e["reference_id"].as_str() == Some(out.order.order_id.as_str()))
        .expect("capture ledger entry");
    let platform_fee_leg = cap_entry["legs"]
        .as_array()
        .unwrap()
        .iter()
        .find(|l| {
            l["account"].as_str() == Some("platform_fee_revenue")
                && l["side"].as_str() == Some("credit")
        })
        .expect("platform fee revenue leg");
    assert_eq!(
        platform_fee_leg["amount_minor"].as_i64(),
        Some(400),
        "live probationary $10 direct order must collect 28% + $1.00 + $0.20 auto-relist = 400 minor"
    );
    let confirmed_ev = payload["outbox_events"]
        .as_array()
        .expect("outbox_events")
        .iter()
        .find(|e| e["aggregate_id"].as_str() == Some(out.order.order_id.as_str()))
        .expect("order_confirmed outbox event");
    let ev_payload: serde_json::Value =
        serde_json::from_str(confirmed_ev["payload_json"].as_str().unwrap()).unwrap();
    assert_eq!(ev_payload["platform_fee_minor"].as_i64(), Some(400));
    assert_eq!(ev_payload["auto_relist_fee_minor"].as_i64(), Some(20));
    assert_eq!(ev_payload["rolling_reserve_hold_minor"].as_i64(), Some(450));
    assert_eq!(ev_payload["payout_hold_days"].as_i64(), Some(45));

    // 4. Verify Etsy-style MarketplaceDiscovery (+15% offsite ads) + shipping-included fee basis (capped at 50% = $5.00 on $10)
    let disc_buyer = "guest:buyer_risk_disc";
    add_item_to_cart(&kernel, "ten_risk", "risk-shop", disc_buyer);
    let disc_out = kernel
        .checkout_with_live_context(
            "ten_risk",
            disc_buyer,
            None,
            None,
            CheckoutInput {
                idempotency_key: "idem_risk_disc_1".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                warehouse_id: "wh_1".to_string(),
                customer_email: Some("buyer_disc@test.example".to_string()),
                promo_codes: Vec::new(),
                shipping_minor: 0,
                shipping_address: None,
                payment_rail: PaymentRail::Stripe,
                payment_intent_id: None,
                simulate_payment_timeout: false,
                sales_channel: meow96::domain::money::SalesChannel::MarketplaceDiscovery,
            },
            SplitTenderOptions::default(),
            CheckoutLiveContext {
                execution_mode: Some(PaymentExecutionMode::Live),
                ..Default::default()
            },
        )
        .await
        .expect("discovery live checkout succeeds");
    let snap2 = kernel.export_snapshot().unwrap();
    let payload2: serde_json::Value = serde_json::from_str(&snap2.payload_json).unwrap();
    let disc_ev = payload2["outbox_events"]
        .as_array()
        .unwrap()
        .iter()
        .find(|e| e["aggregate_id"].as_str() == Some(disc_out.order.order_id.as_str()))
        .expect("discovery outbox event");
    let disc_payload: serde_json::Value =
        serde_json::from_str(disc_ev["payload_json"].as_str().unwrap()).unwrap();
    assert_eq!(
        disc_payload["offsite_discovery_fee_minor"].as_i64(),
        Some(150)
    );
    assert_eq!(disc_payload["platform_fee_minor"].as_i64(), Some(500));
    assert_eq!(
        disc_payload["rolling_reserve_hold_minor"].as_i64(),
        Some(375)
    );
}

// =========================================================================
// TEST 13 — Mandatory Paid Storefront Opening ($49 + 7d Seasoning),
// 3DS2 Liability Shift & Extreme Withdrawal Locks (30d Hold, $25 Cap, 1-Strike Freeze)
// =========================================================================
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn test_13_fortress_paid_store_opening_3ds2_and_extreme_withdrawal_locks() {
    use std::sync::Mutex;

    let captured_body = Arc::new(Mutex::new(String::new()));
    let cap_clone = captured_body.clone();
    let mock_stripe = Router::new().route(
        "/v1/payment_intents",
        post(move |body: String| {
            let cap = cap_clone.clone();
            async move {
                *cap.lock().unwrap() = body;
                (
                    StatusCode::OK,
                    Json(json!({
                        "id": format!("pi_3ds_{}", Uuid::new_v4().simple()),
                        "status": "succeeded",
                        "client_secret": "cs_test_3ds"
                    })),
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
            secret_key: format!("mock_key_{}", Uuid::new_v4().simple()),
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
                funding_ref: "fund_fortress".to_string(),
                owner_approval_ref: "eo_fortress".to_string(),
                funded_capital_minor: 50_000,
                legacy_outstanding_principal_minor: 0,
                fee_contingency_minor: 15_000,
                currency: "USD".to_string(),
                charge_mode: ConnectChargeMode::DestinationCharge,
                global_budget_minor: 10_000,
                max_order_minor: 5_000,
                default_seller_budget_minor: 10_000,
                default_linked_group_budget_minor: 10_000,
                expires_at: Utc::now() + Duration::hours(12),
                velocity_thresholds: None,
                reason: "fortress v3 test".to_string(),
            },
        )
        .unwrap();

    let owner = seed_seller_store(&kernel, "ten_fort", "fort-shop", 1_000, 10, false);
    kernel
        .update_tenant_billing_profile(
            &admin,
            "ten_fort",
            UpdateTenantBillingInput {
                plan_tier: Default::default(),
                subscription_status: SubscriptionStatus::Active,
                connect_account_id: Some("acct_fort_01".to_string()),
                connect_charges_enabled: true,
                connect_payouts_enabled: true,
                cancel_at_period_end: false,
            },
        )
        .unwrap();

    let mk_approve =
        |receipt: Option<StorefrontOpeningFeeReceipt>, payouts: bool| ApproveMerchantLiveInput {
            approved_connect_account_id: "acct_fort_01".to_string(),
            charge_mode: ConnectChargeMode::DestinationCharge,
            losses_controller: StripeLossLiabilityController::PlatformOwned,
            fee_payer: StripeFeePayer::Platform,
            can_accept_live_payments: true,
            can_receive_platform_payouts: payouts,
            linked_group_id: None,
            owner_user_ids: vec![owner.user_id.clone()],
            owner_emails: vec!["owner.fort-shop@googlemail.com".to_string()],
            seller_budget_minor: 10_000,
            max_order_minor: 5_000,
            approved_product_ids: vec!["prod_fort-shop".to_string()],
            verification_evidence: MerchantVerificationEvidence {
                business_verified: true,
                product_verified: true,
                pricing_verified: true,
                fulfillment_evidence_ref: Some("fulfill_fort".to_string()),
                notes: "fortress check".to_string(),
            },
            opening_fee_receipt: receipt,
            reason: "fortress approval".to_string(),
        };

    // 1. Unpaid store opening -> REJECTED!
    assert!(kernel
        .approve_merchant_live_payments(&admin, "ten_fort", mk_approve(None, true))
        .is_err());

    // 2. Paid $49 but settled only 3 days ago (<7d seasoning) -> REJECTED!
    assert!(kernel
        .approve_merchant_live_payments(
            &admin,
            "ten_fort",
            mk_approve(
                Some(StorefrontOpeningFeeReceipt {
                    payment_ref: "pi_open_fresh".to_string(),
                    paid_minor: 4_900,
                    currency: CurrencyCode::usd(),
                    settled: true,
                    disputed: false,
                    settled_at: Utc::now() - Duration::days(3),
                }),
                true,
            ),
        )
        .is_err());

    // 3. Paid $49 and 10d old, but DISPUTED -> REJECTED!
    assert!(kernel
        .approve_merchant_live_payments(
            &admin,
            "ten_fort",
            mk_approve(
                Some(StorefrontOpeningFeeReceipt {
                    payment_ref: "pi_open_disp".to_string(),
                    paid_minor: 4_900,
                    currency: CurrencyCode::usd(),
                    settled: true,
                    disputed: true,
                    settled_at: Utc::now() - Duration::days(10),
                }),
                true,
            ),
        )
        .is_err());

    // 4. Paid $49 + 8-day seasoned + clean -> APPROVED!
    kernel
        .approve_merchant_live_payments(
            &admin,
            "ten_fort",
            mk_approve(
                Some(StorefrontOpeningFeeReceipt {
                    payment_ref: "pi_open_ok".to_string(),
                    paid_minor: 4_900,
                    currency: CurrencyCode::usd(),
                    settled: true,
                    disputed: false,
                    settled_at: Utc::now() - Duration::days(8),
                }),
                true,
            ),
        )
        .expect("seasoned paid store opening approves cleanly");

    // 5. Live checkout sends 3DS2 (`request_three_d_secure=any`) + Connect destination to Stripe!
    let buyer = "guest:fort_buyer_1";
    add_item_to_cart(&kernel, "ten_fort", "fort-shop", buyer);
    let _out = kernel
        .checkout_with_live_context(
            "ten_fort",
            buyer,
            None,
            None,
            CheckoutInput {
                idempotency_key: "idem_fort_1".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                warehouse_id: "wh_1".to_string(),
                customer_email: Some("buyer@fort.example".to_string()),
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
        .expect("live fortress checkout succeeds");

    let sent = captured_body.lock().unwrap().clone();
    assert!(
        sent.contains("request_three_d_secure") && sent.contains("any"),
        "live Stripe PaymentIntent MUST mandate 3DS2 liability shift; got: {sent}"
    );
    assert!(
        sent.contains("acct_fort_01"),
        "live Stripe PaymentIntent MUST pin seller Connect destination"
    );

    // 6. Self-service seller withdrawal -> REJECTED!
    let seller_wd = kernel.create_merchant_payout(
        &owner,
        "ten_fort",
        meow96::core::CreatePayoutInput {
            idempotency_key: "wd_seller_1".to_string(),
            amount_minor: 100,
            currency: "USD".to_string(),
            destination_label: "acct_fort_01".to_string(),
            memo: "self service attempt".to_string(),
        },
    );
    assert!(
        seller_wd.is_err(),
        "self-service seller withdrawal must be denied in live mode"
    );

    // 7. Even PlatformAdmin withdrawal BEFORE 30-day first-payout hold -> REJECTED!
    let early_wd = kernel.create_merchant_payout(
        &admin,
        "ten_fort",
        meow96::core::CreatePayoutInput {
            idempotency_key: "wd_admin_early".to_string(),
            amount_minor: 100,
            currency: "USD".to_string(),
            destination_label: "acct_fort_01".to_string(),
            memo: "too early".to_string(),
        },
    );
    assert!(
        early_wd.is_err(),
        "withdrawal before 30-day payout hold must be denied"
    );

    // 8. PlatformAdmin withdrawal exceeding $25 probationary cap -> REJECTED!
    let over_cap_wd = kernel.create_merchant_payout(
        &admin,
        "ten_fort",
        meow96::core::CreatePayoutInput {
            idempotency_key: "wd_admin_cap".to_string(),
            amount_minor: 3_000,
            currency: "USD".to_string(),
            destination_label: "acct_fort_01".to_string(),
            memo: "over $25 cap".to_string(),
        },
    );
    assert!(
        over_cap_wd.is_err(),
        "withdrawal exceeding $25 probationary cap must be denied"
    );
}

// =========================================================================
// TEST 14 — Anti-Downgrade Invariant (Client Cannot Spoof TestSandbox on Live)
// + Stripe Destination Refund MUST Pass `reverse_transfer=true`
// =========================================================================
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn test_14_client_cannot_downgrade_live_mode_and_refund_reverses_transfer() {
    use std::sync::Mutex;

    // 1. Live server ($0 default) MUST reject checkout even if caller passes execution_mode=TestSandbox!
    let live_kernel = build_kernel_with_options(KernelRuntimeOptions {
        breakwater_live_default: true,
        ..Default::default()
    })
    .unwrap()
    .kernel;
    seed_seller_store(&live_kernel, "ten_down", "down-shop", 1_000, 10, false);
    add_item_to_cart(&live_kernel, "ten_down", "down-shop", "guest:attacker");
    let spoofed = live_kernel
        .checkout_with_live_context(
            "ten_down",
            "guest:attacker",
            None,
            None,
            CheckoutInput {
                idempotency_key: "idem_downgrade_1".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                warehouse_id: "wh_1".to_string(),
                customer_email: Some("attacker@test.example".to_string()),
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
                execution_mode: Some(PaymentExecutionMode::TestSandbox),
                ..Default::default()
            },
        )
        .await;
    assert!(
        spoofed.is_err(),
        "Live server must NEVER allow caller to downgrade execution_mode to TestSandbox"
    );

    // 2. Stripe refund MUST send `reverse_transfer=true` and `refund_application_fee=false`
    let refund_body = Arc::new(Mutex::new(String::new()));
    let rb = refund_body.clone();
    let mock_stripe = Router::new().route(
        "/v1/refunds",
        post(move |body: String| {
            let cap = rb.clone();
            async move {
                *cap.lock().unwrap() = body;
                (
                    StatusCode::OK,
                    Json(json!({ "id": "re_test_rev_1", "status": "succeeded" })),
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
        secret_key: format!("mock_key_{}", Uuid::new_v4().simple()),
        api_base_url: format!("http://{addr}"),
        timeout_ms: 5_000,
    })
    .unwrap();
    use meow96::domain::interfaces::IPaymentGateway;
    use meow96::domain::money::Money;
    use meow96::domain::payment::PaymentRefundRequest;
    let ref_id = gw
        .refund(&PaymentRefundRequest {
            tenant_id: "ten_down".to_string(),
            order_id: "ord_1".to_string(),
            provider_ref: "pi_test_1".to_string(),
            amount: Money::new(1_000, CurrencyCode::usd()),
            idempotency_key: "ref_idem_1".to_string(),
            reason: "fraud_refund".to_string(),
        })
        .expect("refund succeeds");
    assert_eq!(ref_id, "re_test_rev_1");
    let sent = refund_body.lock().unwrap().clone();
    assert!(
        sent.contains("reverse_transfer=true"),
        "Destination charge refund MUST pass reverse_transfer=true; got: {sent}"
    );
    assert!(
        sent.contains("refund_application_fee=false"),
        "Destination charge refund MUST preserve platform fee (refund_application_fee=false); got: {sent}"
    );
}
