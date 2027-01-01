<!-- [LAYER: UI] -->
# ADR-0005: Quarantined Creator Extensions & Frontend Brand Distillation

- **Status:** Accepted
- **Date:** 2026-12-27
- **Deciders:** MEOW96 Core Architecture

## Context

MEOW96's primary value proposition is an independent, high-reliability multi-tenant storefront platform with direct Stripe payouts, zero-oversell flash drops, BYOC shipping & local delivery routes, instant digital downloads, and exact penny-accurate refunds. Alongside core commerce, creators also use four optional engagement features inherited from the storefront suite:

1. **Micro-Apps & Browser Games** (HTML5/WASM demos & interactive apps)
2. **Linktree NFC / Link-in-Bio** (bounded 24-link bio hubs & NFC NDEF tap URLs)
3. **Paid DMs** (creator inbox & fan commission messages)
4. **Music Streaming** (albums, tracks, and previewable audio playlists)

Mixing these creator-experience features into `CommerceKernel`, the 6-store SQLite WAL pool, or the 64-stripe inventory/checkout hot path would introduce unnecessary lock contention, bloated state surfaces, and maintenance coupling on critical checkout passes. At the same time, the frontend landing surface needed to distill its messaging to match real backend capabilities while adopting MEOW96's playful **Creme & Orange Nekomimi** brand identity (inspired by MEOW/ACC).

## Decision

1. **Strict Backend Quarantine Across Dedicated Directories (5-Zone Joyzoning Compliant):**
   - **Domain (`0% I/O`):** [`src/domain/extensions/mod.rs`](../../src/domain/extensions/mod.rs) defines pure models (`MicroAppListing`, `BioProfileConfig`, `PaidDmMessage`, `MusicAlbum`, `ExtensionQuarantineStatus`) and the `IExtensionHub` trait, re-exported via [`src/domain/interfaces/mod.rs`](../../src/domain/interfaces/mod.rs).
   - **Infrastructure (Bounded & Isolated):** [`src/infrastructure/extensions/mod.rs`](../../src/infrastructure/extensions/mod.rs) implements `QuarantinedExtensionsStore` using strictly bounded `SharedState` maps with deterministic FIFO eviction (`MAX_STORES = 256`, `MAX_EXTENSION_ITEMS_PER_STORE = 64`, `MAX_BIO_LINKS = 24`, `MAX_NFC_NDEF_BYTES = 256`). It shares **zero locks, zero SQLite pools, and zero bulkheads** with `CommerceKernel`.
   - **Core Coordinator:** [`src/core/extensions/mod.rs`](../../src/core/extensions/mod.rs) exposes `ExtensionCoordinator` bound strictly to `Arc<dyn IExtensionHub>` and constructed independently via `build_extension_coordinator()` in [`src/lib.rs`](../../src/lib.rs).
   - **Isolated HTTP Sub-Router:** [`src/ui/extensions/mod.rs`](../../src/ui/extensions/mod.rs) mounts all four features under `/api/v1/extensions/*` with its own Axum state (`with_state(coordinator)`), nested into [`src/ui/router.rs`](../../src/ui/router.rs) *after* `.with_state(kernel)`.
   - **Operational Transparency:** `GET /api/v1/extensions/status` returns a live `ExtensionQuarantineStatus` report asserting `isolated: true` and `coupled_to_commerce_kernel: false` alongside per-feature bounded counts.

2. **Frontend Brand & Value-Proposition Distillation:**
   - Rebrand the React 19 frontend to **MEOW96** in a warm **Creme & Tangerine-Orange** palette with self-hosted `Fredoka`, `Nunito`, `Archivo`, and `Red Hat Mono` typography, `Meow96Mark`, and bespoke chibi nekomimi mascot callouts & interactive easter eggs ([`DESIGN.md`](../../DESIGN.md)).
   - Retain the original merchant/storefront value proposition (*own your storefront, keep more of every sale, direct Stripe payouts, start free as a private draft, export anytime*) backed strictly by implemented backend routes.
   - Present the four quarantined creator extensions in their own dedicated **"Quarantined Creator Extensions · Zero Checkout Coupling"** showcase band on the landing page so operators and merchants see clearly that optional engagement features cannot degrade checkout reliability.

## Consequences

- **Positive:**
  - Critical commerce passes (`CartWrite`, `Checkout`, `ExpressSettling`, 64-stripe inventory locks, SHA-256 ledger commits) remain 100% insulated from creator-extension traffic, state growth, and code churn.
  - Creator extensions remain operable, testable, and independently evolvable (or swappable to dedicated persistence behind `IExtensionHub`) without touching `CommerceKernel`.
  - Strict 5-Zone Joyzoning conformance remains at `0` blocking violations (`99%` Stability Index).
- **Trade-offs:**
  - Quarantined extension records currently use bounded in-memory FIFO storage (`QuarantinedExtensionsStore`); durable persistence for extensions will plug behind `IExtensionHub` in a future adapter without modifying core or UI routes.

## Verification

- `cargo test --test extensions_quarantine_suite` ([`tests/extensions_quarantine_suite.rs`](../../tests/extensions_quarantine_suite.rs)) exercises all four quarantined extension routes (`micro-apps`, `linktree-nfc`, `paid-dms`, `music`), verifies `coupled_to_commerce_kernel == false`, and confirms core `/healthz` independence.
- `cargo clippy --all-targets --no-deps -- -D warnings` passes with `0` warnings.
- `npm run joy-check` passes with `0` blocking violations (`SOVEREIGN`).
- `cd frontend && npm test && npm run build` passes (`252/252` tests + production Vite build).
