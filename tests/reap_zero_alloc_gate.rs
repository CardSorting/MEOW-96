// [LAYER: UI]
//! REAP Mechanical Proof Gate (`T3` CountingAlloc 0-Allocation CI Gate, `T4` Compile-Time
//! Structural/KAT Proofs, and Deterministic P0 Deadlock/Leak/Security Regression Suite).

use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::Cell;
use std::hint::black_box;
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use chrono::Utc;
use meow96::core::{CheckoutAdmissionCoordinator, LaneBulkhead};
#[cfg(feature = "sqlite-wal")]
use meow96::domain::breakwater::{
    BreakwaterPolicy, ConnectChargeMode, MerchantAuthorizationRecord, PilotFundingRecord,
    PolicyAuditEntry, ReserveExposureRequest,
};
use meow96::domain::checkout::{CheckoutAdmissionConfig, CheckoutPriority};
use meow96::domain::error::CommerceError;
use meow96::domain::fulfillment::{validate_webhook_target_url, validate_webhook_target_url_str};
#[cfg(feature = "sqlite-wal")]
use meow96::domain::interfaces::{IBreakwaterStore, IInventoryStore, ILedgerStore};
use meow96::domain::interfaces::{ICartStore, ITenantStore};
use meow96::domain::ledger::{
    verify_journal_chain, EntrySide, JournalEntry, JournalLeg, LedgerAccount,
};
use meow96::domain::money::{resolve_tax_rate_bps, CurrencyCode, TaxClass, TaxRule};
use meow96::domain::order::{compute_line_refund_minor, OrderLine};
use meow96::domain::resource_profile::ResourceBudgetProfile;
use meow96::domain::tenant::{Principal, TenantRole};
use meow96::domain::workload::WorkloadLane;
use meow96::infrastructure::{is_forbidden_ssrf_ip, ShardedCartStore, TenantRegistryStore};
#[cfg(feature = "sqlite-wal")]
use meow96::infrastructure::{
    SqliteBreakwaterStore, SqliteInventoryStore, SqliteLedgerStore, SqliteStoreHandle,
};
use meow96::plumbing::crc32::{crc32_const, crc32_ieee};
use meow96::plumbing::crypto::{
    base64_encode, canonical_email_identity, hmac_sha256_hex, hmac_sha256_slices,
    verify_adyen_hmac_signature, verify_stripe_signature,
};
use meow96::plumbing::sync::{CachePadded, SlidingWindowRateLimiter, StripedLocks};
use meow96::plumbing::telemetry::DefaultStaticLatencyWindow;
use meow96::runtime_capabilities_manifest;

// ============================================================================
// T4 Compile-Time Structural & Known-Answer-Test (KAT) Proofs
// ============================================================================
const _: () = assert!(std::mem::size_of::<CurrencyCode>() == 3);
const _: () = assert!(std::mem::size_of::<CachePadded<parking_lot::Mutex<()>>>() == 64);
const _: () = assert!(crc32_const(b"123456789") == 0xCBF4_3926);

// ============================================================================
// T3 Thread-Scoped Non-Cancelling CountingAlloc (strictly counts alloc/realloc on
// the measured thread so parallel `cargo test` threads never pollute measurements).
// ============================================================================
struct CountingAlloc;

thread_local! {
    static TRACK_THIS_THREAD: Cell<bool> = const { Cell::new(false) };
}

static ALLOC_COUNT: AtomicUsize = AtomicUsize::new(0);
static ALLOC_GATE_LOCK: Mutex<()> = Mutex::new(());

#[inline]
fn record_if_tracked() {
    if TRACK_THIS_THREAD.try_with(Cell::get).unwrap_or(false) {
        ALLOC_COUNT.fetch_add(1, Ordering::Relaxed);
    }
}

unsafe impl GlobalAlloc for CountingAlloc {
    unsafe fn alloc(&self, layout: Layout) -> *mut u8 {
        record_if_tracked();
        System.alloc(layout)
    }

    unsafe fn alloc_zeroed(&self, layout: Layout) -> *mut u8 {
        record_if_tracked();
        System.alloc_zeroed(layout)
    }

    unsafe fn realloc(&self, ptr: *mut u8, layout: Layout, new_size: usize) -> *mut u8 {
        record_if_tracked();
        System.realloc(ptr, layout, new_size)
    }

    unsafe fn dealloc(&self, ptr: *mut u8, layout: Layout) {
        System.dealloc(ptr, layout);
    }
}

