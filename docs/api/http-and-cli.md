<!-- [LAYER: UI] -->
# HTTP API, CLI & Environment Reference

<p align="center">
  <a href="README.md">API Hub</a> ·
  <a href="../OPERATIONS.md">Operations</a> ·
  <a href="../SECURITY_BEST_PRACTICES.md">Security</a> ·
  <a href="../adr/0004-non-hol-outbox-dns-rebinding-ssrf-and-stripe-sandbox.md">ADR-0004</a>
</p>

Exhaustive surface summary matching [`src/ui/router.rs`](../../src/ui/router.rs) (`99` core commerce routes) + [`src/ui/breakwater_api.rs`](../../src/ui/breakwater_api.rs) (`15` live exposure control routes) + [`src/ui/setup_api.rs`](../../src/ui/setup_api.rs) (`9` WordPress-style deployment setup, vertical blueprints & portability routes) + [`src/ui/extensions/mod.rs`](../../src/ui/extensions/mod.rs) (`10` quarantined extension directory, isolated SQLite persistence & portability routes) = **`133` Axum routes** and [`src/main.rs`](../../src/main.rs).

---

## 1. CLI Subcommands

| Invocation | Description |
| :--- | :--- |
| `cargo run` | Runs the built-in end-to-end verification demo (`conservation_healthy=true`, `ledger_valid=true`) |
| `cargo run --release -- serve [--bind HOST:PORT] [--resource-profile desktop\|constrained\|micro-edge]` | Starts Axum HTTP server (`133` routes) + `OutboxWebhookDispatcher` + `RuntimeSweeper` + physically isolated `.extensions.sqlite` WAL store |
| `meow96 --headless-probe [--resource-profile ...]` | Runs synchronous `< 0.5 ms` JSON capability & degraded-fallback probe before Tokio runtime startup |
| `cargo run -- setup-check` | Prints WordPress-style deployment preflight checks, installation status, and Single/Multi-Tenant obligation disclosures as JSON |
| `cargo run -- blueprints` | Prints all 6 declarative vertical commerce blueprints (`meow96-blueprint.v1`) as JSON |
| `cargo run -- portability-manifest` | Prints live Site Health, Four Freedoms of Sovereign Commerce, and conservation manifest as JSON |
| `cargo run -- doctor [PATH]` | Runs native `MEOW-JOY` 5-pillar diagnostic and prints JSON |
| `cargo run -- audit [PATH]` | Runs native `MEOW-JOY` architecture/rot audit and prints JSON |
| `cargo run -- trust-scan [PATH]` | Runs native `MEOW-JOY` security scan and prints JSON |
| `cargo run -- docs-check [PATH]` | Runs native `MEOW-JOY` markdown header & link check and prints JSON |
| `npm run verify:public` | Runs zero-dependency public surface & exposure firewall check |

---

## 2. HTTP Route Groups (`133` Routes Total)

