<!-- [LAYER: UI] -->
# Operational Playbooks

<p align="center">
  <a href="../README.md">Docs Hub</a> ·
  <a href="../OPERATIONS.md">Operations Runbook</a> ·
  <a href="../kb/symptom-diagnosis-matrix.md">Symptom Matrix</a> ·
  <a href="../postmortems/README.md">Postmortems</a> ·
  <a href="../adr/README.md">ADRs</a>
</p>

Step-by-step incident triage and recovery runbooks for on-call operators and SREs.

---

## 10-Second Triage Router

| Severity | Symptom | Playbook |
| :---: | :--- | :--- |
| **SEV-1** | Checkout `429` burst, `ExpressSettling` pressure, or `PaymentStatus::Ambiguous` (`HTTP 202`) spikes | [PB-001: Checkout Swarm & Settlement Recovery](PB-001-checkout-swarm-and-settlement-recovery.md) |
| **SEV-1** | Abusive tenant, dead-lettered webhook queue (`dead_lettered: true`), or need to pause checkouts | [PB-002: Tenant Quarantine, Outbox DLQ & Economic Containment](PB-002-tenant-quarantine-outbox-dlq-and-economic-containment.md) |
| **SEV-2** | SQLite WAL lock contention / disk full / restart check, or legitimate webhook blocked by SSRF guard | [PB-003: SQLite WAL Recovery & Outbox SSRF Triage](PB-003-sqlite-wal-recovery-and-outbox-ssrf-triage.md) |
