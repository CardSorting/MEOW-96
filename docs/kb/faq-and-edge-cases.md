<!-- [LAYER: UI] -->
# FAQ & Edge Cases

<p align="center">
  <a href="README.md">Knowledge Base</a> ·
  <a href="../GETTING_STARTED.md">Getting Started</a> ·
  <a href="../OPERATIONS.md">Operations</a>
</p>

## Should I use SQLite WAL (`MEOW96_SQLITE_PATH`) or In-Memory + Snapshot v4?
Use **`MEOW96_SQLITE_PATH`** for any real single-node deployment: all 7 core stores (including live exposure reservations) survive sudden process kills with `0o600` perms, `PRAGMA secure_delete = ON`, per-transaction WAL durability, and **`52.2K` read RPS / `4,332.5` single-DB (`5,341.5` 4-pod) durable orders/s** locally. Note that `MEOW96_SQLITE_PATH` is **mandatory** whenever a `sk_live_*` Stripe key is loaded (`validate_live_serve_safety`). Combine with `MEOW96_SNAPSHOT_PATH` when you also want `0o600` Snapshot v4 archives of ops collections.

## Why are live seller payments denied (`403`) even after Stripe Connect onboarding completes?
By design (see [Security Best Practices](../SECURITY_BEST_PRACTICES.md)): Stripe Connect onboarding NEVER grants live money-processing privileges. Live payments default to **`\$0` global budget** until an authenticated `PlatformAdmin` explicitly activates a funded pilot (`POST /api/v1/breakwater/pilot`) and approves the merchant (`PUT /api/v1/breakwater/merchants/:slug/approval`) with verified onboarding status and pinned Connect account.

## How does Direct-Liability Connect protect the platform from seller chargebacks?
MEOW96 forbids legacy `type=express` accounts and provisions Direct-Liability accounts (`controller[losses][payments]=stripe`, `controller[fees][payer]=account`), routing `DirectChargeVerified` charges via `Stripe-Account` with mandatory 3DS2 and `application_fee_amount` while disabling platform-controlled payouts — layered on top of operator-controlled caps and 1-strike auto-quarantine. Written Stripe confirmation of `controller.losses.payments = "stripe"` is still required before any live Direct Charge rollout.

## How do split-tender refunds prevent store-credit-to-cash laundering?
`Order::gateway_refunded_minor` tracks gateway cash refunded separately from `store_credit_applied_minor`. Both `refund_order` and `customer_cancel_order` cap gateway/Stripe refunds at `remaining_gateway_refundable_minor()` and return any store-credit portion exclusively to `StoreCreditLiability` via balanced contra legs (`build_order_refund_legs_split`).

## How do I switch from Simulated Stripe to real Stripe Sandbox calls?
Export `MEOW96_STRIPE_SECRET_KEY` (and optionally an `https://` `MEOW96_STRIPE_API_BASE`) before running `cargo run --release -- serve`. No code changes are required — `build_kernel_with_options` swaps `PaymentRail::Stripe` to `StripeSandboxPaymentGateway` behind `IPaymentGateway`. Remember: if you load a `sk_live_*` key, `MEOW96_SQLITE_PATH` is mandatory, `MEOW96_TEST_CHECKOUT_ONLY=1` is forbidden, and non-loopback binds require `MEOW96_INTERNAL_SECRET` (`>= 16` chars).

## Why are `empirical_bench_suite` tests marked `#[ignore]`?
So `npm run verify` completes quickly on every commit without running multi-second load matrices. Run them explicitly whenever benchmarking hardware or tuning adapters:
```bash
cargo test --release --test empirical_bench_suite -- --ignored --nocapture
```

## Can I run two `cargo` commands in parallel?
**No.** Always run Cargo invocations sequentially (see [`AGENTS.md`](../../AGENTS.md)). `npm run verify` enforces strict sequential execution.

## Why does `docs-check` fail on machine-local `file://` links?
Repository docs must remain portable across developer machines, CI, and GitHub. Always use repository-relative links.
