// [LAYER: UI]
// MEOW96.org/community — Open Commerce Commons, "5% for Sovereign Commerce" Pledge,
// ADRs 0001..0007, Blameless Postmortems PM-001..004, and Contributor Working Groups.

import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BookOpen, HeartHandshake, ShieldCheck, Users } from "lucide-react";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { ROUTES } from "@/lib/routes";
import { INDEX_ROBOTS, usePageSeo } from "@/lib/seo";
import { OrgPillarNav } from "./OrgPillarNav";

const WORKING_GROUPS = [
  {
    team: "Core Clearing House & Rust Kernel",
    focus: "64-stripe inventory proofs, Hamilton 0¢ math, CheckoutAdmissionCoordinator, SQLite WAL & Postgres I* adapters.",
  },
  {
    team: "Security, Trust & Project Breakwater",
    focus: "Connect-time DNS-rebinding SSRF shields, Direct-Liability Stripe rails, 1-strike auto-quarantine, and adversarial suites.",
  },
  {
    team: "Themes, Accessibility & 19+ Locales",
    focus: "WCAG 2.1 AA creme/espresso themes, RTL Arabic parity, Core Web Vitals, and new language packs.",
  },
  {
    team: "Quarantined Extensions & Blueprints",
    focus: "Capability-scoped extensions, declarative vertical commerce blueprints, and isolated .extensions.sqlite tooling.",
  },
] as const;

const INSTITUTIONAL_MEMORY = [
  { id: "ADR-0001", title: "Partitioned Multi-Tenant Commerce Kernel & 5-Zone Joyzoning" },
  { id: "ADR-0002", title: "Fair Checkout Admission (ExpressSettling) & 16-Shard Edge Cart Coherence" },
  { id: "ADR-0003", title: "SQLite WAL Read/Write Split Pool (1W + 4R) & Zero-Daemon Persistence" },
  { id: "ADR-0004", title: "Non-HoL Concurrent Outbox, Connect-Time DNS SSRF Shield & Stripe Sandbox" },
  { id: "ADR-0005", title: "Quarantined Creator Extensions & Brand Distillation" },
  { id: "ADR-0006", title: "Project Breakwater Exposure Control ($0 Default Live Allowance)" },
  { id: "ADR-0007", title: "Iron Citadel v4 Hybrid Direct-Liability & Fortress Hardening Passes 1–7" },
] as const;

export function OpenSourceCommunityPage() {
  usePageSeo(
    useMemo(
      () => ({
        title: "Open-Source Commons — Governance, 5% Pledge & Architecture Decisions | MEOW96",
        description:
          "Join the Open Commerce Commons behind MEOW96: Apache-2.0 governance, Five Percent for Sovereign Commerce pledge, ADRs 0001–0007, and contributor teams.",
        canonicalPath: "/open-source/community",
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
            { label: "Open-Source Commons" },
          ]}
          className="mb-4"
        />
        <OrgPillarNav />

        <section className="rounded-3xl border-2 border-border bg-card p-6 shadow-xs sm:p-10">
          <p className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-primary">
            <HeartHandshake className="h-3.5 w-3.5" aria-hidden="true" />
            OPEN COMMERCE COMMONS · 5% FOR SOVEREIGN COMMERCE
          </p>
          <h1 className="meow-font-studio mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            Built to outlive any single vendor — sustained by open engineering.
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            Inspired by WordPress&apos;s <em>Five for the Future</em>, MEOW96 invites agencies,
            hosted cloud operators, and high-volume brands running at 0% platform rent to dedicate
            5% of engineering time or sponsorship back into shared <code className="font-mono text-xs">I*</code> adapters, security audits,
            locale packs, and reproducible benchmarks.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              to={ROUTES.openSourceDevelopers}
              className="inline-flex h-10 items-center gap-2 rounded-full bg-primary px-5 text-xs font-bold text-primary-foreground hover:opacity-90"
            >
              <span>Read Developer Handbook</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <Link
              to={ROUTES.cloudAgencies}
              className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-background px-5 text-xs font-bold text-foreground hover:border-primary/50"
            >
              <span>Agency Partner Program</span>
            </Link>
          </div>
        </section>

        <section className="mt-10 grid gap-5 md:grid-cols-2">
          {WORKING_GROUPS.map((wg) => (
            <article key={wg.team} className="rounded-2xl border border-border bg-card p-6 shadow-xs">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-primary" aria-hidden="true" />
                <h2 className="meow-font-studio text-lg font-bold text-foreground">{wg.team}</h2>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                {wg.focus}
              </p>
            </article>
          ))}
        </section>

        <section className="mt-10 rounded-3xl border border-border bg-card p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-primary" aria-hidden="true" />
              <h2 className="meow-font-studio text-xl font-bold text-foreground">
                Public Institutional Memory (ADRs 0001–0007 &amp; Postmortems)
              </h2>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-accent px-3 py-1 font-mono text-[11px] font-bold text-primary">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              100% Apache-2.0
            </span>
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {INSTITUTIONAL_MEMORY.map((adr) => (
              <div key={adr.id} className="rounded-xl border border-border bg-background p-3.5">
                <span className="font-mono text-xs font-bold text-primary">{adr.id}</span>
                <p className="mt-1 text-xs font-medium text-foreground">{adr.title}</p>
              </div>
            ))}
          </div>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
