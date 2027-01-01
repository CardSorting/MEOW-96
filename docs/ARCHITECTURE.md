<!-- [LAYER: UI] -->
# MEOW96 Architecture Blueprint

MEOW96 packages multi-tenant e-commerce into a single, lean, strictly Joyzoned operational funnel spanning Rust origin, Cloudflare Edge Workers/Durable Objects/D1, and a React optimistic cart kernel.

```mermaid
flowchart LR
  Buyer["Buyer Browser\n(Optimistic Cart Kernel)"] --> Edge["Cloudflare Worker Edge\n(Canonical Path + L1/PoP/D1 + 16-Shard DO + BreakwaterExposureDO)"]
  Edge --> API["Axum HTTP Gateway\n(1 MiB Cap + Security Headers + 133 /api/v1/* Routes)"]
  API --> Funnel["5-Stage Funnel + Live Exposure Gate\n(Fast-Path -> Preflight -> Coalescer -> Priority Admission -> 6-Lane Bulkhead + Exposure Cap)"]
  Funnel --> Kernel["CommerceKernel (CORE)\n(Ordered money_locks + Split-Tender Anti-Laundering)"]
  Kernel --> Stores["Partitioned Stores (INFRASTRUCTURE)\nTenant (Hashed Tokens) | Catalog | 64-Stripe Inventory | 16-Shard Cart | Order | Promo | Ledger | SQLite WAL"]
```

## 1. The 5-Stage Zero-Starvation Checkout Funnel & Deadlock-Free Concurrency

1. **Stage 1 — Fast-Path Replay & Quarantine Gate**: Already-settled `idempotency_key` replays return immediately lock-free; quarantined or suspended tenants fail closed before consuming any admission permit.
2. **Stage 2 — Lock-Free Variant-Aware Sold-Out Preflight**: Checks exact `(tenant_id, product_id, variant_id, warehouse_id)` availability in O(1) RAM before acquiring `CheckoutAdmission` or `WorkloadLane::Checkout` permits; falls through whenever an expired hold is reclaimable.
3. **Stage 3 — Fenced Single-Flight & Endpoint Work Coordinator**: Coalesces concurrent panic-click duplicates and fences external mutating payment side effects (`Claimed` / `Replay` / `UncertainNeedsReconcile`).
4. **Stage 4 — Priority Fair Round-Robin Admission**: Reserves dedicated `express_reserve_slots` for `ExpressSettling` buyers holding a verified, unbound `PaymentStatus::Authorized` `PaymentIntent` belonging to the caller's `owner_scope`, and `fair_reserve_slots` for low-concurrency quiet storefronts.
5. **Stage 5 — 6-Lane Bulkheads, Ordered `money_locks` & Atomic Partitioned Commit**: `CartWrite` is strictly isolated from `Checkout` and `PaymentWebhook`. Inside `execute_checkout_inner`, per-buyer checkout and (when promo codes are present) per-tenant promo evaluation/consumption serialize in deterministic ascending stripe order via `StripedLocks<64>::lock_keys_ordered`. Every `payment_intent_id` is bound strictly to `(owner_scope, single-use order_id)`. Checkout reserves SKUs atomically under 64-stripe ordered locking, enforces live exposure admission, settles payment, commits holds (or rolls back holds & store credit on error), records the order, and appends a balanced SHA-256 hash-chained double-entry journal entry.
6. **Non-Nested Money Serialization Across All Value-Movement Paths**: `refund_order`, `process_return` (via `lock_keys_ordered([rma, refund])` + `refund_order_locked`), `create_merchant_payout`, `redeem_gift_card`, `customer_cancel_order`, `customer_update_shipping_address`, `update_fulfillment`, and `ingest_payment_webhook_with_scheme` serialize on `money_locks: StripedLocks<64>` with zero nested `lock_key` calls (eliminating both TOCTOU double-spend races and `1/64` stripe-collision self-deadlocks).

