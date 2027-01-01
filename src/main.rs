// [LAYER: UI]
//! MEOW96 Multi-Tenant Commerce Kernel Server & Verification Demo CLI.

use std::time::Instant;

use chrono::Utc;
use meow96::{
    build_kernel,
    core::{AddCartItemInput, CheckoutInput, CreateTenantInput},
    domain::{
        catalog::{Product, ProductVariant},
        checkout::CheckoutAdmissionConfig,
        inventory::SkuKey,
        money::{CurrencyCode, TaxClass},
        payment::PaymentRail,
        resource_profile::ResourceBudgetProfile,
        tenant::{Principal, TenantRole},
    },
};

fn default_resource_profile() -> ResourceBudgetProfile {
    if cfg!(all(feature = "runtime-mt", feature = "governance-auditor")) {
        ResourceBudgetProfile::Desktop
    } else if cfg!(feature = "sqlite-wal") {
        ResourceBudgetProfile::Constrained
    } else {
        ResourceBudgetProfile::MicroEdge
    }
}

fn parse_resource_profile(
    args: &[String],
) -> Result<ResourceBudgetProfile, Box<dyn std::error::Error>> {
    let mut i = 1;
    while i < args.len() {
        if args[i] == "--resource-profile" {
            let val = args
                .get(i + 1)
                .ok_or("--resource-profile requires desktop | constrained | micro-edge")?;
            return Ok(ResourceBudgetProfile::parse_str(val)?);
        }
        if let Some(val) = args[i].strip_prefix("--resource-profile=") {
            return Ok(ResourceBudgetProfile::parse_str(val)?);
        }
        i += 1;
    }
    if let Ok(raw) = std::env::var("MEOW96_RESOURCE_PROFILE") {
        if !raw.trim().is_empty() {
            return Ok(ResourceBudgetProfile::parse_str(&raw)?);
        }
    }
    Ok(default_resource_profile())
}

fn maybe_restore_snapshot(
    kernel: &meow96::core::CommerceKernel,
) -> Result<(), Box<dyn std::error::Error>> {
    let Ok(snap_path) = std::env::var("MEOW96_SNAPSHOT_PATH") else {
        return Ok(());
    };
    let trimmed = snap_path.trim();
    if trimmed.is_empty() {
        return Ok(());
    }
    let store = meow96::infrastructure::FileSnapshotStore::new(trimmed);
    if let Some(rep) = kernel.load_snapshot_from(&store)? {
        println!(
            "MEOW96 restored snapshot v{} ({} tenants, {} orders, {} stock buckets, {} journals)",
            rep.schema_version,
            rep.tenants_restored,
            rep.orders_restored,
            rep.stock_buckets_restored,
            rep.journal_entries_restored
        );
    }
    Ok(())
}

fn validate_live_serve_safety(
    bind: &str,
    sqlite_path: Option<&str>,
    stripe_cfg: Option<&meow96::infrastructure::StripeSandboxConfig>,
    test_checkout_only: bool,
) -> Result<(), Box<dyn std::error::Error>> {
    let has_live_stripe_key =
        stripe_cfg.is_some_and(|c| c.secret_key.trim().starts_with("sk_live_"));
    if !has_live_stripe_key {
        return Ok(());
    }
    if test_checkout_only {
        return Err(
            "FATAL: MEOW96_TEST_CHECKOUT_ONLY=1 is forbidden when a live Stripe key (sk_live_*) is loaded"
                .into(),
        );
    }
    if sqlite_path.is_none_or(|p| p.trim().is_empty()) {
        return Err(
            "FATAL: MEOW96_SQLITE_PATH is mandatory when a live Stripe key (sk_live_*) is loaded so Breakwater exposure reservations survive restarts"
                .into(),
        );
    }
    let is_loopback = bind.starts_with("127.0.0.1:")
        || bind.starts_with("localhost:")
        || bind.starts_with("[::1]:");
    let has_internal_secret = std::env::var("MEOW96_INTERNAL_SECRET")
        .ok()
        .is_some_and(|s| s.trim().len() >= 16);
    if !is_loopback && !has_internal_secret {
        return Err(
            "FATAL: MEOW96_INTERNAL_SECRET (>= 16 chars) is mandatory when binding non-loopback with a live Stripe key"
                .into(),
        );
    }
    Ok(())
}

