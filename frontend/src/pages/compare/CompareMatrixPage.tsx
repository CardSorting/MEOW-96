// [LAYER: UI]
// Interactive multi-platform side-by-side comparison matrix (/compare) — converts high-intent comparison traffic & fixes bare /compare 404.
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Check, ChevronDown, Scale, Sparkles } from "lucide-react";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { InstantSignupCaptureBar } from "@/components/marketing/InstantSignupCaptureBar";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { StickyConversionBar } from "@/components/marketing/StickyConversionBar";
import { cn } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import { buildFaqPageJsonLd, INDEX_ROBOTS, usePageSeo } from "@/lib/seo";
import {
  buildAttributedSignupUrl,
  trackSeoConversionClick,
} from "@/lib/seo-attribution";

interface MatrixPlatform {
  id: string;
  name: string;
  category: "commerce" | "games";
  monthlySubLabel: string;
  directFeeLabel: string;
  feeAt5kMonthly: number;
  feeAt25kMonthly: number;
  payouts: string;
  customDomain: string;
  playableApps: string;
  seoGeo: string;
  altSlug?: string;
  migrateSlug?: string;
}

const MATRIX_PLATFORMS: MatrixPlatform[] = [
  {
    id: "meow96",
    name: "MEOW96",
    category: "commerce",
    monthlySubLabel: "$0 Starter – $79 Studio (or $0 self-host)",
    directFeeLabel: "2% → 0% direct · 4.5% /discover · 0% self-host",
    feeAt5kMonthly: 54,
    feeAt25kMonthly: 79,
    payouts: "Direct Stripe payouts (40+ countries)",
    customDomain: "Included on Global ($9/mo)+",
    playableApps: "Native HTML5 / WASM / Three.js sandbox",
    seoGeo: "Built-in Schema JSON-LD, llms.txt & Zenith SRM",
  },
  {
    id: "shopify",
    name: "Shopify (+ Paid Apps)",
    category: "commerce",
    monthlySubLabel: "$39/mo + ~$95/mo apps",
    directFeeLabel: "0%–2% + paid app subscriptions",
    feeAt5kMonthly: 134,
    feeAt25kMonthly: 134,
    payouts: "Shopify Payments / Stripe",
    customDomain: "Included",
    playableApps: "Not native (requires external hosting)",
    seoGeo: "Requires paid SEO apps; no native llms.txt",
    altSlug: "shopify",
    migrateSlug: "shopify",
  },
  {
    id: "etsy",
    name: "Etsy",
    category: "commerce",
    monthlySubLabel: "$0/mo + $0.20/listing",
    directFeeLabel: "6.5% + Offsite Ads (12%–15%)",
    feeAt5kMonthly: 495,
    feeAt25kMonthly: 2475,
    payouts: "Etsy Payments (reserve holds possible)",
    customDomain: "Not supported (shared Etsy URL)",
    playableApps: "Not supported",
    seoGeo: "No owned canonical storefront",
    altSlug: "etsy",
    migrateSlug: "etsy",
  },
  {
    id: "gumroad",
    name: "Gumroad",
    category: "commerce",
    monthlySubLabel: "$0/mo",
    directFeeLabel: "10% flat direct · 30% Discover",
    feeAt5kMonthly: 500,
    feeAt25kMonthly: 2500,
    payouts: "Weekly Gumroad payouts",
    customDomain: "Supported",
    playableApps: "File downloads only",
    seoGeo: "Basic meta tags",
    altSlug: "gumroad",
    migrateSlug: "gumroad",
  },
  {
    id: "bandcamp",
    name: "Bandcamp",
    category: "commerce",
    monthlySubLabel: "$0/mo",
    directFeeLabel: "15% digital · 10% merch",
    feeAt5kMonthly: 750,
    feeAt25kMonthly: 3750,
    payouts: "Delayed payout cycles",
    customDomain: "Bandcamp Pro required",
    playableApps: "Audio streaming only",
    seoGeo: "Basic album metadata",
    altSlug: "bandcamp",
    migrateSlug: "bandcamp",
  },
  {
    id: "tcgplayer",
    name: "TCGplayer",
    category: "commerce",
    monthlySubLabel: "$0/mo",
    directFeeLabel: "~10.25%–12.75% commission",
    feeAt5kMonthly: 513,
    feeAt25kMonthly: 2563,
    payouts: "Marketplace hold windows",
    customDomain: "Pro Storefront required",
    playableApps: "Not supported",
    seoGeo: "Marketplace-owned traffic",
    altSlug: "tcgplayer",
    migrateSlug: "tcgplayer",
  },
  {
    id: "patreon",
    name: "Patreon",
    category: "commerce",
    monthlySubLabel: "$0/mo",
    directFeeLabel: "8%–12% + iOS 30% surcharge",
    feeAt5kMonthly: 500,
    feeAt25kMonthly: 2500,
    payouts: "Platform payout schedule",
    customDomain: "Not supported",
    playableApps: "Not supported",
    seoGeo: "Gated posts non-indexable",
    altSlug: "patreon",
    migrateSlug: "patreon",
  },
  {
    id: "itch-io",
    name: "Itch.io",
    category: "games",
    monthlySubLabel: "$0/mo",
    directFeeLabel: "10% default open rev-share",
    feeAt5kMonthly: 500,
    feeAt25kMonthly: 2500,
    payouts: "Stripe / PayPal payout queue",
    customDomain: "Not native storefront",
    playableApps: "HTML5 iframe embed",
    seoGeo: "Marketplace pages only",
    altSlug: "itch-io",
    migrateSlug: "itch-io",
  },
  {
    id: "steam",
    name: "Steam / Native App Stores",
    category: "games",
    monthlySubLabel: "$100/game or $99/yr",
    directFeeLabel: "30% revenue cut (15% SMB)",
    feeAt5kMonthly: 1500,
    feeAt25kMonthly: 7500,
    payouts: "Net-30 monthly statements",
    customDomain: "Not supported",
    playableApps: "Desktop/mobile install required",
    seoGeo: "Storefront walled garden",
  },
];

