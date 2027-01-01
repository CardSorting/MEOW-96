// [LAYER: UI]
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  CreditCard,
  KeyRound,
  Loader2,
  Lock,
  Package,
  ShieldCheck,
  Sparkles,
  Store,
  XCircle,
} from "lucide-react";
import { checkSlugAvailability } from "@/api/slugs";
import { useI18n } from "@/i18n/context";
import { slugify } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import { LANDING_IMAGES } from "./landingImages";

interface HeroSectionProps {
  isSignedIn: boolean;
  portalTo?: string;
  publishedSlug: string;
}

const STARTER_HANDLES = [
  { handle: "kanso-roast", label: "Local Roaster" },
  { handle: "sora-ink", label: "Art & Prints" },
  { handle: "card-vault", label: "Collectibles" },
  { handle: "mikan-bakery", label: "Local Pickup" },
] as const;

const HERO_MASCOT_LINES = [
  "Nyaa~! Claim your shop handle below — start free as a private draft and keep more of every sale!",
  "Sell physical goods, local pickup & delivery, digital downloads, bundles, and gift cards in one cart :3",
  "Flash drop coming? Zero oversells, exact line-item refunds, and direct Stripe payouts — Mikan's got you!",
  "Secret headpat bonus unlocked! Your MEOW96 storefront now has +96% cozy creme-and-orange luck!",
];

