// [LAYER: UI]
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowRight, Check, ChevronDown, Gamepad2, Play, Sparkles } from "lucide-react";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { GridPulsePuzzleDemo } from "@/components/marketing/GridPulsePuzzleDemo";
import { InstantPlayArcadeDemo } from "@/components/marketing/InstantPlayArcadeDemo";
import { InstantSignupCaptureBar } from "@/components/marketing/InstantSignupCaptureBar";
import { NeonMatchMemoryDemo } from "@/components/marketing/NeonMatchMemoryDemo";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { StickyConversionBar } from "@/components/marketing/StickyConversionBar";
import { getPseoPlayCategory, PSEO_PLAY_CATEGORIES } from "@/data/pseoPlay";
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

export function PlayCategoryPage() {
  const { category = "" } = useParams<{ category: string }>();
  const entry = useMemo(() => getPseoPlayCategory(category), [category]);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  usePageSeo(
    useMemo(() => {
      if (!entry) return NOT_FOUND_SEO_META;
      const canonicalPath = `/play/${encodeURIComponent(entry.slug)}`;
      const canonicalUrl = `https://galx.ai${canonicalPath}`;
      const nodes: Record<string, unknown>[] = [
        {
          "@type": "CollectionPage",
          name: entry.title,
          description: entry.metaDescription,
          url: canonicalUrl,
          speakable: {
            "@type": "SpeakableSpecification",
            cssSelector: ["h1", "[data-aeo-tldr]"],
          },
        },
        {
          "@type": "WebApplication",
          name: `GALX ${entry.name}`,
          applicationCategory: "GameApplication",
          operatingSystem: "Web",
          url: canonicalUrl,
          offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        },
      ];
      const faqLd = buildFaqPageJsonLd(entry.faqs);
      if (faqLd) nodes.push(faqLd);

      return {
        title: entry.title,
        description: entry.metaDescription,
        canonicalPath,
        robots: INDEX_ROBOTS,
        ogType: "website" as const,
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
          <h1 className="text-2xl font-bold text-foreground">Play Category Not Found</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            We couldn&apos;t find a playable micro-app category matching &ldquo;{category}&rdquo;.
          </p>
          <Link
            to={ROUTES.play}
            className="mt-6 inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground"
          >
            Browse All Play Categories
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </main>
        <PublicFooter />
      </div>
    );
  }

  const signupHref = buildAttributedSignupUrl({
    intent: "player",
    archetype: "artist",
    theme: "cine-noir",
    plan: "starter",
    returnTo: `${ROUTES.discoverApps}?q=${encodeURIComponent(entry.discoverQuery)}`,
    source: "play_category",
    medium: "player_cta",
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
            { label: "Play", to: ROUTES.play },
            { label: entry.name },
          ]}
          className="mb-6"
        />

        <section className="rounded-3xl border border-primary/25 bg-card p-6 shadow-xs sm:p-10">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-accent px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-accent-foreground">
            <Gamepad2 className="h-3 w-3" aria-hidden="true" />
            {entry.badge}
          </span>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-foreground sm:text-4xl">
            {entry.h1}
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            {entry.subtitle}
          </p>

          <div className="mt-6 rounded-2xl border border-primary/25 bg-accent/35 p-4 sm:p-5">
            <div className="flex items-start gap-2.5">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <p data-aeo-tldr="true" className="text-xs leading-relaxed text-foreground sm:text-sm">
                {entry.verdictTldr}
              </p>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            {entry.techStack.map((tech) => (
              <span
                key={tech}
                className="rounded-lg border border-border bg-background-lighter px-2.5 py-1 font-mono text-[11px] text-muted-foreground"
              >
                {tech}
              </span>
            ))}
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              to={`${ROUTES.discoverApps}?q=${encodeURIComponent(entry.discoverQuery)}`}
              onClick={() =>
                trackSeoConversionClick({
                  surface: "play_category_hero",
                  campaign: entry.slug,
                  ctaLabel: `Play ${entry.name} Now`,
                })
              }
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-5 text-xs font-semibold text-primary-foreground shadow-xs hover:opacity-90"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              Launch Live {entry.name}
            </Link>
            <Link
              to={signupHref}
              onClick={() =>
                trackSeoConversionClick({
                  surface: "play_category_hero",
                  campaign: `${entry.slug}-signup`,
                  ctaLabel: "Sign Up Free to Play or Publish",
                })
              }
              className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-border bg-background px-4 text-xs font-semibold text-foreground hover:bg-muted"
            >
              Sign Up Free to Play &amp; Publish
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </section>

        {/* Category-matched Instant Playable Browser Preview */}
        {entry.slug === "strategy-tcg-games" ? (
          <NeonMatchMemoryDemo />
        ) : entry.slug === "puzzle-logic-browser-games" || entry.slug === "educational-coding-sandboxes" ? (
          <GridPulsePuzzleDemo />
        ) : (
          <InstantPlayArcadeDemo />
        )}

        {/* Players vs Developers Benefits */}
        <section className="mt-10 grid gap-6 md:grid-cols-2">
          <div className="rounded-2xl border border-border bg-card p-6 shadow-xs">
            <h2 className="text-base font-bold text-foreground">Why players love GALX Play</h2>
            <ul className="mt-4 space-y-2.5 text-xs leading-relaxed text-muted-foreground">
              {entry.playerPerks.map((perk) => (
                <li key={perk} className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                  <span>{perk}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl border border-primary/25 bg-card p-6 shadow-xs">
            <h2 className="text-base font-bold text-foreground">Why indie studios publish on GALX</h2>
            <ul className="mt-4 space-y-2.5 text-xs leading-relaxed text-foreground">
              {entry.developerPerks.map((perk) => (
                <li key={perk} className="flex items-start gap-2">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                  <span>{perk}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <InstantSignupCaptureBar
          className="mt-10"
          eyebrow="SIGN UP FREE · PLAY OR PUBLISH"
          headline={`Claim your ${entry.name.toLowerCase()} studio URL free`}
          subheadline="Upload HTML5, WASM, or Three.js builds in 5 minutes and keep 98%–100% of direct Stripe unlocks."
          ctaLabel="Create Free Account & Launch"
          placeholder="indie-arcade-hq"
          defaultArchetype="artist"
          source="play_category_capture"
          campaign={entry.slug}
        />

        {/* FAQ (100% DOM parity) */}
        <section aria-labelledby="play-faq-heading" className="mt-12">
          <h2 id="play-faq-heading" className="text-xl font-bold text-foreground sm:text-2xl">
            Frequently Asked Questions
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
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-start text-sm font-semibold text-foreground hover:bg-muted/40 cursor-pointer"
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

        {/* Cross-links */}
        <section aria-label="More play categories" className="mt-12 border-t border-border pt-8">
          <h2 className="text-lg font-bold text-foreground">Explore More Playable Categories</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            {PSEO_PLAY_CATEGORIES.filter((c) => c.slug !== entry.slug)
              .slice(0, 3)
              .map((other) => (
                <Link
                  key={other.slug}
                  to={ROUTES.playCategory(other.slug)}
                  className="rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40"
                >
                  <span className="font-mono text-[10px] font-semibold uppercase text-primary">
                    {other.badge}
                  </span>
                  <div className="mt-1 text-sm font-semibold text-foreground">{other.name}</div>
                  <div className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary">
                    Play &amp; explore <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </div>
                </Link>
              ))}
          </div>
        </section>
      </main>

      <StickyConversionBar
        headline={`Play ${entry.name} free in-browser or publish yours at 0%–2% fees`}
        ctaLabel="Sign Up Free"
        secondaryLabel="Browse Live Apps"
        secondaryHref={ROUTES.discoverApps}
        archetype="artist"
        source="sticky_play"
        campaign={entry.slug}
      />

      <PublicFooter extraBottomPadding />
    </div>
  );
}
