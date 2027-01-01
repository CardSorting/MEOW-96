// [LAYER: UI]
import { useState } from "react";
import {
  ArrowRight,
  ChevronDown,
  CloudDownload,
  CreditCard,
  Flame,
  Moon,
  Rocket,
  Store,
  Sun,
  Truck,
} from "lucide-react";
import { Link } from "react-router-dom";
import { MascotCallout } from "@/components/marketing/MascotCallout";
import { Meow96Mark } from "@/components/ui/Meow96Mark";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import { ROUTES } from "@/lib/routes";
import { LANDING_IMAGES } from "./landingImages";

const MOBILE_CAPABILITY_TABS = [
  {
    id: "drops",
    label: "Flash Drops",
    icon: Flame,
    metric: "Zero Oversell · Promo Codes",
    title: "Your Own Shop, Drop-Ready",
    summary:
      "Sell products with variants, bundles, saved-for-later carts, and atomic stock reservations so limited drops never oversell.",
  },
  {
    id: "payouts",
    label: "Payouts",
    icon: CreditCard,
    metric: "Direct Stripe · Exact Refunds",
    title: "Direct Payouts & Gift Cards",
    summary:
      "Get paid straight to your Stripe account, issue gift cards and store credit, and run exact line-item refunds and returns.",
  },
  {
    id: "shipping",
    label: "Shipping",
    icon: Truck,
    metric: "BYOC Labels · Local Routes",
    title: "Carrier Shipping & Local Delivery",
    summary:
      "Connect your own carrier for live rates and labels, or dispatch local pickup and delivery routes with live tracking.",
  },
  {
    id: "digital",
    label: "Digital",
    icon: CloudDownload,
    metric: "1 Cart · Instant Access",
    title: "Digital Downloads & Self-Service",
    summary:
      "Sell digital files alongside physical items in one cart, with instant download links, order receipts, and 19 languages.",
  },
] as const;

const MOBILE_FAQ = [
  {
    q: "What can I sell on MEOW96?",
    a: "Physical products, variants, bundles, local pickup & delivery, digital downloads, gift cards, and store credit — all in one unified cart.",
  },
  {
    q: "How do payouts work?",
    a: "Payments settle directly to your connected Stripe account, with built-in exact line-item refunds and return handling.",
  },
  {
    q: "Can I start as a private draft?",
    a: "Yes! Start free as a private draft, customize your storefront, and export your orders and customer list anytime.",
  },
] as const;

