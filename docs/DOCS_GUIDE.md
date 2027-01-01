<!-- [LAYER: UI] -->
# Documentation Guide

<p align="center">
  <a href="README.md">Docs Hub</a> ·
  <a href="CONSTITUTION.md">Constitution</a> ·
  <a href="MAINTAINER.md">Maintainer Guide</a> ·
  <a href="adr/README.md">ADRs</a> ·
  <a href="playbooks/README.md">Playbooks</a> ·
  <a href="postmortems/README.md">Postmortems</a> ·
  <a href="kb/README.md">Knowledge Base</a> ·
  <a href="api/README.md">API &amp; CLI</a>
</p>

Complete map and governance contract for the **MEOW96** documentation system, applying the **Diátaxis framework** (Tutorials, How-To Playbooks, Reference, Explanation) plus **Institutional Engineering Memory** (MADR Architecture Decision Records, Blameless SRE Postmortems, and a Symptom-to-Fix Knowledge Base), enforced automatically by `npm run docs:check` ([`bin/docs-check.mjs`](../bin/docs-check.mjs)) and `npm run meow:docs`.

---

## Governance Principles

1. **1-to-1 with real code** — Every architecture guide, ADR, Playbook, Postmortem, KB article, and API page cites actual files under `src/`, `cloudflare/`, `frontend/`, `tests/`, or `bin/`.
2. **Every markdown file is Joyzoned** — Every `.md` file opens with a valid `<!-- [LAYER: <ZONE>] -->` tag within its first 500 bytes and passes `npm run joy-check`.
3. **Zero broken links or local absolute paths** — All cross-references use repository-relative paths; machine-local `file://` absolute URI links are rejected by CI.
4. **Hub completeness** — Every collection directory (`adr/`, `playbooks/`, `postmortems/`, `kb/`, `api/`) has a `README.md` hub indexing every child document.
5. **Verified metrics only** — Every throughput, latency, file count, or test result cited in docs must come directly from local execution outputs (`empirical_bench_suite`, `convergence_production_suite`, or `npm run verify`).

---

## Complete Documentation Directory Map

### 1. Navigation, Governance & Core Guides (`docs/`)

| Doc | Purpose |
| :--- | :--- |
| [README.md](README.md) | Central documentation hub, at-a-glance metrics, Diátaxis map & audience reading paths |
| [DOCS_GUIDE.md](DOCS_GUIDE.md) | Documentation principles, rules, and complete directory index |
| [CONSTITUTION.md](CONSTITUTION.md) | Five immutable architectural laws of the MEOW96 kernel |
| [MAINTAINER.md](MAINTAINER.md) | Contributor checklist, doc update triggers, and CI guardrails |
| [GETTING_STARTED.md](GETTING_STARTED.md) | 10-minute hands-on tutorial (verify, demo, SQLite WAL server, Stripe sandbox, UI, benchmarks) |
| [OPERATIONS.md](OPERATIONS.md) | Operator runbook: CLI modes, env vars, background loops, `/metrics` & graceful shutdown |
| [SECURITY_BEST_PRACTICES.md](SECURITY_BEST_PRACTICES.md) | Security perimeter, RBAC, quarantine, exposure controls, SSRF/DNS-rebinding shield, HMAC webhooks & Trust Scan |
| [GLOSSARY.md](GLOSSARY.md) | Definitions of every MEOW96 domain, resilience, persistence & governance term |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Detailed 5-Zone Joyzoning architecture blueprint |
| [CODE_TO_DOC_MAP.md](CODE_TO_DOC_MAP.md) | Source file → documentation page traceability matrix |
| [WHITEPAPER.md](WHITEPAPER.md) | Technical whitepaper on commerce kernel invariants and verification suites |
| [PHILOSOPHY.md](PHILOSOPHY.md) | Engineering philosophy and anti-bloat doctrine |

### 2. Architecture Decision Records (`docs/adr/`)

