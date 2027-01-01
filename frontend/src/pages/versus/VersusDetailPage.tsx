// [LAYER: UI]
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowRight, Check, ChevronDown, Scale, Sparkles } from "lucide-react";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { InstantSignupCaptureBar } from "@/components/marketing/InstantSignupCaptureBar";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { StickyConversionBar } from "@/components/marketing/StickyConversionBar";
import { getPseoVersus, PSEO_VERSUS } from "@/data/pseoVersus";
import { cn } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import {
  buildFaqPageJsonLd,
  INDEX_ROBOTS,
  NOT_FOUND_SEO_META,
  usePageSeo,
} from "@/lib/seo";
import {
  buildAttributedSignupUrl,
  trackSeoConversionClick,
} from "@/lib/seo-attribution";

export function VersusDetailPage() {
  const { pair = "" } = useParams<{ pair: string }>();
  const battle = useMemo(() => getPseoVersus(pair), [pair]);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  usePageSeo(
    useMemo(() => {
      if (!battle) return NOT_FOUND_SEO_META;
      const canonicalPath = `/versus/${encodeURIComponent(battle.slug)}`;
      const canonicalUrl = `https://meow96.shop${canonicalPath}`;
      const nodes: Record<string, unknown>[] = [
        {
          "@type": "TechArticle",
          headline: battle.h1,
          description: battle.metaDescription,
          url: canonicalUrl,
          author: { "@type": "Organization", name: "MEOW96" },
          publisher: { "@type": "Organization", name: "MEOW96" },
          speakable: {
            "@type": "SpeakableSpecification",
            cssSelector: ["h1", "[data-aeo-tldr]"],
          },
        },
      ];
      const faqLd = buildFaqPageJsonLd(battle.faqs);
      if (faqLd) nodes.push(faqLd);

      return {
        title: battle.title,
        description: battle.metaDescription,
        canonicalPath,
        robots: INDEX_ROBOTS,
        ogType: "article" as const,
        keywords: battle.keywords,
        jsonLd: nodes,
      };
    }, [battle]),
  );

  if (!battle) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <PublicHeader />
        <main className="mx-auto max-w-3xl px-4 py-20 text-center sm:px-6">
          <h1 className="text-2xl font-bold text-foreground">Comparison Not Found</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            We couldn&apos;t find a 3-way platform showdown matching &ldquo;{pair}&rdquo;.
          </p>
          <Link
            to={ROUTES.versus}
            className="mt-6 inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground"
          >
            Browse All 3-Way Showdowns
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </main>
        <PublicFooter />
      </div>
    );
  }

  const signupHref = buildAttributedSignupUrl({
    archetype: battle.archetype,
    theme: battle.themeId,
    plan: "starter",
    source: "versus_detail",
    medium: "versus_cta",
    campaign: battle.slug,
  });

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="skip-links">
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
      </div>

      <PublicHeader />

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14">
        <Breadcrumbs
          items={[
            { label: "3-Way Showdowns", to: ROUTES.versus },
            { label: `${battle.compAName} vs ${battle.compBName}` },
          ]}
          className="mb-6"
        />

        <section className="rounded-3xl border border-border bg-card p-6 shadow-xs sm:p-10">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-accent px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-accent-foreground">
            <Scale className="h-3 w-3" aria-hidden="true" />
            {battle.badge}
          </span>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-foreground sm:text-4xl">
            {battle.h1}
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            {battle.subtitle}
          </p>
          <div className="mt-5 rounded-2xl border border-primary/25 bg-accent/35 p-4">
            <div className="flex items-start gap-2.5">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <p data-aeo-tldr="true" className="text-xs leading-relaxed text-foreground sm:text-sm">
                {battle.verdictTldr}
              </p>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              to={signupHref}
              onClick={() =>
                trackSeoConversionClick({
                  surface: "versus_detail_hero",
                  campaign: battle.slug,
                  ctaLabel: "Try MEOW96 Free ($0/mo)",
                  archetype: battle.archetype,
                  plan: "starter",
                })
              }
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-5 text-xs font-semibold text-primary-foreground shadow-xs hover:opacity-90"
            >
              Try MEOW96 Free ($0/mo)
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              to={ROUTES.toolDetail(battle.relatedToolSlug)}
              className="inline-flex h-11 items-center rounded-xl border border-border bg-background px-4 text-xs font-medium text-foreground hover:bg-muted"
            >
              Run Fee Savings Calculator
            </Link>
            <Link
              to={ROUTES.compare}
              className="inline-flex h-11 items-center rounded-xl border border-border bg-background px-4 text-xs font-medium text-foreground hover:bg-muted"
            >
              Custom Compare Matrix
            </Link>
          </div>
        </section>

        {/* 3-Column Comparison Matrix */}
        <section aria-labelledby="versus-table-heading" className="mt-10">
          <h2 id="versus-table-heading" className="text-xl font-bold text-foreground sm:text-2xl">
            {battle.compAName} vs. {battle.compBName} vs. MEOW96 (2026)
          </h2>
          <div className="mt-4 overflow-x-auto rounded-2xl border border-border bg-card shadow-xs">
            <table className="w-full min-w-[620px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  <th className="px-4 py-3 font-semibold text-foreground">Dimension</th>
                  <th className="px-4 py-3 font-semibold text-foreground">{battle.compAName}</th>
                  <th className="px-4 py-3 font-semibold text-foreground">{battle.compBName}</th>
                  <th className="bg-primary/10 px-4 py-3 font-bold text-primary">MEOW96</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {battle.rows.map((row) => (
                  <tr key={row.dimension}>
                    <td className="px-4 py-3 font-semibold text-foreground">{row.dimension}</td>
                    <td className="px-4 py-3 text-muted-foreground">{row.compA}</td>
                    <td className="px-4 py-3 text-muted-foreground">{row.compB}</td>
                    <td className="bg-primary/5 px-4 py-3 font-semibold text-foreground">{row.galx}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Honest 3-Way Decision Guide */}
        <section className="mt-10 grid gap-5 md:grid-cols-3">
          <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
            <h2 className="text-sm font-bold text-foreground">When to choose {battle.compAName}</h2>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{battle.chooseA}</p>
          </div>
          <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
            <h2 className="text-sm font-bold text-foreground">When to choose {battle.compBName}</h2>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{battle.chooseB}</p>
          </div>
          <div className="rounded-2xl border border-primary/30 bg-card p-5 shadow-xs">
            <h2 className="inline-flex items-center gap-1.5 text-sm font-bold text-primary">
              <Check className="h-4 w-4 text-success" aria-hidden="true" />
              When to choose MEOW96
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-foreground">{battle.chooseGalx}</p>
          </div>
        </section>

        <InstantSignupCaptureBar
          className="mt-10"
          eyebrow="SKIP THE 10%–30% COMPROMISE"
          headline={`Get the best of ${battle.compAName} & ${battle.compBName} at 0%–2% fees`}
          subheadline="Claim meow96.shop/store/your-brand in 60 seconds with direct Stripe payouts, playable browser apps, and built-in SEO/llms.txt."
          ctaLabel="Start Free on MEOW96"
          defaultArchetype={battle.archetype}
          defaultTheme={battle.themeId}
          source="versus_detail_capture"
          campaign={battle.slug}
        />

        {/* FAQ (100% DOM parity) */}
        <section aria-labelledby="versus-faq-heading" className="mt-12">
          <h2 id="versus-faq-heading" className="text-xl font-bold text-foreground sm:text-2xl">
            {battle.compAName} vs. {battle.compBName} FAQ
          </h2>
          <div className="mt-5 divide-y divide-border rounded-2xl border border-border bg-card">
            {battle.faqs.map((faq, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={faq.question}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-start text-sm font-semibold text-foreground hover:bg-muted/40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span>{faq.question}</span>
                    <ChevronDown
                      className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-180")}
                      aria-hidden="true"
                    />
                  </button>
                  <div hidden={!isOpen} className="px-5 pb-4 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                    {faq.answer}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Deep Dives & More Showdowns */}
        <section aria-label="Related comparisons" className="mt-12 border-t border-border pt-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-foreground">More 3-way showdowns</h2>
            <div className="flex flex-wrap gap-2">
              {battle.relatedAltSlugs.map((alt) => (
                <Link
                  key={alt}
                  to={ROUTES.alternativeDetail(alt)}
                  className="rounded-lg border border-border bg-card px-2.5 py-1 font-mono text-[11px] text-foreground hover:border-primary/40"
                >
                  MEOW96 vs {alt}
                </Link>
              ))}
            </div>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {PSEO_VERSUS.filter((v) => v.slug !== battle.slug)
              .slice(0, 3)
              .map((other) => (
                <Link
                  key={other.slug}
                  to={ROUTES.versusDetail(other.slug)}
                  className="rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40"
                >
                  <span className="font-mono text-[10px] font-semibold uppercase text-primary">
                    {other.badge}
                  </span>
                  <div className="mt-1 text-sm font-semibold text-foreground">
                    {other.compAName} vs {other.compBName}
                  </div>
                  <div className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary">
                    Read verdict <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </div>
                </Link>
              ))}
          </div>
        </section>
      </main>

      <StickyConversionBar
        headline={`Skip ${battle.compAName} & ${battle.compBName} fees — launch free on MEOW96 (0%–2%)`}
        ctaLabel="Start Free on MEOW96"
        secondaryLabel="Calculate Savings"
        secondaryHref={ROUTES.toolDetail(battle.relatedToolSlug)}
        archetype={battle.archetype}
        theme={battle.themeId}
        source="sticky_versus"
        campaign={battle.slug}
      />

      <PublicFooter extraBottomPadding />
    </div>
  );
}
