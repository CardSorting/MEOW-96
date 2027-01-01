<!-- [LAYER: UI] -->
# PB-003: SQLite WAL Recovery & Outbox SSRF Triage

<p align="center">
  <a href="README.md">Playbooks Hub</a> ·
  <a href="../OPERATIONS.md">Operations</a> ·
  <a href="../SECURITY_BEST_PRACTICES.md">Security</a> ·
  <a href="../adr/0003-sqlite-wal-rw-split-pool-and-persistence.md">ADR-0003</a> ·
  <a href="../adr/0004-non-hol-outbox-dns-rebinding-ssrf-and-stripe-sandbox.md">ADR-0004</a>
</p>

## Trigger Symptoms

1. `sqlite busy` / slow checkout writes (`p99 > 50 ms`) when `MEOW96_SQLITE_PATH` is enabled.
2. Outbox event repeatedly nacked with `dns-rebinding SSRF guard blocked resolved IP` or `webhook target host is blocked`.
3. Cold restart verification after crash or Snapshot v4 fallback.

---

## Procedure A — Verify SQLite WAL Integrity & Restart Health

1. Confirm WAL sidecar files exist next to `MEOW96_SQLITE_PATH` (`*.sqlite-wal`, `*.sqlite-shm`) and disk has headroom.
2. Run conservation & ledger verification against the restarted instance:
   ```bash
   curl -s http://127.0.0.1:8080/api/v1/sre/diagnostics | jq '.inventory_conservation, .work_reconciliation'
   ```
3. Run the deterministic restart verification test locally if validating a build:
   ```bash
   cargo test --test convergence_production_suite sqlite_wal_adapters_persist_orders_inventory_and_ledger_across_restart
   ```
4. For read-heavy spikes, verify reads are hitting the 4-reader pool (`PRAGMA query_only = ON` in [`src/infrastructure/sqlite_store/mod.rs`](../../src/infrastructure/sqlite_store/mod.rs)).

---

## Procedure B — Triage Blocked Outbox Webhooks (SSRF Guard)

1. Inspect pending/dead-lettered events via `GET /api/v1/stores/:slug/events` (staff bearer token).
2. If `last_error` cites `dns-rebinding SSRF guard blocked resolved IP`:
   - Confirm the merchant's target URL uses `https://` with zero embedded `@` credentials.
   - Check DNS resolution — `is_forbidden_ssrf_ip` blocks loopback (`127.0.0.0/8`, `::1`), RFC1918 (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), CGNAT (`100.64.0.0/10`), link-local (`169.254.0.0/16`, `fe80::/10`), ULA (`fc00::/7`), and IPv4-mapped IPv6 (`::ffff:*`).
   - Once the merchant corrects DNS to a routable public IP, replay the event via `POST /api/v1/stores/:slug/events/:event_id/replay`.

## Escalation

If `inventory_conservation.healthy` is `false` or ledger chain verification fails, immediately enable `pause_checkouts: true` via [PB-002](PB-002-tenant-quarantine-outbox-dlq-and-economic-containment.md) and capture a Snapshot v4 backup before modifying any database file.
