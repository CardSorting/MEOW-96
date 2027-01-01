// [LAYER: UI]
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Check, ChevronDown, Sparkles } from "lucide-react";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { InstantSignupCaptureBar } from "@/components/marketing/InstantSignupCaptureBar";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { StickyConversionBar } from "@/components/marketing/StickyConversionBar";
import { TcoSavingsCalculator } from "@/components/marketing/TcoSavingsCalculator";
import { cn } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import { buildFaqPageJsonLd, INDEX_ROBOTS, usePageSeo } from "@/lib/seo";
import {
  buildAttributedSignupUrl,
  trackSeoConversionClick,
} from "@/lib/seo-attribution";

interface PricingTierCard {
  id: "starter" | "global" | "growth" | "studio" | "enterprise";
  name: string;
  monthlyUsd: number;
  annualMonthlyUsd: number;
  directFeeLabel: string;
  badge?: string;
  summary: string;
  highlights: string[];
  cta: string;
}

const PRICING_TIERS: PricingTierCard[] = [
  {
    id: "starter",
    name: "Starter",
    monthlyUsd: 0,
    annualMonthlyUsd: 0,
    directFeeLabel: "2.0% direct fee",
    summary: "Launch your managed MEOW96 Cloud storefront free with zero monthly commitment.",
    highlights: [
      "Full physical + digital + eBook + audio + micro-app catalog",
      "Direct Merchant-of-Record / Breakwater-safe Stripe payouts",
      "Built-in Link-in-Bio NFC, SEO, Schema JSON-LD & llms.txt",
      "19 full-parity storefront languages including Arabic RTL",
    ],
    cta: "Start Free ($0/mo)",
  },
  {
    id: "global",
    name: "Global",
    monthlyUsd: 9,
    annualMonthlyUsd: 7,
    directFeeLabel: "1.0% direct fee",
    summary: "Attach your custom .com domain with edge SSL and cut direct platform fees in half.",
    highlights: [
      "Custom domain with automatic Cloudflare edge SSL",
      "1.0% direct storefront platform fee",
      "Expanded storefront, LTV & geo analytics",
      "SHA-256 Snapshot v4 portability exports anytime",
    ],
    cta: "Launch on Global",
  },
  {
    id: "growth",
    name: "Growth",
    monthlyUsd: 29,
    annualMonthlyUsd: 23,
    directFeeLabel: "0.5% direct fee",
    badge: "MOST POPULAR",
    summary: "Built for scaling creators, TCG shops, local delivery businesses, and drop brands.",
    highlights: [
      "0.5% direct storefront platform fee",
      "Self-delivery driver routes with PIN handoff & BYOC shipping labels",
      "Zenith Commerce Intelligence SEO/GEO & abandoned cart recovery",
      "Gift cards, store credit & exact Hamilton 0¢ line-item refunds",
    ],
    cta: "Choose Growth",
  },
  {
    id: "studio",
    name: "Studio",
    monthlyUsd: 79,
    annualMonthlyUsd: 63,
    directFeeLabel: "0.0% direct fee",
    summary: "Keep 100% of your direct storefront revenue at any volume with zero platform cut.",
    highlights: [
      "0.0% direct storefront platform fee forever",
      "Pays for itself vs. Gumroad at $790/mo or Growth at $10k/mo",
      "ExpressSettling flash-sale checkout admission & 64-stripe locks",
      "Free zero-bloat themes & quarantined extensions included",
    ],
    cta: "Go 0% With Studio",
  },
  {
    id: "enterprise",
    name: "VIP Enterprise",
    monthlyUsd: 299,
    annualMonthlyUsd: 249,
    directFeeLabel: "0.0% direct fee",
    summary: "Dedicated sovereign clearing-house cluster, custom SLA, and Project Breakwater risk ops.",
    highlights: [
      "0.0% direct storefront fee + custom enterprise uptime SLA",
      "Dedicated single-tenant Rust binary + PostgreSQL/D1 storage",
      "Priority migration & catalog engineering onboarding",
      "Zero-lock-in bidirectional Snapshot v4 export to self-hosted servers",
    ],
    cta: "Start VIP Enterprise",
  },
];

