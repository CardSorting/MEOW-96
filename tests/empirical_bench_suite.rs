// [LAYER: UI]
//! Reproducible Empirical Benchmark Suite (`#[ignore]` so `npm run verify` stays fast).
//! Run with:
//!   cargo test --release --test empirical_bench_suite -- --ignored --nocapture

use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use chrono::Utc;
use meow96::core::{AddCartItemInput, CheckoutInput, CreateTenantInput};
use meow96::domain::catalog::{Product, ProductVariant};
use meow96::domain::checkout::CheckoutAdmissionConfig;
use meow96::domain::interfaces::{IInventoryStore, ILedgerStore};
use meow96::domain::inventory::SkuKey;
use meow96::domain::ledger::build_order_capture_legs;
use meow96::domain::money::{allocate_proportional, CurrencyCode, TaxClass};
use meow96::domain::payment::PaymentRail;
use meow96::domain::tenant::{Principal, TenantRole};
use meow96::infrastructure::{DoubleEntryLedgerStore, PartitionedInventoryStore};
use meow96::ui::build_router;
use meow96::{build_kernel, build_kernel_with_options, KernelRuntimeOptions};
use serde_json::json;
use uuid::Uuid;

fn owner(tenant_id: &str) -> Principal {
    Principal {
        tenant_id: tenant_id.to_string(),
        user_id: "bench_owner".to_string(),
        email: Some("bench@meow96.local".to_string()),
        role: TenantRole::TenantOwner,
        segment: None,
    }
}

