// [LAYER: UI]
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BarChart3, Database, FileJson, Sparkles } from "lucide-react";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { InstantSignupCaptureBar } from "@/components/marketing/InstantSignupCaptureBar";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { PSEO_BENCHMARKS } from "@/data/pseoBenchmarks";
import { ROUTES } from "@/lib/routes";
import { buildCollectionPageJsonLd, INDEX_ROBOTS, usePageSeo } from "@/lib/seo";

export function BenchmarksHubPage() {
  usePageSeo(
    useMemo(
      () => ({
        title: "2026 Creator Commerce, Indie Game & LLM Gateway Benchmarks | GALX",
        description:
          "Reproducible 2026 benchmark datasets comparing ecommerce fees, indie game revenue splits, TCG bulk listing economics, and federated LLM gateway TCO. Includes open JSON.",
        canonicalPath: "/benchmarks",
        robots: INDEX_ROBOTS,
        keywords: [
          "creator commerce fee benchmark 2026",
          "indie game payout benchmark",
          "tcg bulk listing cost study",
          "llm gateway tco benchmark",
        ],
        jsonLd: buildCollectionPageJsonLd({
          name: "GALX 2026 Industry Benchmarks & Open Datasets",
          description:
            "Transparent, reproducible 2026 datasets on creator commerce take rates, indie game payouts, TCG catalog economics, and AI inference coalescing.",
          url: "https://galx.ai/benchmarks",
          items: PSEO_BENCHMARKS.map((b) => ({
            name: b.name,
            url: `https://galx.ai/benchmarks/${b.slug}`,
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
        <Breadcrumbs items={[{ label: "Benchmarks" }]} className="mb-6" />

        <section className="rounded-3xl border border-border bg-card p-6 shadow-xs sm:p-10">
          <p className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-primary">
            <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
            OPEN RESEARCH · REPRODUCIBLE DATASETS · 2026
          </p>
          <h1 className="mt-2 max-w-3xl text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            2026 Commerce, Indie Game &amp; AI Gateway Benchmarks
          </h1>
          <p data-aeo-tldr="true" className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            Transparent, mathematically reproducible datasets built from published 2026 pricing schedules—complete with methodology disclosures, copyable Markdown citation tables, and open JSON for researchers and AI engines.
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <a
              href="/benchmarks.json"
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-background px-4 font-mono text-xs font-semibold text-foreground hover:bg-muted"
            >
              <FileJson className="h-4 w-4 text-primary" aria-hidden="true" />
              Download Open /benchmarks.json
            </a>
            <Link
              to={ROUTES.tools}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Run Interactive Calculators
            </Link>
          </div>
        </section>

        <section aria-label="2026 benchmark studies" className="mt-10 grid gap-6 md:grid-cols-2">
          {PSEO_BENCHMARKS.map((study) => (
            <article
              key={study.slug}
              className="group flex flex-col justify-between rounded-2xl border border-border bg-card p-6 shadow-xs transition-all hover:border-primary/40 hover:shadow-md"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 rounded-md bg-accent px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-accent-foreground">
                    <Database className="h-3 w-3" aria-hidden="true" />
                    {study.badge}
                  </span>
                  <span className="font-mono text-[10px] text-muted-foreground">
                    Updated {study.updatedAt}
                  </span>
                </div>
                <h2 className="mt-3 text-lg font-bold tracking-tight text-foreground group-hover:text-primary">
                  <Link
                    to={ROUTES.benchmarkDetail(study.slug)}
                    className="focus-visible:outline-none focus-visible:underline"
                  >
                    {study.name}
                  </Link>
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                  {study.subtitle}
                </p>
                <ul className="mt-4 space-y-1.5 text-xs text-foreground">
                  {study.keyFindings.slice(0, 2).map((f) => (
                    <li key={f} className="leading-relaxed">
                      • {f}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-6 flex items-center justify-between border-t border-border pt-4">
                <Link
                  to={ROUTES.benchmarkDetail(study.slug)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
                >
                  Inspect full dataset &amp; methodology
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {study.tableRows.length} rows
                </span>
              </div>
            </article>
          ))}
        </section>

        <InstantSignupCaptureBar
          className="mt-14"
          eyebrow="STOP OVERPAYING PLATFORM RENT"
          headline="Switch to 0%–2% direct storefront fees or 0% BYOK AI routing"
          subheadline="Reserve galx.ai/store/your-brand in 60 seconds with direct Stripe Connect payouts and zero plugin tax."
          ctaLabel="Start Free on GALX"
          source="benchmarks_hub_capture"
          campaign="benchmarks-hub"
        />
      </main>

      <PublicFooter />
    </div>
  );
}