| Doc | Purpose |
| :--- | :--- |
| [adr/README.md](adr/README.md) | ADR registry, dependency graph, and MADR lifecycle rules |
| [adr/0000-adr-template.md](adr/0000-adr-template.md) | Canonical MADR template with mandatory `## Verification` section |
| [adr/0001-partitioned-commerce-kernel.md](adr/0001-partitioned-commerce-kernel.md) | `ADR-0001`: Partitioned orthogonal stores & 5-Zone Joyzoning |
| [adr/0002-fair-checkout-admission-and-edge-cart-coherence.md](adr/0002-fair-checkout-admission-and-edge-cart-coherence.md) | `ADR-0002`: Priority-aware fair checkout admission & edge cart coherence |
| [adr/0003-sqlite-wal-rw-split-pool-and-persistence.md](adr/0003-sqlite-wal-rw-split-pool-and-persistence.md) | `ADR-0003`: 6-store SQLite WAL Read/Write Split Pool (`1W + 4R`) |
| [adr/0004-non-hol-outbox-dns-rebinding-ssrf-and-stripe-sandbox.md](adr/0004-non-hol-outbox-dns-rebinding-ssrf-and-stripe-sandbox.md) | `ADR-0004`: Non-HoL Outbox Dispatcher, DNS-Rebinding SSRF Guard & Stripe Sandbox |
| [adr/0005-quarantined-creator-extensions-and-brand-distillation.md](adr/0005-quarantined-creator-extensions-and-brand-distillation.md) | `ADR-0005`: Quarantined Creator Extensions & Frontend Brand Distillation |

### 3. Operational Playbooks (`docs/playbooks/`)

| Doc | Purpose |
| :--- | :--- |
| [playbooks/README.md](playbooks/README.md) | Playbook index, severity matrix & 10-second triage router |
| [playbooks/PB-001-checkout-swarm-and-settlement-recovery.md](playbooks/PB-001-checkout-swarm-and-settlement-recovery.md) | `PB-001`: Checkout swarm saturation & ambiguous payment reconciliation |
| [playbooks/PB-002-tenant-quarantine-outbox-dlq-and-economic-containment.md](playbooks/PB-002-tenant-quarantine-outbox-dlq-and-economic-containment.md) | `PB-002`: Tenant quarantine, outbox DLQ replay & CAS economic containment |
| [playbooks/PB-003-sqlite-wal-recovery-and-outbox-ssrf-triage.md](playbooks/PB-003-sqlite-wal-recovery-and-outbox-ssrf-triage.md) | `PB-003`: SQLite WAL durability checks, snapshot fallback & SSRF block triage |

### 4. Blameless Postmortems (`docs/postmortems/`)

| Doc | Purpose |
| :--- | :--- |
| [postmortems/README.md](postmortems/README.md) | Postmortem registry & closed-loop hardening workflow |
| [postmortems/0000-postmortem-template.md](postmortems/0000-postmortem-template.md) | Canonical blameless SRE postmortem template |
| [postmortems/PM-001-single-mutex-sqlite-and-volatile-core-stores.md](postmortems/PM-001-single-mutex-sqlite-and-volatile-core-stores.md) | `PM-001`: Single-mutex SQLite serialization & volatile core stores → 6-store WAL R/W4 pool |
| [postmortems/PM-002-outbox-hol-blocking-and-dns-rebinding-ssrf.md](postmortems/PM-002-outbox-hol-blocking-and-dns-rebinding-ssrf.md) | `PM-002`: Sequential outbox HoL & hostname-only SSRF → `JoinSet` + connect-time IP gate |
| [postmortems/PM-003-debug-mode-soak-and-main-complexity-outlier.md](postmortems/PM-003-debug-mode-soak-and-main-complexity-outlier.md) | `PM-003`: Debug-mode soak baseline & `main()` complexity outlier → `--release` matrix & `run_serve()` |

### 5. Knowledge Base (`docs/kb/`)

| Doc | Purpose |
| :--- | :--- |
| [kb/README.md](kb/README.md) | Knowledge Base hub & top symptom router |
| [kb/symptom-diagnosis-matrix.md](kb/symptom-diagnosis-matrix.md) | Master Symptom → Root Cause → Fix Command → Playbook/ADR table |
| [kb/faq-and-edge-cases.md](kb/faq-and-edge-cases.md) | Technical FAQ on SQLite vs. In-Memory, Stripe sandbox, SSRF & Cloudflare edge |

### 6. API & CLI Reference (`docs/api/`)

| Doc | Purpose |
| :--- | :--- |
| [api/README.md](api/README.md) | API & CLI reference index |
| [api/http-and-cli.md](api/http-and-cli.md) | Complete CLI subcommands, environment variables, and `/api/v1/*` route groups (`133` routes) |
