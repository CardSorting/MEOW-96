// [LAYER: UI]
// MEOW96 Managed Cloud (.com) Hub — Zero-Ops Hosted Edge Commerce, Instant Storefront Launch,
// .org <-> .com Zero-Lock-In Comparison Matrix, and MEOW96 VIP Enterprise Dedicated Clusters.

import { useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeftRight,
  ArrowRight,
  Check,
  Cloud,
  Flame,
  Globe,
  HardDriveDownload,
  Lock,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { slugify } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import { INDEX_ROBOTS, usePageSeo } from "@/lib/seo";

const CLOUD_PILLARS = [
  {
    icon: Globe,
    title: "16-Shard Cloudflare Edge Ring",
    detail:
      "Catalog browsing, cart delta coalescing, and order tracking execute at the global edge so shoppers see sub-20ms loads worldwide.",
    metric: "16 DO shards · L1 + D1",
  },
  {
    icon: Flame,
    title: "ExpressSettling Flash-Drop Protection",
    detail:
      "Verified PaymentIntents receive reserved checkout lanes backed by 64-stripe SKU locks so viral drops settle cleanly with 0 oversells.",
    metric: "0.76 ms drop · 0 oversells",
  },
  {
    icon: ShieldCheck,
    title: "Project Breakwater Direct-Liability Safety",
    detail:
      "No legacy Express-account surprises: Direct Merchant of Record or Stripe-confirmed Direct Charges with automatic 1-strike dispute quarantine.",
    metric: "$0 default exposure · TLS pinned",
  },
  {
    icon: HardDriveDownload,
    title: "Automated SHA-256 Snapshot v4 Backups",
    detail:
      "Every store can export a cryptographically sealed Snapshot v4 bundle at any time and boot it locally on the Apache-2.0 binary with zero loss.",
    metric: "1-click self-host exit",
  },
] as const;

const DUAL_MATRIX = [
  {
    dimension: "Core Commerce Engine",
    org: "18 MB Rust kernel + React 19 + Cloudflare Edge (Apache-2.0)",
    com: "Exact same open-source Rust kernel + managed global Edge Ring",
  },
  {
    dimension: "Hosting & Ops",
    org: "You run on a $5 VPS, Docker host, or your own Cloudflare account",
    com: "Zero ops — managed TLS, custom domains, upgrades & 24/7 monitoring",
  },
  {
    dimension: "Platform Fee",
    org: "0% forever (Single-Tenant default: 0 bps)",
    com: "$0/mo Starter (2% direct) down to $79/mo Studio (0% direct)",
  },
  {
    dimension: "Data & Ledger Ownership",
    org: "Local SQLite WAL R/W4 + SHA-256 double-entry journal",
    com: "Isolated tenant ledger + on-demand SHA-256 Snapshot v4 export",
  },
  {
    dimension: "Extensions & Themes",
    org: "Quarantined Extension Directory + custom I* Rust trait adapters",
    com: "Verified Quarantined Extensions + zero-bloat themes included free",
  },
  {
    dimension: "Portability (Self-Hosted <-> Cloud)",
    org: "Upload Snapshot v4 to /api/v1/portability/import on Cloud",
    com: "Download Snapshot v4 from /api/v1/portability/export to self-host",
  },
] as const;

const VIP_FEATURES = [
  "Dedicated single-tenant Rust clearing-house cluster + private PostgreSQL/D1 storage",
  "Custom multi-region active-active failover SLAs and proactive APM telemetry",
  "Dedicated Project Breakwater underwriting, risk limits, and Stripe Direct Charge setup",
  "Guided zero-downtime migration from Shopify Plus, WooCommerce, Medusa, or Magento",
] as const;

export function ManagedCloudPage() {
  const navigate = useNavigate();
  const [handle, setHandle] = useState("");
  const cleaned = slugify(handle);

  usePageSeo(
    useMemo(
      () => ({
        title: "Managed Cloud Hosting — Edge Commerce With Zero Lock-In | MEOW96",
        description:
          "Launch an instant managed MEOW96 storefront on Cloudflare's 16-shard edge ring with zero-oversell drops, direct Stripe payouts, and 1-click SHA-256 Snapshot v4 portability back to self-hosted.",
        canonicalPath: "/cloud",
        robots: INDEX_ROBOTS,
        keywords: [
          "managed ecommerce hosting",
          "wordpress com for commerce",
          "cloudflare edge storefront",
          "zero lock in ecommerce cloud",
          "meow96 cloud",
        ],
      }),
      [],
    ),
  );

  function handleLaunch(e: FormEvent) {
    e.preventDefault();
    const qs = new URLSearchParams({ tab: "signup" });
    if (cleaned) qs.set("handle", cleaned);
    navigate(`${ROUTES.consoleAuth}?${qs.toString()}`);
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="skip-links">
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
      </div>

      <PublicHeader />

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        <Breadcrumbs items={[{ label: "Managed Cloud Hosting" }]} className="mb-4" />

        <nav
          aria-label="Managed Cloud sections"
          className="mb-6 flex flex-wrap items-center gap-1.5 rounded-2xl border border-primary/30 bg-card p-2"
        >
          <span className="px-2.5 font-mono text-[10px] font-bold uppercase tracking-wider text-primary">
            MANAGED CLOUD
          </span>
          <span className="rounded-xl bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground">
            Managed Cloud
          </span>
          <Link to={ROUTES.cloudAgencies} className="rounded-xl px-3 py-1.5 text-xs font-bold text-muted-foreground hover:bg-muted hover:text-foreground">
            For Agencies
          </Link>
          <Link to={ROUTES.cloudVip} className="rounded-xl px-3 py-1.5 text-xs font-bold text-muted-foreground hover:bg-muted hover:text-foreground">
            Enterprise VIP
          </Link>
          <Link to={ROUTES.cloudStudio} className="rounded-xl px-3 py-1.5 text-xs font-bold text-muted-foreground hover:bg-muted hover:text-foreground">
            Local Studio &amp; Sync
          </Link>
          <Link to={ROUTES.pricing} className="rounded-xl px-3 py-1.5 text-xs font-bold text-muted-foreground hover:bg-muted hover:text-foreground">
            Pricing
          </Link>
          <Link to={ROUTES.migrate} className="rounded-xl px-3 py-1.5 text-xs font-bold text-muted-foreground hover:bg-muted hover:text-foreground">
            Migrate
          </Link>
        </nav>

        {/* Commercial .com Hero */}
        <section className="rounded-3xl border-2 border-border bg-card p-6 shadow-xs sm:p-10">
          <div className="grid gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:items-center">
            <div>
              <p className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-primary">
                <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
                MANAGED CLOUD HOSTING · ZERO-OPS EDGE COMMERCE
              </p>
              <h1 className="meow-font-studio mt-2 text-3xl font-bold leading-[1.06] tracking-tight text-foreground sm:text-5xl">
                Launch in 60 seconds. Leave with your entire ledger anytime.
              </h1>
              <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
                Managed Cloud Hosting runs the exact same Apache-2.0 Rust clearing house on
                a global 16-shard Cloudflare edge ring — with zero server ops, automated SSL, direct
                Stripe payouts, and <strong className="text-foreground">cryptographically sealed portability</strong> to{" "}
                <Link to={ROUTES.openSource} className="font-semibold text-primary underline">
                  self-hosted servers
                </Link>{" "}
                whenever you choose.
              </p>

              <form onSubmit={handleLaunch} className="mt-6 flex max-w-xl flex-col gap-2.5 sm:flex-row">
                <div className="flex flex-1 items-center rounded-xl border border-input bg-background px-3.5">
                  <Lock className="mr-2 h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
                  <span className="shrink-0 font-mono text-xs text-muted-foreground">
                    meow96.shop/store/
                  </span>
                  <input
                    type="text"
                    aria-label="Claim managed storefront handle"
                    placeholder="your-brand"
                    value={handle}
                    onChange={(e) => setHandle(e.target.value)}
                    className="h-11 w-full min-w-0 bg-transparent px-1 font-mono text-sm text-foreground focus-visible:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-6 text-sm font-bold text-primary-foreground shadow-sm hover:opacity-90 cursor-pointer"
                >
                  <span>Start Free Storefront</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </form>

              <div className="mt-4 flex flex-wrap gap-3 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" /> $0/mo Starter draft
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" /> 19 languages + RTL Arabic
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" /> 1-click Snapshot v4 export
                </span>
              </div>
            </div>

            <aside className="rounded-2xl border border-border bg-background p-5">
              <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
                <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-primary">
                  WHY SELF-HOST + MANAGED CLOUD BEATS CLOSED SAAS
                </span>
                <ArrowLeftRight className="h-4 w-4 text-primary" aria-hidden="true" />
              </div>
              <ol className="mt-4 space-y-3 text-xs leading-relaxed text-muted-foreground">
                <li className="rounded-xl border border-border bg-card p-3">
                  <strong className="text-foreground">1. Start effortlessly on Managed Cloud:</strong>{" "}
                  Claim a handle, pick a free zero-bloat theme, and start selling with zero DevOps.
                </li>
                <li className="rounded-xl border border-border bg-card p-3">
                  <strong className="text-foreground">2. Scale to 0% direct fees:</strong> Upgrade to
                  Studio ($79/mo) for 0% direct fees, or self-host on your own server at 0% fee forever.
                </li>
                <li className="rounded-xl border border-border bg-card p-3">
                  <strong className="text-foreground">3. Cryptographic anti-lock-in:</strong> Because
                  you can export a SHA-256-sealed Snapshot v4 bundle anytime, MEOW96 Cloud has to
                  earn your business every month.
                </li>
              </ol>
            </aside>
          </div>
        </section>

        {/* Managed Infrastructure Pillars */}
        <section aria-labelledby="cloud-pillars-heading" className="mt-12">
          <h2 id="cloud-pillars-heading" className="meow-font-studio text-2xl font-bold text-foreground sm:text-3xl">
            Managed infrastructure engineered for flash drops &amp; clean books
          </h2>
          <div className="mt-6 grid gap-5 md:grid-cols-2">
            {CLOUD_PILLARS.map(({ icon: Icon, title, detail, metric }) => (
              <article
                key={title}
                className="flex flex-col justify-between rounded-2xl border border-border bg-card p-5 shadow-xs"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-accent-foreground">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span className="rounded-full bg-background px-3 py-1 font-mono text-[11px] font-bold text-primary">
                      {metric}
                    </span>
                  </div>
                  <h3 className="meow-font-studio mt-4 text-lg font-bold text-foreground">{title}</h3>
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                    {detail}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Side-by-Side .org vs .com Matrix */}
        <section aria-labelledby="dual-matrix-heading" className="mt-12">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="font-mono text-xs font-bold uppercase tracking-wider text-primary">
                TWO DEPLOYMENT PATHS · ONE SOVEREIGN KERNEL
              </p>
              <h2 id="dual-matrix-heading" className="meow-font-studio mt-1 text-2xl font-bold text-foreground sm:text-3xl">
                Self-Hosted Open Source vs. Managed Cloud Hosting
              </h2>
            </div>
            <Link
              to={ROUTES.pricing}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline"
            >
              <span>See Full Pricing &amp; TCO Calculator</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-6 overflow-x-auto rounded-2xl border border-border bg-card shadow-xs">
            <table className="w-full min-w-[640px] border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-border bg-background/80 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                  <th className="px-4 py-3.5">Dimension</th>
                  <th className="px-4 py-3.5 text-foreground">Self-Hosted (Apache-2.0)</th>
                  <th className="px-4 py-3.5 text-primary">Managed Cloud Hosting</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {DUAL_MATRIX.map((row) => (
                  <tr key={row.dimension}>
                    <td className="px-4 py-3.5 font-bold text-foreground">{row.dimension}</td>
                    <td className="px-4 py-3.5 text-muted-foreground">{row.org}</td>
                    <td className="bg-accent/25 px-4 py-3.5 font-medium text-foreground">{row.com}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* MEOW96 VIP / Enterprise Dedicated Clusters */}
        <section
          aria-labelledby="vip-heading"
          className="mt-12 rounded-3xl border-2 border-[#ff8533]/35 bg-[#140d08] p-6 text-[#fff7ed] sm:p-8"
        >
          <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr] lg:items-center">
            <div>
              <p className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-[#ff8533]">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                MEOW96 VIP · ENTERPRISE DEDICATED COMMERCE
              </p>
              <h2 id="vip-heading" className="meow-font-studio mt-1.5 text-2xl font-bold sm:text-3xl">
                Dedicated Sovereign Clusters for High-Volume Brands &amp; Marketplaces
              </h2>
              <ul className="mt-4 space-y-2.5 text-xs text-[#d6b89c] sm:text-sm">
                {VIP_FEATURES.map((feat) => (
                  <li key={feat} className="flex items-start gap-2">
                    <Zap className="mt-0.5 h-4 w-4 shrink-0 text-[#ff8533]" aria-hidden="true" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/5 p-5">
              <div className="font-mono text-xs text-[#d6b89c]">Ready to compare or migrate?</div>
              <Link
                to={ROUTES.pricing}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#ff6b1a] px-5 text-xs font-bold text-white hover:opacity-90"
              >
                <span>Compare Plans &amp; VIP</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                to={ROUTES.migrate}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-[#ff8533]/40 bg-transparent px-5 text-xs font-bold text-[#ffd2a6] hover:bg-white/10"
              >
                <span>Migration Guides (Shopify, Woo, Etsy)</span>
              </Link>
              <Link
                to={ROUTES.openSource}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-white/15 px-5 text-xs font-bold text-[#fff7ed] hover:bg-white/10"
              >
                <span>Or Self-Host Free (0% Platform Fee)</span>
              </Link>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
