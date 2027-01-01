<!-- [LAYER: UI] -->
# ADR-0004: Non-HoL Outbox Dispatcher, DNS-Rebinding SSRF Guard & Stripe Sandbox

- **Status**: Accepted
- **Date**: 2026-12-27
- **Zone(s)**: `INFRASTRUCTURE`, `UI`

## Context

Webhook verification on inbound callbacks was already cryptographically verified, and `reqwest` was present in `Cargo.toml`, yet outbound Stripe settlement and merchant webhook delivery lacked live HTTP adapters. Furthermore, naive sequential webhook loops allow one slow merchant to head-of-line block all tenants, and hostname-only URL validation is vulnerable to DNS rebinding and IPv4-mapped IPv6 bypasses (`::ffff:127.0.0.1`).

## Decision

1. **`StripeSandboxPaymentGateway`** ([`src/infrastructure/stripe_sandbox.rs`](../../src/infrastructure/stripe_sandbox.rs)): Live `reqwest` (`rustls-tls`) adapter implementing `IPaymentGateway` for `/v1/payment_intents`, `/v1/payment_intents/:id/confirm`, and `/v1/refunds` with `Bearer` auth, `Idempotency-Key` headers, `Policy::none()` zero redirects, and a bounded `256`-slot worker queue. Activated via `MEOW96_STRIPE_SECRET_KEY`.
2. **`OutboxWebhookDispatcher`** ([`src/infrastructure/outbox_dispatcher.rs`](../../src/infrastructure/outbox_dispatcher.rs)): Bounded concurrent `JoinSet` + `Semaphore(16)` fan-out across tenants (non-HoL), HMAC-SHA256 `X-MEOW96-Signature` signing, exponential backoff → DLQ at `MAX_OUTBOX_DELIVERY_ATTEMPTS = 5`, and **connect-time `tokio::net::lookup_host` SSRF verification** via `is_forbidden_ssrf_ip` (blocking loopback, RFC1918, CGNAT `100.64.0.0/10`, link-local, ULA `fc00::/7`, unspecified, multicast, and IPv4-mapped IPv6).
3. Background `OutboxWebhookDispatcher` and `RuntimeSweeper` spawned on `meow96 serve` with graceful `tokio::sync::watch` shutdown in [`src/main.rs`](../../src/main.rs).

## Consequences

### Positive
- Real end-to-end outbound settlement & signed webhook delivery with zero risk of cross-tenant HoL stalls.
- Blocks DNS-rebinding and IPv4-mapped IPv6 SSRF pivots at connect time without relying on redirects.

### Trade-offs & Limitations
- Connect-time DNS lookup protects against static/rebound records, though enterprise deployments should also pair egress firewall rules at the VPC/container layer.
- `allow_loopback_for_tests` must remain `false` in production (default).

## Verification

- `cargo test --test convergence_production_suite` (`stripe_sandbox_gateway_executes_real_http_settle_and_refund`, `outbox_webhook_dispatcher_delivers_verifies_hmac_backs_off_and_enforces_ssrf`)
- `npm run trust:scan` (`0` findings)
