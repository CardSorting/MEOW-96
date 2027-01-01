<!-- [LAYER: UI] -->
# AGENTS.md — Contributor & Coding-Agent Architecture Protocol (`MEOW96`)

This repository implements **MEOW96**, a sovereign, multi-tenant commerce kernel governed by strict **5-Zone Joyzoning**.

## Architectural Zones

1. **`PLUMBING` (`src/plumbing/`)**: Stateless leaf utilities (SHA-256/HMAC-SHA256, Slicing-by-8 CRC32, zero-syscall `fast_prefixed_id`, poison-free `SharedState<T>`, `CachePadded`/`StripedLocks<N>`, 16-shard O(1) `SlidingWindowRateLimiter`, `StaticLatencyWindow<256>`, `IoCycleGuard`, Gradient2 math). Zero upward imports.
2. **`DOMAIN` (`src/domain/`, `spec/`)**: Pure DDD commerce aggregates, `Copy` 3-byte `CurrencyCode` & `Money`, stack Hamilton allocator, jurisdiction tax rules, `ResourceBudgetProfile` (`desktop | constrained | micro-edge`), catalog/variants, inventory conservation, carts, promotions, orders, payments, hash-chained double-entry ledger, and formal `I*` traits (`src/domain/interfaces/`). **0% I/O**.
3. **`INFRASTRUCTURE` (`src/infrastructure/`, `cloudflare/`, `Cargo.toml`, `Dockerfile`, `Dockerfile.micro`)**: Partitioned adapters implementing `I*` traits, SQLite WAL Opportunistic Group-Commit (`group_commit.rs`) & Multi-Tenant WAL Pods (`sharded.rs`), Cloudflare Worker edge accelerator + 2-tier L1/PoP cache (`edge_cache.ts`), 16-shard `CommerceCoordinationDO` + `BreakwaterExposureDO`, and consolidated D1 SQL migrations (`0001..0007`). Never imports `ui`.
4. **`CORE` (`src/core/`, `src/lib.rs`)**: `CommerceKernel`, 6-lane `WorkloadIsolationEngine`, priority-aware `CheckoutAdmissionCoordinator`, `AsyncSingleFlight`, `EndpointWorkCoordinator`, and `RuntimeSweeper`. Depends strictly on `domain::interfaces::I*` traits.
5. **`UI` (`src/ui/`, `src/main.rs`, `frontend/`, `tests/`, `bin/`, `docs/`)**: Axum HTTP router (`/api/v1/*`), sync `< 1 ms` `--headless-probe` CLI, React 19 optimistic cart kernel + device-tier OOM shedding, mechanical proof suites, and documentation.

## Five Mandatory Rules

1. Every source/doc file starts with a valid `[LAYER: <ZONE>]` header matching `stability.config.json`.
2. Respect dependency direction: `ui -> core -> domain <- infrastructure`; `plumbing` imports nothing.
3. Bind `core` to `infrastructure` strictly via `src/domain/interfaces/mod.rs` (`I*` traits).
4. Keep every mutable cache/map/ring explicitly bounded with deterministic eviction.
5. Never run two Cargo commands concurrently; verify changes with `npm run verify`.

## Verification Commands

```bash
npm run verify             # Full multi-runtime gate (Joyzoning, MEOW-JOY Trust & Arch, Docs, Public Surface, Trinity, Rust, Worker/D1, Frontend)
npm run verify:public      # Zero-leak public surface & exposure firewall check
npm run meow:doctor        # Native MEOW-JOY 5-pillar workspace diagnostic
npm run trust:scan         # Native MEOW-JOY security scan
npm run arch:verify        # Native MEOW-JOY architectural baseline verification
npm run joy-check          # Strict architectural conformance
npm run docs:check         # Required docs & repository-relative link integrity
npm run trinity:selftest   # Portable Trinity selftest
```

## Embedded Governance & Design Reference

- **Native Rust Crate**: `crates/meow-joy` is linked directly into `MEOW96` (`IGovernanceAuditor` -> `MeowJoyAuditor`), powering `cargo run -- doctor .`, `cargo run -- audit .`, `cargo run -- trust-scan .`, `cargo run -- docs-check .`, and `GET /api/v1/sre/governance`.
- **Design & Product Specifications**: [`DESIGN.md`](DESIGN.md) & [`PRODUCT.md`](PRODUCT.md).
