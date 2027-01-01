<!-- [LAYER: UI] -->
# MEOW96 Documentation — Sovereign Multi-Tenant Commerce Kernel

Documentation for **MEOW96** (`v1.0.0`), a sovereign multi-tenant commerce kernel in Rust + Cloudflare Workers/D1 + React 19 structured under strict **5-Zone Joyzoning** (`PLUMBING`, `DOMAIN`, `INFRASTRUCTURE`, `CORE`, `UI`) and governed by **Diátaxis + Institutional Engineering Memory**.

<p align="center">
  <a href="GETTING_STARTED.md">Getting Started</a> ·
  <a href="OPERATIONS.md">Operations</a> ·
  <a href="SECURITY_BEST_PRACTICES.md">Security</a> ·
  <a href="CONSTITUTION.md">Constitution</a> ·
  <a href="adr/README.md">ADRs</a> ·
  <a href="playbooks/README.md">Playbooks</a> ·
  <a href="postmortems/README.md">Postmortems</a> ·
  <a href="kb/README.md">Knowledge Base</a> ·
  <a href="api/README.md">API &amp; CLI</a> ·
  <a href="GLOSSARY.md">Glossary</a> ·
  <a href="DOCS_GUIDE.md">Docs Guide</a> ·
  <a href="../README.md">Repository README</a>
</p>

---

## At a Glance

Verified workspace baseline (`Apple M1 Pro`, `arm64`, 10 cores, 16 GB RAM, `rustc 1.88.0`, Node `v26.8.1`):

| Metric | Value | Source |
| :--- | :--- | :--- |
| Crate version & binaries | **v1.0.0** (`2021` edition · **`14.3 MiB`** `full` · **`4.55 MiB`** `constrained` · **`2.42 MiB`** `micro-edge` · `115–476 µs` `--headless-probe`) | [`Cargo.toml`](../Cargo.toml) |
| Architectural zones | **5** (`PLUMBING`, `DOMAIN`, `INFRASTRUCTURE`, `CORE`, `UI`) · **`99%+` Stability** (`0` blocking violations) | [`stability.config.json`](../stability.config.json) |
| Active Rust source surface | **`133`** HTTP routes (`99` core + `15` exposure control + `9` Setup/Portability + `10` quarantined extensions) · `26` test targets | [`src/lib.rs`](../src/lib.rs) · `npm run joy-check` |
| Persistent SQLite WAL pool | **7** core stores · **Opportunistic Group-Commit WAL** (`1W + 4R`) + optional **Multi-Tenant WAL Pods** (`MEOW96_SQLITE_SHARDS=2..16`) · `0o600` perms + `PRAGMA secure_delete = ON` | [`src/infrastructure/sqlite_store/mod.rs`](../src/infrastructure/sqlite_store/mod.rs) · [`ADR-0003`](adr/0003-sqlite-wal-rw-split-pool-and-persistence.md) |
| Cloudflare Edge & D1 | **7** consolidated SQL migrations (`0001..0007`) · **16-shard** `CommerceCoordinationDO` + `BreakwaterExposureDO` · 2-tier L1 RAM + PoP `caches.default` (`edge_cache.ts`) · `8/8` tests PASS | [`cloudflare/migrations/`](../cloudflare/migrations/0001_meow96_tenants_auth.sql) |
| Multi-Tenant React 19 Web App | **Customer Storefront**, **Visual Storefront Config & Themes**, **Merchant Console** & **Platform Admin** · **`11 MiB`** `dist/` (`2.1 MiB` WebP media) · `19` i18n locales · **`266/266`** tests + `tsc && vite build` PASS | [`frontend/src/App.tsx`](../frontend/src/App.tsx) |
| Live HTTP throughput (`--release`) | **`78.3K` Read RPS** (RAM) · **`52.2K` Read RPS** (WAL4) · **`66.6K` Chk RPS** (`22,191` ord/s RAM) · **`4,332.5`** ord/s (1-DB WAL) · **`5,341.5`** ord/s (4-Pod WAL) | [`tests/empirical_bench_suite.rs`](../tests/empirical_bench_suite.rs) |
| Live Payment Exposure Controls | **`\$0`** default live allowance · Direct-Liability Connect (`controller[losses][payments]=stripe`) · split-tender cash-refund caps · **`22/22`** safety suite tests PASS | [`tests/project_breakwater_suite.rs`](../tests/project_breakwater_suite.rs) · [`SECURITY_BEST_PRACTICES.md`](SECURITY_BEST_PRACTICES.md) |
| Security & governance audit | **`0`** blocking Trust Scan findings · **`0`** boundary violations · **`0`** unbounded caches · **`0`** Clippy warnings (`-D warnings`) | `npm run trust:scan` · `npm run meow:doctor` |
| ADRs / Playbooks / Postmortems | **5** ADRs (`ADR-0001..0005`) · **3** Playbooks (`PB-001..003`) · **3** Postmortems (`PM-001..003`) | [`adr/README.md`](adr/README.md) · [`playbooks/README.md`](playbooks/README.md) · [`postmortems/README.md`](postmortems/README.md) |

