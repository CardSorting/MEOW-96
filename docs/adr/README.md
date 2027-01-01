<!-- [LAYER: UI] -->
# Architecture Decision Records (ADRs)

<p align="center">
  <a href="../README.md">Docs Hub</a> ·
  <a href="../DOCS_GUIDE.md">Docs Guide</a> ·
  <a href="../playbooks/README.md">Playbooks</a> ·
  <a href="../postmortems/README.md">Postmortems</a> ·
  <a href="../CONSTITUTION.md">Constitution</a>
</p>

Immutable **MADR** decision provenance records explaining *why* **MEOW96** is architected the way it is. New decisions start from [`0000-adr-template.md`](0000-adr-template.md).

---

## Decision Registry

| ADR | Title | Status | Key Modules |
| :--- | :--- | :---: | :--- |
| [0000](0000-adr-template.md) | ADR Template | Template | — |
| [ADR-0001](0001-partitioned-commerce-kernel.md) | Partitioned Commerce Kernel & 5-Zone Joyzoning | Accepted | [`src/lib.rs`](../../src/lib.rs), [`src/infrastructure/`](../../src/infrastructure/mod.rs) |
| [ADR-0002](0002-fair-checkout-admission-and-edge-cart-coherence.md) | Fair Checkout Admission & Edge Cart Coherence | Accepted | [`src/core/checkout_admission.rs`](../../src/core/checkout_admission.rs), [`cloudflare/`](../../cloudflare/src/worker.ts) |
| [ADR-0003](0003-sqlite-wal-rw-split-pool-and-persistence.md) | 6-Store SQLite WAL Read/Write Split Pool (`1W + 4R`) | Accepted | [`src/infrastructure/sqlite_store/mod.rs`](../../src/infrastructure/sqlite_store/mod.rs) |
| [ADR-0004](0004-non-hol-outbox-dns-rebinding-ssrf-and-stripe-sandbox.md) | Non-HoL Outbox Dispatcher, DNS-Rebinding SSRF Guard & Stripe Sandbox | Accepted | [`outbox_dispatcher.rs`](../../src/infrastructure/outbox_dispatcher.rs), [`stripe_sandbox.rs`](../../src/infrastructure/stripe_sandbox.rs) |
| [ADR-0005](0005-quarantined-creator-extensions-and-brand-distillation.md) | Quarantined Creator Extensions & Frontend Brand Distillation | Accepted | [`src/domain/extensions/mod.rs`](../../src/domain/extensions/mod.rs), [`src/infrastructure/extensions/mod.rs`](../../src/infrastructure/extensions/mod.rs), [`src/ui/extensions/mod.rs`](../../src/ui/extensions/mod.rs) |

```mermaid
flowchart LR
  A1["ADR-0001: Partitioned I* Kernel"] --> A2["ADR-0002: Fair Admission & Edge"]
  A1 --> A3["ADR-0003: SQLite WAL R/W4 Pool"]
  A1 --> A4["ADR-0004: Non-HoL Outbox & Stripe"]
  A1 --> A5["ADR-0005: Quarantined Extensions & Brand"]
```

## Lifecycle Rules

1. Number sequentially (`0006-...md`).
2. Never delete an accepted ADR; mark it `Superseded by ADR-XXXX`.
3. Every ADR MUST contain `## Context`, `## Decision`, `## Consequences`, and `## Verification`.