const PRESETS = [
  { id: "creators", label: "Creators & Ecommerce", picks: ["shopify", "etsy", "gumroad"] },
  { id: "games", label: "Indie Games & Micro-Apps", picks: ["steam", "itch-io", "patreon"] },
  { id: "music-tcg", label: "Music & TCG Shops", picks: ["bandcamp", "tcgplayer", "etsy"] },
] as const;

const COMPARE_FAQS = [
  {
    question: "How are the $5,000/mo and $25,000/mo platform fee estimates calculated?",
    answer:
      "Every figure isolates platform subscriptions and published percentage commissions (excluding standard ~2.9% + $0.30 credit card processing uniformly). MEOW96 uses Growth ($29/mo + 0.5% = $54/mo) at $5k/mo and Studio ($79/mo + 0% direct) at $25k/mo.",
  },
  {
    question: "Can I migrate my existing products, games, or memberships without downtime?",
    answer:
      "Yes. Follow our 7 interactive zero-downtime migration checklists at /migrate (Shopify, Etsy, Gumroad, Bandcamp, Patreon, TCGplayer, and Itch.io) to stage and verify everything on Starter ($0/mo) before switching links or DNS.",
  },
  {
    question: "When should I stay on Shopify, Etsy, or Steam instead of switching 100% to MEOW96?",
    answer:
      "Many top merchants and indie studios use MEOW96 alongside marketplaces: keep Etsy, TCGplayer, or Steam for cold discovery while sending socials, repeat buyers, OSTs, and instant browser demos to your 0%–2% owned MEOW96 storefront.",
  },
];

function usd(n: number): string {
  return `$${Math.round(n).toLocaleString("en-US")}`;
}