const PRICING_FAQS = [
  {
    question: "Can I self-host MEOW96 for $0/month and 0% platform fee forever?",
    answer: "Yes. MEOW96 is licensed under Apache-2.0. You can run the 18 MB Rust binary with SQLite WAL R/W4 on your own server in Single-Tenant mode at 0% platform fee forever — or move seamlessly to Managed Cloud Hosting whenever you want zero-ops edge hosting.",
  },
  {
    question: "How does MEOW96's 4.5% Marketplace (/discover) fee work compared to direct sales?",
    answer: "When buyers come directly to your storefront URL or custom domain, you pay your plan's 0%–2% direct fee. When new buyers discover you organically through the public MEOW96 /discover marketplace, a flat 4.5% fee applies—with zero forced Offsite Ads (unlike Etsy's 6.5% + 12%–15% Offsite Ads).",
  },
  {
    question: "How does MEOW96 handle Stripe payouts and liability safely?",
    answer: "MEOW96 enforces Project Breakwater: legacy Connect Express accounts are banned. Single-Tenant self-hosted stores settle directly on your own Stripe merchant account, while Multi-Tenant marketplaces require either Stripe-confirmed Direct Charges (controller.losses.payments = stripe) or explicitly funded pilot limits.",
  },
  {
    question: "Can I switch between Managed Cloud and Self-Hosted without losing data?",
    answer: "Yes. Export your entire store state — products, inventory buckets, orders, and your SHA-256 hash-chained double-entry ledger — via /api/v1/portability/export and verify/import it on any MEOW96 node with zero penny drift.",
  },
  {
    question: "Do I pay extra for 19 languages, Arabic RTL, Link-in-Bio NFC, or Quarantined Extensions?",
    answer: "No. All 19 languages (including Arabic RTL), WCAG 2.1 AA accessibility, Link-in-Bio NFC, Schema.org JSON-LD, sitemap.xml, and first-party quarantined extensions are included at $0 extra.",
  },
];

