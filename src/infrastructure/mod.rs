// [LAYER: INFRASTRUCTURE]
//! Partitioned Infrastructure Adapters implementing `domain::interfaces::I*` traits.

pub mod breakwater_store;
mod breakwater_store_ops;
pub mod cart_store;
pub mod catalog_store;
pub mod extensions;
pub mod governance_auditor;
pub mod inventory_store;
pub mod ledger_store;
pub mod ops_store;
pub mod order_store;
pub mod outbox_dispatcher;
pub mod payment_gateway;
pub mod promotion_store;
pub mod snapshot_store;
#[cfg(feature = "sqlite-wal")]
pub mod sqlite_store;
pub mod stripe_sandbox;
pub mod tenant_store;

pub use breakwater_store::InMemoryBreakwaterStore;
pub use cart_store::ShardedCartStore;
pub use catalog_store::InMemoryCatalogStore;
pub use extensions::QuarantinedExtensionsStore;
#[cfg(feature = "sqlite-wal")]
pub use extensions::SqliteExtensionsStore;
pub use governance_auditor::MeowJoyAuditor;
pub use inventory_store::PartitionedInventoryStore;
pub use ledger_store::DoubleEntryLedgerStore;
pub use ops_store::PartitionedOpsStore;
pub use order_store::PartitionedOrderStore;
pub use outbox_dispatcher::{
    is_forbidden_ssrf_ip, DispatchCycleReport, OutboxDispatcherConfig, OutboxWebhookDispatcher,
};
pub use payment_gateway::{PaymentGatewayRegistry, SimulatedPaymentGateway};
pub use promotion_store::PartitionedPromotionStore;
pub use snapshot_store::FileSnapshotStore;
#[cfg(feature = "sqlite-wal")]
pub use sqlite_store::{
    GroupCommitStats, SqliteBreakwaterStore, SqliteCatalogStore, SqliteInventoryStore,
    SqliteLedgerStore, SqliteOrderStore, SqlitePodCluster, SqlitePromotionStore, SqliteStoreHandle,
    SqliteTenantStore,
};
pub use stripe_sandbox::{StripeSandboxConfig, StripeSandboxPaymentGateway};
pub use tenant_store::TenantRegistryStore;
