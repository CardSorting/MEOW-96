<!-- [LAYER: UI] -->
# Glossary

<p align="center">
  <a href="README.md">Docs Hub</a> ·
  <a href="ARCHITECTURE.md">Architecture</a> ·
  <a href="CONSTITUTION.md">Constitution</a> ·
  <a href="DOCS_GUIDE.md">Docs Guide</a>
</p>

Definitions for every **MEOW96** architectural term, prefix, and invariant.

---

| Term | Plain-English Definition | Owning Module |
| :--- | :--- | :--- |
| **5-Zone Joyzoning** | Strict layered architecture (`PLUMBING → DOMAIN ← INFRASTRUCTURE → CORE → UI`) with zero upward imports or cycles | [`stability.config.json`](../stability.config.json) |
| **`CheckoutAdmissionCoordinator`** | Fair round-robin checkout gate balancing `Standard` buyers against reserved `ExpressSettling` slots for already-paid buyers | [`src/core/checkout_admission.rs`](../src/core/checkout_admission.rs) |
| **`CommerceKernel`** | Core orchestrator binding exclusively to `domain::interfaces::I*` traits | [`src/core/commerce_kernel.rs`](../src/core/commerce_kernel.rs) |
| **`ConservationReport`** | Mathematical proof verifying `0 <= reserved <= on_hand` and `reserved == sum(active_holds)` across every SKU bucket | [`src/infrastructure/inventory_store.rs`](../src/infrastructure/inventory_store.rs) |
| **`EdgeCartAccelerator`** | Cloudflare Worker L1/D1 cache and `N → 1` barrier coalescer that purges immediately on `409` CAS conflicts | [`cloudflare/src/worker_cart_edge.ts`](../cloudflare/src/worker_cart_edge.ts) |
| **`ExpressSettling`** | Priority checkout lane reserved for buyers presenting an already-verified `PaymentIntent` | [`src/domain/checkout/mod.rs`](../src/domain/checkout/mod.rs) |
| **Hamilton Allocator** | Largest-remainder proportional integer splitter (`allocate_proportional`) guaranteeing `drift_minor = 0` | [`src/domain/money/mod.rs`](../src/domain/money/mod.rs) |
| **`IoCycleGuard`** | Bounded read/write/progress circuit breaker ensuring background sweeps can never spin unboundedly | [`src/plumbing/io_loop_guard.rs`](../src/plumbing/io_loop_guard.rs) |
| **`MEOW-JOY`** | Embedded native Rust governance engine powering `doctor`, `audit`, `trust-scan`, `docs-check`, and `/api/v1/sre/governance` | [`src/infrastructure/governance_auditor.rs`](../src/infrastructure/governance_auditor.rs) |
| **Non-HoL Outbox Dispatcher** | Bounded concurrent `JoinSet` + `Semaphore` webhook relay preventing one slow tenant from blocking healthy tenants | [`src/infrastructure/outbox_dispatcher.rs`](../src/infrastructure/outbox_dispatcher.rs) |
| **`RuntimeSweeper`** | Periodic background task releasing expired inventory holds, stale carts, and expired rate-limit buckets | [`src/core/sweeper.rs`](../src/core/sweeper.rs) |
| **`SEC-702` / `SEC-703`** | Cloudflare Durable Object 16-shard routing distribution (`SEC-702`) and coalesced alarm scheduling (`SEC-703`) | [`cloudflare/src/coordination_do.ts`](../cloudflare/src/coordination_do.ts) |
| **Snapshot v4** | Zero-truncation, SHA-256-checksummed atomic temp+rename state snapshot envelope | [`src/core/commerce_snapshot.rs`](../src/core/commerce_snapshot.rs) |
| **SQLite WAL R/W4 Pool** | `SqliteStoreHandle` splitting 1 `BEGIN IMMEDIATE` writer and 4 round-robin `query_only = ON` WAL readers across 7 core stores (`0o600` perms, `PRAGMA secure_delete = ON`) | [`src/infrastructure/sqlite_store/mod.rs`](../src/infrastructure/sqlite_store/mod.rs) |
| **`StripedLocks<64>` (`money_locks`)** | 64-stripe lock array acquired in ascending FNV-1a index order (`lock_keys_ordered`) to serialize refunds, returns, payouts, gift cards, webhooks, and checkouts without AB-BA or same-stripe self-deadlocks | [`src/plumbing/sync.rs`](../src/plumbing/sync.rs) |
| **Live Exposure Controls (`breakwater`)** | Fail-closed live payment exposure layer enforcing `\$0` default live seller allowance, `PlatformAdmin`-only approvals, atomic funded budgets, 1-strike auto-quarantine, and incident reconciliation | [`src/domain/breakwater/mod.rs`](../src/domain/breakwater/mod.rs) |
| **Direct-Liability Connect** | Stripe Connect Direct Charges with `controller[losses][payments]=stripe`, `controller[fees][payer]=account`, `Stripe-Account` header, `application_fee_amount`, mandatory 3DS2, and zero `type=express` | [`src/infrastructure/stripe_sandbox.rs`](../src/infrastructure/stripe_sandbox.rs) |
| **`BreakwaterExposureDO`** | Single-actor linearizable Cloudflare Durable Object enforcing edge-level `\$0` default cap, safe-integer budgets, pilot expiry, single ISO currency, and atomic global stop | [`cloudflare/src/breakwater_do.ts`](../cloudflare/src/breakwater_do.ts) |
| **`gateway_refunded_minor`** | Order field tracking cumulative cash refunded to the payment gateway separately from `store_credit_applied_minor`, enforcing split-tender anti-laundering caps | [`src/domain/order/mod.rs`](../src/domain/order/mod.rs) |
| **`canonicalizeEdgePath`** | Bounded recursive percent-decoding + slash/dot-segment canonicalizer applied to all Cloudflare Worker routes and origin forwards, paired with single/double-encoded traversal rejection (`400`) | [`cloudflare/src/worker.ts`](../cloudflare/src/worker.ts) |
| **`validate_live_serve_safety`** | Fail-closed server startup guard refusing `sk_live_*` keys unless durable SQLite is configured, `MEOW96_TEST_CHECKOUT_ONLY` is off, and non-loopback binds set `MEOW96_INTERNAL_SECRET` (`>= 16` chars) | [`src/main.rs`](../src/main.rs) |