## 2. Fail-Closed Live Exposure Controls & Direct-Liability Connect

All live payment settlement (`PaymentExecutionMode::Live` or any external `IPaymentGateway`) defaults to **OFF (`\$0` global budget)** and is detailed in [`SECURITY_BEST_PRACTICES.md`](SECURITY_BEST_PRACTICES.md):

- **Linearizable Exposure Gate**: `IBreakwaterStore::try_reserve_exposure` (SQLite WAL `BEGIN IMMEDIATE` + Cloudflare `BreakwaterExposureDO`) atomically enforces `reserved + captured + unknown <= net_funded_budget` across global, linked-seller-group, individual-seller, and per-order caps, single approved pilot currency, attempt velocity limits, and verified self-purchase blocking.
- **Direct-Liability Connect**: `StripeSandboxPaymentGateway` forbids legacy `type=express` and silent platform-only charge fallback. `create_direct_liability_connect_account` sets `controller[losses][payments]=stripe` and `controller[fees][payer]=account`; `DirectChargeVerified` routes intents, confirmations, cancellations, and refunds with `Stripe-Account`, `application_fee_amount`, and mandatory 3DS2 (`request_three_d_secure=any`) while blocking platform payouts (`direct_charge_payout_forbidden`).
- **Automated Seller Risk Guardrails**: Enforces operator approval before live activation, configurable onboarding verification & reserve policies, unapproved live seller SKU caps, and immediate **1-strike seller quarantine + suspension** on disputes (`DisputeOpened`, `DisputeLost`) or `TransferReversalFailed`.
- **Split-Tender Anti-Laundering Accounting**: `Order::gateway_refunded_minor` and `build_order_refund_legs_split` strictly cap gateway cash refunds at `remaining_gateway_refundable_minor()` and return any store-credit portion to `StoreCreditLiability` (never converting store credit into cash on Stripe).

## 3. Consolidated D1 Schema (`0001..0007`) & Edge Perimeter

- [`0001_meow96_tenants_auth.sql`](../cloudflare/migrations/0001_meow96_tenants_auth.sql): Multi-tenant control plane & RBAC principals.
- [`0002_meow96_catalog_inventory.sql`](../cloudflare/migrations/0002_meow96_catalog_inventory.sql): Catalog, variants, variant-aware `inventory_buckets` with SQL `CHECK (reserved <= on_hand)`, and TTL `inventory_holds`.
- [`0003_meow96_cart_checkout_orders.sql`](../cloudflare/migrations/0003_meow96_cart_checkout_orders.sql): Edge cart cache, promotions, idempotent orders, and anti-enumeration tracking cache.
- [`0004_meow96_payments_ledger_audit.sql`](../cloudflare/migrations/0004_meow96_payments_ledger_audit.sql): Payment intents, webhook dedup table, hash-chained `double_entry_journal`, and `store_credit_wallets`.
- [`0005_meow96_ops_returns_entitlements_local.sql`](../cloudflare/migrations/0005_meow96_ops_returns_entitlements_local.sql): Shipments, BYOC shipping, RMAs, digital entitlements, local commerce routes, gift cards, outbox, risk overrides, saved-for-later, bundles, notes, and `CHECK`-constrained containment.
- [`0006_meow96_breakwater_exposure_control.sql`](../cloudflare/migrations/0006_meow96_breakwater_exposure_control.sql): Global exposure policy, merchant approvals, exposure reservations, webhook log, unmatched payments, and incident cases with non-negative `CHECK` constraints.
- [`0007_meow96_reap_performance_indexes.sql`](../cloudflare/migrations/0007_meow96_reap_performance_indexes.sql): 11 composite query indexes across orders, tracking cache, payment intents, ledger journals, returns, gift cards, saved addresses, delivery routes, and exposure reservations.
- **Cloudflare Worker Edge Perimeter ([`cloudflare/src/worker.ts`](../cloudflare/src/worker.ts) + [`cloudflare/src/edge_cache.ts`](../cloudflare/src/edge_cache.ts))**: Applies `canonicalizeEdgePath` + segment re-encoding (`encodeCanonicalPath`), rejects decoded `%23`/`%3F`/traversal smuggling (`400`), disables legacy payment routes (`503 breakwater_route_disabled`), strips untrusted client `x-internal-secret` headers on public ingress, layers 2-tier L1 RAM + PoP `caches.default` caching (auth/cookie bypassed, epoch-guarded, synchronously purged on stock/order/return/product mutations), hard-bounds `CommerceCoordinationDO` O(1) counters, purges edge carts on `403`/`404`/`409`, and runs O(1) cached exposure accounting in `BreakwaterExposureDO`.