fn parse_deployment_mode_env(
) -> Result<Option<meow96::domain::tenant::DeploymentMode>, Box<dyn std::error::Error>> {
    match std::env::var("MEOW96_DEPLOYMENT_MODE") {
        Ok(raw) if !raw.trim().is_empty() => Ok(Some(
            meow96::domain::tenant::DeploymentMode::parse_env(&raw)?,
        )),
        _ => Ok(None),
    }
}

fn print_startup_setup_banner(bind: &str, kernel: &meow96::core::CommerceKernel) {
    let status = kernel.setup_status();
    if status.installed {
        println!(
            "MEOW96 Deployment: mode={} installed=true site='{}' primary_store='{}' tenants={} (live_budget_minor={})",
            status.mode.as_str(),
            status.site_name,
            status.primary_store_slug.as_deref().unwrap_or("none"),
            status.tenant_count,
            status.live_payments_default_budget_minor
        );
    } else {
        println!(
            "MEOW96 First-Run Setup Ready (WordPress-style 5-minute installer): open /setup or GET http://{bind}/api/v1/setup/status"
        );
        println!(
            "  mode={} (env_locked={}) | setup_token_required={} | live_payments_default=$0",
            status.mode.as_str(),
            status.mode_locked_by_env,
            status.setup_token_required
        );
    }
}

fn parse_sqlite_shards_env() -> usize {
    std::env::var("MEOW96_SQLITE_SHARDS")
        .ok()
        .and_then(|v| v.trim().parse::<usize>().ok())
        .unwrap_or(1)
        .clamp(1, 16)
}

