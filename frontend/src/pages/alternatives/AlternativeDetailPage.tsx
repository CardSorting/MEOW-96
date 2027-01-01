// [LAYER: UI]
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import {
  ArrowRight,
  Check,
  ChevronDown,
  Info,
  Layers,
  Scale,
  Sparkles,
  X,
} from "lucide-react";
import {
  getEditorialArticle,
  listEditorialArticles,
  type EditorialArticle,
  type EditorialSummary,
} from "@/api/editorial";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { InstantSignupCaptureBar } from "@/components/marketing/InstantSignupCaptureBar";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { SanitizedProse } from "@/components/marketing/SanitizedProse";
import { StickyConversionBar } from "@/components/marketing/StickyConversionBar";
import { TcoSavingsCalculator } from "@/components/marketing/TcoSavingsCalculator";
import { useI18n } from "@/i18n/context";
import { cn } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import {
  buildBlogPostingJsonLd,
  buildComparisonSoftwareAppJsonLd,
  buildFaqPageJsonLd,
  buildHowToJsonLd,
  INDEX_ROBOTS,
  NOINDEX_FOLLOW_ROBOTS,
  NOT_FOUND_SEO_META,
  usePageSeo,
} from "@/lib/seo";

export function AlternativeDetailPage() {
  const { t } = useI18n();
  const { pathname } = useLocation();
  const isCompareAlias = pathname.startsWith("/compare/");
  const { competitor, slug } = useParams<{ competitor?: string; slug?: string }>();
  const rawParam = (competitor || slug || "").trim();
  const normalizedSlug = rawParam
    .replace(/^galxai-vs-/i, "")
    .replace(/^galx-vs-/i, "")
    .toLowerCase();

  const [article, setArticle] = useState<EditorialArticle | null>(null);
  const [allAlternatives, setAllAlternatives] = useState<EditorialSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [matrixFilter, setMatrixFilter] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    void Promise.all([
      getEditorialArticle(normalizedSlug),
      listEditorialArticles({ kind: "alternative", limit: 20 }),
    ]).then(([detailRes, listRes]) => {
      if (!active) return;
      setArticle(detailRes?.item ?? null);
      setAllAlternatives(listRes.items);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [normalizedSlug]);

  const competitorName = article?.competitor_name || normalizedSlug || "Competitor";

  usePageSeo(
    useMemo(() => {
      if (!loading && !article) {
        return NOT_FOUND_SEO_META;
      }
      if (!article) return null;
      const canonicalPath = `/alternatives/${encodeURIComponent(article.competitor || article.slug)}`;
      const canonicalUrl = `https://galx.ai${canonicalPath}`;
      const nodes: Record<string, unknown>[] = [
        buildComparisonSoftwareAppJsonLd({
          competitorName,
          url: canonicalUrl,
          description: article.meta_description,
        }),
        buildBlogPostingJsonLd({
          title: article.title,
          description: article.meta_description,
          url: canonicalUrl,
          author: article.author,
          publishedAt: article.published_at,
          updatedAt: article.updated_at,
          section: article.category,
          keywords: article.tags,
        }),
      ];
      const faqLd = buildFaqPageJsonLd(article.faqs);
      if (faqLd) nodes.push(faqLd);
      const howToLd = buildHowToJsonLd({
        name: `How to migrate from ${competitorName} to GALX`,
        description: article.meta_description,
        steps: article.migration_steps ?? [],
      });
      if (howToLd) nodes.push(howToLd);

      return {
        title: `${article.title} | GALXAI`,
        description: article.meta_description,
        canonicalPath,
        robots: isCompareAlias ? NOINDEX_FOLLOW_ROBOTS : INDEX_ROBOTS,
        ogType: "article" as const,
        keywords: article.tags,
        article: {
          publishedTime: article.published_at,
          modifiedTime: article.updated_at,
          author: article.author,
          section: article.category,
          tags: article.tags,
        },
        jsonLd: nodes,
      };
    }, [article, competitorName, isCompareAlias, loading]),
  );

  const filteredRows = useMemo(() => {
    const rows = article?.comparison_rows ?? [];
    const q = matrixFilter.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.capability.toLowerCase().includes(q) ||
        r.galx.toLowerCase().includes(q) ||
        r.competitor.toLowerCase().includes(q),
    );
  }, [article?.comparison_rows, matrixFilter]);

  if (loading && !article) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <PublicHeader />
        <main className="mx-auto max-w-5xl px-4 py-14 sm:px-6">
          <div className="h-10 w-64 animate-pulse rounded-lg bg-card" />
          <div className="mt-6 h-56 animate-pulse rounded-2xl border border-border bg-card" />
        </main>
        <PublicFooter />
      </div>
    );
  }

  if (!article) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <PublicHeader />
        <main className="mx-auto max-w-3xl px-4 py-20 text-center sm:px-6">
          <h1 className="text-2xl font-bold text-foreground">{t("alt.notFoundTitle")}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {t("marketing.notFoundFor", { slug: rawParam })}
          </p>
          <Link
            to={ROUTES.alternatives}
            className="mt-6 inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground"
          >
            {t("marketing.footer.allAlternatives")}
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
          {t("a11y.skipToMain")}
        </a>
      </div>

      <PublicHeader />

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14">
        <Breadcrumbs
          items={[
            { label: t("marketing.nav.alternatives"), to: ROUTES.alternatives },
            { label: t("alt.vsTitle", { name: competitorName }) },
          ]}
          className="mb-4"
        />

        {/* Quick-Switch Competitor Bar */}
        {allAlternatives.length > 1 && (
          <nav
            aria-label={t("alt.compareLabel")}
            className="galx-no-scrollbar mb-6 flex items-center gap-1.5 overflow-x-auto pb-1"
          >
            <span className="shrink-0 font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground pe-1">
              {t("alt.compareLabel")}
            </span>
            {allAlternatives.map((alt) => {
              const isCurrent =
                alt.slug === article.slug || alt.competitor === article.competitor;
              return (
                <Link
                  key={alt.slug}
                  to={alt.canonical_path || ROUTES.alternativeDetail(alt.slug)}
                  className={cn(
                    "shrink-0 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
                    isCurrent
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-muted-foreground hover:bg-muted/70 hover:text-foreground",
                  )}
                >
                  {alt.competitor_name || alt.slug}
                </Link>
              );
            })}
          </nav>
        )}

        {/* Hero + TL;DR Verdict */}
        <section className="rounded-3xl border border-border bg-card p-6 shadow-xs sm:p-10">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-md bg-accent px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-accent-foreground">
              <Scale className="h-3 w-3" aria-hidden="true" />
              {article.category}
            </span>
            <span className="font-mono text-[11px] text-muted-foreground">
              {t("alt.updatedReadTime", {
                date: article.updated_at,
                minutes: article.reading_time_minutes,
              })}
            </span>
          </div>

          <h1 className="mt-3 text-2xl font-bold tracking-tight text-foreground sm:text-4xl">
            {article.title}
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            {article.subtitle}
          </p>

          <div className="mt-6 rounded-2xl border border-primary/25 bg-accent/35 p-4 sm:p-5">
            <div className="flex items-start gap-2.5">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <div>
                <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-primary">
                  {t("alt.tldrVerdict")}
                </div>
                <p data-aeo-tldr="true" className="mt-1 text-xs leading-relaxed text-foreground sm:text-sm">
                  {article.verdict_tldr}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              to={article.cta_href}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-5 text-xs font-semibold text-primary-foreground shadow-xs hover:opacity-90"
            >
              {article.cta_label}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <Link
              to={ROUTES.alternatives}
              className="inline-flex h-10 items-center rounded-xl border border-border bg-background px-4 text-xs font-medium text-foreground hover:bg-muted"
            >
              {t("marketing.footer.allAlternatives")}
            </Link>
          </div>
        </section>

        {/* Feature Comparison Matrix */}
        {article.comparison_rows && article.comparison_rows.length > 0 && (
          <section aria-labelledby="matrix-heading" className="mt-12">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="font-mono text-xs font-semibold uppercase tracking-wider text-primary">
                  {t("alt.matrixEyebrow")}
                </p>
                <h2 id="matrix-heading" className="mt-1 text-xl font-bold text-foreground sm:text-2xl">
                  {t("alt.matrixTitle", { name: competitorName })}
                </h2>
              </div>
              {article.comparison_rows.length > 4 && (
                <input
                  type="search"
                  value={matrixFilter}
                  onChange={(e) => setMatrixFilter(e.target.value)}
                  placeholder={t("alt.matrixFilterPlaceholder")}
                  aria-label={t("alt.matrixFilterPlaceholder")}
                  className="h-9 w-full rounded-xl border border-border bg-card px-3 text-xs text-foreground placeholder:text-muted-foreground sm:w-56"
                />
              )}
            </div>

            {/* Mobile stacked cards */}
            <div className="mt-6 space-y-3 md:hidden">
              {filteredRows.map((row) => (
                <div
                  key={row.capability}
                  className="rounded-xl border border-border bg-card p-4 shadow-xs"
                >
                  <div className="text-xs font-semibold text-foreground">{row.capability}</div>
                  <div className="mt-2.5 space-y-2 border-t border-border pt-2.5 text-xs">
                    <div className="flex items-start gap-2 font-medium text-foreground">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                      <div>
                        <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-primary">
                          GALXAI
                        </span>
                        <div>{row.galx}</div>
                      </div>
                    </div>
                    <div className="flex items-start gap-2 text-muted-foreground">
                      <X className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
                      <div>
                        <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                          {competitorName}
                        </span>
                        <div>{row.competitor}</div>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop table */}
            <div className="mt-6 hidden overflow-x-auto rounded-2xl border border-border bg-card shadow-xs md:block">
              <table className="w-full border-collapse text-start text-sm">
                <thead>
                  <tr className="border-b border-border bg-background-lighter">
                    <th
                      scope="col"
                      className="px-5 py-3.5 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground"
                    >
                      {t("alt.colCapability")}
                    </th>
                    <th
                      scope="col"
                      className="px-5 py-3.5 text-start text-xs font-semibold uppercase tracking-wider text-primary"
                    >
                      GALXAI
                    </th>
                    <th
                      scope="col"
                      className="px-5 py-3.5 text-start text-xs font-semibold uppercase tracking-wider text-muted-foreground"
                    >
                      {competitorName}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredRows.map((row) => (
                    <tr key={row.capability} className="hover:bg-background-lighter/60">
                      <th
                        scope="row"
                        className="px-5 py-4 text-start text-xs font-semibold text-foreground"
                      >
                        {row.capability}
                      </th>
                      <td className="px-5 py-4 text-xs font-medium text-foreground">
                        <span className="inline-flex items-start gap-2">
                          <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                          <span>{row.galx}</span>
                        </span>
                      </td>
                      <td className="px-5 py-4 text-xs text-muted-foreground">
                        {row.competitor}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Interactive TCO / Savings Estimator */}
        <div className="mt-12">
          <TcoSavingsCalculator
            defaultMode={article.pillar === "inference" ? "inference" : "commerce"}
            competitorSlug={article.competitor}
          />
        </div>

        {/* Honest "When to Choose" */}
        {(article.when_to_choose_galx?.length || article.when_to_choose_competitor?.length) && (
          <section aria-labelledby="honest-fit-heading" className="mt-12 grid gap-5 md:grid-cols-2">
            <div className="rounded-2xl border border-primary/25 bg-card p-6 shadow-xs">
              <h2 id="honest-fit-heading" className="flex items-center gap-2 text-base font-bold text-foreground">
                <Layers className="h-4 w-4 text-primary" aria-hidden="true" />
                {t("alt.whenChooseGalx")}
              </h2>
              <ul className="mt-4 space-y-2.5 text-xs leading-relaxed text-foreground">
                {(article.when_to_choose_galx ?? []).map((point) => (
                  <li key={point} className="flex items-start gap-2">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-2xl border border-border bg-card p-6 shadow-xs">
              <h2 className="flex items-center gap-2 text-base font-bold text-foreground">
                <Info className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                {t("alt.whenChooseCompetitor", { name: competitorName })}
              </h2>
              <ul className="mt-4 space-y-2.5 text-xs leading-relaxed text-muted-foreground">
                {(article.when_to_choose_competitor ?? []).map((point) => (
                  <li key={point} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-muted-foreground" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}

        {/* Migration Guide */}
        {article.migration_steps && article.migration_steps.length > 0 && (
          <section aria-labelledby="migration-heading" className="mt-12">
            <p className="font-mono text-xs font-semibold uppercase tracking-wider text-primary">
              {t("alt.migrationEyebrow")}
            </p>
            <h2 id="migration-heading" className="mt-1 text-xl font-bold text-foreground sm:text-2xl">
              {t("alt.migrationTitle", { name: competitorName })}
            </h2>
            <ol className="mt-6 grid gap-4 md:grid-cols-3">
              {article.migration_steps.map((step) => (
                <li
                  key={step.step}
                  className="rounded-2xl border border-border bg-card p-5 shadow-xs"
                >
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-accent font-mono text-xs font-bold text-accent-foreground">
                    {step.step}
                  </span>
                  <h3 className="mt-3 text-sm font-semibold text-foreground">{step.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                    {step.detail}
                  </p>
                </li>
              ))}
            </ol>
          </section>
        )}

        {/* Deep-dive editorial body */}
        {article.html && (
          <section aria-label={article.title} className="mt-12 rounded-2xl border border-border bg-card p-6 sm:p-8">
            <article>
              <SanitizedProse html={article.html} />
            </article>
          </section>
        )}

        {/* FAQ Accordion */}
        {article.faqs && article.faqs.length > 0 && (
          <section aria-labelledby="faq-heading" className="mt-12">
            <h2 id="faq-heading" className="text-xl font-bold text-foreground sm:text-2xl">
              {t("landing.faq.title")}
            </h2>
            <div className="mt-5 divide-y divide-border rounded-2xl border border-border bg-card">
              {article.faqs.map((faq, idx) => {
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
        )}

        {/* Instant Store Handle Claim & Conversion Capture */}
        <InstantSignupCaptureBar
          className="mt-12"
          eyebrow={`SWITCH FROM ${competitorName.toUpperCase()}`}
          headline={`Ready to move from ${competitorName} to GALX?`}
          subheadline="Reserve your branded storefront URL or federated AI gateway workspace in under 60 seconds. Start on $0/mo Starter and upgrade only when volume pays for it."
          ctaLabel={article.cta_label || "Claim Free Storefront"}
          defaultArchetype={article.pillar === "inference" ? "business" : article.pillar === "publishing" ? "publisher" : "creator"}
          source="alternatives_detail"
          campaign={`vs-${article.competitor || article.slug}`}
        />

        {/* Related Comparisons & Posts */}
        {(article.related_alternatives.length > 0 || article.related_posts.length > 0) && (
          <section aria-label={t("alt.relatedTitle")} className="mt-12 border-t border-border pt-10">
            <h2 className="text-lg font-bold text-foreground">{t("alt.relatedTitle")}</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[...article.related_alternatives, ...article.related_posts].slice(0, 6).map((rel) => (
                <Link
                  key={rel.slug}
                  to={rel.canonical_path}
                  className="rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40"
                >
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-primary">
                    {rel.kind === "alternative" ? t("alt.kindComparison") : rel.category}
                  </span>
                  <div className="mt-1.5 text-sm font-semibold text-foreground line-clamp-2">
                    {rel.title}
                  </div>
                  <div className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary">
                    {t("alt.readMore")} <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}
      </main>

      <StickyConversionBar
        headline={`Switch from ${competitorName} to GALX — keep 98%–100% of direct revenue`}
        ctaLabel={article.cta_label || "Claim Free Storefront"}
        secondaryLabel="Calculate Savings"
        secondaryHref={ROUTES.toolDetail(
          article.pillar === "inference" ? "llm-token-savings-calculator" : "marketplace-fee-calculator",
        )}
        archetype={article.pillar === "inference" ? "business" : article.pillar === "publishing" ? "publisher" : "creator"}
        source="sticky_alternative"
        campaign={`vs-${article.competitor || article.slug}`}
      />

      <PublicFooter extraBottomPadding />
    </div>
  );
}
