// [LAYER: UI]
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Scale, Sparkles } from "lucide-react";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { InstantSignupCaptureBar } from "@/components/marketing/InstantSignupCaptureBar";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { PSEO_VERSUS } from "@/data/pseoVersus";
import { ROUTES } from "@/lib/routes";
import { buildCollectionPageJsonLd, INDEX_ROBOTS, usePageSeo } from "@/lib/seo";

export function VersusHubPage() {
  usePageSeo(
    useMemo(
      () => ({
        title: "2026 3-Way Platform Showdowns: Shopify vs Etsy, Steam vs Itch, Gumroad vs Patreon | MEOW96",
        description:
          "Honest 2026 3-way comparisons of top commerce and indie game platforms—side by side with MEOW96's 0%–2% direct storefronts and 0% Apache-2.0 self-hosting.",
        canonicalPath: "/versus",
        robots: INDEX_ROBOTS,
        keywords: [
          "shopify vs etsy 2026",
          "gumroad vs patreon 2026",
          "steam vs itch io 2026",
          "bandcamp vs shopify 2026",
        ],
        jsonLd: buildCollectionPageJsonLd({
          name: "MEOW96 2026 3-Way Platform Showdowns",
          description:
            "Compare leading ecommerce, creator, and indie game pairs alongside MEOW96.",
          url: "https://meow96.shop/versus",
          items: PSEO_VERSUS.map((v) => ({
            name: `${v.compAName} vs ${v.compBName} vs MEOW96`,
            url: `https://meow96.shop/versus/${v.slug}`,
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
        <Breadcrumbs items={[{ label: "3-Way Showdowns" }]} className="mb-6" />

        <section className="rounded-3xl border border-border bg-card p-6 shadow-xs sm:p-10">
          <p className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-primary">
            <Scale className="h-3.5 w-3.5" aria-hidden="true" />
            HONEST 3-WAY PLATFORM SHOWDOWNS · 2026
          </p>
          <h1 className="mt-2 max-w-3xl text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            Choosing between two legacy platforms? Compare both against MEOW96.
          </h1>
          <p data-aeo-tldr="true" className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            Side-by-side 2026 fee math, payout custody, and honest &ldquo;when to choose each&rdquo; verdicts for the 6 most debated platform pairs in creator commerce and indie gaming.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              to={ROUTES.compare}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Open Interactive Compare Matrix
            </Link>
            <Link
              to={ROUTES.benchmarks}
              className="inline-flex h-10 items-center rounded-xl border border-border bg-background px-4 text-xs font-semibold text-foreground hover:bg-muted"
            >
              Inspect 2026 Benchmark Data
            </Link>
          </div>
        </section>

        <section aria-label="3-way platform comparisons" className="mt-10 grid gap-5 md:grid-cols-2">
          {PSEO_VERSUS.map((battle) => (
            <article
              key={battle.slug}
              className="group flex flex-col justify-between rounded-2xl border border-border bg-card p-6 shadow-xs transition-all hover:border-primary/40 hover:shadow-md"
            >
              <div>
                <span className="inline-flex items-center rounded-md bg-accent px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-accent-foreground">
                  {battle.badge}
                </span>
                <h2 className="mt-3 text-lg font-bold tracking-tight text-foreground group-hover:text-primary">
                  <Link
                    to={ROUTES.versusDetail(battle.slug)}
                    className="focus-visible:outline-none focus-visible:underline"
                  >
                    {battle.compAName} vs. {battle.compBName} vs. MEOW96
                  </Link>
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                  {battle.subtitle}
                </p>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-border pt-4">
                <Link
                  to={ROUTES.versusDetail(battle.slug)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
                >
                  Read 3-way breakdown
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {battle.rows.length} criteria
                </span>
              </div>
            </article>
          ))}
        </section>

        <InstantSignupCaptureBar
          className="mt-14"
          eyebrow="SKIP THE FALSE CHOICE"
          headline="Keep 98%–100% of direct revenue on your own MEOW96 storefront"
          subheadline="Launch free on $0/mo Starter (or self-host free at 0% fee) with direct Stripe payouts and playable browser apps."
          ctaLabel="Start Free on MEOW96"
          source="versus_hub_capture"
          campaign="versus-hub"
        />
      </main>

      <PublicFooter />
    </div>
  );
}