export function HeroSection({
  isSignedIn,
  portalTo = ROUTES.consoleOverview,
  publishedSlug,
}: HeroSectionProps) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [checkingLabel, takenLabel, availableLabel, alreadyClaimedLabel] =
    t("landing.ext.hero.handleStates").split("\n");
  const [liveStorefrontBadge, , overlayTitle] =
    t("landing.ext.hero.liveOverlay").split("\n");

  const heroCalmPillars = [
    { icon: ShieldCheck, label: "Free $0 private draft" },
    { icon: CreditCard, label: "Direct Stripe payouts" },
    { icon: Package, label: "Physical, digital & local" },
    { icon: KeyRound, label: "Leave or export anytime" },
  ] as const;

  const [handleInput, setHandleInput] = useState("");
  const [heroPats, setHeroPats] = useState(0);
  const [checkingHandle, setCheckingHandle] = useState(false);
  const [handleCheck, setHandleCheck] = useState<{
    available: boolean;
    reason?: string;
    suggestions: string[];
  } | null>(null);
  const seqRef = useRef(0);
  const cleanedHandle = slugify(handleInput);

  useEffect(() => {
    const seq = ++seqRef.current;
    if (!cleanedHandle || cleanedHandle.length < 2) {
      setCheckingHandle(false);
      setHandleCheck(null);
      return;
    }
    setCheckingHandle(true);
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const res = await checkSlugAvailability(cleanedHandle, undefined, controller.signal);
        if (seq !== seqRef.current || controller.signal.aborted) return;
        setHandleCheck({
          available: res.available,
          reason: res.reason,
          suggestions: res.suggestions,
        });
      } catch (err) {
        if (
          seq !== seqRef.current ||
          controller.signal.aborted ||
          (err instanceof Error && err.name === "AbortError")
        ) {
          return;
        }
        setHandleCheck(null);
      } finally {
        if (seq === seqRef.current) {
          setCheckingHandle(false);
        }
      }
    }, 260);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [cleanedHandle]);

  function handleClaimSubmit(e: FormEvent) {
    e.preventDefault();
    if (isSignedIn) {
      if (portalTo.startsWith(ROUTES.onboarding) && cleanedHandle) {
        navigate(`${portalTo}?handle=${encodeURIComponent(cleanedHandle)}`);
        return;
      }
      navigate(portalTo);
      return;
    }
    const params = new URLSearchParams({ tab: "signup" });
    if (cleanedHandle) params.set("handle", cleanedHandle);
    navigate(`${ROUTES.consoleAuth}?${params.toString()}`);
  }

  return (
    <section
      id="hero"
      className="meow-studio-wall relative overflow-hidden border-b border-border pb-12 pt-8 sm:pb-20 sm:pt-14 lg:pb-24 lg:pt-18"
    >
      {/* Warm tangerine & apricot studio wall ambient glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[520px] bg-[radial-gradient(ellipse_at_top_left,rgba(255,107,26,0.16),transparent_65%)] opacity-90"
      />

      <div className="relative mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid items-center gap-8 sm:gap-10 lg:grid-cols-[1.08fr_0.92fr] lg:gap-12">
          {/* Left Editorial Column — Original Storefront Value Prop */}
          <div className="galx-hero-enter min-w-0 text-start">
            <div className="inline-flex max-w-full items-center gap-2 rounded-full border border-[#ffba82] bg-card px-3 py-1 text-[11px] font-bold text-foreground shadow-xs dark:border-[#ff8533]/40 sm:px-3.5 sm:text-xs">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#ff6b1a]" aria-hidden="true" />
              <span className="truncate">MEOW96 · {t("landing.hero.eyebrow")}</span>
            </div>

            <h1 className="meow-font-studio mt-4 text-3xl font-bold leading-[1.06] tracking-tight text-foreground sm:mt-5 sm:text-5xl lg:text-[3.45rem] lg:leading-[1.03]">
              {t("landing.hero.titleLead")}{" "}
              <span className="text-primary">{t("landing.hero.titleAccent")}</span>
            </h1>

            <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted-foreground sm:mt-5 sm:text-lg">
              Sell physical goods, local pickup &amp; delivery, digital downloads, variants,
              bundles, and gift cards from your own branded storefront — with direct Stripe payouts,
              zero-oversell checkout, and 19 languages built in.
            </p>

            {/* Playful Hero Narrative Callout featuring Mikan */}
            <div className="mt-5 flex max-w-xl items-center gap-3.5 rounded-2xl border-2 border-[#f0cfa9] bg-card/95 p-3 shadow-sm dark:border-[#473020]">
              <button
                type="button"
                onClick={() => setHeroPats((p) => p + 1)}
                title="Pat Mikan for a playful MEOW96 easter egg!"
                aria-label={`Pat Mikan (${heroPats} pats)`}
                className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border-2 border-[#ff6b1a]/60 transition-transform hover:scale-105 active:scale-95 cursor-pointer"
              >
                <img
                  src="/mascots/meow96-welcome.webp"
                  alt="Mikan, the MEOW96 chibi nekomimi mascot waving hello"
                  width={56}
                  height={56}
                  decoding="async"
                  fetchPriority="high"
                  className="h-full w-full object-cover"
                />
                {heroPats > 0 && (
                  <span
                    key={heroPats}
                    aria-hidden="true"
                    className="meow-paw-sparkle pointer-events-none absolute -right-1 -top-1 rounded-full bg-[#ff6b1a] px-1.5 py-0.5 font-mono text-[9px] font-bold text-white"
                  >
                    +1🐾
                  </span>
                )}
              </button>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-primary">
                    Mikan says
                  </span>
                  {heroPats > 0 && (
                    <span className="rounded-full bg-[#ffebd2] px-2 py-0.5 font-mono text-[10px] font-bold text-[#c2410c] dark:bg-[#362216] dark:text-[#ffb340]">
                      {heroPats} pat{heroPats === 1 ? "" : "s"}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs font-medium leading-snug text-foreground">
                  &ldquo;{HERO_MASCOT_LINES[heroPats % HERO_MASCOT_LINES.length]}&rdquo;
                </p>
              </div>
            </div>

            {/* Interactive Handle Claimer */}
            <form onSubmit={handleClaimSubmit} className="galx-hero-enter-delay-1 mt-5 max-w-xl sm:mt-6">
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <div className="flex flex-1 items-center rounded-xl border border-input bg-card px-3.5 shadow-xs transition-all duration-200 focus-within:border-primary focus-within:ring-2 focus-within:ring-ring/40 focus-within:shadow-md">
                  <span className="shrink-0 select-none font-mono text-xs font-semibold text-muted-foreground">
                    meow96.shop/store/
                  </span>
                  <input
                    id="claim-microsite-handle"
                    name="storeHandle"
                    type="text"
                    aria-label={t("landing.ext.hero.handleAria")}
                    placeholder={t("landing.hero.handlePlaceholder")}
                    value={handleInput}
                    onChange={(e) => setHandleInput(e.target.value)}
                    className="h-12 w-full min-w-0 bg-transparent px-1 font-mono text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-0 sm:text-sm"
                  />
                  {cleanedHandle && (
                    <span
                      aria-live="polite"
                      className={`shrink-0 inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold ${
                        checkingHandle
                          ? "bg-muted text-muted-foreground"
                          : handleCheck && !handleCheck.available
                            ? "bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300"
                            : "bg-accent text-accent-foreground"
                      }`}
                    >
                      {checkingHandle ? (
                        <>
                          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                          {checkingLabel}
                        </>
                      ) : handleCheck && !handleCheck.available ? (
                        <>
                          <XCircle className="h-3 w-3" aria-hidden="true" />
                          {takenLabel}
                        </>
                      ) : (
                        availableLabel
                      )}
                    </span>
                  )}
                </div>
                <button
                  type="submit"
                  className="galx-cta-glow galx-shimmer-btn group inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-6 text-sm font-bold text-primary-foreground shadow-sm cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {isSignedIn ? t("landing.nav.openConsole") : t("landing.cta.startSellingFree")}
                  <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
                </button>
              </div>
              <p className="mt-2 text-[11px] text-muted-foreground">
                {t("landing.hero.handleNote")}
              </p>

              {handleCheck && !handleCheck.available && handleCheck.suggestions.length > 0 && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="text-red-700 dark:text-red-400">
                    {handleCheck.reason || alreadyClaimedLabel}
                  </span>
                  {handleCheck.suggestions.map((sug) => (
                    <button
                      key={sug}
                      type="button"
                      onClick={() => setHandleInput(sug)}
                      className="rounded-full border border-primary/40 bg-accent px-2.5 py-0.5 font-mono text-[11px] font-medium text-accent-foreground hover:bg-primary hover:text-primary-foreground cursor-pointer"
                    >
                      /{sug}
                    </button>
                  ))}
                </div>
              )}

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="text-[11px] text-muted-foreground">{t("landing.hero.tryExample")}</span>
                {STARTER_HANDLES.map((item) => (
                  <button
                    key={item.handle}
                    type="button"
                    onClick={() => setHandleInput(item.handle)}
                    className="min-h-8 rounded-full border border-border bg-card px-3 py-1 font-mono text-[11px] text-foreground transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/50 hover:bg-accent hover:text-accent-foreground active:scale-95 cursor-pointer sm:min-h-0 sm:px-2.5 sm:py-0.5"
                  >
                    /{item.handle}
                  </button>
                ))}
                {publishedSlug && (
                  <Link
                    to={ROUTES.storeRoot(publishedSlug)}
                    className="text-xs font-semibold text-primary hover:underline"
                  >
                    Open /store/{publishedSlug}
                  </Link>
                )}
              </div>
            </form>
          </div>

          {/* Right Visual Showcase Column — Cat-Eared Storefront Poster */}
          <div className="galx-hero-enter-delay-1 relative min-w-0 pt-5 sm:pt-6">
            <div
              aria-hidden="true"
              className="galx-aura-glow pointer-events-none absolute -inset-4 -z-10 rounded-[2rem] bg-[radial-gradient(circle_at_50%_45%,rgba(255,107,26,0.28),transparent_70%)] blur-2xl"
            />
            <span aria-hidden="true" className="meow-poster-ear meow-poster-ear--l hidden sm:block" />
            <span aria-hidden="true" className="meow-poster-ear meow-poster-ear--r hidden sm:block" />

            {/* Kawaii Cat-Eared Sticker */}
            <button
              type="button"
              onClick={() => setHeroPats((p) => p + 1)}
              aria-label="MEOW96 Direct Stripe Payouts sticker — click to pat Mikan"
              className="meow-sticker absolute -right-2 -top-4 z-20 hidden cursor-pointer sm:block"
            >
              <span aria-hidden="true" className="meow-sticker__ear meow-sticker__ear--l" />
              <span aria-hidden="true" className="meow-sticker__ear meow-sticker__ear--r" />
              <span className="meow-sticker__face">
                <span className="text-[10px] uppercase tracking-wider opacity-90">MEOW96</span>
                <b className="text-2xl leading-none tracking-tight">Direct</b>
                <span className="text-[10px] opacity-90">payouts</span>
              </span>
            </button>

            <div className="galx-card-glow group relative z-10 overflow-hidden rounded-[24px] border-2 border-[#f0cfa9] bg-card shadow-2xl shadow-[#c94600]/15 dark:border-[#473020] dark:shadow-black/50">
              {/* Top Mini-Browser Header */}
              <div className="flex items-center justify-between gap-2 border-b border-border bg-background-lighter px-3 py-2.5 sm:px-4">
                <div className="hidden items-center gap-1.5 sm:flex" aria-hidden="true">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#ff6b1a]" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#ffb340]" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#30d158]" />
                </div>
                <div className="inline-flex min-w-0 items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-0.5 font-mono text-[11px] text-foreground">
                  <Lock className="h-3 w-3 shrink-0 text-success" aria-hidden="true" />
                  <span className="truncate">
                    meow96.shop/store/{cleanedHandle || t("landing.hero.handlePlaceholder")}
                  </span>
                </div>
                <span className="shrink-0 font-mono text-[10px] font-semibold text-primary">
                  {liveStorefrontBadge}
                </span>
              </div>

              {/* Hero Studio Artwork */}
              <div className="relative aspect-[16/10] w-full overflow-hidden bg-background-darker">
                <img
                  src={LANDING_IMAGES.heroEcosystem}
                  alt="MEOW96 independent storefront ecosystem featuring physical goods, archival prints, ceramic pour-over dripper, and digital download storefront"
                  fetchPriority="high"
                  width={1280}
                  height={800}
                  className="h-full w-full object-cover"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-black/10 to-transparent"
                />

                <div className="absolute inset-x-2.5 bottom-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/15 bg-black/65 p-2.5 text-white backdrop-blur-md sm:inset-x-3 sm:bottom-3 sm:rounded-2xl sm:p-3">
                  <div className="min-w-0">
                    <div className="font-mono text-[9px] uppercase tracking-wider text-white/75 sm:text-[10px]">
                      Live storefront experience
                    </div>
                    <div className="truncate text-[11px] font-semibold sm:text-xs">
                      {overlayTitle}
                    </div>
                  </div>
                  <Link
                    to={ROUTES.discover}
                    className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#2b1608] transition-opacity hover:opacity-90"
                  >
                    Explore Stores
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </Link>
                </div>
              </div>

              {/* Bottom Commercial Trust Bar */}
              <div className="grid grid-cols-3 divide-x divide-border border-t border-border bg-card text-center">
                <div className="px-2 py-2.5 sm:px-3 sm:py-3">
                  <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-foreground sm:text-xs">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
                    <span className="truncate">{t("landing.hero.trustStart")}</span>
                  </div>
                  <div className="mt-0.5 text-[10px] leading-tight text-muted-foreground">
                    {t("landing.hero.trustStartSub")}
                  </div>
                </div>
                <div className="px-2 py-2.5 sm:px-3 sm:py-3">
                  <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-foreground sm:text-xs">
                    <CreditCard className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                    <span className="truncate">{t("landing.hero.trustPayouts")}</span>
                  </div>
                  <div className="mt-0.5 text-[10px] leading-tight text-muted-foreground">
                    {t("landing.hero.trustPayoutsSub")}
                  </div>
                </div>
                <div className="px-2 py-2.5 sm:px-3 sm:py-3">
                  <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-foreground sm:text-xs">
                    <Store className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                    <span className="truncate">Zero Oversell</span>
                  </div>
                  <div className="mt-0.5 text-[10px] leading-tight text-muted-foreground">
                    Fair drop checkout
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Calm 4-Anchor Visual Reassurance Strip */}
        <div className="mt-8 flex flex-wrap items-center justify-start gap-2.5 border-t border-border pt-6 sm:mt-10 sm:justify-center sm:gap-3 sm:pt-7">
          {heroCalmPillars.map(({ icon: Icon, label }) => (
            <span
              key={label}
              className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-semibold text-foreground shadow-2xs"
            >
              <Icon className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              {label}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