| Domain Group | Base Prefix | Key Capabilities & Security Guards |
| :--- | :--- | :--- |
| **Deployment Setup, Blueprints & Portability** | `/api/v1/setup/*`, `/api/v1/stores/:slug/blueprints/apply`, `/api/v1/portability/*` | Secret-free preflight & Single/Multi-Tenant obligation disclosures (`GET /setup/status`), 6 declarative vertical commerce blueprints (`GET /setup/blueprints`, atomic `blueprint_id` seed on `POST /setup/initialize`, `POST /stores/:slug/blueprints/apply`), reserved-slug guard, `PlatformAdmin`-only `PUT /setup/mode`, plus SHA-256 Snapshot v4 portability (`GET /portability/manifest`, `GET /portability/export`, `POST /portability/verify`, `POST /portability/import`) |
| **Storefront & Catalog** | `/api/v1/stores/:slug/products`, `/bundles` | Search, pagination, variants, price books, O(1) availability, product bundles; listing cap on unapproved Live sellers; material price/currency/active edits auto-invalidate live listing approval |
| **Cart & Self-Service** | `/api/v1/stores/:slug/cart*`, `/orders/:id/*` | 16-shard CAS cart (`MAX_LINES = 50`, `MAX_LINE_QTY = 999`, `<= 10` promos, currency parity on merge), Saved-for-Later, signed abandoned-cart recovery, tax preview, promo validation, rate-limited anti-enumeration order tracking (`no-store`), split-tender-safe buyer self-cancel & receipts |
| **Checkout & Payments** | `/api/v1/stores/:slug/payment-intents`, `/checkout`, `/webhooks/payments` | Server-derived Live intent totals; single-use buyer-bound `payment_intent_id`; deadlock-free `lock_keys_ordered` checkout & promo serialization; split-tender store credit + gateway settlement; Stripe/NOWPayments/Adyen HMAC webhooks with `±300s` replay window, negative-amount rejection, per-order lock & credit restore on `Failed`/`Voided` |
| **Live Exposure Control Plane** | `/api/v1/breakwater/*`, `/api/v1/webhooks/breakwater` | `PlatformAdmin`-only (`14` routes): `/status`, `/policy`, `/audit`, `/pilot`, `/rollback`, `/stop/global`, `/merchants/:slug`, `/merchants/:slug/approval`, `/merchants/:slug/stop`, `/merchants/:slug/quarantine`, `/reconcile/reservation`, `/incidents`, `/incidents/:case_id/adjustments`, `/incidents/reconcile`; plus signed `/api/v1/webhooks/breakwater` (`256 KiB` cap, 1-strike auto-quarantine on `DisputeOpened`/`DisputeLost`/`TransferReversalFailed`) |
| **Inventory & Fulfillment** | `/api/v1/stores/:slug/inventory*`, `/shipments*`, `/shipping/*` | 64-stripe stock sets & cross-tenant-guarded transfers, carrier shipments/checkpoints, BYOC carrier credential vault, rate quotes, idempotent labels (blocked on unpaid orders) |
| **Local Commerce & Routes** | `/api/v1/stores/:slug/local-commerce/*` | BOPIS pickup, rate-limited local delivery quotes, 2-Opt route optimization, constant-time driver token rotation |
| **Financials, RMAs & CRM** | `/api/v1/stores/:slug/payouts*`, `/returns*`, `/customers*`, `/gift-cards*` | Ledger balances (`50,000`-entry read cap), overdraft- & risk-guarded payouts (blocked on `DirectChargeVerified`), deadlock-free RMAs (`lock_keys_ordered` + duplicate `line_id` rejection), `PlatformAdmin`-gated Live disputes, `StripedLocks`-serialized gift cards, split-tender-capped refunds, customer LTV CRM, order notes |
| **Risk, Billing & Outbox** | `/api/v1/stores/:slug/risk/*`, `/billing/*`, `/webhooks/endpoints`, `/events*` | Deterministic merchant risk underwriting (fail-closed on missing Live billing profile) + overrides, anti-self-attestation billing profile, IP-pinned SSRF-guarded webhook subscriptions, outbox ack/nack/DLQ/replay |
| **SRE, Metrics & Governance** | `/api/v1/sre/*`, `/metrics`, `/api/v1/tenants*` | 6-lane bulkhead diagnostics, CAS economic containment, Prometheus `0.0.4` `/metrics` & `/api/v1/sre/diagnostics` (auth-gated in Live mode or when `MEOW96_INTERNAL_SECRET` is set), `PlatformAdmin`/internal `/api/v1/sre/governance` & `/sweep`, redacted `webhook_secret` on tenant list/status |
| **Quarantined Creator Extensions & Isolated SQLite** | `/api/v1/extensions/*` | Zero-coupling isolated sub-router ([ADR-0005](../adr/0005-quarantined-creator-extensions-and-brand-distillation.md)) backed by physically separate `.extensions.sqlite` WAL file (`MEOW96_EXTENSIONS_SQLITE_PATH`): `/status`, `/directory` (SHA-256 manifests), `/portability/{export,import}` (`PlatformAdmin`), `/stores/:slug/installed[/:extension_id]`, `/stores/:slug/{micro-apps,linktree-nfc,paid-dms,music}`; `https://`-only URLs, payload caps & tenant-scoped RBAC on writes in Live mode |

---

## 3. Perimeter Headers, Limits & Token Rules

- **Request Body Limits:** `1 MiB` global Axum `DefaultBodyLimit`; `256 KiB` cap on `/api/v1/webhooks/breakwater`.
- **Mandatory Security Headers (Origin & Edge):** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Strict-Transport-Security: max-age=63072000; includeSubDomains`, `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` (origin), `Permissions-Policy: camera=(), microphone=(), geolocation=()`, `Cache-Control: no-store` on sensitive/stateful JSON responses.
- **Buyer Scope Tokens:** `Authorization: Bearer <token>` (SHA-256 hashed at rest in `TenantRegistryStore` & `SqliteTenantStore`) OR `X-Guest-Token` / `X-Cart-Token` validated at both Cloudflare edge and Rust origin (`6..=128` chars of `[A-Za-z0-9._:-]`; invalid tokens return `400 Bad Request`).
- **Cloudflare Edge Ingress:** Canonicalizes all route paths (`canonicalizeEdgePath`), returns `503 breakwater_route_disabled` on disabled legacy payment routes, returns `400` on single/double-encoded traversal on `/api/*`, and strips untrusted client-supplied `x-internal-secret` before forwarding to origin.

---

## 4. Environment Variables

See [OPERATIONS.md](../OPERATIONS.md#2-production-environment-controls) for the complete default, range, and `sk_live_*` fail-closed boot matrix (`MEOW96_BIND`, `MEOW96_SQLITE_PATH`, `MEOW96_SQLITE_SHARDS`, `MEOW96_RESOURCE_PROFILE`, `MEOW96_SNAPSHOT_PATH`, `MEOW96_INTERNAL_SECRET`, `MEOW96_TEST_CHECKOUT_ONLY`, `MEOW96_STRIPE_SECRET_KEY`, `MEOW96_STRIPE_API_BASE`, `MEOW96_OUTBOX_POLL_MS`, `MEOW96_SWEEP_INTERVAL_MS`, `MEOW96_WORKSPACE_ROOT`, `MEOW96_SOAK_SECS`, `MEOW96_SOAK_CONCURRENCY`).
