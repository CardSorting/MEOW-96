// [LAYER: UI]
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  ChevronDown,
  Clock,
  Link2,
  List,
  Sparkles,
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
import { useToast } from "@/components/ui/Toast";
import { resolveEditorialCoverImage } from "@/data/editorialImages";
import { useI18n } from "@/i18n/context";
import { cn } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import {
  buildBlogPostingJsonLd,
  buildFaqPageJsonLd,
  INDEX_ROBOTS,
  NOT_FOUND_SEO_META,
  usePageSeo,
} from "@/lib/seo";

export function BlogArticlePage() {
  const { t } = useI18n();
  const { slug = "" } = useParams<{ slug: string }>();
  const { toast } = useToast();
  const [article, setArticle] = useState<EditorialArticle | null>(null);
  const [allBlogs, setAllBlogs] = useState<EditorialSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeHeadingId, setActiveHeadingId] = useState<string>("");
  const [copied, setCopied] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void Promise.all([
      getEditorialArticle(slug),
      listEditorialArticles({ kind: "blog", limit: 50 }),
    ]).then(([detailRes, listRes]) => {
      if (!active) return;
      setArticle(detailRes?.item ?? null);
      setAllBlogs(listRes.items);
      if (detailRes?.item?.toc?.[0]?.id) {
        setActiveHeadingId(detailRes.item.toc[0].id);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [slug]);

  const { prevArticle, nextArticle } = useMemo(() => {
    if (!article || allBlogs.length === 0) return { prevArticle: null, nextArticle: null };
    const idx = allBlogs.findIndex((b) => b.slug === article.slug);
    if (idx === -1) return { prevArticle: null, nextArticle: null };
    return {
      prevArticle: idx > 0 ? allBlogs[idx - 1] : null,
      nextArticle: idx < allBlogs.length - 1 ? allBlogs[idx + 1] : null,
    };
  }, [allBlogs, article]);

  useEffect(() => {
    if (!article?.toc?.length || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (visible?.target.id) {
          setActiveHeadingId(visible.target.id);
        }
      },
      { rootMargin: "-90px 0px -65% 0px", threshold: [0.1, 0.5] },
    );
    for (const entry of article.toc) {
      const el = document.getElementById(entry.id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [article]);

  usePageSeo(
    useMemo(() => {
      if (!loading && !article) {
        return NOT_FOUND_SEO_META;
      }
      if (!article) return null;
      const canonicalPath = article.canonical_path || `/blog/${encodeURIComponent(article.slug)}`;
      const canonicalUrl = `https://galx.ai${canonicalPath}`;
      const cover = resolveEditorialCoverImage(article);
      const nodes: Record<string, unknown>[] = [
        buildBlogPostingJsonLd({
          title: article.title,
          description: article.meta_description,
          url: canonicalUrl,
          image: cover.url,
          author: article.author,
          publishedAt: article.published_at,
          updatedAt: article.updated_at,
          section: article.category,
          keywords: article.tags,
        }),
      ];
      const faqLd = buildFaqPageJsonLd(article.faqs);
      if (faqLd) nodes.push(faqLd);

      return {
        title: `${article.title} | GALXAI Blog`,
        description: article.meta_description,
        canonicalPath,
        robots: INDEX_ROBOTS,
        ogType: "article" as const,
        image: cover.path,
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
    }, [article, loading]),
  );

  async function handleCopyLink() {
    if (typeof window === "undefined") return;
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      toast({ title: t("blog.linkCopied"), kind: "success" });
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({ title: t("blog.linkCopyError"), kind: "error" });
    }
  }

  const [ctaEyebrow, ctaTitle, ctaDesc, exploreGalxLabel] = t("blog.cta").split("\n");
  const [h2hLabel, h2hDesc, viewCompLabel] = t("blog.headToHead").split("\n");

  if (loading && !article) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <PublicHeader showProgress />
        <main className="mx-auto max-w-5xl px-4 py-14 sm:px-6">
          <div className="h-8 w-52 animate-pulse rounded-lg bg-card" />
          <div className="mt-6 h-64 animate-pulse rounded-2xl border border-border bg-card" />
        </main>
        <PublicFooter />
      </div>
    );
  }

  if (!article) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <PublicHeader showProgress={false} />
        <main className="mx-auto max-w-3xl px-4 py-20 text-center sm:px-6">
          <h1 className="text-2xl font-bold text-foreground">{t("blog.notFoundTitle")}</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {t("marketing.notFoundFor", { slug })}
          </p>
          <Link
            to={ROUTES.blog}
            className="mt-6 inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            {t("blog.backToBlog")}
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

      <PublicHeader showProgress />

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        <Breadcrumbs
          items={[
            { label: t("marketing.nav.blog"), to: ROUTES.blog },
            { label: article.title },
          ]}
          className="mb-6"
        />

        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_270px]">
          {/* Article Column */}
          <article className="min-w-0">
            <header className="border-b border-border pb-6">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-md bg-accent px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-accent-foreground">
                  {article.category}
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-[11px] text-muted-foreground">
                  <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("alt.minRead", { minutes: article.reading_time_minutes })}
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-[11px] text-muted-foreground">
                  <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                  {article.published_at}
                </span>
              </div>

              <h1 className="mt-3 text-2xl font-bold tracking-tight text-foreground sm:text-4xl">
                {article.title}
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
                {article.subtitle}
              </p>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-muted-foreground">
                  {t("blog.byline", { author: article.author, date: article.updated_at })}
                </div>
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                      {t("common.copied")}
                    </>
                  ) : (
                    <>
                      <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {t("blog.copyLink")}
                    </>
                  )}
                </button>
              </div>
            </header>

            <figure className="mt-6 overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
              <img
                src={resolveEditorialCoverImage(article).path}
                alt={resolveEditorialCoverImage(article).alt}
                width={1376}
                height={768}
                fetchPriority="high"
                decoding="async"
                className="aspect-video w-full object-cover"
              />
            </figure>

            {/* Mobile TOC */}
            {article.toc.length > 0 && (
              <details className="mt-6 rounded-2xl border border-border bg-card p-4 lg:hidden">
                <summary className="flex cursor-pointer items-center justify-between text-xs font-semibold uppercase tracking-wider text-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <List className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    {t("store.ebooks.tocTitle")}
                  </span>
                  <ChevronDown className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                </summary>
                <nav aria-label={t("store.ebooks.tocTitle")} className="mt-3 space-y-1.5 border-t border-border pt-3">
                  {article.toc.map((entry) => (
                    <a
                      key={entry.id}
                      href={`#${entry.id}`}
                      className={cn(
                        "block rounded-md px-2 py-1 text-xs text-muted-foreground hover:text-foreground",
                        entry.level === 3 && "ps-5",
                      )}
                    >
                      {entry.text}
                    </a>
                  ))}
                </nav>
              </details>
            )}

            {/* TL;DR Summary */}
            {article.verdict_tldr && (
              <div className="mt-6 rounded-2xl border border-primary/25 bg-accent/35 p-4 sm:p-5">
                <div className="flex items-start gap-2.5">
                  <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  <div>
                    <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-primary">
                      {t("blog.keyTakeaway")}
                    </div>
                    <p data-aeo-tldr="true" className="mt-1 text-xs leading-relaxed text-foreground sm:text-sm">
                      {article.verdict_tldr}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Rendered HTML Body */}
            <SanitizedProse html={article.html} className="mt-8" />

            {/* Clickable Tag Chips */}
            {article.tags.length > 0 && (
              <div className="mt-8 flex flex-wrap items-center gap-2 border-t border-border pt-6">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {t("blog.topicsLabel")}
                </span>
                {article.tags.map((tag) => (
                  <Link
                    key={tag}
                    to={`${ROUTES.blog}?tag=${encodeURIComponent(tag)}`}
                    className="rounded-lg border border-border bg-card px-2.5 py-1 font-mono text-[11px] text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                  >
                    #{tag}
                  </Link>
                ))}
              </div>
            )}

            {/* Optional FAQ */}
            {article.faqs && article.faqs.length > 0 && (
              <section aria-labelledby="article-faq-heading" className="mt-10 border-t border-border pt-8">
                <h2 id="article-faq-heading" className="text-xl font-bold text-foreground">
                  {t("landing.faq.title")}
                </h2>
                <div className="mt-4 divide-y divide-border rounded-2xl border border-border bg-card">
                  {article.faqs.map((faq, idx) => {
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
            )}

            {/* Instant Store Handle Claim & Conversion Capture */}
            <InstantSignupCaptureBar
              className="mt-10"
              eyebrow="TURN THIS PLAYBOOK INTO REVENUE"
              headline="Claim your GALX storefront or AI gateway free"
              subheadline="Launch in 60 seconds with direct Stripe Connect payouts, 0%–2% direct fees, built-in SEO/GEO (llms.txt), and 19 storefront languages."
              ctaLabel={article.cta_label || exploreGalxLabel}
              defaultArchetype={article.pillar === "inference" ? "business" : article.pillar === "publishing" ? "publisher" : "creator"}
              source="blog_article"
              campaign={article.slug}
            />

            {/* Inline CTA */}
            <section className="mt-10 rounded-2xl border border-primary/25 bg-card p-6 shadow-xs">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-primary">
                    {ctaEyebrow}
                  </div>
                  <h2 className="mt-1 text-base font-bold text-foreground">
                    {ctaTitle}
                  </h2>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {ctaDesc}
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  <Link
                    to={article.cta_href || ROUTES.alternatives}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-xs hover:opacity-90"
                  >
                    {article.cta_label || exploreGalxLabel}
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </section>

            {/* Previous / Next Article Navigation */}
            {(prevArticle || nextArticle) && (
              <nav
                aria-label={t("blog.continueReading")}
                className="mt-10 grid gap-4 border-t border-border pt-8 sm:grid-cols-2"
              >
                {prevArticle ? (
                  <Link
                    to={prevArticle.canonical_path || ROUTES.blogArticle(prevArticle.slug)}
                    className="rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40"
                  >
                    <div className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                      <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                      {t("common.previous")}
                    </div>
                    <div className="mt-1 text-sm font-semibold text-foreground line-clamp-2">
                      {prevArticle.title}
                    </div>
                  </Link>
                ) : (
                  <div />
                )}
                {nextArticle && (
                  <Link
                    to={nextArticle.canonical_path || ROUTES.blogArticle(nextArticle.slug)}
                    className="rounded-xl border border-border bg-card p-4 text-end transition-colors hover:border-primary/40"
                  >
                    <div className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                      {t("common.next")}
                      <ArrowRight className="h-3 w-3" aria-hidden="true" />
                    </div>
                    <div className="mt-1 text-sm font-semibold text-foreground line-clamp-2">
                      {nextArticle.title}
                    </div>
                  </Link>
                )}
              </nav>
            )}

            {/* Related Content */}
            {(article.related_alternatives.length > 0 || article.related_posts.length > 0) && (
              <section aria-label={t("blog.continueReading")} className="mt-12 border-t border-border pt-8">
                <h2 className="text-lg font-bold text-foreground">{t("blog.continueReading")}</h2>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  {[...article.related_alternatives, ...article.related_posts].slice(0, 4).map((rel) => (
                    <Link
                      key={rel.slug}
                      to={rel.canonical_path}
                      className="rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40"
                    >
                      <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-primary">
                        {rel.kind === "alternative" ? t("alt.kindComparison") : rel.category}
                      </span>
                      <div className="mt-1 text-sm font-semibold text-foreground line-clamp-2">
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
          </article>

          {/* Sticky Desktop TOC Sidebar */}
          <aside aria-label={t("blog.onThisPage")} className="hidden lg:block">
            <div className="sticky top-24 space-y-5">
              {article.toc.length > 0 && (
                <div className="rounded-2xl border border-border bg-card p-4 shadow-xs">
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {t("blog.onThisPage")}
                  </div>
                  <nav aria-label={t("store.ebooks.tocTitle")} className="mt-3 space-y-1">
                    {article.toc.map((entry) => {
                      const active = activeHeadingId === entry.id;
                      return (
                        <a
                          key={entry.id}
                          href={`#${entry.id}`}
                          className={cn(
                            "block rounded-lg px-2.5 py-1.5 text-xs transition-colors",
                            entry.level === 3 && "ps-5",
                            active
                              ? "bg-accent font-semibold text-accent-foreground"
                              : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                          )}
                        >
                          {entry.text}
                        </a>
                      );
                    })}
                  </nav>
                </div>
              )}

              {article.competitor && (
                <div className="rounded-2xl border border-primary/20 bg-card p-4 shadow-xs">
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-primary">
                    {h2hLabel}
                  </div>
                  <p className="mt-1 text-xs font-semibold text-foreground">
                    {t("alt.vsTitle", { name: article.competitor_name || article.competitor })}
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                    {h2hDesc}
                  </p>
                  <Link
                    to={ROUTES.alternativeDetail(article.competitor)}
                    className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90"
                  >
                    {viewCompLabel}
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              )}
            </div>
          </aside>
        </div>
      </main>

      <StickyConversionBar
        headline="Launch your owned storefront or Rust AI gateway free on GALX"
        ctaLabel={article.cta_label || exploreGalxLabel}
        secondaryLabel="Free Calculators"
        secondaryHref={ROUTES.tools}
        archetype={article.pillar === "inference" ? "business" : article.pillar === "publishing" ? "publisher" : "creator"}
        source="sticky_blog"
        campaign={article.slug}
      />

      <PublicFooter extraBottomPadding />
    </div>
  );
}
