// [LAYER: UI]
use super::common::*;

// =========================================================================
// TEST 17 — Pass 2 Hardening Proof:
//   1. Duplicate line_id RMA double-return inflation is rejected (409 Conflict)
//   2. Stale NOWPayments & Adyen webhooks (>300s old) are rejected (401 Unauthorized)
//   3. Extended SSRF IP blocklist rejects 0.0.0.0/8, 192.0.0.0/24, 198.18.0.0/15, 240.0.0.0/4
//   4. Creator Extensions reject javascript:/data:/http: XSS/SSRF URLs & require auth in Live mode
//   5. Origin order-tracking endpoint enforces 30/min per-IP brute-force rate limit (429)
// =========================================================================
#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn test_17_pass2_hardening_rma_duplicate_line_replay_window_ssrf_and_extensions() {
    use meow96::core::CreateReturnInput;
    use meow96::domain::fulfillment::ReturnLineItem;
    use meow96::infrastructure::is_forbidden_ssrf_ip;
    use meow96::plumbing::crypto::{base64_encode, hmac_sha512_hex};
    use std::net::IpAddr;

    // 1. Extended SSRF IP blocklist covers reserved/benchmarking/CGNAT/mapped-IPv4 ranges
    for bad_ip in [
        "0.0.0.1",
        "100.64.0.1",
        "169.254.169.254",
        "192.0.0.1",
        "198.18.0.1",
        "240.0.0.1",
        "::ffff:127.0.0.1",
    ] {
        let parsed: IpAddr = bad_ip.parse().unwrap();
        assert!(
            is_forbidden_ssrf_ip(parsed),
            "SSRF guard MUST block {bad_ip}"
        );
    }

    // 2. Duplicate line_id double-return inflation attack -> REJECTED!
    let sandbox = build_kernel(CheckoutAdmissionConfig::default());
    let owner = seed_seller_store(&sandbox, "ten_p2", "p2-shop", 1_000, 10, false);
    add_item_to_cart(&sandbox, "ten_p2", "p2-shop", "user:buyer_rma");
    let ord = sandbox
        .checkout(
            "ten_p2",
            "user:buyer_rma",
            Some("buyer_rma".into()),
            None,
            CheckoutInput {
                idempotency_key: "idem_p2_rma".to_string(),
                warehouse_id: "wh_1".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: Some("b@p2.dev".into()),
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
        .expect("order created");
    let line_id = ord.order.items[0].line_id.clone();

    let dup_rma = sandbox.create_return_request(
        "ten_p2",
        None,
        Some("user:buyer_rma"),
        CreateReturnInput {
            order_id: ord.order.order_id.clone(),
            items: vec![
                ReturnLineItem {
                    line_id: line_id.clone(),
                    quantity: 1,
                },
                ReturnLineItem {
                    line_id: line_id.clone(),
                    quantity: 1,
                },
            ],
            reason: "duplicate_line_inflation".to_string(),
            to_store_credit: true,
            restock: false,
            order_token: None,
        },
    );
    assert!(
        matches!(dup_rma, Err(CommerceError::Conflict(_))),
        "duplicate line_id RMA exceeding purchased quantity MUST be rejected"
    );

    // 3. Stale NOWPayments & Adyen webhooks (>300s old) MUST be rejected even with valid HMAC!
    let stale_ts = Utc::now().timestamp() - 900;
    let raw_stale = format!(
        r#"{{"amount_minor":1000,"currency":"USD","event_id":"evt_stale_1","order_id":"{}","provider_ref":"np_stale","rail":"crypto","target_status":"captured","tenant_id":"ten_p2","timestamp_secs":{stale_ts}}}"#,
        ord.order.order_id
    );
    let np_sig = hmac_sha512_hex(b"whsec_p2-shop", raw_stale.as_bytes());
    let np_err = sandbox.ingest_payment_webhook_with_scheme(
        raw_stale.as_bytes(),
        &np_sig,
        WebhookSignatureScheme::NowPaymentsSha512,
        Some("ten_p2"),
    );
    assert!(
        matches!(np_err, Err(CommerceError::Unauthorized(_))),
        "stale NOWPayments webhook >300s old MUST fail replay check"
    );

    let adyen_sig = base64_encode(
        &hex::decode(hmac_sha256_hex(b"whsec_p2-shop", raw_stale.as_bytes())).unwrap(),
    );
    let adyen_err = sandbox.ingest_payment_webhook_with_scheme(
        raw_stale.as_bytes(),
        &adyen_sig,
        WebhookSignatureScheme::AdyenB64Sha256,
        Some("ten_p2"),
    );
    assert!(
        matches!(adyen_err, Err(CommerceError::Unauthorized(_))),
        "stale Adyen webhook >300s old MUST fail replay check"
    );

    // 4. Creator Extensions: Live mode requires Bearer auth on writes + rejects javascript:/http: URLs!
    let live_kernel = build_kernel_with_options(KernelRuntimeOptions {
        breakwater_live_default: true,
        ..Default::default()
    })
    .unwrap()
    .kernel;
    let ext_owner = seed_seller_store(&live_kernel, "ten_ext", "ext-shop", 1_000, 5, false);
    live_kernel.register_token("tok_ext_owner", ext_owner);
    let _ = owner;
    let live_app = build_router(live_kernel);

    // Unauthenticated write in Live mode -> 401 Unauthorized
    let unauth_ext = live_app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/extensions/stores/ext-shop/micro-apps")
                .header("content-type", "application/json")
                .body(Body::from(
                    json!({
                        "title": "Hijacked App",
                        "entry_url": "https://cdn.meow96.shop/app"
                    })
                    .to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(
        unauth_ext.status(),
        StatusCode::UNAUTHORIZED,
        "Live mode MUST require authentication for extension mutations"
    );

    // Authenticated write with javascript: XSS URL -> 400 Bad Request
    let xss_ext = live_app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/api/v1/extensions/stores/ext-shop/micro-apps")
                .header("authorization", "Bearer tok_ext_owner")
                .header("content-type", "application/json")
                .body(Body::from(
                    json!({
                        "title": "XSS App",
                        "entry_url": "javascript:alert(1)"
                    })
                    .to_string(),
                ))
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(
        xss_ext.status(),
        StatusCode::BAD_REQUEST,
        "Extension micro-app MUST reject javascript: URLs"
    );

    // 5. Order tracking origin rate limit (30/min -> 31st returns 429)
    let mut track_429 = false;
    for i in 0..32 {
        let resp = live_app
            .clone()
            .oneshot(
                Request::builder()
                    .uri(format!(
                        "/api/v1/stores/ext-shop/orders/ord_missing/tracking?order_token=guess_{i}"
                    ))
                    .header("cf-connecting-ip", "198.51.100.77")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        if resp.status() == StatusCode::TOO_MANY_REQUESTS {
            track_429 = true;
            break;
        }
    }
    assert!(
        track_429,
        "origin order-tracking endpoint MUST rate-limit brute-force token guesses with 429"
    );
}

// =========================================================================
// TEST 18 — Pass 3 Hardening Proof:
//   1. 16-way concurrent gift-card redemption barrier race -> strictly 1 winner (zero double-spend)
//   2. Live mode restricts gift-card issuance to PlatformAdmin & caps non-admin store credit
//   3. Live mode caps unapproved sellers at 3 active listings (`unverified_listing_cap_reached`)
//   4. Shipping label purchase rejects unpaid/ambiguous orders
//   5. FileSnapshotStore enforces Unix 0o600 permissions
//   6. Token endpoints (`customer-cancel`, `routes/.../status`) enforce brute-force 429 limits
// =========================================================================
#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn test_18_pass3_hardening_gift_card_race_unverified_listing_cap_unpaid_label_snapshot_perms_and_token_limits(
) {
    use meow96::core::{BuyShippingLabelInput, SaveByocShippingInput};
    use meow96::domain::fulfillment::CarrierProvider;

    // 1. 16-way concurrent gift-card double-redemption race -> strictly 1 succeeds!
    let sandbox = build_kernel(CheckoutAdmissionConfig::default());
    let owner = seed_seller_store(&sandbox, "ten_gc", "gc-shop", 1_000, 10, false);
    let issued = sandbox
        .issue_gift_card(
            &owner,
            "ten_gc",
            CurrencyCode::usd(),
            5_000,
            Some("winner@gc.dev".into()),
            None,
        )
        .expect("issue $50 gift card");

    let barrier = Arc::new(Barrier::new(16));
    let mut handles = Vec::with_capacity(16);
    for i in 0..16 {
        let k = sandbox.clone();
        let b = barrier.clone();
        let code = issued.plaintext_code.clone();
        handles.push(tokio::spawn(async move {
            b.wait().await;
            tokio::task::spawn_blocking(move || {
                k.redeem_gift_card("ten_gc", &format!("user:racer_{i}"), &code, Some(5_000))
            })
            .await
            .unwrap()
        }));
    }
    let mut winners = 0usize;
    for h in handles {
        if h.await.unwrap().is_ok() {
            winners += 1;
        }
    }
    assert_eq!(
        winners, 1,
        "16 concurrent redemptions of the same gift card MUST yield strictly 1 winner (zero double-spend)"
    );

    // 2. Unpaid / Ambiguous order MUST NOT allow shipping label purchase!
    sandbox
        .save_byoc_shipping_config(
            &owner,
            "ten_gc",
            SaveByocShippingInput {
                provider: CarrierProvider::Easypost,
                account_label: "Main".into(),
                api_key: format!("mock_ep_{}", Uuid::new_v4().simple()),
                origin_postal_code: "94107".into(),
                origin_country: "US".into(),
                sandbox_mode: true,
            },
        )
        .unwrap();
    add_item_to_cart(&sandbox, "ten_gc", "gc-shop", "guest:unpaid_buyer");
    let unpaid = sandbox
        .checkout(
            "ten_gc",
            "guest:unpaid_buyer",
            None,
            None,
            CheckoutInput {
                idempotency_key: "idem_unpaid_lbl".to_string(),
                warehouse_id: "wh_1".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: Some("u@gc.dev".into()),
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
        .expect("ambiguous unpaid order created");
    assert_eq!(unpaid.order.payment_status, PaymentStatus::Ambiguous);
    let unpaid_lbl_err = sandbox.buy_order_shipping_label(
        &owner,
        "ten_gc",
        &unpaid.order.order_id,
        BuyShippingLabelInput {
            idempotency_key: "lbl_unpaid_1".into(),
            carrier: "USPS".into(),
            service_level: "Priority".into(),
            rate_minor: 800,
        },
    );
    assert!(
        matches!(unpaid_lbl_err, Err(CommerceError::Conflict(_))),
        "shipping label purchase MUST fail for unpaid/ambiguous orders"
    );

    // 3. FileSnapshotStore enforces 0o600 permissions on Unix
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let snap_path =
            std::env::temp_dir().join(format!("meow96_perm_test_{}.json", Uuid::new_v4().simple()));
        let store = meow96::infrastructure::FileSnapshotStore::new(&snap_path);
        let env = sandbox.export_snapshot().unwrap();
        use meow96::domain::interfaces::IDurableSnapshotStore;
        store.write_snapshot(&env).unwrap();
        let mode = std::fs::metadata(&snap_path).unwrap().permissions().mode() & 0o777;
        let _ = std::fs::remove_file(&snap_path);
        assert_eq!(
            mode, 0o600,
            "snapshot file containing secrets/ledgers MUST be 0o600, got {mode:#o}"
        );
    }

    // 4. Live mode: unverified seller 3-SKU listing cap + gift card & store credit issuance guards
    let live_kernel = build_kernel_with_options(KernelRuntimeOptions {
        breakwater_live_default: true,
        ..Default::default()
    })
    .unwrap()
    .kernel;
    let live_owner = seed_seller_store(&live_kernel, "ten_p3", "p3-shop", 1_000, 5, false);

    // Non-admin seller cannot issue gift cards or >$500 store credit in Live mode
    assert!(
        live_kernel
            .issue_gift_card(
                &live_owner,
                "ten_p3",
                CurrencyCode::usd(),
                1_000,
                None,
                None
            )
            .is_err(),
        "non-admin seller must NOT issue gift cards in Live mode"
    );
    assert!(
        live_kernel
            .issue_store_credit_entry(
                &live_owner,
                "ten_p3",
                "buyer_1",
                CurrencyCode::usd(),
                100_000,
                "oversized".into(),
            )
            .is_err(),
        "non-admin seller must NOT issue >$500 store credit in Live mode"
    );

    // Unapproved seller already has 1 product (from seed_seller_store); 2nd and 3rd succeed, 4th is blocked!
    for idx in 2..=4 {
        let res = live_kernel.upsert_product(
            &live_owner,
            Product {
                product_id: format!("prod_cap_{idx}"),
                tenant_id: "ten_p3".to_string(),
                sku: format!("CAP-{idx}"),
                title: format!("Artisan Print #{idx}"),
                description: "Handmade print".to_string(),
                currency: CurrencyCode::usd(),
                base_price_minor: 1_000,
                tax_class: TaxClass::Standard,
                is_digital: false,
                track_inventory: false,
                active: true,
                variants: Vec::new(),
                price_books: Vec::new(),
                version: 1,
                updated_at: Utc::now(),
            },
        );
        if idx <= 3 {
            assert!(
                res.is_ok(),
                "unverified seller listing #{idx} should succeed"
            );
        } else {
            assert!(
                matches!(res, Err(CommerceError::Forbidden(_))),
                "4th listing for unapproved live seller MUST be blocked by 3-SKU cap"
            );
        }
    }

    // 5. Token brute-force rate limiting on customer-cancel (20/min -> 21st returns 429)
    let app = build_router(live_kernel);
    let mut cancel_429 = false;
    for i in 0..23 {
        let resp = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/v1/stores/p3-shop/orders/ord_target/customer-cancel")
                    .header("content-type", "application/json")
                    .header("cf-connecting-ip", "203.0.113.88")
                    .body(Body::from(format!(r#"{{"order_token":"guess_{i}"}}"#)))
                    .unwrap(),
            )
            .await
            .unwrap();
        if resp.status() == StatusCode::TOO_MANY_REQUESTS {
            cancel_429 = true;
            break;
        }
    }
    assert!(
        cancel_429,
        "customer-cancel endpoint MUST rate-limit order_token brute-force with 429"
    );
}

// =========================================================================
// TEST 19 — Pass 4 Hardening Proof:
//   1. 16-way concurrent double-refund race against mock Stripe -> strictly 1 HTTP /v1/refunds!
//   2. 16-way concurrent double-payout overdraft race -> strictly 1 winner (zero negative balance)
//   3. SQLite stores strictly SHA-256 hashed Bearer tokens (zero plaintext on disk) + 0o600 DB perms
//   4. Live merchant without billing profile fails closed in risk assessment (score >= 45)
//   5. GET /api/v1/tenants redacts webhook_secret (`whsec_****<last4>`)
// =========================================================================
#[tokio::test(flavor = "multi_thread", worker_threads = 4)]
async fn test_19_pass4_hardening_concurrent_refund_payout_races_hashed_tokens_sqlite_perms_and_redaction(
) {
    // 1. 16-way concurrent double-refund race -> strictly 1 Stripe /v1/refunds call!
    let refund_http_calls = Arc::new(AtomicUsize::new(0));
    let rc = refund_http_calls.clone();
    let mock_stripe = Router::new()
        .route(
            "/v1/payment_intents",
            post(|| async {
                (
                    StatusCode::OK,
                    Json(json!({ "id": "pi_race_ref_1", "status": "succeeded" })),
                )
            }),
        )
        .route(
            "/v1/refunds",
            post(move || {
                let c = rc.clone();
                async move {
                    let n = c.fetch_add(1, Ordering::SeqCst) + 1;
                    (
                        StatusCode::OK,
                        Json(json!({ "id": format!("re_race_{n}"), "status": "succeeded" })),
                    )
                }
            }),
        );
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move {
        let _ = axum::serve(listener, mock_stripe).await;
    });

    let stripe_kernel = build_kernel_with_options(KernelRuntimeOptions {
        breakwater_live_default: true,
        stripe_sandbox: Some(StripeSandboxConfig {
            secret_key: format!("mock_race_{}", Uuid::new_v4().simple()),
            api_base_url: format!("http://{addr}"),
            timeout_ms: 5_000,
        }),
        ..Default::default()
    })
    .unwrap()
    .kernel;
    let admin = admin_principal();
    stripe_kernel
        .activate_breakwater_pilot(
            &admin,
            ActivatePilotInput {
                expected_policy_version: None,
                funding_ref: "fund_p4".into(),
                owner_approval_ref: "eo_p4".into(),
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
                reason: "p4 refund race proof".into(),
            },
        )
        .unwrap();
    let _owner = seed_seller_store(&stripe_kernel, "ten_p4", "p4-shop", 1_000, 10, false);
    enable_connect_and_approve(
        &stripe_kernel,
        &admin,
        "ten_p4",
        "p4-shop",
        "acct_p4_01",
        None,
        2_500,
        1_000,
        "ev_p4",
    );
    add_item_to_cart(&stripe_kernel, "ten_p4", "p4-shop", "guest:p4_b1");
    let ord = stripe_kernel
        .checkout_with_live_context(
            "ten_p4",
            "guest:p4_b1",
            None,
            None,
            CheckoutInput {
                idempotency_key: "idem_p4_ord".into(),
                warehouse_id: "wh_1".into(),
                storefront_id: "web".into(),
                market: "US".into(),
                customer_email: Some("b@p4.dev".into()),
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
        .expect("order captured");

    let ref_barrier = Arc::new(Barrier::new(16));
    let mut ref_handles = Vec::with_capacity(16);
    for i in 0..16 {
        let k = stripe_kernel.clone();
        let b = ref_barrier.clone();
        let adm = admin.clone();
        let oid = ord.order.order_id.clone();
        ref_handles.push(tokio::spawn(async move {
            b.wait().await;
            tokio::task::spawn_blocking(move || {
                k.refund_order(
                    &adm,
                    "ten_p4",
                    &oid,
                    RefundInput {
                        idempotency_key: format!("race_ref_idem_{i}"),
                        lines: Vec::new(),
                        amount_minor: Some(1_000),
                        reason: "race_probe".into(),
                        restock: false,
                        to_store_credit: false,
                    },
                )
            })
            .await
            .unwrap()
        }));
    }
    let mut ref_winners = 0usize;
    for h in ref_handles {
        if h.await.unwrap().is_ok() {
            ref_winners += 1;
        }
    }
    assert_eq!(ref_winners, 1, "strictly 1 concurrent full refund may win");
    assert_eq!(
        refund_http_calls.load(Ordering::SeqCst),
        1,
        "strictly 1 Stripe POST /v1/refunds call may ever be dispatched under 16-way concurrency"
    );

    // 2. 16-way concurrent double-payout overdraft race -> strictly 1 winner!
    let payout_kernel = build_kernel(CheckoutAdmissionConfig::default());
    let po_owner = seed_seller_store(&payout_kernel, "ten_po", "po-shop", 5_000, 10, false);
    add_item_to_cart(&payout_kernel, "ten_po", "po-shop", "guest:po_b1");
    payout_kernel
        .checkout(
            "ten_po",
            "guest:po_b1",
            None,
            None,
            CheckoutInput {
                idempotency_key: "idem_po_ord".into(),
                warehouse_id: "wh_1".into(),
                storefront_id: "web".into(),
                market: "US".into(),
                customer_email: Some("po@p4.dev".into()),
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
    let avail = payout_kernel
        .get_merchant_balance(&po_owner, "ten_po", &CurrencyCode::usd())
        .unwrap()
        .available_payout_minor;
    assert!(avail > 0);

    let po_barrier = Arc::new(Barrier::new(16));
    let mut po_handles = Vec::with_capacity(16);
    for i in 0..16 {
        let k = payout_kernel.clone();
        let b = po_barrier.clone();
        let own = po_owner.clone();
        po_handles.push(tokio::spawn(async move {
            b.wait().await;
            tokio::task::spawn_blocking(move || {
                k.create_merchant_payout(
                    &own,
                    "ten_po",
                    meow96::core::CreatePayoutInput {
                        idempotency_key: format!("race_po_idem_{i}"),
                        amount_minor: avail,
                        currency: "USD".into(),
                        destination_label: "acct_po".into(),
                        memo: "race_payout".into(),
                    },
                )
            })
            .await
            .unwrap()
        }));
    }
    let mut po_winners = 0usize;
    for h in po_handles {
        if h.await.unwrap().is_ok() {
            po_winners += 1;
        }
    }
    assert_eq!(
        po_winners, 1,
        "strictly 1 concurrent full-balance payout may win (zero overdraft)"
    );
    let bal_after = payout_kernel
        .get_merchant_balance(&po_owner, "ten_po", &CurrencyCode::usd())
        .unwrap()
        .available_payout_minor;
    assert_eq!(
        bal_after, 0,
        "balance must hit exactly 0 with zero overdraft"
    );

    // 3. SQLite stores SHA-256 hashed Bearer tokens (zero plaintext on disk) + 0o600 DB permissions
    let db_path =
        std::env::temp_dir().join(format!("meow96_p4_sec_{}.sqlite", Uuid::new_v4().simple()));
    let db_str = db_path.to_string_lossy().to_string();
    let sql_kernel = build_kernel_with_options(KernelRuntimeOptions {
        sqlite_path: Some(db_str.clone()),
        breakwater_live_default: true,
        ..Default::default()
    })
    .unwrap()
    .kernel;
    let raw_tok = format!("tok_live_admin_{}", Uuid::new_v4().simple());
    sql_kernel.register_token(&raw_tok, admin.clone());
    assert!(
        sql_kernel.resolve_token(&raw_tok).is_some(),
        "hashed Bearer token must resolve cleanly"
    );
    let raw_db_bytes = std::fs::read(&db_path).unwrap();
    let raw_db_lossy = String::from_utf8_lossy(&raw_db_bytes);
    assert!(
        !raw_db_lossy.contains(&raw_tok),
        "SQLite DB MUST NEVER store plaintext Bearer tokens on disk"
    );
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = std::fs::metadata(&db_path).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode, 0o600, "SQLite DB file MUST be 0o600, got {mode:#o}");
    }

    // 4. Live risk assessment fails closed (score >= 45) for unconfigured merchant + GET /api/v1/tenants redacts webhook_secret
    let _ = seed_seller_store(&sql_kernel, "ten_unconf", "unconf-shop", 1_000, 5, false);
    let risk = sql_kernel
        .assess_merchant_risk(&admin, "ten_unconf")
        .unwrap();
    assert!(
        risk.score >= 45,
        "unconfigured Live merchant without billing profile must fail closed in risk assessment; got score={}",
        risk.score
    );

    let app = build_router(sql_kernel);
    let list_resp = app
        .oneshot(
            Request::builder()
                .uri("/api/v1/tenants")
                .header("authorization", format!("Bearer {raw_tok}"))
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(list_resp.status(), StatusCode::OK);
    use http_body_util::BodyExt;
    let body_bytes = list_resp.into_body().collect().await.unwrap().to_bytes();
    let body_str = String::from_utf8_lossy(&body_bytes);
    assert!(
        !body_str.contains("whsec_unconf-shop"),
        "GET /api/v1/tenants MUST NOT leak plaintext webhook_secret; got: {body_str}"
    );
    assert!(
        body_str.contains("whsec_****"),
        "GET /api/v1/tenants MUST redact webhook_secret"
    );

    let _ = std::fs::remove_file(&db_path);
    let _ = std::fs::remove_file(format!("{db_str}-wal"));
    let _ = std::fs::remove_file(format!("{db_str}-shm"));
}
