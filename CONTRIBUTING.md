<!-- [LAYER: UI] -->
<!-- [DOC-VERSION: v1.0.0] -->
# Contributing to MEOW96

Thank you for contributing to **MEOW96** — the sovereign multi-tenant commerce kernel! Every pull request preserves 5-Zone Joyzoning, mathematical accounting integrity (`0¢` drift, `0` oversells), and zero-trust security boundaries.

---

## 1. Prerequisites & First Steps

1. Read our [Code of Conduct](CODE_OF_CONDUCT.md) and [Architectural Constitution](docs/CONSTITUTION.md).
2. Review [`AGENTS.md`](AGENTS.md), [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), and [`docs/MAINTAINER.md`](docs/MAINTAINER.md).
3. Install **Rust stable (`1.88.0+`)** (with `clippy` and `rustfmt`) and **Node.js `>= 22.0.0`**.

---

## 2. Five Mandatory Engineering Laws

1. **Layer Header Required**: Every source and Markdown file MUST carry a valid `[LAYER: <ZONE>]` header matching [`stability.config.json`](stability.config.json) (`// [LAYER: ...]`, `<!-- [LAYER: UI] -->`).
2. **Strict Dependency Direction & DIP**: `UI -> CORE -> DOMAIN <- INFRASTRUCTURE`; `PLUMBING` has zero upward imports; `DOMAIN` has `0%` I/O. Bind `CORE` to `INFRASTRUCTURE` strictly via [`src/domain/interfaces/mod.rs`](src/domain/interfaces/mod.rs) (`I*` traits).
3. **Zero Penny Drift & Zero Oversells**: All currency calculations use integer minor units (`Money`) and Hamilton largest-remainder allocation (`0¢` drift); inventory mutations preserve `ConservationReport` invariants and acquire multi-SKU locks via `StripedLocks::lock_keys_ordered`.
4. **Bounded State & Security Fail-Closed**: Every cache, rate limiter, and ring is explicitly bounded; live-mode writes and SRE endpoints fail closed on auth; SSRF checks pin resolved DNS IPs at connect time; persisted files use `0o600` permissions and `64 MiB` anti-OOM read caps.
5. **No Concurrent Cargo Runs**: Never invoke two Cargo commands simultaneously against the same `target/`.

---

## 3. Local Development & Mandatory Pre-PR Verification

Run the full multi-runtime verification suite before opening a PR:

```bash
# Full multi-runtime gate (Joyzoning, MEOW-JOY Trust & Arch, Docs, Public Surface, Trinity, Rust, Worker/D1, Frontend)
npm run verify

# Targeted quick checks during iteration
npm run fmt:check
npm run lint:clippy
npm test
npm run verify:worker
npm run verify:frontend
npm run verify:public
npm run meow:check
npm run docs:check
npm run trust:scan

# Verify constrained-edge & micro-edge feature profiles compile cleanly
cargo clippy --no-default-features --features constrained -- -D warnings
cargo clippy --no-default-features --features micro-edge -- -D warnings
```

---

## 4. Commit, ADR & Pull Request Conventions

- Follow **Conventional Commits** (`feat(checkout): ...`, `fix(sqlite): ...`, `security(ssrf): ...`, `perf(edge): ...`, `docs(adr): ...`).
- Author an ADR in [`docs/adr/`](docs/adr/README.md) using [`docs/adr/0000-adr-template.md`](docs/adr/0000-adr-template.md) for durable architectural, schema, or financial-policy changes, and keep [`docs/CODE_TO_DOC_MAP.md`](docs/CODE_TO_DOC_MAP.md) in sync.
- Fill out [`.github/PULL_REQUEST_TEMPLATE.md`](.github/PULL_REQUEST_TEMPLATE.md) with empirical test outputs.
- All contributions are licensed under the **Apache License 2.0** ([`LICENSE`](LICENSE)).
