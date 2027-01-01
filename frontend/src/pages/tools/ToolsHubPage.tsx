// [LAYER: UI]
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Calculator, Gamepad2, Layers, Search, ShieldCheck, Sparkles } from "lucide-react";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { InstantSignupCaptureBar } from "@/components/marketing/InstantSignupCaptureBar";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { PSEO_TOOLS, type PseoToolSlug } from "@/data/pseoTools";
import { ROUTES } from "@/lib/routes";
import { buildCollectionPageJsonLd, INDEX_ROBOTS, usePageSeo } from "@/lib/seo";

const TOOL_ICONS: Record<PseoToolSlug, typeof Calculator> = {
  "marketplace-fee-calculator": Calculator,
  "tcg-bulk-listing-cost-calculator": Layers,
  "store-handle-checker": Search,
  "game-revenue-calculator": Gamepad2,
  "store-readiness-grader": ShieldCheck,
};

export function ToolsHubPage() {
  usePageSeo(
    useMemo(
      () => ({
        title: "Free Ecommerce, TCG & Game Revenue Calculators — MEOW96 Tools",
        description:
          "Free interactive calculators for Shopify/Etsy/Gumroad/Bandcamp fees, bulk TCG card listing costs, indie game revenue splits, and storefront handle availability.",
        canonicalPath: "/tools",
        robots: INDEX_ROBOTS,
        keywords: [
          "ecommerce fee calculator",
          "tcg listing calculator",
          "indie game revenue calculator",
          "storefront handle checker",
        ],
        jsonLd: buildCollectionPageJsonLd({
          name: "MEOW96 Free Interactive Calculators & Tools",
          description:
            "Interactive calculators and handle availability tools for creators, merchants, indie game devs, and TCG shops.",
          url: "https://meow96.shop/tools",
          items: PSEO_TOOLS.map((tool) => ({
            name: tool.title,
            url: `https://meow96.shop/tools/${tool.slug}`,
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
        <Breadcrumbs items={[{ label: "Free Tools" }]} className="mb-6" />

        <section className="rounded-3xl border border-border bg-card p-6 shadow-xs sm:p-10">
          <p className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-primary">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            FREE INTERACTIVE TOOLS &amp; CALCULATORS
          </p>
          <h1 className="mt-2 max-w-3xl text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            Run the exact numbers before you choose a platform
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            No signup walls, no gated PDFs. Use our interactive calculators to audit marketplace
            commissions, bulk TCG catalog costs, indie game revenue splits, and branded handle
            availability in seconds.
          </p>
        </section>

        <section aria-label="Interactive tools list" className="mt-10 grid gap-5 md:grid-cols-2">
          {PSEO_TOOLS.map((tool) => {
            const Icon = TOOL_ICONS[tool.slug];
            return (
              <article
                key={tool.slug}
                className="group flex flex-col justify-between rounded-2xl border border-border bg-card p-6 shadow-xs transition-all hover:border-primary/40 hover:shadow-md"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-md bg-accent px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-accent-foreground">
                      <Icon className="h-3 w-3" aria-hidden="true" />
                      {tool.badge}
                    </span>
                    <span className="font-mono text-[11px] text-success">FREE · NO LOGIN</span>
                  </div>
                  <h2 className="mt-3 text-lg font-bold tracking-tight text-foreground group-hover:text-primary">
                    <Link
                      to={ROUTES.toolDetail(tool.slug)}
                      className="focus-visible:outline-none focus-visible:underline"
                    >
                      {tool.h1}
                    </Link>
                  </h2>
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                    {tool.subtitle}
                  </p>
                </div>

                <div className="mt-6 flex items-center justify-between border-t border-border pt-4">
                  <Link
                    to={ROUTES.toolDetail(tool.slug)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
                  >
                    Launch calculator
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </article>
            );
          })}
        </section>

        <InstantSignupCaptureBar
          className="mt-14"
          eyebrow="READY TO KEEP MORE OF EVERY SALE?"
          headline="Turn your savings estimate into a live storefront"
          subheadline="Launch on $0/mo Starter (2% direct) or scale to $79/mo Studio (0% direct) — or self-host free at 0% fee forever."
          ctaLabel="Claim Your Free Storefront"
          source="tools_hub"
          campaign="tools_hub"
        />
      </main>

      <PublicFooter />
    </div>
  );
}