#[global_allocator]
static GLOBAL: CountingAlloc = CountingAlloc;

fn measure_allocs<F: FnOnce()>(f: F) -> usize {
    let _serial = ALLOC_GATE_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let before = ALLOC_COUNT.load(Ordering::SeqCst);
    TRACK_THIS_THREAD.with(|c| c.set(true));
    f();
    TRACK_THIS_THREAD.with(|c| c.set(false));
    let after = ALLOC_COUNT.load(Ordering::SeqCst);
    after.saturating_sub(before)
}

#[test]
fn t3_zero_alloc_hot_paths_strict_gate() {
    // Pre-warm fixtures outside allocation measurement window.
    let mut lat_win = DefaultStaticLatencyWindow::new();
    for i in 1..=256u64 {
        lat_win.record_us(i * 10);
    }

    let limiter = SlidingWindowRateLimiter::with_max_keys(1_024);
    limiter
        .check_and_record_parts(&[b"ten_alpha", b"ip:10.0.0.1"], 1_000_000, 60)
        .unwrap();

    let stripes = StripedLocks::<64>::new();

    let secret = b"whsec_reap_zero_alloc_secret";
    let body = br#"{"id":"evt_zero_alloc","type":"payment_intent.succeeded","amount":1999}"#;
    let ts = 1_750_000_000i64;
    let mut signed_msg = format!("{ts}.").into_bytes();
    signed_msg.extend_from_slice(body);
    let stripe_sig = hmac_sha256_hex(secret, &signed_msg);
    let stripe_header = format!("t={ts},v1={stripe_sig}");
    let adyen_sig = base64_encode(&hmac_sha256_slices(secret, &[body]));

    let line = OrderLine {
        line_id: "ln_1".to_string(),
        product_id: "prod_1".to_string(),
        variant_id: None,
        sku: "SKU-1".to_string(),
        title: "Jacket".to_string(),
        quantity: 7,
        unit_price_minor: 1_999,
        gross_minor: 13_993,
        discount_minor: 1_000,
        tax_minor: 1_072,
        net_total_minor: 14_065,
        refunded_qty: 2,
        refunded_minor: 4_019,
        tax_class: TaxClass::Standard,
        is_digital: false,
        offer_fingerprint: "fp_line_1".to_string(),
    };

    let tax_rules = vec![
        TaxRule {
            country: "US".to_string(),
            region: Some("CA".to_string()),
            rate_bps: 825,
            tax_class: TaxClass::Standard,
            tax_shipping: false,
        },
        TaxRule {
            country: "DE".to_string(),
            region: None,
            rate_bps: 1900,
            tax_class: TaxClass::Standard,
            tax_shipping: true,
        },
    ];

    let tenants = TenantRegistryStore::new();
    tenants.register_token(
        "tok_warm_principal",
        Principal {
            tenant_id: "ten_1".to_string(),
            user_id: "u_1".to_string(),
            email: None,
            role: TenantRole::TenantOwner,
            segment: None,
        },
    );

    let carts = ShardedCartStore::new();

    // Build a valid 8-entry hash-chained double-entry ledger.
    let mut entries = Vec::with_capacity(8);
    let mut prev = "genesis".to_string();
    let now = Utc::now();
    for seq in 1..=8u64 {
        let legs = vec![
            JournalLeg {
                account: LedgerAccount::CashClearing,
                side: EntrySide::Debit,
                amount_minor: 2_500,
            },
            JournalLeg {
                account: LedgerAccount::MerchantRevenue,
                side: EntrySide::Credit,
                amount_minor: 2_500,
            },
        ];
        let hash =
            JournalEntry::compute_hash(seq, "ten_1", "ord_1", &CurrencyCode::usd(), &legs, &prev);
        entries.push(JournalEntry {
            entry_id: format!("je_{seq}"),
            seq,
            tenant_id: "ten_1".to_string(),
            reference_id: "ord_1".to_string(),
            currency: CurrencyCode::usd(),
            memo: "order".to_string(),
            legs,
            prev_hash: prev,
            entry_hash: hash.clone(),
            created_at: now,
        });
        prev = hash;
    }

    let crc_buf = [0xA5u8; 257];

    // Assert STRICTLY 0 heap allocations across all 12 steady-state hot paths!
    let allocs_lat = measure_allocs(|| {
        for i in 0..64u64 {
            lat_win.record_us(black_box(120 + i));
            black_box(lat_win.is_guaranteed_below(50_000));
        }
        black_box(lat_win.percentiles());
    });
    assert_eq!(
        allocs_lat, 0,
        "StaticLatencyWindow<256> must allocate 0 bytes"
    );

    let allocs_rl = measure_allocs(|| {
        for _ in 0..64 {
            let res = limiter.check_and_record_parts(
                black_box(&[b"ten_alpha", b"ip:10.0.0.1"]),
                1_000_000,
                60,
            );
            assert!(res.is_ok());
        }
    });
    assert_eq!(
        allocs_rl, 0,
        "SlidingWindowRateLimiter warm hit must allocate 0 bytes"
    );

    let allocs_stripes = measure_allocs(|| {
        for _ in 0..32 {
            let g1 = stripes.lock_parts(black_box(&[b"ten_alpha", b"sku_1"]));
            drop(g1);
            let g2 = stripes.lock_pair_parts(
                black_box(&[b"ten_alpha", b"wh_a"]),
                black_box(&[b"ten_alpha", b"wh_b"]),
            );
            drop(g2);
        }
    });
    assert_eq!(
        allocs_stripes, 0,
        "StripedLocks lock_parts/lock_pair_parts must allocate 0 bytes"
    );
    // Stripe-index parity proof: single-SKU `lock_parts` MUST hash identically to `SkuKey::stripe_key()`.
    let key_none = meow96::domain::inventory::SkuKey::new("ten_1", "prod_1", None, "wh_1");
    let key_some = meow96::domain::inventory::SkuKey::new(
        "ten_1",
        "prod_1",
        Some("var_1".to_string()),
        "wh_1",
    );
    assert_eq!(
        stripes.stripe_index(&key_none.stripe_key()),
        stripes.stripe_index_parts(&[
            key_none.tenant_id.as_bytes(),
            key_none.product_id.as_bytes(),
            key_none.variant_id.as_deref().unwrap_or("_").as_bytes(),
            key_none.warehouse_id.as_bytes(),
        ]),
        "variant_id=None must hash to the exact same stripe as SkuKey::stripe_key()"
    );
    assert_eq!(
        stripes.stripe_index(&key_some.stripe_key()),
        stripes.stripe_index_parts(&[
            key_some.tenant_id.as_bytes(),
            key_some.product_id.as_bytes(),
            key_some.variant_id.as_deref().unwrap_or("_").as_bytes(),
            key_some.warehouse_id.as_bytes(),
        ]),
        "variant_id=Some must hash to the exact same stripe as SkuKey::stripe_key()"
    );

    let allocs_stripe = measure_allocs(|| {
        let ok = verify_stripe_signature(
            black_box(secret),
            black_box(&stripe_header),
            black_box(body),
            ts + 10,
            300,
        );
        assert_eq!(ok, Ok(ts));
        let min_ts_res = verify_stripe_signature(
            black_box(secret),
            black_box("t=-9223372036854775808,v1=deadbeef"),
            black_box(body),
            ts,
            300,
        );
        assert!(min_ts_res.is_err());
    });
    assert_eq!(
        allocs_stripe, 0,
        "verify_stripe_signature must allocate 0 bytes"
    );

    let allocs_adyen = measure_allocs(|| {
        let ok =
            verify_adyen_hmac_signature(black_box(secret), black_box(body), black_box(&adyen_sig));
        assert!(ok.is_ok());
    });
    assert_eq!(
        allocs_adyen, 0,
        "verify_adyen_hmac_signature must allocate 0 bytes"
    );

    let allocs_crc = measure_allocs(|| {
        for len in 0..=257 {
            black_box(crc32_ieee(black_box(&crc_buf[..len])));
        }
    });
    assert_eq!(
        allocs_crc, 0,
        "crc32_ieee Slicing-by-8 must allocate 0 bytes"
    );

    let allocs_refund = measure_allocs(|| {
        let r = compute_line_refund_minor(black_box(&line), black_box(2)).unwrap();
        black_box(r);
    });
    assert_eq!(
        allocs_refund, 0,
        "compute_line_refund_minor must allocate 0 bytes"
    );

    let allocs_tax = measure_allocs(|| {
        let (bps, ship) = resolve_tax_rate_bps(
            black_box(&tax_rules),
            black_box("us"),
            Some(black_box("ca")),
            TaxClass::Standard,
            500,
        );
        assert_eq!((bps, ship), (825, false));
    });
    assert_eq!(allocs_tax, 0, "resolve_tax_rate_bps must allocate 0 bytes");

    let allocs_token_miss = measure_allocs(|| {
        assert!(tenants
            .resolve_token(black_box("tok_unknown_miss"))
            .is_none());
    });
    assert_eq!(
        allocs_token_miss, 0,
        "TenantRegistryStore::resolve_token digest lookup must allocate 0 bytes"
    );
    assert!(tenants.resolve_token("tok_warm_principal").is_some());

    let allocs_cart_miss = measure_allocs(|| {
        assert!(carts
            .get_cart(black_box("ten_1"), black_box("guest:none"))
            .is_none());
    });
    assert_eq!(
        allocs_cart_miss, 0,
        "ShardedCartStore::get_cart borrowed lookup must allocate 0 bytes"
    );

    let allocs_journal = measure_allocs(|| {
        let rep = verify_journal_chain(black_box(&entries));
        assert!(rep.valid);
        assert_eq!(rep.entries_checked, 8);
    });
    assert_eq!(
        allocs_journal, 0,
        "verify_journal_chain healthy path must allocate 0 bytes"
    );

    let allocs_webhook_url = measure_allocs(|| {
        assert!(
            validate_webhook_target_url_str(black_box("https://fcdn.com/webhooks/orders")).is_ok()
        );
        assert!(validate_webhook_target_url_str(black_box("https://fdic.gov/events")).is_ok());
    });
    assert_eq!(
        allocs_webhook_url, 0,
        "validate_webhook_target_url_str valid path must allocate 0 bytes"
    );
    // Authority-smuggling query/fragment SSRF payloads must be rejected cleanly.
    assert!(validate_webhook_target_url("https://api.localhost?x=1").is_err());
    assert!(validate_webhook_target_url("https://svc.internal#frag").is_err());
    assert!(validate_webhook_target_url("https://example.com/ok?a=1\r\nHost: evil").is_err());
}

