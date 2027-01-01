<!-- [LAYER: UI] -->
# Operations Runbook

<p align="center">
  <a href="README.md">Docs Hub</a> ·
  <a href="playbooks/README.md">Playbooks Hub</a> ·
  <a href="api/http-and-cli.md">API &amp; CLI</a> ·
  <a href="SECURITY_BEST_PRACTICES.md">Security</a> ·
  <a href="MAINTAINER.md">Maintainer Guide</a>
</p>

Day-2 execution modes, environment controls, `sk_live_*` boot safety guards, background loops, telemetry endpoints, and graceful shutdown procedures for **MEOW96**.

---

## 1. CLI Operating Modes

| Mode | Command | Purpose |
| :--- | :--- | :--- |
| **Demo** | `cargo run` | End-to-end verification demo (tenant → catalog → stock → checkout → ledger proof) |
| **Server** | `cargo run --release -- serve [--bind HOST:PORT] [--resource-profile desktop\|constrained\|micro-edge]` | Axum HTTP server (`133` routes) + `OutboxWebhookDispatcher` + `RuntimeSweeper` + first-run `/setup` banner |
| **Headless Probe** | `meow96 --headless-probe [--resource-profile ...]` | Synchronous `< 0.5 ms` JSON capability & degraded-fallback probe executed before Tokio runtime initialization |
| **Setup Check** | `cargo run -- setup-check` | Prints WordPress-style preflight readiness JSON & Single-Tenant vs. Multi-Tenant obligation disclosures |
| **Doctor** | `cargo run -- doctor .` | Native embedded `MEOW-JOY` 5-pillar workspace diagnostic JSON |
| **Audit** | `cargo run -- audit .` | Native embedded `MEOW-JOY` architectural & rot audit JSON |
| **Trust Scan** | `cargo run -- trust-scan .` | Native embedded `MEOW-JOY` security scan JSON |
| **Docs Check** | `cargo run -- docs-check .` | Native embedded `MEOW-JOY` markdown header & link check JSON |
| **Public Surface Audit** | `npm run verify:public` | Zero-dependency public exposure & leak firewall check |

---

## 2. Production Environment Controls

| Variable | Default | Clamped / Valid Range | Operational Effect |
| :--- | :--- | :--- | :--- |
| `MEOW96_BIND` | `127.0.0.1:8080` | `host:port` | TCP bind address for Axum HTTP server |
| `MEOW96_SQLITE_PATH` | *(unset → in-memory)* | Writable file path (`0o600`) | Enables 7-store SQLite WAL Group-Commit + R/W Split Pool (`1` writer + `1..8` RO WAL readers, `PRAGMA secure_delete = ON`, `wal_autocheckpoint = 4096`). **Mandatory when `sk_live_*` is loaded.** |
| `MEOW96_SQLITE_SHARDS` | `1` | `1..=16` | Enables Multi-Tenant Partitioned SQLite WAL Pods (`SqlitePodCluster`, shard 0 at `MEOW96_SQLITE_PATH`, shards `1..N-1` at `<path>.shard{k}`). Honored by `serve`, `setup-check`, and `portability-manifest`. |
| `MEOW96_RESOURCE_PROFILE` | Auto from compile features | `desktop` \| `constrained` \| `micro-edge` | Tunes memory budget (`512` / `128` / `48` MiB), cart shard caps, rate-limit caps, HTTP body limits, timeouts, and SQLite reader pool size |
| `MEOW96_SNAPSHOT_PATH` | *(unset → disabled)* | Writable file path (`0o600`, `<= 64 MiB`) | Restores Snapshot v4 at boot and flushes atomically via unique temp+rename on `Ctrl+C` shutdown |
| `MEOW96_DEPLOYMENT_MODE` | *(unset → selectable in `/setup`, default `single_tenant`)* | `single_tenant` \| `multi_tenant` | Pins deployment topology (`single_tenant` locks `max_tenants = 1`; `multi_tenant` enables marketplace hosting) |
| `MEOW96_SETUP_TOKEN` | *(unset)* | High-entropy secret | Protects one-shot `POST /api/v1/setup/initialize` on public/cloud deploys (hashed via SHA-256 at boot; required via body or `X-Setup-Token`) |
| `MEOW96_INTERNAL_SECRET` | *(unset)* | `>= 16` chars recommended | Constant-time `X-Internal-Secret` auth for scheduled SRE sweeps, `/metrics`, `/api/v1/sre/diagnostics`, and `/api/v1/sre/governance`. **Mandatory for non-loopback `sk_live_*` binds.** Stripped on public Cloudflare Worker ingress. |
| `MEOW96_TEST_CHECKOUT_ONLY` | *(unset → Live exposure default with `\$0` cap)* | `1` to force `TestSandbox` | Runs server in explicit sandbox-only mode. **Forbidden (`FATAL`) when `sk_live_*` is loaded.** |
| `MEOW96_STRIPE_SECRET_KEY` | *(unset → simulated)* | Non-empty Stripe secret | Switches `PaymentRail::Stripe` to `StripeSandboxPaymentGateway` over HTTPS/TLS (`Policy::none()`). Live payments still fail closed at `\$0` until an operator activates a funded pilot. |
| `MEOW96_STRIPE_API_BASE` | `https://api.stripe.com` | `https://` (loopback `http://` only for local mock tests) | Overrides Stripe endpoint; non-loopback cleartext `http://` is rejected |
| `MEOW96_OUTBOX_POLL_MS` | `2000` | `250..=60000` ms | Poll interval for non-HoL background `OutboxWebhookDispatcher` |
| `MEOW96_SWEEP_INTERVAL_MS` | `15000` | `1000..=300000` ms | Poll interval for `IoCycleGuard`-bounded `RuntimeSweeper` |
| `MEOW96_WORKSPACE_ROOT` | `.` | Directory path | Root workspace inspected by `GET /api/v1/sre/governance` |
| `MEOW96_SOAK_SECS` | `2` | `1..=600` s | Duration override for `npm run soak` / `convergence_production_suite` |
| `MEOW96_SOAK_CONCURRENCY` | `8` | `1..=64` workers | Concurrency override for `npm run soak` |

