// [LAYER: UI]
import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  CloudDownload,
  CreditCard,
  Flame,
  PackageCheck,
  Sparkles,
  Truck,
} from "lucide-react";
import { ROUTES } from "@/lib/routes";

type ActivityCategory = "all" | "drops" | "payouts" | "shipping" | "digital";

interface ShowcaseActivity {
  id: string;
  category: Exclude<ActivityCategory, "all">;
  badge: string;
  store: string;
  headline: string;
  detail: string;
  metric: string;
  mikanNote: string;
}

const ACTIVITIES: ShowcaseActivity[] = [
  {
    id: "drop-ceramics",
    category: "drops",
    badge: "Flash Drop",
    store: "@kanso-roast",
    headline: "Limited ceramic pour-over drop cleared with zero oversell",
    detail: "Priority-fair checkout locked variant inventory atomically so every paid buyer got their exact cup.",
    metric: "0 oversells",
    mikanNote: "Not a single double-sold mug on my watch~!",
  },
  {
    id: "payout-artist",
    category: "payouts",
    badge: "Direct Payout",
    store: "@sora-ink",
    headline: "Print bundle + gift card settled directly to creator Stripe",
    detail: "Promo code, tax preview, and exact line-item accounting balanced to the penny on every receipt.",
    metric: "0¢ drift",
    mikanNote: "You keep the creme — straight to your bank!",
  },
  {
    id: "shipping-local",
    category: "shipping",
    badge: "Shipping & Local",
    store: "@mikan-bakery",
    headline: "Saturday pastry route dispatched alongside carrier labels",
    detail: "Quoted carrier rates with BYOC shipping and routed local neighborhood drops with live stop tracking.",
    metric: "BYOC + Local",
    mikanNote: "Warm pastries + live driver tracking = happy buyers :3",
  },
  {
    id: "digital-downloads",
    category: "digital",
    badge: "Digital Downloads",
    store: "@drift-press",
    headline: "Digital artbook entitlement unlocked right after checkout",
    detail: "Buyers checked out physical prints and instant digital downloads together in a single unified cart.",
    metric: "Instant file",
    mikanNote: "One cart for physical goods and digital downloads!",
  },
];

const FILTERS: Array<{ id: ActivityCategory; label: string; icon: typeof Sparkles }> = [
  { id: "all", label: "All Activity", icon: Sparkles },
  { id: "drops", label: "Flash Drops", icon: Flame },
  { id: "payouts", label: "Direct Payouts", icon: CreditCard },
  { id: "shipping", label: "Shipping & Local", icon: Truck },
  { id: "digital", label: "Digital Downloads", icon: CloudDownload },
];