#[tokio::test]
async fn regression_checkout_admission_cancelled_waiter_never_deadlocks() {
    let coord = CheckoutAdmissionCoordinator::new(CheckoutAdmissionConfig {
        global_max: 1,
        per_tenant_max: 1,
        express_reserve_slots: 0,
        fair_reserve_slots: 0,
        max_wait_queue_global: 8,
        max_wait_queue_per_tenant: 8,
        max_wait_ms: 2_000,
        ..Default::default()
    });

    // Hold the sole slot.
    let p0 = coord
        .acquire("ten_1", CheckoutPriority::Standard)
        .await
        .expect("slot 0 acquired");

    // Queue Waiter 1 and Waiter 2 behind it.
    let c1 = coord.clone();
    let w1 = tokio::spawn(async move { c1.acquire("ten_1", CheckoutPriority::Standard).await });
    let c2 = coord.clone();
    let w2 = tokio::spawn(async move { c2.acquire("ten_1", CheckoutPriority::Standard).await });

    // Wait deterministically until both waiters are enqueued.
    let deadline = Instant::now() + Duration::from_secs(1);
    while coord.snapshot().queue_depth < 2 && Instant::now() < deadline {
        tokio::task::yield_now().await;
    }
    assert_eq!(coord.snapshot().queue_depth, 2);

    // Abort Waiter 1 while queued, then release p0: Waiter 2 MUST immediately wake and acquire (zero deadlock!).
    w1.abort();
    let _ = w1.await;
    drop(p0);

    let p2 = tokio::time::timeout(Duration::from_secs(1), w2)
        .await
        .expect("Waiter 2 must not deadlock after Waiter 1 cancellation")
        .expect("join ok")
        .expect("Waiter 2 must acquire slot");
    drop(p2);
    assert_eq!(coord.snapshot().global_active, 0);
}

