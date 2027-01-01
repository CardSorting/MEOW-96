// [LAYER: UI]
import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Sparkles } from "lucide-react";

type MascotPose = "welcome" | "builder" | "guardian";

const MASCOT_ASSETS: Record<MascotPose, { src: string; alt: string; badge: string }> = {
  welcome: {
    src: "/mascots/meow96-welcome.webp",
    alt: "Mikan, the MEOW96 chibi nekomimi mascot waving beside a paw-print shopping bag",
    badge: "Mikan · Shopkeeper",
  },
  builder: {
    src: "/mascots/meow96-builder.webp",
    alt: "Mikan, the MEOW96 chibi nekomimi mascot building storefronts on a glowing orange arcade console",
    badge: "Mikan · Studio Builder",
  },
  guardian: {
    src: "/mascots/meow96-guardian.webp",
    alt: "Mikan, the MEOW96 chibi nekomimi mascot winking with a glowing orange paw verification shield",
    badge: "Mikan · Payout Guardian",
  },
};

const EASTER_EGG_QUIPS = [
  "Nyaa~! Tap me again for good storefront luck! :3",
  "Direct Stripe payouts + exact line-item refunds — zero middleman stress!",
  "Limited drop? Atomic stock holds keep every variant at 0 oversells, meow!",
  "Physical goods, local delivery routes, and digital downloads all share one cart!",
  "Golden Tangerine Patron unlocked! Your MEOW96 storefront is officially Mikan-blessed!",
];

interface MascotCalloutProps {
  pose?: MascotPose;
  tone?: "creme" | "espresso";
  eyebrow: string;
  title: string;
  message: string;
  ctaLabel?: string;
  ctaTo?: string;
  className?: string;
}

export function MascotCallout({
  pose = "welcome",
  tone = "creme",
  eyebrow,
  title,
  message,
  ctaLabel,
  ctaTo,
  className = "",
}: MascotCalloutProps) {
  const asset = MASCOT_ASSETS[pose];
  const [pats, setPats] = useState(0);
  const [sparkleKey, setSparkleKey] = useState(0);

  const isEspresso = tone === "espresso";
  const activeQuip = pats > 0 ? EASTER_EGG_QUIPS[(pats - 1) % EASTER_EGG_QUIPS.length] : null;
  const goldenUnlocked = pats >= 5;

  function handlePat() {
    setPats((prev) => prev + 1);
    setSparkleKey((prev) => prev + 1);
  }

  return (
    <div
      className={`relative overflow-hidden rounded-[24px] border-2 p-5 sm:p-6 transition-all ${
        isEspresso
          ? "border-[#ff8533]/35 bg-[#140d08] text-[#fff7ed] shadow-[0_24px_50px_-28px_rgba(20,13,8,0.85)]"
          : "border-[#f0cfa9] bg-[#fffdf9] text-[#2b1608] shadow-[0_18px_40px_-26px_rgba(201,70,0,0.35)] dark:border-[#473020] dark:bg-[#1d130d] dark:text-[#fff7ed]"
      } ${className}`.trim()}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-6">
        {/* Interactive Chibi Nekomimi Avatar with Headpat Easter Egg */}
        <div className="relative shrink-0 self-start sm:self-center">
          <button
            type="button"
            onClick={handlePat}
            title="Give Mikan a headpat for a playful MEOW96 easter egg!"
            aria-label={`Pat Mikan (${pats} pats so far)`}
            className={`group relative block h-20 w-20 overflow-hidden rounded-2xl border-2 transition-transform hover:scale-105 active:scale-95 cursor-pointer sm:h-24 sm:w-24 ${
              goldenUnlocked
                ? "border-[#ffb340] ring-4 ring-[#ffb340]/30"
                : "border-[#ff6b1a]/60 hover:border-[#ff6b1a]"
            }`}
          >
            <img
              src={asset.src}
              alt={asset.alt}
              width={96}
              height={96}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover"
            />
            <span className="sr-only">Pat Mikan</span>
          </button>

          {sparkleKey > 0 && (
            <span
              key={sparkleKey}
              aria-hidden="true"
              className="meow-paw-sparkle pointer-events-none absolute -right-2 -top-2 inline-flex items-center gap-0.5 rounded-full bg-[#ff6b1a] px-2 py-0.5 font-mono text-[10px] font-bold text-white shadow-md"
            >
              {goldenUnlocked ? "★ NYA!" : "+1 🐾"}
            </span>
          )}
        </div>

        {/* Speech-bubble Narrative */}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${
                isEspresso
                  ? "bg-[#ff8533]/20 text-[#ffb340]"
                  : "bg-[#ffebd2] text-[#c2410c] dark:bg-[#362216] dark:text-[#ffb340]"
              }`}
            >
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              {eyebrow}
            </span>
            <span
              className={`font-mono text-[10px] font-semibold ${
                isEspresso ? "text-[#d6b89c]" : "text-[#6e4226] dark:text-[#d6b89c]"
              }`}
            >
              {asset.badge}
            </span>
            {pats > 0 && (
              <span
                className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                  goldenUnlocked
                    ? "bg-[#ffb340] text-[#2b1608]"
                    : "bg-[#ff6b1a]/15 text-[#c94600] dark:text-[#ff9c54]"
                }`}
              >
                {goldenUnlocked ? `★ ${pats} pats · Golden Patron` : `${pats} headpat${pats === 1 ? "" : "s"}`}
              </span>
            )}
          </div>

          <h3 className="meow-font-studio mt-1.5 text-lg font-bold tracking-tight sm:text-xl">
            {title}
          </h3>

          <p
            className={`mt-1 text-sm leading-relaxed ${
              isEspresso ? "text-[#ffedd5]/85" : "text-[#6e4226] dark:text-[#d6b89c]"
            }`}
          >
            {activeQuip ?? message}
          </p>
        </div>

        {/* Optional Action + Pat Hint */}
        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-end">
          {ctaLabel && ctaTo && (
            <Link
              to={ctaTo}
              className="galx-cta-glow inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-bold text-primary-foreground shadow-sm"
            >
              <span>{ctaLabel}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          )}
          <button
            type="button"
            onClick={handlePat}
            className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
              isEspresso
                ? "border-[#ff8533]/40 bg-[#241810] text-[#ffd2a6] hover:bg-[#362216]"
                : "border-[#f0cfa9] bg-[#fff6e8] text-[#9a3412] hover:bg-[#ffebd2] dark:border-[#473020] dark:bg-[#2b1d14] dark:text-[#ffd2a6]"
            }`}
          >
            <span>{pats === 0 ? "Pat Mikan :3" : "Pat again!"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
