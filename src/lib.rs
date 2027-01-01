// [LAYER: CORE]
//! MEOW96 — Hyper-Distilled, Zenith-Hardened Multi-Tenant Commerce Kernel.
//! Composition root wiring 5-Zone Joyzoning (`PLUMBING` -> `DOMAIN` <- `INFRASTRUCTURE` -> `CORE` -> `UI`).

pub mod core;
pub mod domain;
pub mod infrastructure;
pub mod plumbing;
pub mod ui;

use std::collections::HashMap;
use std::sync::Arc;
use std::time::Instant;

use crate::core::{
    CheckoutAdmissionCoordinator, CommerceKernel, CommerceKernelDeps, DeploymentRuntimeContext,
    EndpointWorkCoordinator, ExtensionCoordinator, WorkloadIsolationEngine,
};
use crate::domain::breakwater::PaymentExecutionMode;
use crate::domain::checkout::CheckoutAdmissionConfig;
use crate::domain::interfaces::{
    CommerceError, DeploymentMode, IBreakwaterStore, ICatalogStore, IDurableSnapshotStore,
    IInventoryStore, ILedgerStore, IOpsStore, IOrderStore, IPaymentGateway, IPromotionStore,
    ITenantStore,
};
use crate::domain::payment::PaymentRail;
use crate::domain::resource_profile::{ResourceBudgetProfile, RuntimeCapabilitiesManifest};
use crate::infrastructure::{
    DoubleEntryLedgerStore, InMemoryBreakwaterStore, InMemoryCatalogStore, MeowJoyAuditor,
    OutboxDispatcherConfig, OutboxWebhookDispatcher, PartitionedInventoryStore,
    PartitionedOpsStore, PartitionedOrderStore, PartitionedPromotionStore,
    QuarantinedExtensionsStore, ShardedCartStore, SimulatedPaymentGateway, StripeSandboxConfig,
    StripeSandboxPaymentGateway, TenantRegistryStore,
};
#[cfg(feature = "sqlite-wal")]
use crate::infrastructure::{
    SqliteBreakwaterStore, SqliteCatalogStore, SqliteExtensionsStore, SqliteInventoryStore,
    SqliteLedgerStore, SqliteOrderStore, SqlitePodCluster, SqlitePromotionStore, SqliteStoreHandle,
    SqliteTenantStore,
};
use crate::plumbing::crypto::sha256_hex;
use crate::plumbing::sync::SlidingWindowRateLimiter;

/// Runtime adapter configuration for building a production or test `CommerceKernel`.
#[derive(Clone, Default)]
pub struct KernelRuntimeOptions {
    pub admission_cfg: CheckoutAdmissionConfig,
    pub snapshot_store: Option<Arc<dyn IDurableSnapshotStore>>,
    pub sqlite_path: Option<String>,
    /// Number of tenant-partitioned SQLite WAL pods (`0` or `1` = single DB; `2..=16` = sharded pods).
    pub sqlite_shards: usize,
    pub stripe_sandbox: Option<StripeSandboxConfig>,
    pub outbox_dispatcher: OutboxDispatcherConfig,
    /// When true (or when `stripe_sandbox` is configured), defaults payment execution to Live ($0 cap).
    pub breakwater_live_default: bool,
    /// Optional deployment topology lock (`MEOW96_DEPLOYMENT_MODE=single_tenant|multi_tenant`).
    pub deployment_mode: Option<DeploymentMode>,
    /// Optional one-time bootstrap secret (`MEOW96_SETUP_TOKEN`), hashed immediately via SHA-256.
    pub setup_token: Option<String>,
    /// Whether `MEOW96_INTERNAL_SECRET` is configured in the hosting environment (for preflight UI).
    pub internal_secret_configured: bool,
    /// Constrained-edge resource profile governing cache bounds, reader pools, and HTTP limits.
    pub resource_profile: ResourceBudgetProfile,
}

/// Composition bundle returning the wired `CommerceKernel` plus its `OutboxWebhookDispatcher`.
pub struct KernelBundle {
    pub kernel: CommerceKernel,
    pub outbox_dispatcher: OutboxWebhookDispatcher,
}

