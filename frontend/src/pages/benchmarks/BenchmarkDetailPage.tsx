// [LAYER: UI]
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowRight,
  BarChart3,
  Check,
  ChevronDown,
  Copy,
  FileJson,
  Scale,
  Sparkles,
} from "lucide-react";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { InstantSignupCaptureBar } from "@/components/marketing/InstantSignupCaptureBar";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { StickyConversionBar } from "@/components/marketing/StickyConversionBar";
import {
  formatBenchmarkMarkdownTable,
  getPseoBenchmark,
  PSEO_BENCHMARKS,
} from "@/data/pseoBenchmarks";
import { cn } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import {
  buildFaqPageJsonLd,
  INDEX_ROBOTS,
  NOT_FOUND_SEO_META,
  usePageSeo,
} from "@/lib/seo";

export function BenchmarkDetailPage() {
  const { slug = "" } = useParams<{ slug: string }>();
  const study = useMemo(() => getPseoBenchmark(slug), [slug]);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [copied, setCopied] = useState(false);

  usePageSeo(
    useMemo(() => {
      if (!study) return NOT_FOUND_SEO_META;
      const canonicalPath = `/benchmarks/${encodeURIComponent(study.slug)}`;
      const canonicalUrl = `https://galx.ai${canonicalPath}`;
      const nodes: Record<string, unknown>[] = [
        {
          "@type": "Dataset",
          name: study.name,
          description: study.metaDescription,
          url: canonicalUrl,
          datePublished: study.publishedAt,
          dateModified: study.updatedAt,
          license: "https://creativecommons.org/licenses/by/4.0/",
          isAccessibleForFree: true,
          creator: {
            "@type": "Organization",
            name: "GALX",
            url: "https://galx.ai/",
          },
          distribution: [
            {
              "@type": "DataDownload",
              encodingFormat: "application/json",
              contentUrl: "https://galx.ai/benchmarks.json",
            },
          ],
          keywords: study.keywords,
        },
        {
          "@type": "TechArticle",
          headline: study.h1,
          description: study.metaDescription,
          url: canonicalUrl,
          datePublished: study.publishedAt,
          dateModified: study.updatedAt,
          author: { "@type": "Organization", name: "GALX" },
          publisher: { "@type": "Organization", name: "GALX" },
          speakable: {
            "@type": "SpeakableSpecification",
            cssSelector: ["h1", "[data-aeo-tldr]"],
          },
        },
      ];
      const faqLd = buildFaqPageJsonLd(study.faqs);
      if (faqLd) nodes.push(faqLd);

      return {
        title: study.title,
        description: study.metaDescription,
        canonicalPath,
        robots: INDEX_ROBOTS,
        ogType: "article" as const,
        keywords: study.keywords,
        jsonLd: nodes,
      };
    }, [study]),
  );

  if (!study) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <PublicHeader />
        <main className="mx-auto max-w-3xl px-4 py-20 text-center sm:px-6">
          <h1 className="text-2xl font-bold text-foreground">Benchmark Not Found</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            We couldn&apos;t find a 2026 benchmark dataset matching &ldquo;{slug}&rdquo;.
          </p>
          <Link
            to={ROUTES.benchmarks}
            className="mt-6 inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground"
          >
            Browse All 2026 Benchmarks
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </main>
        <PublicFooter />
      </div>
    );
  }

  async function handleCopyCitation() {
    if (!study) return;
    const md = formatBenchmarkMarkdownTable(study);
    try {
      await navigator.clipboard.writeText(md);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch {
      // Clipboard unavailable in restricted context
    }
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
            { label: "Benchmarks", to: ROUTES.benchmarks },
            { label: study.name },
          ]}
          className="mb-6"
        />

        <section className="rounded-3xl border border-border bg-card p-6 shadow-xs sm:p-10">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-md bg-accent px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-accent-foreground">
              <BarChart3 className="h-3 w-3" aria-hidden="true" />
              {study.badge}
            </span>
            <span className="font-mono text-[11px] text-muted-foreground">
              Published {study.publishedAt} · Updated {study.updatedAt} · CC-BY-4.0
            </span>
          </div>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-foreground sm:text-4xl">
            {study.h1}
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            {study.subtitle}
          </p>
          <div className="mt-5 rounded-2xl border border-primary/25 bg-accent/35 p-4">
            <div className="flex items-start gap-2.5">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <p data-aeo-tldr="true" className="text-xs leading-relaxed text-foreground sm:text-sm">
                {study.verdictTldr}
              </p>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleCopyCitation}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-background px-4 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                  Markdown Citation Table Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  Copy Markdown Citation Table
                </>
              )}
            </button>
            <a
              href="/benchmarks.json"
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-background px-4 font-mono text-xs font-medium text-foreground hover:bg-muted"
            >
              <FileJson className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              JSON Dataset
            </a>
            <Link
              to={ROUTES.toolDetail(study.relatedToolSlug)}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90"
            >
              Model Your Own Numbers
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </section>

        {/* Primary Benchmark Table */}
        <section aria-labelledby="benchmark-table-heading" className="mt-10">
          <h2 id="benchmark-table-heading" className="text-xl font-bold text-foreground sm:text-2xl">
            Primary 2026 Benchmark Dataset
          </h2>
          <div className="mt-4 overflow-x-auto rounded-2xl border border-border bg-card shadow-xs">
            <table className="w-full min-w-[600px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  {study.tableHeaders.map((h) => (
                    <th key={h} className="px-4 py-3 font-semibold text-foreground">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {study.tableRows.map((row) => (
                  <tr key={row.entity} className={row.highlight ? "bg-primary/5 font-semibold" : ""}>
                    <td className="px-4 py-3 text-foreground">{row.entity}</td>
                    {row.cells.map((cell, i) => (
                      <td key={`${row.entity}-${i}`} className="px-4 py-3 font-mono text-foreground">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Key Findings & Methodology */}
        <section className="mt-10 grid gap-6 md:grid-cols-2">
          <div className="rounded-2xl border border-primary/25 bg-card p-6 shadow-xs">
            <h2 className="text-base font-bold text-foreground">Key Takeaways</h2>
            <ul className="mt-4 space-y-2.5 text-xs leading-relaxed text-foreground">
              {study.keyFindings.map((finding) => (
                <li key={finding} className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                  <span>{finding}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-border bg-card p-6 shadow-xs">
            <h2 className="inline-flex items-center gap-1.5 text-base font-bold text-foreground">
              <Scale className="h-4 w-4 text-primary" aria-hidden="true" />
              Methodology &amp; Honest Caveats
            </h2>
            <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
              <strong className="text-foreground">Methodology: </strong>
              {study.methodology}
            </p>
            <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
              <strong className="text-foreground">When competitors fit better: </strong>
              {study.honestCaveats}
            </p>
          </div>
        </section>

        <InstantSignupCaptureBar
          className="mt-10"
          eyebrow="CAPTURE THE BENCHMARK ADVANTAGE"
          headline="Put 0%–2% direct fees & 0% BYOK routing to work today"
          subheadline="Launch free on Starter ($0/mo) with direct Stripe Connect payouts, playable browser micro-apps, and native SEO/llms.txt."
          ctaLabel="Start Free on GALX"
          defaultArchetype={study.defaultArchetype}
          defaultTheme={study.defaultTheme}
          source="benchmark_detail_capture"
          campaign={study.slug}
        />

        {/* FAQ (100% DOM parity) */}
        <section aria-labelledby="bench-faq-heading" className="mt-12">
          <h2 id="bench-faq-heading" className="text-xl font-bold text-foreground sm:text-2xl">
            Dataset FAQ
          </h2>
          <div className="mt-5 divide-y divide-border rounded-2xl border border-border bg-card">
            {study.faqs.map((faq, idx) => {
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
        <section aria-label="Related benchmarks and comparisons" className="mt-12 border-t border-border pt-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-foreground">Explore other 2026 benchmark datasets</h2>
            <div className="flex flex-wrap gap-2">
              {study.relatedAlternativeSlugs.map((alt) => (
                <Link
                  key={alt}
                  to={ROUTES.alternativeDetail(alt)}
                  className="rounded-lg border border-border bg-card px-2.5 py-1 font-mono text-[11px] text-foreground hover:border-primary/40"
                >
                  GALX vs {alt}
                </Link>
              ))}
            </div>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {PSEO_BENCHMARKS.filter((b) => b.slug !== study.slug).map((other) => (
              <Link
                key={other.slug}
                to={ROUTES.benchmarkDetail(other.slug)}
                className="rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40"
              >
                <span className="font-mono text-[10px] font-semibold uppercase text-primary">
                  {other.badge}
                </span>
                <div className="mt-1 text-sm font-semibold text-foreground">{other.name}</div>
                <div className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary">
                  View dataset <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </div>
              </Link>
            ))}
          </div>
        </section>
      </main>

      <StickyConversionBar
        headline="Keep 98%–100% of direct sales with $0/mo Starter"
        ctaLabel="Start Free on GALX"
        secondaryLabel="Open Calculator"
        secondaryHref={ROUTES.toolDetail(study.relatedToolSlug)}
        archetype={study.defaultArchetype}
        theme={study.defaultTheme}
        source="sticky_benchmark"
        campaign={study.slug}
      />

      <PublicFooter extraBottomPadding />
    </div>
  );
}
