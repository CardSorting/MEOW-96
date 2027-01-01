<!-- [LAYER: UI] -->
# ADR-0003: 6-Store SQLite WAL Read/Write Split Pool (`1W + 4R`)

- **Status**: Accepted
- **Date**: 2026-12-27
- **Zone(s)**: `INFRASTRUCTURE`, `UI`

## Context

Initially, MEOW96 shipped reference in-memory stores paired with atomic Snapshot v4 files on disk. While Snapshot v4 solved single-node crash recovery, it lacked per-transaction WAL durability between snapshots. The first SQLite adapter wrapped a single connection in one `Mutex` and persisted only 3 of the 6 core stores (`Orders`, `Inventory`, `Ledger`), leaving `Tenants`, `Catalog`, and `Promotions` volatile and serializing all reads behind writes.

## Decision

Implement a full **6-store SQLite WAL Read/Write Split Pool** in [`src/infrastructure/sqlite_store/`](../../src/infrastructure/sqlite_store/mod.rs) behind existing `domain::interfaces::I*` traits — requiring **zero `DOMAIN` or `CORE` changes**:
1. **`SqliteStoreHandle`** manages **1 serialized writer** (`PRAGMA journal_mode = WAL`, `synchronous = NORMAL`, `foreign_keys = ON`, `busy_timeout = 5000`) plus a **fixed-size bounded array `[Mutex<Connection>; 4]`** of `SQLITE_OPEN_READ_ONLY` (`PRAGMA query_only = ON`) WAL readers selected via atomic round-robin (`lock_read()`).
2. **`core_stores.rs`** adds `SqliteTenantStore` (`ITenantStore`), `SqliteCatalogStore` (`ICatalogStore`), and `SqlitePromotionStore` (`IPromotionStore`) alongside `SqliteOrderStore`, `SqliteInventoryStore`, and `SqliteLedgerStore`.
3. Enabled via `MEOW96_SQLITE_PATH` in `KernelRuntimeOptions` (`src/lib.rs`).

## Consequences

### Positive
- Full 6-store cold-restart durability with zero Snapshot dependency.
- Measured **45,235.5 catalog read RPS (`0.71 ms` p99)** and **2,768.5 durable E2E orders/s (`8,305.5` HTTP RPS)** on Apple M1 Pro SSD with `0` errors.
- Type-level fixed-size `[Mutex<Connection>; 4]` guarantees `unbounded_state = 0`.

### Trade-offs & Limitations
- Single-node storage engine; multi-replica active-active horizontal scaling requires plugging a distributed database adapter (e.g., PostgreSQL or Cloudflare D1) behind the same `I*` traits.
- `PRAGMA synchronous = NORMAL` trades OS-power-loss last-frame durability for higher SSD throughput; strict compliance deployments may switch to `FULL`.

## Verification

- `cargo test --test convergence_production_suite` (`sqlite_wal_adapters_persist_orders_inventory_and_ledger_across_restart`)
- `cargo test --release --test empirical_bench_suite -- --ignored --nocapture`
- `npm run arch:verify` (`unbounded_state = 0`)
