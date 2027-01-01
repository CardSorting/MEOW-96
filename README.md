<!-- [LAYER: UI] -->
# MEOW96: Sovereign Multi-Tenant Commerce Kernel in Rust

<div align="center">

```text
███╗   ███╗███████╗ ██████╗ ██╗    ██╗ █████╗  ██████╗
████╗ ████║██╔════╝██╔═══██╗██║    ██║██╔══██╗██╔════╝
██╔████╔██║█████╗  ██║   ██║██║ █╗ ██║╚██████║███████╗
██║╚██╔╝██║██╔══╝  ██║   ██║██║███╗██║ ╚═══██║██╔═══██╗
██║ ╚═╝ ██║███████╗╚██████╔╝╚███╔███╔╝ █████╔╝╚██████╔╝
╚═╝     ╚═╝╚══════╝ ╚═════╝  ╚══╝╚══╝  ╚════╝  ╚═════╝
```

### An Open Commerce Clearing House by **HEAV3NS** — Experimental Media Lab

[![Rust](https://img.shields.io/badge/Rust-1.80%2B-orange.svg?style=flat-square&logo=rust)](https://www.rust-lang.org)
[![Commerce](https://img.shields.io/badge/Capabilities-48%2F48_Verified-brightgreen.svg?style=flat-square)](docs/ARCHITECTURE.md)
[![Architecture](https://img.shields.io/badge/Joyzoning-100%25_Sovereign-blueviolet.svg?style=flat-square)](docs/ARCHITECTURE.md)
[![Security](https://img.shields.io/badge/Trust_Scan-0_High_Findings_%281,056_Files%29-cyan.svg?style=flat-square)](docs/SECURITY_BEST_PRACTICES.md)
[![Live HTTP](https://img.shields.io/badge/Release_HTTP-66.6K_RPS_%7C_5,342_WAL_Pod_Orders%2Fs-blue.svg?style=flat-square)](#benchmarks)
[![Binary](https://img.shields.io/badge/Binaries-14.3_MB_Full_%7C_2.4_MB_Micro--Edge-teal.svg?style=flat-square)](#quickstart)
[![License](https://img.shields.io/badge/License-Apache_2.0-lightgrey.svg?style=flat-square)](LICENSE)

<p align="center">
  <b>Commerce should not be a rented black box — nor a six-daemon tower waiting to fracture at 3 AM.</b><br/>
  <b>MEOW96</b> is sovereign commerce machinery you can inspect, break, reproduce, and own: a single <b>14.3 MB Rust clearing house</b> (down to <b>2.4 MB <code>micro-edge</code></b> with <code>115–476 µs</code> cold probe), a <b>Cloudflare 16-shard edge ring + PoP Cache API</b>, and a complete <b>React 19 storefront, visual theme builder, merchant console &amp; platform admin</b> — released whole so the world can study what survives contact with reality.<br/>
  <sub><b>Zero oversells</b> (<code>0.73–0.86 ms</code> flash drop) · <b>Zero penny drift</b> (Hamilton + SHA-256 ledger) · <b>Zero external daemons</b> (<code>52.2K</code> WAL read RPS · <code>4,333</code> single-DB / <code>5,342</code> 4-pod WAL orders/s) · <b>0% platform fee</b> (Apache-2.0)</sub>
</p>

</div>

---

## 🧭 Start With What You Came Here to Do

You don't need to read this page like a manual. Jump straight to what matters to you right now:

| Who You Are / What You Want | Jump Right Here | Time Needed |
| :--- | :--- | :---: |
| **Founder, CTO, or Stakeholder** — *"Why choose `MEOW96`? Should we adopt it?"* | [What · Why · How & Decision Tree](#why-meow96) · [Stacked Against Incumbents](#competition) | 2 min |
| **Brand new to `MEOW96`** — *"Show me how it works without jargon."* | [Watch 5 Live Animations](#how-it-works) · [Stakeholder Benchmarks](#benchmarks) | 2 min |
| **Backend / Systems Engineer** — *"Show me exact release numbers & how to run it."* | [Verified Speed & Raw Tables](#benchmarks) · [30-Second Quickstart](#quickstart) | 2 min |
| **Maintainer or Long-Term Adopter** — *"Where does code go, and where is this headed?"* | [Maintainer's 5-Minute Lab](#maintainers) · [Mission, Vision & Roadmap](#roadmap) | 3 min |

---

<a id="why-meow96"></a>
<a id="mission"></a>
## 🎯 Why Choose `MEOW96`? (The What, Why & How in 30 Seconds)

Every commerce team eventually hits the same wall: **closed SaaS platforms tax every dollar of GMV and lock up your ledger**, while **open-source stacks force you to babysit 5+ daemons** (app servers, Postgres, Redis, search clusters, and queue workers) that still oversell drops and leak pennies on partial refunds.

### The What · Why · How Triad

| Question | The Plain-English Answer |
| :--- | :--- |
| **WHAT is `MEOW96`?** | A **sovereign, Apache-2.0 multi-tenant commerce platform** built around a **multi-tier Rust kernel** (`14.3 MB` full, `4.55 MB` constrained, `2.42 MB` `micro-edge` · `133` HTTP routes · `48/48` verified commerce capabilities), paired with a **Cloudflare 16-shard DO + PoP Cache API + D1 (`0001..0007`) edge layer** and a complete **React 19 web app** (`11 MB` dist · `19` i18n locales · `266` tests). |
| **WHY choose us over existing solutions?** | You get **clearing-house reliability without the SaaS tax or daemon sprawl**: **`0%` platform fee**, **`0` external daemons** to start, **`0` oversells** during flash drops (`< 1 ms`), **`4,332.5` single-DB / `5,341.5` 4-pod WAL orders/s**, and **`0¢` penny drift** sealed in a tamper-evident **SHA-256 double-entry ledger**. |
| **HOW does it pull this off?** | Strict **5-Zone Joyzoning** isolates pure commerce math (`0%` I/O, mechanically `T3` zero-alloc gated) from swappable `I*` storage and payment traits. One compiled binary runs **6 adaptive bulkheads**, **`ExpressSettling`** paid-buyer lanes, **64-stripe deadlock-free inventory**, an **Opportunistic Group-Commit SQLite WAL `1W + 4R` pool + optional multi-tenant WAL Pods** (`52.2K` read RPS), and a **non-HoL connect-time SSRF webhook relay** — verified continuously by **13 automated gates**. |

### Four 3 AM Failure Modes `MEOW96` Makes Structurally Impossible

1. **Uncharged browsers starving paid buyers** → Isolated by **6 adaptive bulkheads** + reserved **`ExpressSettling`** checkout slots for verified `PaymentIntent`s.
2. **Multi-SKU deadlocks & flash-drop oversells** → Eliminated by **64-stripe ascending SKU locks** + continuous mathematical `ConservationReport` proofs.
3. **Penny drift on split-tender & partial refunds** → Eliminated by integer-only **`Money`**, **Hamilton largest-remainder allocation** (`0¢` drift), and **SHA-256 hash-chained double-entry books**.
4. **One dying merchant webhook freezing all tenants (or SSRF pivoting)** → Eliminated by **non-HoL concurrent outbox fan-out** (`JoinSet` + DLQ) and **connect-time resolved-IP SSRF checks**.

![MEOW96: Anatomy of a Sovereign Commerce Clearing House — Animated 5-Stage Walkthrough from React 19 + Cloudflare Edge to 6-Lane Bulkheads, 64-Stripe Vault, Hamilton SHA-256 Ledger, SQLite WAL R/W4 Pool, and SSRF-Shielded Outbox](docs/visuals/00_hero_sovereign_clearing_house_v1.0.0.gif)
<p align="center"><sub><i>Watch one paid checkout traverse the entire clearing house: Edge coalescing → ExpressSettling admission → 64-stripe lock proof → Hamilton 0¢ + SHA-256 seal → SQLite WAL R/W4 commit &amp; connect-time SSRF-guarded outbox.</i></sub></p>

<a id="decision-tree"></a>
### 🧭 15-Second Stakeholder Decision Tree: Is `MEOW96` Right for You?

```text
START: What is your #1 commerce priority today?
│
├── 1. "Zero platform fees, own our data & double-entry ledger, launch fast with zero ops sprawl"
│      └── ✅ CHOOSE MEOW96 (Single-Node SQLite WAL R/W4 + React 19 Web App)
│             18 MB binary · 0 external daemons · 2,768 durable orders/s · 45.2K read RPS
│
├── 2. "Multi-tenant SaaS, marketplace, or global storefront with sub-20ms edge browsing & flash drops"
│      └── ✅ CHOOSE MEOW96 + Cloudflare Edge (16-Shard DO + D1 + ExpressSettling)
│             Native tenant RBAC & quarantine · 0.76 ms flash-drop settlement · 0 oversells
│
├── 3. "Embed provable inventory, pricing, tax & double-entry accounting inside our own Rust service"
│      └── ✅ EMBED MEOW96 as a Rust Library (I* Trait Contracts)
│             Swap in your own Postgres/D1/Stripe/Adyen adapters with 0 CORE or DOMAIN changes
│
└── 4. "We need 1,000+ third-party ERP/3PL agency plugins or managed multi-region SaaS SLAs on day 1"
       └── 🤝 USE Shopify Plus / commercetools (or pair MEOW96 with Stripe for regulated acquiring)
              We optimize for a sovereign, auditable kernel — not a third-party plugin marketplace
```

---

<a id="how-it-works"></a>
## 🎬 Watch How It Works in 60 Seconds (No Jargon Needed)

Forget the systems jargon for one minute. Everything `MEOW96` does comes down to **five everyday safety & speed ideas** — each shown below with exact locally measured Apple M1 Pro (`--release`) numbers.

### 1. Paid Buyers Always Get the Express Lane (`0.76 ms` Flash Drop, `0` Oversells)
**What happens today:** During a Black Friday drop, bots and uncharged browsers collide on one shared lock — deadlocking orders, overselling limited stock (`7/5`), and trapping buyers who already paid.
**What happens here:** `64` ascending-ordered vault stripes + reserved **`ExpressSettling`** slots let paid buyers glide straight through. All `50` concurrent buyers settle in **`0.76 ms`** (*1,000× faster than a human blink*) with exact `5/5` winners and `0` oversells.

![Black Friday Flash Drop — 50 Buyers Racing for 5 Units in 0.76 ms with 0 Oversells](docs/visuals/01_flash_drop_express_lane_v1.0.0.gif)

### 2. Never Lose a Single Penny — Seal Every Cent in a Hash Chain (`7.42M` Splits/s)
**What happens today:** Splitting a `$100.00` discount or partial refund across uneven items leaks `1–3¢` through rounding truncation (`$99.97`), breaking accounting exports and tax audits.
**What happens here:** Integer-only `Money` + **Hamilton largest-remainder allocation** snaps each `+1¢` remainder back to an exact `$100.00` (**`0¢` drift** across `500,000` runs at `7.42M/s`), then chains every debit and credit into a tamper-evident **SHA-256 ledger** (`20,000` entries audited in **`38.80 ms`**).

![Zero-Penny-Drift Money Math and Tamper-Evident SHA-256 Double-Entry Ledger](docs/visuals/02_hamilton_zero_drift_ledger_v1.0.0.gif)

### 3. Reads Never Wait Behind Writes — SQLite WAL `1 Writer + 4 Readers` (`45.2K` Read RPS)
**What happens today:** Wrapping SQLite in one mutex forces every storefront catalog read to freeze behind checkout writes, throwing away WAL concurrency.
**What happens here:** `SqliteStoreHandle` separates **1 `BEGIN IMMEDIATE` writer** from **4 concurrent read-only WAL connections** (`PRAGMA query_only = ON`) across all 6 core stores — delivering **`45,235.5` durable read RPS (`0.71 ms` p99)** and **`2,768.5` persisted orders/s** on one laptop SSD with zero Redis.

![SQLite WAL Split Pool — 1 Writer and 4 Concurrent Readers Serving 45.2K Read RPS](docs/visuals/03_wal_rw_split_pool_race_v1.0.0.gif)

### 4. One Slow Merchant Never Stalls Healthy Ones — Connect-Time SSRF Shield
**What happens today:** Sequential webhook queues let one failing merchant endpoint freeze every other tenant, while hostname-only URL filters can be bypassed via DNS rebinding (`::ffff:127.0.0.1` / `169.254.169.254`).
**What happens here:** The **non-HoL `OutboxWebhookDispatcher`** fans out concurrently (`JoinSet` + `Semaphore(16)`), quarantines failing merchants into exponential backoff → DLQ, and inspects every **resolved IP at connect time** (`Policy::none()` zero redirects) to bounce SSRF attacks cold.

![Non-HoL Webhook Relay and Connect-Time DNS-Rebinding SSRF Shield](docs/visuals/05_outbox_ssrf_shield_v1.0.0.gif)

### 5. Watch What One `18 MB` Binary Delivers — Every Bar True to Scale (`78.4K` Peak RPS)
**What happens today:** Most commerce platforms quote cherry-picked micro-benchmarks without sharing latency tails, error counts, or disk durability costs.
**What happens here:** Every bar below is scaled linearly to our exact **Apple M1 Pro `--release`** TCP measurements — **`0` errors**, **`conservation = true`**, and **`ledger = true`** on every single row.

![What One 18 MB Binary Actually Delivers — Empirical HTTP Throughput Race](docs/visuals/04_benchmark_scoreboard_race_v1.0.0.gif)

### 🧠 Five Simple Promises to Remember

1. **Zero oversells, zero deadlocks** — 64-stripe ascending SKU locks + continuous mathematical `ConservationReport`.
2. **Zero penny drift** — integer `Money`, Hamilton largest-remainder allocation, and SHA-256 hash-chained double-entry books.
3. **Zero starved paid buyers** — 6 adaptive bulkheads + dedicated `ExpressSettling` checkout slots.
4. **Zero single-mutex stalls or SSRF pivots** — 6-store SQLite WAL `1W + 4R` pool + non-HoL connect-time IP-checked outbox.
5. **Zero architectural rot** — 5-Zone Joyzoning (`100%` stability), `0` Trust Scan findings, and `13/13` automated gates.

<details>
<summary>📖 <b>Plain-English Glossary (Translate Any Term in 5 Seconds)</b></summary>
<br/>

| Project Name | Plain-English Meaning | Owning Module |
| :--- | :--- | :--- |
| **5-Zone Joyzoning** | 5 strict code layers (`PLUMBING → DOMAIN ← INFRASTRUCTURE → CORE → UI`) with `0` cycles | [`stability.config.json`](stability.config.json) |
| **`ExpressSettling` Reserve** | Protected checkout slots reserved for buyers with an already-verified `PaymentIntent` | [`src/core/checkout_admission.rs`](src/core/checkout_admission.rs) |
| **6-Lane Adaptive Bulkheads** | Independent Gradient2 + AIMD + circuit-breaker lanes isolating reads, cart, checkout & webhooks | [`src/core/bulkhead.rs`](src/core/bulkhead.rs) |
| **`StripedLocks<64>`** | 64-stripe ascending SKU locks preventing AB-BA deadlocks + continuous conservation proofs | [`src/infrastructure/inventory_store.rs`](src/infrastructure/inventory_store.rs) |
| **Hamilton Allocator** | Largest-remainder proportional integer math guaranteeing `drift_minor = 0` | [`src/domain/money/mod.rs`](src/domain/money/mod.rs) |
| **SQLite WAL R/W4 Pool** | 1 writer + 4 concurrent read-only WAL connections persisting 6 core commerce stores | [`src/infrastructure/sqlite_store/mod.rs`](src/infrastructure/sqlite_store/mod.rs) |
| **`OutboxWebhookDispatcher`** | Non-HoL concurrent `reqwest` relay with connect-time DNS-rebinding SSRF guard, HMAC & DLQ | [`src/infrastructure/outbox_dispatcher.rs`](src/infrastructure/outbox_dispatcher.rs) |
| **`RuntimeSweeper`** | `IoCycleGuard`-bounded background task releasing expired holds, stale carts & rate-limit buckets | [`src/core/sweeper.rs`](src/core/sweeper.rs) |
| **`EdgeCartAccelerator`** | Cloudflare Worker L1/D1 cache & 16-shard DO coordinator with `N → 1` barrier coalescing | [`cloudflare/src/worker_cart_edge.ts`](cloudflare/src/worker_cart_edge.ts) |
| **Native `MEOW-JOY`** | Embedded Rust governance crate (`doctor`, `audit`, `trust-scan`, `docs-check`, `/api/v1/sre/governance`) | [`src/infrastructure/governance_auditor.rs`](src/infrastructure/governance_auditor.rs) |

</details>

---

<a id="benchmarks"></a>
## 📊 Stakeholder Benchmarks: What the Numbers Actually Mean

Every figure below was measured locally on an **Apple M1 Pro (`arm64`, 10 cores, 16 GB RAM, `rustc 1.88.0`, Node `v26.8.1`, `--release`)** over real `127.0.0.1` Axum + Tokio TCP sockets — translated into business scale stakeholders immediately recognize:

| Business Scenario | Measured Result (`--release`) | What It Means for Your Business |
| :--- | :--- | :--- |
| **Black Friday Flash Drop** *(50 buyers for 5 units)* | **`0.73–0.86 ms`** total · **`5/5`** winners · **`0`** oversells | **~1,000× faster than a human blink** — zero customer apology refunds for oversold drops |
| **Sustained Durable Checkout** *(SQLite WAL Group-Commit / 4-Pod)* | **`4,332.5` orders/s** single DB · **`5,341.5` orders/s** 4-pod (`16,024.5` HTTP RPS · `0` errors) | **~374M–461M durable orders/day** on a single laptop SSD — zero Redis or Postgres needed to start |
| **Peak In-Memory Checkout** *(3-step E2E flow)* | **`22,191.0` orders/s** (`66,573.0` HTTP RPS · `p99 1.95 ms`) | Absorbs viral social spikes without autoscaling lag or `500` errors |
| **Storefront Catalog Browsing** *(C=16 concurrent)* | **`52,213.5` RPS** on disk (`0.54 ms` p99) · **`78,284` RPS** RAM | Instant sub-millisecond product pages even during heavy checkout traffic |
| **Close-of-Books Financial Audit** *(20K entries)* | **`16.77 ms`** full SHA-256 chain verify (`1.19M/s`) · **`0¢`** penny drift | Cryptographically prove every cent across 20,000 orders before your browser finishes refreshing |
| **Infrastructure & Security Footprint** | **`14.3 MB`** full / **`4.55 MB`** constrained / **`2.42 MB`** `micro-edge` · **`115–476 µs`** probe · **`13/13`** gates | Ships as one auditable executable + `11 MB` React 19 web app (`2.1 MB` WebP media) with **`0%` platform fee** |

> [!NOTE]
> **Methodology Transparency:** HTTP tests run over loopback TCP (`127.0.0.1`) with `SimulatedPaymentGateway` (no external Stripe WAN RTT) and local SQLite WAL (`PRAGMA synchronous = NORMAL`, Opportunistic Group-Commit enabled). Each checkout flow executes **3 sequential HTTP requests**: `GET /products` → `POST /cart/items` → `POST /checkout`. Production WAN latency, external payment rails, and `synchronous = FULL` fsyncs will add real-world overhead.

<details>
<summary>📈 <b>Expand Full Raw Benchmark Tables (Micro, HTTP Concurrency Matrix & Multi-Runtime Footprint)</b></summary>
<br/>

#### Kernel Micro- & Contention Benchmarks (`--release`)

| Benchmark | Workload / Iterations | Measured Throughput | Wall Time | Invariant Verified |
| :--- | :--- | ---: | ---: | :--- |
| **Hamilton 5-Way Allocator** | `500,000` splits (`[17,29,53,11,7]`) | **`9,978,073` splits/s** | `50.11 ms` | **`drift_minor = 0`** |
| **64-Stripe Inventory Reserve + Commit** | `50,000` hold → commit cycles | **`773,798` cycles/s** | `64.62 ms` | `conservation = true` |
| **SHA-256 Ledger Append** | `20,000` balanced journals | **`798,108` entries/s** | `25.06 ms` | `sum(DR) == sum(CR)` |
| **SHA-256 Full Chain Verify** | `20,000` entries re-hashed | **`1,192,630` entries/s** | `16.77 ms` | `valid = true` |
| **50-Buyer Flash Drop (5 Units)** | `50` concurrent Tokio buyers | **`50` buyers settled** | **`0.86 ms`** | **`won = 5`**, `0` oversells |
| **Multi-Tier Release Binaries** | `full` / `constrained` / `micro-edge` (`release-edge`) | **`14.3` / `4.55` / `2.42` MiB** | **`115` / `476` / `412` µs** probe | `0` external daemons |

#### Live Axum + Tokio HTTP Matrix (`--release`, `2s` windows, `0` errors, `conservation = true`, `ledger = true`)

| Workload & Adapter | Concurrency | Flows / Reqs | Orders / s | HTTP RPS | p50 | p95 | p99 |
| :--- | :---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Catalog Read** · In-Memory | `C = 16` | `156,568` reqs | — | **`78,284.0`** | `0.20 ms` | `0.29 ms` | `0.34 ms` |
| **Catalog Read** · SQLite WAL R/W4 | `C = 16` | `104,427` reqs | — | **`52,213.5`** | `0.30 ms` | `0.45 ms` | `0.54 ms` |
| **3-Step Checkout** · In-Memory | `C = 1` | `11,143` flows | `5,571.5` | `16,714.5` | `0.17 ms` | `0.22 ms` | `0.27 ms` |
| **3-Step Checkout** · In-Memory | `C = 8` | `36,103` flows | `18,051.5` | `54,154.5` | `0.42 ms` | `0.53 ms` | `0.60 ms` |
| **3-Step Checkout** · In-Memory | `C = 16` | `43,470` flows | `21,735.0` | `65,205.0` | `0.71 ms` | `0.90 ms` | `1.02 ms` |
| **3-Step Checkout** · In-Memory | `C = 32` | `44,382` flows | **`22,191.0`** | **`66,573.0`** | `1.39 ms` | `1.75 ms` | `1.95 ms` |
| **3-Step Checkout** · SQLite WAL Group-Commit (`1` DB) | `C = 1` | `3,550` flows | `1,775.0` | `5,325.0` | `0.54 ms` | `0.69 ms` | `1.67 ms` |
| **3-Step Checkout** · SQLite WAL Group-Commit (`1` DB) | `C = 8` | `7,983` flows | `3,991.5` | `11,974.5` | `1.64 ms` | `2.63 ms` | `12.43 ms` |
| **3-Step Checkout** · SQLite WAL Group-Commit (`1` DB) | `C = 16` | `8,665` flows | **`4,332.5`** | **`12,997.5`** | `3.07 ms` | `11.02 ms` | `14.03 ms` |
| **3-Step Checkout** · SQLite WAL 4-Pod Cluster (`4` Tenants) | `C = 16` | `10,683` flows | **`5,341.5`** | **`16,024.5`** | `2.79 ms` | `4.25 ms` | `8.51 ms` |

#### Multi-Runtime Codebase & Verification Footprint

- **Rust Kernel**: `133` HTTP routes · `26` test targets (including `T3` `CountingAlloc` zero-alloc gate [`reap_zero_alloc_gate.rs`](tests/reap_zero_alloc_gate.rs) & `2,048`-iter deterministic fuzzers [`reap_adversarial_fuzz.rs`](tests/reap_adversarial_fuzz.rs)) · `0` Clippy warnings across `full`, `constrained`, and `micro-edge`
- **Cloudflare Edge**: `7` SQL migrations (`0001..0007`) · `16`-shard `CommerceCoordinationDO` + `BreakwaterExposureDO` · 2-tier L1 RAM + PoP `caches.default` ([`edge_cache.ts`](cloudflare/src/edge_cache.ts)) · `8/8` tests PASS + `tsc --noEmit` PASS
- **React 19 Multi-Tenant Web App**: `11 MiB` `dist/` (`2.1 MiB` optimized WebP/progressive `public/` media, `-83.8%`) · `micro | constrained | standard` device-tier memory budgets & background OOM shedding · `19` i18n locales · **`266/266` tests PASS** + `tsc --noEmit && vite build` PASS
- **Governance**: `50+` markdown files (`100%` `[LAYER]` tagged, `557+` links) · `99%` Joyzoning Stability (`0` blocking violations) · `0` blocking Trust findings · `0` architectural boundary violations & `0` unbounded caches

</details>

---

<a id="competition"></a>
## 🌍 Stacked Against Industry Incumbents

How does a **single `18 MB` Rust commerce kernel** stack up directly against the industry's largest closed SaaS platforms and open-source incumbents?

![Why Teams Switch: Legacy Multi-Daemon / Closed SaaS Stack vs. MEOW96 18 MB Sovereign Clearing House — Side-by-Side Animated Flash-Drop Comparison](docs/visuals/06_legacy_vs_meow96_stack_v1.0.0.gif)
<p align="center"><sub><i>Same 50-buyer flash drop: left side piles into lock contention, oversells (7/5), penny drift (-$0.03), and permanent GMV rent; right side settles 5/5 in 0.76 ms with 0 oversells, 0¢ drift, and 0% platform fee.</i></sub></p>

### Head-to-Head Stacking by Incumbent Category

| Incumbent / Competitor | Their Typical Model & Ceiling | How `MEOW96` Stacks Up |
| :--- | :--- | :--- |
| **Shopify / Shopify Plus** | Closed SaaS with monthly + transaction fees, opaque CDN waiting rooms, and closed billing ledgers | **Apache-2.0 (`0%` platform fee)**, transparent `ExpressSettling` fair admission, and an open SHA-256 hash-chained double-entry ledger you own |
| **commercetools** | Enterprise SaaS microservices contract; requires external ERP for double-entry accounting and external CDN for edge carts | **Single `18 MB` Rust binary** + built-in double-entry journal + built-in Cloudflare 16-shard DO/D1 edge cart coalescing |
| **Medusa.js & Saleor** | Node.js/Python runtimes requiring Postgres + Redis + queue workers; single-store core; no cryptographic ledger chain | **Zero external daemons** out of the box (6-store SQLite WAL R/W4), native multi-tenant RBAC + quarantine, `45.2K` disk read RPS |
| **Adobe Commerce (Magento) & WooCommerce** | Heavy PHP + MySQL + OpenSearch + Varnish/plugin stacks prone to row-lock deadlocks, oversells, rounding drift & plugin supply-chain risk | **64-stripe deadlock-free inventory** (`0.76 ms` flash drop), **Hamilton `0¢` drift math**, and **`0` high/med Trust findings** across `1,056` files |
| **Stripe Checkout** | Industry-leading hosted payment rail (`2.9% + $0.30`), not a full multi-tenant inventory/OMS/fulfillment/CRM kernel | **Complementary:** `MEOW96` plugs directly into Stripe via `StripeSandboxPaymentGateway` + `t=,v1=` HMAC verification while owning the full commerce kernel |

<details>
<summary>🔍 <b>Expand 8-Platform Feature-by-Feature Matrix</b></summary>
<br/>

| Dimension | **MEOW96** | **Shopify Plus** | **commercetools** | **Medusa.js** | **Saleor** | **Adobe Commerce** | **WooCommerce** | **Stripe Checkout** |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Runtime** | **Rust (`18 MB`)** + CF Worker + React 19 | Closed SaaS | Closed SaaS | Node/TS + PG + Redis | Python + PG + Celery | PHP + MySQL + OpenSearch + Redis | PHP + WordPress + MySQL | Hosted payments SaaS |
| **Zero-Ops Local** | **Yes** (`0` daemons; 1 WAL file) | No | No | Needs PG + Redis | Needs PG + Redis | Heavy multi-service | WP + MySQL | No |
| **Multi-Tenancy** | **Native** (RBAC, quarantine, DO shards) | 1 shop/storefront | Project-level | Single-store core | Single-org core | Shared DB schema | Multisite plugins | Connect (separate) |
| **Stock Proof** | **64-stripe locks + `ConservationReport`** | Proprietary | Optimistic lock | PG row locks | `SELECT FOR UPDATE` | MySQL deadlock-prone | Oversell-prone | Limited SKU stock |
| **Ledger Math** | **Hamilton (`0¢`) + SHA-256 journal** | Closed billing | External ERP | No hash chain | No hash chain | Legacy plugin drift | Plugin-dependent | Balance Tx API |
| **Webhook Security** | **Non-HoL + connect-time DNS SSRF + HMAC** | Managed HMAC | Cloud queues | Redis/BullMQ | Celery workers | Cron/AMQP | WP-Cron | Managed HMAC |
| **License / Fee** | **Apache-2.0 (`0%` fee)** | Monthly + tx fee | Enterprise SaaS | MIT core | BSD-3 core | Open / Enterprise | GPL + extensions | `2.9% + $0.30` |

</details>

> [!WARNING]
> **Honest Trade-Offs — Where Industry Incumbents Still Win:**
> `MEOW96` is a clean, fast, verifiable **commerce kernel**, not a replacement for billion-dollar commercial ecosystems:
> - **Stripe / Adyen / Shopify Payments** own regulated acquiring rails, PCI Level-1 card vaulting, and global fraud networks — `MEOW96` **integrates with them** rather than replacing them.
> - **Shopify / WooCommerce / Adobe Commerce** ship **third-party app marketplaces with thousands of external ERP, 3PL, and agency theme plugins** — `MEOW96` ships a complete first-party **React 19 multi-tenant storefront, visual Storefront Config & theme builder, Merchant Console, and Platform Admin** (`19` i18n locales, `252` frontend tests), not a third-party plugin marketplace.
> - **commercetools / Shopify Plus** provide **managed multi-region active-active cloud SLAs** and automated tax remittance filing — `MEOW96`'s SQLite WAL R/W4 pool is a single-node powerhouse (`2,768.5` orders/s locally), while multi-node HA plugs distributed Postgres/D1 adapters behind its existing `I*` traits.

---

<a id="quickstart"></a>
## 🚀 Try It in 30 Seconds (Zero External Daemons)

Requires **Rust stable (`1.80+`)** and **Node.js `>= 22`**. No Redis, Postgres, or cloud keys needed.

| Step | Goal | Command |
| :---: | :--- | :--- |
| **1** | **Run the zero-key end-to-end demo** | `cargo run` |
| **2** | **Verify all 13 multi-runtime gates** | `npm run verify` |
| **3** | **Start persistent SQLite WAL server** | `MEOW96_SQLITE_PATH=./.data/meow96.sqlite cargo run --release -- serve` |
| **4** | **Launch the React 19 Storefront & Console** | `npm --prefix frontend run dev` *(Storefront · Theme Config · Merchant Console · Admin)* |
| **5** | **Reproduce the release benchmark matrix** | `cargo test --release --test empirical_bench_suite -- --ignored --nocapture` |

```bash
# Full production-mode local launch (6-store SQLite WAL + Snapshot v4 + Outbox + Sweeper + optional Stripe Sandbox):
MEOW96_BIND=127.0.0.1:8080 \
MEOW96_SQLITE_PATH=./.data/meow96.sqlite \
MEOW96_SNAPSHOT_PATH=./.data/meow96.snapshot.v4.json \
MEOW96_OUTBOX_POLL_MS=2000 \
MEOW96_SWEEP_INTERVAL_MS=15000 \
MEOW96_STRIPE_SECRET_KEY="$STRIPE_SANDBOX_KEY" \
  cargo run --release -- serve
```

### Deployment Footprints

| Footprint | How to Run | Ideal When You Need… |
| :--- | :--- | :--- |
| **Single-Node SQLite WAL Group-Commit** | `MEOW96_SQLITE_PATH=/var/lib/meow96/commerce.db cargo run --release -- serve` | Zero-ops `14.3 MB` binary (`4,332+` durable orders/s & `52K+` read RPS locally) |
| **Multi-Tenant SQLite WAL Pods** | `MEOW96_SQLITE_PATH=/var/lib/meow96/commerce.db MEOW96_SQLITE_SHARDS=4 cargo run --release -- serve` | Tenant-partitioned WAL pods (`5,341+` orders/s across tenants with zero cross-tenant writer contention) |
| **Constrained / Micro-Edge Container** | Build [`Dockerfile.micro`](Dockerfile.micro) (`--profile release-edge --no-default-features --features micro-edge`) or `constrained` | `2.42–4.55 MB` binary, `48–128 MB` RAM budget, `< 0.5 ms` `--headless-probe` |
| **Edge-Accelerated Hybrid** | Deploy [`cloudflare/`](cloudflare/src/worker.ts) in front of `meow96 serve` | Sub-20ms global catalog/availability/cart/tracking reads with 16-shard DO, PoP `caches.default` & D1 `0001..0007` |
| **Embedded Rust Library** | Call `build_kernel_with_options(KernelRuntimeOptions { .. })` | Direct in-process embedding with custom `I*` storage or payment adapters |

---

<a id="maintainers"></a>
## 🧰 For Maintainers: Clean Architecture in 5 Minutes

The Rust codebase (`108` files, `25,801` LOC) follows strict **5-Zone Joyzoning** (`PLUMBING → DOMAIN ← INFRASTRUCTURE → CORE → UI`) — zero circular imports, zero files over `800` lines, and `CORE` bound to `INFRASTRUCTURE` exclusively via [`src/domain/interfaces/mod.rs`](src/domain/interfaces/mod.rs):

| Zone | Rule of Thumb ("Where Does My Code Go?") | Entry Point |
| :--- | :--- | :--- |
| **`PLUMBING`** | Stateless crypto, striped locks, rate limits, Gradient2 math (`0` upward imports) | [`src/plumbing/`](src/plumbing/mod.rs) |
| **`DOMAIN`** | Pure entities, `Money`/Hamilton math, tax/risk rules & `I*` traits (`0%` I/O) | [`src/domain/`](src/domain/mod.rs) |
| **`INFRASTRUCTURE`** | SQLite WAL R/W4 pool, reference stores, Stripe HTTP, Outbox & CF Worker/D1 | [`src/infrastructure/`](src/infrastructure/mod.rs) · [`cloudflare/`](cloudflare/src/worker.ts) |
| **`CORE`** | `CommerceKernel`, 6-lane bulkheads, `ExpressSettling`, Snapshot v4 & `RuntimeSweeper` | [`src/core/`](src/core/mod.rs) · [`src/lib.rs`](src/lib.rs) |
| **`UI`** | Axum `/api/v1/*` router (`99` routes), React 19 Storefront/Console/Admin app, CLI, tests & scripts | [`src/ui/`](src/ui/mod.rs) · [`frontend/src/`](frontend/src/App.tsx) |

### "Wait — Why Did It Stop Me?" (Friendly Guardrail Decoder)

| What Happened | Why It Stopped (Protecting You) | 1-Step Fix |
| :--- | :--- | :--- |
| **`HTTP 409 Conflict` on cart update** | Optimistic CAS stopped two tabs from silently overwriting each other | Re-fetch latest cart version (`ClientCartKernel` handles automatically) |
| **`HTTP 429` / capacity shed** | Fair admission or 6-lane bulkhead protected paid buyers & quiet tenants | Honor jittered `Retry-After` or pass verified `PaymentIntent` (`ExpressSettling`) |
| **`HTTP 202 Ambiguous` on checkout** | Payment gateway timed out — refusing blind retry prevents double-charging | Reconcile via signed webhook or order status before retrying |
| **`HTTP 400` webhook target blocked** | Connect-time SSRF guard blocked non-HTTPS, credentials, or private/mapped IPs | Use a public `https://` endpoint resolving only to routable internet IPs |
| **`HTTP 403` quarantined / RBAC** | Zero-trust isolation blocked cross-tenant access or a quarantined tenant | Authenticate with a valid principal scoped to an active tenant |

---

<a id="docs-portal"></a>
## 📚 Documentation Portal (Diátaxis + Institutional Memory)

`MEOW96` embeds **native `MEOW-JOY`** governance (`cargo run -- doctor|audit|trust-scan|docs-check .` and `GET /api/v1/sre/governance`) and maintains a verified Diátaxis documentation portal. Start at **[`docs/README.md`](docs/README.md)**:

| Pillar | Hub & Key Docs |
| :--- | :--- |
| **Start & Governance** | [`docs/README.md`](docs/README.md) · [`GETTING_STARTED.md`](docs/GETTING_STARTED.md) · [`CONSTITUTION.md`](docs/CONSTITUTION.md) · [`MAINTAINER.md`](docs/MAINTAINER.md) · [`DOCS_GUIDE.md`](docs/DOCS_GUIDE.md) |
| **Operations & Security** | [`OPERATIONS.md`](docs/OPERATIONS.md) · [`SECURITY_BEST_PRACTICES.md`](docs/SECURITY_BEST_PRACTICES.md) · [`GLOSSARY.md`](docs/GLOSSARY.md) · [`api/http-and-cli.md`](docs/api/http-and-cli.md) |
| **ADRs (`0001..0005`)** | [`docs/adr/README.md`](docs/adr/README.md) · [`ADR-0001`](docs/adr/0001-partitioned-commerce-kernel.md) · [`ADR-0002`](docs/adr/0002-fair-checkout-admission-and-edge-cart-coherence.md) · [`ADR-0003`](docs/adr/0003-sqlite-wal-rw-split-pool-and-persistence.md) · [`ADR-0004`](docs/adr/0004-non-hol-outbox-dns-rebinding-ssrf-and-stripe-sandbox.md) · [`ADR-0005`](docs/adr/0005-quarantined-creator-extensions-and-brand-distillation.md) |
| **Playbooks & Postmortems** | [`docs/playbooks/README.md`](docs/playbooks/README.md) (`PB-001..003`) · [`docs/postmortems/README.md`](docs/postmortems/README.md) (`PM-001..003`) · [`docs/kb/README.md`](docs/kb/README.md) |
| **Architecture & Specs** | [`ARCHITECTURE.md`](docs/ARCHITECTURE.md) · [`WHITEPAPER.md`](docs/WHITEPAPER.md) · [`PHILOSOPHY.md`](docs/PHILOSOPHY.md) · [`DESIGN.md`](DESIGN.md) · [`PRODUCT.md`](PRODUCT.md) · [`AGENTS.md`](AGENTS.md) · [`CHANGELOG.md`](CHANGELOG.md) |

---

<a id="roadmap"></a>
## 🔭 Mission, Vision & Sovereign Roadmap

### Built by **HEAV3NS** — Experimental Media Lab

**`MEOW96`** is an open systems artifact from **HEAV3NS**. We build software, systems, and machinery for the agent age — we make things, release them whole, and study what survives contact with the world.

We publish the full machinery — the Rust kernel, the ADRs, the postmortems, the adversarial test suites, the empirical benchmarks, and the entire multi-tenant web application — because **the machinery is part of the work**. Open source here is not a lead funnel, a crippled free tier, or a growth tactic. Replication is a desired output. People and agents should be able to inspect it, break it, verify every claim on their own hardware, fork it, and carry it places we never anticipated.

> [!IMPORTANT]
> **Our Mission:** Turn multi-tenant commerce into a **deterministic, cryptographically auditable clearing house** that anyone can run, verify, and own from a single **`18 MB`** Rust binary — with **zero oversells**, **zero penny drift**, **zero starved paid buyers**, and **zero platform rent**.

**Our Vision:** *Build things that do not need us to survive. Create opportunities for people we will never meet. Leave the door open for discoveries we will never witness.* We want **`MEOW96`** to stand as a sovereign commerce kernel so clean, so rigorously documented, and so mathematically honest that years from now, an engineer or agent can discover this repository, read the invariants, and think: *"Someone made this. I wonder what else we can build with it."*

### Four Permanent Non-Negotiables (What We Will Never Compromise)

No matter how far this repository propagates, every future release is bound by four hard architectural invariants enforced in CI (`npm run verify`):
1. **Zero-Daemon Sovereignty on Day 1:** `cargo run` and single-node SQLite WAL must *always* boot with zero external daemons — horizontal Postgres/D1 clusters are opt-in adapters behind [`src/domain/interfaces/mod.rs`](src/domain/interfaces/mod.rs), never mandatory entry taxes.
2. **Mathematical Proof Over Optimistic Hope:** Inventory conservation (`on_hand == available + reserved`) and double-entry balance (`sum(DR) == sum(CR)` + intact SHA-256 chain) remain compile-time and runtime invariants, never optional reconciliation cron jobs.
3. **Zero Core Coupling:** `DOMAIN` stays `0%` I/O and `CORE` never imports concrete databases, payment SDKs, or UI frameworks — ensuring adopters can scale from one laptop to multi-region clusters without rewriting a single line of commerce logic.
4. **0% Platform Tax, Forever:** Licensed under **Apache-2.0** with zero proprietary paywalls on multi-tenancy, RBAC, ledger auditing, or high-concurrency admission control.

### Scale Without Rewriting: The `MEOW96` Evolution Arc

```text
Day 1 ($5 VPS / Laptop)          Growth (Global Traffic)            Enterprise (Multi-Node HA)         Federation (Global Clearing)
┌──────────────────────┐         ┌────────────────────────┐         ┌──────────────────────────┐       ┌────────────────────────────┐
│  18 MB Rust Binary   │  swap   │  + Cloudflare 16-Shard │  swap   │  + PostgreSQL / D1 I*    │  add  │  + Cross-Region Checkpoints│
│  SQLite WAL 1W + 4R  │ ──────► │    DO/D1 Edge Ring     │ ──────► │    Adapters + Live Rails │ ────► │    & GAAP/IFRS Audit Feeds │
│  React 19 Web App    │ 0 core  │  Sub-20ms Edge Reads   │ 0 core  │  Multi-Replica Zero-SPOF │ 0 core│  Active-Active Sovereignty │
│  2,769 WAL orders/s  │ changes │  ExpressSettling Drops │ changes │  Sustained Soak Verified │changes│  Zero-Downtime Rebalancing │
└──────────────────────┘         └────────────────────────┘         └──────────────────────────┘       └────────────────────────────┘
```

### Ceiling-Driven Engineering Roadmap

Every phase targets one **honest, measured ceiling** in the current architecture and ships only when its **objective verification gate** turns green:

| Phase | Ceiling Being Raised | Concrete Deliverables | Objective Exit Gate ("Done Means") | Status |
| :--- | :--- | :--- | :--- | :---: |
| **`v1.0` — Sovereign Foundation** | Proving full multi-tenant commerce without multi-daemon sprawl or accounting drift | `48/48` commerce capabilities · 64-stripe inventory · Hamilton `0¢` math & SHA-256 ledger · 6-store SQLite WAL R/W4 pool · Live Stripe Sandbox HTTP · Non-HoL connect-time SSRF Outbox · Cloudflare 16-shard DO/D1 · Full React 19 Storefront, Visual Theme Config, Merchant Console & Platform Admin (`252` tests, `19` locales) | `13/13` gates in `npm run verify` green · `0` oversells · `0¢` drift · `45.2K` WAL read RPS | **✅ Shipped** |
| **`v1.1` — Multi-Node HA & Live Rails** | Single-node SQLite writer ceiling & single live outbound payment provider | Distributed PostgreSQL (`sqlx`/pooled) & Cloudflare D1 adapters behind `IOrderStore`, `IInventoryStore`, `ILedgerStore` · Live outbound HTTP clients for Adyen, NOWPayments & EasyPost/Shippo · Multi-minute sustained CI soak & fault-injection suite (`bin/soak-bench.mjs`) | Multi-replica checkout swarm passes with `0` oversells, `0` double-charges & `<10 ms` p99 under live chaos failover | **🚧 Next** |
| **`v1.2` — Edge Write Coalescing & Typed Ecosystem** | Origin round-trips on global cart mutations & manual API client generation | Signed edge-to-origin cart delta handoffs across 16 DO shards · Auto-generated OpenAPI 3.1 spec + typed TS/Rust/Go SDKs for all `99` `/api/v1/*` routes · First-party storefront theme preset & block manifest schema (zero untrusted third-party JS execution) | Edge cart p95 `<25 ms` globally · `100%` route-to-OpenAPI parity enforced in CI · zero-XSS theme sandbox proofs | **📋 Planned** |
| **`v2.0` — Sovereign Global Federation** | Regional failover latency & external ERP/accounting export friction | Deterministic cross-region ledger checkpointing with verifiable Merkle proofs · Streaming GAAP/IFRS-ready double-entry journal exports · Live zero-downtime shard rebalancing · Pluggable multi-jurisdiction tax filing connectors | Active-active regional cutover with `RPO = 0`, `0¢` cross-region drift & independently verifiable ledger proofs | **🔭 Horizon** |

### What `MEOW96` Hopes to Establish

`MEOW96` is not trying to be another SaaS storefront monopoly. It exists to **reset the baseline standard** for how commerce infrastructure is built, owned, and audited across five constituencies:

| Who It Serves | The Old Industry Ceiling | The New Standard `MEOW96` Aims to Establish |
| :--- | :--- | :--- |
| **Independent Brands & Merchants** | Surrendering recurring GMV rent, opaque checkout queues, and customer relationships to closed platforms | **Permanent Economic Sovereignty** — own your storefront, your customer graph, and your financial ledger on one `18 MB` binary with `0%` platform tax |
| **Multi-Tenant Platforms & Marketplaces** | Spending 12+ months wiring 6 external daemons that still deadlock on flash drops and drift on payouts | **A Drop-In Clearing-House Standard** — native tenant RBAC, quarantine, 64-stripe inventory, split-tender checkout, and merchant payouts proven on day 1 |
| **Finance, Tax & Audit Teams** | End-of-month spreadsheet reconciliation chasing rounding drift, ghost holds, and untraceable partial refunds | **Continuous Mathematical Proof** — every cent balanced (`sum(DR) == sum(CR)`) and sealed in a tamper-evident SHA-256 journal verifiable in milliseconds |
| **Engineers & Autonomous Agents** | Entangled monoliths and brittle microservices where one checkout change silently fractures five subsystems | **Self-Enforcing Architectural Longevity** — strict 5-Zone Joyzoning, `I*` trait boundaries, ADRs, and postmortems preserved as durable machinery |
| **The Open Commerce Commons** | "Open-core" funnels that paywall multi-tenancy, admission fairness, and security hardening behind sales calls | **An Unencumbered Public Reference Kernel** — Apache-2.0 end-to-end, built to be forked, embedded, stress-tested, and outlived by the communities using it |

### The Seeds of Growth & A Testament to the Future of Commerce

![The Seeds of Sovereign Commerce: Exponential Propagation — Animated Curve from 18 MB Seed Kernel to Multi-Node HA, Global Edge, and Sovereign Clearing Federation](docs/visuals/07_seeds_of_growth_exponential_v1.0.0.gif)
<p align="center"><sub><i>One 18 MB seed kernel planted at 0% rent: every fork, merchant, and I* adapter compounds an open economy without rewriting a single line of core commerce math.</i></sub></p>

**A Testament to What Commerce Means Next:**
For twenty years, digital commerce was treated as a privilege leased from intermediaries — a world where merchants rented their own storefronts, surrendered their margins to opaque tollbooths, and accepted oversells, penny drift, and 3 AM lockouts as the inevitable cost of doing business online.

**`MEOW96` exists to establish a different precedent.**
We believe the future of commerce belongs to **verifiable, sovereign machinery**: an era where a solo builder on a laptop, a cultural studio launching a global drop, an autonomous agent coordinating physical fulfillment, and an enterprise clearing millions of orders a day all stand on the **same mathematically honest bedrock**. Where stock conservation is proven, not guessed. Where every cent is hash-chained, not reconciled after the fact. Where scale compounds exponentially because **`0%` platform rent**, **`0` mandatory external daemons**, and **swappable `I*` trait boundaries** turn every adopter into a multiplier rather than a captive tenant.

These are the **seeds of growth** planted inside this repository: not a walled garden designed to trap its users, but an open clearing house engineered to **propagate, mutate, endure, and outlive the lab that forged it**.

### How to Carry the Work Forward (Self-Activate)

1. **Test It Against Reality:** Clone the repo, run `npm run verify` and `cargo test --release --test empirical_bench_suite -- --ignored --nocapture`, and publish your own hardware numbers or try to break an invariant.
2. **Build a `v1.1` Adapter:** Implement a PostgreSQL, Cloudflare D1, Adyen, or EasyPost adapter behind [`src/domain/interfaces/mod.rs`](src/domain/interfaces/mod.rs) — zero `CORE` or `DOMAIN` edits required.
3. **Fork & Launch:** Strip it down, embed it as a Rust crate, or ship the full React 19 storefront + merchant console under your own brand and domain.
4. **Extend the Institutional Memory:** Open an ADR in [`docs/adr/`](docs/adr/README.md), add a new i18n locale beyond the `19` included packs, or file a blameless postmortem when you discover a new ceiling.

<br/>

<div align="center">

*No one is waiting for you. Do not wait for permission. Build the place you want to build from.*

**WE ARE ALL BENEATH THE HEAV3NS. KEEP BUILDING.**

</div>

---

## 📜 Open-Source Community, Security & License

- **License & Notice**: Licensed under the **Apache License, Version 2.0** ([`LICENSE`](LICENSE) · [`NOTICE`](NOTICE)).
- **Contributing & Governance**: [`CONTRIBUTING.md`](CONTRIBUTING.md) · [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) · [`GOVERNANCE.md`](GOVERNANCE.md) · [`AGENTS.md`](AGENTS.md) · [`ROADMAP.md`](ROADMAP.md).
- **Security & Responsible Disclosure**: [`SECURITY.md`](SECURITY.md) · [`docs/SECURITY_BEST_PRACTICES.md`](docs/SECURITY_BEST_PRACTICES.md) · [`docs/postmortems/`](docs/postmortems/README.md).
- **Support, Diagnostics & Releases**: [`SUPPORT.md`](SUPPORT.md) · [`docs/kb/symptom-diagnosis-matrix.md`](docs/kb/symptom-diagnosis-matrix.md) · [`CHANGELOG.md`](CHANGELOG.md) · [`docs/MAINTAINER.md`](docs/MAINTAINER.md).
