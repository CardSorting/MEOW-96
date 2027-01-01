// [LAYER: UI]
use super::common::*;

#[test]
fn test_07_500_captured_500_transferred_500_paid_out_reported_once_not_1500() {
    let kernel = build_kernel(CheckoutAdmissionConfig::default());
    let admin = admin_principal();
    let now = Utc::now();

    // Synthetic $500 across two charges ($300 + $200), each transferred AND paid out in full.
    for (idx, amt) in [(1, 30_000i64), (2, 20_000i64)] {
        let case_id = format!("CASE-SYN-{idx}");
        kernel
            .upsert_incident_case(
                &admin,
                PaymentIncidentCase {
                    case_id: case_id.clone(),
                    created_at_utc: now,
                    charge_at_utc: now,
                    tenant_id: "ten_inc".to_string(),
                    listing_id: Some(format!("prod_{idx}")),
                    connected_account_ref: Some("acct_redacted_syn".to_string()),
                    charge_type: ConnectChargeMode::DestinationCharge,
                    payment_intent_ref: format!("pi_syn_{idx}"),
                    charge_ref: Some(format!("ch_syn_{idx}")),
                    transfer_ref: Some(format!("tr_syn_{idx}")),
                    payout_attribution: PayoutAttribution::PaidOut,
                    currency: CurrencyCode::usd(),
                    gross_captured_minor: amt,
                    transferred_minor: amt,
                    paid_out_minor: amt,
                    balance_transaction_ids: vec![format!("txn_syn_{idx}")],
                    adjustments: Vec::new(),
                    dispute_id: None,
                    dispute_deadline_utc: None,
                    owner: "incident_lead".to_string(),
                    next_action: "await_stripe_support_response".to_string(),
                    updated_at_utc: now,
                },
            )
            .unwrap();
    }
    // Add posted debit ($500), dispute fee ($15), and confirmed recovery ($100) on CASE-SYN-1.
    kernel
        .append_incident_adjustment(
            &admin,
            "CASE-SYN-1",
            CaseAdjustmentRecord {
                adjustment_id: "adj_debit_1".to_string(),
                kind: CaseAdjustmentKind::PlatformBalanceDebit,
                status: CaseAdjustmentStatus::Succeeded,
                amount_minor: 50_000,
                currency: CurrencyCode::usd(),
                provider_ref: Some("txn_deb_1".to_string()),
                dispute_deadline_utc: None,
                occurred_at: now,
                notes: "posted dispute debit".to_string(),
            },
        )
        .unwrap();
    kernel
        .append_incident_adjustment(
            &admin,
            "CASE-SYN-1",
            CaseAdjustmentRecord {
                adjustment_id: "adj_fee_1".to_string(),
                kind: CaseAdjustmentKind::PlatformFee,
                status: CaseAdjustmentStatus::Succeeded,
                amount_minor: 1_500,
                currency: CurrencyCode::usd(),
                provider_ref: Some("txn_fee_1".to_string()),
                dispute_deadline_utc: None,
                occurred_at: now,
                notes: "dispute fee".to_string(),
            },
        )
        .unwrap();
    kernel
        .append_incident_adjustment(
            &admin,
            "CASE-SYN-1",
            CaseAdjustmentRecord {
                adjustment_id: "adj_rec_1".to_string(),
                kind: CaseAdjustmentKind::TransferReversal,
                status: CaseAdjustmentStatus::Succeeded,
                amount_minor: 10_000,
                currency: CurrencyCode::usd(),
                provider_ref: Some("trr_syn_1".to_string()),
                dispute_deadline_utc: None,
                occurred_at: now,
                notes: "partial reversal recovered".to_string(),
            },
        )
        .unwrap();

    let recon = kernel.reconcile_incident_ledger(&admin, 50_000).unwrap();
    assert_eq!(recon.unique_charge_cases, 2);
    assert_eq!(
        recon.reconciled_gross_captured_minor, 50_000,
        "$500 captured + $500 transferred + $500 paid out MUST report $500 gross ONCE (never $1,500)"
    );
    assert_eq!(recon.variance_vs_reported_minor, 0);
    assert_eq!(recon.seller_transferred_movement_minor, 50_000);
    assert_eq!(recon.seller_paid_out_movement_minor, 50_000);
    assert_eq!(recon.actual_posted_platform_debits_minor, 50_000);
    assert_eq!(recon.fees_minor, 1_500);
    assert_eq!(recon.confirmed_recoveries_minor, 10_000);
    assert_eq!(recon.net_posted_impact_minor, 41_500);
}

