// [LAYER: UI]
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, BookOpen, CheckCircle2, Search, ShoppingBag, Sparkles, X } from "lucide-react";
import {
  listEditorialArticles,
  type EditorialPillar,
  type EditorialSummary,
} from "@/api/editorial";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { TcoSavingsCalculator } from "@/components/marketing/TcoSavingsCalculator";
import { useI18n } from "@/i18n/context";
import { cn } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import {
  buildCollectionPageJsonLd,
  hasEditorialFilterQuery,
  INDEX_ROBOTS,
  NOINDEX_FOLLOW_ROBOTS,
  usePageSeo,
} from "@/lib/seo";

const PILLAR_OPTIONS = [
  { id: "all" as const, labelKey: "marketing.footer.allAlternatives" as const, icon: Sparkles },
  { id: "commerce" as const, labelKey: "marketing.tco.modeCommerce" as const, icon: ShoppingBag },
  { id: "publishing" as const, labelKey: "alt.pillarPublishing" as const, icon: BookOpen },
];

export function AlternativesHubPage() {
  const { t } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialPillar = (searchParams.get("pillar") as EditorialPillar | null) ?? "all";
  const initialQ = searchParams.get("q") ?? "";

  const [pillar, setPillar] = useState<"all" | EditorialPillar>(
    ["commerce", "publishing"].includes(initialPillar) ? initialPillar : "all",
  );
  const [query, setQuery] = useState(initialQ);
  const [items, setItems] = useState<EditorialSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void listEditorialArticles({ kind: "alternative", limit: 50 }).then((res) => {
      if (!active) return;
      setItems(res.items);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (item.pillar === "inference") return false;
      if (pillar !== "all" && item.pillar !== pillar) return false;
      if (!q) return true;
      const hay = `${item.title} ${item.subtitle} ${item.competitor_name ?? ""} ${item.verdict_tldr} ${item.tags.join(" ")}`.toLowerCase();
      return hay.includes(q);
    });
  }, [items, pillar, query]);

  const hasActiveFilter =
    pillar !== "all" ||
    Boolean(query.trim()) ||
    hasEditorialFilterQuery(searchParams.toString());

  usePageSeo(
    useMemo(
      () => ({
        title: "MEOW96 Alternatives & Comparisons — Creator Commerce & Publishing",
        description:
          "Compare MEOW96 head-to-head against Shopify, Etsy, Gumroad, Bandcamp, TCGplayer, Itch.io, Patreon, Substack, and WordPress.",
        canonicalPath: "/alternatives",
        robots: hasActiveFilter ? NOINDEX_FOLLOW_ROBOTS : INDEX_ROBOTS,
        jsonLd: buildCollectionPageJsonLd({
          name: "MEOW96 Alternatives & Comparisons",
          description:
            "Head-to-head comparisons across creator commerce and zero-plugin publishing.",
          url: "https://meow96.shop/alternatives",
          items: items
            .filter((item) => item.pillar !== "inference")
            .map((item) => ({
              name: item.title,
              url: `https://meow96.shop${item.canonical_path}`,
            })),
        }),
      }),
      [hasActiveFilter, items],
    ),
  );

  function handleSelectPillar(next: "all" | EditorialPillar) {
    setPillar(next);
    const params = new URLSearchParams(searchParams);
    if (next === "all") params.delete("pillar");
    else params.set("pillar", next);
    setSearchParams(params, { replace: true });
  }

  const [blogCtaEyebrow, blogCtaTitle, blogCtaDesc, browseArticlesLabel] =
    t("alt.blogCta").split("\n");

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="skip-links">
        <a href="#main-content" className="skip-link">
          {t("a11y.skipToMain")}
        </a>
      </div>

      <PublicHeader />

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        <Breadcrumbs items={[{ label: t("marketing.nav.alternatives") }]} className="mb-6" />

        {/* Hero */}
        <section className="rounded-3xl border border-border bg-card p-6 shadow-xs sm:p-10">
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-primary">
            {t("alt.eyebrow")}
          </p>
          <h1 className="mt-2 max-w-3xl text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            {t("alt.title")}
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            {t("alt.subtitle")}
          </p>

          {/* Controls */}
          <div className="mt-7 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap gap-2" role="tablist" aria-label={t("marketing.nav.alternatives")}>
              {PILLAR_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = pillar === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleSelectPillar(opt.id)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      active
                        ? "border-primary bg-primary text-primary-foreground shadow-xs"
                        : "border-border bg-background text-muted-foreground hover:bg-muted/70 hover:text-foreground",
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t(opt.labelKey)}</span>
                  </button>
                );
              })}
            </div>

            <div className="relative w-full lg:w-72">
              <Search
                className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("alt.searchPlaceholder")}
                aria-label={t("alt.searchPlaceholder")}
                className="h-10 w-full rounded-xl border border-border bg-background ps-9 pe-9 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              {query && (
                <button
                  type="button"
                  aria-label={t("store.kb.clearSearch")}
                  onClick={() => setQuery("")}
                  className="absolute end-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Grid */}
        <section aria-label={t("marketing.nav.alternatives")} className="mt-10">
          {loading && items.length === 0 ? (
            <div className="grid gap-5 md:grid-cols-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-56 animate-pulse rounded-2xl border border-border bg-card/60" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="rounded-2xl border border-border bg-card p-10 text-center">
              <p className="text-sm font-medium text-foreground">
                {t("marketing.search.noMatches", { query })}
              </p>
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  handleSelectPillar("all");
                }}
                className="mt-3 inline-flex items-center rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
              >
                {t("alt.resetFilters")}
              </button>
            </div>
          ) : (
            <div className="grid gap-5 md:grid-cols-2">
              {filtered.map((item) => (
                <article
                  key={item.slug}
                  className="group flex flex-col justify-between rounded-2xl border border-border bg-card p-6 shadow-xs transition-all hover:border-primary/40 hover:shadow-md"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center rounded-md bg-accent px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-accent-foreground">
                        {item.category}
                      </span>
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {t("alt.minRead", { minutes: item.reading_time_minutes })}
                      </span>
                    </div>

                    <h2 className="mt-3 text-lg font-bold tracking-tight text-foreground group-hover:text-primary">
                      <Link
                        to={item.canonical_path || ROUTES.alternativeDetail(item.slug)}
                        className="focus-visible:outline-none focus-visible:underline"
                      >
                        {t("alt.vsTitle", { name: item.competitor_name || item.slug })}
                      </Link>
                    </h2>
                    <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                      {item.subtitle}
                    </p>

                    <div className="mt-4 rounded-xl border border-border/80 bg-background-lighter p-3">
                      <div className="flex items-start gap-2 text-xs text-foreground">
                        <CheckCircle2
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success"
                          aria-hidden="true"
                        />
                        <span className="line-clamp-3 leading-relaxed">{item.verdict_tldr}</span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-border pt-4">
                    <Link
                      to={item.canonical_path || ROUTES.alternativeDetail(item.slug)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
                    >
                      {t("alt.readFull")}
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                    <Link
                      to={item.cta_href}
                      className="rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-medium text-foreground hover:bg-muted"
                    >
                      {item.cta_label}
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Interactive TCO & Savings Calculator */}
        <div className="mt-14">
          <TcoSavingsCalculator defaultMode="commerce" />
        </div>

        {/* Cross-link to Blog */}
        <section className="mt-14 rounded-2xl border border-primary/20 bg-accent/40 p-6 sm:p-8">
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-primary">
                {blogCtaEyebrow}
              </p>
              <h2 className="mt-1 text-lg font-bold text-foreground">
                {blogCtaTitle}
              </h2>
              <p className="mt-1 text-xs text-muted-foreground">
                {blogCtaDesc}
              </p>
            </div>
            <Link
              to={ROUTES.blog}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground shadow-xs hover:opacity-90"
            >
              {browseArticlesLabel}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
