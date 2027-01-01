// [LAYER: UI]
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  Gamepad2,
  MapPin,
  Search,
  ShoppingBag,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { InstantSignupCaptureBar } from "@/components/marketing/InstantSignupCaptureBar";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { PSEO_SOLUTIONS, type SolutionCategory } from "@/data/pseoSolutions";
import { cn } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import {
  buildCollectionPageJsonLd,
  hasEditorialFilterQuery,
  INDEX_ROBOTS,
  NOINDEX_FOLLOW_ROBOTS,
  usePageSeo,
} from "@/lib/seo";

const CATEGORY_TABS: Array<{
  id: "all" | SolutionCategory;
  label: string;
  icon: typeof Sparkles;
}> = [
  { id: "all", label: "All Solutions", icon: Sparkles },
  { id: "commerce", label: "Commerce & Retail", icon: ShoppingBag },
  { id: "creators", label: "Creators & Media", icon: Users },
  { id: "gaming-apps", label: "Games & Micro-Apps", icon: Gamepad2 },
  { id: "local", label: "Local Commerce", icon: MapPin },
  { id: "ai-infra", label: "AI Gateway", icon: Cpu },
];

export function SolutionsHubPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialCat = (searchParams.get("category") as SolutionCategory | null) ?? "all";
  const initialQ = searchParams.get("q") ?? "";

  const [category, setCategory] = useState<"all" | SolutionCategory>(
    CATEGORY_TABS.some((c) => c.id === initialCat) ? initialCat : "all",
  );
  const [query, setQuery] = useState(initialQ);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return PSEO_SOLUTIONS.filter((sol) => {
      if (category !== "all" && sol.category !== category) return false;
      if (!q) return true;
      const hay = `${sol.title} ${sol.h1} ${sol.subtitle} ${sol.categoryLabel} ${sol.incumbentName} ${sol.keywords.join(" ")}`.toLowerCase();
      return hay.includes(q);
    });
  }, [category, query]);

  const hasActiveFilter =
    category !== "all" || Boolean(query.trim()) || hasEditorialFilterQuery(searchParams.toString());

  usePageSeo(
    useMemo(
      () => ({
        title: "GALX Solutions by Industry — Storefronts, Games, Local Commerce & AI",
        description:
          "Explore how TCG card shops, indie game devs, musicians, authors, bakeries, creators, and AI engineering teams save thousands per year on GALX.",
        canonicalPath: "/solutions",
        robots: hasActiveFilter ? NOINDEX_FOLLOW_ROBOTS : INDEX_ROBOTS,
        keywords: [
          "GALX solutions",
          "TCG storefront",
          "sell browser games",
          "direct to fan music store",
          "local pickup storefront",
          "federated AI gateway",
        ],
        jsonLd: buildCollectionPageJsonLd({
          name: "GALX Solutions by Industry & Use Case",
          description:
            "Purpose-built storefront, playable micro-app, local delivery, and AI inference workflows on GALX.",
          url: "https://galx.ai/solutions",
          items: PSEO_SOLUTIONS.map((sol) => ({
            name: sol.title,
            url: `https://galx.ai/solutions/${sol.slug}`,
          })),
        }),
      }),
      [hasActiveFilter],
    ),
  );

  function selectCategory(next: "all" | SolutionCategory) {
    setCategory(next);
    const params = new URLSearchParams(searchParams);
    if (next === "all") params.delete("category");
    else params.set("category", next);
    setSearchParams(params, { replace: true });
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="skip-links">
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
      </div>

      <PublicHeader />

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        <Breadcrumbs items={[{ label: "Solutions" }]} className="mb-6" />

        <section className="rounded-3xl border border-border bg-card p-6 shadow-xs sm:p-10">
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-primary">
            SOLUTIONS BY INDUSTRY &amp; USE CASE
          </p>
          <h1 className="mt-2 max-w-3xl text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            Built for how you actually sell, ship, stream, play &amp; scale
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            Every GALX vertical pairs a 0%–2% direct storefront, instant Stripe Connect payouts, and
            built-in SEO/GEO (<code className="font-mono text-xs">llms.txt</code>) with specialized
            workflows—from bulk TCG photo-to-listing and playable WASM games to local delivery routes
            and Rust LLM inference.
          </p>

          <div className="mt-7 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap gap-2" role="tablist" aria-label="Solution categories">
              {CATEGORY_TABS.map((tab) => {
                const Icon = tab.icon;
                const active = category === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => selectCategory(tab.id)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      active
                        ? "border-primary bg-primary text-primary-foreground shadow-xs"
                        : "border-border bg-background text-muted-foreground hover:bg-muted/70 hover:text-foreground",
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{tab.label}</span>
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
                id="solutions-hub-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search TCG, music, games, bakery, AI..."
                aria-label="Search GALX solutions"
                className="h-10 w-full rounded-xl border border-border bg-background ps-9 pe-9 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              {query && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setQuery("")}
                  className="absolute end-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </section>

        <section aria-label="Industry solutions directory" className="mt-10">
          {filtered.length === 0 ? (
            <div className="rounded-2xl border border-border bg-card p-10 text-center">
              <p className="text-sm font-medium text-foreground">
                No solutions matched &ldquo;{query}&rdquo;.
              </p>
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  selectCategory("all");
                }}
                className="mt-3 inline-flex items-center rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
              >
                Reset filters
              </button>
            </div>
          ) : (
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {filtered.map((sol) => (
                <article
                  key={sol.slug}
                  className="group flex flex-col justify-between rounded-2xl border border-border bg-card p-6 shadow-xs transition-all hover:border-primary/40 hover:shadow-md"
                >
                  <div>
                    <span className="inline-flex items-center rounded-md bg-accent px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-accent-foreground">
                      {sol.categoryLabel}
                    </span>
                    <h2 className="mt-3 text-base font-bold tracking-tight text-foreground group-hover:text-primary">
                      <Link
                        to={ROUTES.solutionDetail(sol.slug)}
                        className="focus-visible:outline-none focus-visible:underline"
                      >
                        {sol.h1}
                      </Link>
                    </h2>
                    <p className="mt-2 text-xs leading-relaxed text-muted-foreground line-clamp-3">
                      {sol.subtitle}
                    </p>
                    <div className="mt-4 rounded-xl border border-border/80 bg-background-lighter p-3">
                      <div className="flex items-start gap-2 text-xs text-foreground">
                        <CheckCircle2
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success"
                          aria-hidden="true"
                        />
                        <span className="font-medium">
                          {sol.keyStats[0].label}: {sol.keyStats[0].value}
                        </span>
                      </div>
                      <p className="mt-1 ps-5 text-[11px] text-muted-foreground">
                        {sol.keyStats[0].note}
                      </p>
                    </div>
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-border pt-4">
                    <Link
                      to={ROUTES.solutionDetail(sol.slug)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
                    >
                      Explore blueprint
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                    <Link
                      to={ROUTES.toolDetail(sol.relatedToolSlug)}
                      className="font-mono text-[11px] text-muted-foreground hover:text-foreground"
                    >
                      Fee calculator
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <InstantSignupCaptureBar
          className="mt-14"
          eyebrow="START FREE ON $0/MO STARTER"
          headline="Claim your GALX storefront handle in 60 seconds"
          subheadline="Launch with direct Stripe Connect payouts, 0%–2% direct fees, and modular apps tailored to your exact business model."
          ctaLabel="Create Free Storefront"
          source="solutions_hub"
          campaign="solutions_hub"
        />
      </main>

      <PublicFooter />
    </div>
  );
}
