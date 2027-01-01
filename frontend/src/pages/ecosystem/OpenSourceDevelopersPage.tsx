// [LAYER: UI]
// MEOW96.org/developers — Developer Handbook, Interactive Route Explorer, I* Trait Contracts & CLI.
// Mirrors & supersedes developer.wordpress.org with compile-time Joyzoning and 130+ HTTP endpoints.

import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Code2, Cpu, Search, Terminal } from "lucide-react";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { ROUTES } from "@/lib/routes";
import { INDEX_ROBOTS, usePageSeo } from "@/lib/seo";
import { OrgPillarNav } from "./OrgPillarNav";

const ROUTE_GROUPS = [
  {
    group: "Deployment Setup & Blueprints",
    count: 5,
    prefix: "/api/v1/setup/*",
    endpoints: [
      "GET /api/v1/setup/status — Preflight checks & Single/Multi-Tenant disclosures",
      "GET /api/v1/setup/blueprints — 6 declarative vertical commerce blueprints",
      "POST /api/v1/setup/initialize — Atomic one-shot installer + optional blueprint seed",
      "PUT /api/v1/setup/mode — PlatformAdmin Single <-> Multi-Tenant transition",
      "POST /api/v1/stores/:slug/blueprints/apply — Seed vertical SKUs & promos",
    ],
  },
  {
    group: "Self-Hosted <-> Managed Cloud Portability",
    count: 4,
    prefix: "/api/v1/portability/*",
    endpoints: [
      "GET /api/v1/portability/manifest — Public 4 Freedoms, conservation & schema v4 manifest",
      "GET /api/v1/portability/export — PlatformAdmin SHA-256 Snapshot v4 download",
      "POST /api/v1/portability/verify — Zero-mutation constant-time SHA-256 dry-run",
      "POST /api/v1/portability/import — Atomic restore + post-import conservation check",
    ],
  },
  {
    group: "Quarantined Extensions & Isolated SQLite",
    count: 10,
    prefix: "/api/v1/extensions/*",
    endpoints: [
      "GET /api/v1/extensions/directory — SHA-256-hashed capability-scoped manifests",
      "GET/POST/DELETE /api/v1/extensions/stores/:slug/installed — Tenant-scoped lifecycle",
      "GET/POST /api/v1/extensions/portability/{export,import} — PlatformAdmin isolated bundle",
      "GET/POST/PUT /api/v1/extensions/stores/:slug/{micro-apps,linktree-nfc,paid-dms,music}",
    ],
  },
  {
    group: "Core Commerce Clearing House",
    count: 99,
    prefix: "/api/v1/stores/:slug/*",
    endpoints: [
      "Catalog, Variants, Price Books & Product Bundles (/products, /bundles)",
      "64-Stripe Inventory Conservation & Transfers (/inventory, /inventory/transfer)",
      "16-Shard CAS Cart, Promos, Saved-for-Later & Recovery (/cart*, /promotions/*)",
      "ExpressSettling Checkout, Hamilton Refunds, RMAs, Payouts & SHA-256 Ledger",
    ],
  },
  {
    group: "Project Breakwater Exposure Control",
    count: 15,
    prefix: "/api/v1/breakwater/*",
    endpoints: [
      "GET /api/v1/breakwater/status — Global $0 allowance, pilot state & alerts",
      "POST /api/v1/breakwater/pilot — Funded limited live pilot activation",
      "POST /api/v1/breakwater/stop/global — Immediate emergency kill-switch",
      "POST /api/v1/webhooks/breakwater — Signed 1-strike dispute auto-quarantine",
    ],
  },
] as const;

const TRAIT_CONTRACTS = [
  { trait: "ITenantStore", role: "Tenants, SHA-256 hashed Bearer tokens, Single/Multi-Tenant deployment lock." },
  { trait: "ICatalogStore", role: "Products, variants, price books, active state." },
  { trait: "IInventoryStore", role: "64-stripe ascending SKU holds, atomic batch reserve/commit, ConservationReport." },
  { trait: "IOrderStore", role: "Idempotent orders, payment intents, webhook deduplication." },
  { trait: "ILedgerStore", role: "SHA-256 hash-chained double-entry journals and store credit balances." },
  { trait: "IPaymentGateway", role: "Pluggable Stripe TLS, Adyen, NOWPayments, or custom acquiring rails." },
  { trait: "IExtensionHub", role: "Physically isolated .extensions.sqlite store with zero core lock coupling." },
] as const;

const CLI_COMMANDS = [
  { cmd: "cargo run --release -- serve", desc: "Start Axum HTTP gateway (133 routes) + Outbox + Sweeper + isolated .extensions.sqlite" },
  { cmd: "cargo run -- setup-check", desc: "Print deployment preflight checks, installation lock, and obligation disclosures" },
  { cmd: "cargo run -- blueprints", desc: "Print all 6 declarative vertical commerce blueprints as JSON" },
  { cmd: "cargo run -- portability-manifest", desc: "Print live Site Health, 4 Freedoms & conservation manifest" },
  { cmd: "cargo run -- doctor .", desc: "Run native MEOW-JOY 5-pillar architecture, security & docs audit" },
  { cmd: "npm run verify", desc: "Execute all 13 Rust, Cloudflare Worker, Frontend & Joyzoning CI gates" },
] as const;