#[tokio::test]
async fn regression_lane_bulkhead_cancellation_leaks_zero_slots_and_breaker_separates_4xx_5xx() {
    let mut policy = WorkloadLane::Checkout.default_policy();
    policy.max_global_inflight = 1;
    policy.min_global_inflight = 1;
    policy.max_per_tenant_inflight = 1;
    policy.queue_wait_ms = 2_000;
    policy.breaker_threshold = 3;
    let bh = LaneBulkhead::new(WorkloadLane::Checkout, policy);

    let hold = bh.acquire("ten_a").await.expect("slot 0");
    let bh_wait = bh.clone();
    // Different tenant so it claims ten_b's per-tenant slot and queues on global capacity.
    let waiter = tokio::spawn(async move { bh_wait.acquire("ten_b").await });
    let deadline = Instant::now() + Duration::from_secs(1);
    while bh.queued_depth() == 0 && Instant::now() < deadline {
        tokio::task::yield_now().await;
    }
    assert_eq!(bh.queued_depth(), 1);
    // Cancel queued waiter -> RAII PendingAcquireGuard must restore queued=0 and release ten_b's tenant slot.
    waiter.abort();
    let _ = waiter.await;
    drop(hold);
    assert_eq!(bh.queued_depth(), 0);
    assert_eq!(bh.snapshot().active, 0);
    // Proves ten_b's per-tenant slot was NOT leaked by async cancellation.
    let p_b = bh
        .acquire("ten_b")
        .await
        .expect("ten_b must not be locked out after cancellation");
    drop(p_b);

    // 4xx caller errors must NOT open the circuit breaker.
    for _ in 0..5 {
        let p = bh
            .acquire("ten_a")
            .await
            .expect("4xx must not trip breaker");
        p.record_commerce_error(&CommerceError::BadRequest("bad promo".to_string()));
    }
    assert_eq!(bh.snapshot().circuit_trips_total, 0);

    // 3 consecutive 5xx/provider errors MUST trip the circuit breaker.
    for _ in 0..3 {
        let p = bh.acquire("ten_a").await.expect("permit before trip");
        p.record_commerce_error(&CommerceError::PaymentProvider("stripe 503".to_string()));
    }
    assert!(bh.snapshot().circuit_trips_total >= 1);
    assert!(
        bh.acquire("ten_a").await.is_err(),
        "open breaker must fast-fail"
    );
}

