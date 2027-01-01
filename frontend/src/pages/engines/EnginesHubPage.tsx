// [LAYER: UI]
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Code2, Gamepad2, Sparkles } from "lucide-react";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { InstantSignupCaptureBar } from "@/components/marketing/InstantSignupCaptureBar";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { PSEO_ENGINES } from "@/data/pseoEngines";
import { ROUTES } from "@/lib/routes";
import { buildCollectionPageJsonLd, INDEX_ROBOTS, usePageSeo } from "@/lib/seo";

export function EnginesHubPage() {
  usePageSeo(
    useMemo(
      () => ({
        title: "Publish & Sell Godot, Unity WebGL, Three.js, Rust WASM & PICO-8 Games | GALX",
        description:
          "Export-to-payout guides for Godot 4 HTML5, Unity WebGL, Three.js, Rust/Bevy WASM, PICO-8, and Phaser developers. Instant browser play, signed Stripe unlocks, and 0%–2% fees.",
        canonicalPath: "/engines",
        robots: INDEX_ROBOTS,
        keywords: [
          "host godot html5 game",
          "sell unity webgl game",
          "monetize threejs game",
          "publish rust wasm game",
          "sell pico-8 browser game",
        ],
        jsonLd: buildCollectionPageJsonLd({
          name: "GALX Supported Game Engines & Web Runtimes",
          description:
            "Publish capability-sandboxed browser games from Godot, Unity WebGL, Three.js, Rust/WASM, PICO-8, and Phaser with 0%–2% direct fees.",
          url: "https://galx.ai/engines",
          items: PSEO_ENGINES.map((e) => ({
            name: e.engineName,
            url: `https://galx.ai/engines/${e.slug}`,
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
        <Breadcrumbs items={[{ label: "Game Engines & Runtimes" }]} className="mb-6" />

        <section className="rounded-3xl border border-primary/25 bg-card p-6 shadow-xs sm:p-10">
          <p className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-primary">
            <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
            EXPORT TO BROWSER · INSTANT PLAY · KEEP 98%–100%
          </p>
          <h1 className="mt-2 max-w-3xl text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            Publish &amp; monetize browser games from your favorite engine at 0%–2% fees
          </h1>
          <p data-aeo-tldr="true" className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            Ship Godot 4 HTML5, Unity WebGL, Three.js, Rust/Bevy WASM, PICO-8, or Phaser builds straight into GALX&apos;s capability-sandboxed browser runtime—with signed Stripe entitlements, OST streaming, and zero 30% app-store tax.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              to={ROUTES.toolDetail("game-revenue-calculator")}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Calculate Steam vs. GALX Payouts
            </Link>
            <Link
              to={ROUTES.play}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-background px-4 text-xs font-semibold text-foreground hover:bg-muted"
            >
              <Gamepad2 className="h-4 w-4 text-primary" aria-hidden="true" />
              Try Instant Browser Play
            </Link>
          </div>
        </section>

        <section aria-label="Supported game engines" className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {PSEO_ENGINES.map((eng) => (
            <article
              key={eng.slug}
              className="group flex flex-col justify-between rounded-2xl border border-border bg-card p-6 shadow-xs transition-all hover:border-primary/40 hover:shadow-md"
            >
              <div>
                <span className="inline-flex items-center rounded-md bg-accent px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-accent-foreground">
                  {eng.badge}
                </span>
                <h2 className="mt-3 text-lg font-bold tracking-tight text-foreground group-hover:text-primary">
                  <Link
                    to={ROUTES.engineDetail(eng.slug)}
                    className="focus-visible:outline-none focus-visible:underline"
                  >
                    {eng.engineName}
                  </Link>
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                  {eng.subtitle}
                </p>
                <p className="mt-3 rounded-lg border border-border bg-background-lighter px-2.5 py-1.5 font-mono text-[10px] text-foreground">
                  {eng.exportTarget}
                </p>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-border pt-4">
                <Link
                  to={ROUTES.engineDetail(eng.slug)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
                >
                  Read export &amp; publish guide
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                <Link
                  to={ROUTES.playCategory(eng.relatedPlayCategorySlug)}
                  className="font-mono text-[11px] text-muted-foreground hover:text-foreground"
                >
                  Play hub →
                </Link>
              </div>
            </article>
          ))}
        </section>

        <InstantSignupCaptureBar
          className="mt-14"
          eyebrow="LAUNCH YOUR PLAYABLE STUDIO FREE"
          headline="Claim your Ciné Noir indie game studio URL in 60 seconds"
          subheadline="Upload your first HTML5, WASM, or WebGL build on $0/mo Starter and keep 98%–100% of direct Stripe unlocks."
          ctaLabel="Launch Indie Studio Free"
          placeholder="nova-pixel-studio"
          defaultArchetype="artist"
          defaultTheme="cine-noir"
          source="engines_hub_capture"
          campaign="engines-hub"
        />
      </main>

      <PublicFooter />
    </div>
  );
}
