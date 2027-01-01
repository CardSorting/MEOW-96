// [LAYER: UI]
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowRight,
  Calculator,
  Check,
  ChevronDown,
  Info,
  Sparkles,
  Wrench,
  X,
} from "lucide-react";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { InstantSignupCaptureBar } from "@/components/marketing/InstantSignupCaptureBar";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { StickyConversionBar } from "@/components/marketing/StickyConversionBar";
import { getPseoSolution, PSEO_SOLUTIONS } from "@/data/pseoSolutions";
import { cn } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import {
  buildComparisonSoftwareAppJsonLd,
  buildFaqPageJsonLd,
  buildHowToJsonLd,
  INDEX_ROBOTS,
  NOT_FOUND_SEO_META,
  usePageSeo,
} from "@/lib/seo";
import {
  buildAttributedSignupUrl,
  trackSeoConversionClick,
} from "@/lib/seo-attribution";

function formatUsd(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

export function SolutionDetailPage() {
  const { slug = "" } = useParams<{ slug: string }>();
  const solution = useMemo(() => getPseoSolution(slug), [slug]);
  const [monthlyVolume, setMonthlyVolume] = useState<number>(
    solution?.defaultMonthlyVolumeUsd ?? 4000,
  );
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const roi = useMemo(() => {
    if (!solution) {
      return {
        incumbentMonthly: 0,
        galxMonthly: 0,
        bestPlan: "Starter ($0/mo)",
        bestPlanKey: "starter",
        annualSavings: 0,
      };
    }
    const incumbentMonthly =
      monthlyVolume * solution.incumbentFeeRate + solution.incumbentMonthlyFixed;

    if (solution.category === "ai-infra") {
      // For AI inference, compare uncached baseline spend vs JoyRide 38% selective reuse savings
      const galxMonthly = monthlyVolume * (1 - solution.incumbentFeeRate);
      const saved = Math.max(0, monthlyVolume - galxMonthly);
      return {
        incumbentMonthly: monthlyVolume,
        galxMonthly,
        bestPlan: "GALXAI Gateway (0% BYOK markup)",
        bestPlanKey: "starter",
        annualSavings: saved * 12,
      };
    }

    const starter = monthlyVolume * 0.02;
    const global = 9 + monthlyVolume * 0.01;
    const growth = 29 + monthlyVolume * 0.005;
    const studio = 79;
    const galxMonthly = Math.min(starter, global, growth, studio);
    const bestPlan =
      galxMonthly === studio
        ? "Studio ($79/mo · 0% direct)"
        : galxMonthly === growth
          ? "Growth ($29/mo · 0.5% direct)"
          : galxMonthly === global
            ? "Global ($9/mo · 1% direct)"
            : "Starter ($0/mo · 2% direct)";
    const bestPlanKey =
      galxMonthly === studio
        ? "studio"
        : galxMonthly === growth
          ? "growth"
          : galxMonthly === global
            ? "global"
            : "starter";
    const annualSavings = Math.max(0, incumbentMonthly - galxMonthly) * 12;
    return { incumbentMonthly, galxMonthly, bestPlan, bestPlanKey, annualSavings };
  }, [monthlyVolume, solution]);

  usePageSeo(
    useMemo(() => {
      if (!solution) return NOT_FOUND_SEO_META;
      const canonicalPath = `/solutions/${encodeURIComponent(solution.slug)}`;
      const canonicalUrl = `https://galx.ai${canonicalPath}`;
      const nodes: Record<string, unknown>[] = [
        buildComparisonSoftwareAppJsonLd({
          competitorName: solution.incumbentName,
          url: canonicalUrl,
          description: solution.metaDescription,
        }),
        {
          "@type": "WebPage",
          name: solution.title,
          description: solution.metaDescription,
          url: canonicalUrl,
          speakable: {
            "@type": "SpeakableSpecification",
            cssSelector: ["h1", "[data-aeo-tldr]", "section h2"],
          },
        },
      ];
      const howTo = buildHowToJsonLd({
        name: `How to launch on GALX for ${solution.categoryLabel}`,
        description: solution.subtitle,
        steps: solution.workflowSteps.map((s) => ({ title: s.title, detail: s.detail })),
      });
      if (howTo) nodes.push(howTo);
      const faqLd = buildFaqPageJsonLd(solution.faqs);
      if (faqLd) nodes.push(faqLd);

      return {
        title: `${solution.title} | GALX`,
        description: solution.metaDescription,
        canonicalPath,
        robots: INDEX_ROBOTS,
        ogType: "website" as const,
        keywords: solution.keywords,
        jsonLd: nodes,
      };
    }, [solution]),
  );

  if (!solution) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <PublicHeader />
        <main className="mx-auto max-w-3xl px-4 py-20 text-center sm:px-6">
          <h1 className="text-2xl font-bold text-foreground">Solution Not Found</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            We couldn&apos;t find a vertical guide matching &ldquo;{slug}&rdquo;.
          </p>
          <Link
            to={ROUTES.solutions}
            className="mt-6 inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground"
          >
            Browse All Solutions
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </main>
        <PublicFooter />
      </div>
    );
  }

  const siblingSolutions = PSEO_SOLUTIONS.filter((s) => s.slug !== solution.slug).slice(0, 3);
  const primarySignupHref = buildAttributedSignupUrl({
    plan: solution.recommendedPlan,
    archetype: solution.archetype,
    source: "pseo_solution",
    medium: "hero_cta",
    campaign: solution.slug,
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
            { label: "Solutions", to: ROUTES.solutions },
            { label: solution.categoryLabel },
          ]}
          className="mb-6"
        />

        {/* Hero */}
        <section className="rounded-3xl border border-border bg-card p-6 shadow-xs sm:p-10">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-accent px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-accent-foreground">
            {solution.heroBadge}
          </span>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-foreground sm:text-4xl">
            {solution.h1}
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            {solution.subtitle}
          </p>

          {/* AEO / GEO Citation Block */}
          <div className="mt-6 rounded-2xl border border-primary/25 bg-accent/35 p-4 sm:p-5">
            <div className="flex items-start gap-2.5">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <div>
                <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-primary">
                  TL;DR SUMMARY
                </div>
                <p data-aeo-tldr="true" className="mt-1 text-xs leading-relaxed text-foreground sm:text-sm">
                  {solution.verdictTldr}
                </p>
              </div>
            </div>
          </div>

          {/* Stats Strip */}
          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            {solution.keyStats.map((stat) => (
              <div
                key={stat.label}
                className="rounded-2xl border border-border bg-background-lighter p-4"
              >
                <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {stat.label}
                </div>
                <div className="mt-1 text-xl font-bold text-primary">{stat.value}</div>
                <p className="mt-1 text-[11px] text-muted-foreground">{stat.note}</p>
              </div>
            ))}
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              to={primarySignupHref}
              onClick={() =>
                trackSeoConversionClick({
                  surface: "solution_hero",
                  campaign: solution.slug,
                  ctaLabel: solution.ctaLabel,
                  plan: solution.recommendedPlan,
                  archetype: solution.archetype,
                })
              }
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-5 text-xs font-semibold text-primary-foreground shadow-xs hover:opacity-90"
            >
              {solution.ctaLabel}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            {solution.secondaryCtaHref && solution.secondaryCtaLabel && (
              <Link
                to={solution.secondaryCtaHref}
                className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-border bg-background px-4 text-xs font-medium text-foreground hover:bg-muted"
              >
                {solution.secondaryCtaLabel}
              </Link>
            )}
          </div>
        </section>

        {/* Interactive Vertical Savings Estimator */}
        <section
          aria-labelledby="vertical-roi-heading"
          className="mt-10 rounded-3xl border border-border bg-card p-6 shadow-xs sm:p-8"
        >
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-primary">
                <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
                INTERACTIVE ROI ESTIMATOR
              </p>
              <h2 id="vertical-roi-heading" className="mt-1 text-xl font-bold text-foreground">
                See how much you keep on GALX vs. {solution.incumbentName}
              </h2>
            </div>
            <Link
              to={ROUTES.toolDetail(solution.relatedToolSlug)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
            >
              <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
              Open full calculator
            </Link>
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-[1.15fr_1fr] lg:items-center">
            <div>
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="solution-volume-slider" className="font-medium text-foreground">
                  {solution.category === "ai-infra"
                    ? "Monthly LLM API Spend"
                    : "Monthly Gross Sales Volume"}
                </label>
                <span className="font-mono text-sm font-bold text-primary">
                  {formatUsd(monthlyVolume)}/mo
                </span>
              </div>
              <input
                id="solution-volume-slider"
                type="range"
                min={500}
                max={30000}
                step={250}
                value={monthlyVolume}
                onChange={(e) => setMonthlyVolume(Number(e.target.value))}
                aria-label="Monthly gross volume"
                className="mt-2 w-full accent-primary cursor-pointer"
              />
              <p className="mt-2 text-xs text-muted-foreground">
                Optimal tier at this volume: <strong className="text-foreground">{roi.bestPlan}</strong>
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-border bg-background-lighter p-4">
                <div className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  {solution.incumbentName}
                </div>
                <div className="mt-1 text-xl font-bold text-foreground">
                  {formatUsd(roi.incumbentMonthly)}/mo
                </div>
              </div>
              <div className="rounded-2xl border border-primary/30 bg-accent/40 p-4">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-primary">
                  EST. ANNUAL SAVINGS
                </div>
                <div className="mt-1 text-xl font-bold text-primary">
                  {formatUsd(roi.annualSavings)}/yr
                </div>
                <div className="mt-0.5 text-[11px] text-muted-foreground">
                  GALX est. {formatUsd(roi.galxMonthly)}/mo
                </div>
              </div>
              <div className="sm:col-span-2">
                <Link
                  to={buildAttributedSignupUrl({
                    plan: roi.bestPlanKey,
                    archetype: solution.archetype,
                    source: "solution_roi_calculator",
                    medium: "pseo_roi",
                    campaign: solution.slug,
                  })}
                  onClick={() =>
                    trackSeoConversionClick({
                      surface: "solution_roi_calculator",
                      campaign: solution.slug,
                      ctaLabel: `Keep ${formatUsd(roi.annualSavings)}/yr — Start Free`,
                      plan: roi.bestPlanKey,
                      archetype: solution.archetype,
                    })
                  }
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-xs hover:opacity-90"
                >
                  Keep {formatUsd(roi.annualSavings)}/yr — Claim Your Free Storefront
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Pain Points vs GALX Capabilities */}
        <section className="mt-12 grid gap-6 md:grid-cols-2">
          <div className="rounded-2xl border border-border bg-card p-6 shadow-xs">
            <h2 className="text-base font-bold text-foreground">Why teams leave legacy stacks</h2>
            <ul className="mt-4 space-y-3 text-xs leading-relaxed text-muted-foreground">
              {solution.painPoints.map((pt) => (
                <li key={pt} className="flex items-start gap-2.5">
                  <X className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl border border-primary/25 bg-card p-6 shadow-xs">
            <h2 className="text-base font-bold text-foreground">What you unlock on GALX</h2>
            <ul className="mt-4 space-y-3 text-xs leading-relaxed text-foreground">
              {solution.galxCapabilities.map((cap) => (
                <li key={cap.title} className="flex items-start gap-2.5">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                  <div>
                    <div className="font-semibold">{cap.title}</div>
                    <p className="mt-0.5 text-muted-foreground">{cap.detail}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Comparison Table */}
        <section aria-labelledby="solution-matrix-heading" className="mt-12">
          <h2 id="solution-matrix-heading" className="text-xl font-bold text-foreground sm:text-2xl">
            Side-by-side breakdown: GALX vs. {solution.incumbentName}
          </h2>
          <div className="mt-5 overflow-x-auto rounded-2xl border border-border bg-card shadow-xs">
            <table className="w-full border-collapse text-start text-sm">
              <thead>
                <tr className="border-b border-border bg-background-lighter">
                  <th scope="col" className="px-5 py-3.5 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Capability
                  </th>
                  <th scope="col" className="px-5 py-3.5 text-start text-xs font-semibold uppercase tracking-wider text-primary">
                    GALX
                  </th>
                  <th scope="col" className="px-5 py-3.5 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {solution.incumbentName}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {solution.comparisonRows.map((row) => (
                  <tr key={row.dimension}>
                    <th scope="row" className="px-5 py-4 text-start text-xs font-semibold text-foreground">
                      {row.dimension}
                    </th>
                    <td className="px-5 py-4 text-xs font-medium text-foreground">{row.galx}</td>
                    <td className="px-5 py-4 text-xs text-muted-foreground">{row.incumbent}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* 3-Step Launch Workflow */}
        <section aria-labelledby="solution-workflow-heading" className="mt-12">
          <h2 id="solution-workflow-heading" className="text-xl font-bold text-foreground sm:text-2xl">
            Launch blueprint in 3 steps
          </h2>
          <ol className="mt-5 grid gap-4 md:grid-cols-3">
            {solution.workflowSteps.map((st) => (
              <li key={st.step} className="rounded-2xl border border-border bg-card p-5 shadow-xs">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-accent font-mono text-xs font-bold text-accent-foreground">
                  {st.step}
                </span>
                <h3 className="mt-3 text-sm font-semibold text-foreground">{st.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{st.detail}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Honest Fit Note (Google Helpful Content Compliance) */}
        <section className="mt-10 rounded-2xl border border-border bg-card p-6 shadow-xs">
          <h2 className="flex items-center gap-2 text-base font-bold text-foreground">
            <Info className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            Honest fit check: when to stay on your current tool
          </h2>
          <ul className="mt-3 space-y-2 text-xs leading-relaxed text-muted-foreground">
            {solution.whenToStayElsewhere.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>

        {/* Instant Handle Claim Conversion Bar */}
        <InstantSignupCaptureBar
          className="mt-12"
          eyebrow={`BUILT FOR ${solution.heroBadge}`}
          headline={`Claim your ${solution.categoryLabel.toLowerCase()} storefront free`}
          subheadline="Reserve your branded URL now—your archetype, apps, and checkout stack pre-configure automatically on signup."
          ctaLabel={solution.ctaLabel}
          placeholder={solution.handlePlaceholder}
          defaultArchetype={solution.archetype}
          defaultPlan={solution.recommendedPlan}
          source="solution_bottom_capture"
          campaign={solution.slug}
        />

        {/* FAQ (100% DOM parity with FAQPage JSON-LD) */}
        <section aria-labelledby="solution-faq-heading" className="mt-12">
          <h2 id="solution-faq-heading" className="text-xl font-bold text-foreground sm:text-2xl">
            Frequently Asked Questions
          </h2>
          <div className="mt-5 divide-y divide-border rounded-2xl border border-border bg-card">
            {solution.faqs.map((faq, idx) => {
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

        {/* Deep Internal Linking Mesh */}
        <section aria-label="Related comparisons and guides" className="mt-12 border-t border-border pt-10">
          <h2 className="text-lg font-bold text-foreground">Related Comparisons, Guides &amp; Solutions</h2>
          <div className="mt-4 flex flex-wrap gap-2">
            {solution.relatedAlternatives.map((comp) => (
              <Link
                key={comp}
                to={ROUTES.alternativeDetail(comp)}
                className="rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-medium text-foreground hover:border-primary/40 hover:text-primary"
              >
                GALX vs {comp.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}
              </Link>
            ))}
            {solution.relatedBlogSlugs.map((bSlug) => (
              <Link
                key={bSlug}
                to={ROUTES.blogArticle(bSlug)}
                className="rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-medium text-foreground hover:border-primary/40 hover:text-primary"
              >
                Guide: {bSlug.replace(/-/g, " ")}
              </Link>
            ))}
          </div>
          <div className="mt-5 grid gap-4 sm:grid-cols-3">
            {siblingSolutions.map((sib) => (
              <Link
                key={sib.slug}
                to={ROUTES.solutionDetail(sib.slug)}
                className="rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40"
              >
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-primary">
                  {sib.categoryLabel}
                </span>
                <div className="mt-1 text-sm font-semibold text-foreground line-clamp-2">
                  {sib.h1}
                </div>
                <div className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary">
                  Explore <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </div>
              </Link>
            ))}
          </div>
        </section>
      </main>

      <StickyConversionBar
        headline={`${solution.categoryLabel}: save ${formatUsd(roi.annualSavings)}/yr on GALX`}
        ctaLabel={solution.ctaLabel}
        secondaryLabel={solution.secondaryCtaLabel}
        secondaryHref={solution.secondaryCtaHref}
        plan={roi.bestPlanKey}
        archetype={solution.archetype}
        source="sticky_solution"
        campaign={solution.slug}
      />

      <PublicFooter extraBottomPadding />
    </div>
  );
}
