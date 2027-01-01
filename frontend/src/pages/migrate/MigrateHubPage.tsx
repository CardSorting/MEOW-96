// [LAYER: UI]
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle2, Clock, Repeat, Sparkles } from "lucide-react";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { InstantSignupCaptureBar } from "@/components/marketing/InstantSignupCaptureBar";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { PSEO_MIGRATIONS } from "@/data/pseoMigrations";
import { ROUTES } from "@/lib/routes";
import { buildCollectionPageJsonLd, INDEX_ROBOTS, usePageSeo } from "@/lib/seo";

export function MigrateHubPage() {
  usePageSeo(
    useMemo(
      () => ({
        title: "Migrate to MEOW96 — Zero-Downtime Switch Checklists (2026)",
        description:
          "Interactive zero-downtime migration playbooks to switch from Shopify, Etsy, Gumroad, Bandcamp, Patreon, TCGplayer, and Itch.io to MEOW96 in minutes.",
        canonicalPath: "/migrate",
        robots: INDEX_ROBOTS,
        keywords: [
          "migrate to MEOW96",
          "switch from Shopify",
          "leave Gumroad",
          "migrate from Etsy",
          "migrate from Bandcamp",
        ],
        jsonLd: buildCollectionPageJsonLd({
          name: "MEOW96 Zero-Downtime Migration Playbooks",
          description:
            "Interactive step-by-step switching checklists from legacy commerce platforms to MEOW96.",
          url: "https://meow96.shop/migrate",
          items: PSEO_MIGRATIONS.map((m) => ({
            name: m.title,
            url: `https://meow96.shop/migrate/${m.slug}`,
          })),
        }),
      }),
      [],
    ),
  );

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="skip-links">
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
      </div>

      <PublicHeader />

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        <Breadcrumbs items={[{ label: "Migrate to MEOW96" }]} className="mb-6" />

        <section className="rounded-3xl border border-border bg-card p-6 shadow-xs sm:p-10">
          <p className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-primary">
            <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
            ZERO-DOWNTIME MIGRATION PLAYBOOKS
          </p>
          <h1 className="mt-2 max-w-3xl text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            Switch to MEOW96 in under 45 minutes without losing customers or rankings
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            Pick your current platform below for an interactive step-by-step cutover checklist—keep
            your catalog, customer emails, and custom domain while dropping platform fees to 0%–2%.
          </p>
        </section>

        <section aria-label="Migration guides directory" className="mt-10 grid gap-5 md:grid-cols-2">
          {PSEO_MIGRATIONS.map((mig) => (
            <article
              key={mig.slug}
              className="group flex flex-col justify-between rounded-2xl border border-border bg-card p-6 shadow-xs transition-all hover:border-primary/40 hover:shadow-md"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center rounded-md bg-accent px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-accent-foreground">
                    {mig.badge}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] text-muted-foreground">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    {mig.estimatedTotalTime}
                  </span>
                </div>
                <h2 className="mt-3 text-lg font-bold tracking-tight text-foreground group-hover:text-primary">
                  <Link
                    to={ROUTES.migrateDetail(mig.slug)}
                    className="focus-visible:outline-none focus-visible:underline"
                  >
                    Migrate from {mig.platformName} to MEOW96
                  </Link>
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                  {mig.subtitle}
                </p>
                <div className="mt-4 flex items-center gap-2 rounded-xl border border-primary/20 bg-accent/30 px-3 py-2 text-xs font-medium text-foreground">
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                  <span>{mig.savingsHeadline}</span>
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-border pt-4">
                <Link
                  to={ROUTES.migrateDetail(mig.slug)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
                >
                  Open {mig.checklist.length}-step checklist
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                <span className="inline-flex items-center gap-1 text-[11px] text-success">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Zero downtime
                </span>
              </div>
            </article>
          ))}
        </section>

        <InstantSignupCaptureBar
          className="mt-14"
          eyebrow="STAGE YOUR MIGRATION FOR $0"
          headline="Reserve your MEOW96 handle free before switching DNS"
          subheadline="Build and test your full storefront on $0/mo Starter (or self-host free at 0% fee) with zero disruption to your current platform."
          ctaLabel="Start Free Migration Workspace"
          source="migrate_hub"
          campaign="migrate_hub"
        />
      </main>

      <PublicFooter />
    </div>
  );
}