## 3.1 Constrained-Edge Persistence & Multi-Tier Packaging

- **SQLite WAL Opportunistic Group-Commit ([`group_commit.rs`](../src/infrastructure/sqlite_store/group_commit.rs)) & Multi-Tenant Pods ([`sharded.rs`](../src/infrastructure/sqlite_store/sharded.rs))**: Contended writers coalesce up to 32 ops per `BEGIN IMMEDIATE ... COMMIT` with per-op `SAVEPOINT` ACID isolation (`4,332.5 orders/s` single DB); setting `MEOW96_SQLITE_SHARDS=2..16` partitions tenant stores across independent SQLite WAL pods (`5,341.5 orders/s` across 4 pods).
- **Multi-Tier Constrained Binaries**: `full` (`14.3 MiB`), `constrained` (`4.55 MiB`, `128 MiB` RAM budget), and `micro-edge` (`2.42 MiB`, `48 MiB` RAM budget) with synchronous `< 0.5 ms` `--headless-probe` before Tokio init.

## 4. Quarantined Creator Extensions Lane (`/api/v1/extensions/*`)

Optional creator-experience features (**Micro-Apps/Games**, **Linktree NFC / Link-in-Bio**, **Paid DMs**, and **Music Streaming**) are strictly contained in dedicated per-zone directories so they remain maintainable and **never couple to critical commerce passes** (see [ADR-0005](adr/0005-quarantined-creator-extensions-and-brand-distillation.md)):

- **Domain (`0% I/O`):** [`src/domain/extensions/mod.rs`](../src/domain/extensions/mod.rs) (`IExtensionHub` re-exported through [`src/domain/interfaces/mod.rs`](../src/domain/interfaces/mod.rs)).
- **Infrastructure:** [`src/infrastructure/extensions/mod.rs`](../src/infrastructure/extensions/mod.rs) (`QuarantinedExtensionsStore` with deterministic FIFO eviction and zero shared locks or SQLite pools with `CommerceKernel`).
- **Core Coordinator:** [`src/core/extensions/mod.rs`](../src/core/extensions/mod.rs) (`ExtensionCoordinator` wired independently in [`src/lib.rs`](../src/lib.rs)).
- **UI Sub-Router:** [`src/ui/extensions/mod.rs`](../src/ui/extensions/mod.rs) nested at `/api/v1/extensions/*` with its own isolated Axum state and a transparent `GET /api/v1/extensions/status` health/isolation endpoint.

## 5. Frontend Brand & Value-Proposition Distillation

The React 19 storefront and landing surface ([`DESIGN.md`](../DESIGN.md), [`PRODUCT.md`](../PRODUCT.md)) pairs MEOW96's warm **Creme & Orange Nekomimi** visual system (self-hosted `Fredoka`, `Nunito`, `Archivo`, `Red Hat Mono`, `Meow96Mark`, and interactive Mikan mascot callouts) with the core merchant value proposition (*independent storefronts, direct Stripe payouts, zero-oversell drops, physical + local + digital goods, and exact refunds*), while visibly separating core commerce capabilities from quarantined creator extensions.
