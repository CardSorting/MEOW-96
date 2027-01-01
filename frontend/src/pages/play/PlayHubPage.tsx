// [LAYER: UI]
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Gamepad2, Layers, Play, Puzzle, ShieldCheck, Sparkles, Zap } from "lucide-react";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { GridPulsePuzzleDemo } from "@/components/marketing/GridPulsePuzzleDemo";
import { InstantPlayArcadeDemo } from "@/components/marketing/InstantPlayArcadeDemo";
import { InstantSignupCaptureBar } from "@/components/marketing/InstantSignupCaptureBar";
import { NeonMatchMemoryDemo } from "@/components/marketing/NeonMatchMemoryDemo";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { PSEO_PLAY_CATEGORIES } from "@/data/pseoPlay";
import { ROUTES } from "@/lib/routes";
import { buildCollectionPageJsonLd, INDEX_ROBOTS, usePageSeo } from "@/lib/seo";
import {
  buildAttributedSignupUrl,
  trackSeoConversionClick,
} from "@/lib/seo-attribution";

export function PlayHubPage() {
  const [activeGame, setActiveGame] = useState<"arcade" | "puzzle" | "tcg">("arcade");
  usePageSeo(
    useMemo(
      () => ({
        title: "Play Instant Browser Games & Interactive Micro-Apps — No Download | GALX",
        description:
          "Play capability-sandboxed HTML5, WebAssembly (WASM), and Three.js browser games, synths, and creative micro-apps instantly with zero install. Sign up free to play or publish.",
        canonicalPath: "/play",
        robots: INDEX_ROBOTS,
        keywords: [
          "play browser games free",
          "instant play webassembly games",
          "threejs browser games",
          "interactive browser micro apps",
          "publish html5 game stripe",
        ],
        jsonLd: buildCollectionPageJsonLd({
          name: "GALX Play — Instant Browser Games & Interactive Micro-Apps",
          description:
            "Discover, unlock, and play sandboxed HTML5, WebAssembly, and Three.js browser games and tools directly in your browser.",
          url: "https://galx.ai/play",
          items: PSEO_PLAY_CATEGORIES.map((c) => ({
            name: c.title,
            url: `https://galx.ai/play/${c.slug}`,
          })),
        }),
      }),
      [],
    ),
  );

  const playerSignupHref = buildAttributedSignupUrl({
    intent: "player",
    archetype: "artist",
    theme: "cine-noir",
    plan: "starter",
    returnTo: ROUTES.discoverApps,
    source: "play_hub",
    medium: "player_cta",
    campaign: "play-hub-signup",
  });

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="skip-links">
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
      </div>

      <PublicHeader />

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
        <Breadcrumbs items={[{ label: "Play" }]} className="mb-6" />

        {/* Hero */}
        <section className="rounded-3xl border border-primary/25 bg-gradient-to-br from-card via-card to-accent/35 p-6 shadow-xs sm:p-10">
          <p className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-primary">
            <Gamepad2 className="h-3.5 w-3.5" aria-hidden="true" />
            INSTANT BROWSER PLAY · ZERO INSTALL · SANDBOXED
          </p>
          <h1 className="mt-2 max-w-3xl text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            Jump in and play indie browser games, 3D worlds &amp; micro-apps instantly
          </h1>
          <p data-aeo-tldr="true" className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            Every game and interactive tool on GALX runs directly inside a capability-sandboxed
            HTML5, WebAssembly (WASM), or Three.js viewport—zero installers, zero ad farms, instant
            play, and 98%–100% direct revenue for indie creators.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              to={ROUTES.discoverApps}
              onClick={() =>
                trackSeoConversionClick({
                  surface: "play_hub_hero",
                  campaign: "play-hub-live-directory",
                  ctaLabel: "Launch Live Micro-Apps Directory",
                })
              }
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-5 text-xs font-semibold text-primary-foreground shadow-xs hover:opacity-90"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              Browse &amp; Play Live Apps Now
            </Link>
            <Link
              to={playerSignupHref}
              onClick={() =>
                trackSeoConversionClick({
                  surface: "play_hub_hero",
                  campaign: "play-hub-signup",
                  ctaLabel: "Sign Up Free to Play & Publish",
                })
              }
              className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-border bg-background px-4 text-xs font-semibold text-foreground hover:bg-muted"
            >
              Sign Up Free to Play or Publish
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-7 grid gap-3 sm:grid-cols-3">
            <div className="flex items-start gap-2.5 rounded-2xl border border-border bg-background/80 p-3.5 text-xs">
              <Zap className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <div>
                <div className="font-semibold text-foreground">Click-to-Play in Seconds</div>
                <p className="mt-0.5 text-muted-foreground">HTML5, WASM &amp; Three.js directly in your browser.</p>
              </div>
            </div>
            <div className="flex items-start gap-2.5 rounded-2xl border border-border bg-background/80 p-3.5 text-xs">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
              <div>
                <div className="font-semibold text-foreground">CSP Capability Sandbox</div>
                <p className="mt-0.5 text-muted-foreground">Strict browser isolation—never run unsigned EXEs.</p>
              </div>
            </div>
            <div className="flex items-start gap-2.5 rounded-2xl border border-border bg-background/80 p-3.5 text-xs">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <div>
                <div className="font-semibold text-foreground">98%–100% Goes to Devs</div>
                <p className="mt-0.5 text-muted-foreground">0%–2% direct fees vs. 30% native app-store tax.</p>
              </div>
            </div>
          </div>
        </section>

        {/* Live Instant-Play Browser Demos (Navboost Dwell + Viral Challenge + Play-to-Signup) */}
        <div className="mt-10 flex flex-wrap items-center gap-2" role="tablist" aria-label="Choose instant browser game">
          <button
            type="button"
            role="tab"
            aria-selected={activeGame === "arcade"}
            onClick={() => setActiveGame("arcade")}
            className={`inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              activeGame === "arcade"
                ? "bg-primary text-primary-foreground shadow-xs"
                : "border border-border bg-card text-foreground hover:bg-muted"
            }`}
          >
            <Gamepad2 className="h-3.5 w-3.5" aria-hidden="true" />
            Orbit Catch (30s Arcade)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeGame === "puzzle"}
            onClick={() => setActiveGame("puzzle")}
            className={`inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              activeGame === "puzzle"
                ? "bg-primary text-primary-foreground shadow-xs"
                : "border border-border bg-card text-foreground hover:bg-muted"
            }`}
          >
            <Puzzle className="h-3.5 w-3.5" aria-hidden="true" />
            Grid Pulse (Daily Logic Puzzle)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeGame === "tcg"}
            onClick={() => setActiveGame("tcg")}
            className={`inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              activeGame === "tcg"
                ? "bg-primary text-primary-foreground shadow-xs"
                : "border border-border bg-card text-foreground hover:bg-muted"
            }`}
          >
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            Holo-Deck Blitz (TCG Speedrun)
          </button>
        </div>
        {activeGame === "arcade" ? (
          <InstantPlayArcadeDemo />
        ) : activeGame === "puzzle" ? (
          <GridPulsePuzzleDemo />
        ) : (
          <NeonMatchMemoryDemo />
        )}

        {/* Category Grid */}
        <section aria-label="Playable game and micro-app categories" className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {PSEO_PLAY_CATEGORIES.map((cat) => (
            <article
              key={cat.slug}
              className="group flex flex-col justify-between rounded-2xl border border-border bg-card p-6 shadow-xs transition-all hover:border-primary/40 hover:shadow-md"
            >
              <div>
                <span className="inline-flex items-center rounded-md bg-accent px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-accent-foreground">
                  {cat.badge}
                </span>
                <h2 className="mt-3 text-lg font-bold tracking-tight text-foreground group-hover:text-primary">
                  <Link
                    to={ROUTES.playCategory(cat.slug)}
                    className="focus-visible:outline-none focus-visible:underline"
                  >
                    {cat.name}
                  </Link>
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                  {cat.subtitle}
                </p>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {cat.techStack.slice(0, 3).map((tech) => (
                    <span
                      key={tech}
                      className="rounded-md border border-border bg-background-lighter px-2 py-0.5 font-mono text-[10px] text-muted-foreground"
                    >
                      {tech}
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-border pt-4">
                <Link
                  to={ROUTES.playCategory(cat.slug)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
                >
                  Play &amp; explore
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
                <Link
                  to={`${ROUTES.discoverApps}?q=${encodeURIComponent(cat.discoverQuery)}`}
                  className="font-mono text-[11px] text-muted-foreground hover:text-foreground"
                >
                  Live apps →
                </Link>
              </div>
            </article>
          ))}
        </section>

        <InstantSignupCaptureBar
          className="mt-14"
          eyebrow="PLAYERS & INDIE DEVELOPERS"
          headline="Sign up free to unlock games or launch your own playable studio"
          subheadline="Claim galx.ai/store/your-studio in 60 seconds. Host HTML5, WASM, and Three.js builds with signed Stripe entitlements and 0%–2% fees."
          ctaLabel="Create Free Player & Studio Account"
          placeholder="pixel-arcade-studio"
          defaultArchetype="artist"
          defaultTheme="cine-noir"
          defaultIntent="player"
          returnTo={ROUTES.discoverApps}
          source="play_hub_capture"
          campaign="play-hub"
        />
      </main>

      <PublicFooter />
    </div>
  );
}
