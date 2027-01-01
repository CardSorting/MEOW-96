// [LAYER: UI]
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowRight,
  Check,
  CheckSquare,
  ChevronDown,
  Clock,
  ShieldCheck,
  Sparkles,
  Square,
} from "lucide-react";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { InstantSignupCaptureBar } from "@/components/marketing/InstantSignupCaptureBar";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { StickyConversionBar } from "@/components/marketing/StickyConversionBar";
import { getPseoMigration, PSEO_MIGRATIONS } from "@/data/pseoMigrations";
import { cn } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import {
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

export function MigrateDetailPage() {
  const { platform = "" } = useParams<{ platform: string }>();
  const guide = useMemo(() => getPseoMigration(platform), [platform]);
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({});
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const completedCount = useMemo(() => {
    if (!guide) return 0;
    return guide.checklist.filter((item) => checkedIds[item.id]).length;
  }, [checkedIds, guide]);

  usePageSeo(
    useMemo(() => {
      if (!guide) return NOT_FOUND_SEO_META;
      const canonicalPath = `/migrate/${encodeURIComponent(guide.slug)}`;
      const canonicalUrl = `https://meow96.shop${canonicalPath}`;
      const nodes: Record<string, unknown>[] = [
        {
          "@type": "WebPage",
          name: guide.title,
          description: guide.metaDescription,
          url: canonicalUrl,
          speakable: {
            "@type": "SpeakableSpecification",
            cssSelector: ["h1", "[data-aeo-tldr]", "section h2"],
          },
        },
      ];
      const howTo = buildHowToJsonLd({
        name: guide.h1,
        description: guide.subtitle,
        steps: guide.checklist.map((s) => ({ title: s.title, detail: s.detail })),
      });
      if (howTo) nodes.push(howTo);
      const faqLd = buildFaqPageJsonLd(guide.faqs);
      if (faqLd) nodes.push(faqLd);

      return {
        title: `${guide.title} | MEOW96`,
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
          <h1 className="text-2xl font-bold text-foreground">Migration Guide Not Found</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            We couldn&apos;t find a migration guide for &ldquo;{platform}&rdquo;.
          </p>
          <Link
            to={ROUTES.migrate}
            className="mt-6 inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground"
          >
            View All Migration Guides
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </main>
        <PublicFooter />
      </div>
    );
  }

  const startSignupHref = buildAttributedSignupUrl({
    plan: guide.recommendedPlan,
    archetype: guide.archetype,
    source: "pseo_migrate",
    medium: "migration_guide",
    campaign: `migrate-${guide.slug}`,
  });

  function toggleItem(id: string) {
    setCheckedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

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
            { label: "Migrate to MEOW96", to: ROUTES.migrate },
            { label: `From ${guide.platformName}` },
          ]}
          className="mb-6"
        />

        {/* Hero */}
        <section className="rounded-3xl border border-border bg-card p-6 shadow-xs sm:p-10">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-md bg-accent px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-accent-foreground">
              {guide.badge}
            </span>
            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-muted-foreground">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              Est. {guide.estimatedTotalTime}
            </span>
          </div>

          <h1 className="mt-3 text-2xl font-bold tracking-tight text-foreground sm:text-4xl">
            {guide.h1}
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            {guide.subtitle}
          </p>

          <div className="mt-6 rounded-2xl border border-primary/25 bg-accent/35 p-4 sm:p-5">
            <div className="flex items-start gap-2.5">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <div>
                <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-primary">
                  ZERO-DOWNTIME PLAYBOOK SUMMARY
                </div>
                <p data-aeo-tldr="true" className="mt-1 text-xs leading-relaxed text-foreground sm:text-sm">
                  {guide.verdictTldr}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-5 flex items-start gap-2 rounded-xl border border-border bg-background-lighter px-4 py-3 text-xs text-muted-foreground">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
            <span>
              <strong className="text-foreground">Zero-downtime guarantee:</strong> {guide.zeroDowntimeNote}
            </span>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              to={startSignupHref}
              onClick={() =>
                trackSeoConversionClick({
                  surface: "migrate_hero",
                  campaign: `migrate-${guide.slug}`,
                  ctaLabel: `Start Free Migration From ${guide.platformName}`,
                  plan: guide.recommendedPlan,
                  archetype: guide.archetype,
                })
              }
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-5 text-xs font-semibold text-primary-foreground shadow-xs hover:opacity-90"
            >
              Start Free Migration From {guide.platformName}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              to={ROUTES.alternativeDetail(guide.relatedAlternativeSlug)}
              className="inline-flex h-11 items-center rounded-xl border border-border bg-background px-4 text-xs font-medium text-foreground hover:bg-muted"
            >
              Read Full MEOW96 vs {guide.platformName} Comparison
            </Link>
          </div>
        </section>

        {/* Interactive Migration Checklist */}
        <section aria-labelledby="checklist-heading" className="mt-12 rounded-3xl border border-border bg-card p-6 shadow-xs sm:p-8">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-primary">
                INTERACTIVE CUTOVER CHECKLIST
              </p>
              <h2 id="checklist-heading" className="mt-1 text-xl font-bold text-foreground">
                Track your {guide.platformName} → MEOW96 switch step-by-step
              </h2>
            </div>
            <div className="rounded-xl border border-primary/25 bg-accent/40 px-3.5 py-2 font-mono text-xs font-semibold text-primary">
              {completedCount} / {guide.checklist.length} completed
            </div>
          </div>

          <ol className="mt-6 space-y-3">
            {guide.checklist.map((item, idx) => {
              const checked = Boolean(checkedIds[item.id]);
              return (
                <li
                  key={item.id}
                  className={cn(
                    "rounded-2xl border p-4 transition-colors",
                    checked
                      ? "border-success/40 bg-success/5"
                      : "border-border bg-background-lighter",
                  )}
                >
                  <button
                    type="button"
                    aria-pressed={checked}
                    onClick={() => toggleItem(item.id)}
                    className="flex w-full items-start gap-3 text-start cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg"
                  >
                    {checked ? (
                      <CheckSquare className="mt-0.5 h-5 w-5 shrink-0 text-success" aria-hidden="true" />
                    ) : (
                      <Square className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-accent px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-accent-foreground">
                          Step {idx + 1} · {item.phase}
                        </span>
                        <span className="font-mono text-[11px] text-muted-foreground">
                          ~{item.estMinutes} min
                        </span>
                      </div>
                      <div className={cn("mt-1 text-sm font-semibold text-foreground", checked && "line-through opacity-75")}>
                        {item.title}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{item.detail}</p>
                    </div>
                  </button>
                </li>
              );
            })}
          </ol>
        </section>

        {/* What Transfers vs What Upgrades */}
        <section className="mt-12 grid gap-6 md:grid-cols-2">
          <div className="rounded-2xl border border-border bg-card p-6 shadow-xs">
            <h2 className="text-base font-bold text-foreground">What transfers cleanly</h2>
            <ul className="mt-4 space-y-2.5 text-xs leading-relaxed text-muted-foreground">
              {guide.whatTransfers.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl border border-primary/25 bg-card p-6 shadow-xs">
            <h2 className="text-base font-bold text-foreground">What upgrades automatically on MEOW96</h2>
            <ul className="mt-4 space-y-2.5 text-xs leading-relaxed text-foreground">
              {guide.whatUpgrades.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <InstantSignupCaptureBar
          className="mt-12"
          eyebrow={`LEAVE ${guide.platformName.toUpperCase()} WITHOUT DOWNTIME`}
          headline={`Claim your MEOW96 handle to start migrating from ${guide.platformName}`}
          subheadline={guide.savingsHeadline}
          ctaLabel="Create Free Staging Storefront"
          defaultArchetype={guide.archetype}
          defaultPlan={guide.recommendedPlan}
          source="migrate_bottom_capture"
          campaign={`migrate-${guide.slug}`}
        />

        {/* FAQ (100% DOM parity) */}
        <section aria-labelledby="migrate-faq-heading" className="mt-12">
          <h2 id="migrate-faq-heading" className="text-xl font-bold text-foreground sm:text-2xl">
            Migration FAQ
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

        {/* Cross-links */}
        <section aria-label="Other migration guides" className="mt-12 border-t border-border pt-8">
          <h2 className="text-lg font-bold text-foreground">More Migration Playbooks &amp; Tools</h2>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              to={ROUTES.solutionDetail(guide.relatedSolutionSlug)}
              className="rounded-xl border border-primary/30 bg-accent/30 px-3.5 py-2 text-xs font-semibold text-primary hover:bg-accent/50"
            >
              Vertical Solution Blueprint
            </Link>
            <Link
              to={ROUTES.toolDetail(guide.relatedToolSlug)}
              className="rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-medium text-foreground hover:border-primary/40"
            >
              Calculate Exact Fee Savings
            </Link>
            {PSEO_MIGRATIONS.filter((m) => m.slug !== guide.slug)
              .slice(0, 4)
              .map((other) => (
                <Link
                  key={other.slug}
                  to={ROUTES.migrateDetail(other.slug)}
                  className="rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-medium text-foreground hover:border-primary/40"
                >
                  Migrate from {other.platformName}
                </Link>
              ))}
          </div>
        </section>
      </main>

      <StickyConversionBar
        headline={guide.savingsHeadline}
        ctaLabel={`Switch from ${guide.platformName} Free`}
        plan={guide.recommendedPlan}
        archetype={guide.archetype}
        source="sticky_migrate"
        campaign={`migrate-${guide.slug}`}
      />

      <PublicFooter extraBottomPadding />
    </div>
  );
}