---

## 3. Fail-Closed `sk_live_*` Boot Guard (`validate_live_serve_safety`)

Before binding any HTTP listener, `run_serve()` in [`src/main.rs`](../src/main.rs) refuses startup if `MEOW96_STRIPE_SECRET_KEY` begins with `sk_live_` and **any** of the following hold:
1. `MEOW96_TEST_CHECKOUT_ONLY=1` is set (prevents accidental sandbox bypass with a live key).
2. `MEOW96_SQLITE_PATH` is unset or empty (prevents volatile in-memory exposure state across restarts).
3. `MEOW96_BIND` is non-loopback and `MEOW96_INTERNAL_SECRET` is unset or shorter than `16` characters.

---

## 4. Background Loops & Graceful Shutdown

When `meow96 serve` boots (`run_serve()` in [`src/main.rs`](../src/main.rs)), it starts three coordinated runtimes sharing one `tokio::sync::watch` shutdown signal:

1. **Axum HTTP Router** (`build_router(kernel)`) serving `133` routes with a `1 MiB` body limit and full security headers.
2. **Non-HoL `OutboxWebhookDispatcher`** polling pending tenant events concurrently (`JoinSet` + `Semaphore(16)`), enforcing IP-pinned DNS-rebinding SSRF checks (`resolve_to_addrs`), HMAC-SHA256 signing, exponential backoff, and DLQ transition at `MAX_OUTBOX_DELIVERY_ATTEMPTS = 5`.
3. **Background `RuntimeSweeper`** calling `run_maintenance_sweep(3_600, 86_400)` under `IoCycleGuard` to release expired inventory holds, evict stale guest/member carts, and prune expired rate-limit buckets.

On `Ctrl+C`, the shutdown handler broadcasts `true` on `shutdown_tx` (stopping both background tasks cleanly) and atomically writes Snapshot v4 (`0o600`, unique temp file + rename) if `MEOW96_SNAPSHOT_PATH` is configured.

---

## 5. Telemetry & Incident Routing

- **Live Exposure Status (`PlatformAdmin`)**: `GET /api/v1/breakwater/status` & `GET /api/v1/breakwater/policy`.
- **Emergency Global Live Stop (`PlatformAdmin`)**: `POST /api/v1/breakwater/stop/global` & `POST /api/v1/breakwater/rollback`.
- **Live JSON Diagnostics** *(auth-gated in Live mode or when `MEOW96_INTERNAL_SECRET` is set)*: `GET /api/v1/sre/diagnostics`.
- **Prometheus / OpenMetrics** *(auth-gated in Live mode or when `MEOW96_INTERNAL_SECRET` is set)*: `GET /metrics` (0.0.4 text format).
- **Native Governance** *(`PlatformAdmin` or `X-Internal-Secret`)*: `GET /api/v1/sre/governance`.
- **Economic Containment** *(`PlatformAdmin`)*: `GET/PUT /api/v1/sre/containment` (CAS-revisioned `pause_checkouts`, `pause_new_carts`, `emergency_shed_percent`).
- **Triage Playbooks**: [PB-001](playbooks/PB-001-checkout-swarm-and-settlement-recovery.md) · [PB-002](playbooks/PB-002-tenant-quarantine-outbox-dlq-and-economic-containment.md) · [PB-003](playbooks/PB-003-sqlite-wal-recovery-and-outbox-ssrf-triage.md).
