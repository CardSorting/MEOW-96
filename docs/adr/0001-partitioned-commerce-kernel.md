<!-- [LAYER: UI] -->
# ADR-0001: Partitioned Multi-Tenant Commerce Aggregates & 6-Lane Bulkhead Isolation

- **Status**: Accepted
- **Date**: 2026-12-26

## Context

In monolithic multi-tenant commerce designs, tenant state (`products`, `inventory`, `reservations`, `orders`, `payments`, `promotions`, `audit`) commonly resides inside a single serialized state document guarded by a coarse per-site mutex (`site_lock`), forcing cart mutations to share `WorkloadLane::Checkout` permits with payment finalization.

## Decision

1. Partition commerce storage into seven orthogonal domain ports (`ITenantStore`, `ICatalogStore`, `IInventoryStore`, `ICartStore`, `IOrderStore`, `IPromotionStore`, `ILedgerStore`) plus `IPaymentGateway`.
2. Track inventory at exact `(tenant_id, product_id, variant_id, warehouse_id)` granularity under a 64-stripe ascending lock order with a min-heap TTL expiry index.
3. Separate `WorkloadLane::CartWrite` from `WorkloadLane::Checkout` and add dedicated `ExpressSettling` reserve slots inside `CheckoutAdmissionCoordinator`.
4. Consolidate D1 SQL persistence into four normalized, CHECK-constrained migrations (`0001..0004`).

## Consequences

- Catalog reads, cart reads, and cart writes never contend with checkout stock reservations or payment settlement.
- Sold-out variants fast-fail in O(1) RAM without starving sibling in-stock variants or consuming checkout permits.
- Every layer stays strictly Joyzoned and under Tier-1 module size caps.