---

## Documentation Architecture (Diátaxis + Institutional Memory)

| Quadrant / Pillar | Purpose | Entry Hub |
| :--- | :--- | :--- |
| **1. Tutorials (Learning)** | 10-minute walkthrough from clone to `verify`, SQLite WAL server, benchmarks & UI | [Getting Started](GETTING_STARTED.md) |
| **2. Playbooks (How-To / Incident)** | Step-by-step triage and recovery runbooks (`PB-001..003`) | [Playbooks Hub](playbooks/README.md) · [Operations Runbook](OPERATIONS.md) |
| **3. Reference (Information)** | HTTP `/api/v1/*` routes (`133`), CLI modes, environment variables, and formal `I*` contracts | [API & CLI Hub](api/README.md) · [`src/domain/interfaces/mod.rs`](../src/domain/interfaces/mod.rs) |
| **4. Explanation (Architecture & Philosophy)** | 5-Zone Joyzoning blueprint, whitepaper, philosophy & visual gallery | [Architecture](ARCHITECTURE.md) · [Whitepaper](WHITEPAPER.md) · [Philosophy](PHILOSOPHY.md) |
| **5. ADRs (Decision Provenance)** | Immutable MADR records (`ADR-0001..0005`) capturing *why* key choices were made | [ADR Registry](adr/README.md) |
| **6. Postmortems (Reliability Memory)** | Blameless SRE postmortems (`PM-001..003`) turning ceiling discoveries into permanent guards | [Postmortems Hub](postmortems/README.md) |
| **7. Knowledge Base (Symptom Memory)** | Symptom → Root Cause → Fix lookup matrix & technical edge-case FAQ | [Knowledge Base Hub](kb/README.md) |

```mermaid
flowchart TB
  HUB["docs/README.md (Central Hub)"]
  HUB --> TUT["Tutorials: GETTING_STARTED.md"]
  HUB --> OPS["How-To: OPERATIONS.md & playbooks/"]
  HUB --> REF["Reference: api/ & GLOSSARY.md"]
  HUB --> EXP["Explanation: ARCHITECTURE.md, WHITEPAPER.md, visuals/"]
  HUB --> ADR["Provenance: adr/ (ADR-0001..0005)"]
  HUB --> PM["Reliability: postmortems/ (PM-001..003)"]
  HUB --> KB["Symptoms: kb/ (Matrix & FAQ)"]
```

---

## Reading Paths by Audience

| Audience | Recommended Order |
| :--- | :--- |
| **New Engineer** | [GETTING_STARTED.md](GETTING_STARTED.md) → [CONSTITUTION.md](CONSTITUTION.md) → [ARCHITECTURE.md](ARCHITECTURE.md) → [GLOSSARY.md](GLOSSARY.md) |
| **On-Call SRE / Operator** | [OPERATIONS.md](OPERATIONS.md) → [playbooks/README.md](playbooks/README.md) → [kb/symptom-diagnosis-matrix.md](kb/symptom-diagnosis-matrix.md) → [SECURITY_BEST_PRACTICES.md](SECURITY_BEST_PRACTICES.md) |
| **Security Reviewer** | [SECURITY_BEST_PRACTICES.md](SECURITY_BEST_PRACTICES.md) → [ADR-0004](adr/0004-non-hol-outbox-dns-rebinding-ssrf-and-stripe-sandbox.md) → [PM-002](postmortems/PM-002-outbox-hol-blocking-and-dns-rebinding-ssrf.md) → [`SECURITY.md`](../SECURITY.md) |
| **Stakeholder / Architect** | [WHITEPAPER.md](WHITEPAPER.md) → [ARCHITECTURE.md](ARCHITECTURE.md) → [adr/README.md](adr/README.md) → [PHILOSOPHY.md](PHILOSOPHY.md) |
| **Maintainer / Contributor** | [`CONTRIBUTING.md`](../CONTRIBUTING.md) → [MAINTAINER.md](MAINTAINER.md) → [DOCS_GUIDE.md](DOCS_GUIDE.md) → [CODE_TO_DOC_MAP.md](CODE_TO_DOC_MAP.md) → [`AGENTS.md`](../AGENTS.md) · [`GOVERNANCE.md`](../GOVERNANCE.md) |
| **Community, Licensing & Support** | [`LICENSE`](../LICENSE) · [`NOTICE`](../NOTICE) · [`SECURITY.md`](../SECURITY.md) · [`CODE_OF_CONDUCT.md`](../CODE_OF_CONDUCT.md) · [`SUPPORT.md`](../SUPPORT.md) · [`ROADMAP.md`](../ROADMAP.md) · [`CHANGELOG.md`](../CHANGELOG.md) |
