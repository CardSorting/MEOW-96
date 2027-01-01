<!-- [LAYER: UI] -->
# PB-001: Checkout Swarm Saturation, Ambiguous Settlement & Quarantine Recovery Playbook

## 1. Flash-Drop Saturation Triage

1. Inspect live kernel diagnostics: `GET /api/v1/sre/diagnostics`.
2. Check `lanes` for `checkout` vs `cart_write` saturation and `circuit_state` (`closed` / `open` / `half_open`).
3. Confirm `checkout_admission.admitted_express_total` continues advancing for already-paid buyers and `permits_acquired_total == permits_released_total` (zero permit leaks).
4. Verify `inventory_conservation.healthy == true`.

## 2. Reconciling Ambiguous Payment Timeouts

1. Ambiguous checkouts place orders in `status = "pending"`, `payment_status = "ambiguous"`, retain active inventory soft-holds, and mark the work key `UncertainNeedsReconcile`.
2. Deliver the signed provider webhook to `POST /api/v1/webhooks/payments` with `x-meow96-signature` (`HMAC-SHA256(webhook_secret, "{timestamp}.{raw_body}")`).
3. Confirm `target_status = "captured"` commits the held stock, transitions the order to `confirmed`, posts the balanced double-entry journal entry, and reconciles the work coordinator receipt.
4. Confirm `target_status = "failed"` or `"voided"` releases active stock holds and cancels the order cleanly.

## 3. Emergency Tenant Quarantine & Ledger Audit

1. Quarantine an abusive or compromised tenant immediately:
   `POST /api/v1/tenants/:tenant_id/status` with `{"status": "quarantined", "reason": "incident_id"}`.
2. Trigger an immediate bounded maintenance sweep:
   `POST /api/v1/sre/sweep` with `{"max_guest_idle_secs": 1800, "max_member_idle_secs": 86400}`.
3. Verify cryptographic ledger integrity for the tenant:
   `GET /api/v1/stores/:slug/ledger/verify` and assert `valid == true`.
