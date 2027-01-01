// [LAYER: UI]
// MEOW96 Open Source (.org) Hub — Sovereign Self-Hosted Commerce Kernel, 5-Minute Installer,
// Four Freedoms of Sovereign Commerce, Live Portability Manifest & 4-Target Deploy Generator.

import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  FlaskConical,
  Layers,
  Lock,
  Puzzle,
  Server,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { fetchPortabilityManifest } from "@/api/ecosystemClient";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import {
  buildDeploymentCommand,
  FOUR_COMMERCE_FREEDOMS_FALLBACK,
  type DeployTarget,
} from "@/lib/ecosystem-blueprints";
import { cn } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import { INDEX_ROBOTS, usePageSeo } from "@/lib/seo";
import type { DeploymentMode, PortabilityManifest } from "@/types/meow96";

const DEPLOY_TARGETS: ReadonlyArray<{ id: DeployTarget; label: string; hint: string }> = [
  { id: "binary", label: "Single Binary (18 MB)", hint: "Zero daemons · SQLite WAL R/W4" },
  { id: "docker", label: "Docker Container", hint: "Persistent volume · 5-min setup" },
  { id: "cloudflare", label: "Cloudflare Edge", hint: "16-shard DO + D1 global ring" },
  { id: "rust_crate", label: "Embedded Rust Crate", hint: "Swap custom I* storage traits" },
];

const JOYZONES = [
  { zone: "PLUMBING", path: "src/plumbing/", role: "SHA-256/HMAC, striped locks, rate limits, Gradient2 math — 0 upward imports." },
  { zone: "DOMAIN", path: "src/domain/", role: "Pure Money/Hamilton 0¢ math, tax rules, inventory conservation & I* traits — 0% I/O." },
  { zone: "INFRASTRUCTURE", path: "src/infrastructure/", role: "SQLite WAL 1W+4R pool, Stripe TLS gateway, SSRF-shielded outbox & CF Edge." },
  { zone: "CORE", path: "src/core/", role: "CommerceKernel, 6-lane adaptive bulkheads, ExpressSettling & Snapshot v4 portability." },
  { zone: "UI", path: "src/ui/ + frontend/", role: "Axum 100+ HTTP routes, React 19 Storefront, Merchant Console & 5-Min Installer." },
] as const;

