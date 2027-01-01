// [LAYER: UI]
// High-converting instant store handle claim & attributed signup capture bar for SEO, pSEO, and GEO landing pages.
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, CheckCircle2, Sparkles } from "lucide-react";
import { cn } from "@/lib/format";
import { normalizeHandleInput } from "@/lib/onboarding";
import {
  buildAttributedSignupUrl,
  trackSeoConversionClick,
} from "@/lib/seo-attribution";

interface InstantSignupCaptureBarProps {
  eyebrow?: string;
  headline: string;
  subheadline: string;
  ctaLabel?: string;
  placeholder?: string;
  defaultArchetype?: "business" | "artist" | "creator" | "publisher";
  defaultPlan?: "starter" | "global" | "growth" | "studio";
  defaultTheme?: string;
  defaultIntent?: "player" | "creator" | "merchant";
  returnTo?: string;
  source: string;
  campaign: string;
  proofBullets?: string[];
  className?: string;
}

export function InstantSignupCaptureBar({
  eyebrow = "LAUNCH IN 60 SECONDS",
  headline,
  subheadline,
  ctaLabel = "Claim Free Storefront",
  placeholder = "your-brand-name",
  defaultArchetype = "creator",
  defaultPlan = "starter",
  defaultTheme,
  defaultIntent,
  returnTo,
  source,
  campaign,
  proofBullets = [
    "$0/mo Starter — or self-host free at 0% fee (Apache-2.0)",
    "Direct Merchant-of-Record / Breakwater-safe Stripe payouts",
    "Keep 98%–100% of direct sales + SHA-256 Snapshot v4 portability",
  ],
  className,
}: InstantSignupCaptureBarProps) {
  const navigate = useNavigate();
  const [rawHandle, setRawHandle] = useState("");
  const normalized = normalizeHandleInput(rawHandle);
  const inputId = `galx-claim-handle-${campaign.replace(/[^a-z0-9_-]/gi, "")}`;

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const dest = buildAttributedSignupUrl({
      handle: normalized || undefined,
      plan: defaultPlan,
      archetype: defaultArchetype,
      theme: defaultTheme,
      intent: defaultIntent,
      returnTo,
      source,
      medium: "pseo_capture",
      campaign,
      content: normalized ? "handle_claim" : "direct_claim",
    });
    trackSeoConversionClick({
      surface: source,
      campaign,
      ctaLabel,
      plan: defaultPlan,
      archetype: defaultArchetype,
      handleProvided: Boolean(normalized),
    });
    navigate(dest);
  }

  return (
    <section
      aria-label={headline}
      className={cn(
        "rounded-3xl border border-primary/30 bg-gradient-to-br from-card via-card to-accent/35 p-6 shadow-sm sm:p-8",
        className,
      )}
    >
      <div className="grid gap-6 lg:grid-cols-[1.15fr_1fr] lg:items-center">
        <div>
          <p className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-primary">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {eyebrow}
          </p>
          <h2 className="mt-2 text-xl font-bold tracking-tight text-foreground sm:text-2xl">
            {headline}
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground sm:text-sm">
            {subheadline}
          </p>
          <ul className="mt-4 space-y-1.5 text-xs text-foreground">
            {proofBullets.map((bullet) => (
              <li key={bullet} className="flex items-start gap-2">
                <CheckCircle2
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success"
                  aria-hidden="true"
                />
                <span>{bullet}</span>
              </li>
            ))}
          </ul>
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-border bg-background/90 p-4 shadow-xs sm:p-5"
        >
          <label
            htmlFor={inputId}
            className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground"
          >
            Reserve your storefront handle
          </label>
          <div className="mt-2 flex items-center overflow-hidden rounded-xl border border-border bg-card focus-within:ring-2 focus-within:ring-ring">
            <span className="shrink-0 select-none border-r border-border bg-muted/50 px-3 py-2.5 font-mono text-xs text-muted-foreground">
              meow96.shop/store/
            </span>
            <input
              id={inputId}
              type="text"
              value={rawHandle}
              onChange={(e) => setRawHandle(e.target.value)}
              placeholder={placeholder}
              autoComplete="off"
              spellCheck={false}
              aria-label="Storefront handle"
              className="h-10 w-full min-w-0 bg-transparent px-3 font-mono text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
          {normalized && (
            <p className="mt-2 font-mono text-[11px] text-primary">
              Live URL preview: https://meow96.shop/store/{normalized}
            </p>
          )}
          <button
            type="submit"
            className="mt-3 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-xs font-semibold text-primary-foreground shadow-xs transition-opacity hover:opacity-90 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span>{ctaLabel}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
          <p className="mt-2 text-center text-[11px] text-muted-foreground">
            Connect your custom domain later · Switch or export anytime
          </p>
        </form>
      </div>
    </section>
  );
}
