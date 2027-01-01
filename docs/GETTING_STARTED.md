<!-- [LAYER: UI] -->
# Getting Started — 10-Minute Hands-On Tutorial

<p align="center">
  <a href="README.md">Docs Hub</a> ·
  <a href="OPERATIONS.md">Operations</a> ·
  <a href="CONSTITUTION.md">Constitution</a> ·
  <a href="api/http-and-cli.md">API &amp; CLI</a> ·
  <a href="kb/faq-and-edge-cases.md">FAQ</a>
</p>

Go from a fresh clone to running the full **13-gate verification**, a **persistent 6-store SQLite WAL server**, the **React 19 Operate console**, and the **release benchmark matrix** in under 10 minutes — with zero external Redis, Postgres, or cloud accounts required.

---

## Prerequisites

- **Rust stable (`1.80+`)** (`rustc --version`)
- **Node.js `>= 22`** (`node --version`) and `npm`

---

## Step 1 — Run the Zero-Key Interactive Kernel Demo (1 min)

```bash
cargo run
```

Creates a demo tenant, seeds variant stock, adds items to a sharded cart, executes checkout, and prints `conservation_healthy=true ledger_valid=true`.

## Step 2 — Run the 13-Gate Multi-Runtime Verification Suite (2 min)

```bash
npm run verify
```

Verifies Joyzoning (`99%+`, `0` blocking violations), MEOW-JOY 5-pillar Doctor, Trust Security Scan, Architecture Verify, Docs Integrity, Public Surface Guard, Portable Trinity, Rust `fmt` + `clippy` + all 26 test targets (including `22/22` live exposure safety proofs, `CountingAlloc` zero-alloc + Group-Commit ACID & 4-pod tests, and deterministic fuzzers), Cloudflare Worker/DO/D1 (`8/8`, migrations `0001..0007`), and Frontend unit tests (`266/266`) + `tsc && vite build`.

You can also run the public exposure firewall check directly:

```bash
npm run verify:public
```

## Step 3 — Start a Persistent SQLite WAL Server & Complete the 5-Minute WordPress-Style Setup (2 min)

```bash
MEOW96_BIND=127.0.0.1:8080 \
MEOW96_SQLITE_PATH=./.data/meow96.sqlite \
MEOW96_INTERNAL_SECRET="$MEOW96_INTERNAL_SECRET" \
MEOW96_SETUP_TOKEN="$MEOW96_SETUP_TOKEN" \
MEOW96_OUTBOX_POLL_MS=2000 \
MEOW96_SWEEP_INTERVAL_MS=15000 \
  cargo run --release -- serve
```

> **WordPress-Style Single-Tenant vs. Multi-Tenant Setup (`/setup`):**
> On first boot, MEOW96 opens its one-shot **5-Minute Deployment Installer** at `/setup` (API: `GET /api/v1/setup/status`, `POST /api/v1/setup/initialize`, CLI preflight: `cargo run -- setup-check`).
> - **`single_tenant` (Recommended Default for Store Owners & Solo Devs):** Locks the server to **1 primary store** (`POST /api/v1/tenants` returns `403` for extra stores) with **zero third-party seller fraud exposure**.
> - **`multi_tenant` (Marketplace Operators):** Allows up to `4,096` isolated storefronts and requires explicit acknowledgement of default-`\$0` live allowance controls, Stripe Connect liability, KYC/KYB, and dispute obligations.
> - You can pin the topology via `MEOW96_DEPLOYMENT_MODE=single_tenant|multi_tenant` or deliberately upgrade later as `PlatformAdmin` via `PUT /api/v1/setup/mode`. Once completed, `/api/v1/setup/initialize` permanently locks (`409 Conflict`).
> - **Live Safety Default:** By default `serve` runs with live payment exposure controls active and **`\$0` global live budget**. Set `MEOW96_TEST_CHECKOUT_ONLY=1` only for local simulated R&D; startup fails closed (`FATAL`) if a live Stripe key (`sk_live_*`) is loaded alongside `MEOW96_TEST_CHECKOUT_ONLY=1`, without `MEOW96_SQLITE_PATH`, or on a non-loopback bind without `MEOW96_INTERNAL_SECRET` (`>= 16` chars).

In a second terminal, confirm live diagnostics, Prometheus metrics, and native governance (passing `X-Internal-Secret` whenever `MEOW96_INTERNAL_SECRET` is configured or in Live mode):

```bash
curl -s -H "X-Internal-Secret: $MEOW96_INTERNAL_SECRET" http://127.0.0.1:8080/api/v1/sre/diagnostics | jq .
curl -s -H "X-Internal-Secret: $MEOW96_INTERNAL_SECRET" http://127.0.0.1:8080/metrics | head -n 20
curl -s -H "X-Internal-Secret: $MEOW96_INTERNAL_SECRET" http://127.0.0.1:8080/api/v1/sre/governance | jq .
```

Press `Ctrl+C` to trigger graceful shutdown (stopping the outbox dispatcher, background sweeper, and flushing Snapshot v4 with `0o600` perms if `MEOW96_SNAPSHOT_PATH` is set). Restart with the exact same `MEOW96_SQLITE_PATH` — all 7 core stores (tenants, catalog, promotions, orders, inventory, hash-chained ledger, and Breakwater exposure state) survive untouched.

## Step 4 — Optional: Attach Live Stripe Sandbox Mode

Set `MEOW96_STRIPE_SECRET_KEY` (and optionally `MEOW96_STRIPE_API_BASE`) before running `serve` to replace the default `SimulatedPaymentGateway` on `PaymentRail::Stripe` with the live `reqwest` TLS [`StripeSandboxPaymentGateway`](../src/infrastructure/stripe_sandbox.rs).

## Step 5 — Launch the 3-Tab React 19 Operate Console (2 min)

```bash
npm --prefix frontend install   # first time only
npm --prefix frontend run dev
```

Explore **Storefront & Checkout**, **Merchant Ops** (payouts, risk, CRM, bundles, routes, webhooks), and **SRE & MEOW-JOY Telemetry**.

## Step 6 — Reproduce the Local Release Benchmark Matrix (2 min)

```bash
cargo test --release --test empirical_bench_suite -- --ignored --nocapture
```

Prints exact Apple/Linux hardware measurements for Hamilton 5-way allocation, 64-stripe inventory, SHA-256 ledger append/verify, 50-buyer flash drop, pure catalog reads, In-Memory vs. single-DB SQLite WAL Group-Commit checkout matrices, and 4-pod multi-tenant SQLite WAL checkout throughput.

For constrained-edge deployments (`2.42–4.55 MiB` binaries, `48–128 MiB` RAM budgets, `< 0.5 ms` `--headless-probe`), build with `--profile release-edge --no-default-features --features micro-edge` (or `constrained`) or use [`Dockerfile.micro`](../Dockerfile.micro).

## Next Steps

- Understand the rules: [CONSTITUTION.md](CONSTITUTION.md)
- Operate in production: [OPERATIONS.md](OPERATIONS.md)
- Troubleshoot an issue: [kb/symptom-diagnosis-matrix.md](kb/symptom-diagnosis-matrix.md)
