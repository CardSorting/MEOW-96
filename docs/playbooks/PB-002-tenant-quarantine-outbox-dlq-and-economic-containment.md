<!-- [LAYER: UI] -->
# PB-002: Tenant Quarantine, Economic Containment, Outbox DLQ & Snapshot v4 Recovery

- **Status:** Operational
- **Owner:** Commerce SRE / Platform Operations

## 1. Emergency Tenant Quarantine (Noisy Neighbor / Abuse Isolation)

Suspend a single misbehaving tenant without impacting any other store:

```bash
curl -X POST "$BASE/api/v1/tenants/$TENANT_ID/status" \
  -H "Authorization: Bearer $PLATFORM_ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"status":"suspended","reason":"abuse_containment"}'
```

Verify that all mutations for `$TENANT_ID` return `403` while sibling tenants continue checking out unaffected.

## 2. Reversible CAS Economic Containment Policy

Throttle standard checkouts or pause new carts with optimistic concurrency (`expected_revision`):

```bash
# Inspect current revision
curl "$BASE/api/v1/sre/containment"

# Shed 50% of uncharged Standard checkouts while protecting ExpressSettling paid buyers
curl -X PUT "$BASE/api/v1/sre/containment" \
  -H "Authorization: Bearer $PLATFORM_ADMIN_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"expected_revision":0,"emergency_shed_percent":50,"reason":"flash_drop_protection"}'
```

## 3. Signed Commerce Outbox Dead-Letter Queue (DLQ) Triage & Replay

Events failing `5` consecutive `POST /events/:event_id/nack` calls automatically transition to `dead_lettered: true`:

```bash
# Inspect unacknowledged / dead-lettered events
curl "$BASE/api/v1/stores/$SLUG/events?only_unacked=true" \
  -H "Authorization: Bearer $TENANT_OWNER_TOKEN"

# Reset delivery_attempts=0 and dead_lettered=false once downstream consumer recovers
curl -X POST "$BASE/api/v1/stores/$SLUG/events/$EVENT_ID/replay" \
  -H "Authorization: Bearer $TENANT_OWNER_TOKEN"
```

## 4. Zero-Truncation Snapshot v4 Export & Crash Recovery

Trigger an atomic SHA-256-sealed Snapshot v4 flush (preserves >500 orders/ops, hash-chained journals, per-customer promo usage counters, and BYOC shipping vault):

```bash
curl -X POST "$BASE/api/v1/sre/snapshot" \
  -H "Authorization: Bearer $PLATFORM_ADMIN_TOKEN"
```

On restart, set `MEOW96_SNAPSHOT_PATH=/path/to/snapshot.json` so `src/main.rs` verifies the SHA-256 digest in constant time and restores 100% of durable state before serving traffic.

Related: [PB-001](PB-001-checkout-swarm-and-settlement-recovery.md) · [ADR-0002](../adr/0002-fair-checkout-admission-and-edge-cart-coherence.md) · [Operations Runbook](../OPERATIONS.md).
