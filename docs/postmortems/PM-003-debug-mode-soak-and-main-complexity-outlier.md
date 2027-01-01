<!-- [LAYER: UI] -->
# PM-003: Debug-Mode Soak Baseline & `main()` Complexity Outlier

- **Status**: Resolved
- **Date**: 2026-12-27
- **Linked ADR / Playbook**: [ADR-0001](../adr/0001-partitioned-commerce-kernel.md) · [PB-001](../playbooks/PB-001-checkout-swarm-and-settlement-recovery.md)

## Summary

Two engineering quality issues surfaced during production convergence: (1) early soak numbers cited unoptimized debug builds (`14.9K` RPS) rather than `--release` throughput (`37.0K` HTTP RPS), and (2) adding SQLite/Stripe/Outbox/Sweeper startup logic inline pushed `main()` in `src/main.rs` over `MEOW-JOY`'s cognitive-complexity outlier threshold (`cog=56`, `nest=8`).

## Root Cause

1. No dedicated `--release` multi-concurrency benchmark matrix existed comparing In-Memory vs. SQLite WAL R/W4.
2. `serve` startup logic lived inside the CLI `match` branch of `main()`.

## Remediation

- Extracted `run_serve(&args)` in [`src/main.rs`](../../src/main.rs), dropping `main()` to `cog=20` / `nest=3` (`outliers = 0`).
- Added [`tests/empirical_bench_suite.rs`](../../tests/empirical_bench_suite.rs) (`#[ignore]`) capturing exact `--release` micro, flash-drop, pure read, and E2E checkout matrices with hardware & methodology caveats.

## Verification & Regression Guard

- `npm run arch:verify` reports `outliers = 0`, `unbounded_state = 0`, `Trend: shrinking_complexity`.
- `cargo test --release --test empirical_bench_suite -- --ignored --nocapture` reproduces all README benchmarks verbatim.
