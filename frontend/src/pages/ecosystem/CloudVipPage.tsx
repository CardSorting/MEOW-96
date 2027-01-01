// [LAYER: UI]
// MEOW96.com/vip — MEOW96 VIP Enterprise Dedicated Commerce Architecture.
// Mirrors & supersedes WordPress VIP with dedicated single-tenant Rust clearing houses,
// 0.76ms flash-drop guarantees, Project Breakwater risk ops, and zero-downtime migration.

import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Check, Crown, Lock, ShieldCheck, Zap } from "lucide-react";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { ROUTES } from "@/lib/routes";
import { INDEX_ROBOTS, usePageSeo } from "@/lib/seo";
import { CloudPillarNav } from "./CloudPillarNav";

const VIP_TIERS = [
  {
    name: "VIP Standard",
    price: "$299/mo",
    sla: "99.95% SLA · 60-min response",
    highlights: [
      "Dedicated single-tenant Rust clearing house + 0.0% direct platform fee",
      "16-shard Cloudflare Edge ring + automated hourly SHA-256 Snapshot v4 backups",
      "Project Breakwater Direct-Liability Stripe configuration & webhook monitoring",
    ],
  },
  {
    name: "VIP Enhanced",
    price: "$899/mo",
    sla: "99.99% SLA · 30-min response",
    highlights: [
      "Multi-node HA PostgreSQL / Cloudflare D1 adapters behind I* storage traits",
      "Custom flash-drop ExpressSettling admission tuning + dedicated load testing",
      "Guided zero-downtime migration from Shopify Plus, Magento, or commercetools",
    ],
  },
  {
    name: "VIP Sovereign Signature",
    price: "Custom",
    sla: "99.995% SLA · 15-min dedicated engineer",
    highlights: [
      "Active-active multi-region deployment inside your VPC or dedicated metal",
      "Custom GAAP/IFRS SHA-256 double-entry ledger streaming exports",
      "Full source-level Apache-2.0 exit guarantee with live cutover rehearsals",
    ],
  },
] as const;

export function CloudVipPage() {
  usePageSeo(
    useMemo(
      () => ({
        title: "MEOW96 VIP Enterprise — Dedicated Sovereign Commerce Clearing Houses",
        description:
          "Mission-critical dedicated Rust commerce clusters with 0.0% direct fees, 0.76ms flash-drop settlement, SHA-256 double-entry accounting, and enterprise SLAs.",
        canonicalPath: "/cloud/vip",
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
            { label: "Managed Cloud Hosting", to: ROUTES.cloud },
            { label: "Enterprise VIP" },
          ]}
          className="mb-4"
        />
        <CloudPillarNav />

        <section className="rounded-3xl border-2 border-[#ff8533]/40 bg-[#140d08] p-6 text-[#fff7ed] sm:p-10">
          <p className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-[#ff8533]">
            <Crown className="h-3.5 w-3.5" aria-hidden="true" />
            MEOW96 VIP · ENTERPRISE SOVEREIGN COMMERCE APEX
          </p>
          <h1 className="meow-font-studio mt-2 max-w-3xl text-3xl font-bold leading-[1.06] tracking-tight sm:text-5xl">
            Enterprise SLAs on mathematically verifiable open-source machinery.
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-relaxed text-[#d6b89c] sm:text-base">
            Replace $2,300+/mo closed SaaS GMV tolls and six-daemon enterprise monoliths with a
            dedicated 18 MB Rust clearing house: 0 oversells, 0¢ penny drift, 0% direct platform
            commission, and cryptographic proof on every journal entry.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              to={ROUTES.pricing}
              className="inline-flex h-11 items-center gap-2 rounded-full bg-[#ff6b1a] px-6 text-xs font-bold text-white hover:opacity-90"
            >
              <span>Compare VIP vs. Cloud Plans</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              to={ROUTES.playground}
              className="inline-flex h-11 items-center gap-2 rounded-full border border-[#ff8533]/40 px-5 text-xs font-bold text-[#ffd2a6] hover:bg-white/10"
            >
              <Zap className="h-4 w-4" aria-hidden="true" />
              <span>Stress-Test Flash Drops Live</span>
            </Link>
          </div>
        </section>

        <section aria-label="VIP Enterprise Tiers" className="mt-10 grid gap-6 lg:grid-cols-3">
          {VIP_TIERS.map((tier) => (
            <article key={tier.name} className="flex flex-col justify-between rounded-2xl border border-border bg-card p-6 shadow-xs">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="meow-font-studio text-xl font-bold text-foreground">{tier.name}</h2>
                  <span className="font-mono text-sm font-bold text-primary">{tier.price}</span>
                </div>
                <p className="mt-1 font-mono text-[11px] font-semibold text-success">{tier.sla}</p>
                <ul className="mt-4 space-y-2.5 border-t border-border pt-4 text-xs text-foreground">
                  {tier.highlights.map((h) => (
                    <li key={h} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <Link
                to={`${ROUTES.consoleAuth}?tab=signup&plan=enterprise`}
                className="mt-6 inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground hover:opacity-90"
              >
                <span>Request {tier.name}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </article>
          ))}
        </section>

        <section className="mt-10 grid gap-4 rounded-3xl border border-border bg-card p-6 sm:grid-cols-3">
          <div className="flex items-start gap-2.5 text-xs">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <strong className="text-foreground">0 High/Med Trust Findings:</strong> Continuously
              verified across 1,100+ files with connect-time DNS-rebinding SSRF shields.
            </div>
          </div>
          <div className="flex items-start gap-2.5 text-xs">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <strong className="text-foreground">Zero Vendor Hostage:</strong> Full SHA-256
              Snapshot v4 + isolated extension bundle portability back to your own hardware anytime.
            </div>
          </div>
          <div className="flex items-start gap-2.5 text-xs">
            <Zap className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <strong className="text-foreground">Measured Release Performance:</strong> 45.2K WAL
              read RPS, 2,768 durable orders/s, and 0.76ms 50-buyer flash-drop settlement.
            </div>
          </div>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