#[cfg(feature = "sqlite-wal")]
#[test]
fn regression_sqlite_breakwater_exposure_summary_zero_deadlock_with_single_reader() {
    let dir = std::env::temp_dir().join(format!(
        "meow96_reap_bw_deadlock_{}.sqlite",
        uuid::Uuid::new_v4()
    ));
    let db = SqliteStoreHandle::open_with_reader_pool_size(dir.to_str().unwrap(), 1)
        .expect("open sqlite with 1 reader");
    let store = SqliteBreakwaterStore::new(db);

    let now = Utc::now();
    let audit = |action: &str| PolicyAuditEntry {
        audit_id: format!("aud_{}", uuid::Uuid::new_v4()),
        actor_id: "admin".to_string(),
        action: action.to_string(),
        target_scope: "global".to_string(),
        reason: "reap_test".to_string(),
        prior_state_summary: "default".to_string(),
        new_state_summary: "active".to_string(),
        policy_version: 2,
        occurred_at: now,
    };

    let pol = BreakwaterPolicy {
        global_live_payments_enabled: true,
        global_suspended: false,
        charge_mode: ConnectChargeMode::DestinationCharge,
        global_budget_minor: 10_000,
        max_order_minor: 2_000,
        default_seller_budget_minor: 5_000,
        default_linked_group_budget_minor: 5_000,
        pilot_funding: Some(PilotFundingRecord {
            funding_ref: "fund_1".to_string(),
            owner_approval_ref: "appr_1".to_string(),
            funded_by: "owner".to_string(),
            funded_capital_minor: 10_000,
            legacy_outstanding_principal_minor: 0,
            fee_contingency_minor: 0,
            currency: CurrencyCode::usd(),
            activated_at: now - chrono::Duration::minutes(5),
            expires_at: now + chrono::Duration::hours(24),
        }),
        ..Default::default()
    };
    store
        .update_policy(pol, Some(1), audit("activate_pilot"))
        .expect("save policy");

    let mut merch = MerchantAuthorizationRecord::default_for_tenant("ten_1");
    merch.capabilities.can_accept_live_payments = true;
    merch.capabilities.can_receive_platform_payouts = true;
    merch.operator_approved = true;
    merch.approval_version = 1;
    merch.approved_connect_account_id = Some("acct_1".to_string());
    merch.charge_mode = ConnectChargeMode::DestinationCharge;
    merch.linked_group_id = Some("grp_1".to_string());
    merch.seller_budget_minor = 5_000;
    merch.max_order_minor = 2_000;
    store
        .upsert_merchant_auth(merch, audit("approve_merchant"))
        .expect("save merchant");

    let out = store
        .try_reserve_exposure(ReserveExposureRequest {
            operation_key: "op_1".to_string(),
            provider_idempotency_key: "idem_1".to_string(),
            tenant_id: "ten_1".to_string(),
            order_or_ref_id: "ord_1".to_string(),
            owner_scope: "guest:1".to_string(),
            amount_minor: 1_500,
            currency: CurrencyCode::usd(),
            destination_account_id: "acct_1".to_string(),
            charge_mode: ConnectChargeMode::DestinationCharge,
            listing_fingerprint: "fp_1".to_string(),
            connect_charges_enabled: true,
            now,
        })
        .expect("reserve");
    assert_eq!(out.reservation.amount_minor, 1_500);
    assert_eq!(out.global_remaining_minor, 8_500);

    // Previously deadlocked when reader_pool_size == 1 by acquiring a 2nd reader connection
    // while holding the 1st reader guard inside `compute_exposure_summary`.
    let summary = store
        .compute_exposure_summary(now)
        .expect("compute_exposure_summary must not deadlock");
    assert_eq!(summary.remaining_minor, 8_500);

    let _ = std::fs::remove_file(&dir);
    let _ = std::fs::remove_file(format!("{}-wal", dir.display()));
    let _ = std::fs::remove_file(format!("{}-shm", dir.display()));
}

