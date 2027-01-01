// [LAYER: UI]
// Scroll-triggered, dismissible conversion dock for high-intent pSEO, migration, comparison, and GEO pages.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Sparkles, X } from "lucide-react";
import {
  buildAttributedSignupUrl,
  trackSeoConversionClick,
} from "@/lib/seo-attribution";

interface StickyConversionBarProps {
  headline: string;
  ctaLabel?: string;
  secondaryLabel?: string;
  secondaryHref?: string;
  plan?: "starter" | "global" | "growth" | "studio" | string;
  archetype?: "business" | "artist" | "creator" | "publisher" | string;
  theme?: string;
  intent?: "player" | "creator" | "merchant";
  source: string;
  campaign: string;
}

export function StickyConversionBar({
  headline,
  ctaLabel = "Start Free on GALX",
  secondaryLabel,
  secondaryHref,
  plan = "starter",
  archetype = "creator",
  theme,
  intent,
  source,
  campaign,
}: StickyConversionBarProps) {
  const [visible, setVisible] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let rafId = 0;
    function checkScroll() {
      rafId = 0;
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      const next = maxScroll > 400 ? window.scrollY > Math.min(480, maxScroll * 0.28) : false;
      setVisible((prev) => (prev === next ? prev : next));
    }
    function onScroll() {
      if (rafId) return;
      rafId = window.requestAnimationFrame(checkScroll);
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    checkScroll();
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  if (!visible || dismissed) return null;

  const signupHref = buildAttributedSignupUrl({
    plan,
    archetype,
    theme,
    intent,
    source,
    medium: "sticky_bar",
    campaign,
  });

  return (
    <aside
      aria-label="Quick signup bar"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-primary/25 bg-card/95 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-xl backdrop-blur-md"
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary sm:inline-flex">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-foreground sm:text-sm">
              {headline}
            </p>
            <p className="hidden text-[11px] text-muted-foreground sm:block">
              $0/mo Starter · Direct Stripe Connect payouts · No credit card required
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {secondaryLabel && secondaryHref && (
            <Link
              to={secondaryHref}
              className="hidden h-9 items-center rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted md:inline-flex"
            >
              {secondaryLabel}
            </Link>
          )}
          <Link
            to={signupHref}
            onClick={() =>
              trackSeoConversionClick({
                surface: source,
                campaign,
                ctaLabel,
                plan,
                archetype,
              })
            }
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-xs hover:opacity-90"
          >
            <span>{ctaLabel}</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          <button
            type="button"
            aria-label="Dismiss signup bar"
            onClick={() => setDismissed(true)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </aside>
  );
}
