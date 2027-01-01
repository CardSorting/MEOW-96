<!-- [LAYER: UI] -->
<!-- [DOC-VERSION: v1.0.0] -->
# Support & Getting Help

Before opening an issue, run the built-in self-service diagnostics shipped in **MEOW96** — most configuration, database, Breakwater budget, or edge-routing questions can be diagnosed locally in seconds.

---

## 1. 60-Second Self-Service Diagnostics

```bash
# 1. Pre-Tokio < 1 ms binary capability & profile probe
cargo run -- --headless-probe

# 2. Full 5-pillar native MEOW-JOY workspace doctor
npm run meow:doctor

# 3. Full multi-runtime verification (Rust, Cloudflare Worker/D1, React 19 Frontend, Docs, Trust)
npm run verify

# 4. Inspect live deployment setup & SRE diagnostics when running `serve`
curl -s http://127.0.0.1:8080/healthz
curl -s http://127.0.0.1:8080/api/v1/setup/status
```

---

## 2. Where to Look First

| Need | Authoritative Resource |
| :--- | :--- |
| **10-Minute Local Setup & Serving** | [`docs/GETTING_STARTED.md`](docs/GETTING_STARTED.md) |
| **Symptom → Root Cause → Fix Matrix & FAQ** | [`docs/kb/symptom-diagnosis-matrix.md`](docs/kb/symptom-diagnosis-matrix.md) · [`docs/kb/faq-and-edge-cases.md`](docs/kb/faq-and-edge-cases.md) |
| **Production Operations & Security** | [`docs/OPERATIONS.md`](docs/OPERATIONS.md) · [`docs/SECURITY_BEST_PRACTICES.md`](docs/SECURITY_BEST_PRACTICES.md) |
| **Incident Recovery Runbooks (`PB-001`–`PB-004`)** | [`docs/playbooks/README.md`](docs/playbooks/README.md) |
| **Complete HTTP `/api/v1/*` & CLI Reference** | [`docs/api/http-and-cli.md`](docs/api/http-and-cli.md) |

---

## 3. Opening an Issue or Security Report

- **Bug Reports**: Use the [Bug Report template](.github/ISSUE_TEMPLATE/bug_report.yml) and include redacted `--headless-probe` and failing command output.
- **Feature Requests / RFCs**: Use the [Feature Request template](.github/ISSUE_TEMPLATE/feature_request.yml) and review [`ROADMAP.md`](ROADMAP.md) and [`docs/adr/README.md`](docs/adr/README.md) first.
- **Security & Financial-Exposure Issues**: **Do NOT open a public issue.** Follow [`SECURITY.md`](SECURITY.md) to submit a private GitHub Security Advisory.
