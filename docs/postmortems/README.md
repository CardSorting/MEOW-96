<!-- [LAYER: UI] -->
# Blameless Engineering Postmortems

<p align="center">
  <a href="../README.md">Docs Hub</a> ·
  <a href="../adr/README.md">ADRs</a> ·
  <a href="../playbooks/README.md">Playbooks</a> ·
  <a href="../kb/README.md">Knowledge Base</a>
</p>

Closed-loop engineering memory turning every discovered ceiling or hardening gap into a permanent code guard, regression test, and ADR. New entries copy [`0000-postmortem-template.md`](0000-postmortem-template.md).

---

## Postmortem Registry

| ID | Summary | Permanent Fix & Guard | Linked ADR |
| :--- | :--- | :--- | :--- |
| [0000](0000-postmortem-template.md) | Postmortem Template | — | — |
| [PM-001](PM-001-single-mutex-sqlite-and-volatile-core-stores.md) | Single-mutex SQLite serialization & volatile core stores | Fixed-size 4-reader WAL split pool + `SqliteTenantStore` / `SqliteCatalogStore` / `SqlitePromotionStore` | [ADR-0003](../adr/0003-sqlite-wal-rw-split-pool-and-persistence.md) |
| [PM-002](PM-002-outbox-hol-blocking-and-dns-rebinding-ssrf.md) | Sequential outbox HoL blocking & hostname-only SSRF check | `JoinSet` + `Semaphore(16)` fan-out + connect-time `is_forbidden_ssrf_ip` DNS check | [ADR-0004](../adr/0004-non-hol-outbox-dns-rebinding-ssrf-and-stripe-sandbox.md) |
| [PM-003](PM-003-debug-mode-soak-and-main-complexity-outlier.md) | Debug-mode soak baseline & `main()` complexity outlier | `--release` `empirical_bench_suite` matrix + extracted `run_serve()` (`outliers = 0`) | [ADR-0001](../adr/0001-partitioned-commerce-kernel.md) |