export function CompareMatrixPage() {
  const [selectedIds, setSelectedIds] = useState<string[]>(["shopify", "etsy", "gumroad"]);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  usePageSeo(
    useMemo(() => {
      const nodes: Record<string, unknown>[] = [
        {
          "@type": "WebApplication",
          name: "MEOW96 Interactive Platform Comparison Matrix",
          description:
            "Compare MEOW96 side-by-side against Shopify, Etsy, Gumroad, Bandcamp, TCGplayer, Patreon, Itch.io, and Steam across fees, payouts, and playable browser apps.",
          url: "https://meow96.shop/compare",
          applicationCategory: "BusinessApplication",
          operatingSystem: "Web",
          offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
          speakable: { "@type": "SpeakableSpecification", cssSelector: ["h1", "[data-aeo-tldr]"] },
        },
      ];
      const faqLd = buildFaqPageJsonLd(COMPARE_FAQS);
      if (faqLd) nodes.push(faqLd);
      return {
        title: "Compare MEOW96 vs Shopify, Etsy, Gumroad, Steam & Itch.io | MEOW96",
        description:
          "Interactive 2026 side-by-side comparison matrix: compare MEOW96 0%–2% direct fees, 0% self-hosting, and playable browser apps against 8 major commerce & game platforms.",
        canonicalPath: "/compare",
        robots: INDEX_ROBOTS,
        keywords: [
          "compare ecommerce platforms 2026",
          "meow96 vs shopify vs gumroad",
          "steam vs itch vs meow96",
          "self hosted ecommerce comparison",
        ],
        jsonLd: nodes,
      };
    }, []),
  );

  const compared = useMemo(() => {
    const galx = MATRIX_PLATFORMS[0];
    const others = MATRIX_PLATFORMS.filter((p) => selectedIds.includes(p.id));
    return [galx, ...others];
  }, [selectedIds]);

  function togglePlatform(id: string) {
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((x) => x !== id) : prev;
      }
      if (prev.length >= 3) {
        return [...prev.slice(1), id];
      }
      return [...prev, id];
    });
  }

  const signupHref = buildAttributedSignupUrl({
    plan: "starter",
    source: "compare_matrix",
    medium: "compare_cta",
    campaign: `compare-${selectedIds.join("-")}`,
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
        <Breadcrumbs items={[{ label: "Compare Platforms" }]} className="mb-6" />

        <section className="rounded-3xl border border-border bg-card p-6 shadow-xs sm:p-10">
          <p className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-primary">
            <Scale className="h-3.5 w-3.5" aria-hidden="true" />
            INTERACTIVE 2026 COMPARISON MATRIX
          </p>
          <h1 className="mt-2 max-w-3xl text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            Compare MEOW96 head-to-head against up to 3 platforms at once
          </h1>
          <p data-aeo-tldr="true" className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            Pick a preset or toggle any combination of commerce or indie game platforms to compare exact monthly fees at $5k and $25k GMV, direct payouts, playable browser support, and migration paths.
          </p>

          {/* Presets */}
          <div className="mt-6 flex flex-wrap items-center gap-2">
            {PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => setSelectedIds([...preset.picks])}
                className="rounded-xl border border-primary/30 bg-accent/40 px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-accent cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {preset.label}
              </button>
            ))}
          </div>

          {/* Toggle Pills */}
          <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Select up to 3 platforms to compare">
            {MATRIX_PLATFORMS.slice(1).map((p) => {
              const active = selectedIds.includes(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => togglePlatform(p.id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background text-foreground hover:bg-muted",
                  )}
                >
                  {active && <Check className="h-3 w-3" aria-hidden="true" />}
                  {p.name}
                </button>
              );
            })}
          </div>
        </section>

        {/* Side-by-Side Comparison Table */}
        <section aria-label="Side-by-side platform matrix" className="mt-8 overflow-x-auto rounded-2xl border border-border bg-card shadow-xs">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th className="w-44 px-4 py-3.5 font-semibold text-foreground">Dimension</th>
                {compared.map((p, idx) => (
                  <th
                    key={p.id}
                    className={cn(
                      "px-4 py-3.5 font-bold",
                      idx === 0 ? "bg-primary/10 text-primary" : "text-foreground",
                    )}
                  >
                    {p.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              <tr>
                <td className="px-4 py-3 font-semibold text-foreground">Base Subscription</td>
                {compared.map((p, idx) => (
                  <td key={p.id} className={cn("px-4 py-3 font-mono", idx === 0 && "bg-primary/5 font-semibold")}>
                    {p.monthlySubLabel}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-4 py-3 font-semibold text-foreground">Platform Fee Structure</td>
                {compared.map((p, idx) => (
                  <td key={p.id} className={cn("px-4 py-3", idx === 0 && "bg-primary/5 font-semibold")}>
                    {p.directFeeLabel}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-4 py-3 font-semibold text-foreground">Est. Cost at $5k/mo</td>
                {compared.map((p, idx) => (
                  <td key={p.id} className={cn("px-4 py-3 font-mono", idx === 0 && "bg-primary/5 font-bold text-success")}>
                    {usd(p.feeAt5kMonthly)}/mo
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-4 py-3 font-semibold text-foreground">Est. Cost at $25k/mo</td>
                {compared.map((p, idx) => (
                  <td key={p.id} className={cn("px-4 py-3 font-mono", idx === 0 && "bg-primary/5 font-bold text-success")}>
                    {usd(p.feeAt25kMonthly)}/mo
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-4 py-3 font-semibold text-foreground">Payout Speed &amp; Custody</td>
                {compared.map((p, idx) => (
                  <td key={p.id} className={cn("px-4 py-3", idx === 0 && "bg-primary/5")}>
                    {p.payouts}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-4 py-3 font-semibold text-foreground">Custom Domain</td>
                {compared.map((p, idx) => (
                  <td key={p.id} className={cn("px-4 py-3", idx === 0 && "bg-primary/5")}>
                    {p.customDomain}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-4 py-3 font-semibold text-foreground">Playable Browser Apps</td>
                {compared.map((p, idx) => (
                  <td key={p.id} className={cn("px-4 py-3", idx === 0 && "bg-primary/5")}>
                    {p.playableApps}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-4 py-3 font-semibold text-foreground">SEO, GEO &amp; Reuse</td>
                {compared.map((p, idx) => (
                  <td key={p.id} className={cn("px-4 py-3", idx === 0 && "bg-primary/5")}>
                    {p.seoGeo}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-4 py-3 font-semibold text-foreground">Deep Dive &amp; Migration</td>
                {compared.map((p, idx) => (
                  <td key={p.id} className={cn("px-4 py-3", idx === 0 && "bg-primary/5")}>
                    {idx === 0 ? (
                      <Link
                        to={signupHref}
                        onClick={() =>
                          trackSeoConversionClick({
                            surface: "compare_matrix_table",
                            campaign: `compare-${selectedIds.join("-")}`,
                            ctaLabel: "Start Free on MEOW96",
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90"
                      >
                        <Sparkles className="h-3 w-3" aria-hidden="true" />
                        Start Free
                      </Link>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {p.altSlug && (
                          <Link to={ROUTES.alternativeDetail(p.altSlug)} className="font-semibold text-primary hover:underline">
                            Full vs Guide
                          </Link>
                        )}
                        {p.migrateSlug && (
                          <Link to={ROUTES.migrateDetail(p.migrateSlug)} className="text-muted-foreground hover:text-foreground underline">
                            Migrate
                          </Link>
                        )}
                      </div>
                    )}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </section>

        <InstantSignupCaptureBar
          className="mt-10"
          eyebrow="SWITCH IN 60 SECONDS"
          headline="Claim your branded MEOW96 storefront free and keep 98%–100%"
          subheadline="Launch on $0/mo Starter (or self-host free at 0% fee) with direct Stripe payouts, playable browser apps, and built-in SEO/llms.txt."
          ctaLabel="Claim Free Storefront"
          source="compare_matrix_capture"
          campaign={`compare-${selectedIds.join("-")}`}
        />

        {/* FAQ (100% DOM parity) */}
        <section aria-labelledby="compare-faq-heading" className="mt-12">
          <h2 id="compare-faq-heading" className="text-xl font-bold text-foreground sm:text-2xl">
            Comparison Matrix FAQ
          </h2>
          <div className="mt-5 divide-y divide-border rounded-2xl border border-border bg-card">
            {COMPARE_FAQS.map((faq, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={faq.question}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-start text-sm font-semibold text-foreground hover:bg-muted/40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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

        <section className="mt-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-5 text-xs">
          <span className="font-semibold text-foreground">
            Want full single-competitor deep dives or open 2026 fee datasets?
          </span>
          <div className="flex flex-wrap gap-2">
            <Link to={ROUTES.alternatives} className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 font-medium text-foreground hover:bg-muted">
              All 20 Alternatives <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </Link>
            <Link to={ROUTES.benchmarks} className="inline-flex items-center gap-1 rounded-lg border border-border px-3 py-1.5 font-medium text-foreground hover:bg-muted">
              2026 Benchmarks <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </Link>
          </div>
        </section>
      </main>

      <StickyConversionBar
        headline="Keep 98%–100% of direct sales with $0/mo Starter"
        ctaLabel="Start Free on MEOW96"
        secondaryLabel="Open Fee Calculator"
        secondaryHref={ROUTES.toolDetail("marketplace-fee-calculator")}
        source="sticky_compare"
        campaign="compare-matrix"
      />

      <PublicFooter extraBottomPadding />
    </div>
  );
}