export function OpenSourceHubPage() {
  const [target, setTarget] = useState<DeployTarget>("binary");
  const [mode, setMode] = useState<DeploymentMode>("single_tenant");
  const [storeSlug, setStoreSlug] = useState("my-shop");
  const [copied, setCopied] = useState(false);
  const [manifest, setManifest] = useState<PortabilityManifest | null>(null);

  usePageSeo(
    useMemo(
      () => ({
        title: "Self-Host MEOW96 Free (Apache-2.0) — 18 MB Rust Commerce Kernel",
        description:
          "Download and self-host MEOW96 at 0% platform rent: single 18 MB Rust binary, zero external daemons, 5-minute installer, quarantined extensions, and SHA-256 Snapshot v4 portability.",
        canonicalPath: "/open-source",
        robots: INDEX_ROBOTS,
        keywords: [
          "open source ecommerce",
          "self hosted commerce kernel",
          "wordpress org for commerce",
          "rust ecommerce binary",
          "zero platform fee store",
        ],
      }),
      [],
    ),
  );

  useEffect(() => {
    let alive = true;
    fetchPortabilityManifest()
      .then((m) => {
        if (alive) setManifest(m);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const commandText = useMemo(
    () => buildDeploymentCommand({ target, mode, storeSlug }),
    [target, mode, storeSlug],
  );

  const freedoms = manifest?.four_commerce_freedoms ?? FOUR_COMMERCE_FREEDOMS_FALLBACK;

  function handleCopy() {
    void navigator.clipboard?.writeText(commandText);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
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
        <Breadcrumbs items={[{ label: "Self-Host (Open Source)" }]} className="mb-4" />

        <nav
          aria-label="Self-Hosting & Open Source sections"
          className="mb-6 flex flex-wrap items-center gap-1.5 rounded-2xl border border-border bg-card p-2"
        >
          <span className="px-2.5 font-mono text-[10px] font-bold uppercase tracking-wider text-primary">
            SELF-HOST &amp; OPEN SOURCE
          </span>
          <span className="rounded-xl bg-primary px-3 py-1.5 text-xs font-bold text-primary-foreground">
            Self-Host Overview
          </span>
          <Link to={ROUTES.openSourceHosting} className="rounded-xl px-3 py-1.5 text-xs font-bold text-muted-foreground hover:bg-muted hover:text-foreground">
            VPS &amp; Docker
          </Link>
          <Link to={ROUTES.openSourceDevelopers} className="rounded-xl px-3 py-1.5 text-xs font-bold text-muted-foreground hover:bg-muted hover:text-foreground">
            API &amp; CLI
          </Link>
          <Link to={ROUTES.openSourceCommunity} className="rounded-xl px-3 py-1.5 text-xs font-bold text-muted-foreground hover:bg-muted hover:text-foreground">
            Open-Source Commons
          </Link>
          <Link to={ROUTES.extend} className="rounded-xl px-3 py-1.5 text-xs font-bold text-muted-foreground hover:bg-muted hover:text-foreground">
            Apps &amp; Extensions
          </Link>
          <Link to={ROUTES.extendBlueprints} className="rounded-xl px-3 py-1.5 text-xs font-bold text-muted-foreground hover:bg-muted hover:text-foreground">
            Starter Blueprints
          </Link>
          <Link to={ROUTES.showcase} className="rounded-xl px-3 py-1.5 text-xs font-bold text-muted-foreground hover:bg-muted hover:text-foreground">
            Showcase
          </Link>
        </nav>

        {/* Sovereign .org Gateway Hero */}
        <section className="rounded-3xl border-2 border-border bg-card p-6 shadow-xs sm:p-10">
          <div className="grid gap-8 lg:grid-cols-[1.2fr_0.8fr] lg:items-center">
            <div>
              <p className="font-mono text-xs font-bold uppercase tracking-wider text-primary">
                SELF-HOSTED · APACHE-2.0 PUBLIC COMMERCE INFRASTRUCTURE
              </p>
              <h1 className="meow-font-studio mt-2 text-3xl font-bold leading-[1.06] tracking-tight text-foreground sm:text-5xl">
                Own the entire commerce clearing house. 0% rent, forever.
              </h1>
              <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
                The open-source edition of MEOW96 gives you the full <strong className="text-foreground">18 MB Rust kernel</strong>,
                6-store SQLite WAL pool, Cloudflare 16-shard edge layer, and React 19 storefront with
                zero feature paywalls. Self-host on a $5 VPS today, or move cleanly to{" "}
                <Link to={ROUTES.cloud} className="font-semibold text-primary underline">
                  MEOW96 Managed Cloud
                </Link>{" "}
                whenever you want managed edge hosting.
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Link
                  to={ROUTES.setup}
                  className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-6 text-sm font-bold text-primary-foreground shadow-sm transition-opacity hover:opacity-90"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>Get MEOW96 (5-Min Setup)</span>
                </Link>
                <Link
                  to={ROUTES.playground}
                  className="inline-flex h-11 items-center gap-2 rounded-full border border-border bg-background px-5 text-sm font-bold text-foreground hover:border-primary/50"
                >
                  <FlaskConical className="h-4 w-4 text-primary" aria-hidden="true" />
                  <span>Launch Commerce Playground</span>
                </Link>
                <Link
                  to={ROUTES.extend}
                  className="inline-flex h-11 items-center gap-2 rounded-full border border-border bg-background px-5 text-sm font-bold text-foreground hover:border-primary/50"
                >
                  <Puzzle className="h-4 w-4 text-primary" aria-hidden="true" />
                  <span>Extend Directory</span>
                </Link>
              </div>
            </div>

            {/* Live Kernel Site Health & Proof Plate */}
            <aside className="rounded-2xl border border-[#ff8533]/35 bg-[#140d08] p-5 text-[#fff7ed]">
              <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
                <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#ff8533]">
                  LIVE PORTABILITY MANIFEST
                </span>
                <span className="rounded-full bg-[#0b7a4b]/25 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#34d399]">
                  {manifest ? "API CONNECTED" : "STATIC SPEC"}
                </span>
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-3 text-xs tabular-nums">
                <div className="rounded-xl bg-white/5 p-3">
                  <dt className="text-[10px] uppercase tracking-wider text-[#d6b89c]">License</dt>
                  <dd className="mt-1 font-mono text-sm font-bold">{manifest?.license ?? "Apache-2.0"}</dd>
                </div>
                <div className="rounded-xl bg-white/5 p-3">
                  <dt className="text-[10px] uppercase tracking-wider text-[#d6b89c]">Binary Size</dt>
                  <dd className="mt-1 font-mono text-sm font-bold">18 MB · 0 daemons</dd>
                </div>
                <div className="rounded-xl bg-white/5 p-3">
                  <dt className="text-[10px] uppercase tracking-wider text-[#d6b89c]">Inventory Proof</dt>
                  <dd className="mt-1 font-mono text-sm font-bold text-[#34d399]">
                    {manifest ? (manifest.inventory_conservation_healthy ? "CONSERVED" : "CHECK") : "CONSERVED"}
                  </dd>
                </div>
                <div className="rounded-xl bg-white/5 p-3">
                  <dt className="text-[10px] uppercase tracking-wider text-[#d6b89c]">Portability</dt>
                  <dd className="mt-1 font-mono text-sm font-bold">
                    SHA-256 v{manifest?.snapshot_schema_version ?? 4}
                  </dd>
                </div>
              </dl>
              <p className="mt-3 font-mono text-[11px] text-[#d6b89c]">
                Endpoint: <span className="text-[#fff7ed]">GET /api/v1/portability/manifest</span>
              </p>
            </aside>
          </div>
        </section>

        {/* Interactive 4-Target Deployment Blueprint Generator */}
        <section aria-labelledby="deploy-blueprint-heading" className="mt-10 rounded-3xl border border-border bg-card p-6 shadow-xs sm:p-8">
          <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="font-mono text-xs font-bold uppercase tracking-wider text-primary">
                INSTALL IN 5 MINUTES · ZERO DAEMON SPRAWL
              </p>
              <h2 id="deploy-blueprint-heading" className="meow-font-studio mt-1 text-2xl font-bold text-foreground sm:text-3xl">
                Interactive Self-Host Blueprint Generator
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Pick your runtime target and topology. Single-Tenant locks to 1 store with 0% fee and zero third-party seller risk.
              </p>
            </div>
            <div className="inline-flex rounded-xl border border-border bg-background p-1">
              <button
                type="button"
                onClick={() => setMode("single_tenant")}
                aria-pressed={mode === "single_tenant"}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer",
                  mode === "single_tenant"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                Single-Tenant (1 Store)
              </button>
              <button
                type="button"
                onClick={() => setMode("multi_tenant")}
                aria-pressed={mode === "multi_tenant"}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer",
                  mode === "multi_tenant"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                Multi-Tenant (Marketplace)
              </button>
            </div>
          </div>

          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {DEPLOY_TARGETS.map((item) => {
              const active = target === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTarget(item.id)}
                  aria-pressed={active}
                  className={cn(
                    "rounded-2xl border p-3.5 text-left transition-colors cursor-pointer",
                    active
                      ? "border-primary bg-accent/50 text-foreground"
                      : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground",
                  )}
                >
                  <div className="text-xs font-bold text-foreground">{item.label}</div>
                  <div className="mt-0.5 text-[11px]">{item.hint}</div>
                </button>
              );
            })}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-foreground">
              <span>Primary store slug:</span>
              <input
                type="text"
                value={storeSlug}
                onChange={(e) =>
                  setStoreSlug(
                    e.target.value
                      .toLowerCase()
                      .replace(/[^a-z0-9-]+/g, "-")
                      .slice(0, 40),
                  )
                }
                className="h-9 rounded-lg border border-border bg-background px-3 font-mono text-xs text-foreground"
              />
            </label>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3.5 text-xs font-bold text-foreground hover:border-primary/50 cursor-pointer"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? "Copied command" : "Copy command"}</span>
            </button>
          </div>

          <pre className="mt-3 overflow-x-auto rounded-2xl border border-[#ff8533]/25 bg-[#140d08] p-4 font-mono text-xs leading-relaxed text-[#fff7ed]">
            <code>{commandText}</code>
          </pre>
        </section>

        {/* The Four Freedoms of Sovereign Commerce */}
        <section aria-labelledby="freedoms-heading" className="mt-12">
          <div className="max-w-2xl">
            <p className="font-mono text-xs font-bold uppercase tracking-wider text-primary">
              SUPERCEDING THE OPEN-SOURCE BILL OF RIGHTS FOR COMMERCE
            </p>
            <h2 id="freedoms-heading" className="meow-font-studio mt-1 text-2xl font-bold text-foreground sm:text-3xl">
              The Four Freedoms of Sovereign Commerce
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              WordPress popularized four software freedoms for publishing. MEOW96 extends them into
              cryptographically enforced commerce invariants so neither your money nor your ledger can ever be held hostage.
            </p>
          </div>

          <div className="mt-6 grid gap-5 md:grid-cols-2">
            {freedoms.map((freedom) => (
              <article
                key={freedom.code}
                className="flex min-w-0 flex-col justify-between rounded-2xl border border-border bg-card p-5 shadow-xs"
              >
                <div className="min-w-0">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-primary">
                    {freedom.code}
                  </span>
                  <h3 className="meow-font-studio mt-1.5 text-lg font-bold text-foreground">
                    {freedom.title}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                    {freedom.guarantee}
                  </p>
                </div>
                <div className="mt-4 flex min-w-0 items-start gap-2 rounded-xl border border-border bg-background px-3 py-2 font-mono text-[11px] text-foreground">
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
                  <span className="min-w-0 [overflow-wrap:anywhere]">{freedom.enforcement}</span>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* 5-Zone Joyzoning & Extensibility Architecture */}
        <section aria-labelledby="joyzoning-heading" className="mt-12 rounded-3xl border border-border bg-card p-6 shadow-xs sm:p-8">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="font-mono text-xs font-bold uppercase tracking-wider text-primary">
                WHY MEOW96 EXTENSIONS NEVER CRASH CHECKOUT
              </p>
              <h2 id="joyzoning-heading" className="meow-font-studio mt-1 text-2xl font-bold text-foreground sm:text-3xl">
                Strict 5-Zone Joyzoning &amp; I* Trait Contracts
              </h2>
            </div>
            <Link
              to={ROUTES.extend}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline"
            >
              <span>Inspect Quarantined Extensions</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-6 grid gap-3 md:grid-cols-5">
            {JOYZONES.map((z) => (
              <div key={z.zone} className="rounded-2xl border border-border bg-background p-4">
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-xs font-bold text-primary">{z.zone}</span>
                  <Layers className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                </div>
                <div className="mt-1 font-mono text-[10px] text-muted-foreground">{z.path}</div>
                <p className="mt-2 text-xs leading-relaxed text-foreground">{z.role}</p>
              </div>
            ))}
          </div>

          <div className="mt-6 grid gap-4 border-t border-border pt-6 sm:grid-cols-3">
            <div className="flex items-start gap-2.5 text-xs">
              <Server className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <div>
                <strong className="text-foreground">Zero-Rewrite Scaling:</strong> Start on SQLite WAL R/W4
                (45.2K read RPS) and swap in Postgres/D1 behind <code className="font-mono">I*</code> traits with 0 domain edits.
              </div>
            </div>
            <div className="flex items-start gap-2.5 text-xs">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <div>
                <strong className="text-foreground">Project Breakwater $0 Guard:</strong> Self-hosted
                installs ship with live seller settlement safely OFF until explicitly funded.
              </div>
            </div>
            <div className="flex items-start gap-2.5 text-xs">
              <Terminal className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <div>
                <strong className="text-foreground">Native MEOW-JOY Governance:</strong> Run{" "}
                <code>npm run verify</code> to prove all 13 security, Joyzoning, and runtime gates.
              </div>
            </div>
          </div>
        </section>

        {/* Bottom Bridge to Managed Cloud (.com) */}
        <section className="mt-10 flex flex-col items-start justify-between gap-5 rounded-3xl border-2 border-[#ff8533]/35 bg-[#140d08] p-6 text-[#fff7ed] sm:flex-row sm:items-center sm:p-8">
          <div>
            <p className="font-mono text-xs font-bold uppercase tracking-wider text-[#ff8533]">
              PREFER ZERO-OPS MANAGED HOSTING?
            </p>
            <h2 className="meow-font-studio mt-1 text-2xl font-bold text-[#fff7ed]">
              Run the exact same kernel on MEOW96 Managed Cloud
            </h2>
            <p className="mt-1.5 max-w-xl text-xs text-[#d6b89c] sm:text-sm">
              Zero server maintenance, global Cloudflare 16-shard edge caching, automated Snapshot v4
              backups — and 1-click export back to self-hosted anytime.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              to={ROUTES.cloud}
              className="inline-flex h-11 items-center gap-2 rounded-full bg-[#ff6b1a] px-6 text-xs font-bold text-white hover:opacity-90"
            >
              <Cpu className="h-4 w-4" aria-hidden="true" />
              <span>Explore Managed Cloud</span>
            </Link>
            <Link
              to={ROUTES.setup}
              className="inline-flex h-11 items-center gap-2 rounded-full border border-[#ff8533]/40 bg-[#1d130d] px-5 text-xs font-bold text-[#ffd2a6] hover:bg-[#2b1d14]"
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>Open 5-Min Installer</span>
            </Link>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
