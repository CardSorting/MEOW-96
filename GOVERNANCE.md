<!-- [LAYER: UI] -->
<!-- [DOC-VERSION: v1.0.0] -->
# Project Governance

This document defines how **MEOW96** is stewarded, how architectural and financial-safety decisions are ratified, and what objective exit gates govern releases.

---

## 1. Roles & Stewardship

- **Contributors**: Developers, operators, designers, and translators submitting issues, PRs, adapters, or i18n locales under [`CONTRIBUTING.md`](CONTRIBUTING.md) and [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md).
- **Area Reviewers**: Maintainers with review ownership across 5-Zone Joyzoning layers, live payment exposure controls, SQLite WAL / D1 storage, Cloudflare Edge, React 19 Storefront, and embedded `MEOW-JOY` ([`.github/CODEOWNERS`](.github/CODEOWNERS)).
- **Core Maintainers**: Stewards responsible for upholding [`docs/CONSTITUTION.md`](docs/CONSTITUTION.md), ratifying ADRs ([`docs/adr/README.md`](docs/adr/README.md)), handling security advisories ([`SECURITY.md`](SECURITY.md)), and promoting verified releases ([`docs/MAINTAINER.md`](docs/MAINTAINER.md)).

---

## 2. Decision-Making & Institutional Memory

1. **Routine PRs** (bug fixes, tests, UI polish, i18n, docs): Standard maintainer review + green `npm run verify`.
2. **Architectural, Storage, Edge, or Financial-Policy Changes**:
   - Author an ADR in `docs/adr/` using [`docs/adr/0000-adr-template.md`](docs/adr/0000-adr-template.md).
   - Add regression proofs (e.g., `tests/project_breakwater_suite.rs` or `tests/reap_zero_alloc_gate.rs`).
   - Synchronize [`docs/CODE_TO_DOC_MAP.md`](docs/CODE_TO_DOC_MAP.md) and corresponding Playbooks/KB articles.
3. **Production Ceilings & Security Findings**: Document root causes and permanent systemic fixes in [`docs/postmortems/`](docs/postmortems/README.md).

---

## 3. Release Promotion Criteria

Every release tag MUST satisfy all automated multi-runtime gates post-final-edit:
- `npm run verify` (`13/13` gates green: `joy-check`, `meow:check`, `docs:check`, `trust:scan` `0` high/blocking, `arch:verify`, `trinity:selftest`, `fmt:check`, `lint:clippy`, `cargo test`, `verify:worker`, `verify:frontend`).
- Constrained-edge (`constrained` & `micro-edge`) profile builds and `--headless-probe` verified.
- [`CHANGELOG.md`](CHANGELOG.md) updated with SemVer release notes.
