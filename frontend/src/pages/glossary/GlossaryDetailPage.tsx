// [LAYER: UI]
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowRight, BookOpen, ChevronDown, Sparkles } from "lucide-react";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { InstantSignupCaptureBar } from "@/components/marketing/InstantSignupCaptureBar";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { StickyConversionBar } from "@/components/marketing/StickyConversionBar";
import { getPseoGlossaryEntry, PSEO_GLOSSARY } from "@/data/pseoGlossary";
import { cn } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import {
  buildFaqPageJsonLd,
  INDEX_ROBOTS,
  NOT_FOUND_SEO_META,
  usePageSeo,
} from "@/lib/seo";

export function GlossaryDetailPage() {
  const { term = "" } = useParams<{ term: string }>();
  const entry = useMemo(() => getPseoGlossaryEntry(term), [term]);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  usePageSeo(
    useMemo(() => {
      if (!entry) return NOT_FOUND_SEO_META;
      const canonicalPath = `/glossary/${encodeURIComponent(entry.slug)}`;
      const canonicalUrl = `https://galx.ai${canonicalPath}`;
      const nodes: Record<string, unknown>[] = [
        {
          "@type": "DefinedTerm",
          name: entry.term,
          description: entry.definitionCapsule,
          url: canonicalUrl,
          inDefinedTermSet: {
            "@type": "DefinedTermSet",
            name: "GALX Commerce & AI Infrastructure Glossary",
            url: "https://galx.ai/glossary",
          },
        },
        {
          "@type": "WebPage",
          name: entry.title,
          description: entry.metaDescription,
          url: canonicalUrl,
          speakable: {
            "@type": "SpeakableSpecification",
            cssSelector: ["h1", "[data-aeo-tldr]"],
          },
        },
      ];
      const faqLd = buildFaqPageJsonLd(entry.faqs);
      if (faqLd) nodes.push(faqLd);

      return {
        title: `${entry.title} | GALX Glossary`,
        description: entry.metaDescription,
        canonicalPath,
        robots: INDEX_ROBOTS,
        ogType: "article" as const,
        keywords: entry.keywords,
        jsonLd: nodes,
      };
    }, [entry]),
  );

  if (!entry) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <PublicHeader />
        <main className="mx-auto max-w-3xl px-4 py-20 text-center sm:px-6">
          <h1 className="text-2xl font-bold text-foreground">Glossary Term Not Found</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            We couldn&apos;t find a glossary entry matching &ldquo;{term}&rdquo;.
          </p>
          <Link
            to={ROUTES.glossary}
            className="mt-6 inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground"
          >
            Browse All Glossary Terms
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </main>
        <PublicFooter />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="skip-links">
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
      </div>

      <PublicHeader />

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14">
        <Breadcrumbs
          items={[
            { label: "Glossary", to: ROUTES.glossary },
            { label: entry.term },
          ]}
          className="mb-6"
        />

        <article className="rounded-3xl border border-border bg-card p-6 shadow-xs sm:p-10">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-accent px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-accent-foreground">
            <BookOpen className="h-3 w-3" aria-hidden="true" />
            {entry.category}
          </span>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-foreground sm:text-4xl">
            {entry.title}
          </h1>

          {/* 50-word Featured Snippet / GEO Citation Capsule */}
          <div className="mt-6 rounded-2xl border border-primary/25 bg-accent/35 p-5">
            <div className="flex items-start gap-2.5">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <div>
                <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-primary">
                  CANONICAL DEFINITION
                </div>
                <p data-aeo-tldr="true" className="mt-1 text-sm leading-relaxed text-foreground">
                  {entry.definitionCapsule}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-6 rounded-xl border border-border bg-background-lighter px-4 py-3 font-mono text-xs font-semibold text-primary">
            Key Benchmark: {entry.concreteMetric}
          </div>

          <section className="mt-8 space-y-6">
            <div>
              <h2 className="text-lg font-bold text-foreground">Why it matters in 2026</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {entry.whyItMatters}
              </p>
            </div>
            <div>
              <h2 className="text-lg font-bold text-foreground">How GALX implements {entry.term}</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {entry.galxImplementation}
              </p>
            </div>
          </section>

          <div className="mt-8 flex flex-wrap gap-2 border-t border-border pt-6">
            <Link
              to={ROUTES.solutionDetail(entry.relatedSolutionSlug)}
              className="rounded-xl border border-primary/30 bg-accent/30 px-3.5 py-2 text-xs font-semibold text-primary hover:bg-accent/50"
            >
              Explore Vertical Solution
            </Link>
            <Link
              to={ROUTES.toolDetail(entry.relatedToolSlug)}
              className="rounded-xl border border-border bg-background px-3.5 py-2 text-xs font-medium text-foreground hover:border-primary/40"
            >
              Run Interactive Calculator
            </Link>
            <Link
              to={ROUTES.alternativeDetail(entry.relatedAlternativeSlug)}
              className="rounded-xl border border-border bg-background px-3.5 py-2 text-xs font-medium text-foreground hover:border-primary/40"
            >
              Compare Alternatives
            </Link>
          </div>
        </article>

        {/* FAQ (100% DOM parity) */}
        <section aria-labelledby="glossary-faq-heading" className="mt-10">
          <h2 id="glossary-faq-heading" className="text-xl font-bold text-foreground">
            Frequently Asked Questions
          </h2>
          <div className="mt-4 divide-y divide-border rounded-2xl border border-border bg-card">
            {entry.faqs.map((faq, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={faq.question}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-start text-sm font-semibold text-foreground hover:bg-muted/40 cursor-pointer"
                  >
                    <span>{faq.question}</span>
                    <ChevronDown
                      className={cn(
                        "h-4 w-4 shrink-0 text-muted-foreground transition-transform",
                        isOpen && "rotate-180",
                      )}
                      aria-hidden="true"
                    />
                  </button>
                  <div
                    hidden={!isOpen}
                    className="px-5 pb-4 text-xs leading-relaxed text-muted-foreground sm:text-sm"
                  >
                    {faq.answer}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <InstantSignupCaptureBar
          className="mt-10"
          eyebrow="BUILT INTO EVERY STOREFRONT"
          headline={`Put ${entry.term} to work free on GALX`}
          subheadline="Claim your branded URL in 60 seconds with direct Stripe Connect payouts and 0%–2% direct fees."
          ctaLabel="Claim Free Storefront"
          source="glossary_detail_capture"
          campaign={entry.slug}
        />

        <section aria-label="More glossary terms" className="mt-10 border-t border-border pt-8">
          <h2 className="text-base font-bold text-foreground">Related Terms</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {PSEO_GLOSSARY.filter((g) => g.slug !== entry.slug)
              .slice(0, 4)
              .map((other) => (
                <Link
                  key={other.slug}
                  to={ROUTES.glossaryDetail(other.slug)}
                  className="rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40"
                >
                  <div className="text-sm font-semibold text-foreground">{other.term}</div>
                  <p className="mt-1 text-xs text-muted-foreground line-clamp-2">
                    {other.definitionCapsule}
                  </p>
                </Link>
              ))}
          </div>
        </section>
      </main>

      <StickyConversionBar
        headline={`${entry.term} — built natively into GALX`}
        ctaLabel="Start Free on GALX"
        source="sticky_glossary"
        campaign={entry.slug}
      />

      <PublicFooter extraBottomPadding />
    </div>
  );
}
