<!-- [LAYER: UI] -->
<!-- [DOC-VERSION: v1.0.0] -->
# Security Policy

## Supported Versions

| Component / Profile | Version | Supported |
| :--- | :--- | :---: |
| Rust Commerce Kernel (`full`, `constrained`, `micro-edge`) | `1.0.x` (`main`) | Yes |
| Cloudflare Worker, 16-Shard DO & D1 Migrations (`cloudflare/`) | `1.0.x` (`main`) | Yes |
| Multi-Tenant React 19 Web Application (`frontend/`) | `1.0.x` (`main`) | Yes |
| Embedded `meow-joy` Governance Crate (`crates/meow-joy`) | `2.0.x` (`main`) | Yes |

---

## Reporting a Vulnerability

**Please do NOT open a public GitHub issue for suspected security vulnerabilities, financial-exposure bypasses, or payment/ledger integrity bugs.**

Report vulnerabilities privately through **GitHub Private Vulnerability Reporting / Security Advisories** (Security tab → *Report a vulnerability*) or via private maintainer channels listed in [`SUPPORT.md`](SUPPORT.md).

Please include:
1. Affected layer/component (Rust kernel, payment exposure controls, SQLite WAL store, Cloudflare Worker/DO, or React 19 frontend).
2. Minimal proof-of-concept reproduction or failing test case.
3. Financial, tenant-isolation, or data-exposure impact assessment.

### Response Targets
- **Initial acknowledgment**: within **48 hours**
- **Triage & severity classification**: within **5 business days**
- **Coordinated fix & advisory publication**: target **14 days** for High/Critical issues

---

## Security Architecture & Verified Invariants

`MEOW96` enforces defense-in-depth across financial liability, tenant isolation, and network boundaries:
- **Fail-Closed Live Payment Controls**: `\$0` default live seller exposure budget, `PlatformAdmin`-only pilot activation, Stripe Direct-Liability Connect provisioning (`controller[losses][payments]=stripe`, `controller[fees][payer]=account`), split-tender refund caps (`gateway_refunded_minor`), deadlock-free `lock_keys_ordered` money serialization, and dispute/reversal auto-quarantine.
- **Auth, SSRF & Transport Perimeter**: SHA-256 hashed Bearer tokens at rest, connect-time DNS-rebinding SSRF IP pinning (`resolve_to_addrs`), webhook HMAC replay windows, fail-closed `validate_live_serve_safety` live boot guard, per-request deadlines, and full `HSTS`/`CSP`/`nosniff`/`DENY` headers.
- **Durable Storage Custody**: SQLite `0o600` permissions + `PRAGMA secure_delete = ON`, atomic `0o600` SHA-256 snapshot store (`<= 64 MiB` read bound), redacted webhook secrets, and isolated extension databases.

For production hardening checklists and incident playbooks, see [`docs/SECURITY_BEST_PRACTICES.md`](docs/SECURITY_BEST_PRACTICES.md), [`docs/OPERATIONS.md`](docs/OPERATIONS.md), and [`docs/playbooks/README.md`](docs/playbooks/README.md).