export function MobileLandingPage() {
  const { t } = useI18n();
  const { settings, principal, updateSettings } = useAuth();
  const [activeTabId, setActiveTabId] = useState<(typeof MOBILE_CAPABILITY_TABS)[number]["id"]>("drops");
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const isDark = settings.themeMode === "dark";
  const activeTab =
    MOBILE_CAPABILITY_TABS.find((tab) => tab.id === activeTabId) ?? MOBILE_CAPABILITY_TABS[0];
  const signInTo = `${ROUTES.consoleAuth}?tab=login`;
  const createStoreTo = principal ? ROUTES.consoleOverview : `${ROUTES.consoleAuth}?tab=signup`;

  return (
    <div className="meow-studio-wall min-h-screen bg-[#fff6e8] text-[#2b1608] dark:bg-[#140d08] dark:text-[#fff7ed]">
      <div className="skip-links">
        <a href="#main-content" className="skip-link">
          {t("a11y.skipToMain")}
        </a>
      </div>

      {/* Compact Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#f0cfa9] bg-[#fff6e8]/95 backdrop-blur-md dark:border-[#473020] dark:bg-[#140d08]/95">
        <div className="mx-auto flex h-14 max-w-md items-center justify-between gap-2 px-4">
          <Link
            to={ROUTES.home}
            className="flex min-h-[44px] items-center gap-2 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ea580c]"
          >
            <Meow96Mark size={30} />
            <span className="meow-font-studio text-base font-bold tracking-tight">
              MEOW<span className="text-[#ff6b1a]">96</span>
            </span>
          </Link>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label={t("console.toggleThemeAria")}
              onClick={() => updateSettings({ themeMode: isDark ? "light" : "dark" })}
              className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full border border-[#f0cfa9] bg-[#fffdf9] text-[#2b1608] active:scale-95 dark:border-[#473020] dark:bg-[#1d130d] dark:text-[#fff7ed] cursor-pointer"
            >
              {isDark ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
            </button>

            <Link
              to={signInTo}
              className="inline-flex min-h-[40px] items-center rounded-full bg-[#c94600] px-4 text-xs font-bold text-white active:scale-95 dark:bg-[#ff8533] dark:text-[#1a0d05]"
            >
              {t("landing.nav.signIn")}
            </Link>
          </div>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-md space-y-5 px-4 pb-12 pt-4"
      >
        {/* Distilled Mobile Merchant Hero */}
        <section className="overflow-hidden rounded-3xl border-2 border-[#f0cfa9] bg-[#fffdf9] shadow-xs dark:border-[#473020] dark:bg-[#1d130d]">
          <div className="aspect-video w-full overflow-hidden bg-[#ffebd2] dark:bg-[#140d08]">
            <img
              src={LANDING_IMAGES.mobileHeroStore}
              alt="Warm sunlit studio table with a MEOW96 mobile storefront beside a parcel and ceramic cup"
              width={1280}
              height={720}
              className="h-full w-full object-cover"
            />
          </div>

          <div className="p-5 text-center">
            <h1 className="meow-font-studio text-[26px] font-bold leading-[1.1] tracking-tight">
              {t("landing.hero.titleLead")}{" "}
              <span className="text-[#c94600] dark:text-[#ff8533]">
                {t("landing.hero.titleAccent")}
              </span>
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#6e4226] dark:text-[#d6b89c]">
              Physical goods, local delivery, digital downloads, and direct Stripe payouts. Start
              free as a private draft.
            </p>

            <div className="mt-4 space-y-2">
              <Link
                to={createStoreTo}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full bg-[#c94600] px-5 text-sm font-bold text-white shadow-sm active:scale-[0.985] dark:bg-[#ff8533] dark:text-[#1a0d05]"
              >
                <Rocket className="h-4 w-4" aria-hidden="true" />
                <span>{principal ? t("landing.nav.openConsole") : t("landing.cta.startSellingFree")}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                to={ROUTES.discover}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-[#f0cfa9] bg-[#fff6e8] px-5 text-xs font-bold text-[#2b1608] dark:border-[#473020] dark:bg-[#140d08] dark:text-[#fff7ed]"
              >
                <Store className="h-4 w-4 text-[#c94600] dark:text-[#ff8533]" aria-hidden="true" />
                <span>Discover Storefronts</span>
              </Link>
            </div>
          </div>
        </section>

        {/* Hosting & Sandbox Quick Switch */}
        <section className="grid grid-cols-3 gap-2">
          <Link
            to={ROUTES.cloud}
            className="rounded-2xl border border-[#f0cfa9] bg-[#fffdf9] p-3 text-center text-xs font-bold text-[#2b1608] dark:border-[#473020] dark:bg-[#1d130d] dark:text-[#fff7ed]"
          >
            <span className="block font-mono text-[10px] text-[#c94600] dark:text-[#ff8533]">HOSTED</span>
            <span>Cloud</span>
          </Link>
          <Link
            to={ROUTES.openSource}
            className="rounded-2xl border border-[#f0cfa9] bg-[#fffdf9] p-3 text-center text-xs font-bold text-[#2b1608] dark:border-[#473020] dark:bg-[#1d130d] dark:text-[#fff7ed]"
          >
            <span className="block font-mono text-[10px] text-[#c94600] dark:text-[#ff8533]">0% FEE</span>
            <span>Self-Host</span>
          </Link>
          <Link
            to={ROUTES.playground}
            className="rounded-2xl border border-[#f0cfa9] bg-[#fffdf9] p-3 text-center text-xs font-bold text-[#2b1608] dark:border-[#473020] dark:bg-[#1d130d] dark:text-[#fff7ed]"
          >
            <span className="block font-mono text-[10px] text-[#c94600] dark:text-[#ff8533]">LIVE</span>
            <span>Sandbox</span>
          </Link>
        </section>

        {/* Interactive Mikan Mascot Callout */}
        <MascotCallout
          pose="welcome"
          tone="creme"
          eyebrow="Meet Mikan · MEOW96"
          title="Own your shop, keep your buyers!"
          message="Tap Mikan for a playful headpat — sell physical goods, local pickup, and digital downloads with direct Stripe payouts."
        />

        {/* Real Backend Capability Switcher */}
        <section className="rounded-3xl border border-[#f0cfa9] bg-[#fffdf9] p-4 shadow-xs dark:border-[#473020] dark:bg-[#1d130d]">
          <div className="grid grid-cols-2 gap-1.5" role="tablist" aria-label="MEOW96 capabilities">
            {MOBILE_CAPABILITY_TABS.map(({ id, label, icon: Icon }) => {
              const active = id === activeTabId;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTabId(id)}
                  className={`flex items-center justify-center gap-1.5 rounded-2xl px-3 py-2 text-xs font-bold cursor-pointer ${
                    active
                      ? "bg-[#c94600] text-white dark:bg-[#ff8533] dark:text-[#1a0d05]"
                      : "bg-[#ffebd2]/60 text-[#6e4226] dark:bg-[#140d08] dark:text-[#d6b89c]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-4 rounded-2xl bg-[#140d08] p-4 text-[#fff7ed]">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#ffb340]">
              {activeTab.metric}
            </span>
            <h2 className="meow-font-studio mt-1 text-lg font-bold">{activeTab.title}</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-[#d6b89c]">{activeTab.summary}</p>
          </div>
        </section>

        {/* Distilled Mobile FAQ */}
        <section className="space-y-2">
          {MOBILE_FAQ.map((item, idx) => {
            const open = openFaq === idx;
            return (
              <div
                key={item.q}
                className="overflow-hidden rounded-2xl border border-[#f0cfa9] bg-[#fffdf9] dark:border-[#473020] dark:bg-[#1d130d]"
              >
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpenFaq(open ? null : idx)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left text-xs font-bold cursor-pointer"
                >
                  <span>{item.q}</span>
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-[#c94600] transition-transform dark:text-[#ff8533] ${
                      open ? "rotate-180" : ""
                    }`}
                  />
                </button>
                {open && (
                  <div className="border-t border-[#f0cfa9]/70 px-4 py-3 text-xs leading-relaxed text-[#6e4226] dark:border-[#473020] dark:text-[#d6b89c]">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </section>

        <footer className="pt-2 text-center font-mono text-[11px] text-[#6e4226] dark:text-[#d6b89c]">
          MEOW96 · Independent Storefronts &amp; Direct Payouts
        </footer>
      </main>
    </div>
  );
}