export function LiveActivityShowcase() {
  const [filter, setFilter] = useState<ActivityCategory>("all");
  const [highPaws, setHighPaws] = useState(96);
  const [purrOverdrive, setPurrOverdrive] = useState(false);

  const visible =
    filter === "all" ? ACTIVITIES : ACTIVITIES.filter((item) => item.category === filter);

  function handleHighPaw() {
    setHighPaws((prev) => {
      const next = prev + 1;
      if (next >= 100) setPurrOverdrive(true);
      return next;
    });
  }

  return (
    <section
      id="activity"
      aria-label="MEOW96 live storefront activity showcase"
      className="scroll-mt-20 border-b border-border bg-[#ffebd2]/55 py-10 dark:bg-[#1a110b]/90 sm:py-14"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        {/* Top Ticker Ribbon */}
        <div className="mb-8 overflow-hidden rounded-full border border-[#f0cfa9] bg-[#fffdf9] py-2 shadow-xs dark:border-[#473020] dark:bg-[#140d08]">
          <div className="meow-ticker-track items-center gap-8 px-4 text-xs font-bold text-[#6e4226] dark:text-[#ffd2a6]">
            {[...ACTIVITIES, ...ACTIVITIES].map((item, idx) => (
              <span key={`${item.id}-${idx}`} className="inline-flex items-center gap-2 whitespace-nowrap">
                <span className="h-2 w-2 rounded-full bg-[#ff6b1a]" aria-hidden="true" />
                <span className="font-mono text-[11px] uppercase tracking-wider text-[#c94600] dark:text-[#ffb340]">
                  {item.badge}
                </span>
                <span className="text-foreground">{item.store}</span>
                <span className="opacity-80">· {item.metric}</span>
              </span>
            ))}
          </div>
        </div>

        {/* Main Activity Header + Mikan Builder Narrator */}
        <div className="grid gap-6 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
          <div className="rounded-[24px] border-2 border-[#ff8533]/35 bg-[#140d08] p-6 text-[#fff7ed] shadow-[0_24px_54px_-28px_rgba(20,13,8,0.85)]">
            <div className="flex items-start gap-4">
              <img
                src="/mascots/meow96-builder.webp"
                alt="Mikan showcasing live MEOW96 storefront activity"
                width={88}
                height={88}
                loading="lazy"
                decoding="async"
                className="h-20 w-20 shrink-0 rounded-2xl border-2 border-[#ff8533]/70 object-cover sm:h-24 sm:w-24"
              />
              <div className="min-w-0">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ff8533]/20 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#ffb340]">
                  <PackageCheck className="h-3 w-3" aria-hidden="true" />
                  MEOW96 Activity Desk
                </span>
                <h2 className="meow-font-studio mt-1.5 text-2xl font-bold leading-tight text-[#fff7ed]">
                  {purrOverdrive
                    ? "Purr Overdrive Engaged!"
                    : "See what independent shops ship on MEOW96."}
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-[#d6b89c] sm:text-sm">
                  {purrOverdrive
                    ? "100+ high-paws reached! Mikan boosted the storefront console — drops, payouts, and local routes are purring smoothly."
                    : "Physical goods, flash drops, local pickup & delivery routes, digital downloads, and direct Stripe payouts — all working together."}
                </p>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#ff8533]/20 pt-4">
              <button
                type="button"
                onClick={handleHighPaw}
                className="inline-flex items-center gap-2 rounded-full bg-[#ff6b1a] px-4 py-2 text-xs font-bold text-white shadow-sm transition-transform hover:scale-[1.03] active:scale-95 cursor-pointer"
              >
                <span>High-Paw Mikan</span>
                <span className="rounded-full bg-[#2b1608]/30 px-2 py-0.5 font-mono text-[11px] tabular-nums">
                  {highPaws} 🐾
                </span>
              </button>
              <Link
                to={ROUTES.discover}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#ffb340] hover:underline"
              >
                <span>Discover Storefronts</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>

          {/* Filterable Activity Showcase Cards */}
          <div>
            <div className="mb-4 flex flex-wrap items-center gap-2" role="tablist" aria-label="Filter showcase activity">
              {FILTERS.map(({ id, label, icon: Icon }) => {
                const active = filter === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilter(id)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                      active
                        ? "border-primary bg-primary text-primary-foreground shadow-xs"
                        : "border-border bg-card text-muted-foreground hover:border-[#ff6b1a] hover:text-foreground"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {visible.map((item) => (
                <article
                  key={item.id}
                  className="galx-card-glow flex flex-col justify-between rounded-[20px] border border-border bg-card p-4 shadow-xs"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full bg-accent px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-accent-foreground">
                        {item.badge}
                      </span>
                      <span className="font-mono text-[11px] font-bold tabular-nums text-primary">
                        {item.metric}
                      </span>
                    </div>
                    <h3 className="meow-font-studio mt-2 text-sm font-bold leading-snug text-foreground">
                      {item.headline}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      {item.detail}
                    </p>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/70 pt-2.5 text-[11px]">
                    <span className="font-mono font-semibold text-foreground">{item.store}</span>
                    <span className="truncate italic text-muted-foreground">
                      &ldquo;{item.mikanNote}&rdquo;
                    </span>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
