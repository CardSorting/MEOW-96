// [LAYER: UI]
// MEOW96.org/showcase — Curated Vertical Showcase of Storefronts Built on MEOW96 (.org & .com).
// Mirrors wordpress.org/showcase with vertical filters, deployment badges, and direct Blueprint links.

import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle2, Cloud, Server, Sparkles, Store } from "lucide-react";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { cn } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import { INDEX_ROBOTS, usePageSeo } from "@/lib/seo";

const SHOWCASE_ENTRIES = [
  {
    slug: "kanso-roast",
    name: "Kanso Coffee Lab",
    vertical: "Physical Goods",
    deployment: "Self-Hosted (Apache-2.0)",
    isCloud: false,
    blueprintId: "artisan-coffee-roaster",
    summary: "Single-origin coffee roaster running on a $6 VPS with SQLite WAL R/W4, grind variants, and NFC tap-to-reorder cards.",
    metrics: ["0% platform fee", "SQLite WAL 1W+4R", "Web NFC Bio"],
  },
  {
    slug: "drop96-studio",
    name: "Drop96 Heavyweight Capsule",
    vertical: "Flash Drops",
    deployment: "Managed Cloud",
    isCloud: true,
    blueprintId: "flash-drop-streetwear",
    summary: "Limited 30-unit streetwear drops powered by 16-shard Cloudflare Edge coalescing and ExpressSettling zero-oversell locks.",
    metrics: ["0 oversells", "0.76ms lock proof", "16-Shard Edge"],
  },
  {
    slug: "card-vault",
    name: "Holo Slab & TCG Vault",
    vertical: "Collectibles",
    deployment: "Self-Hosted (Apache-2.0)",
    isCloud: false,
    blueprintId: "tcg-collectibles-vault",
    summary: "High-SKU graded slab shop protecting 1-of-1 PSA 10 singles with atomic 64-stripe SKU locks and exact partial refunds.",
    metrics: ["1-of-1 stock lock", "Hamilton 0¢ math", "SHA-256 ledger"],
  },
  {
    slug: "sora-ink",
    name: "Sora Ink Indie Arcade & OST",
    vertical: "Digital & Arcade",
    deployment: "Managed Cloud",
    isCloud: true,
    blueprintId: "indie-digital-arcade",
    summary: "Playable browser micro-apps, lossless audio previews, and DRM-free downloads running in quarantined extension lanes.",
    metrics: ["Quarantined WASM", "Instant downloads", "Paid DMs"],
  },
  {
    slug: "mikan-bakery",
    name: "Mikan Neighborhood Bakery",
    vertical: "Local Delivery",
    deployment: "Self-Hosted (Apache-2.0)",
    isCloud: false,
    blueprintId: "neighborhood-bakery-local",
    summary: "Morning pastry batches with counter pickup slots, 2-Opt self-delivery driver routing, and live buyer order tracking.",
    metrics: ["BOPIS + 2-Opt routes", "19 locales", "0% fee"],
  },
  {
    slug: "collective-guild",
    name: "Heav3ns Maker Collective",
    vertical: "Marketplace",
    deployment: "MEOW96 VIP Dedicated",
    isCloud: true,
    blueprintId: "sovereign-creator-marketplace",
    summary: "Multi-tenant creator collective protected by Project Breakwater $0 defaults, direct-liability Stripe rails, and tenant quarantine.",
    metrics: ["Multi-Tenant RBAC", "Breakwater Guard", "Snapshot v4"],
  },
] as const;

const VERTICALS = ["All", "Physical Goods", "Flash Drops", "Collectibles", "Digital & Arcade", "Local Delivery", "Marketplace"] as const;

export function ShowcasePage() {
  const [vertical, setVertical] = useState<(typeof VERTICALS)[number]>("All");

  usePageSeo(
    useMemo(
      () => ({
        title: "MEOW96 Showcase — Independent Brands, Flash Drops & Local Shops",
        description:
          "Explore real commerce architectures built on MEOW96 Self-Hosted and Managed Cloud across physical goods, flash drops, TCG vaults, local bakeries, and digital studios.",
        canonicalPath: "/showcase",
        robots: INDEX_ROBOTS,
      }),
      [],
    ),
  );

  const visible =
    vertical === "All"
      ? SHOWCASE_ENTRIES
      : SHOWCASE_ENTRIES.filter((s) => s.vertical === vertical);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="skip-links">
        <a href="#main-content" className="skip-link">Skip to main content</a>
      </div>
      <PublicHeader />
      <main id="main-content" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        <Breadcrumbs items={[{ label: "Showcase" }]} className="mb-6" />

        <section className="rounded-3xl border-2 border-border bg-card p-6 shadow-xs sm:p-10">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-3xl">
              <p className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-primary">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                STOREFRONT SHOWCASE · SELF-HOSTED &amp; MANAGED CLOUD
              </p>
              <h1 className="meow-font-studio mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                Every commerce vertical — proven on one sovereign kernel.
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
                Inspect how brands, local makers, TCG shops, and collectives pair MEOW96 Self-Hosted
                or Managed Cloud with vertical blueprints and quarantined extensions — then clone any
                pattern into your own 5-minute setup.
              </p>
            </div>
            <Link
              to={ROUTES.discover}
              className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-primary px-5 text-xs font-bold text-primary-foreground hover:opacity-90"
            >
              <Store className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Browse Live /discover</span>
            </Link>
          </div>

          <div className="mt-6 flex flex-wrap gap-1.5 border-t border-border pt-5" role="group" aria-label="Filter showcase by vertical">
            {VERTICALS.map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={vertical === v}
                onClick={() => setVertical(v)}
                className={cn(
                  "rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors cursor-pointer",
                  vertical === v
                    ? "bg-primary text-primary-foreground"
                    : "border border-border bg-background text-muted-foreground hover:text-foreground",
                )}
              >
                {v}
              </button>
            ))}
          </div>
        </section>

        <section className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {visible.map((entry) => (
            <article key={entry.slug} className="flex flex-col justify-between rounded-2xl border border-border bg-card p-5 shadow-xs">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-bold uppercase text-primary">
                    {entry.vertical}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2.5 py-0.5 font-mono text-[10px] font-bold text-foreground">
                    {entry.isCloud ? (
                      <Cloud className="h-3 w-3 text-primary" aria-hidden="true" />
                    ) : (
                      <Server className="h-3 w-3 text-success" aria-hidden="true" />
                    )}
                    {entry.deployment}
                  </span>
                </div>
                <h2 className="meow-font-studio mt-3 text-xl font-bold text-foreground">
                  {entry.name}
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                  {entry.summary}
                </p>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {entry.metrics.map((m) => (
                    <span
                      key={m}
                      className="inline-flex items-center gap-1 rounded-md bg-accent/60 px-2 py-0.5 font-mono text-[10px] font-bold text-foreground"
                    >
                      <CheckCircle2 className="h-3 w-3 text-success" aria-hidden="true" />
                      {m}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between gap-2 border-t border-border pt-4">
                <Link
                  to={`${ROUTES.setup}?blueprint=${encodeURIComponent(entry.blueprintId)}`}
                  className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline"
                >
                  <span>Clone Blueprint</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                <Link
                  to={ROUTES.extendBlueprints}
                  className="font-mono text-[11px] text-muted-foreground hover:text-foreground"
                >
                  /{entry.slug}
                </Link>
              </div>
            </article>
          ))}
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
