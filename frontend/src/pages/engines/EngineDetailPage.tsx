// [LAYER: UI]
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowRight, Check, ChevronDown, Code2, Gamepad2, Sparkles } from "lucide-react";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { InstantSignupCaptureBar } from "@/components/marketing/InstantSignupCaptureBar";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { StickyConversionBar } from "@/components/marketing/StickyConversionBar";
import { getPseoEngine, PSEO_ENGINES } from "@/data/pseoEngines";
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

export function EngineDetailPage() {
  const { engine = "" } = useParams<{ engine: string }>();
  const entry = useMemo(() => getPseoEngine(engine), [engine]);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  usePageSeo(
    useMemo(() => {
      if (!entry) return NOT_FOUND_SEO_META;
      const canonicalPath = `/engines/${encodeURIComponent(entry.slug)}`;
      const canonicalUrl = `https://galx.ai${canonicalPath}`;
      const nodes: Record<string, unknown>[] = [
        {
          "@type": "HowTo",
          name: entry.h1,
          description: entry.metaDescription,
          totalTime: "PT10M",
          url: canonicalUrl,
          step: entry.exportSteps.map((s, idx) => ({
            "@type": "HowToStep",
            position: idx + 1,
            name: s.title,
            text: s.detail,
          })),
        },
        {
          "@type": "SoftwareApplication",
          name: `GALX Runtime for ${entry.engineName}`,
          applicationCategory: "GameApplication",
          operatingSystem: "Web",
          url: canonicalUrl,
          offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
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
          <h1 className="text-2xl font-bold text-foreground">Engine Guide Not Found</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            We couldn&apos;t find a publishing guide matching &ldquo;{engine}&rdquo;.
          </p>
          <Link
            to={ROUTES.engines}
            className="mt-6 inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground"
          >
            Browse All Supported Engines
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </main>
        <PublicFooter />
      </div>
    );
  }

  const signupHref = buildAttributedSignupUrl({
    archetype: "artist",
    theme: "cine-noir",
    plan: "starter",
    source: "engine_detail",
    medium: "dev_cta",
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
            { label: "Game Engines", to: ROUTES.engines },
            { label: entry.engineName },
          ]}
          className="mb-6"
        />

        <section className="rounded-3xl border border-primary/25 bg-card p-6 shadow-xs sm:p-10">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-accent px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-accent-foreground">
            <Code2 className="h-3 w-3" aria-hidden="true" />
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
                  surface: "engine_detail_hero",
                  campaign: entry.slug,
                  ctaLabel: `Publish ${entry.engineName} Free`,
                  archetype: "artist",
                  plan: "starter",
                })
              }
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-5 text-xs font-semibold text-primary-foreground shadow-xs hover:opacity-90"
            >
              Launch Ciné Noir Studio Free
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              to={ROUTES.toolDetail("game-revenue-calculator")}
              className="inline-flex h-11 items-center rounded-xl border border-border bg-background px-4 text-xs font-medium text-foreground hover:bg-muted"
            >
              Steam 30% vs. GALX Calculator
            </Link>
            <Link
              to={ROUTES.playCategory(entry.relatedPlayCategorySlug)}
              className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-border bg-background px-4 text-xs font-medium text-foreground hover:bg-muted"
            >
              <Gamepad2 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Play Live Category
            </Link>
          </div>
        </section>

        <section aria-labelledby="engine-steps-heading" className="mt-10">
          <h2 id="engine-steps-heading" className="text-xl font-bold text-foreground sm:text-2xl">
            Export &amp; Publish Checklist ({entry.engineName})
          </h2>
          <p className="mt-1 font-mono text-xs text-muted-foreground">
            Recommended Target: {entry.exportTarget}
          </p>
          <ol className="mt-5 grid gap-4 md:grid-cols-2">
            {entry.exportSteps.map((step, i) => (
              <li key={step.title} className="rounded-2xl border border-border bg-card p-5 shadow-xs">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-primary/15 font-mono text-xs font-bold text-primary">
                  {i + 1}
                </span>
                <h3 className="mt-2.5 text-sm font-bold text-foreground">{step.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{step.detail}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="mt-10 rounded-2xl border border-primary/25 bg-card p-6 shadow-xs">
          <h2 className="text-base font-bold text-foreground">Runtime, Sandbox &amp; Entitlement Notes</h2>
          <ul className="mt-4 space-y-2.5 text-xs text-foreground">
            {entry.runtimeNotes.map((note) => (
              <li key={note} className="flex items-start gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                <span>{note}</span>
              </li>
            ))}
          </ul>
        </section>

        <InstantSignupCaptureBar
          className="mt-10"
          eyebrow={`SHIP ${entry.engineName.toUpperCase()} ON GALX`}
          headline="Publish your playable build & keep 98%–100% direct"
          subheadline="Claim galx.ai/store/your-studio free on Starter ($0/mo), upload your web bundle, and collect direct Stripe Connect payouts."
          ctaLabel="Launch Indie Studio Free"
          placeholder="my-indie-studio"
          defaultArchetype="artist"
          defaultTheme="cine-noir"
          source="engine_detail_capture"
          campaign={entry.slug}
        />

        {/* FAQ (100% DOM parity) */}
        <section aria-labelledby="engine-faq-heading" className="mt-12">
          <h2 id="engine-faq-heading" className="text-xl font-bold text-foreground sm:text-2xl">
            {entry.engineName} Publishing FAQ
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

        <section aria-label="More game engines" className="mt-12 border-t border-border pt-8">
          <h2 className="text-base font-bold text-foreground">Other supported browser game engines</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {PSEO_ENGINES.filter((e) => e.slug !== entry.slug)
              .slice(0, 3)
              .map((other) => (
                <Link
                  key={other.slug}
                  to={ROUTES.engineDetail(other.slug)}
                  className="rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40"
                >
                  <span className="font-mono text-[10px] font-semibold uppercase text-primary">
                    {other.badge}
                  </span>
                  <div className="mt-1 text-sm font-semibold text-foreground">{other.engineName}</div>
                  <div className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary">
                    Read guide <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </div>
                </Link>
              ))}
          </div>
        </section>
      </main>

      <StickyConversionBar
        headline={`Ship your ${entry.engineName} build & keep 98%–100% direct`}
        ctaLabel="Launch Studio Free"
        secondaryLabel="Payout Calculator"
        secondaryHref={ROUTES.toolDetail("game-revenue-calculator")}
        archetype="artist"
        theme="cine-noir"
        source="sticky_engine"
        campaign={entry.slug}
      />

      <PublicFooter extraBottomPadding />
    </div>
  );
}
