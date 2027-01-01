// [LAYER: UI]
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Globe2, Sparkles } from "lucide-react";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { InstantSignupCaptureBar } from "@/components/marketing/InstantSignupCaptureBar";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { PSEO_COUNTRIES } from "@/data/pseoCountries";
import { ROUTES } from "@/lib/routes";
import { buildCollectionPageJsonLd, INDEX_ROBOTS, usePageSeo } from "@/lib/seo";

export function CountriesHubPage() {
  usePageSeo(
    useMemo(
      () => ({
        title: "GALX Global Availability — 40+ Stripe Connect Countries & 19 RTL Languages",
        description:
          "Launch independent storefronts across the US, UK, Canada, Australia, Germany, France, Japan, Brazil, India, and UAE/MENA with 19 languages, Arabic RTL, and 0%–2% fees.",
        canonicalPath: "/countries",
        robots: INDEX_ROBOTS,
        keywords: [
          "global ecommerce platform 19 languages",
          "stripe connect 40 countries storefront",
          "arabic rtl online store",
          "international creator storefront",
        ],
        jsonLd: buildCollectionPageJsonLd({
          name: "GALX Global Markets — 40+ Stripe Connect Countries & 19 Languages",
          description:
            "Regional storefront playbooks for selling physical goods, digital downloads, and playable browser apps worldwide with direct payouts.",
          url: "https://galx.ai/countries",
          items: PSEO_COUNTRIES.map((c) => ({
            name: `${c.countryName} (${c.currencyCode})`,
            url: `https://galx.ai/countries/${c.slug}`,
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
        <Breadcrumbs items={[{ label: "Global Markets" }]} className="mb-6" />

        <section className="rounded-3xl border border-border bg-card p-6 shadow-xs sm:p-10">
          <p className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-primary">
            <Globe2 className="h-3.5 w-3.5" aria-hidden="true" />
            40+ STRIPE CONNECT COUNTRIES · 19 FULL-PARITY LANGUAGES · ARABIC RTL
          </p>
          <h1 className="mt-2 max-w-3xl text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            Sell locally and cross-border in 19 languages at $0 extra
          </h1>
          <p data-aeo-tldr="true" className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            Every GALX storefront includes 19 native language packs (including mirrored Arabic RTL), direct Stripe Connect Express payouts across 40+ countries, optional NOWPayments crypto checkout, and Cloudflare global edge delivery.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              to={ROUTES.pricing}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              See Transparent Global Pricing
            </Link>
            <Link
              to={ROUTES.compare}
              className="inline-flex h-10 items-center rounded-xl border border-border bg-background px-4 text-xs font-semibold text-foreground hover:bg-muted"
            >
              Compare Platforms Side-by-Side
            </Link>
          </div>
        </section>

        <section aria-label="Supported regional playbooks" className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {PSEO_COUNTRIES.map((c) => (
            <article
              key={c.slug}
              className="group flex flex-col justify-between rounded-2xl border border-border bg-card p-6 shadow-xs transition-all hover:border-primary/40 hover:shadow-md"
            >
              <div>
                <span className="inline-flex items-center rounded-md bg-accent px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-accent-foreground">
                  {c.badge}
                </span>
                <h2 className="mt-3 text-lg font-bold tracking-tight text-foreground group-hover:text-primary">
                  <Link
                    to={ROUTES.countryDetail(c.slug)}
                    className="focus-visible:outline-none focus-visible:underline"
                  >
                    GALX in {c.countryName}
                  </Link>
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                  {c.subtitle}
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {c.languagePacks.map((lang) => (
                    <span
                      key={lang}
                      className="rounded-md border border-border bg-background-lighter px-2 py-0.5 font-mono text-[10px] text-muted-foreground"
                    >
                      {lang}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-border pt-4">
                <Link
                  to={ROUTES.countryDetail(c.slug)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
                >
                  View {c.countryName} guide
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                <span className="font-mono text-[11px] text-muted-foreground">{c.currencyCode}</span>
              </div>
            </article>
          ))}
        </section>

        <InstantSignupCaptureBar
          className="mt-14"
          eyebrow="LAUNCH GLOBALLY IN 60 SECONDS"
          headline="Claim your multilingual GALX storefront free today"
          subheadline="19 languages including Arabic RTL, direct Stripe Connect payouts across 40+ countries, and 0%–2% direct fees."
          ctaLabel="Start Free on GALX"
          source="countries_hub_capture"
          campaign="countries-hub"
        />
      </main>

      <PublicFooter />
    </div>
  );
}
