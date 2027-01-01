<!-- [LAYER: UI] -->
<!-- [DOC-VERSION: v1.0.0] -->
## Summary

<!-- Briefly describe what this PR changes and why. -->

## Motivation & Context

<!-- Link related issue(s), ADR(s), or postmortem(s). -->
- Fixes #

## Architectural & Runtime Impact

- **Joyzoning Layer(s) touched**: `[ ] PLUMBING` `[ ] DOMAIN` `[ ] INFRASTRUCTURE` `[ ] CORE` `[ ] UI`
- **Subsystems touched**: `[ ] Rust Kernel` `[ ] SQLite WAL / Snapshot` `[ ] Live Exposure Controls / Stripe` `[ ] Cloudflare Worker / D1 / DO` `[ ] React 19 Frontend` `[ ] Embedded MEOW-JOY`
- **New or updated ADR**: `N/A` or link to `docs/adr/XXXX-*.md`

## Invariant Checklist

- [ ] Integer-only `Money` & Hamilton `0¢` drift math preserved
- [ ] Inventory conservation & deadlock-free `lock_keys_ordered` preserved
- [ ] Connect-time DNS-rebinding SSRF pinning, `0o600` storage & fail-closed live boot safety preserved
- [ ] Every modified/new source & Markdown file carries a valid `[LAYER: <ZONE>]` header
- [ ] Updated relevant docs & [`docs/CODE_TO_DOC_MAP.md`](../docs/CODE_TO_DOC_MAP.md)

## Verification Evidence

```text
# Paste post-final-edit outputs for:
# - npm run verify
# - cargo clippy --no-default-features --features constrained -- -D warnings
# - cargo clippy --no-default-features --features micro-edge -- -D warnings
```
