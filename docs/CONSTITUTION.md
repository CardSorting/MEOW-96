<!-- [LAYER: UI] -->
# Constitution — The Five Immutable Laws of MEOW96

<p align="center">
  <a href="README.md">Docs Hub</a> ·
  <a href="ARCHITECTURE.md">Architecture</a> ·
  <a href="DOCS_GUIDE.md">Docs Guide</a> ·
  <a href="MAINTAINER.md">Maintainer Guide</a> ·
  <a href="SECURITY_BEST_PRACTICES.md">Security</a>
</p>

Every architectural change, PR, adapter swap, and automated agent pass in **MEOW96** must uphold these five non-negotiable laws. Any violation blocks `npm run verify`.

---

## Law I — Explicit Zone Declaration (`[LAYER: <ZONE>]`)
Every source file and markdown document MUST begin with a valid `[LAYER: PLUMBING | DOMAIN | INFRASTRUCTURE | CORE | UI]` header matching [`stability.config.json`](../stability.config.json). Untagged files are rejected by `npm run joy-check` and `npm run docs:check`.

## Law II — One-Way Dependency Gravity
Dependencies flow strictly inward and downward:
`UI → CORE → DOMAIN ← INFRASTRUCTURE`, and `PLUMBING` imports nothing from any upper zone. Zero circular imports are permitted anywhere in the repository (`CyclePenalty = 0`).

## Law III — Contractual Sovereignty (`I*` Trait Boundaries)
`CORE` depends strictly on pure trait contracts exported from [`src/domain/interfaces/mod.rs`](../src/domain/interfaces/mod.rs) (`ITenantStore`, `ICatalogStore`, `IInventoryStore`, `ICartStore`, `IPromotionStore`, `IOrderStore`, `ILedgerStore`, `IOpsStore`, `IBreakwaterStore`, `IPaymentGateway`, `IGovernanceAuditor`, `IDurableSnapshotStore`, `IExtensionHub`). Swapping storage engines (e.g. In-Memory → SQLite WAL R/W4) or payment rails (Simulated → live Stripe Sandbox) MUST require **zero changes** in `src/domain/` or `src/core/`.

## Law IV — Explicitly Bounded State, Exposure Caps & Exact Conservation
- Every mutable cache, dedup ring, backoff map, hold history, rate-limit table (`coord_rl`), or reader pool MUST declare an explicit compile-time capacity cap with deterministic eviction (`unbounded_state = 0`).
- Every monetary calculation uses integer minor units (`Money`) and **Hamilton largest-remainder allocation** (`drift_minor = 0`).
- Every live payment defaults to **`\$0` exposure** and requires an atomic `IBreakwaterStore` reservation (`reserved + captured + unknown <= net_funded_budget`), explicit `ConnectChargeMode` (never `type=express` or silent platform-only fallback), and single-use buyer-bound `payment_intent_id`.
- Every split-tender refund caps gateway cash output at `Order::remaining_gateway_refundable_minor()` so store credit can never be laundered to cash.
- Every inventory mutation preserves `0 <= reserved <= on_hand` and `reserved == sum(active_holds)`; every multi-key lock on `money_locks` or inventory `stripes` MUST use `lock_keys_ordered` (never nested `lock_key` calls).
- Every ledger journal enforces `sum(debits) == sum(credits)`, SHA-256 hash-chain continuity, and zero truncation on balance reads (`50,000`-entry limit).

## Law V — Verified Before Claimed
- Never run two Cargo commands concurrently.
- Keep every `src/` module compact (`<= 800` lines) with `0` boundary violations (`npm run arch:verify`).
- All automated gates of `npm run verify` — including `22/22` live exposure safety tests, `8/8` Cloudflare Worker/DO tests, `npm run docs:check`, `npm run verify:public`, and `npm run trust:scan` — must pass before claiming completion.
