<!-- [LAYER: UI] -->
# PM-002: Sequential Outbox HoL Blocking & Hostname-Only SSRF Check

- **Status**: Resolved
- **Date**: 2026-12-27
- **Linked ADR / Playbook**: [ADR-0004](../adr/0004-non-hol-outbox-dns-rebinding-ssrf-and-stripe-sandbox.md) · [PB-003](../playbooks/PB-003-sqlite-wal-recovery-and-outbox-ssrf-triage.md)

## Summary

The initial `OutboxWebhookDispatcher` iterated tenants sequentially and relied solely on string-level URL validation. A single slow or timing-out merchant endpoint could head-of-line block every other tenant's webhook deliveries, and DNS rebinding or IPv4-mapped IPv6 addresses (`::ffff:127.0.0.1`) could bypass hostname-only checks.

## Root Cause

1. Sequential `for tenant` loop coupled latency across unrelated tenants.
2. URL string checks inspect the literal hostname before DNS resolution, missing rebinding to private/loopback/metadata IPs.

## Remediation

- Converted `dispatch_once` in [`src/infrastructure/outbox_dispatcher.rs`](../../src/infrastructure/outbox_dispatcher.rs) to bounded concurrent `JoinSet` + `Semaphore(16)` fan-out.
- Added connect-time `tokio::net::lookup_host` verification via `is_forbidden_ssrf_ip` covering loopback, RFC1918, CGNAT (`100.64.0.0/10`), link-local (`169.254.0.0/16`, `fe80::/10`), ULA (`fc00::/7`), unspecified, multicast, and IPv4-mapped IPv6.

## Verification & Regression Guard

- `cargo test --test convergence_production_suite` asserts **11 blocked private/rebinding IPs** and **3 allowed public IPs**, plus live HMAC delivery, exponential backoff, and DLQ transition.
- `npm run trust:scan` passes with `0` findings.
