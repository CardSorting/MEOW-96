<!-- [LAYER: UI] -->
# Symptom Diagnosis Matrix

<p align="center">
  <a href="README.md">Knowledge Base</a> ·
  <a href="../playbooks/README.md">Playbooks</a> ·
  <a href="../OPERATIONS.md">Operations</a>
</p>

| Symptom | Likely Root Cause | Immediate Fix / Command | Playbook / ADR |
| :--- | :--- | :--- | :--- |
| `HTTP 409 Conflict` on cart update | Optimistic CAS version mismatch (concurrent tab/device) | Re-fetch cart & retry (`ClientCartKernel` handles automatically) | [ADR-0002](../adr/0002-fair-checkout-admission-and-edge-cart-coherence.md) |
| `HTTP 429` / `CapacityGlobalSaturated` | Flash-drop surge hit `CheckoutAdmissionCoordinator` limit | Honor jittered `Retry-After`; paid buyers pass via `ExpressSettling` | [PB-001](../playbooks/PB-001-checkout-swarm-and-settlement-recovery.md) |
| `HTTP 202 Ambiguous` on checkout | Gateway timed out after dispatch | Do **not** blind-retry; reconcile via signed webhook or order status | [PB-001](../playbooks/PB-001-checkout-swarm-and-settlement-recovery.md) |
| `dns-rebinding SSRF guard blocked resolved IP` | Webhook resolves to loopback, RFC1918, CGNAT, link-local, ULA, or `::ffff:*` | Point merchant URL to public HTTPS endpoint, then `/events/:id/replay` | [PB-003](../playbooks/PB-003-sqlite-wal-recovery-and-outbox-ssrf-triage.md) |
| `dead_lettered: true` on outbox event | Exhausted `MAX_OUTBOX_DELIVERY_ATTEMPTS = 5` | Fix receiver, inspect `last_error`, call `POST .../events/:id/replay` | [PB-002](../playbooks/PB-002-tenant-quarantine-outbox-dlq-and-economic-containment.md) |
| `MEOW96_SQLITE_PATH` busy / high p99 | Single writer saturated on heavy bursts | Inspect `GET /api/v1/sre/diagnostics`; enable `MEOW96_SQLITE_SHARDS=4` or distributed DB adapter | [ADR-0003](../adr/0003-sqlite-wal-rw-split-pool-and-persistence.md) |
| `npm run arch:verify` flags `unbounded_state` | Mutable `Vec`/`HashMap` added without fixed cap or eviction | Use bounded fixed array or explicit cap + eviction | [CONSTITUTION](../CONSTITUTION.md) |
| `npm run trust:scan` flags `SEC-001` | Literal key-like string (`sk_test_...`, `Bearer ...`) in code/docs | Use env vars (`"$STRIPE_SANDBOX_KEY"`) or runtime UUID fixtures | [SECURITY_BEST_PRACTICES](../SECURITY_BEST_PRACTICES.md) |
| `FATAL: MEOW96_SQLITE_PATH is mandatory...` or `MEOW96_INTERNAL_SECRET` at boot | `sk_live_*` key loaded without durable SQLite, with `MEOW96_TEST_CHECKOUT_ONLY=1`, or non-loopback without `>= 16`-char internal secret | Configure `MEOW96_SQLITE_PATH`, unset `MEOW96_TEST_CHECKOUT_ONLY`, set `MEOW96_INTERNAL_SECRET` | [OPERATIONS](../OPERATIONS.md) |
| `HTTP 403` `global_live_suspended_default_zero` or `not approved for live payments` | Default `\$0` live allowance is active, pilot expired, or seller lacks operator approval | Keep OFF for R&D, or activate funded pilot (`POST /api/v1/breakwater/pilot`) & approve seller | [SECURITY_BEST_PRACTICES](../SECURITY_BEST_PRACTICES.md) |
| `HTTP 403` `direct_charge_payout_forbidden` | Platform payout requested for a `DirectChargeVerified` merchant | Connected seller receives payouts directly from Stripe on their own account; do not issue platform payouts | [SECURITY_BEST_PRACTICES](../SECURITY_BEST_PRACTICES.md) |
| `HTTP 403` `unverified_listing_cap_reached` | Unapproved Live seller exceeded unverified catalog cap | Complete operator live merchant approval before adding extra listings | [SECURITY_BEST_PRACTICES](../SECURITY_BEST_PRACTICES.md) |
| `HTTP 403` `payment_intent belongs to a different buyer scope` or `HTTP 409` `already settled` | Cross-buyer `payment_intent_id` reuse or replay of an already-bound/captured intent | Create a fresh payment intent under the caller's own `owner_scope` | [SECURITY_BEST_PRACTICES](../SECURITY_BEST_PRACTICES.md) |
| `HTTP 400` `invalid X-Guest-Token` or `invalid path traversal segment` | Guest token outside `6..=128` `[A-Za-z0-9._:-]` or encoded `..`/`%2f`/`%252e%252e` on `/api/*` | Generate compliant UUID/hex guest token and clean canonical API path | [SECURITY_BEST_PRACTICES](../SECURITY_BEST_PRACTICES.md) |
| `HTTP 503` `breakwater_route_disabled` | Request hit a disabled legacy `/v1/cms/sites/*` payment route at the Cloudflare edge | Migrate client to MEOW96 `/api/v1/stores/:slug/*` routes | [API Reference](../api/http-and-cli.md) |