fn seed(kernel: &meow96::core::CommerceKernel, tid: &str, slug: &str, stock: i64) -> Principal {
    kernel
        .create_tenant(CreateTenantInput {
            tenant_id: tid.to_string(),
            slug: slug.to_string(),
            display_name: "Bench Flagship".to_string(),
            default_currency: "USD".to_string(),
            default_tax_bps: 825,
            tax_rules: Vec::new(),
            shipping_taxable: false,
            platform_fee_bps: 250,
            webhook_secret: Some("whsec_bench".to_string()),
            quota: None,
        })
        .expect("tenant");
    let o = owner(tid);
    kernel
        .upsert_product(
            &o,
            Product {
                product_id: "prod_b".to_string(),
                tenant_id: tid.to_string(),
                sku: "BNCH-1".to_string(),
                title: "Benchmark Shell".to_string(),
                description: "Empirical benchmark item".to_string(),
                currency: CurrencyCode::usd(),
                base_price_minor: 4_999,
                tax_class: TaxClass::Standard,
                is_digital: false,
                track_inventory: true,
                active: true,
                variants: vec![ProductVariant {
                    variant_id: "var_M".to_string(),
                    sku: "BNCH-M".to_string(),
                    label: "Medium".to_string(),
                    price_minor: 4_999,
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
        .expect("product");
    kernel
        .set_stock(
            &o,
            SkuKey::new(tid, "prod_b", Some("var_M".to_string()), "wh_1"),
            stock,
        )
        .expect("stock");
    o
}

fn pct(sorted: &[u64], num: usize, den: usize) -> u64 {
    if sorted.is_empty() {
        return 0;
    }
    let idx = (sorted.len().saturating_sub(1) * num) / den;
    sorted[idx]
}

async fn run_http_checkout_bench(
    label: &str,
    sqlite_path: Option<String>,
    concurrency: usize,
    duration_secs: u64,
) {
    let opts = KernelRuntimeOptions {
        admission_cfg: CheckoutAdmissionConfig {
            global_max: 64,
            per_tenant_max: 64,
            ..Default::default()
        },
        sqlite_path: sqlite_path.clone(),
        ..Default::default()
    };
    let bundle = build_kernel_with_options(opts).expect("build kernel");
    let kernel = bundle.kernel;
    let o = seed(&kernel, "ten_b", "bench-store", 2_000_000);
    let app = build_router(kernel.clone());

    let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
        .await
        .expect("bind");
    let addr = listener.local_addr().expect("addr");
    let server = tokio::spawn(async move {
        let _ = axum::serve(listener, app).await;
    });

    let base_url = format!("http://{addr}");
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .pool_max_idle_per_host(concurrency.max(8))
        .build()
        .expect("client");

    let deadline = Instant::now() + Duration::from_secs(duration_secs);
    let errors = Arc::new(AtomicUsize::new(0));
    let orders = Arc::new(AtomicUsize::new(0));
    let mut handles = Vec::with_capacity(concurrency);

    for wid in 0..concurrency {
        let c = client.clone();
        let url = base_url.clone();
        let errs = errors.clone();
        let ords = orders.clone();
        handles.push(tokio::spawn(async move {
            let mut lats: Vec<u64> = Vec::with_capacity(4_096);
            let mut i = 0usize;
            while Instant::now() < deadline {
                let guest = format!("bg_{wid}_{i}");
                let t0 = Instant::now();
                let r1 = c
                    .get(format!("{url}/api/v1/stores/bench-store/products"))
                    .send()
                    .await;
                let r2 = c
                    .post(format!("{url}/api/v1/stores/bench-store/cart/items"))
                    .header("x-guest-token", &guest)
                    .json(&json!({
                        "product_id": "prod_b",
                        "variant_id": "var_M",
                        "quantity": 1,
                        "storefront_id": "web",
                        "market": "US"
                    }))
                    .send()
                    .await;
                let r3 = c
                    .post(format!("{url}/api/v1/stores/bench-store/checkout"))
                    .header("x-guest-token", &guest)
                    .header("idempotency-key", format!("bk_{wid}_{i}"))
                    .json(&json!({
                        "idempotency_key": format!("bk_{wid}_{i}"),
                        "warehouse_id": "wh_1",
                        "customer_email": format!("b{wid}@meow96.local"),
                        "promo_codes": [],
                        "payment_rail": "stripe"
                    }))
                    .send()
                    .await;
                let ok1 = r1.as_ref().is_ok_and(|r| r.status().is_success());
                let ok2 = r2.as_ref().is_ok_and(|r| r.status().is_success());
                let ok3 = r3.as_ref().is_ok_and(|r| r.status().is_success());
                if ok1 && ok2 && ok3 {
                    ords.fetch_add(1, Ordering::Relaxed);
                    lats.push(t0.elapsed().as_micros() as u64);
                } else {
                    errs.fetch_add(1, Ordering::Relaxed);
                }
                i += 1;
            }
            lats
        }));
    }

    let mut all_lats = Vec::new();
    for h in handles {
        all_lats.extend(h.await.expect("join"));
    }
    all_lats.sort_unstable();
    let total_orders = orders.load(Ordering::Relaxed);
    let rps = (total_orders as f64 * 3.0) / (duration_secs as f64);
    let ops = (total_orders as f64) / (duration_secs as f64);
    let cons_ok = kernel.verify_inventory_conservation().healthy;
    let led_ok = kernel
        .verify_ledger_chain(&o, "ten_b")
        .expect("ledger")
        .valid;

    println!(
        "BENCH_HTTP|{label}|C={concurrency}|dur={duration_secs}s|flows={total_orders}|orders_per_s={ops:.1}|http_rps={rps:.1}|p50_us={}|p95_us={}|p99_us={}|errors={}|conservation={cons_ok}|ledger={led_ok}",
        pct(&all_lats, 50, 100),
        pct(&all_lats, 95, 100),
        pct(&all_lats, 99, 100),
        errors.load(Ordering::Relaxed)
    );
    server.abort();
    if let Some(p) = sqlite_path {
        let _ = std::fs::remove_file(&p);
        let _ = std::fs::remove_file(format!("{p}-wal"));
        let _ = std::fs::remove_file(format!("{p}-shm"));
    }
}

async fn run_catalog_read_bench(label: &str, sqlite_path: Option<String>, concurrency: usize) {
    let opts = KernelRuntimeOptions {
        sqlite_path: sqlite_path.clone(),
        ..Default::default()
    };
    let kernel = build_kernel_with_options(opts).expect("build").kernel;
    seed(&kernel, "ten_r", "read-store", 10_000);
    let app = build_router(kernel);
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
        .await
        .expect("bind");
    let addr = listener.local_addr().expect("addr");
    let server = tokio::spawn(async move {
        let _ = axum::serve(listener, app).await;
    });
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(5))
        .pool_max_idle_per_host(concurrency.max(8))
        .build()
        .expect("client");
    let duration_secs = 2u64;
    let deadline = Instant::now() + Duration::from_secs(duration_secs);
    let errors = Arc::new(AtomicUsize::new(0));
    let url = format!("http://{addr}/api/v1/stores/read-store/products");
    let mut handles = Vec::with_capacity(concurrency);
    for _ in 0..concurrency {
        let c = client.clone();
        let u = url.clone();
        let errs = errors.clone();
        handles.push(tokio::spawn(async move {
            let mut lats = Vec::with_capacity(8_192);
            while Instant::now() < deadline {
                let t0 = Instant::now();
                match c.get(&u).send().await {
                    Ok(r) if r.status().is_success() => {
                        let _ = r.bytes().await;
                        lats.push(t0.elapsed().as_micros() as u64);
                    }
                    _ => {
                        errs.fetch_add(1, Ordering::Relaxed);
                    }
                }
            }
            lats
        }));
    }
    let mut all = Vec::new();
    for h in handles {
        all.extend(h.await.expect("join"));
    }
    all.sort_unstable();
    let total = all.len();
    println!(
        "BENCH_READ|{label}|C={concurrency}|dur={duration_secs}s|reqs={total}|rps={:.1}|p50_us={}|p95_us={}|p99_us={}|errors={}",
        total as f64 / duration_secs as f64,
        pct(&all, 50, 100),
        pct(&all, 95, 100),
        pct(&all, 99, 100),
        errors.load(Ordering::Relaxed)
    );
    server.abort();
    if let Some(p) = sqlite_path {
        let _ = std::fs::remove_file(&p);
        let _ = std::fs::remove_file(format!("{p}-wal"));
        let _ = std::fs::remove_file(format!("{p}-shm"));
    }
}

#[tokio::test(flavor = "multi_thread", worker_threads = 8)]
#[ignore]
async fn empirical_benchmark_matrix() {
    // 1. Micro-benchmarks (Hamilton, 64-Stripe Inventory, Hash-Chained Ledger, Flash-Drop)
    let t_ham = Instant::now();
    let ham_iters = 500_000usize;
    let weights = [17i64, 29, 53, 11, 7];
    let mut drift = 0i64;
    for i in 0..ham_iters {
        let total = 10_000 + (i as i64 % 997);
        let parts = allocate_proportional(total, &weights).expect("hamilton");
        drift += (parts.iter().sum::<i64>() - total).abs();
    }
    let ham_ms = t_ham.elapsed().as_secs_f64() * 1000.0;
    println!(
        "BENCH_MICRO|hamilton_5way|iters={ham_iters}|ms={ham_ms:.2}|ops_per_s={:.0}|drift_minor={drift}",
        ham_iters as f64 / (ham_ms / 1000.0)
    );

    let inv = PartitionedInventoryStore::new();
    let inv_iters = 50_000usize;
    for s in 0..64 {
        let key = SkuKey::new("ten_m", format!("p_{s}"), None, "wh_1");
        inv.set_stock(key, 100_000, "bench").expect("set_stock");
    }
    let t_inv = Instant::now();
    for i in 0..inv_iters {
        let s = i % 64;
        let key = SkuKey::new("ten_m", format!("p_{s}"), None, "wh_1");
        let holds = inv
            .reserve_batch("ten_m", "user:b", None, &[(key, 1)], 120, "bench")
            .expect("reserve");
        inv.commit_holds(&[holds[0].hold_id.clone()], &format!("ord_{i}"), "bench")
            .expect("commit");
    }
    let inv_ms = t_inv.elapsed().as_secs_f64() * 1000.0;
    println!(
        "BENCH_MICRO|inventory_64stripe_reserve_commit|iters={inv_iters}|ms={inv_ms:.2}|ops_per_s={:.0}|conservation={}",
        inv_iters as f64 / (inv_ms / 1000.0),
        inv.verify_conservation().healthy
    );

    let ledger = DoubleEntryLedgerStore::new();
    let led_iters = 20_000usize;
    let t_led = Instant::now();
    for i in 0..led_iters {
        let legs = build_order_capture_legs(5_911, 4_999, 0, 412, 500, 125, false);
        ledger
            .append_entry(
                "ten_l",
                &format!("ord_{i}"),
                CurrencyCode::usd(),
                "bench_capture".to_string(),
                legs,
            )
            .expect("append");
    }
    let led_append_ms = t_led.elapsed().as_secs_f64() * 1000.0;
    let t_ver = Instant::now();
    let rep = ledger.verify_tenant_chain("ten_l");
    let led_ver_ms = t_ver.elapsed().as_secs_f64() * 1000.0;
    println!(
        "BENCH_MICRO|ledger_sha256_append|iters={led_iters}|ms={led_append_ms:.2}|ops_per_s={:.0}",
        led_iters as f64 / (led_append_ms / 1000.0)
    );
    println!(
        "BENCH_MICRO|ledger_sha256_verify_full|entries={}|ms={led_ver_ms:.2}|entries_per_s={:.0}|valid={}",
        rep.entries_checked,
        rep.entries_checked as f64 / (led_ver_ms / 1000.0),
        rep.valid
    );

    // 2. 50-buyer Flash Drop on 5 units (in-process contention proof)
    let fd_kernel = build_kernel(CheckoutAdmissionConfig::default());
    let fd_owner = seed(&fd_kernel, "ten_fd", "fd-store", 5);
    for b in 0..50 {
        fd_kernel
            .add_cart_item(
                "ten_fd",
                &format!("user:fd_{b}"),
                false,
                None,
                AddCartItemInput {
                    product_id: "prod_b".to_string(),
                    variant_id: Some("var_M".to_string()),
                    quantity: 1,
                    storefront_id: "web".to_string(),
                    market: "US".to_string(),
                    currency: Some("USD".to_string()),
                    expected_version: None,
                },
            )
            .expect("add");
    }
    let t_fd = Instant::now();
    let mut fd_tasks = Vec::with_capacity(50);
    for b in 0..50 {
        let k = fd_kernel.clone();
        fd_tasks.push(tokio::spawn(async move {
            k.checkout(
                "ten_fd",
                &format!("user:fd_{b}"),
                Some(format!("fd_{b}")),
                None,
                CheckoutInput {
                    idempotency_key: format!("fd_key_{b}"),
                    warehouse_id: "wh_1".to_string(),
                    storefront_id: "web".to_string(),
                    market: "US".to_string(),
                    customer_email: Some(format!("fd{b}@meow96.local")),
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
            .is_ok()
        }));
    }
    let mut fd_won = 0usize;
    for t in fd_tasks {
        if t.await.expect("join") {
            fd_won += 1;
        }
    }
    let fd_ms = t_fd.elapsed().as_secs_f64() * 1000.0;
    println!(
        "BENCH_FLASH|50_buyers_5_units|won={fd_won}|ms={fd_ms:.2}|conservation={}|ledger={}",
        fd_kernel.verify_inventory_conservation().healthy,
        fd_kernel
            .verify_ledger_chain(&fd_owner, "ten_fd")
            .expect("ledger")
            .valid
    );

    // 3. Catalog Pure Read HTTP Benchmarks (In-Memory vs SQLite WAL R/W Split Pool)
    run_catalog_read_bench("in_memory", None, 16).await;
    let sql_read_path = std::env::temp_dir()
        .join(format!("meow96_bench_read_{}.sqlite", Uuid::new_v4()))
        .to_string_lossy()
        .to_string();
    run_catalog_read_bench("sqlite_wal_rw4", Some(sql_read_path), 16).await;

    // 4. Live Axum+Tokio 3-Step End-to-End HTTP Checkout Matrix (In-Memory)
    for c in [1usize, 8, 16, 32] {
        run_http_checkout_bench("in_memory", None, c, 2).await;
    }

    // 5. Live Axum+Tokio 3-Step End-to-End HTTP Checkout Matrix (SQLite WAL R/W Split Pool + Group Commit)
    for c in [1usize, 8, 16] {
        let p = std::env::temp_dir()
            .join(format!("meow96_bench_sql_{c}_{}.sqlite", Uuid::new_v4()))
            .to_string_lossy()
            .to_string();
        run_http_checkout_bench("sqlite_wal_rw4", Some(p), c, 2).await;
    }

    // 6. Live Axum+Tokio Multi-Tenant 4-Pod Partitioned SQLite WAL HTTP Checkout (4 Tenants × 4 Workers = C=16)
    run_multi_tenant_pods_bench(4, 16, 2).await;
}

async fn run_multi_tenant_pods_bench(shards: usize, concurrency: usize, duration_secs: u64) {
    let base = std::env::temp_dir()
        .join(format!("meow96_bench_pods_{}.sqlite", Uuid::new_v4()))
        .to_string_lossy()
        .to_string();
    let opts = KernelRuntimeOptions {
        admission_cfg: CheckoutAdmissionConfig {
            global_max: 64,
            per_tenant_max: 64,
            ..Default::default()
        },
        sqlite_path: Some(base.clone()),
        sqlite_shards: shards,
        ..Default::default()
    };
    let bundle = build_kernel_with_options(opts).expect("build pods kernel");
    let kernel = bundle.kernel;
    let mut tenants = Vec::with_capacity(shards);
    for t in 0..shards {
        let tid = format!("ten_pod_b_{t}");
        let slug = format!("pod-bench-{t}");
        let o = seed(&kernel, &tid, &slug, 2_000_000);
        tenants.push((tid, slug, o));
    }
    let app = build_router(kernel.clone());
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
        .await
        .expect("bind");
    let addr = listener.local_addr().expect("addr");
    let server = tokio::spawn(async move {
        let _ = axum::serve(listener, app).await;
    });
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(10))
        .pool_max_idle_per_host(concurrency.max(8))
        .build()
        .expect("client");
    let base_url = format!("http://{addr}");
    let deadline = Instant::now() + Duration::from_secs(duration_secs);
    let orders = Arc::new(AtomicUsize::new(0));
    let errors = Arc::new(AtomicUsize::new(0));
    let mut handles = Vec::with_capacity(concurrency);
    for wid in 0..concurrency {
        let c = client.clone();
        let url = base_url.clone();
        let slug = tenants[wid % shards].1.clone();
        let ords = orders.clone();
        let errs = errors.clone();
        handles.push(tokio::spawn(async move {
            let mut lats = Vec::with_capacity(2_048);
            let mut i = 0u64;
            while Instant::now() < deadline {
                let guest = format!("pg_{wid}_{i}");
                let t0 = Instant::now();
                let r1 = c
                    .get(format!("{url}/api/v1/stores/{slug}/products"))
                    .send()
                    .await;
                let r2 = c
                    .post(format!("{url}/api/v1/stores/{slug}/cart/items"))
                    .header("x-guest-token", &guest)
                    .json(&json!({
                        "product_id": "prod_b",
                        "variant_id": "var_M",
                        "quantity": 1,
                        "storefront_id": "web",
                        "market": "US"
                    }))
                    .send()
                    .await;
                let r3 = c
                    .post(format!("{url}/api/v1/stores/{slug}/checkout"))
                    .header("x-guest-token", &guest)
                    .header("idempotency-key", format!("pk_{wid}_{i}"))
                    .json(&json!({
                        "idempotency_key": format!("pk_{wid}_{i}"),
                        "warehouse_id": "wh_1",
                        "customer_email": format!("p{wid}@meow96.local"),
                        "promo_codes": [],
                        "payment_rail": "stripe"
                    }))
                    .send()
                    .await;
                let ok1 = r1.as_ref().is_ok_and(|r| r.status().is_success());
                let ok2 = r2.as_ref().is_ok_and(|r| r.status().is_success());
                let ok3 = r3.as_ref().is_ok_and(|r| r.status().is_success());
                if ok1 && ok2 && ok3 {
                    ords.fetch_add(1, Ordering::Relaxed);
                    lats.push(t0.elapsed().as_micros() as u64);
                } else {
                    errs.fetch_add(1, Ordering::Relaxed);
                }
                i += 1;
            }
            lats
        }));
    }
    let mut all_lats = Vec::new();
    for h in handles {
        all_lats.extend(h.await.expect("join"));
    }
    all_lats.sort_unstable();
    let total_orders = orders.load(Ordering::Relaxed);
    let rps = (total_orders as f64 * 3.0) / (duration_secs as f64);
    let ops = (total_orders as f64) / (duration_secs as f64);
    let cons_ok = kernel.verify_inventory_conservation().healthy;
    let led_ok = tenants
        .iter()
        .all(|(tid, _, o)| kernel.verify_ledger_chain(o, tid).is_ok_and(|r| r.valid));
    println!(
        "BENCH_HTTP|sqlite_wal_pods{shards}|C={concurrency}|dur={duration_secs}s|flows={total_orders}|orders_per_s={ops:.1}|http_rps={rps:.1}|p50_us={}|p95_us={}|p99_us={}|errors={}|conservation={cons_ok}|ledger={led_ok}",
        pct(&all_lats, 50, 100),
        pct(&all_lats, 95, 100),
        pct(&all_lats, 99, 100),
        errors.load(Ordering::Relaxed)
    );
    server.abort();
    for idx in 0..shards {
        let p = if idx == 0 {
            base.clone()
        } else {
            format!("{base}.shard{idx}")
        };
        let _ = std::fs::remove_file(&p);
        let _ = std::fs::remove_file(format!("{p}-wal"));
        let _ = std::fs::remove_file(format!("{p}-shm"));
    }
}