#[test]
fn regression_ssrf_guard_and_headless_probe_manifest() {
    // Public domains starting with `fc`/`fd` must NOT be falsely rejected as IPv6 ULA!
    assert!(validate_webhook_target_url("https://fcdn.com/hooks").is_ok());
    assert!(validate_webhook_target_url("https://fdic.gov/webhook").is_ok());
    // Public IPv4 literal allowed; internal/obfuscated IP literals & trailing-dot internal names blocked.
    assert!(validate_webhook_target_url("https://1.1.1.1/hooks").is_ok());
    for blocked in [
        "https://[::ffff:127.0.0.1]/hook",
        "https://[::ffff:169.254.169.254]/latest/meta-data/",
        "https://0177.0.0.1/hook",
        "https://0xa9.0xfe.0xa9.0xfe/hook",
        "https://100.64.0.1/hook",
        "https://0.0.0.1/hook",
        "https://198.18.0.1/hook",
        "https://localhost./hook",
        "https://metadata.google.internal./hook",
    ] {
        assert!(
            validate_webhook_target_url(blocked).is_err(),
            "SSRF payload MUST be blocked: {blocked}"
        );
    }
    // UTF-8 international emails must NEVER be mojibaked into Latin-1.
    assert_eq!(
        canonical_email_identity("Jos\u{00e9}+promo@Example.COM"),
        "jos\u{00e9}@example.com"
    );
    assert_eq!(
        canonical_email_identity("Üser+tag@münchen.de"),
        "Üser@münchen.de"
    );

    // Loopback, private, CGNAT, cloud metadata, IPv4-mapped IPv6, and ULA MUST be blocked.
    assert!(is_forbidden_ssrf_ip(IpAddr::V4(Ipv4Addr::new(
        169, 254, 169, 254
    ))));
    assert!(is_forbidden_ssrf_ip(IpAddr::V4(Ipv4Addr::new(
        100, 64, 0, 1
    ))));
    assert!(is_forbidden_ssrf_ip(IpAddr::V6(
        "::ffff:127.0.0.1".parse::<Ipv6Addr>().unwrap()
    )));
    assert!(is_forbidden_ssrf_ip(IpAddr::V6(
        "fc00::1".parse::<Ipv6Addr>().unwrap()
    )));
    assert!(!is_forbidden_ssrf_ip(IpAddr::V4(Ipv4Addr::new(1, 1, 1, 1))));

    let started = Instant::now();
    let manifest = runtime_capabilities_manifest(ResourceBudgetProfile::MicroEdge, started);
    assert_eq!(manifest.profile, ResourceBudgetProfile::MicroEdge);
    assert_eq!(manifest.limits.memory_budget_mb, 48);
    assert_eq!(manifest.limits.sqlite_reader_pool_size, 1);
    assert!(
        manifest.probe_duration_us < 5_000,
        "probe took {}us",
        manifest.probe_duration_us
    );
}

