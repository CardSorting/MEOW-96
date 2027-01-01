// [LAYER: UI]
// Dual-Ecosystem Gateway Section — Mirrors & Supersedes WordPress.org + WordPress.com for Commerce.
// Segments visitors cleanly between Sovereign Open Source (.org) and Managed Edge Cloud (.com),
// unified by SHA-256 Snapshot v4 Portability and the Interactive Commerce Playground.

import { Link } from "react-router-dom";
import {
  ArrowLeftRight,
  ArrowRight,
  Check,
  Cloud,
  Download,
  FlaskConical,
  Puzzle,
  Server,
  ShieldCheck,
} from "lucide-react";
import { ROUTES } from "@/lib/routes";

interface DualEcosystemSectionProps {
  primaryCtaTo: string;
  isSignedIn: boolean;
}

export function DualEcosystemSection({
  primaryCtaTo,
  isSignedIn,
}: DualEcosystemSectionProps) {
  return (
    <section
      id="ecosystem"
      aria-labelledby="dual-ecosystem-heading"
      className="scroll-mt-20 border-b border-border bg-card/70 py-14 sm:py-20"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-3xl text-center">
          <p className="font-mono text-xs font-bold uppercase tracking-wider text-primary">
            TWO PATHS · ONE SOVEREIGN COMMERCE KERNEL
          </p>
          <h2
            id="dual-ecosystem-heading"
            className="meow-font-studio mt-2 text-2xl font-bold tracking-tight text-foreground sm:text-4xl"
          >
            Self-host the open kernel for free, or launch on Managed Cloud.
          </h2>
          <p className="mt-2.5 text-sm text-muted-foreground sm:text-base">
            One unified commerce platform with two ways to run: self-host the Apache-2.0 binary on
            your own infrastructure at 0% fee, or use MEOW96 Managed Cloud — with lossless SHA-256
            Snapshot v4 portability in both directions.
          </p>
        </div>

        <div className="mt-10 grid gap-6 lg:grid-cols-2">
          {/* Path A: Self-Hosted Open Source */}
          <article className="flex flex-col justify-between rounded-3xl border-2 border-border bg-card p-6 shadow-xs sm:p-7">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-background px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-wider text-foreground border border-border">
                  <Server className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  SELF-HOSTED · OPEN SOURCE
                </span>
                <span className="font-mono text-xs font-bold text-success">
                  Apache-2.0 · 0% Fee
                </span>
              </div>

              <h3 className="meow-font-studio mt-4 text-2xl font-bold text-foreground">
                Download, self-host &amp; own the 18 MB binary.
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                For founders, developers, agencies, and sovereign brands who want complete
                infrastructure ownership with zero external daemons and zero platform rent.
              </p>

              <ul className="mt-5 space-y-2.5 border-t border-border pt-4 text-xs text-foreground">
                <li className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                  <span>
                    <strong>5-Minute Installer (<code className="font-mono text-[11px]">/setup</code>):</strong> Choose Single-Tenant (1 store,
                    0% fee) or Multi-Tenant marketplace with live preflight checks.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                  <span>
                    <strong>Zero Daemon Sprawl:</strong> Built-in SQLite WAL 1W+4R pool (45.2K
                    read RPS) or swap Postgres/D1 behind clean <code className="font-mono text-[11px]">I*</code> traits.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                  <span>
                    <strong>Quarantined Extensions &amp; Free Themes:</strong> Capability-scoped
                    add-ons structurally barred from touching checkout or ledger locks.
                  </span>
                </li>
              </ul>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-2.5 border-t border-border pt-5">
              <Link
                to={ROUTES.setup}
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-foreground px-5 text-xs font-bold text-background hover:opacity-90"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>5-Min Setup</span>
              </Link>
              <Link
                to={ROUTES.openSource}
                className="inline-flex h-10 items-center gap-1.5 rounded-full border border-border bg-background px-4 text-xs font-bold text-foreground hover:border-primary/50"
              >
                <span>Self-Hosting Guide</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              <Link
                to={ROUTES.extend}
                className="inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-xs font-bold text-primary hover:underline"
              >
                <Puzzle className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Apps &amp; Extensions</span>
              </Link>
            </div>
          </article>

          {/* Path B: Managed Cloud */}
          <article className="flex flex-col justify-between rounded-3xl border-2 border-primary/50 bg-card p-6 shadow-sm sm:p-7">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-wider text-accent-foreground">
                  <Cloud className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  MANAGED CLOUD HOSTING
                </span>
                <span className="font-mono text-xs font-bold text-primary">
                  $0 Draft → 0% Studio
                </span>
              </div>

              <h3 className="meow-font-studio mt-4 text-2xl font-bold text-foreground">
                Instant managed edge storefront — zero DevOps.
              </h3>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                For merchants, creators, and VIP enterprise brands who want the exact same Rust
                clearing house hosted on Cloudflare&apos;s 16-shard edge ring with automated backups.
              </p>

              <ul className="mt-5 space-y-2.5 border-t border-border pt-4 text-xs text-foreground">
                <li className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                  <span>
                    <strong>Sub-20ms Global Edge:</strong> 16-shard Durable Object cart coalescing,
                    managed TLS custom domains, and zero-oversell drops.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                  <span>
                    <strong>Direct-Liability Stripe Payouts:</strong> Project Breakwater safety
                    without legacy Express lockouts, plus 19 languages included.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                  <span>
                    <strong>VIP Dedicated Clusters &amp; Zero Lock-In:</strong> Export a SHA-256
                    Snapshot v4 bundle anytime and self-host on your own server with zero data loss.
                  </span>
                </li>
              </ul>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-2.5 border-t border-border pt-5">
              <Link
                to={primaryCtaTo}
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-5 text-xs font-bold text-primary-foreground shadow-xs hover:opacity-90"
              >
                <span>{isSignedIn ? "Open Merchant Console" : "Start Free on Cloud"}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
              <Link
                to={ROUTES.cloud}
                className="inline-flex h-10 items-center gap-1.5 rounded-full border border-border bg-background px-4 text-xs font-bold text-foreground hover:border-primary/50"
              >
                <span>Managed Cloud Details</span>
              </Link>
              <Link
                to={ROUTES.pricing}
                className="inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-xs font-bold text-primary hover:underline"
              >
                <span>Plans &amp; VIP</span>
              </Link>
            </div>
          </article>
        </div>

        {/* Shared Anti-Lock-In & Playground Strip */}
        <div className="mt-6 flex flex-col items-start justify-between gap-4 rounded-2xl border border-border bg-background p-5 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent text-primary">
              <ArrowLeftRight className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <strong className="meow-font-studio text-sm font-bold text-foreground sm:text-base">
                  Self-Hosted ↔ Managed Cloud Portability + Live Interactive Sandbox
                </strong>
                <span className="inline-flex items-center gap-1 rounded-full bg-card border border-border px-2 py-0.5 font-mono text-[10px] font-bold text-success">
                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                  SHA-256 v4
                </span>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Test flash-drop conservation, Hamilton 0¢ penny allocation, and 1-byte tamper
                rejection directly in your browser — no signup needed.
              </p>
            </div>
          </div>
          <Link
            to={ROUTES.playground}
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-primary/50 bg-card px-5 text-xs font-bold text-primary hover:bg-accent"
          >
            <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Open Playground</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
