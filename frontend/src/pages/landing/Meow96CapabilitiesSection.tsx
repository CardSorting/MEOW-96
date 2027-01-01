// [LAYER: UI]
import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BarChart3,
  Check,
  ChevronDown,
  CloudDownload,
  CreditCard,
  Flame,
  Gamepad2,
  Headphones,
  Link2,
  MessageSquareHeart,
  ShieldCheck,
  Sparkles,
  Store,
  Truck,
  X,
} from "lucide-react";
import { MascotCallout } from "@/components/marketing/MascotCallout";
import { ROUTES } from "@/lib/routes";

interface Meow96CapabilitiesSectionProps {
  primaryCtaTo: string;
  isSignedIn: boolean;
}

const CAPABILITIES = [
  {
    icon: Store,
    badge: "Storefront & Catalog",
    title: "Your Branded Shop, Variants & Bundles",
    description:
      "Launch a custom-themed storefront with product variants, bundles, collections, multi-currency price books, real-time stock visibility, and 19 languages (including RTL Arabic) at $0 extra.",
    highlight: "Custom themes · 19 locales",
  },
  {
    icon: Flame,
    badge: "Flash-Drop Safe",
    title: "Optimistic Cart & Zero-Oversell Checkout",
    description:
      "Buyers can save items for later, recover abandoned carts, and apply promo codes while atomic stock reservations protect limited drops so you never oversell a single unit.",
    highlight: "Zero oversells · Cart recovery",
  },
  {
    icon: CreditCard,
    badge: "Direct Payouts",
    title: "Stripe Payouts, Gift Cards & Exact Refunds",
    description:
      "Get paid straight to your Stripe account, issue gift cards and store credit, and process partial line-item refunds, returns, or disputes with exact penny-accurate accounting.",
    highlight: "Direct Stripe · Exact refunds",
  },
  {
    icon: Truck,
    badge: "Shipping & Local",
    title: "Carrier Labels & Local Delivery Routes",
    description:
      "Connect your own shipping carrier to quote rates and buy labels, or offer local pickup and self-delivery routes with driver stop updates and customer tracking links.",
    highlight: "BYOC labels · Local routes",
  },
  {
    icon: CloudDownload,
    badge: "Digital Goods",
    title: "Instant Digital Downloads in One Cart",
    description:
      "Sell digital files and downloadable packs right alongside physical products. Entitlements unlock automatically on settlement so buyers can download immediately from their order receipt.",
    highlight: "Unified cart · Instant access",
  },
  {
    icon: BarChart3,
    badge: "Merchant Ops",
    title: "Customer Self-Service, Analytics & Webhooks",
    description:
      "Give buyers order receipts, address books, 1-click reorder, and self-service cancel while you track revenue, customer LTV, CSV exports, risk controls, and reliable webhooks.",
    highlight: "CSV exports · Customer LTV",
  },
] as const;

const QUARANTINED_EXTENSIONS = [
  {
    icon: Gamepad2,
    title: "Micro-Apps & Browser Games",
    route: "/api/v1/extensions/stores/:slug/micro-apps",
    summary:
      "Publish playable HTML5/WASM demos and micro-apps inside your storefront in an isolated lane.",
    linkTo: ROUTES.play,
    linkLabel: "Explore Arcade",
  },
  {
    icon: Link2,
    title: "Link-in-Bio & NFC Tap-to-Shop",
    route: "/api/v1/extensions/stores/:slug/linktree-nfc",
    summary:
      "Build a bounded 24-link bio page with NFC NDEF tap URLs for pop-ups, studio cards, and events.",
    linkTo: ROUTES.consoleBio,
    linkLabel: "Configure Bio & NFC",
  },
  {
    icon: MessageSquareHeart,
    title: "Paid DMs & Creator Inbox",
    route: "/api/v1/extensions/stores/:slug/paid-dms",
    summary:
      "Accept paid fan inquiries and commissions in a dedicated creator inbox decoupled from order locks.",
    linkTo: ROUTES.consoleMessages,
    linkLabel: "Open Inbox",
  },
  {
    icon: Headphones,
    title: "Music Streaming & Albums",
    route: "/api/v1/extensions/stores/:slug/music",
    summary:
      "Host previewable albums, tracks, and playlists right on your shop without touching checkout speed.",
    linkTo: ROUTES.consoleMedia,
    linkLabel: "Manage Audio",
  },
] as const;