/// Builds a `< 1 ms` machine-readable capability & degradation manifest for `--headless-probe`.
pub fn runtime_capabilities_manifest(
    profile: ResourceBudgetProfile,
    started_at: Instant,
) -> RuntimeCapabilitiesManifest {
    let mut compile_features = Vec::new();
    let mut degraded_fallbacks = Vec::new();

    if cfg!(feature = "runtime-mt") {
        compile_features.push("runtime-mt".to_string());
    } else {
        degraded_fallbacks.push("single_thread_current_thread_tokio".to_string());
    }
    if cfg!(feature = "sqlite-wal") {
        compile_features.push("sqlite-wal".to_string());
    } else {
        degraded_fallbacks.push("in_memory_and_file_snapshot_only".to_string());
    }
    if cfg!(feature = "external-http") {
        compile_features.push("external-http".to_string());
    } else {
        degraded_fallbacks.push("external_stripe_and_webhook_egress_disabled".to_string());
    }
    if cfg!(feature = "governance-auditor") {
        compile_features.push("governance-auditor".to_string());
    } else {
        degraded_fallbacks.push("governance_auditor_offloaded".to_string());
    }

    RuntimeCapabilitiesManifest {
        service: "meow96".to_string(),
        version: env!("CARGO_PKG_VERSION").to_string(),
        profile,
        limits: profile.limits(),
        compile_features,
        degraded_fallbacks,
        probe_duration_us: started_at.elapsed().as_micros() as u64,
    }
}

/// Constructs a fully wired in-memory `CommerceKernel` with all partitioned infrastructure stores.
pub fn build_kernel(admission_cfg: CheckoutAdmissionConfig) -> CommerceKernel {
    build_kernel_with_snapshot_store(admission_cfg, None)
}

/// Constructs a `CommerceKernel` optionally attached to a crash-safe `IDurableSnapshotStore`.
pub fn build_kernel_with_snapshot_store(
    admission_cfg: CheckoutAdmissionConfig,
    snapshot_store: Option<Arc<dyn IDurableSnapshotStore>>,
) -> CommerceKernel {
    build_kernel_with_options(KernelRuntimeOptions {
        admission_cfg,
        snapshot_store,
        ..Default::default()
    })
    .expect("in-memory kernel construction cannot fail")
    .kernel
}

struct StorageAdapters {
    tenants: Arc<dyn ITenantStore>,
    catalog: Arc<dyn ICatalogStore>,
    promotions: Arc<dyn IPromotionStore>,
    inventory: Arc<dyn IInventoryStore>,
    orders: Arc<dyn IOrderStore>,
    ledger: Arc<dyn ILedgerStore>,
    breakwater: Arc<dyn IBreakwaterStore>,
}

fn build_storage_adapters(
    sqlite_path: Option<&str>,
    sqlite_shards: usize,
    reader_pool_size: usize,
) -> Result<StorageAdapters, CommerceError> {
    if let Some(db_path) = sqlite_path {
        #[cfg(feature = "sqlite-wal")]
        {
            if sqlite_shards > 1 {
                let cluster = SqlitePodCluster::open(db_path, sqlite_shards, reader_pool_size)?;
                let control = cluster.control_handle();
                return Ok(StorageAdapters {
                    tenants: Arc::new(SqliteTenantStore::new(control.clone())),
                    catalog: Arc::new(cluster.catalog_store()),
                    promotions: Arc::new(cluster.promotion_store()),
                    inventory: Arc::new(cluster.inventory_store()),
                    orders: Arc::new(cluster.order_store()),
                    ledger: Arc::new(cluster.ledger_store()),
                    breakwater: Arc::new(SqliteBreakwaterStore::new(control)),
                });
            }
            let handle = SqliteStoreHandle::open_with_reader_pool_size(db_path, reader_pool_size)?;
            return Ok(StorageAdapters {
                tenants: Arc::new(SqliteTenantStore::new(handle.clone())),
                catalog: Arc::new(SqliteCatalogStore::new(handle.clone())),
                promotions: Arc::new(SqlitePromotionStore::new(handle.clone())),
                inventory: Arc::new(SqliteInventoryStore::new(handle.clone())),
                orders: Arc::new(SqliteOrderStore::new(handle.clone())),
                ledger: Arc::new(SqliteLedgerStore::new(handle.clone())),
                breakwater: Arc::new(SqliteBreakwaterStore::new(handle)),
            });
        }
        #[cfg(not(feature = "sqlite-wal"))]
        {
            let _ = (db_path, sqlite_shards, reader_pool_size);
            return Err(CommerceError::Internal(
                "SQLITE_FEATURE_DISABLED: rebuild MEOW96 with --features sqlite-wal (or constrained/full) to enable MEOW96_SQLITE_PATH".to_string(),
            ));
        }
    }
    let _ = (sqlite_shards, reader_pool_size);
    Ok(StorageAdapters {
        tenants: Arc::new(TenantRegistryStore::new()),
        catalog: Arc::new(InMemoryCatalogStore::new()),
        promotions: Arc::new(PartitionedPromotionStore::new()),
        inventory: Arc::new(PartitionedInventoryStore::new()),
        orders: Arc::new(PartitionedOrderStore::new()),
        ledger: Arc::new(DoubleEntryLedgerStore::new()),
        breakwater: Arc::new(InMemoryBreakwaterStore::new()),
    })
}