#[cfg(feature = "sqlite-wal")]
#[test]
fn regression_sqlite_group_commit_acid_isolation_and_batching() {
    use meow96::domain::inventory::SkuKey;
    use std::sync::{Arc, Barrier};

    let dir = std::env::temp_dir().join(format!(
        "meow96_reap_gc_acid_{}.sqlite",
        uuid::Uuid::new_v4()
    ));
    let db = SqliteStoreHandle::open_with_reader_pool_size(dir.to_str().unwrap(), 4)
        .expect("open sqlite wal");
    let inv = SqliteInventoryStore::new(db.clone());
    let ledger = SqliteLedgerStore::new(db.clone());

    for i in 0..16usize {
        let key = SkuKey::new("ten_gc", format!("prod_{i}"), None, "wh_1");
        inv.set_stock(key, 10, "admin").expect("seed stock");
    }

    // 16 concurrent threads behind a barrier: mix valid reserves + deliberately failing over-reserves
    // + ledger appends to prove SAVEPOINT error isolation AND real group-commit coalescing.
    let barrier = Arc::new(Barrier::new(16));
    let mut threads = Vec::with_capacity(16);
    for i in 0..16usize {
        let b = Arc::clone(&barrier);
        let inv_c = inv.clone();
        let led_c = ledger.clone();
        threads.push(std::thread::spawn(move || {
            b.wait();
            let key = SkuKey::new("ten_gc", format!("prod_{i}"), None, "wh_1");
            for round in 0..4usize {
                if (i + round) % 4 == 0 {
                    // Must fail with Conflict and roll back ONLY its own SAVEPOINT.
                    let err = inv_c.reserve_batch(
                        "ten_gc",
                        &format!("bad_{i}_{round}"),
                        None,
                        &[(key.clone(), 999)],
                        60,
                        "tester",
                    );
                    assert!(err.is_err(), "over-reserve must fail");
                } else {
                    let holds = inv_c
                        .reserve_batch(
                            "ten_gc",
                            &format!("ok_{i}_{round}"),
                            None,
                            &[(key.clone(), 1)],
                            60,
                            "tester",
                        )
                        .expect("valid reserve must not be tainted by failing sibling");
                    let hold_ids: Vec<String> = holds.into_iter().map(|h| h.hold_id).collect();
                    inv_c
                        .commit_holds(&hold_ids, &format!("ord_{i}_{round}"), "tester")
                        .expect("commit hold");
                    led_c
                        .append_entry(
                            "ten_gc",
                            &format!("ord_{i}_{round}"),
                            CurrencyCode::usd(),
                            "gc_sale".to_string(),
                            vec![
                                JournalLeg {
                                    account: LedgerAccount::CashClearing,
                                    side: EntrySide::Debit,
                                    amount_minor: 1_000,
                                },
                                JournalLeg {
                                    account: LedgerAccount::MerchantRevenue,
                                    side: EntrySide::Credit,
                                    amount_minor: 1_000,
                                },
                            ],
                        )
                        .expect("ledger append");
                }
            }
        }));
    }
    for t in threads {
        t.join().expect("thread join ok");
    }

    // Verify mathematical conservation, cryptographic ledger chain, AND real group-commit batching.
    let cons = inv.verify_conservation();
    assert!(cons.healthy, "conservation violated: {:?}", cons.violations);
    let rep = ledger.verify_tenant_chain("ten_gc");
    assert!(rep.valid, "ledger chain invalid");
    assert_eq!(rep.entries_checked, 48);
    let stats = db.group_commit_stats();
    assert!(
        stats.ops_committed >= 144,
        "expected >= 144 committed ops, got {stats:?}"
    );
    assert!(
        stats.max_batch_seen >= 2,
        "expected real group-commit coalescing (max_batch_seen >= 2), got {stats:?}"
    );

    let _ = std::fs::remove_file(&dir);
    let _ = std::fs::remove_file(format!("{}-wal", dir.display()));
    let _ = std::fs::remove_file(format!("{}-shm", dir.display()));
}

