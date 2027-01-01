// [LAYER: UI]
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Loader2,
  Sparkles,
  XCircle,
} from "lucide-react";
import { Breadcrumbs } from "@/components/marketing/Breadcrumbs";
import { GameRevenueCalculator } from "@/components/marketing/GameRevenueCalculator";
import { InstantSignupCaptureBar } from "@/components/marketing/InstantSignupCaptureBar";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { PublicHeader } from "@/components/marketing/PublicHeader";
import { StickyConversionBar } from "@/components/marketing/StickyConversionBar";
import { StoreReadinessGrader } from "@/components/marketing/StoreReadinessGrader";
import {
  calculateGraduatedPublishCost,
  getPseoTool,
  PSEO_TOOLS,
} from "@/data/pseoTools";
import { cn } from "@/lib/format";
import { normalizeHandleInput } from "@/lib/onboarding";
import { ROUTES } from "@/lib/routes";
import {
  buildFaqPageJsonLd,
  INDEX_ROBOTS,
  NOT_FOUND_SEO_META,
  usePageSeo,
} from "@/lib/seo";
import {
  buildAttributedSignupUrl,
  trackSeoConversionClick,
} from "@/lib/seo-attribution";

function usd(v: number, digits = 0): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(v);
}

function MarketplaceFeeTool() {
  const [monthlyGmv, setMonthlyGmv] = useState(5000);
  const [monthlyOrders, setMonthlyOrders] = useState(125);

  const rows = useMemo(() => {
    const starter = monthlyGmv * 0.02;
    const global = 9 + monthlyGmv * 0.01;
    const growth = 29 + monthlyGmv * 0.005;
    const studio = 79;
    const bestGalx = Math.min(starter, global, growth, studio);
    const bestPlan =
      bestGalx === studio
        ? "Studio ($79/mo · 0%)"
        : bestGalx === growth
          ? "Growth ($29/mo · 0.5%)"
          : bestGalx === global
            ? "Global ($9/mo · 1%)"
            : "Starter ($0/mo · 2%)";
    const bestPlanKey =
      bestGalx === studio
        ? "studio"
        : bestGalx === growth
          ? "growth"
          : bestGalx === global
            ? "global"
            : "starter";

    const platforms = [
      { name: `MEOW96 (${bestPlan})`, monthly: bestGalx, highlight: true, note: "0%–2% direct storefront + built-in SEO/llms.txt" },
      { name: "MEOW96 Marketplace (/discover)", monthly: monthlyGmv * 0.045, highlight: false, note: "4.5% flat organic marketplace orders" },
      { name: "Shopify Basic + Typical Apps", monthly: 39 + 120, highlight: false, note: "$39/mo plan + ~$120/mo digital/bio/SEO apps" },
      { name: "Etsy (6.5% + listings)", monthly: monthlyGmv * 0.065 + monthlyOrders * 0.2, highlight: false, note: "Before 12%–15% forced Offsite Ads" },
      { name: "Gumroad (10% flat)", monthly: monthlyGmv * 0.1, highlight: false, note: "10% direct cut (30% on Gumroad Discover)" },
      { name: "Patreon (10% blended)", monthly: monthlyGmv * 0.1, highlight: false, note: "8%–12% recurring membership cut" },
      { name: "TCGplayer (~12.75%)", monthly: monthlyGmv * 0.1275, highlight: false, note: "10.25%–12.75% blended marketplace commission" },
      { name: "Bandcamp (15% digital)", monthly: monthlyGmv * 0.15, highlight: false, note: "15% digital share (10% after $5k)" },
    ];
    const maxSavingsAnnual = Math.max(0, (monthlyGmv * 0.1 - bestGalx) * 12);
    return { platforms, bestGalx, bestPlan, bestPlanKey, maxSavingsAnnual };
  }, [monthlyGmv, monthlyOrders]);

  return (
    <div className="space-y-6">
      <div className="grid gap-5 rounded-2xl border border-border bg-card p-6 sm:grid-cols-2">
        <div>
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="tool-gmv-input" className="font-semibold text-foreground">
              Monthly Gross Sales (GMV)
            </label>
            <span className="font-mono text-sm font-bold text-primary">{usd(monthlyGmv)}/mo</span>
          </div>
          <input
            id="tool-gmv-input"
            type="range"
            min={500}
            max={50000}
            step={250}
            value={monthlyGmv}
            onChange={(e) => setMonthlyGmv(Number(e.target.value))}
            aria-label="Monthly gross sales volume"
            className="mt-2 w-full accent-primary cursor-pointer"
          />
        </div>
        <div>
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="tool-orders-input" className="font-semibold text-foreground">
              Monthly Orders
            </label>
            <span className="font-mono text-sm font-bold text-primary">{monthlyOrders} orders/mo</span>
          </div>
          <input
            id="tool-orders-input"
            type="range"
            min={10}
            max={2000}
            step={10}
            value={monthlyOrders}
            onChange={(e) => setMonthlyOrders(Number(e.target.value))}
            aria-label="Monthly orders count"
            className="mt-2 w-full accent-primary cursor-pointer"
          />
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-border bg-card shadow-xs">
        <table className="w-full border-collapse text-start text-sm">
          <thead>
            <tr className="border-b border-border bg-background-lighter">
              <th scope="col" className="px-5 py-3 text-start text-xs font-semibold uppercase text-muted-foreground">Platform</th>
              <th scope="col" className="px-5 py-3 text-start text-xs font-semibold uppercase text-muted-foreground">Monthly Cost</th>
              <th scope="col" className="px-5 py-3 text-start text-xs font-semibold uppercase text-muted-foreground">Annual Cost</th>
              <th scope="col" className="px-5 py-3 text-start text-xs font-semibold uppercase text-muted-foreground">Notes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.platforms.map((p) => (
              <tr key={p.name} className={p.highlight ? "bg-accent/35 font-semibold" : ""}>
                <th scope="row" className="px-5 py-3.5 text-start text-xs text-foreground">{p.name}</th>
                <td className="px-5 py-3.5 font-mono text-xs text-foreground">{usd(p.monthly)}/mo</td>
                <td className="px-5 py-3.5 font-mono text-xs text-primary">{usd(p.monthly * 12)}/yr</td>
                <td className="px-5 py-3.5 text-xs text-muted-foreground">{p.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-primary/30 bg-accent/35 p-5 sm:flex-row sm:items-center">
        <div>
          <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-primary">
            OPTIMAL MEOW96 TIER: {rows.bestPlan}
          </div>
          <p className="mt-1 text-sm font-bold text-foreground">
            Save {usd(rows.maxSavingsAnnual)}/year vs. a 10% creator platform
          </p>
        </div>
        <Link
          to={buildAttributedSignupUrl({
            plan: rows.bestPlanKey,
            source: "tool_marketplace_fee",
            medium: "free_tool",
            campaign: "marketplace-fee-calculator",
          })}
          onClick={() =>
            trackSeoConversionClick({
              surface: "tool_marketplace_fee",
              campaign: "marketplace-fee-calculator",
              ctaLabel: `Claim ${rows.bestPlan}`,
              plan: rows.bestPlanKey,
            })
          }
          className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-primary px-5 text-xs font-semibold text-primary-foreground shadow-xs hover:opacity-90"
        >
          Lock In {usd(rows.bestGalx)}/mo Rate Free
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}

function TcgBulkTool() {
  const [skuCount, setSkuCount] = useState(10000);
  const [monthlyCardSales, setMonthlyCardSales] = useState(8000);

  const metrics = useMemo(() => {
    const galxPublish = calculateGraduatedPublishCost(skuCount);
    const flatEtsyPublish = skuCount * 0.2;
    const tcgplayerAnnualCommission = monthlyCardSales * 0.1275 * 12;
    const galxAnnualStudio = 79 * 12;
    const annualMarginGain = Math.max(0, tcgplayerAnnualCommission - galxAnnualStudio);
    return {
      galxPublish,
      avgPerCard: skuCount > 0 ? galxPublish / skuCount : 0,
      flatEtsyPublish,
      publishSaved: Math.max(0, flatEtsyPublish - galxPublish),
      annualMarginGain,
    };
  }, [monthlyCardSales, skuCount]);

  return (
    <div className="space-y-6">
      <div className="grid gap-5 rounded-2xl border border-border bg-card p-6 sm:grid-cols-2">
        <div>
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="tool-tcg-skus" className="font-semibold text-foreground">
              Total Cards / SKUs to Publish
            </label>
            <span className="font-mono text-sm font-bold text-primary">
              {skuCount.toLocaleString()} SKUs
            </span>
          </div>
          <input
            id="tool-tcg-skus"
            type="range"
            min={100}
            max={50000}
            step={100}
            value={skuCount}
            onChange={(e) => setSkuCount(Number(e.target.value))}
            aria-label="Total trading card SKUs to publish"
            className="mt-2 w-full accent-primary cursor-pointer"
          />
        </div>
        <div>
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="tool-tcg-sales" className="font-semibold text-foreground">
              Monthly Direct Card Sales
            </label>
            <span className="font-mono text-sm font-bold text-primary">
              {usd(monthlyCardSales)}/mo
            </span>
          </div>
          <input
            id="tool-tcg-sales"
            type="range"
            min={500}
            max={50000}
            step={500}
            value={monthlyCardSales}
            onChange={(e) => setMonthlyCardSales(Number(e.target.value))}
            aria-label="Monthly card sales volume"
            className="mt-2 w-full accent-primary cursor-pointer"
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-primary/30 bg-accent/35 p-5">
          <div className="font-mono text-[10px] font-semibold uppercase text-primary">
            MEOW96 GRADUATED PUBLISH TOTAL
          </div>
          <div className="mt-1 text-2xl font-bold text-primary">{usd(metrics.galxPublish, 2)}</div>
          <p className="mt-1 text-xs text-muted-foreground">
            Effective {usd(metrics.avgPerCard, 4)}/card · Drafts &amp; edits $0
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-5">
          <div className="font-mono text-[10px] uppercase text-muted-foreground">
            FLAT $0.20 LISTING COST SAVED
          </div>
          <div className="mt-1 text-2xl font-bold text-foreground">{usd(metrics.publishSaved)}</div>
          <p className="mt-1 text-xs text-muted-foreground">
            vs. {usd(metrics.flatEtsyPublish)} at $0.20/listing
          </p>
        </div>
        <div className="rounded-2xl border border-border bg-card p-5">
          <div className="font-mono text-[10px] uppercase text-muted-foreground">
            ANNUAL COMMISSION SAVED (VS 12.75%)
          </div>
          <div className="mt-1 text-2xl font-bold text-success">{usd(metrics.annualMarginGain)}/yr</div>
          <p className="mt-1 text-xs text-muted-foreground">
            On MEOW96 Studio ($79/mo · 0% direct)
          </p>
        </div>
      </div>
    </div>
  );
}

function StoreHandleCheckerTool() {
  const [rawInput, setRawInput] = useState("");
  const slug = normalizeHandleInput(rawInput);
  const [status, setStatus] = useState<"idle" | "checking" | "available" | "taken" | "ready">("idle");

  useEffect(() => {
    if (!slug || slug.length < 3) {
      setStatus("idle");
      return;
    }
    let active = true;
    setStatus("checking");
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/v1/cms/slugs/check?slug=${encodeURIComponent(slug)}`);
        if (!active) return;
        if (res.ok) {
          const data = (await res.json()) as { available?: boolean };
          setStatus(data.available === false ? "taken" : "available");
          return;
        }
      } catch {
        // Offline / static preview fallback
      }
      if (active) setStatus("ready");
    }, 280);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [slug]);

  const claimHref = buildAttributedSignupUrl({
    handle: slug || undefined,
    plan: "starter",
    source: "tool_handle_checker",
    medium: "free_tool",
    campaign: "store-handle-checker",
  });

  return (
    <div className="rounded-2xl border border-border bg-card p-6 shadow-xs sm:p-8">
      <label
        htmlFor="handle-checker-input"
        className="block font-mono text-xs font-semibold uppercase tracking-wider text-primary"
      >
        Type your brand, game studio, or shop name
      </label>
      <div className="mt-3 flex flex-col gap-3 sm:flex-row">
        <div className="flex flex-1 items-center overflow-hidden rounded-xl border border-border bg-background focus-within:ring-2 focus-within:ring-ring">
          <span className="shrink-0 border-r border-border bg-muted/50 px-3 py-3 font-mono text-xs text-muted-foreground">
            https://meow96.shop/store/
          </span>
          <input
            id="handle-checker-input"
            type="text"
            value={rawInput}
            onChange={(e) => setRawInput(e.target.value)}
            placeholder="midnight-press"
            aria-label="Desired storefront handle"
            className="h-11 w-full min-w-0 bg-transparent px-3 font-mono text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
        <Link
          to={claimHref}
          onClick={() =>
            trackSeoConversionClick({
              surface: "tool_handle_checker",
              campaign: "store-handle-checker",
              ctaLabel: "Claim Handle Free",
              handleProvided: Boolean(slug),
            })
          }
          className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-6 text-xs font-semibold text-primary-foreground shadow-xs hover:opacity-90"
        >
          Claim Handle Free
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>

      {slug.length >= 3 && (
        <div className="mt-4 rounded-xl border border-border bg-background-lighter p-4 text-xs">
          <div className="flex items-center gap-2 font-semibold text-foreground">
            {status === "checking" && (
              <>
                <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
                Checking availability for <span className="font-mono">meow96.shop/store/{slug}</span>...
              </>
            )}
            {(status === "available" || status === "ready") && (
              <>
                <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
                <span className="font-mono text-primary">meow96.shop/store/{slug}</span> is ready to claim!
              </>
            )}
            {status === "taken" && (
              <>
                <XCircle className="h-4 w-4 text-destructive" aria-hidden="true" />
                <span className="font-mono">{slug}</span> is already claimed—try{" "}
                <button
                  type="button"
                  onClick={() => setRawInput(`${slug}-shop`)}
                  className="font-mono underline text-primary cursor-pointer"
                >
                  {slug}-shop
                </button>{" "}
                or{" "}
                <button
                  type="button"
                  onClick={() => setRawInput(`${slug}-hq`)}
                  className="font-mono underline text-primary cursor-pointer"
                >
                  {slug}-hq
                </button>
                .
              </>
            )}
          </div>
          <div className="mt-3 grid gap-2 font-mono text-[11px] text-muted-foreground sm:grid-cols-3">
            <div>Store: /store/{slug}</div>
            <div>Link-in-Bio: /store/{slug}/bio</div>
            <div>Apps &amp; Games: /store/{slug}/apps</div>
            <div>eBooks: /store/{slug}/ebooks</div>
            <div>Audio/Video: /store/{slug}/media</div>
            <div>AI Discovery: /store/{slug}/llms.txt</div>
          </div>
        </div>
      )}
    </div>
  );
}

export function ToolDetailPage() {
  const { slug = "" } = useParams<{ slug: string }>();
  const tool = useMemo(() => getPseoTool(slug), [slug]);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  usePageSeo(
    useMemo(() => {
      if (!tool) return NOT_FOUND_SEO_META;
      const canonicalPath = `/tools/${encodeURIComponent(tool.slug)}`;
      const canonicalUrl = `https://meow96.shop${canonicalPath}`;
      const nodes: Record<string, unknown>[] = [
        {
          "@type": "WebApplication",
          name: tool.title,
          description: tool.metaDescription,
          url: canonicalUrl,
          applicationCategory: "FinanceApplication",
          operatingSystem: "Web",
          offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
          speakable: {
            "@type": "SpeakableSpecification",
            cssSelector: ["h1", "[data-aeo-tldr]"],
          },
        },
      ];
      const faqLd = buildFaqPageJsonLd(tool.faqs);
      if (faqLd) nodes.push(faqLd);

      return {
        title: `${tool.title} | MEOW96`,
        description: tool.metaDescription,
        canonicalPath,
        robots: INDEX_ROBOTS,
        ogType: "website" as const,
        keywords: tool.keywords,
        jsonLd: nodes,
      };
    }, [tool]),
  );

  if (!tool) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <PublicHeader />
        <main className="mx-auto max-w-3xl px-4 py-20 text-center sm:px-6">
          <h1 className="text-2xl font-bold text-foreground">Tool Not Found</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            We couldn&apos;t find a free tool matching &ldquo;{slug}&rdquo;.
          </p>
          <Link
            to={ROUTES.tools}
            className="mt-6 inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground"
          >
            View All Free Tools
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </main>
        <PublicFooter />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="skip-links">
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
      </div>

      <PublicHeader />

      <main id="main-content" tabIndex={-1} className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14">
        <Breadcrumbs
          items={[
            { label: "Free Tools", to: ROUTES.tools },
            { label: tool.h1 },
          ]}
          className="mb-6"
        />

        <section className="rounded-3xl border border-border bg-card p-6 shadow-xs sm:p-10">
          <span className="inline-flex items-center rounded-md bg-accent px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-accent-foreground">
            {tool.badge}
          </span>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-foreground sm:text-4xl">
            {tool.h1}
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            {tool.subtitle}
          </p>
          <div className="mt-6 rounded-2xl border border-primary/25 bg-accent/35 p-4">
            <div className="flex items-start gap-2.5">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <p data-aeo-tldr="true" className="text-xs leading-relaxed text-foreground sm:text-sm">
                {tool.verdictTldr}
              </p>
            </div>
          </div>
        </section>

        <section aria-label={tool.h1} className="mt-8">
          {tool.slug === "marketplace-fee-calculator" && <MarketplaceFeeTool />}
          {tool.slug === "tcg-bulk-listing-cost-calculator" && <TcgBulkTool />}
          {tool.slug === "store-handle-checker" && <StoreHandleCheckerTool />}
          {tool.slug === "game-revenue-calculator" && <GameRevenueCalculator />}
          {tool.slug === "store-readiness-grader" && <StoreReadinessGrader />}
        </section>

        <InstantSignupCaptureBar
          className="mt-12"
          eyebrow="PUT THESE SAVINGS TO WORK"
          headline="Claim your MEOW96 storefront free"
          subheadline="Launch in 60 seconds with direct Stripe payouts, 0%–2% direct fees, and full SEO/GEO built in."
          ctaLabel="Start Free on MEOW96"
          source="tool_detail_capture"
          campaign={tool.slug}
        />

        {/* FAQ (100% DOM parity) */}
        <section aria-labelledby="tool-faq-heading" className="mt-12">
          <h2 id="tool-faq-heading" className="text-xl font-bold text-foreground sm:text-2xl">
            Frequently Asked Questions
          </h2>
          <div className="mt-5 divide-y divide-border rounded-2xl border border-border bg-card">
            {tool.faqs.map((faq, idx) => {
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
                      className={cn(
                        "h-4 w-4 shrink-0 text-muted-foreground transition-transform",
                        isOpen && "rotate-180",
                      )}
                      aria-hidden="true"
                    />
                  </button>
                  <div
                    hidden={!isOpen}
                    className="px-5 pb-4 text-xs leading-relaxed text-muted-foreground sm:text-sm"
                  >
                    {faq.answer}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Other Free Tools + Solutions */}
        <section aria-label="More free tools" className="mt-12 border-t border-border pt-8">
          <h2 className="text-lg font-bold text-foreground">More Free Calculators &amp; Vertical Blueprints</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            {PSEO_TOOLS.filter((t) => t.slug !== tool.slug).map((other) => (
              <Link
                key={other.slug}
                to={ROUTES.toolDetail(other.slug)}
                className="rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40"
              >
                <span className="font-mono text-[10px] font-semibold uppercase text-primary">
                  {other.badge}
                </span>
                <div className="mt-1 text-sm font-semibold text-foreground">{other.h1}</div>
                <div className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary">
                  Open tool <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </div>
              </Link>
            ))}
          </div>
        </section>
      </main>

      <StickyConversionBar
        headline="Lock in 0%–2% direct storefront fees & direct Stripe payouts free"
        ctaLabel="Claim Free Storefront"
        source="sticky_tool"
        campaign={tool.slug}
      />

      <PublicFooter extraBottomPadding />
    </div>
  );
}