const COMPARISON_ROWS = [
  {
    capability: "Storefront & Ownership",
    meow96: "Your own branded storefront, customer list, and CSV order exports anytime",
    legacy: "Rented marketplace profiles with algorithm limits and buyer lock-in",
  },
  {
    capability: "Checkout & Flash Drops",
    meow96: "Atomic inventory holds prevent oversells and protect paid buyers during spikes",
    legacy: "Oversold drops, stuck carts, and manual apology refunds",
  },
  {
    capability: "Physical, Local & Digital",
    meow96: "Physical goods, BYOC shipping, local delivery routes, and digital downloads in 1 cart",
    legacy: "Separate tools stitched together for shipping, local pickup, and digital files",
  },
  {
    capability: "Refunds, Gift Cards & Credit",
    meow96: "Built-in partial line-item refunds, returns, gift cards, promos, and store credit",
    legacy: "Paid third-party apps required just to run basic promos or store credit",
  },
  {
    capability: "Global Languages & Accessibility",
    meow96: "19 full-parity languages (including RTL Arabic) and WCAG 2.1 AA included",
    legacy: "Expensive translation plugins and inconsistent storefront themes",
  },
] as const;

const DISTILLED_FAQ = [
  {
    q: "What can I sell on MEOW96 right now?",
    a: "You can sell physical products with variants and bundles, local pickup and neighborhood delivery orders, instant digital downloads, gift cards, and promo-discounted bundles — all inside one unified cart and checkout.",
  },
  {
    q: "How do payouts, refunds, and store credit work?",
    a: "Payments settle directly through your connected Stripe account. From your Merchant Console, you can view balances and payouts, process exact line-item refunds or returns, issue store credit, and manage gift cards without rounding drift.",
  },
  {
    q: "How does MEOW96 handle shipping and local delivery?",
    a: "You can plug in your own shipping carrier credentials (BYOC) to quote live rates and buy labels, or build local delivery routes with driver dispatch tokens and live customer order tracking.",
  },
  {
    q: "What happens during a viral drop or flash sale?",
    a: "MEOW96 reserves stock atomically per variant during checkout so two shoppers can never buy the same last item, and paid buyers are prioritized cleanly through settlement.",
  },
  {
    q: "Can I start privately and export my data later?",
    a: "Yes. Start free as a private draft, customize your storefront theme, and export your orders and customer records anytime with zero lock-in.",
  },
] as const;

