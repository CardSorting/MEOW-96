// [LAYER: UI]
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Check, Palette, Sparkles } from "lucide-react";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { InstantSignupCaptureBar } from "@/components/marketing/InstantSignupCaptureBar";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { PSEO_TEMPLATES } from "@/data/pseoTemplates";
import { ROUTES } from "@/lib/routes";
import { buildCollectionPageJsonLd, INDEX_ROBOTS, usePageSeo } from "@/lib/seo";
import {
  buildAttributedSignupUrl,
  trackSeoConversionClick,
} from "@/lib/seo-attribution";

export function TemplatesHubPage() {
  usePageSeo(
    useMemo(
      () => ({
        title: "Free Zero-Bloat Storefront Themes — No $350 Theme Tax | MEOW96",
        description:
          "Browse free, Core Web Vitals-optimized MEOW96 storefront themes for TCG card shops, indie game studios, musicians, bakeries, authors, and digital creators. Works identically on Self-Hosted and Managed Cloud.",
        canonicalPath: "/templates",
        robots: INDEX_ROBOTS,
        keywords: [
          "free ecommerce storefront themes",
          "meow96 themes",
          "tcg store template",
          "indie game website template",
          "musician merch store template",
          "bakery ordering website template",
        ],
        jsonLd: buildCollectionPageJsonLd({
          name: "MEOW96 Free Zero-Bloat Storefront Themes",
          description:
            "Curated, Core Web Vitals-tuned storefront themes pre-configured for physical goods, local pickup, playable micro-apps, music, eBooks, and memberships.",
          url: "https://meow96.shop/templates",
          items: PSEO_TEMPLATES.map((tpl) => ({
            name: tpl.title,
            url: `https://meow96.shop/templates/${tpl.slug}`,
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
        <Breadcrumbs items={[{ label: "Templates" }]} className="mb-6" />

        <section className="rounded-3xl border border-border bg-card p-6 shadow-xs sm:p-10">
          <p className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-primary">
            <Palette className="h-3.5 w-3.5" aria-hidden="true" />
            FREE ZERO-BLOAT STOREFRONT TEMPLATES
          </p>
          <h1 className="mt-2 max-w-3xl text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            Stop paying $350 for sluggish themes — launch fast &amp; free
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            Every MEOW96 storefront theme is built for instant Core Web Vitals, 19 languages
            including Arabic RTL, WCAG 2.1 AA contrast, zero untrusted third-party JS, and built-in
            SEO/GEO (<code className="font-mono text-xs">llms.txt</code>). Works identically on{" "}
            <Link to={ROUTES.openSource} className="font-semibold text-primary underline">
              Self-Hosted Open Source
            </Link>{" "}
            and{" "}
            <Link to={ROUTES.cloud} className="font-semibold text-primary underline">
              Managed Cloud Hosting
            </Link>
            . Pair with{" "}
            <Link to={ROUTES.extend} className="font-semibold text-primary underline">
              Quarantined Extensions
            </Link>
            .
          </p>
        </section>

        <section aria-label="Storefront templates gallery" className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {PSEO_TEMPLATES.map((tpl) => {
            const useHref = buildAttributedSignupUrl({
              archetype: tpl.archetype,
              plan: "starter",
              source: "templates_hub",
              medium: "template_card",
              campaign: tpl.slug,
            });
            return (
              <article
                key={tpl.slug}
                className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-border bg-card shadow-xs transition-all hover:border-primary/40 hover:shadow-md"
              >
                {/* Live Theme Token Mini-Mockup */}
                <div
                  className="border-b border-border p-5"
                  style={{ backgroundColor: tpl.palette.bg, color: tpl.palette.text }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="rounded-md px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-white"
                      style={{ backgroundColor: tpl.palette.accent }}
                    >
                      {tpl.themeName}
                    </span>
                    <span className="font-mono text-[10px] opacity-70">FREE · $0</span>
                  </div>
                  <div className="mt-4 space-y-1.5">
                    {tpl.sampleProducts.slice(0, 2).map((prod) => (
                      <div
                        key={prod.title}
                        className="flex items-center justify-between rounded-lg border px-3 py-2 text-[11px]"
                        style={{ borderColor: `${tpl.palette.text}22` }}
                      >
                        <span className="truncate font-semibold pe-2">{prod.title}</span>
                        <span className="shrink-0 font-mono font-bold" style={{ color: tpl.palette.accent }}>
                          {prod.price}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex flex-1 flex-col justify-between p-5">
                  <div>
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-primary">
                      {tpl.badge}
                    </span>
                    <h2 className="mt-1.5 text-base font-bold tracking-tight text-foreground group-hover:text-primary">
                      <Link
                        to={ROUTES.templateDetail(tpl.slug)}
                        className="focus-visible:outline-none focus-visible:underline"
                      >
                        {tpl.name}
                      </Link>
                    </h2>
                    <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                      {tpl.subtitle}
                    </p>
                    <ul className="mt-3 space-y-1 text-[11px] text-muted-foreground">
                      {tpl.includedModules.slice(0, 2).map((mod) => (
                        <li key={mod} className="flex items-center gap-1.5">
                          <Check className="h-3 w-3 shrink-0 text-success" aria-hidden="true" />
                          <span>{mod}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-5 flex items-center justify-between gap-2 border-t border-border pt-4">
                    <Link
                      to={useHref}
                      onClick={() =>
                        trackSeoConversionClick({
                          surface: "templates_hub",
                          campaign: tpl.slug,
                          ctaLabel: "Use Template Free",
                          archetype: tpl.archetype,
                          plan: "starter",
                        })
                      }
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground shadow-xs hover:opacity-90"
                    >
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      Use Free
                    </Link>
                    <Link
                      to={ROUTES.templateDetail(tpl.slug)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                    >
                      Details <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </article>
            );
          })}
        </section>

        <InstantSignupCaptureBar
          className="mt-14"
          eyebrow="100% FREE THEMES & SCOPED CSS OVERLAYS"
          headline="Claim your handle and switch themes anytime with zero lock-in"
          subheadline="Launch on $0/mo Starter with direct Stripe Connect payouts, 19 languages, and automatic SEO/GEO."
          ctaLabel="Create Free Storefront"
          source="templates_hub_capture"
          campaign="templates-hub"
        />
      </main>

      <PublicFooter />
    </div>
  );
}
