<!-- [LAYER: UI] -->
# PM-001: Single-Mutex SQLite Serialization & Volatile Core Stores

- **Status**: Resolved
- **Date**: 2026-12-27
- **Linked ADR / Playbook**: [ADR-0003](../adr/0003-sqlite-wal-rw-split-pool-and-persistence.md) · [PB-003](../playbooks/PB-003-sqlite-wal-recovery-and-outbox-ssrf-triage.md)

## Summary

The initial SQLite adapter wrapped a single `rusqlite::Connection` inside one `Mutex` and persisted only 3 of 6 core stores (`Orders`, `Inventory`, `Ledger`). Under concurrent load, every storefront read stalled behind write transactions, and tenants/catalog/promotions remained volatile across restarts.

## Root Cause

1. Single-connection locking discarded SQLite WAL's concurrent-reader capability.
2. `build_kernel_with_options` still instantiated in-memory `TenantRegistryStore`, `InMemoryCatalogStore`, and `PartitionedPromotionStore` even when `MEOW96_SQLITE_PATH` was set.
3. An intermediate `Arc<Vec<Mutex<Connection>>>` draft triggered `MEOW-JOY`'s unbounded collection check (`StateCacheBloat`).

## Remediation

- Upgraded [`SqliteStoreHandle`](../../src/infrastructure/sqlite_store/mod.rs) to 1 serialized writer + a fixed-size `[Mutex<Connection>; 4]` pool of `SQLITE_OPEN_READ_ONLY` (`PRAGMA query_only = ON`) WAL readers.
- Added [`core_stores.rs`](../../src/infrastructure/sqlite_store/core_stores.rs) implementing `SqliteTenantStore`, `SqliteCatalogStore`, and `SqlitePromotionStore`.
- Wired all 6 persistent stores cleanly via `build_storage_adapters` in [`src/lib.rs`](../../src/lib.rs).

## Verification & Regression Guard

- `cargo test --test convergence_production_suite` verifies cold-restart durability across all 6 stores and `reader_pool_size() == 4`.
- `npm run arch:verify` confirms `unbounded_state = 0`.
- `empirical_bench_suite` confirms **`45,235.5` catalog read RPS (`0.71 ms` p99)** and **`2,768.5` durable orders/s**.
