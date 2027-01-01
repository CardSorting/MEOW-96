// [LAYER: UI]
// MEOW96.com/agencies — Agency & Multi-Store Fleet Console Positioning.
// Mirrors & supersedes Automattic for Agencies with native 4,096-tenant RBAC, quarantine fencing,
// zero-seat agency tax, and 1-click client handoff to self-hosted (.org) or managed (.com).

import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Briefcase, Check, Layers, ShieldCheck, Users } from "lucide-react";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { ROUTES } from "@/lib/routes";
import { INDEX_ROBOTS, usePageSeo } from "@/lib/seo";
import { CloudPillarNav } from "./CloudPillarNav";

const AGENCY_CAPABILITIES = [
  {
    title: "Up to 4,096 Isolated Client Storefronts",
    detail:
      "Provision client stores on one multi-tenant kernel with strict cross-tenant RBAC, per-tenant resource quotas, and fair checkout admission so one client's flash drop never slows another.",
  },
  {
    title: "Zero Theme Tax & Declarative Vertical Blueprints",
    detail:
      "Start every client build from a verified vertical blueprint (Coffee Roaster, Streetwear Drop, TCG Vault, Local Bakery, Digital Arcade) with conserved inventory and WCAG 2.1 AA themes free.",
  },
  {
    title: "Zero-Friction Client Handoff (Cloud <-> Self-Host)",
    detail:
      "Build locally in MEOW96 Studio, stage on MEOW96 Cloud, and hand off either managed billing or a SHA-256-sealed Snapshot v4 bundle for the client's own sovereign VPS.",
  },
  {
    title: "Project Breakwater Liability Protection",
    detail:
      "New client stores start at $0 live card exposure by default until the client's own Direct Merchant-of-Record Stripe account is verified — eliminating agency chargeback contamination.",
  },
] as const;

export function CloudAgenciesPage() {
  const [clientStores, setClientStores] = useState(12);
  const legacyMonthly = clientStores * 79 + clientStores * 45;
  const meow96FleetMonthly = Math.round(clientStores * 23);
  const annualSavings = Math.max(0, (legacyMonthly - meow96FleetMonthly) * 12);

  usePageSeo(
    useMemo(
      () => ({
        title: "MEOW96 for Agencies — Multi-Store Fleet Hosting & Sovereign Client Handoffs",
        description:
          "Build and manage 10 to 4,096 isolated client storefronts on MEOW96 with zero theme tax, vertical starter blueprints, and lossless Managed Cloud <-> Self-Hosted client handoffs.",
        canonicalPath: "/cloud/agencies",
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
            { label: "For Agencies & Fleets" },
          ]}
          className="mb-4"
        />
        <CloudPillarNav />

        <section className="rounded-3xl border-2 border-border bg-card p-6 shadow-xs sm:p-10">
          <div className="grid gap-8 lg:grid-cols-[1.2fr_0.8fr] lg:items-center">
            <div>
              <p className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-primary">
                <Briefcase className="h-3.5 w-3.5" aria-hidden="true" />
                MEOW96 FOR AGENCIES · SOVEREIGN CLIENT FLEETS
              </p>
              <h1 className="meow-font-studio mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                Ship client stores in days — never trap them in SaaS rent.
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
                Build locally with zero daemons, deploy isolated multi-tenant fleets on MEOW96 Cloud
                or your own hardware, and hand clients verifiable ownership of their code, catalog,
                and SHA-256 double-entry ledger.
              </p>
              <div className="mt-5 flex flex-wrap gap-3">
                <Link
                  to={ROUTES.extendBlueprints}
                  className="inline-flex h-10 items-center gap-2 rounded-full bg-primary px-5 text-xs font-bold text-primary-foreground hover:opacity-90"
                >
                  <span>Browse Client Blueprints</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                <Link
                  to={ROUTES.cloudStudio}
                  className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-background px-5 text-xs font-bold text-foreground hover:border-primary/50"
                >
                  <span>Local Studio Workflow</span>
                </Link>
              </div>
            </div>

            {/* Interactive Agency Fleet Margin Estimator */}
            <aside className="rounded-2xl border border-[#ff8533]/35 bg-[#140d08] p-5 text-[#fff7ed]">
              <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-[#ff8533]">
                AGENCY FLEET SAVINGS ESTIMATOR
              </div>
              <label className="mt-3 block text-xs">
                Managed Client Storefronts:{" "}
                <strong className="font-mono text-sm text-[#ffb340]">{clientStores}</strong>
                <input
                  type="range"
                  min={2}
                  max={100}
                  value={clientStores}
                  onChange={(e) => setClientStores(Number(e.target.value))}
                  className="mt-2 w-full accent-[#ff6b1a] cursor-pointer"
                />
              </label>
              <dl className="mt-4 grid grid-cols-2 gap-3 text-xs tabular-nums">
                <div className="rounded-xl bg-white/5 p-3">
                  <dt className="text-[10px] uppercase text-[#d6b89c]">Legacy SaaS + Apps/mo</dt>
                  <dd className="mt-1 font-mono text-base font-bold text-red-400 line-through">
                    ${legacyMonthly.toLocaleString()}
                  </dd>
                </div>
                <div className="rounded-xl bg-white/5 p-3">
                  <dt className="text-[10px] uppercase text-[#d6b89c]">MEOW96 Cloud Fleet/mo</dt>
                  <dd className="mt-1 font-mono text-base font-bold text-[#34d399]">
                    ${meow96FleetMonthly.toLocaleString()}
                  </dd>
                </div>
              </dl>
              <div className="mt-3 rounded-xl bg-emerald-500/15 px-3 py-2 font-mono text-xs font-bold text-[#34d399]">
                Est. Client Margin Unlocked: ${annualSavings.toLocaleString()}/year (or $0 fee self-hosted)
              </div>
            </aside>
          </div>
        </section>

        <section className="mt-10 grid gap-5 md:grid-cols-2">
          {AGENCY_CAPABILITIES.map((cap) => (
            <article key={cap.title} className="rounded-2xl border border-border bg-card p-6 shadow-xs">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                <h2 className="meow-font-studio text-lg font-bold text-foreground">{cap.title}</h2>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                {cap.detail}
              </p>
            </article>
          ))}
        </section>

        <section className="mt-10 flex flex-col justify-between gap-4 rounded-3xl border border-border bg-card p-6 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <Users className="mt-1 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <h2 className="meow-font-studio text-lg font-bold text-foreground">
                Ready for Enterprise Client Migrations?
              </h2>
              <p className="text-xs text-muted-foreground">
                Pair Agency fleets with MEOW96 VIP Dedicated Clusters and 5% Sovereign Commons partnership.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to={ROUTES.cloudVip} className="inline-flex h-10 items-center gap-1.5 rounded-full bg-primary px-5 text-xs font-bold text-primary-foreground">
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Explore VIP Enterprise</span>
            </Link>
            <Link to={ROUTES.openSourceCommunity} className="inline-flex h-10 items-center gap-1.5 rounded-full border border-border bg-background px-4 text-xs font-bold text-foreground">
              <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
              <span>5% Commons Pledge</span>
            </Link>
          </div>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
