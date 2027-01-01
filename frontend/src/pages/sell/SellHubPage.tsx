// [LAYER: UI]
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ShoppingBag, Sparkles } from "lucide-react";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { InstantSignupCaptureBar } from "@/components/marketing/InstantSignupCaptureBar";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { PSEO_SELL_GUIDES } from "@/data/pseoSell";
import { ROUTES } from "@/lib/routes";
import { buildCollectionPageJsonLd, INDEX_ROBOTS, usePageSeo } from "@/lib/seo";

export function SellHubPage() {
  usePageSeo(
    useMemo(
      () => ({
        title: "What You Can Sell on GALX — Games, TCG, Digital, Music, Food & Tickets",
        description:
          "Step-by-step 2026 launch playbooks to sell browser games, trading cards, digital downloads, music & vinyl, eBooks, memberships, and local baked goods at 0%–2% fees.",
        canonicalPath: "/sell",
        robots: INDEX_ROBOTS,
        keywords: [
          "what to sell on galx",
          "sell browser games online",
          "sell trading cards low fees",
          "sell digital downloads 0 percent fee",
        ],
        jsonLd: buildCollectionPageJsonLd({
          name: "GALX Commercial Selling Playbooks — Sell Any Format in One Cart",
          description:
            "Step-by-step guides to selling physical, local pickup, digital, audio, playable browser apps, memberships, and tickets at 0%–2% direct fees.",
          url: "https://galx.ai/sell",
          items: PSEO_SELL_GUIDES.map((g) => ({
            name: g.name,
            url: `https://galx.ai/sell/${g.slug}`,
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
        <Breadcrumbs items={[{ label: "Sell on GALX" }]} className="mb-6" />

        <section className="rounded-3xl border border-border bg-card p-6 shadow-xs sm:p-10">
          <p className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-primary">
            <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
            UNIFIED CART · 0%–2% DIRECT FEES · DIRECT STRIPE PAYOUTS
          </p>
          <h1 className="mt-2 max-w-3xl text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            Sell browser games, trading cards, digital products, music, food &amp; tickets in one storefront
          </h1>
          <p data-aeo-tldr="true" className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            Pick what you sell below for a step-by-step launch blueprint, real fee comparison against category incumbents, pre-matched zero-bloat storefront template, and 60-second setup.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              to={ROUTES.pricing}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              See Transparent 0%–2% Pricing
            </Link>
            <Link
              to={ROUTES.compare}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-background px-4 text-xs font-semibold text-foreground hover:bg-muted"
            >
              Compare All Platforms Side-by-Side
            </Link>
          </div>
        </section>

        <section aria-label="Product selling playbooks" className="mt-10 grid gap-5 md:grid-cols-2">
          {PSEO_SELL_GUIDES.map((guide) => (
            <article
              key={guide.slug}
              className="group flex flex-col justify-between rounded-2xl border border-border bg-card p-6 shadow-xs transition-all hover:border-primary/40 hover:shadow-md"
            >
              <div>
                <span className="inline-flex items-center rounded-md bg-accent px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-accent-foreground">
                  {guide.badge}
                </span>
                <h2 className="mt-3 text-lg font-bold tracking-tight text-foreground group-hover:text-primary">
                  <Link
                    to={ROUTES.sellDetail(guide.slug)}
                    className="focus-visible:outline-none focus-visible:underline"
                  >
                    {guide.name}
                  </Link>
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                  {guide.subtitle}
                </p>
                <div className="mt-4 rounded-xl border border-border bg-background-lighter p-3 text-[11px]">
                  <div className="font-semibold text-foreground">GALX edge: {guide.galxAdvantage}</div>
                  <div className="mt-1 text-muted-foreground">vs. {guide.incumbentSummary}</div>
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-border pt-4">
                <Link
                  to={ROUTES.sellDetail(guide.slug)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
                >
                  Read 4-step launch guide
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                <Link
                  to={ROUTES.templateDetail(guide.relatedTemplateSlug)}
                  className="font-mono text-[11px] text-muted-foreground hover:text-foreground"
                >
                  Free template →
                </Link>
              </div>
            </article>
          ))}
        </section>

        <InstantSignupCaptureBar
          className="mt-14"
          eyebrow="START SELLING FREE TODAY"
          headline="Reserve your branded GALX storefront URL in 60 seconds"
          subheadline="$0/mo Starter includes unified physical, digital, playable micro-app, and membership checkout with direct Stripe Connect payouts."
          ctaLabel="Claim Free Storefront"
          source="sell_hub_capture"
          campaign="sell-hub"
        />
      </main>

      <PublicFooter />
    </div>
  );
}