#[cfg(feature = "sqlite-wal")]
#[tokio::test]
async fn regression_sqlite_pod_cluster_multi_tenant_isolation_and_conservation() {
    use meow96::core::{AddCartItemInput, CheckoutInput, CreateTenantInput};
    use meow96::domain::catalog::{Product, ProductVariant};
    use meow96::domain::inventory::SkuKey;
    use meow96::domain::payment::PaymentRail;
    use meow96::{build_kernel_with_options, KernelRuntimeOptions};

    let base =
        std::env::temp_dir().join(format!("meow96_reap_pods_{}.sqlite", uuid::Uuid::new_v4()));
    let base_str = base.to_str().unwrap().to_string();
    let bundle = build_kernel_with_options(KernelRuntimeOptions {
        sqlite_path: Some(base_str.clone()),
        sqlite_shards: 4,
        ..Default::default()
    })
    .expect("build 4-pod sqlite kernel");
    let kernel = bundle.kernel;

    for idx in 0..4usize {
        let tid = format!("ten_pod_{idx}");
        let slug = format!("pod-store-{idx}");
        kernel
            .create_tenant(CreateTenantInput {
                tenant_id: tid.clone(),
                slug,
                display_name: format!("Pod Store {idx}"),
                default_currency: "USD".to_string(),
                default_tax_bps: 800,
                tax_rules: Vec::new(),
                shipping_taxable: false,
                platform_fee_bps: 250,
                webhook_secret: None,
                quota: None,
            })
            .expect("create tenant");
        let owner = Principal {
            user_id: format!("usr_pod_{idx}"),
            email: Some(format!("owner{idx}@pod.local")),
            tenant_id: tid.clone(),
            role: TenantRole::TenantOwner,
            segment: None,
        };
        kernel
            .upsert_product(
                &owner,
                Product {
                    product_id: "prod_pod".to_string(),
                    tenant_id: tid.clone(),
                    sku: "POD-1".to_string(),
                    title: "Pod Widget".to_string(),
                    description: "Partitioned SKU".to_string(),
                    currency: CurrencyCode::usd(),
                    base_price_minor: 1_500,
                    tax_class: TaxClass::Standard,
                    is_digital: false,
                    track_inventory: true,
                    active: true,
                    variants: vec![ProductVariant {
                        variant_id: "var_1".to_string(),
                        sku: "POD-1".to_string(),
                        label: "Standard".to_string(),
                        price_minor: 1_500,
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
                SkuKey::new(&tid, "prod_pod", Some("var_1".to_string()), "wh_1"),
                100,
            )
            .expect("seed stock");
    }

    // Run 4 concurrent tenants executing 5 checkouts each across 4 independent SQLite WAL pods.
    let mut handles = Vec::new();
    for idx in 0..4usize {
        let k = kernel.clone();
        handles.push(tokio::spawn(async move {
            let tid = format!("ten_pod_{idx}");
            for n in 0..5usize {
                let owner_scope = format!("guest:pod_{idx}_{n}");
                k.add_cart_item(
                    &tid,
                    &owner_scope,
                    true,
                    None,
                    AddCartItemInput {
                        product_id: "prod_pod".to_string(),
                        variant_id: Some("var_1".to_string()),
                        quantity: 2,
                        storefront_id: "web".to_string(),
                        market: "US".to_string(),
                        currency: Some("USD".to_string()),
                        expected_version: None,
                    },
                )
                .expect("add cart item");
                let out = k
                    .checkout(
                        &tid,
                        &owner_scope,
                        None,
                        None,
                        CheckoutInput {
                            idempotency_key: format!("idem_pod_{idx}_{n}"),
                            warehouse_id: "wh_1".to_string(),
                            storefront_id: "web".to_string(),
                            market: "US".to_string(),
                            customer_email: Some(format!("buyer{n}@pod{idx}.example")),
                            promo_codes: vec![],
                            shipping_minor: 0,
                            shipping_address: None,
                            payment_rail: PaymentRail::Stripe,
                            payment_intent_id: None,
                            simulate_payment_timeout: false,
                            sales_channel: Default::default(),
                        },
                    )
                    .await
                    .expect("pod checkout");
                assert!(!out.replayed);
            }
        }));
    }
    for h in handles {
        h.await.expect("pod task ok");
    }

    let cons = kernel.verify_inventory_conservation();
    assert!(
        cons.healthy,
        "4-pod conservation failed: {:?}",
        cons.violations
    );
    assert_eq!(cons.buckets_checked, 4);
    for idx in 0..4usize {
        let tid = format!("ten_pod_{idx}");
        let owner = Principal {
            user_id: format!("usr_pod_{idx}"),
            email: Some(format!("owner{idx}@pod.local")),
            tenant_id: tid.clone(),
            role: TenantRole::TenantOwner,
            segment: None,
        };
        let rep = kernel
            .verify_ledger_chain(&owner, &tid)
            .expect("verify chain");
        assert!(rep.valid);
        assert_eq!(rep.entries_checked, 5);
    }

    for idx in 0..4usize {
        let p = if idx == 0 {
            base_str.clone()
        } else {
            format!("{base_str}.shard{idx}")
        };
        let _ = std::fs::remove_file(&p);
        let _ = std::fs::remove_file(format!("{p}-wal"));
        let _ = std::fs::remove_file(format!("{p}-shm"));
    }
}
