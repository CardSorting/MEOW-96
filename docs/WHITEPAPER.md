<!-- [LAYER: UI] -->
# MEOW96 Technical Whitepaper: Partitioned Multi-Tenant Commerce Under Adversarial Load

## 1. Problem Statement & Ceilings in Monolithic Multi-Tenant Commerce

Traditional monolithic commerce backends routinely hit seven structural ceilings under bursty multi-tenant load:

1. **Coarse Serialization & O(N) Scans**: Storing products, orders, inventory, reservations, and sessions under a single coarse per-tenant mutex forces unrelated reads and mutations to serialize behind full-state clones.
2. **Cart-Write vs. Checkout Contention**: Cart item mutations (`POST/PUT /cart/items`) competing for the same admission permits as revenue-critical payment settlement cause browsing bursts to starve checkout.
3. **Flat Admission Priority**: Buyers presenting an already-authorized `PaymentIntent` competing equally with uncharged flash-drop speculators leads to paid-buyer abandonment.
4. **Variant-Blind Sold-Out Preflight**: Aggregating stock only by `product_id` ignores per-variant depletion and wastes checkout permits on sold-out SKUs.
5. **Currency & Partial-Refund Drift**: Floating-point or unguarded `i64` currency math without exact remainder allocation leaks pennies across multi-step discounts and partial refunds.
6. **Edge Sharding Low-Bit Skew**: Raw 32-bit FNV-1a modulo 16 exhibits uneven shard distribution on sequential ASCII tenant/IP keys until mixed with a Murmur3 `fmix32` avalanche finalizer.
7. **Subsystem Sprawl**: Mixing unrelated CMS, inference, and commerce workloads in a single persistence layer inflates blast radius and operational complexity.

## 2. Formal Invariants Proven in MEOW96

- **Stock Conservation**: For every `SkuKey(tenant, product, variant, warehouse)`, $\text{on\_hand} \ge 0$, $\text{reserved} \ge 0$, $\text{reserved} \le \text{on\_hand}$, and $\text{reserved} \equiv \sum \text{active\_holds}$.
- **Deadlock Freedom**: Multi-SKU reservations, warehouse transfers, RMA+refund processing (`process_return -> refund_order_locked`), and buyer+promo checkouts acquire stripes in strictly ascending, deduplicated FNV-1a index order (`StripedLocks<64>::lock_keys_ordered`), eliminating both AB-BA and same-stripe `1/64` self-deadlocks.
- **Exact Monetary & Split-Tender Conservation**: For every discount allocation $d_i$ over line weights $w_i$, $\sum_i d_i \equiv D$ via Hamilton largest-remainder allocation; for every double-entry journal entry, $\sum \text{debits} \equiv \sum \text{credits}$; for every split-tender order, $\text{gateway\_refunded\_minor} \le \text{total\_minor} - \text{store\_credit\_applied\_minor}$ so store credit can never be laundered to cash; and for every tenant journal, $H_n = \text{SHA256}(n \parallel \text{tenant} \parallel \text{ref} \parallel \text{currency} \parallel \text{legs} \parallel H_{n-1})$.
- **Linearizable Financial Exposure Cap**: Under fail-closed live exposure controls (`\$0` default live allowance), every live payment admission satisfies $\text{reserved} + \text{captured} + \text{unknown} \le \text{net\_funded\_budget}$ atomically across SQLite WAL `BEGIN IMMEDIATE` and Cloudflare `BreakwaterExposureDO`, with every `payment_intent_id` strictly bound to `(owner_scope, single-use order_id)`.
- **Bounded State Everywhere**: Every in-memory map, LRU cache, rate limiter, dedup ring, DO rate-limit table (`coord_rl`), and single-flight registry enforces an explicit `MAX_*` cap with deterministic eviction.

## 3. Empirical Verification Matrix

| Suite | Coverage | Result |
|---|---|---|
| Rust Unit Tests (`src/lib.rs`) | Hamilton allocator, `Money` currency guard, tax rules, RFC 4231 HMAC-SHA256, canonical email, Gradient2 math | PASS |
| Adversarial Commerce Suite (`tests/adversarial_commerce.rs`) | 50-buyer flash drop (5 units), cross-tenant isolation, quarantine, ExpressSettling reserve, CAS conflicts, webhook reconciliation | PASS |
| Kernel Concurrency Suite (`tests/zenith_commerce_kernel_suite.rs`) | Variant-aware O(1) preflight, decoupled `CartWrite`/`Checkout`, 80-buyer dual-tenant swarm rush, 16-way concurrent IPN immunity | PASS |
| HTTP Gateway Suite (`tests/zenith_http_api_suite.rs`) | Full `/api/v1/*` tenant provisioning, ETag `If-Match` 409, guest merge, ExpressSettling checkout, replay, ledger verify, quarantine, SRE diagnostics | PASS |
| Live Exposure Safety Suite (`tests/project_breakwater_suite.rs`) | `22/22` proofs covering default-`\$0` caps, Direct-Liability Connect (`Stripe-Account` + `controller[losses][payments]=stripe`), intent binding, 16-way promo/refund/payout/gift-card storms, split-tender anti-laundering, DNS IP pinning, `sk_live_*` boot guard & 1-strike auto-quarantine | 22/22 PASS |
| Cloudflare Edge & D1 Suite (`cloudflare/tests/commerce_edge.test.mjs`) | Real `node:sqlite` migrations `0001..0007`, SQL CHECK constraints, `BreakwaterExposureDO` O(1) cap, 16-shard Murmur3-FNV1a spread, `SEC-703` hibernation alarm preservation, 2-tier L1 + PoP `caches.default` read-through & synchronous mutation purge, decoded `%23`/`%3F`/traversal `400` rejection, `x-internal-secret` stripping & JWT prefix collision immunity | 8/8 PASS |
| Zero-Alloc Proof & Fuzz Suites (`tests/reap_zero_alloc_gate.rs`, `tests/reap_adversarial_fuzz.rs`) | Thread-scoped `CountingAlloc == 0` across 12 hot paths, compile-time `size_of`/CRC32 KAT proofs, SQLite Group-Commit ACID `SAVEPOINT` isolation & batching, 4-pod multi-tenant SQLite conservation, stripe-index parity, IP-literal SSRF regressions, and `2,048`-iter `SplitMix64` fuzzers (passes under both `full` and `micro-edge`) | 11/11 PASS |
| Commerce Feature Suites (`tests/parity_passes_*.rs`, `tests/zenith_passes_*.rs`) | `48/48` commerce capabilities: Snapshot v4, split-tender checkout, payouts, gift cards, receipts, outbox DLQ, BYOC shipping, 2-Opt delivery routes, bundles, notes & commerce billing | 100% PASS |
| Frontend Cart Kernel & Web App (`frontend/tests/`) | 0 ms optimistic projection, 64-bit FNV-1a idempotency, FIFO serialized `addItem`, selective mutation abort, mobile-web OOM background cache shedding, cross-tab SWR invalidation, `266/266` tests + `tsc && vite build` (`11 MiB` dist / `2.1 MiB` WebP media) | 266/266 PASS |
