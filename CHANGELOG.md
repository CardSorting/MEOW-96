<!-- [LAYER: UI] -->
# Changelog

All notable public releases and capabilities of **MEOW96** are documented here.

## [1.15.0] - 2026-12-30

### Constrained-Edge Packaging, SQLite WAL Group-Commit & Multi-Tenant WAL Pods
- **Multi-Tier Constrained Rust Builds & `< 1 ms` Cold Probe**: Added `full`, `constrained`, `micro-edge`, `runtime-mt`, `sqlite-wal`, `external-http`, and `governance-auditor` Cargo features plus `[profile.release-edge]` (`opt-level = "z"`, fat LTO, `panic = "abort"`, strip) and [`Dockerfile.micro`](Dockerfile.micro). Release binary sizes compile to **`14.3 MiB`** (`full`), **`4.55 MiB`** (`constrained`), and **`2.42 MiB`** (`micro-edge`) with synchronous `--headless-probe` telemetry in `115–476 µs` prior to runtime init and `ResourceBudgetProfile` (`desktop | constrained | micro-edge`).
- **SQLite WAL Opportunistic Group-Commit & Multi-Tenant WAL Pods**: Added leader-follower WAL Group-Commit (`src/infrastructure/sqlite_store/group_commit.rs`) with per-op `SAVEPOINT` ACID isolation, raising single-DB SQLite WAL checkout throughput to **`4,332.5` orders/s** at `C=16` (`0` errors). Added tenant-partitioned `SqlitePodCluster` (`src/infrastructure/sqlite_store/sharded.rs`, `MEOW96_SQLITE_SHARDS=2..16`), reaching **`5,341.5` orders/s** (`16,024.5` HTTP RPS) across 4 pods.
- **Zero-Allocation Hot Paths & Concurrency Hardening**: Added Slicing-by-8 CRC32 (`src/plumbing/crc32.rs`), 3-byte `Copy` `CurrencyCode`, stack-allocated Hamilton & tax/refund/journal verifiers, 16-shard cache-padded `AtomicU64`-bitmask `SlidingWindowRateLimiter`, zero-syscall 128-bit `fast_prefixed_id` for internal IDs, and connect-time IP-literal SSRF defense-in-depth in `outbox_dispatcher.rs` and `webhooks.rs`.
- **Cloudflare Edge PoP Cache API, D1 Indexes `0007` & URL-Smuggling Defense**: Extracted `cloudflare/src/edge_cache.ts` with 2-tier L1 RAM + PoP `caches.default` caching (auth/cookie bypass, epoch anti-resurrection, and synchronous PoP purges across stock/product/order/return mutations), added `0007_meow96_reap_performance_indexes.sql` (11 composite indexes), made DO counters O(1), and blocked decoded `%23`/`%3F` URL-smuggling across Worker and Pages proxy (`8/8` edge tests PASS).
- **React 19 Client Heap/Media Optimization & Mobile-Web OOM Defense**: Added `device-profile.ts` (`micro | constrained | standard`), background `visibilitychange`/`pagehide` RAM cache shedding, cross-tab `BroadcastChannel` SWR invalidation, lazy chunk loading, 64-bit FNV-1a idempotency & FIFO `addItem` in `cartKernel.ts`, and WebP media optimization (`frontend/public/` `2.1 MiB`, `frontend/dist/` `11 MiB`; `266/266` tests PASS).
- **Mechanical Verification Gates**: Added thread-scoped `CountingAlloc` zero-allocation gate, Group-Commit ACID & 4-pod tests (`tests/reap_zero_alloc_gate.rs`), deterministic fuzzers (`tests/reap_adversarial_fuzz.rs`), and public exposure firewall (`bin/verify-public-surface.mjs`).

## [1.14.0] - 2026-12-27

### Multi-Tenant Exposure Controls, Direct-Liability Connect & Full Commerce Feature Surface
- **Default-`\$0` Live Exposure Controls & Direct-Liability Connect**: Enforced fail-closed `\$0` default live seller allowance, `PlatformAdmin`-only pilot activation, atomic SQLite WAL + `BreakwaterExposureDO` exposure caps, Stripe Direct-Liability Connect provisioning (`controller[losses][payments]=stripe`, `controller[fees][payer]=account`), mandatory 3DS2, split-tender cash-refund caps (`gateway_refunded_minor`), and fail-closed `sk_live_*` startup validation (`validate_live_serve_safety`).
- **Product Bundles, Order Notes & Saved-for-Later Retention**: Added multi-tenant Product Bundles (`/bundles`, `/bundles/:id/add-to-cart`), bounded zero-trust Order Support Notes (`/orders/:id/notes`), Saved-for-Later shelf, signed abandoned-cart recovery tokens, multi-currency Price Books, and Customer LTV CRM directory.
- **BYOC Shipping, Local Delivery Routes & Risk Underwriting**: Added zero-plaintext BYOC shipping credential vault, multi-carrier rate quotes, idempotent shipping label purchasing, Haversine + 2-Opt local delivery route optimization with constant-time driver tokens, deterministic merchant risk scoring, and SSRF-guarded webhook subscriptions.
- **Split-Tender Checkout, Payouts, Gift Cards, Receipts & Outbox DLQ**: Added split-tender store credit + gateway checkout with atomic rollback, double-entry merchant payout settlement, SHA-256-hashed multi-tenant gift cards, itemized SHA-256 order receipts, multi-jurisdiction tax preview, bounded buyer address book, and HMAC-SHA256 signed commerce outbox with nack/DLQ/replay lifecycle.
- **Returns (RMA), Digital Entitlements, Analytics & Durable Snapshots**: Added bounded RMA lifecycle with zero double-journaling store-credit ledger, digital product entitlements with download caps & automatic revocation, integer-only merchant analytics & OWASP-safe CSV export, multi-provider webhooks (Stripe, NOWPayments, Adyen), Prometheus `/metrics`, and atomic `0o600` SHA-256 Snapshot v4 persistence.

## [1.0.0] - 2026-12-26

### Initial Open-Source Foundation
- **5-Zone Joyzoned Rust Commerce Kernel**: Partitioned `PLUMBING`, `DOMAIN` (`0%` I/O), `INFRASTRUCTURE`, `CORE`, and `UI` with formal `I*` trait ports, 64-stripe deadlock-free inventory conservation, Hamilton largest-remainder zero-drift `Money` math, SHA-256 hash-chained double-entry ledger, 6-lane adaptive bulkheads, and `ExpressSettling` fair checkout admission.
- **Persistent SQLite WAL Split Pool & Cloudflare Edge**: 6-store SQLite WAL `1W + 4R` split pool, consolidated D1 migrations, 16-shard `CommerceCoordinationDO`, non-HoL connect-time SSRF webhook dispatcher, and multi-tenant React 19 storefront, theme builder, merchant console & platform admin (`19` locales).
