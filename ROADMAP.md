<!-- [LAYER: UI] -->
<!-- [DOC-VERSION: v1.0.0] -->
# MEOW96 Roadmap

Public engineering roadmap for **MEOW96** (`v1.0` shipped through `v2.0` Sovereign Global Federation). For shipped architecture details and release history, see [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) and [`CHANGELOG.md`](CHANGELOG.md).

---

## Release Milestones

| Phase | Ceiling Being Raised | Concrete Deliverables | Objective Exit Gate | Status |
| :--- | :--- | :--- | :--- | :---: |
| **`v1.0` — Sovereign Foundation & Constrained Edge** | Full multi-tenant commerce without multi-daemon sprawl, oversells, or penny drift | `48/48` commerce capabilities · 64-stripe deadlock-free inventory · Hamilton `0¢` math & SHA-256 ledger · Opportunistic Group-Commit SQLite WAL (`1W + 4R`) & WAL Pods · Default-`\$0` live exposure controls & Direct-Liability Connect · `14.3 MB` full / `4.55 MB` constrained / `2.42 MB` `micro-edge` · Cloudflare 16-shard DO + PoP Cache + D1 (`0001..0007`) · React 19 Storefront, Theme Builder, Merchant Console & Platform Admin (`19` locales) | `npm run verify` green · `0` oversells · `0¢` drift · `0` high trust findings | **Shipped** |
| **`v1.1` — Multi-Node HA & Live Rails** | Single-node SQLite writer ceiling & single live outbound payment rail | Distributed PostgreSQL (`sqlx`/pooled) & Cloudflare D1 adapters behind `IOrderStore`, `IInventoryStore`, `ILedgerStore` · Live outbound HTTP adapters for Adyen, NOWPayments & EasyPost/Shippo · Multi-minute sustained CI soak & chaos failover suite (`bin/soak-bench.mjs`) | Multi-replica checkout swarm passes with `0` oversells, `0` double-charges & `<10 ms` p99 under chaos failover | **Next** |
| **`v1.2` — Edge Write Coalescing & Typed Ecosystem** | Origin round-trips on global cart mutations & manual API client generation | Signed edge-to-origin cart delta handoffs across 16 DO shards · Auto-generated OpenAPI `3.1` spec + typed TS/Rust/Go SDKs for all `/api/v1/*` routes · First-party storefront theme preset & block manifest schema (zero untrusted third-party JS) | Edge cart p95 `<25 ms` globally · `100%` route-to-OpenAPI parity in CI · zero-XSS theme sandbox proofs | **Planned** |
| **`v2.0` — Sovereign Global Federation** | Regional failover latency & external ERP/accounting export friction | Deterministic cross-region ledger checkpointing with verifiable Merkle proofs · Streaming GAAP/IFRS double-entry journal exports · Live zero-downtime shard rebalancing · Pluggable multi-jurisdiction tax filing connectors | Active-active regional cutover with `RPO = 0`, `0¢` cross-region drift & independently verifiable ledger proofs | **Horizon** |

---

## How to Contribute to Any Milestone

See [`CONTRIBUTING.md`](CONTRIBUTING.md) and [`src/domain/interfaces/mod.rs`](src/domain/interfaces/mod.rs) — implementing a new storage, payment, or shipping adapter behind `I*` traits requires **zero changes to `CORE` or `DOMAIN`**.