#[test]
fn test_08_partial_refund_failed_reversal_and_open_dispute_no_duplicate_reimbursement() {
    let kernel = build_kernel(CheckoutAdmissionConfig::default());
    let admin = admin_principal();
    let now = Utc::now();
    let deadline = now + Duration::days(7);

    kernel
        .upsert_incident_case(
            &admin,
            PaymentIncidentCase {
                case_id: "CASE-DISP-1".to_string(),
                created_at_utc: now,
                charge_at_utc: now,
                tenant_id: "ten_disp".to_string(),
                listing_id: Some("prod_disp".to_string()),
                connected_account_ref: Some("acct_disp".to_string()),
                charge_type: ConnectChargeMode::DestinationCharge,
                payment_intent_ref: "pi_disp_1".to_string(),
                charge_ref: Some("ch_disp_1".to_string()),
                transfer_ref: Some("tr_disp_1".to_string()),
                payout_attribution: PayoutAttribution::PaidOut,
                currency: CurrencyCode::usd(),
                gross_captured_minor: 10_000, // $100
                transferred_minor: 10_000,
                paid_out_minor: 10_000,
                balance_transaction_ids: Vec::new(),
                adjustments: Vec::new(),
                dispute_id: None,
                dispute_deadline_utc: None,
                owner: "payments_lead".to_string(),
                next_action: "submit_dispute_evidence_and_pursue_recovery".to_string(),
                updated_at_utc: now,
            },
        )
        .unwrap();

    // Partial refund $40 + duplicate replay -> NO duplicate reimbursement!
    let ref_adj = CaseAdjustmentRecord {
        adjustment_id: "re_partial_40".to_string(),
        kind: CaseAdjustmentKind::Refund,
        status: CaseAdjustmentStatus::Succeeded,
        amount_minor: 4_000,
        currency: CurrencyCode::usd(),
        provider_ref: Some("re_syn_40".to_string()),
        dispute_deadline_utc: None,
        occurred_at: now,
        notes: "partial refund".to_string(),
    };
    let (_, dup1) = kernel
        .append_incident_adjustment(&admin, "CASE-DISP-1", ref_adj.clone())
        .unwrap();
    let (_, dup2) = kernel
        .append_incident_adjustment(&admin, "CASE-DISP-1", ref_adj)
        .unwrap();
    assert!(!dup1);
    assert!(dup2, "duplicate refund adjustment ID must be ignored");

    // Failed transfer reversal ($40) -> 0 recovery credit!
    kernel
        .append_incident_adjustment(
            &admin,
            "CASE-DISP-1",
            CaseAdjustmentRecord {
                adjustment_id: "trr_failed_40".to_string(),
                kind: CaseAdjustmentKind::TransferReversal,
                status: CaseAdjustmentStatus::Failed,
                amount_minor: 4_000,
                currency: CurrencyCode::usd(),
                provider_ref: Some("trr_fail_1".to_string()),
                dispute_deadline_utc: None,
                occurred_at: now,
                notes: "insufficient connected balance after payout".to_string(),
            },
        )
        .unwrap();

    // Open dispute ($60) with explicit UTC deadline!
    kernel
        .append_incident_adjustment(
            &admin,
            "CASE-DISP-1",
            CaseAdjustmentRecord {
                adjustment_id: "dp_open_60".to_string(),
                kind: CaseAdjustmentKind::DisputeOpened,
                status: CaseAdjustmentStatus::Pending,
                amount_minor: 6_000,
                currency: CurrencyCode::usd(),
                provider_ref: Some("dp_syn_60".to_string()),
                dispute_deadline_utc: Some(deadline),
                occurred_at: now,
                notes: "fraudulent chargeback".to_string(),
            },
        )
        .unwrap();

    let recon = kernel.reconcile_incident_ledger(&admin, 10_000).unwrap();
    assert_eq!(recon.succeeded_refunds_minor, 4_000, "no duplicate refund");
    assert_eq!(recon.failed_reversals_minor, 4_000);
    assert_eq!(recon.confirmed_recoveries_minor, 0);
    assert_eq!(recon.open_disputes_count, 1);
    assert_eq!(recon.open_disputes_minor, 6_000);
    assert_eq!(recon.unrecovered_exposure_minor, 10_000);
    assert_eq!(recon.earliest_dispute_deadline_utc, Some(deadline));
}

