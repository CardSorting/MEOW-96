// [LAYER: UI]
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowRight, Check, ChevronDown, Scale, ShoppingBag, Sparkles } from "lucide-react";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { InstantSignupCaptureBar } from "@/components/marketing/InstantSignupCaptureBar";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { StickyConversionBar } from "@/components/marketing/StickyConversionBar";
import { getPseoSellGuide, PSEO_SELL_GUIDES } from "@/data/pseoSell";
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

export function SellDetailPage() {
  const { item = "" } = useParams<{ item: string }>();
  const guide = useMemo(() => getPseoSellGuide(item), [item]);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  usePageSeo(
    useMemo(() => {
      if (!guide) return NOT_FOUND_SEO_META;
      const canonicalPath = `/sell/${encodeURIComponent(guide.slug)}`;
      const canonicalUrl = `https://galx.ai${canonicalPath}`;
      const nodes: Record<string, unknown>[] = [
        {
          "@type": "HowTo",
          name: guide.h1,
          description: guide.metaDescription,
          totalTime: "PT15M",
          url: canonicalUrl,
          step: guide.steps.map((s, idx) => ({
            "@type": "HowToStep",
            position: idx + 1,
            name: s.title,
            text: s.detail,
          })),
        },
        {
          "@type": "WebPage",
          name: guide.title,
          description: guide.metaDescription,
          url: canonicalUrl,
          speakable: {
            "@type": "SpeakableSpecification",
            cssSelector: ["h1", "[data-aeo-tldr]"],
          },
        },
      ];
      const faqLd = buildFaqPageJsonLd(guide.faqs);
      if (faqLd) nodes.push(faqLd);

      return {
        title: guide.title,
        description: guide.metaDescription,
        canonicalPath,
        robots: INDEX_ROBOTS,
        ogType: "article" as const,
        keywords: guide.keywords,
        jsonLd: nodes,
      };
    }, [guide]),
  );

  if (!guide) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <PublicHeader />
        <main className="mx-auto max-w-3xl px-4 py-20 text-center sm:px-6">
          <h1 className="text-2xl font-bold text-foreground">Selling Playbook Not Found</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            We couldn&apos;t find a selling guide matching &ldquo;{item}&rdquo;.
          </p>
          <Link
            to={ROUTES.sell}
            className="mt-6 inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground"
          >
            Browse All Selling Playbooks
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </main>
        <PublicFooter />
      </div>
    );
  }

  const signupHref = buildAttributedSignupUrl({
    archetype: guide.archetype,
    theme: guide.themeId,
    plan: "starter",
    source: "sell_detail",
    medium: "sell_cta",
    campaign: guide.slug,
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
            { label: "Sell on GALX", to: ROUTES.sell },
            { label: guide.name },
          ]}
          className="mb-6"
        />

        <section className="rounded-3xl border border-border bg-card p-6 shadow-xs sm:p-10">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-accent px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-accent-foreground">
            <ShoppingBag className="h-3 w-3" aria-hidden="true" />
            {guide.badge}
          </span>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-foreground sm:text-4xl">
            {guide.h1}
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            {guide.subtitle}
          </p>
          <div className="mt-5 rounded-2xl border border-primary/25 bg-accent/35 p-4">
            <div className="flex items-start gap-2.5">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <p data-aeo-tldr="true" className="text-xs leading-relaxed text-foreground sm:text-sm">
                {guide.verdictTldr}
              </p>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              to={signupHref}
              onClick={() =>
                trackSeoConversionClick({
                  surface: "sell_detail_hero",
                  campaign: guide.slug,
                  ctaLabel: "Launch Storefront Free",
                  archetype: guide.archetype,
                  plan: "starter",
                })
              }
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-5 text-xs font-semibold text-primary-foreground shadow-xs hover:opacity-90"
            >
              Launch Free Storefront ($0/mo)
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              to={ROUTES.templateDetail(guide.relatedTemplateSlug)}
              className="inline-flex h-11 items-center rounded-xl border border-border bg-background px-4 text-xs font-medium text-foreground hover:bg-muted"
            >
              Preview Free Template
            </Link>
            <Link
              to={ROUTES.toolDetail(guide.relatedToolSlug)}
              className="inline-flex h-11 items-center rounded-xl border border-border bg-background px-4 text-xs font-medium text-foreground hover:bg-muted"
            >
              Calculate Your Savings
            </Link>
          </div>
        </section>

        {/* 4-Step HowTo Blueprint */}
        <section aria-labelledby="sell-steps-heading" className="mt-10">
          <h2 id="sell-steps-heading" className="text-xl font-bold text-foreground sm:text-2xl">
            4-Step Launch Blueprint (Under 15 Minutes)
          </h2>
          <ol className="mt-5 grid gap-4 md:grid-cols-2">
            {guide.steps.map((step, i) => (
              <li
                key={step.title}
                className="rounded-2xl border border-border bg-card p-5 shadow-xs"
              >
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary/15 font-mono text-xs font-bold text-primary">
                  {i + 1}
                </span>
                <h3 className="mt-2.5 text-sm font-bold text-foreground">{step.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{step.detail}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Format Capabilities & Honest Trade-Offs */}
        <section className="mt-10 grid gap-6 md:grid-cols-2">
          <div className="rounded-2xl border border-primary/25 bg-card p-6 shadow-xs">
            <h2 className="text-base font-bold text-foreground">Built-in format capabilities</h2>
            <ul className="mt-4 space-y-2.5 text-xs text-foreground">
              {guide.formatFeatures.map((feat) => (
                <li key={feat} className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                  <span>{feat}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-border bg-card p-6 shadow-xs">
            <h2 className="inline-flex items-center gap-1.5 text-base font-bold text-foreground">
              <Scale className="h-4 w-4 text-primary" aria-hidden="true" />
              Honest Fit Check
            </h2>
            <p className="mt-3 text-xs leading-relaxed text-foreground">
              <strong>GALX advantage: </strong>
              {guide.galxAdvantage}
            </p>
            <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
              <strong className="text-foreground">When to keep an incumbent alongside GALX: </strong>
              {guide.whenToUseIncumbent}
            </p>
            <Link
              to={ROUTES.benchmarkDetail(guide.relatedBenchmarkSlug)}
              className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
            >
              Inspect the 2026 benchmark dataset <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </section>

        <InstantSignupCaptureBar
          className="mt-10"
          eyebrow={`LAUNCH WITH ${guide.themeId.toUpperCase()} FREE`}
          headline={`Start selling — ${guide.name}`}
          subheadline="Claim galx.ai/store/your-brand in 60 seconds with direct Stripe Connect payouts, 0%–2% direct fees, and built-in SEO/llms.txt."
          ctaLabel="Claim Free Storefront"
          defaultArchetype={guide.archetype}
          defaultTheme={guide.themeId}
          source="sell_detail_capture"
          campaign={guide.slug}
        />

        {/* FAQ (100% DOM parity) */}
        <section aria-labelledby="sell-faq-heading" className="mt-12">
          <h2 id="sell-faq-heading" className="text-xl font-bold text-foreground sm:text-2xl">
            Frequently Asked Questions
          </h2>
          <div className="mt-5 divide-y divide-border rounded-2xl border border-border bg-card">
            {guide.faqs.map((faq, idx) => {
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

        {/* Cross-links */}
        <section aria-label="More selling guides" className="mt-12 border-t border-border pt-8">
          <h2 className="text-base font-bold text-foreground">Explore other selling playbooks</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {PSEO_SELL_GUIDES.filter((g) => g.slug !== guide.slug)
              .slice(0, 3)
              .map((other) => (
                <Link
                  key={other.slug}
                  to={ROUTES.sellDetail(other.slug)}
                  className="rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40"
                >
                  <span className="font-mono text-[10px] font-semibold uppercase text-primary">
                    {other.badge}
                  </span>
                  <div className="mt-1 text-sm font-semibold text-foreground">{other.name}</div>
                  <div className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary">
                    Read guide <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </div>
                </Link>
              ))}
          </div>
        </section>
      </main>

      <StickyConversionBar
        headline={`${guide.name} — keep 98%–100% direct on GALX`}
        ctaLabel="Start Selling Free"
        secondaryLabel="Calculate Savings"
        secondaryHref={ROUTES.toolDetail(guide.relatedToolSlug)}
        archetype={guide.archetype}
        theme={guide.themeId}
        source="sticky_sell"
        campaign={guide.slug}
      />

      <PublicFooter extraBottomPadding />
    </div>
  );
}