async fn run_serve(
    args: &[String],
    resource_profile: ResourceBudgetProfile,
) -> Result<(), Box<dyn std::error::Error>> {
    let mut bind = std::env::var("MEOW96_BIND").unwrap_or_else(|_| "127.0.0.1:8080".to_string());
    let mut i = 2;
    while i < args.len() {
        if args[i] == "--bind" {
            i += 1;
            bind = args.get(i).ok_or("--bind requires host:port")?.clone();
        } else if args[i] == "--resource-profile" {
            i += 1;
        }
        i += 1;
    }
    let profile_limits = resource_profile.limits();
    let snap_store: Option<std::sync::Arc<dyn meow96::domain::interfaces::IDurableSnapshotStore>> =
        std::env::var("MEOW96_SNAPSHOT_PATH")
            .ok()
            .map(|p| p.trim().to_string())
            .filter(|p| !p.is_empty())
            .map(|p| {
                std::sync::Arc::new(meow96::infrastructure::FileSnapshotStore::new(p))
                    as std::sync::Arc<dyn meow96::domain::interfaces::IDurableSnapshotStore>
            });
    let sqlite_path = std::env::var("MEOW96_SQLITE_PATH")
        .ok()
        .map(|p| p.trim().to_string())
        .filter(|p| !p.is_empty());
    let sqlite_shards = parse_sqlite_shards_env();
    let stripe_sandbox = meow96::infrastructure::StripeSandboxConfig::from_env();
    let test_checkout_only =
        std::env::var("MEOW96_TEST_CHECKOUT_ONLY").ok().as_deref() == Some("1");
    let deployment_mode = parse_deployment_mode_env()?;
    let setup_token = std::env::var("MEOW96_SETUP_TOKEN")
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let internal_secret_configured = std::env::var("MEOW96_INTERNAL_SECRET")
        .ok()
        .is_some_and(|s| s.trim().len() >= 16);
    validate_live_serve_safety(
        &bind,
        sqlite_path.as_deref(),
        stripe_sandbox.as_ref(),
        test_checkout_only,
    )?;
    let bundle = meow96::build_kernel_with_options(meow96::KernelRuntimeOptions {
        admission_cfg: CheckoutAdmissionConfig::default(),
        snapshot_store: snap_store,
        sqlite_path: sqlite_path.clone(),
        sqlite_shards,
        stripe_sandbox: stripe_sandbox.clone(),
        outbox_dispatcher: Default::default(),
        breakwater_live_default: !test_checkout_only,
        deployment_mode,
        setup_token,
        internal_secret_configured,
        resource_profile,
    })?;
    let kernel = bundle.kernel;
    maybe_restore_snapshot(&kernel)?;
    print_startup_setup_banner(&bind, &kernel);
    let (shutdown_tx, shutdown_rx) = tokio::sync::watch::channel(false);
    let outbox_interval_ms = std::env::var("MEOW96_OUTBOX_POLL_MS")
        .ok()
        .and_then(|v| v.parse::<u64>().ok())
        .unwrap_or(profile_limits.outbox_poll_ms)
        .clamp(250, 60_000);
    let sweep_interval_ms = std::env::var("MEOW96_SWEEP_INTERVAL_MS")
        .ok()
        .and_then(|v| v.parse::<u64>().ok())
        .unwrap_or(profile_limits.sweep_interval_ms)
        .clamp(1_000, 300_000);
    let _outbox_task = bundle.outbox_dispatcher.spawn_background(
        std::time::Duration::from_millis(outbox_interval_ms),
        shutdown_rx,
    );
    let sweeper_kernel = kernel.clone();
    let mut sweep_shutdown = shutdown_tx.subscribe();
    let _sweeper_task = tokio::spawn(async move {
        let mut ticker = tokio::time::interval(std::time::Duration::from_millis(sweep_interval_ms));
        ticker.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
        loop {
            tokio::select! {
                _ = ticker.tick() => {
                    let _ = sweeper_kernel.run_maintenance_sweep(3_600, 86_400);
                }
                _ = sweep_shutdown.changed() => {
                    if *sweep_shutdown.borrow() {
                        break;
                    }
                }
            }
        }
    });
    let shutdown_kernel = kernel.clone();
    let ext_sqlite_path = std::env::var("MEOW96_EXTENSIONS_SQLITE_PATH")
        .ok()
        .map(|p| p.trim().to_string())
        .filter(|p| !p.is_empty())
        .or_else(|| {
            sqlite_path
                .as_ref()
                .map(|p| format!("{p}.extensions.sqlite"))
        });
    let extensions = meow96::build_extension_coordinator_with_sqlite(ext_sqlite_path.as_deref())?;
    let app = meow96::ui::build_router_with_profile(kernel, extensions, resource_profile);
    let listener = tokio::net::TcpListener::bind(&bind).await?;
    println!(
        "MEOW96 Commerce Kernel listening on http://{bind} (profile={}, sqlite={}, extensions_sqlite={}, stripe_live={}, outbox_poll={}ms, sweep={}ms)",
        resource_profile.as_str(),
        sqlite_path.as_deref().unwrap_or("in-memory"),
        ext_sqlite_path.as_deref().unwrap_or("in-memory"),
        stripe_sandbox.is_some(),
        outbox_interval_ms,
        sweep_interval_ms
    );
    axum::serve(listener, app)
        .with_graceful_shutdown(async move {
            let _ = tokio::signal::ctrl_c().await;
            let _ = shutdown_tx.send(true);
            if let Ok((env, true)) = shutdown_kernel.persist_configured_snapshot() {
                println!(
                    "MEOW96 flushed shutdown snapshot v{} (sha256={})",
                    env.schema_version, env.sha256_checksum
                );
            }
        })
        .await?;
    Ok(())
}