export function Meow96CapabilitiesSection({
  primaryCtaTo,
  isSignedIn,
}: Meow96CapabilitiesSectionProps) {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <>
      {/* 1. What You Can Sell & Run on MEOW96 */}
      <section
        id="capabilities"
        className="scroll-mt-20 border-b border-border bg-background py-14 sm:py-20"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-wider text-accent-foreground">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Everything Your Shop Needs
            </span>
            <h2 className="meow-font-studio mt-3 text-2xl font-bold tracking-tight text-foreground sm:text-4xl">
              Start small. Keep more of every sale.
            </h2>
            <p className="mt-2.5 text-sm text-muted-foreground sm:text-base">
              Bring what you make or curate — MEOW96 handles your storefront, checkout, inventory,
              shipping, digital delivery, and direct payouts cleanly in one place.
            </p>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {CAPABILITIES.map(({ icon: Icon, badge, title, description, highlight }) => (
              <article
                key={title}
                className="galx-card-glow flex flex-col justify-between rounded-[22px] border border-border bg-card p-5 shadow-xs"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-accent-foreground">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <span className="rounded-full bg-secondary px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-secondary-foreground">
                      {badge}
                    </span>
                  </div>
                  <h3 className="meow-font-studio mt-4 text-lg font-bold leading-snug text-foreground">
                    {title}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                    {description}
                  </p>
                </div>

                <div className="mt-4 rounded-xl border border-border/80 bg-background px-3 py-2 font-mono text-[11px] font-semibold text-primary">
                  {highlight}
                </div>
              </article>
            ))}
          </div>

          {/* Isolated Creator Extensions — Quarantined from Critical Commerce Passes */}
          <div className="mt-10 rounded-[24px] border-2 border-[#f0cfa9] bg-card p-6 shadow-xs dark:border-[#473020]">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-accent px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-accent-foreground">
                  <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                  Quarantined Creator Extensions · Zero Checkout Coupling
                </span>
                <h3 className="meow-font-studio mt-2 text-xl font-bold text-foreground sm:text-2xl">
                  Optional creator experiences, cleanly isolated from checkout.
                </h3>
                <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted-foreground sm:text-sm">
                  Micro-apps &amp; games, Link-in-Bio NFC, Paid DMs, and Music Streaming live in
                  their own quarantined backend modules (<code className="font-mono text-[11px]">/api/v1/extensions/*</code>)
                  with zero shared locks or pools with your cart, inventory, or payouts.
                </p>
              </div>
            </div>

            <div className="mt-5 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
              {QUARANTINED_EXTENSIONS.map(
                ({ icon: Icon, title, route, summary, linkTo, linkLabel }) => (
                  <div
                    key={title}
                    className="flex flex-col justify-between rounded-2xl border border-border bg-background p-4"
                  >
                    <div>
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-accent-foreground">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <h4 className="meow-font-studio mt-3 text-sm font-bold text-foreground">
                        {title}
                      </h4>
                      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                        {summary}
                      </p>
                    </div>
                    <div className="mt-3 space-y-1.5 border-t border-border/70 pt-2.5">
                      <div className="truncate font-mono text-[10px] text-muted-foreground">
                        {route}
                      </div>
                      <Link
                        to={linkTo}
                        className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline"
                      >
                        <span>{linkLabel}</span>
                        <ArrowRight className="h-3 w-3" aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                ),
              )}
            </div>
          </div>

          {/* Mikan Guardian Callout */}
          <div className="mt-10">
            <MascotCallout
              pose="guardian"
              tone="creme"
              eyebrow="Zero-Oversell & Direct Payouts"
              title="Mikan guards your stock, refunds & payouts around the clock."
              message="Every checkout protects your limited inventory from overselling, calculates exact penny-accurate refunds, and sends payouts straight to your Stripe account."
              ctaLabel={isSignedIn ? "Open Merchant Console" : "Start Your Free Draft"}
              ctaTo={primaryCtaTo}
            />
          </div>
        </div>
      </section>

      {/* 2. Why MEOW96 vs. Legacy Multi-Tool Stack */}
      <section
        id="compare"
        className="scroll-mt-20 border-b border-border bg-card/60 py-14 sm:py-20"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <p className="font-mono text-xs font-bold uppercase tracking-wider text-primary">
              ONE COHESIVE STOREFRONT
            </p>
            <h2 className="meow-font-studio mt-2 text-2xl font-bold tracking-tight text-foreground sm:text-4xl">
              MEOW96 vs. Legacy Multi-Tool Stack
            </h2>
          </div>

          <div className="mt-8 overflow-x-auto rounded-[22px] border border-border bg-card shadow-xs">
            <table className="w-full min-w-[600px] border-collapse text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-border bg-background-darker/70 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                  <th className="px-4 py-3.5">Capability</th>
                  <th className="px-4 py-3.5 text-primary">MEOW96</th>
                  <th className="px-4 py-3.5">Legacy Stack</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {COMPARISON_ROWS.map((row) => (
                  <tr key={row.capability} className="galx-row-glow">
                    <td className="px-4 py-3.5 font-bold text-foreground">{row.capability}</td>
                    <td className="bg-accent/35 px-4 py-3.5 font-semibold text-foreground">
                      <span className="inline-flex items-start gap-2">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                        <span>{row.meow96}</span>
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-muted-foreground">
                      <span className="inline-flex items-start gap-2">
                        <X className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
                        <span>{row.legacy}</span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Warm Espresso Final CTA Banner */}
          <div className="mt-10 flex flex-col items-start justify-between gap-5 rounded-[26px] border-2 border-[#ff8533]/35 bg-[#140d08] p-6 text-[#fff7ed] shadow-xl sm:flex-row sm:items-center sm:p-8">
            <div>
              <h3 className="meow-font-studio text-2xl font-bold text-[#fff7ed]">
                Ready to open your MEOW96 storefront?
              </h3>
              <p className="mt-1.5 max-w-xl text-xs text-[#d6b89c] sm:text-sm">
                Start free as a private draft. Add your products, connect Stripe when you are ready,
                and publish on your own terms.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                to={primaryCtaTo}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-[#ff6b1a] px-6 text-xs font-bold text-white shadow-sm transition-transform hover:scale-[1.02]"
              >
                <span>{isSignedIn ? "Open Merchant Console" : "Start Selling Free"}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                to={ROUTES.discover}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-[#ff8533]/40 bg-[#1d130d] px-5 text-xs font-bold text-[#ffd2a6] hover:bg-[#2b1d14]"
              >
                Browse Storefronts
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Distilled Merchant FAQ */}
      <section id="faq" className="scroll-mt-20 bg-background py-14 sm:py-20">
        <div className="mx-auto max-w-3xl px-4 sm:px-6">
          <div className="text-center">
            <p className="font-mono text-xs font-bold uppercase tracking-wider text-primary">
              STRAIGHT ANSWERS
            </p>
            <h2 className="meow-font-studio mt-2 text-2xl font-bold tracking-tight text-foreground sm:text-4xl">
              Frequently Asked Questions
            </h2>
          </div>

          <div className="mt-8 space-y-3">
            {DISTILLED_FAQ.map((item, idx) => {
              const open = openFaq === idx;
              return (
                <div
                  key={item.q}
                  className="overflow-hidden rounded-2xl border border-border bg-card shadow-2xs"
                >
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => setOpenFaq(open ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left cursor-pointer"
                  >
                    <span className="meow-font-studio text-sm font-bold text-foreground sm:text-base">
                      {item.q}
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-primary transition-transform ${
                        open ? "rotate-180" : ""
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  {open && (
                    <div className="border-t border-border/70 px-5 py-4 text-xs leading-relaxed text-muted-foreground sm:text-sm">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </>
  );
}
