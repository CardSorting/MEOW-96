<!-- [LAYER: UI] -->
# ADR-0002: Fair Checkout Admission, 6-Lane Bulkheads & Zero-Trust Edge Cart Coherence

- **Status:** Accepted
- **Date:** 2026-12-27
- **Scope:** `src/core/{bulkhead,checkout_admission,commerce_cart,commerce_checkout}.rs`, `cloudflare/src/{worker,worker_cart_edge,coordination_do}.ts`

## Context

Under flash-drop commerce spikes, two coupled failure modes occur if shopping-cart reads/writes share queues with checkout settlement:
1. Uncharged speculators exhaust checkout permits and starve buyers who already hold an authorized/captured `PaymentIntent`.
2. Naive edge caching of authenticated carts risks either stale `409 Conflict` / price-drift responses or cross-user cache collisions if JWT headers are naively truncated.

## Decision

1. **6-Lane Adaptive Workload Isolation**: Separate `CartRead`, `CartWrite`, `Checkout`, `PaymentWebhook`, `CatalogRead`, and `AdminControl` into independent Netflix Gradient2 + AIMD + Half-Open bulkheads with per-tenant fairness caps.
2. **ExpressSettling Checkout Reserve**: Reserve dedicated admission slots for buyers holding a verified `Authorized`/`Captured` `PaymentIntent`, and bypass probabilistic `emergency_shed_percent` containment for `ExpressSettling` buyers.
3. **Lock-Free O(1) Variant-Aware Sold-Out Preflight**: Deflect provably sold-out carts before acquiring any `CheckoutAdmission` or `WorkloadLane::Checkout` permit.
4. **Zero-Trust Edge Cache Keys & Coherence**:
   - Hash full Bearer tokens with `SHA-256` (`bearer:<sha256[0..32]>`) in [`cloudflare/src/worker.ts`](../../cloudflare/src/worker.ts) so identical JWT prefixes never collide.
   - Scope D1 `order_tracking_cache` by `(tenant_id = slug, order_id, tracking_token_hash)` and immediately purge on webhooks, cancellations, fulfillment updates, refunds, RMAs, and chargeback disputes.
   - Shard Durable Object rate limiting across 16 FNV-1a buckets with `SEC-703` in-memory alarm coalescing.

## Consequences

- Quiet tenants remain completely isolated during a noisy neighbor's flash drop.
- Paid buyers settle deterministically even under 100% standard-traffic saturation.
- Zero AI/inference routing or token-metering overhead exists on any commerce hot path.

Related: [ADR-0001](0001-partitioned-commerce-kernel.md) · [Architecture](../ARCHITECTURE.md) · [PB-001](../playbooks/PB-001-checkout-swarm-and-settlement-recovery.md) · [PB-002](../playbooks/PB-002-tenant-quarantine-outbox-dlq-and-economic-containment.md).