fn build_tokio_runtime(
    profile: ResourceBudgetProfile,
) -> Result<tokio::runtime::Runtime, std::io::Error> {
    #[cfg(feature = "runtime-mt")]
    {
        if profile != ResourceBudgetProfile::MicroEdge {
            return tokio::runtime::Builder::new_multi_thread()
                .enable_all()
                .build();
        }
    }
    let _ = profile;
    tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let started_at = Instant::now();
    let args: Vec<String> = std::env::args().collect();
    let resource_profile = parse_resource_profile(&args)?;

    // Fast-path `< 1 ms` headless probe BEFORE constructing any Tokio runtime or thread pool.
    if args
        .iter()
        .skip(1)
        .any(|a| a == "--headless-probe" || a == "headless-probe")
    {
        let manifest = meow96::runtime_capabilities_manifest(resource_profile, started_at);
        println!("{}", serde_json::to_string(&manifest)?);
        return Ok(());
    }

    let rt = build_tokio_runtime(resource_profile)?;
    rt.block_on(async_main(args, resource_profile))
}

async fn async_main(
    args: Vec<String>,
    resource_profile: ResourceBudgetProfile,
) -> Result<(), Box<dyn std::error::Error>> {
    match args.get(1).map(String::as_str) {
        Some("serve") => return run_serve(&args, resource_profile).await,
        Some("doctor") => {
            let target = args.get(2).map(String::as_str).unwrap_or(".");
            let kernel = build_kernel(CheckoutAdmissionConfig::default());
            let rep = kernel.governance_doctor(target)?;
            println!("{}", serde_json::to_string_pretty(&rep)?);
            return Ok(());
        }
        Some("audit") => {
            let target = args.get(2).map(String::as_str).unwrap_or(".");
            let kernel = build_kernel(CheckoutAdmissionConfig::default());
            let rep = kernel.governance_audit(target)?;
            println!("{}", serde_json::to_string_pretty(&rep)?);
            return Ok(());
        }
        Some("trust-scan") => {
            let target = args.get(2).map(String::as_str).unwrap_or(".");
            let kernel = build_kernel(CheckoutAdmissionConfig::default());
            let rep = kernel.governance_trust_scan(target)?;
            println!("{}", serde_json::to_string_pretty(&rep)?);
            return Ok(());
        }
        Some("docs-check") => {
            let target = args.get(2).map(String::as_str).unwrap_or(".");
            let kernel = build_kernel(CheckoutAdmissionConfig::default());
            let rep = kernel.governance_docs_check(target)?;
            println!("{}", serde_json::to_string_pretty(&rep)?);
            return Ok(());
        }
        Some("setup-check") => {
            let sqlite_path = std::env::var("MEOW96_SQLITE_PATH")
                .ok()
                .map(|p| p.trim().to_string())
                .filter(|p| !p.is_empty());
            let deployment_mode = parse_deployment_mode_env()?;
            let setup_token = std::env::var("MEOW96_SETUP_TOKEN")
                .ok()
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty());
            let internal_secret_configured = std::env::var("MEOW96_INTERNAL_SECRET")
                .ok()
                .is_some_and(|s| s.trim().len() >= 16);
            let test_checkout_only =
                std::env::var("MEOW96_TEST_CHECKOUT_ONLY").ok().as_deref() == Some("1");
            let sqlite_shards = parse_sqlite_shards_env();
            let stripe_sandbox = meow96::infrastructure::StripeSandboxConfig::from_env();
            let bundle = meow96::build_kernel_with_options(meow96::KernelRuntimeOptions {
                sqlite_path,
                sqlite_shards,
                stripe_sandbox,
                breakwater_live_default: !test_checkout_only,
                deployment_mode,
                setup_token,
                internal_secret_configured,
                resource_profile,
                ..Default::default()
            })?;
            println!(
                "{}",
                serde_json::to_string_pretty(&bundle.kernel.setup_status())?
            );
            return Ok(());
        }
        Some("blueprints") => {
            let kernel = build_kernel(CheckoutAdmissionConfig::default());
            println!(
                "{}",
                serde_json::to_string_pretty(&kernel.list_blueprints())?
            );
            return Ok(());
        }
        Some("portability-manifest") => {
            let sqlite_path = std::env::var("MEOW96_SQLITE_PATH")
                .ok()
                .map(|p| p.trim().to_string())
                .filter(|p| !p.is_empty());
            let sqlite_shards = parse_sqlite_shards_env();
            let deployment_mode = parse_deployment_mode_env()?;
            let bundle = meow96::build_kernel_with_options(meow96::KernelRuntimeOptions {
                sqlite_path,
                sqlite_shards,
                deployment_mode,
                resource_profile,
                ..Default::default()
            })?;
            println!(
                "{}",
                serde_json::to_string_pretty(&bundle.kernel.portability_manifest())?
            );
            return Ok(());
        }
        _ => {}
    }

    // Default interactive verification demo
    let kernel = build_kernel(CheckoutAdmissionConfig::default());
    let now = Utc::now();
    kernel.create_tenant(CreateTenantInput {
        tenant_id: "ten_demo".to_string(),
        slug: "demo-store".to_string(),
        display_name: "MEOW96 Flagship Store".to_string(),
        default_currency: "USD".to_string(),
        default_tax_bps: 825,
        tax_rules: Vec::new(),
        shipping_taxable: false,
        platform_fee_bps: 250,
        webhook_secret: Some("whsec_demo".to_string()),
        quota: None,
    })?;
    let owner = Principal {
        tenant_id: "ten_demo".to_string(),
        user_id: "owner_1".to_string(),
        email: Some("owner@meow96.local".to_string()),
        role: TenantRole::TenantOwner,
        segment: None,
    };
    kernel.upsert_product(
        &owner,
        Product {
            product_id: "prod_jacket".to_string(),
            tenant_id: "ten_demo".to_string(),
            sku: "JKT-BASE".to_string(),
            title: "Zenith Technical Shell".to_string(),
            description: "Multi-tenant flagship apparel".to_string(),
            currency: CurrencyCode::usd(),
            base_price_minor: 14_900,
            tax_class: TaxClass::Standard,
            is_digital: false,
            track_inventory: true,
            active: true,
            variants: vec![ProductVariant {
                variant_id: "var_L".to_string(),
                sku: "JKT-L".to_string(),
                label: "Large".to_string(),
                price_minor: 14_900,
                min_qty: 1,
                max_qty: Some(5),
                retired: false,
                version: 1,
            }],
            price_books: Vec::new(),
            version: 1,
            updated_at: now,
        },
    )?;
    kernel.set_stock(
        &owner,
        SkuKey::new(
            "ten_demo",
            "prod_jacket",
            Some("var_L".to_string()),
            "wh_primary",
        ),
        10,
    )?;

    kernel.add_cart_item(
        "ten_demo",
        "user:cust_1",
        false,
        None,
        AddCartItemInput {
            product_id: "prod_jacket".to_string(),
            variant_id: Some("var_L".to_string()),
            quantity: 2,
            storefront_id: "web".to_string(),
            market: "US".to_string(),
            currency: Some("USD".to_string()),
            expected_version: None,
        },
    )?;
    let outcome = kernel
        .checkout(
            "ten_demo",
            "user:cust_1",
            Some("cust_1".to_string()),
            None,
            CheckoutInput {
                idempotency_key: "demo_chk_1".to_string(),
                warehouse_id: "wh_primary".to_string(),
                storefront_id: "web".to_string(),
                market: "US".to_string(),
                customer_email: Some("buyer@meow96.local".to_string()),
                promo_codes: Vec::new(),
                shipping_minor: 500,
                shipping_address: None,
                payment_rail: PaymentRail::Stripe,
                payment_intent_id: None,
                simulate_payment_timeout: false,
                sales_channel: Default::default(),
            },
        )
        .await?;
    let conservation = kernel.verify_inventory_conservation();
    let ledger_rep = kernel.verify_ledger_chain(&owner, "ten_demo")?;
    println!(
        "MEOW96 DEMO OK: order={} total={}c conservation_healthy={} ledger_valid={}",
        outcome.order.order_id, outcome.order.total_minor, conservation.healthy, ledger_rep.valid
    );
    Ok(())
}