export function PricingPage() {
  const [annual, setAnnual] = useState(true);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  usePageSeo(
    useMemo(() => {
      const offers = PRICING_TIERS.map((tier) => ({
        "@type": "Offer",
        name: `MEOW96 ${tier.name}`,
        price: String(tier.monthlyUsd),
        priceCurrency: "USD",
        description: `${tier.directFeeLabel} — ${tier.summary}`,
        url: `https://meow96.shop/console/auth?tab=signup&plan=${tier.id}`,
      }));
      const nodes: Record<string, unknown>[] = [
        {
          "@type": "SoftwareApplication",
          name: "MEOW96",
          applicationCategory: "BusinessApplication",
          operatingSystem: "Web",
          url: "https://meow96.shop/pricing",
          offers: {
            "@type": "AggregateOffer",
            lowPrice: "0",
            highPrice: "299",
            priceCurrency: "USD",
            offerCount: String(PRICING_TIERS.length),
            offers,
          },
          speakable: {
            "@type": "SpeakableSpecification",
            cssSelector: ["h1", "[data-aeo-tldr]"],
          },
        },
      ];
      const faqLd = buildFaqPageJsonLd(PRICING_FAQS);
      if (faqLd) nodes.push(faqLd);

      return {
        title: "MEOW96 Pricing — Self-Host Free or Managed Cloud ($0 to 0% Studio)",
        description:
          "Transparent MEOW96 pricing: 0% forever self-hosted on Apache-2.0, or Managed Cloud from $0/mo Starter (2%) down to $79/mo Studio (0% fee) & VIP Enterprise.",
        canonicalPath: "/pricing",
        robots: INDEX_ROBOTS,
        ogType: "website" as const,
        keywords: [
          "MEOW96 pricing",
          "0 percent storefront fee",
          "self hosted ecommerce",
          "Shopify pricing comparison",
          "graduated listing fees",
        ],
        jsonLd: nodes,
      };
    }, []),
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
        <Breadcrumbs items={[{ label: "Pricing" }]} className="mb-6" />

        {/* Hero */}
        <section className="rounded-3xl border border-border bg-card p-6 shadow-xs sm:p-10">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-3xl">
              <p className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-primary">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                TRANSPARENT 2026 PRICING · ZERO APP TAX
              </p>
              <h1 className="mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                Start at $0/month. Scale to 0% direct storefront fees.
              </h1>
              <p data-aeo-tldr="true" className="mt-3 text-sm leading-relaxed text-muted-foreground sm:text-base">
                Self-host MEOW96 Open Source at <strong>$0/mo and 0% platform fee forever</strong>, or
                launch on Managed Cloud from 2.0% on Starter ($0/mo), 1.0% on Global ($9/mo + custom
                domain), and 0.5% on Growth ($29/mo) down to 0.0% on Studio ($79/mo) and VIP Enterprise
                ($299/mo)—with Project Breakwater direct-liability Stripe payouts and SHA-256 portability.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Link
                  to={ROUTES.openSource}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-background px-4 text-xs font-bold text-foreground hover:border-primary/50"
                >
                  Self-Host Free (0% Fee)
                </Link>
                <Link
                  to={ROUTES.cloud}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-background px-4 text-xs font-bold text-primary hover:border-primary/50"
                >
                  Compare Self-Hosted vs. Managed Cloud
                </Link>
              </div>
            </div>

            <div className="inline-flex self-start rounded-xl border border-border bg-background p-1">
              <button
                type="button"
                onClick={() => setAnnual(false)}
                className={cn(
                  "rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer",
                  !annual ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setAnnual(true)}
                className={cn(
                  "rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer",
                  annual ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                Annual (Save ~20%)
              </button>
            </div>
          </div>
        </section>

        {/* 5-Tier Grid */}
        <section aria-label="MEOW96 Cloud subscription tiers" className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {PRICING_TIERS.map((tier) => {
            const displayPrice = annual ? tier.annualMonthlyUsd : tier.monthlyUsd;
            const signupHref = buildAttributedSignupUrl({
              plan: tier.id,
              source: "pricing_page",
              medium: "pricing_tier",
              campaign: `plan-${tier.id}-${annual ? "annual" : "monthly"}`,
            });
            return (
              <article
                key={tier.id}
                className={cn(
                  "flex flex-col justify-between rounded-2xl border bg-card p-6 shadow-xs",
                  tier.badge ? "border-primary ring-1 ring-primary/25" : "border-border",
                )}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-lg font-bold text-foreground">{tier.name}</h2>
                    {tier.badge ? (
                      <span className="rounded-md bg-primary px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-primary-foreground">
                        {tier.badge}
                      </span>
                    ) : (
                      <span className="rounded-md bg-accent px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-accent-foreground">
                        {tier.directFeeLabel}
                      </span>
                    )}
                  </div>

                  <div className="mt-4 flex items-baseline gap-1">
                    <span className="text-3xl font-extrabold tracking-tight text-foreground">
                      ${displayPrice}
                    </span>
                    <span className="text-xs text-muted-foreground">/month</span>
                  </div>
                  <p className="mt-1 font-mono text-xs font-semibold text-primary">
                    {tier.directFeeLabel}
                  </p>
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                    {tier.summary}
                  </p>

                  <ul className="mt-5 space-y-2 border-t border-border pt-4 text-xs text-foreground">
                    {tier.highlights.map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Link
                  to={signupHref}
                  onClick={() =>
                    trackSeoConversionClick({
                      surface: "pricing_tier_card",
                      campaign: `plan-${tier.id}`,
                      ctaLabel: tier.cta,
                      plan: tier.id,
                    })
                  }
                  className={cn(
                    "mt-6 inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-semibold transition-opacity hover:opacity-90",
                    tier.badge
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "border border-border bg-background text-foreground hover:bg-muted",
                  )}
                >
                  {tier.cta}
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </article>
            );
          })}
        </section>

        {/* Graduated Bulk Listing & Marketplace Breakdown */}
        <section aria-labelledby="graduated-fees-heading" className="mt-12 grid gap-6 md:grid-cols-2">
          <div className="rounded-2xl border border-border bg-card p-6 shadow-xs">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-primary">
              HIGH-SKU CATALOG ECONOMICS
            </p>
            <h2 id="graduated-fees-heading" className="mt-1 text-lg font-bold text-foreground">
              Graduated First-Publish Listing Fees
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              Drafts, edits, price updates, moderation retries, and republishes are always <strong>$0</strong>.
              First-publish fees scale down automatically for large TCG &amp; retail catalogs:
            </p>
            <table className="mt-4 w-full border-collapse text-start text-xs">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th scope="col" className="py-2 text-start font-semibold">Item Range</th>
                  <th scope="col" className="py-2 text-start font-semibold">First-Publish Fee</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border font-mono">
                <tr><td className="py-2">1 – 100</td><td className="py-2 text-primary">$0.15 / item</td></tr>
                <tr><td className="py-2">101 – 1,000</td><td className="py-2 text-primary">$0.05 / item</td></tr>
                <tr><td className="py-2">1,001 – 10,000</td><td className="py-2 text-primary">$0.015 / item</td></tr>
                <tr><td className="py-2">10,001+</td><td className="py-2 text-success font-bold">$0.005 / item</td></tr>
              </tbody>
            </table>
            <p className="mt-3 text-xs text-muted-foreground">
              Example: <strong>10,000 trading cards cost $195 total</strong>.{" "}
              <Link to={ROUTES.toolDetail("tcg-bulk-listing-cost-calculator")} className="font-semibold text-primary hover:underline">
                Try the TCG Calculator →
              </Link>
            </p>
          </div>

          <div className="rounded-2xl border border-border bg-card p-6 shadow-xs">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-primary">
              ORGANIC DISCOVERY + SOVEREIGN PORTABILITY
            </p>
            <h2 className="mt-1 text-lg font-bold text-foreground">
              Marketplace (/discover) &amp; Breakwater Direct Liability
            </h2>
            <ul className="mt-4 space-y-3 text-xs leading-relaxed text-muted-foreground">
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                <span>
                  <strong className="text-foreground">4.5% Flat Marketplace Discovery Fee:</strong> Only on orders discovered organically through <Link to={ROUTES.discover} className="text-primary underline">/discover</Link>—vs. Etsy&apos;s 6.5% + forced Offsite Ads or Gumroad Discover&apos;s 30%.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                <span>
                  <strong className="text-foreground">Zero Lock-In SHA-256 Portability:</strong> Export your complete Snapshot v4 bundle anytime via <code>/api/v1/portability/export</code> and move freely between Managed Cloud and self-hosted servers.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                <span>
                  <strong className="text-foreground">Project Breakwater Direct-Liability Payouts:</strong> Legacy Connect Express accounts are banned—settle on your own Single-Tenant merchant account or Stripe-confirmed Direct Charges (<code>controller.losses.payments = stripe</code>).
                </span>
              </li>
            </ul>
            <div className="mt-5 flex flex-wrap gap-2">
              <Link to={ROUTES.toolDetail("marketplace-fee-calculator")} className="rounded-xl border border-border bg-background px-3.5 py-2 text-xs font-semibold text-foreground hover:border-primary/40">
                Full Fee Calculator
              </Link>
              <Link to={ROUTES.openSource} className="rounded-xl border border-border bg-background px-3.5 py-2 text-xs font-semibold text-primary hover:border-primary/40">
                Self-Host Free (Apache-2.0)
              </Link>
            </div>
          </div>
        </section>

        {/* Interactive TCO Calculator */}
        <div className="mt-12">
          <TcoSavingsCalculator defaultMode="commerce" />
        </div>

        {/* FAQ (100% DOM parity) */}
        <section aria-labelledby="pricing-faq-heading" className="mt-12">
          <h2 id="pricing-faq-heading" className="text-xl font-bold text-foreground sm:text-2xl">
            Pricing &amp; Fee FAQ
          </h2>
          <div className="mt-5 divide-y divide-border rounded-2xl border border-border bg-card">
            {PRICING_FAQS.map((faq, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={faq.question}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-start text-sm font-semibold text-foreground hover:bg-muted/40 cursor-pointer"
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

        <InstantSignupCaptureBar
          className="mt-12"
          eyebrow="START FREE · SELF-HOST OR MANAGED CLOUD"
          headline="Claim your MEOW96 storefront handle free today"
          subheadline="Zero monthly commitment on Starter ($0/mo, 2%) or self-host the Apache-2.0 kernel at 0% fee forever."
          ctaLabel="Create Free Storefront"
          source="pricing_bottom_capture"
          campaign="pricing-page"
        />
      </main>

      <StickyConversionBar
        headline="Start on $0/mo Starter (2% direct) or scale to 0% Studio ($79/mo)"
        ctaLabel="Claim Free Storefront"
        secondaryLabel="Fee Calculator"
        secondaryHref={ROUTES.toolDetail("marketplace-fee-calculator")}
        source="sticky_pricing"
        campaign="pricing-page"
      />

      <PublicFooter extraBottomPadding />
    </div>
  );
}