/// Constructs a `CommerceKernel` with pluggable SQLite WAL persistence, live Stripe sandbox
/// gateway, and an async `OutboxWebhookDispatcher` sharing the same `ITenantStore` + `IOpsStore`.
pub fn build_kernel_with_options(
    opts: KernelRuntimeOptions,
) -> Result<KernelBundle, CommerceError> {
    let limits = opts.resource_profile.limits();
    let ops: Arc<dyn IOpsStore> = Arc::new(PartitionedOpsStore::new());
    let storage = build_storage_adapters(
        opts.sqlite_path.as_deref(),
        opts.sqlite_shards,
        limits.sqlite_reader_pool_size,
    )?;

    let mut gateways: HashMap<PaymentRail, Arc<dyn IPaymentGateway>> = HashMap::new();
    for rail in [
        PaymentRail::Stripe,
        PaymentRail::Crypto,
        PaymentRail::StoreCredit,
        PaymentRail::FreeOrder,
    ] {
        gateways.insert(rail, Arc::new(SimulatedPaymentGateway::new(rail)));
    }
    let stripe_external_configured = opts.stripe_sandbox.is_some();
    let default_execution_mode = if opts.breakwater_live_default || stripe_external_configured {
        PaymentExecutionMode::Live
    } else {
        PaymentExecutionMode::TestSandbox
    };
    if let Some(stripe_cfg) = opts.stripe_sandbox {
        let live_stripe = StripeSandboxPaymentGateway::new(stripe_cfg)?;
        gateways.insert(PaymentRail::Stripe, Arc::new(live_stripe));
    }

    let deployment_ctx = DeploymentRuntimeContext {
        env_mode_override: opts.deployment_mode,
        setup_token_sha256: opts
            .setup_token
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|t| sha256_hex(t.as_bytes())),
        sqlite_durable: opts
            .sqlite_path
            .as_deref()
            .is_some_and(|p| !p.trim().is_empty()),
        internal_secret_configured: opts.internal_secret_configured,
        stripe_external_configured,
    };

    let outbox_dispatcher =
        OutboxWebhookDispatcher::new(storage.tenants.clone(), ops.clone(), opts.outbox_dispatcher)?;

    let kernel = CommerceKernel::new(CommerceKernelDeps {
        tenants: storage.tenants,
        catalog: storage.catalog,
        inventory: storage.inventory,
        carts: Arc::new(ShardedCartStore::with_max_carts_per_shard(
            limits.max_carts_per_shard,
        )),
        promotions: storage.promotions,
        orders: storage.orders,
        ledger: storage.ledger,
        ops,
        breakwater: storage.breakwater,
        default_execution_mode,
        deployment_ctx,
        gateways,
        admission: CheckoutAdmissionCoordinator::new(opts.admission_cfg),
        isolation: WorkloadIsolationEngine::new(),
        work_coordinator: EndpointWorkCoordinator::new(),
        rate_limiter: Arc::new(SlidingWindowRateLimiter::with_max_keys(
            limits.max_rate_limit_keys,
        )),
        governance: Arc::new(MeowJoyAuditor::new()),
        snapshot_store: opts.snapshot_store,
    });

    Ok(KernelBundle {
        kernel,
        outbox_dispatcher,
    })
}

/// Constructs an isolated `ExtensionCoordinator` for quarantined creator extensions
/// (micro-apps/games, Linktree NFC, paid DMs, music streaming), completely decoupled from
/// `CommerceKernel` locks, bulkheads, and persistence pools.
pub fn build_extension_coordinator() -> ExtensionCoordinator {
    ExtensionCoordinator::new(Arc::new(QuarantinedExtensionsStore::new()))
}

/// Constructs an isolated `ExtensionCoordinator` backed by a physically separate SQLite WAL
/// file when `sqlite_path` is provided (zero lock/table sharing with `CommerceKernel`).
pub fn build_extension_coordinator_with_sqlite(
    sqlite_path: Option<&str>,
) -> Result<ExtensionCoordinator, CommerceError> {
    if let Some(path) = sqlite_path.map(str::trim).filter(|p| !p.is_empty()) {
        #[cfg(feature = "sqlite-wal")]
        {
            let store = SqliteExtensionsStore::open(path)?;
            return Ok(ExtensionCoordinator::new(Arc::new(store)));
        }
        #[cfg(not(feature = "sqlite-wal"))]
        {
            let _ = path;
            return Err(CommerceError::Internal(
                "SQLITE_FEATURE_DISABLED: rebuild MEOW96 with --features sqlite-wal to persist extensions in SQLite".to_string(),
            ));
        }
    }
    Ok(build_extension_coordinator())
}