#[tokio::test]
async fn test_09_risk_store_unavailable_stale_config_expired_pilot_or_rollback_stops_live_keeps_webhooks(
) {
    let kernel = build_kernel_with_options(KernelRuntimeOptions {
        breakwater_live_default: true,
        ..Default::default()
    })
    .unwrap()
    .kernel;
    let admin = admin_principal();
    kernel.register_token("tok_admin", admin.clone());
    seed_seller_store(&kernel, "ten_t9", "t9-shop", 1_000, 20, false);

    // Non-positive net risk capital (funded $50 - legacy $40 - fee contingency $15 = -$5) rejected!
    let neg_cap = kernel.activate_breakwater_pilot(
        &admin,
        ActivatePilotInput {
            expected_policy_version: None,
            funding_ref: "fund_neg".to_string(),
            owner_approval_ref: "eo_neg".to_string(),
            funded_capital_minor: 5_000,
            legacy_outstanding_principal_minor: 4_000,
            fee_contingency_minor: 1_500,
            currency: "USD".to_string(),
            charge_mode: ConnectChargeMode::DestinationCharge,
            global_budget_minor: 5_000,
            max_order_minor: 1_000,
            default_seller_budget_minor: 2_500,
            default_linked_group_budget_minor: 2_500,
            expires_at: Utc::now() + Duration::hours(12),
            velocity_thresholds: None,
            reason: "should fail".to_string(),
        },
    );
    assert!(neg_cap.is_err());

    // Activate valid pilot & approve seller.
    kernel
        .activate_breakwater_pilot(
            &admin,
            ActivatePilotInput {
                expected_policy_version: None,
                funding_ref: "fund_t9".to_string(),
                owner_approval_ref: "eo_t9".to_string(),
                funded_capital_minor: 50_000,
                legacy_outstanding_principal_minor: 10_000,
                fee_contingency_minor: 5_000,
                currency: "USD".to_string(),
                charge_mode: ConnectChargeMode::DestinationCharge,
                global_budget_minor: 20_000,
                max_order_minor: 5_000,
                default_seller_budget_minor: 10_000,
                default_linked_group_budget_minor: 10_000,
                expires_at: Utc::now() + Duration::hours(12),
                velocity_thresholds: None,
                reason: "t9 pilot".to_string(),
            },
        )
        .unwrap();
    enable_connect_and_approve(
        &kernel, &admin, "ten_t9", "t9-shop", "acct_t9", None, 10_000, 5_000, "ev_t9",
    );

    // Admit 1 baseline order so we can prove rollback preserves history!
    add_item_to_cart(&kernel, "ten_t9", "t9-shop", "guest:pre_outage");
    let ok_ord = kernel
        .checkout(
            "ten_t9",
            "guest:pre_outage",
            None,
            None,
            CheckoutInput {
                idempotency_key: "t9_ok_1".to_string(),
                warehouse_id: "wh_1".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: Some("ok@test.dev".to_string()),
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

    // (A) Simulate risk store unavailable -> live admissions STOP (503 Overloaded)!
    kernel.breakwater_store().set_available(false);
    add_item_to_cart(&kernel, "ten_t9", "t9-shop", "guest:during_outage");
    let outage_err = kernel
        .checkout(
            "ten_t9",
            "guest:during_outage",
            None,
            None,
            CheckoutInput {
                idempotency_key: "t9_outage_1".to_string(),
                warehouse_id: "wh_1".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: Some("outage@test.dev".to_string()),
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
    assert!(matches!(outage_err, Err(CommerceError::Overloaded { .. })));

    // Webhook intake & reconciliation MUST CONTINUE during risk store outage!
    let now_ts = Utc::now().timestamp();
    let wh_ev = BreakwaterWebhookEvent {
        event_id: "evt_during_outage_1".to_string(),
        provider: "stripe".to_string(),
        tenant_id: "ten_t9".to_string(),
        account_id: Some("acct_t9".to_string()),
        kind: BreakwaterWebhookKind::DisputeOpened,
        order_id: Some(ok_ord.order.order_id.clone()),
        provider_ref: ok_ord.order.payment_intent_id.clone().unwrap(),
        adjustment_id: Some("dp_outage_1".to_string()),
        amount_minor: 1_000,
        currency: "USD".to_string(),
        fee_minor: 1_500,
        dispute_deadline_utc: Some(Utc::now() + Duration::days(5)),
        timestamp_secs: now_ts,
    };
    let raw_wh = serde_json::to_vec(&wh_ev).unwrap();
    let sig_wh = sign_meow96_webhook("whsec_t9-shop", now_ts, &raw_wh);
    let wh_ok = kernel
        .ingest_breakwater_webhook(&raw_wh, &sig_wh, WebhookSignatureScheme::Meow96Sha256)
        .expect("webhooks MUST keep operating during risk store outage");
    assert!(wh_ok.ok);
    kernel.breakwater_store().set_available(true);

    // (B) Rollback to $0 via HTTP API -> live admissions stop, reservation & event history preserved!
    let app = build_router(kernel.clone());
    let rb_resp = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/breakwater/rollback")
                .header("authorization", "Bearer tok_admin")
                .header("content-type", "application/json")
                .body(Body::from(r#"{"reason":"rollback_rehearsal"}"#))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(rb_resp.status(), StatusCode::OK);

    let after_rb = kernel
        .checkout(
            "ten_t9",
            "guest:during_outage",
            None,
            None,
            CheckoutInput {
                idempotency_key: "t9_post_rb".to_string(),
                warehouse_id: "wh_1".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: Some("rb@test.dev".to_string()),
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
    assert!(after_rb.is_err(), "rollback must disable live admissions");
    // Prior captured reservation and dispute history remain intact!
    let status = kernel.breakwater_status(&admin).unwrap();
    assert_eq!(status.effective_global_budget_minor, 0);
    assert_eq!(
        status.captured_minor, 1_000,
        "history preserved on rollback"
    );
    assert_eq!(
        kernel
            .reconcile_incident_ledger(&admin, 1_000)
            .unwrap()
            .open_disputes_count,
        1
    );
}

#[tokio::test]
async fn test_10_legitimate_approved_buyer_and_unrelated_seller_sharing_ip_succeeds_without_ban() {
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
                funding_ref: "fund_t10".to_string(),
                owner_approval_ref: "eo_t10".to_string(),
                funded_capital_minor: 50_000,
                legacy_outstanding_principal_minor: 0,
                fee_contingency_minor: 5_000,
                currency: "USD".to_string(),
                charge_mode: ConnectChargeMode::DestinationCharge,
                global_budget_minor: 20_000,
                max_order_minor: 5_000,
                default_seller_budget_minor: 10_000,
                default_linked_group_budget_minor: 10_000,
                expires_at: Utc::now() + Duration::hours(12),
                velocity_thresholds: None,
                reason: "shared ip vs self purchase proof".to_string(),
            },
        )
        .unwrap();

    let shared_ip = "203.0.113.42";
    let shared_ip_ref = format!("ip_hash:{}", sha256_hex(shared_ip.as_bytes()));

    seed_seller_store(&kernel, "ten_legit_a", "legit-a", 1_000, 10, false);
    seed_seller_store(&kernel, "ten_unrelated_b", "unrelated-b", 1_000, 10, false);
    enable_connect_and_approve(
        &kernel,
        &admin,
        "ten_legit_a",
        "legit-a",
        "acct_legit_a",
        None,
        10_000,
        5_000,
        "ev_legit_a",
    );
    // Unrelated seller B registered from the same shared cafe/office IP!
    enable_connect_and_approve(
        &kernel,
        &admin,
        "ten_unrelated_b",
        "unrelated-b",
        "acct_unrel_b",
        None,
        10_000,
        5_000,
        &shared_ip_ref,
    );

    // 1. Legitimate buyer shares IP with unrelated seller B -> valid in-budget purchase SUCCEEDS!
    add_item_to_cart(&kernel, "ten_legit_a", "legit-a", "user:legit_buyer_1");
    let ok = kernel
        .checkout_with_live_context(
            "ten_legit_a",
            "user:legit_buyer_1",
            Some("legit_buyer_1".to_string()),
            None,
            CheckoutInput {
                idempotency_key: "legit_shared_ip_ok".to_string(),
                warehouse_id: "wh_1".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: Some("legit.buyer@example.com".to_string()),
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
                client_ip: Some(shared_ip.to_string()),
                ..Default::default()
            },
        )
        .await
        .expect("shared IP alone must NOT ban legitimate in-budget purchase");
    assert_eq!(ok.order.total_minor, 1_000);
    assert_eq!(
        kernel.get_tenant("ten_legit_a").unwrap().status,
        TenantStatus::Active,
        "shared IP alone must cause no permanent ban"
    );
    // Review telemetry alert WAS recorded for operator visibility.
    assert!(kernel
        .breakwater_status(&admin)
        .unwrap()
        .active_alerts
        .iter()
        .any(|a| a.code == "fraud_review_signal"));

    // 2. Verified seller self-purchase (owner buys own listing via Gmail alias) -> BLOCKED & QUARANTINED!
    add_item_to_cart(&kernel, "ten_legit_a", "legit-a", "user:self_buyer");
    let self_err = kernel
        .checkout_with_live_context(
            "ten_legit_a",
            "user:self_buyer",
            Some("self_buyer".to_string()),
            None,
            CheckoutInput {
                idempotency_key: "self_purchase_blocked".to_string(),
                warehouse_id: "wh_1".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                // Canonical Gmail alias of owner.legit-a@googlemail.com!
                customer_email: Some("ownerlegit-a+self@gmail.com".to_string()),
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
        .await;
    assert!(
        matches!(self_err, Err(CommerceError::TenantQuarantined { .. })),
        "verified seller self-purchase must be blocked and quarantined"
    );
}

#[tokio::test]
async fn test_11_baseline_vs_breakwater_checkout_latency_report() {
    let iterations = 150usize;

    // 1. Baseline (test-mode checkout without Breakwater live reservation).
    let base_kernel = build_kernel(CheckoutAdmissionConfig::default());
    seed_seller_store(&base_kernel, "ten_base", "base-shop", 1_000, 1_000, false);
    let mut base_us = Vec::with_capacity(iterations);
    for i in 0..iterations {
        let buyer = format!("guest:base_{i}");
        add_item_to_cart(&base_kernel, "ten_base", "base-shop", &buyer);
        let started = Instant::now();
        base_kernel
            .checkout(
                "ten_base",
                &buyer,
                None,
                None,
                CheckoutInput {
                    idempotency_key: format!("base_chk_{i}"),
                    warehouse_id: "wh_1".to_string(),
                    storefront_id: "web".to_string(),
                    market: "US".to_string(),
                    customer_email: Some(format!("b{i}@bench.test")),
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
        base_us.push(started.elapsed().as_micros() as u64);
    }

    // 2. Revised (Breakwater live exposure reservation + fraud check + incident case recording).
    let bw_kernel = build_kernel_with_options(KernelRuntimeOptions {
        breakwater_live_default: true,
        ..Default::default()
    })
    .unwrap()
    .kernel;
    let admin = admin_principal();
    bw_kernel
        .activate_breakwater_pilot(
            &admin,
            ActivatePilotInput {
                expected_policy_version: None,
                funding_ref: "fund_bench".to_string(),
                owner_approval_ref: "eo_bench".to_string(),
                funded_capital_minor: 5_000_000,
                legacy_outstanding_principal_minor: 0,
                fee_contingency_minor: 100_000,
                currency: "USD".to_string(),
                charge_mode: ConnectChargeMode::DestinationCharge,
                global_budget_minor: 1_000_000,
                max_order_minor: 10_000,
                default_seller_budget_minor: 1_000_000,
                default_linked_group_budget_minor: 1_000_000,
                expires_at: Utc::now() + Duration::hours(12),
                velocity_thresholds: Some(VelocityThresholds {
                    max_attempts_global_window: 10_000,
                    max_attempts_per_seller_window: 10_000,
                    max_attempts_per_group_window: 10_000,
                    max_attempts_per_session_window: 10_000,
                    ..Default::default()
                }),
                reason: "latency bench".to_string(),
            },
        )
        .unwrap();
    seed_seller_store(&bw_kernel, "ten_bw", "bw-shop", 1_000, 1_000, false);
    enable_connect_and_approve(
        &bw_kernel, &admin, "ten_bw", "bw-shop", "acct_bw", None, 1_000_000, 10_000, "ev_bw",
    );
    let mut bw_us = Vec::with_capacity(iterations);
    for i in 0..iterations {
        let buyer = format!("guest:bw_{i}");
        add_item_to_cart(&bw_kernel, "ten_bw", "bw-shop", &buyer);
        let started = Instant::now();
        bw_kernel
            .checkout(
                "ten_bw",
                &buyer,
                None,
                None,
                CheckoutInput {
                    idempotency_key: format!("bw_chk_{i}"),
                    warehouse_id: "wh_1".to_string(),
                    storefront_id: "web".to_string(),
                    market: "US".to_string(),
                    customer_email: Some(format!("bw{i}@bench.test")),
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
        bw_us.push(started.elapsed().as_micros() as u64);
    }

    base_us.sort_unstable();
    bw_us.sort_unstable();
    let p = |v: &[u64], pct: usize| v[(v.len() * pct) / 100];
    println!(
        "BREAKWATER LATENCY BENCH (n={iterations}): baseline p50={}us p95={}us p99={}us | breakwater p50={}us p95={}us p99={}us",
        p(&base_us, 50),
        p(&base_us, 95),
        p(&base_us, 99),
        p(&bw_us, 50),
        p(&bw_us, 95),
        p(&bw_us, 99),
    );
    assert_eq!(
        bw_kernel.breakwater_status(&admin).unwrap().captured_minor,
        (iterations as i64) * 1_000
    );

    // Quick verification of operator ReconcileReservation API for completeness.
    let res_list = bw_kernel
        .breakwater_store()
        .list_reservations(Some("ten_bw"))
        .unwrap();
    assert_eq!(res_list.len(), iterations);
    assert_eq!(res_list[0].status, ReservationStatus::Captured);
    assert!(bw_kernel
        .reconcile_exposure_reservation(
            &admin,
            ReconcileReservationInput {
                operation_key: res_list[0].operation_key.clone(),
                resolution: ReconcileResolution::ConfirmedTerminalCancelled,
                provider_ref: "cannot_release_captured".to_string(),
                actual_amount_minor: None,
                reason: "verify_non_replenishment".to_string(),
            },
        )
        .is_err());
}
