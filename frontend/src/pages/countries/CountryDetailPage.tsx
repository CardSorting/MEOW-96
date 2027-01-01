// [LAYER: UI]
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowRight, Check, ChevronDown, Globe2, Scale, Sparkles } from "lucide-react";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { InstantSignupCaptureBar } from "@/components/marketing/InstantSignupCaptureBar";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { StickyConversionBar } from "@/components/marketing/StickyConversionBar";
import { getPseoCountry, PSEO_COUNTRIES } from "@/data/pseoCountries";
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

export function CountryDetailPage() {
  const { country = "" } = useParams<{ country: string }>();
  const entry = useMemo(() => getPseoCountry(country), [country]);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  usePageSeo(
    useMemo(() => {
      if (!entry) return NOT_FOUND_SEO_META;
      const canonicalPath = `/countries/${encodeURIComponent(entry.slug)}`;
      const canonicalUrl = `https://galx.ai${canonicalPath}`;
      const nodes: Record<string, unknown>[] = [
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
        title: entry.title,
        description: entry.metaDescription,
        canonicalPath,
        robots: INDEX_ROBOTS,
        ogType: "website" as const,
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
          <h1 className="text-2xl font-bold text-foreground">Region Guide Not Found</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            We couldn&apos;t find a regional market guide matching &ldquo;{country}&rdquo;.
          </p>
          <Link
            to={ROUTES.countries}
            className="mt-6 inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground"
          >
            Browse All Global Markets
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </main>
        <PublicFooter />
      </div>
    );
  }

  const signupHref = buildAttributedSignupUrl({
    archetype: entry.archetype,
    plan: "starter",
    source: "country_detail",
    medium: "regional_cta",
    campaign: entry.slug,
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
            { label: "Global Markets", to: ROUTES.countries },
            { label: entry.countryName },
          ]}
          className="mb-6"
        />

        <section className="rounded-3xl border border-border bg-card p-6 shadow-xs sm:p-10">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-accent px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-accent-foreground">
            <Globe2 className="h-3 w-3" aria-hidden="true" />
            {entry.badge}
          </span>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-foreground sm:text-4xl">
            {entry.h1}
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            {entry.subtitle}
          </p>
          <div className="mt-5 rounded-2xl border border-primary/25 bg-accent/35 p-4">
            <div className="flex items-start gap-2.5">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <p data-aeo-tldr="true" className="text-xs leading-relaxed text-foreground sm:text-sm">
                {entry.verdictTldr}
              </p>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              to={signupHref}
              onClick={() =>
                trackSeoConversionClick({
                  surface: "country_detail_hero",
                  campaign: entry.slug,
                  ctaLabel: `Launch Free in ${entry.countryName}`,
                  archetype: entry.archetype,
                  plan: "starter",
                })
              }
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-5 text-xs font-semibold text-primary-foreground shadow-xs hover:opacity-90"
            >
              Launch Free in {entry.countryName}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              to={ROUTES.solutionDetail(entry.relatedSolutionSlug)}
              className="inline-flex h-11 items-center rounded-xl border border-border bg-background px-4 text-xs font-medium text-foreground hover:bg-muted"
            >
              Explore Industry Blueprint
            </Link>
          </div>
        </section>

        <section className="mt-10 grid gap-6 md:grid-cols-2">
          <div className="rounded-2xl border border-primary/25 bg-card p-6 shadow-xs">
            <h2 className="text-base font-bold text-foreground">Why {entry.countryName} sellers choose GALX</h2>
            <ul className="mt-4 space-y-2.5 text-xs text-foreground">
              {entry.localAdvantages.map((adv) => (
                <li key={adv} className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                  <span>{adv}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-border bg-card p-6 shadow-xs">
            <h2 className="inline-flex items-center gap-1.5 text-base font-bold text-foreground">
              <Scale className="h-4 w-4 text-primary" aria-hidden="true" />
              Payouts &amp; Local Compliance Notes
            </h2>
            <p className="mt-3 text-xs leading-relaxed text-foreground">
              <strong>Payouts ({entry.currencyCode}): </strong>
              {entry.payoutNotes}
            </p>
            <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
              <strong className="text-foreground">Incumbent contrast: </strong>
              {entry.incumbentContrast}
            </p>
            <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
              <strong className="text-foreground">Local tax &amp; legal note: </strong>
              {entry.honestCaveat}
            </p>
          </div>
        </section>

        <InstantSignupCaptureBar
          className="mt-10"
          eyebrow={`LAUNCH IN ${entry.countryName.toUpperCase()}`}
          headline={`Claim your ${entry.currencyCode} GALX storefront free`}
          subheadline="Zero monthly fee on Starter (2% direct fee), 19 built-in languages, and direct Stripe Connect payouts."
          ctaLabel="Claim Free Storefront"
          defaultArchetype={entry.archetype}
          source="country_detail_capture"
          campaign={entry.slug}
        />

        {/* FAQ (100% DOM parity) */}
        <section aria-labelledby="country-faq-heading" className="mt-12">
          <h2 id="country-faq-heading" className="text-xl font-bold text-foreground sm:text-2xl">
            {entry.countryName} Storefront FAQ
          </h2>
          <div className="mt-5 divide-y divide-border rounded-2xl border border-border bg-card">
            {entry.faqs.map((faq, idx) => {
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

        <section aria-label="More regional guides" className="mt-12 border-t border-border pt-8">
          <h2 className="text-base font-bold text-foreground">Explore other global markets</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {PSEO_COUNTRIES.filter((c) => c.slug !== entry.slug)
              .slice(0, 3)
              .map((other) => (
                <Link
                  key={other.slug}
                  to={ROUTES.countryDetail(other.slug)}
                  className="rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40"
                >
                  <span className="font-mono text-[10px] font-semibold uppercase text-primary">
                    {other.badge}
                  </span>
                  <div className="mt-1 text-sm font-semibold text-foreground">GALX in {other.countryName}</div>
                  <div className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary">
                    View guide <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </div>
                </Link>
              ))}
          </div>
        </section>
      </main>

      <StickyConversionBar
        headline={`Launch your ${entry.countryName} (${entry.currencyCode}) storefront free`}
        ctaLabel="Start Free on GALX"
        secondaryLabel="Calculate Fees"
        secondaryHref={ROUTES.toolDetail("marketplace-fee-calculator")}
        archetype={entry.archetype}
        source="sticky_country"
        campaign={entry.slug}
      />

      <PublicFooter extraBottomPadding />
    </div>
  );
}
