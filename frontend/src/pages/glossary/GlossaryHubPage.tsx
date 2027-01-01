// [LAYER: UI]
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BookOpen } from "lucide-react";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { InstantSignupCaptureBar } from "@/components/marketing/InstantSignupCaptureBar";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { PSEO_GLOSSARY } from "@/data/pseoGlossary";
import { ROUTES } from "@/lib/routes";
import { buildCollectionPageJsonLd, INDEX_ROBOTS, usePageSeo } from "@/lib/seo";

export function GlossaryHubPage() {
  usePageSeo(
    useMemo(
      () => ({
        title: "Creator Commerce, Playable Apps & AI Gateway Glossary — GALX",
        description:
          "Canonical 2026 definitions of Direct Stripe Connect payouts, graduated listing fees, playable browser micro-apps, Single-Flight coalescing, JoyRide reuse, and GEO (llms.txt).",
        canonicalPath: "/glossary",
        robots: INDEX_ROBOTS,
        keywords: [
          "creator commerce glossary",
          "generative engine optimization llms.txt",
          "single flight coalescing",
          "graduated listing fees",
          "direct stripe connect payouts",
        ],
        jsonLd: buildCollectionPageJsonLd({
          name: "GALX Commerce, Playable Web & AI Infrastructure Glossary",
          description:
            "Authoritative technical and economic definitions powering modern independent storefronts and federated AI gateways.",
          url: "https://galx.ai/glossary",
          items: PSEO_GLOSSARY.map((entry) => ({
            name: entry.term,
            url: `https://galx.ai/glossary/${entry.slug}`,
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
        <Breadcrumbs items={[{ label: "Glossary" }]} className="mb-6" />

        <section className="rounded-3xl border border-border bg-card p-6 shadow-xs sm:p-10">
          <p className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-primary">
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            CANONICAL COMMERCE &amp; AI INFRASTRUCTURE GLOSSARY
          </p>
          <h1 className="mt-2 max-w-3xl text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            Clear definitions behind zero-bloat commerce, playable web &amp; edge AI
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            Concise, verifiable definitions and benchmarks designed for builders, merchants, and AI
            research engines evaluating modern storefront and inference architecture.
          </p>
        </section>

        <section aria-label="Glossary terms" className="mt-10 grid gap-5 md:grid-cols-2">
          {PSEO_GLOSSARY.map((entry) => (
            <article
              key={entry.slug}
              className="group flex flex-col justify-between rounded-2xl border border-border bg-card p-6 shadow-xs transition-all hover:border-primary/40 hover:shadow-md"
            >
              <div>
                <span className="inline-flex items-center rounded-md bg-accent px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-accent-foreground">
                  {entry.category}
                </span>
                <h2 className="mt-3 text-lg font-bold tracking-tight text-foreground group-hover:text-primary">
                  <Link
                    to={ROUTES.glossaryDetail(entry.slug)}
                    className="focus-visible:outline-none focus-visible:underline"
                  >
                    {entry.term}
                  </Link>
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground line-clamp-3">
                  {entry.definitionCapsule}
                </p>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-border pt-4">
                <Link
                  to={ROUTES.glossaryDetail(entry.slug)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
                >
                  Read definition &amp; math
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                <span className="font-mono text-[10px] text-muted-foreground truncate max-w-[180px]">
                  {entry.concreteMetric.split("·")[0].trim()}
                </span>
              </div>
            </article>
          ))}
        </section>

        <InstantSignupCaptureBar
          className="mt-14"
          eyebrow="EXPERIENCE THESE PRIMITIVES LIVE"
          headline="Launch your GALX storefront or AI gateway free"
          subheadline="Every concept in this glossary ships natively inside GALX with zero paid plugin stacks."
          ctaLabel="Start Free on GALX"
          source="glossary_hub"
          campaign="glossary_hub"
        />
      </main>

      <PublicFooter />
    </div>
  );
}
