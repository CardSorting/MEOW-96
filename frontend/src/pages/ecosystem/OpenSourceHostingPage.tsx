// [LAYER: UI]
// MEOW96.org/hosting — Verified Self-Hosting Infrastructure Matrix & Breakwater Readiness Guide.
// Mirrors & supersedes wordpress.org/hosting with real hardware budgets, RPS benchmarks, and 0-daemon specs.

import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Check, Cloud, HardDrive, Server, ShieldCheck } from "lucide-react";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { ROUTES } from "@/lib/routes";
import { INDEX_ROBOTS, usePageSeo } from "@/lib/seo";
import { OrgPillarNav } from "./OrgPillarNav";

const HOSTING_PROFILES = [
  {
    name: "Single-Node VPS ($5–$12/mo)",
    providers: "Hetzner · DigitalOcean · Vultr · Linode",
    footprint: "1–2 vCPU · 1 GB RAM · 20 GB NVMe",
    throughput: "2,768 durable orders/s · 45.2K WAL read RPS",
    topology: "Single-Tenant (0% fee) · 0 external daemons",
    notes: "Runs the 18 MB Rust binary + SQLite WAL R/W4 + separate .extensions.sqlite behind Caddy/Nginx TLS.",
  },
  {
    name: "Hybrid Edge + Origin",
    providers: "Cloudflare Workers + 16-Shard DO + D1 + Origin VPS",
    footprint: "Global Edge L1/D1 + 1 Origin Binary",
    throughput: "Sub-20ms global catalog reads + N->1 cart coalescing",
    topology: "Single-Tenant or Multi-Tenant Flash Drops",
    notes: "Edge absorbs browsing bursts and coalesces cart mutations while origin enforces 64-stripe stock conservation.",
  },
  {
    name: "Container & Orchestrated Fleets",
    providers: "Fly.io · Railway · Render · Kubernetes (StatefulSet)",
    footprint: "Multi-stage Distroless Docker image + Persistent Volume",
    throughput: "Automated healthz, Prometheus /metrics & graceful Snapshot v4 flush",
    topology: "Agency multi-store or Sovereign Marketplace",
    notes: "Ships with Dockerfile, MEOW96_SETUP_TOKEN boot guard, and 0o600 SQLite permissions.",
  },
  {
    name: "Managed Cloud & VIP",
    providers: "MEOW96 Managed Cloud · MEOW96 VIP Dedicated",
    footprint: "Zero-ops managed edge ring + automated SHA-256 backups",
    throughput: "Custom SLA · Dedicated Postgres/D1 I* storage",
    topology: "Instant launch with 1-click export back to self-hosted",
    notes: "Same Apache-2.0 kernel with zero lock-in — export your Snapshot v4 bundle anytime.",
  },
] as const;

const HOST_REQUIREMENTS = [
  "Persistent POSIX volume for MEOW96_SQLITE_PATH (plus automatic sibling .extensions.sqlite WAL file)",
  "HTTPS / TLS 1.3 termination in front of the Axum origin (Caddy, Nginx, or Cloudflare Tunnel)",
  "MEOW96_INTERNAL_SECRET (>= 16 chars) mandatory when binding non-loopback with live Stripe keys",
  "MEOW96_SETUP_TOKEN recommended on public internet first-boot to gate POST /api/v1/setup/initialize",
  "Publicly reachable /api/v1/webhooks/payments and /api/v1/webhooks/breakwater for 1-strike auto-quarantine",
] as const;

export function OpenSourceHostingPage() {
  usePageSeo(
    useMemo(
      () => ({
        title: "Self-Hosting Topologies & Hardware Specs | MEOW96",
        description:
          "Run the 18 MB MEOW96 Rust commerce kernel anywhere: $5 VPS with zero external daemons, Cloudflare 16-shard Edge, Docker/Kubernetes, or MEOW96 Managed Cloud.",
        canonicalPath: "/open-source/hosting",
        robots: INDEX_ROBOTS,
      }),
      [],
    ),
  );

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
            { label: "VPS & Docker Specs" },
          ]}
          className="mb-4"
        />
        <OrgPillarNav />

        <section className="rounded-3xl border-2 border-border bg-card p-6 shadow-xs sm:p-10">
          <p className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-primary">
            <Server className="h-3.5 w-3.5" aria-hidden="true" />
            SELF-HOSTING SPECS · ZERO DAEMON SPRAWL
          </p>
          <h1 className="meow-font-studio mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            Host an entire commerce clearing house on a $5 VPS — or scale globally.
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            Traditional open-source commerce demands PHP/Node app pools, Postgres/MySQL, Redis,
            OpenSearch, and background workers before taking your first dollar. MEOW96 boots as one
            18 MB binary with an embedded SQLite WAL R/W4 pool and a physically isolated{" "}
            <code className="font-mono text-xs">.extensions.sqlite</code> file.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              to={ROUTES.setup}
              className="inline-flex h-10 items-center gap-2 rounded-full bg-primary px-5 text-xs font-bold text-primary-foreground hover:opacity-90"
            >
              <span>Run 5-Minute Installer</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <Link
              to={ROUTES.cloud}
              className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-background px-5 text-xs font-bold text-foreground hover:border-primary/50"
            >
              <Cloud className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              <span>Prefer Managed Cloud Hosting?</span>
            </Link>
          </div>
        </section>

        <section aria-label="Verified hosting topologies" className="mt-8 grid gap-5 md:grid-cols-2">
          {HOSTING_PROFILES.map((hp) => (
            <article key={hp.name} className="flex flex-col justify-between rounded-2xl border border-border bg-card p-6 shadow-xs">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="meow-font-studio text-lg font-bold text-foreground">{hp.name}</h2>
                  <HardDrive className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                </div>
                <p className="mt-1 font-mono text-[11px] font-semibold text-primary">{hp.providers}</p>
                <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{hp.notes}</p>
              </div>
              <dl className="mt-4 space-y-1.5 border-t border-border pt-3 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Footprint</dt>
                  <dd className="font-mono font-semibold text-foreground text-right">{hp.footprint}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Measured Scale</dt>
                  <dd className="font-mono font-semibold text-success text-right">{hp.throughput}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Best For</dt>
                  <dd className="font-semibold text-foreground text-right">{hp.topology}</dd>
                </div>
              </dl>
            </article>
          ))}
        </section>

        <section className="mt-10 rounded-3xl border border-border bg-card p-6 sm:p-8">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" aria-hidden="true" />
            <h2 className="meow-font-studio text-xl font-bold text-foreground">
              Production Host Requirements &amp; Breakwater Fail-Closed Boot Checks
            </h2>
          </div>
          <ul className="mt-4 space-y-2.5 text-xs text-foreground sm:text-sm">
            {HOST_REQUIREMENTS.map((req) => (
              <li key={req} className="flex items-start gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                <span>{req}</span>
              </li>
            ))}
          </ul>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
