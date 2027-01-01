// [LAYER: INFRASTRUCTURE]
//! Persistent SQLite WAL Storage Engine with Read/Write Split Connection Pool
//! backing `ITenantStore`, `ICatalogStore`, `IPromotionStore`, `IOrderStore`,
//! `IInventoryStore`, and `ILedgerStore` with zero `CORE` or `DOMAIN` changes.

mod breakwater_cases;
pub mod breakwater_store;
pub mod core_stores;
pub mod group_commit;
pub mod inventory_sql;
pub mod inventory_store;
pub mod ledger_store;
pub mod order_store;
pub mod sharded;

use std::path::Path;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;

use parking_lot::{Mutex, MutexGuard};
use rusqlite::{Connection, OpenFlags};

use crate::domain::interfaces::CommerceError;

pub use breakwater_store::SqliteBreakwaterStore;
pub use core_stores::{SqliteCatalogStore, SqlitePromotionStore, SqliteTenantStore};
pub use group_commit::GroupCommitStats;
pub use inventory_store::SqliteInventoryStore;
pub use ledger_store::SqliteLedgerStore;
pub use order_store::SqliteOrderStore;
pub use sharded::SqlitePodCluster;

const WAL_READER_POOL_SIZE: usize = 4;

const SCHEMA_SQL: &str = r#"
CREATE TABLE IF NOT EXISTS meow96_tenants (
    tenant_id   TEXT PRIMARY KEY,
    slug        TEXT NOT NULL UNIQUE,
    tenant_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS meow96_tokens (
    token          TEXT PRIMARY KEY,
    principal_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS meow96_deployment_config (
    singleton_id INTEGER PRIMARY KEY CHECK (singleton_id = 1),
    config_json  TEXT NOT NULL,
    updated_at   TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS meow96_products (
    tenant_id    TEXT NOT NULL,
    product_id   TEXT NOT NULL,
    version      INTEGER NOT NULL,
    product_json TEXT NOT NULL,
    PRIMARY KEY (tenant_id, product_id)
);

CREATE TABLE IF NOT EXISTS meow96_promotions (
    tenant_id  TEXT NOT NULL,
    code       TEXT NOT NULL,
    promo_json TEXT NOT NULL,
    PRIMARY KEY (tenant_id, code)
);

CREATE TABLE IF NOT EXISTS meow96_promo_customer_uses (
    tenant_id    TEXT NOT NULL,
    code         TEXT NOT NULL,
    customer_key TEXT NOT NULL,
    used_count   INTEGER NOT NULL,
    PRIMARY KEY (tenant_id, code, customer_key)
);

CREATE TABLE IF NOT EXISTS meow96_orders (
    tenant_id         TEXT NOT NULL,
    order_id          TEXT NOT NULL,
    owner_scope       TEXT NOT NULL,
    idempotency_key   TEXT NOT NULL,
    payment_intent_id TEXT,
    version           INTEGER NOT NULL,
    created_at        TEXT NOT NULL,
    updated_at        TEXT NOT NULL,
    order_json        TEXT NOT NULL,
    PRIMARY KEY (tenant_id, order_id),
    UNIQUE (tenant_id, owner_scope, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_meow96_orders_owner
    ON meow96_orders (tenant_id, owner_scope, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_meow96_orders_tenant_created
    ON meow96_orders (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_meow96_orders_pi
    ON meow96_orders (tenant_id, payment_intent_id);

CREATE TABLE IF NOT EXISTS meow96_payment_intents (
    tenant_id   TEXT NOT NULL,
    intent_id   TEXT NOT NULL,
    intent_json TEXT NOT NULL,
    PRIMARY KEY (tenant_id, intent_id)
);

CREATE TABLE IF NOT EXISTS meow96_webhook_dedup (
    event_id   TEXT PRIMARY KEY,
    claimed_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_meow96_webhook_dedup_claimed
    ON meow96_webhook_dedup (claimed_at DESC);

CREATE TABLE IF NOT EXISTS meow96_stock_buckets (
    tenant_id       TEXT NOT NULL,
    product_id      TEXT NOT NULL,
    variant_id      TEXT NOT NULL,
    warehouse_id    TEXT NOT NULL,
    on_hand         INTEGER NOT NULL,
    reserved        INTEGER NOT NULL,
    committed_total INTEGER NOT NULL,
    version         INTEGER NOT NULL,
    updated_at      TEXT NOT NULL,
    PRIMARY KEY (tenant_id, product_id, variant_id, warehouse_id)
);

CREATE TABLE IF NOT EXISTS meow96_stock_holds (
    hold_id      TEXT PRIMARY KEY,
    fence_token  INTEGER NOT NULL,
    tenant_id    TEXT NOT NULL,
    owner_scope  TEXT NOT NULL,
    order_id     TEXT,
    product_id   TEXT NOT NULL,
    variant_id   TEXT NOT NULL,
    warehouse_id TEXT NOT NULL,
    quantity     INTEGER NOT NULL,
    status       TEXT NOT NULL,
    expires_at   TEXT NOT NULL,
    created_at   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_meow96_stock_holds_active
    ON meow96_stock_holds (status, expires_at);

CREATE TABLE IF NOT EXISTS meow96_inventory_movements (
    seq           INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id     TEXT NOT NULL,
    movement_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_meow96_inv_mov_tenant
    ON meow96_inventory_movements (tenant_id, seq DESC);

CREATE TABLE IF NOT EXISTS meow96_ledger_journals (
    tenant_id   TEXT NOT NULL,
    seq         INTEGER NOT NULL,
    entry_id    TEXT NOT NULL,
    entry_hash  TEXT NOT NULL,
    entry_json  TEXT NOT NULL,
    PRIMARY KEY (tenant_id, seq)
);

CREATE TABLE IF NOT EXISTS meow96_store_credits (
    tenant_id     TEXT NOT NULL,
    owner_scope   TEXT NOT NULL,
    currency      TEXT NOT NULL,
    balance_minor INTEGER NOT NULL,
    PRIMARY KEY (tenant_id, owner_scope, currency)
);

CREATE TABLE IF NOT EXISTS meow96_store_credit_entries (
    seq          INTEGER PRIMARY KEY AUTOINCREMENT,
    tenant_id    TEXT NOT NULL,
    entry_id     TEXT NOT NULL,
    owner_scope  TEXT NOT NULL,
    entry_json   TEXT NOT NULL,
    UNIQUE (tenant_id, entry_id)
);
CREATE INDEX IF NOT EXISTS idx_meow96_sc_entries_owner
    ON meow96_store_credit_entries (tenant_id, owner_scope, seq DESC);

CREATE TABLE IF NOT EXISTS meow96_breakwater_policy (
    singleton_id   INTEGER PRIMARY KEY CHECK (singleton_id = 1),
    policy_version INTEGER NOT NULL,
    policy_json    TEXT NOT NULL,
    updated_at     TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS meow96_breakwater_merchants (
    tenant_id        TEXT PRIMARY KEY,
    approval_version INTEGER NOT NULL,
    auth_json        TEXT NOT NULL,
    updated_at       TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS meow96_breakwater_reservations (
    operation_key      TEXT PRIMARY KEY,
    tenant_id          TEXT NOT NULL,
    linked_group_id    TEXT,
    provider_intent_id TEXT,
    status             TEXT NOT NULL,
    amount_minor       INTEGER NOT NULL,
    captured_minor     INTEGER NOT NULL,
    created_at         TEXT NOT NULL,
    reservation_json   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_meow96_bw_res_tenant
    ON meow96_breakwater_reservations (tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_meow96_bw_res_status
    ON meow96_breakwater_reservations (status);
CREATE INDEX IF NOT EXISTS idx_meow96_bw_res_intent
    ON meow96_breakwater_reservations (provider_intent_id);

CREATE TABLE IF NOT EXISTS meow96_breakwater_audit (
    seq         INTEGER PRIMARY KEY AUTOINCREMENT,
    audit_id    TEXT NOT NULL UNIQUE,
    occurred_at TEXT NOT NULL,
    audit_json  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS meow96_breakwater_alerts (
    seq         INTEGER PRIMARY KEY AUTOINCREMENT,
    alert_id    TEXT NOT NULL UNIQUE,
    occurred_at TEXT NOT NULL,
    alert_json  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS meow96_breakwater_attempts (
    seq            INTEGER PRIMARY KEY AUTOINCREMENT,
    attempt_id     TEXT NOT NULL UNIQUE,
    occurred_at_ms INTEGER NOT NULL,
    attempt_json   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_meow96_bw_attempts_time
    ON meow96_breakwater_attempts (occurred_at_ms DESC);

CREATE TABLE IF NOT EXISTS meow96_breakwater_webhook_log (
    event_id       TEXT PRIMARY KEY,
    received_at_ms INTEGER NOT NULL,
    record_json    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS meow96_breakwater_unmatched (
    record_id         TEXT PRIMARY KEY,
    provider_event_id TEXT NOT NULL UNIQUE,
    record_json       TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS meow96_breakwater_incidents (
    case_id            TEXT PRIMARY KEY,
    payment_intent_ref TEXT NOT NULL UNIQUE,
    tenant_id          TEXT NOT NULL,
    case_json          TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_meow96_bw_inc_tenant
    ON meow96_breakwater_incidents (tenant_id);
"#;

/// Shared, thread-safe SQLite WAL Read/Write split pool with Opportunistic Group-Commit
/// for persistent MEOW96 adapters.
#[derive(Clone)]
pub struct SqliteStoreHandle {
    writer: Arc<Mutex<Connection>>,
    group_commit: Arc<group_commit::GroupCommitCoordinator>,
    readers: Option<Arc<[Mutex<Connection>]>>,
    next_reader: Arc<AtomicUsize>,
}

impl SqliteStoreHandle {
    /// Opens or creates a persistent SQLite WAL database with 1 writer + 4 concurrent readers.
    pub fn open<P: AsRef<Path>>(path: P) -> Result<Self, CommerceError> {
        Self::open_with_reader_pool_size(path, WAL_READER_POOL_SIZE)
    }

    /// Opens or creates a persistent SQLite WAL database with configurable reader concurrency
    /// (scaled cleanly by `ResourceBudgetProfile` for constrained containers/micro-edge nodes).
    pub fn open_with_reader_pool_size<P: AsRef<Path>>(
        path: P,
        reader_pool_size: usize,
    ) -> Result<Self, CommerceError> {
        let p = path.as_ref();
        if let Some(parent) = p.parent() {
            if !parent.as_os_str().is_empty() {
                std::fs::create_dir_all(parent).map_err(|e| {
                    CommerceError::Internal(format!("sqlite mkdir '{}': {e}", parent.display()))
                })?;
            }
        }
        // Writer is already serialized by `parking_lot::Mutex`; disable redundant C SQLite mutex.
        let writer = Connection::open_with_flags(
            p,
            OpenFlags::SQLITE_OPEN_READ_WRITE
                | OpenFlags::SQLITE_OPEN_CREATE
                | OpenFlags::SQLITE_OPEN_NO_MUTEX,
        )
        .map_err(|e| CommerceError::Internal(format!("sqlite open '{}': {e}", p.display())))?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(p, std::fs::Permissions::from_mode(0o600));
        }
        Self::configure_writer(&writer)?;

        let pool_n = reader_pool_size.clamp(1, 8);
        let mut readers = Vec::with_capacity(pool_n);
        for _ in 0..pool_n {
            let ro = Connection::open_with_flags(
                p,
                OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
            )
            .map_err(|e| CommerceError::Internal(format!("sqlite open reader: {e}")))?;
            ro.execute_batch(
                "PRAGMA query_only = ON;
                 PRAGMA busy_timeout = 5000;
                 PRAGMA temp_store = MEMORY;
                 PRAGMA cache_size = -8192;
                 PRAGMA mmap_size = 67108864;",
            )
            .map_err(|e| CommerceError::Internal(format!("sqlite reader pragma: {e}")))?;
            readers.push(Mutex::new(ro));
        }

        Ok(Self {
            writer: Arc::new(Mutex::new(writer)),
            group_commit: Arc::new(group_commit::GroupCommitCoordinator::new()),
            readers: Some(Arc::from(readers.into_boxed_slice())),
            next_reader: Arc::new(AtomicUsize::new(0)),
        })
    }

    /// Opens an isolated in-memory SQLite database (single connection).
    pub fn open_in_memory() -> Result<Self, CommerceError> {
        let writer = Connection::open_in_memory()
            .map_err(|e| CommerceError::Internal(format!("sqlite open_in_memory: {e}")))?;
        Self::configure_writer(&writer)?;
        Ok(Self {
            writer: Arc::new(Mutex::new(writer)),
            group_commit: Arc::new(group_commit::GroupCommitCoordinator::new()),
            readers: None,
            next_reader: Arc::new(AtomicUsize::new(0)),
        })
    }

    fn configure_writer(conn: &Connection) -> Result<(), CommerceError> {
        conn.execute_batch(
            "PRAGMA journal_mode = WAL;
             PRAGMA synchronous = NORMAL;
             PRAGMA foreign_keys = ON;
             PRAGMA secure_delete = ON;
             PRAGMA temp_store = MEMORY;
             PRAGMA cache_size = -16384;
             PRAGMA mmap_size = 67108864;
             PRAGMA wal_autocheckpoint = 4096;
             PRAGMA journal_size_limit = 67108864;
             PRAGMA busy_timeout = 5000;",
        )
        .map_err(|e| CommerceError::Internal(format!("sqlite pragma setup failed: {e}")))?;
        conn.execute_batch(SCHEMA_SQL)
            .map_err(|e| CommerceError::Internal(format!("sqlite schema migration failed: {e}")))?;
        Ok(())
    }

    /// Executes a transactional SQLite write op through the Opportunistic Group-Commit WAL writer.
    pub(crate) fn exec_write<T, F>(&self, op: F) -> Result<T, CommerceError>
    where
        F: FnOnce(&Connection) -> Result<T, CommerceError> + Send + 'static,
        T: Send + 'static,
    {
        self.group_commit.execute(&self.writer, op)
    }

    /// Returns live Group-Commit batching telemetry (`batches_committed`, `ops_committed`, `max_batch_seen`).
    pub fn group_commit_stats(&self) -> GroupCommitStats {
        self.group_commit.stats()
    }

    /// Acquires the serialized writer connection for mutations and `BEGIN IMMEDIATE` transactions.
    pub(crate) fn lock_conn(&self) -> MutexGuard<'_, Connection> {
        self.writer.lock()
    }

    /// Acquires a round-robin read-only WAL connection so concurrent reads never block writes.
    pub(crate) fn lock_read(&self) -> MutexGuard<'_, Connection> {
        let Some(ref pool) = self.readers else {
            return self.writer.lock();
        };
        let idx = self.next_reader.fetch_add(1, Ordering::Relaxed) % pool.len();
        pool[idx].lock()
    }

    /// Returns the number of dedicated concurrent WAL reader connections active in this pool.
    pub fn reader_pool_size(&self) -> usize {
        self.readers.as_ref().map_or(0, |p| p.len())
    }
}

pub(crate) fn sqlite_err(ctx: &str, err: rusqlite::Error) -> CommerceError {
    CommerceError::Internal(format!("sqlite {ctx}: {err}"))
}

pub(crate) fn serde_err(ctx: &str, err: serde_json::Error) -> CommerceError {
    CommerceError::Internal(format!("sqlite json {ctx}: {err}"))
}
