<!-- [LAYER: UI] -->
# Maintainer Guide

<p align="center">
  <a href="README.md">Docs Hub</a> ·
  <a href="DOCS_GUIDE.md">Docs Guide</a> ·
  <a href="CONSTITUTION.md">Constitution</a> ·
  <a href="OPERATIONS.md">Operations</a> ·
  <a href="api/http-and-cli.md">API &amp; CLI</a>
</p>

Checklists and CI guardrails for engineers and agents maintaining **MEOW96**.

---

## Pre-PR Verification Checklist

Run sequentially (never run two Cargo commands concurrently):

```bash
npm run verify             # Full multi-runtime gate (Joyzoning, Doctor, Trust, Arch, Docs, Public Surface, Trinity, Rust, Worker, Frontend)
npm run verify:public      # Zero-leak public surface & exposure firewall check
npm run meow:docs          # 100% [LAYER] headers + zero broken relative links
npm run sweep:scan         # Test suite consolidation & hygiene scan
```

## Documentation Update Triggers

| Change Type | Required Doc Update |
| :--- | :--- |
| New architectural pattern, storage engine, or external adapter | Add `docs/adr/000N-*.md` from [`0000-adr-template.md`](adr/0000-adr-template.md) and index in [`adr/README.md`](adr/README.md) |
| New failure mode, ceiling discovered, or security hardening fix | Add `docs/postmortems/PM-00N-*.md` from [`0000-postmortem-template.md`](postmortems/0000-postmortem-template.md) and index in [`postmortems/README.md`](postmortems/README.md) |
| New operator triage procedure or env var | Update [`OPERATIONS.md`](OPERATIONS.md), [`api/http-and-cli.md`](api/http-and-cli.md), and [`playbooks/README.md`](playbooks/README.md) |
| New HTTP endpoint or React console page | Update [`api/http-and-cli.md`](api/http-and-cli.md) and [`CODE_TO_DOC_MAP.md`](CODE_TO_DOC_MAP.md) |
| New benchmark run | Update [`../README.md`](../README.md) only with verbatim outputs from [`tests/empirical_bench_suite.rs`](../tests/empirical_bench_suite.rs) |

## File-Size, Locking & Complexity Ceilings

- **`src/` module cap**: `<= 800` lines (`SPI-203` fat-module threshold in [`stability.config.json`](../stability.config.json)).
- **Concurrency locking invariant**: Never nest two `money_locks.lock_key(...)` calls on the same thread; always acquire multi-key locks in one `lock_keys_ordered(...)` call and delegate to a `*_locked` helper.
- **Live payment safety invariant**: Keep live payments OFF (`\$0`) by default; never add `type=express` Connect creation or silent platform-only charge fallbacks.
- **Unbounded collections**: `0` permitted (`unbounded_state = 0`).
- **Clippy policy**: `cargo clippy --all-targets --no-deps -- -D warnings` (zero warnings tolerated).