export function OpenSourceDevelopersPage() {
  const [filter, setFilter] = useState("");

  usePageSeo(
    useMemo(
      () => ({
        title: "MEOW96 Developers — 133+ Route API, I* Trait Contracts & CLI Handbook",
        description:
          "Build on the MEOW96 commerce kernel: explore 133+ REST endpoints, swap storage/payment adapters via I* traits with 0 domain edits, and use the meow96 CLI.",
        canonicalPath: "/open-source/developers",
        robots: INDEX_ROBOTS,
      }),
      [],
    ),
  );

  const visibleGroups = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return ROUTE_GROUPS;
    return ROUTE_GROUPS.filter(
      (g) =>
        g.group.toLowerCase().includes(q) ||
        g.prefix.toLowerCase().includes(q) ||
        g.endpoints.some((e) => e.toLowerCase().includes(q)),
    );
  }, [filter]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="skip-links">
        <a href="#main-content" className="skip-link">Skip to main content</a>
      </div>
      <PublicHeader />
      <main id="main-content" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        <Breadcrumbs
          items={[
            { label: "Self-Host (Open Source)", to: ROUTES.openSource },
            { label: "API, Traits & CLI Handbook" },
          ]}
          className="mb-4"
        />
        <OrgPillarNav />

        <section className="rounded-3xl border-2 border-border bg-card p-6 shadow-xs sm:p-10">
          <p className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-primary">
            <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
            MEOW96 DEVELOPERS · TRAIT SOVEREIGNTY &amp; REST HANDBOOK
          </p>
          <h1 className="meow-font-studio mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            133 Axum routes. 7 swappable I* traits. Zero core lock-in.
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            Every concrete database, payment processor, and quarantined extension hub sits behind pure
            traits in <code className="font-mono text-xs">src/domain/interfaces/mod.rs</code>. Scale
            from SQLite WAL to PostgreSQL/D1 or swap payment rails without touching one line of{" "}
            <code className="font-mono text-xs">DOMAIN</code> or <code className="font-mono text-xs">CORE</code>.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              to={ROUTES.playground}
              className="inline-flex h-10 items-center gap-2 rounded-full bg-primary px-5 text-xs font-bold text-primary-foreground hover:opacity-90"
            >
              <span>Test Invariants in Playground</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <Link
              to={ROUTES.cloudStudio}
              className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-background px-5 text-xs font-bold text-foreground hover:border-primary/50"
            >
              <span>MEOW96 Local Studio Workflow</span>
            </Link>
          </div>
        </section>

        {/* Interactive Route Explorer */}
        <section className="mt-10 rounded-3xl border border-border bg-card p-6 sm:p-8">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="meow-font-studio text-2xl font-bold text-foreground">
                HTTP API Surface Explorer
              </h2>
              <p className="text-xs text-muted-foreground">
                Filter across setup, portability, quarantined extensions, core commerce, and Breakwater control plane.
              </p>
            </div>
            <div className="relative w-full max-w-xs">
              <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <input
                type="search"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="Filter routes (e.g. portability, blueprint)..."
                aria-label="Filter MEOW96 API routes"
                className="h-9 w-full rounded-xl border border-border bg-background pe-3 ps-9 text-xs text-foreground"
              />
            </div>
          </div>

          <div className="mt-6 grid gap-4 md:grid-cols-2">
            {visibleGroups.map((g) => (
              <article key={g.group} className="rounded-2xl border border-border bg-background p-5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="meow-font-studio text-base font-bold text-foreground">{g.group}</h3>
                  <span className="rounded-full bg-accent px-2.5 py-0.5 font-mono text-[10px] font-bold text-primary">
                    {g.count} routes
                  </span>
                </div>
                <div className="mt-1 font-mono text-[11px] text-primary">{g.prefix}</div>
                <ul className="mt-3 space-y-1.5 font-mono text-[11px] text-muted-foreground">
                  {g.endpoints.map((ep) => (
                    <li key={ep} className="leading-relaxed">• {ep}</li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>

        {/* I* Trait Contracts + CLI Reference */}
        <section className="mt-10 grid gap-6 lg:grid-cols-2">
          <div className="rounded-3xl border border-border bg-card p-6">
            <div className="flex items-center gap-2">
              <Cpu className="h-5 w-5 text-primary" aria-hidden="true" />
              <h2 className="meow-font-studio text-xl font-bold text-foreground">
                Formal I* Trait Boundaries
              </h2>
            </div>
            <div className="mt-4 divide-y divide-border">
              {TRAIT_CONTRACTS.map((tc) => (
                <div key={tc.trait} className="py-2.5">
                  <code className="font-mono text-xs font-bold text-primary">{tc.trait}</code>
                  <p className="mt-0.5 text-xs text-muted-foreground">{tc.role}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-3xl border border-[#ff8533]/30 bg-[#140d08] p-6 text-[#fff7ed]">
            <div className="flex items-center gap-2">
              <Terminal className="h-5 w-5 text-[#ff8533]" aria-hidden="true" />
              <h2 className="meow-font-studio text-xl font-bold">
                MEOW96 CLI Reference (wp-cli Counterpart)
              </h2>
            </div>
            <div className="mt-4 space-y-3">
              {CLI_COMMANDS.map((c) => (
                <div key={c.cmd} className="rounded-xl border border-white/10 bg-white/5 p-3">
                  <code className="block font-mono text-xs font-bold text-[#ffb340]">{c.cmd}</code>
                  <p className="mt-1 text-xs text-[#d6b89c]">{c.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
