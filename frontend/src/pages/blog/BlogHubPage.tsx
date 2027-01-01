// [LAYER: UI]
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, Clock, Rss, Search, X } from "lucide-react";
import {
  listEditorialArticles,
  type EditorialPillar,
  type EditorialSummary,
} from "@/api/editorial";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { resolveEditorialCoverImage } from "@/data/editorialImages";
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

const PILLAR_FILTERS = [
  { id: "all" as const, labelKey: "blog.allTopics" as const },
  { id: "inference" as const, labelKey: "marketing.tco.modeInference" as const },
  { id: "commerce" as const, labelKey: "marketing.tco.modeCommerce" as const },
  { id: "publishing" as const, labelKey: "alt.pillarPublishing" as const },
];

export function BlogHubPage() {
  const { t } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialPillar = (searchParams.get("pillar") as EditorialPillar | null) ?? "all";
  const initialTag = searchParams.get("tag") ?? "";
  const initialQ = searchParams.get("q") ?? "";

  const [pillar, setPillar] = useState<"all" | EditorialPillar>(
    ["inference", "commerce", "publishing"].includes(initialPillar) ? initialPillar : "all",
  );
  const [selectedTag, setSelectedTag] = useState(initialTag);
  const [sortBy, setSortBy] = useState<"newest" | "reading_time">("newest");
  const [query, setQuery] = useState(initialQ);
  const [items, setItems] = useState<EditorialSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void listEditorialArticles({ kind: "blog", limit: 50 }).then((res) => {
      if (!active) return;
      setItems(res.items);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const topTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) {
      for (const tag of item.tags) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 10)
      .map(([t]) => t);
  }, [items]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = items.filter((item) => {
      if (pillar !== "all" && item.pillar !== pillar) return false;
      if (selectedTag && !item.tags.some((t) => t.toLowerCase() === selectedTag.toLowerCase())) {
        return false;
      }
      if (!q) return true;
      const hay = `${item.title} ${item.subtitle} ${item.category} ${item.competitor_name ?? ""} ${item.tags.join(" ")}`.toLowerCase();
      return hay.includes(q);
    });
    return [...list].sort((a, b) => {
      if (sortBy === "reading_time") {
        return a.reading_time_minutes - b.reading_time_minutes || b.published_at.localeCompare(a.published_at);
      }
      return b.published_at.localeCompare(a.published_at);
    });
  }, [items, pillar, query, selectedTag, sortBy]);

  const featured = filtered[0] ?? null;
  const rest = filtered.slice(1);

  const hasActiveFilter =
    pillar !== "all" ||
    Boolean(selectedTag) ||
    Boolean(query.trim()) ||
    hasEditorialFilterQuery(searchParams.toString());

  usePageSeo(
    useMemo(
      () => ({
        title: "GALXAI Engineering & Commerce Blog — Benchmarks, Guides & Comparisons",
        description:
          "Deep-dive engineering benchmarks, JoyRide inference architecture, creator commerce TCO analyses, and HEAV3NS-PRESS publishing guides.",
        canonicalPath: "/blog",
        robots: hasActiveFilter ? NOINDEX_FOLLOW_ROBOTS : INDEX_ROBOTS,
        jsonLd: buildCollectionPageJsonLd({
          name: "GALXAI Engineering & Commerce Blog",
          description:
            "Engineering benchmarks, architecture notes, and creator commerce TCO analyses.",
          url: "https://galx.ai/blog",
          items: items.map((item) => ({
            name: item.title,
            url: `https://galx.ai${item.canonical_path}`,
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

  function handleSelectTag(tag: string) {
    const next = selectedTag === tag ? "" : tag;
    setSelectedTag(next);
    const params = new URLSearchParams(searchParams);
    if (!next) params.delete("tag");
    else params.set("tag", next);
    setSearchParams(params, { replace: true });
  }

  function handleClearAllFilters() {
    setPillar("all");
    setSelectedTag("");
    setQuery("");
    setSortBy("newest");
    setSearchParams(new URLSearchParams(), { replace: true });
  }

  const [rssFeed, atomFeed, jsonFeed] = t("marketing.footer.feeds").split("\n");

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="skip-links">
        <a href="#main-content" className="skip-link">
          {t("a11y.skipToMain")}
        </a>
      </div>

      <PublicHeader />

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        <Breadcrumbs items={[{ label: t("marketing.nav.blog") }]} className="mb-6" />

        {/* Header & Filters */}
        <section className="flex flex-col gap-6 border-b border-border pb-8">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-primary">
                {t("blog.eyebrow")}
              </p>
              <h1 className="mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                {t("blog.title")}
              </h1>
              <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
                {t("blog.subtitle")}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <a
                href="/rss.xml"
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 font-medium text-muted-foreground hover:text-foreground"
              >
                <Rss className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                {rssFeed}
              </a>
              <a
                href="/atom.xml"
                className="inline-flex items-center rounded-lg border border-border bg-card px-3 py-1.5 font-medium text-muted-foreground hover:text-foreground"
              >
                {atomFeed}
              </a>
              <a
                href="/feed.json"
                className="inline-flex items-center rounded-lg border border-border bg-card px-3 py-1.5 font-medium text-muted-foreground hover:text-foreground"
              >
                {jsonFeed}
              </a>
            </div>
          </div>

          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap gap-2" role="tablist" aria-label={t("blog.allTopics")}>
              {PILLAR_FILTERS.map((opt) => {
                const active = pillar === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleSelectPillar(opt.id)}
                    className={cn(
                      "rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      active
                        ? "border-primary bg-primary text-primary-foreground shadow-xs"
                        : "border-border bg-card text-muted-foreground hover:bg-muted/70 hover:text-foreground",
                    )}
                  >
                    {t(opt.labelKey)}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
              <div className="relative flex-1 lg:w-64">
                <Search
                  className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t("blog.searchPlaceholder")}
                  aria-label={t("blog.searchPlaceholder")}
                  className="h-10 w-full rounded-xl border border-border bg-card ps-9 pe-9 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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

              <select
                aria-label={t("blog.sortNewest")}
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as "newest" | "reading_time")}
                className="h-10 rounded-xl border border-border bg-card px-3 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="newest">{t("blog.sortNewest")}</option>
                <option value="reading_time">{t("blog.sortShortest")}</option>
              </select>

              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={handleClearAllFilters}
                  className="inline-flex h-10 items-center gap-1 rounded-xl border border-border bg-background px-3 text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("alt.resetFilters")}
                </button>
              )}
            </div>
          </div>

          {topTags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5" aria-label={t("blog.tagsLabel")}>
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground pe-1">
                {t("blog.tagsLabel")}
              </span>
              {topTags.map((tag) => {
                const active = selectedTag.toLowerCase() === tag.toLowerCase();
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => handleSelectTag(tag)}
                    className={cn(
                      "rounded-lg border px-2.5 py-1 font-mono text-[11px] transition-colors cursor-pointer",
                      active
                        ? "border-primary bg-primary/10 font-semibold text-primary"
                        : "border-border bg-card text-muted-foreground hover:text-foreground",
                    )}
                  >
                    #{tag}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Content */}
        {loading && items.length === 0 ? (
          <div className="mt-8 grid gap-6 md:grid-cols-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-56 animate-pulse rounded-2xl border border-border bg-card/60" />
            ))}
          </div>
        ) : !featured ? (
          <div className="mt-10 rounded-2xl border border-border bg-card p-10 text-center">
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
          <div className="mt-10 space-y-10">
            {/* Featured Hero Post */}
            <article className="rounded-3xl border border-primary/25 bg-card p-6 shadow-xs transition-colors hover:border-primary/50 sm:p-8">
              <Link
                to={featured.canonical_path || ROUTES.blogArticle(featured.slug)}
                className="mb-5 block overflow-hidden rounded-2xl border border-border bg-background"
              >
                <img
                  src={resolveEditorialCoverImage(featured).path}
                  alt={resolveEditorialCoverImage(featured).alt}
                  width={1376}
                  height={768}
                  fetchPriority="high"
                  decoding="async"
                  className="aspect-[21/9] w-full object-cover transition-transform duration-300 hover:scale-[1.01]"
                />
              </Link>
              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                <span className="rounded-md bg-primary/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-primary">
                  {t("blog.featuredCategory", { category: featured.category })}
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-[11px] text-muted-foreground">
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  {t("alt.minRead", { minutes: featured.reading_time_minutes })}
                </span>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {featured.published_at}
                </span>
              </div>
              <h2 className="mt-3 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                <Link
                  to={featured.canonical_path || ROUTES.blogArticle(featured.slug)}
                  className="hover:text-primary focus-visible:outline-none focus-visible:underline"
                >
                  {featured.title}
                </Link>
              </h2>
              <p className="mt-2.5 max-w-3xl text-sm leading-relaxed text-muted-foreground">
                {featured.subtitle}
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-4">
                <div className="flex flex-wrap gap-1.5">
                  {featured.tags.slice(0, 4).map((tag) => (
                    <span
                      key={tag}
                      className="rounded-md border border-border bg-background px-2 py-0.5 font-mono text-[10px] text-muted-foreground"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
                <Link
                  to={featured.canonical_path || ROUTES.blogArticle(featured.slug)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
                >
                  {t("blog.readArticle")}
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </article>

            {/* Remaining Grid */}
            {rest.length > 0 && (
              <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                {rest.map((post) => (
                  <article
                    key={post.slug}
                    className="flex flex-col justify-between rounded-2xl border border-border bg-card p-5 shadow-xs transition-all hover:border-primary/40 hover:shadow-md"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="rounded-md bg-accent px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-accent-foreground">
                          {post.category}
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono text-muted-foreground">
                          <Clock className="h-3 w-3" aria-hidden="true" />
                          {t("blog.minShort", { minutes: post.reading_time_minutes })}
                        </span>
                      </div>
                      <h3 className="mt-3 text-base font-bold leading-snug text-foreground">
                        <Link
                          to={post.canonical_path || ROUTES.blogArticle(post.slug)}
                          className="hover:text-primary focus-visible:outline-none focus-visible:underline"
                        >
                          {post.title}
                        </Link>
                      </h3>
                      <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-muted-foreground">
                        {post.subtitle}
                      </p>
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-xs">
                      <span className="font-mono text-[11px] text-muted-foreground">
                        {post.published_at}
                      </span>
                      <Link
                        to={post.canonical_path || ROUTES.blogArticle(post.slug)}
                        className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                      >
                        {t("alt.readMore")}
                        <ArrowRight className="h-3 w-3" aria-hidden="true" />
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      <PublicFooter />
    </div>
  );
}
