<!-- [LAYER: UI] -->
# MEOW96 Engineering Philosophy

## 1. Hyper-Distillation as Force Multiplication

Complexity is not capability. Stripping away orthogonal AI inference, blog engines, and microapp runtimes did not shrink MEOW96's commerce power—it exposed the true bottlenecks of multi-tenant commerce and let us harden every single millimeter of the checkout funnel.

## 2. Fixed-Floor Invariants

MEOW96 refuses to trade one failure mode for another:
- **Zero Joyzoning boundary violations** (`PLUMBING` → `DOMAIN` ← `INFRASTRUCTURE` → `CORE` → `UI`).
- **Zero unbounded mutable collections** in Rust, Cloudflare Durable Objects, Workers, or React.
- **Zero wall-clock sleep races in tests**: concurrency proofs use deterministic Tokio `Barrier`s and Promise gates (`leaderEntered` / `leaderGate`).
- **Zero silent drift**: both physical inventory (`ConservationReport`) and financial ledgers (`LedgerVerificationReport`) are machine-verifiable invariants run on every maintenance sweep.

## 3. Finding and Raising the Ceiling

When our own 16-shard Durable Object test revealed that raw 32-bit FNV-1a modulo 16 only populated 8 of 16 shards for sequential tenant/IP keys, we did not loosen the assertion—we added a Murmur3 `fmix32` avalanche finalizer and proved uniform spread. Raising the ceiling means trusting empirical measurements over assumptions every single time.
