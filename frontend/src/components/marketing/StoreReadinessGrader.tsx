// [LAYER: UI]
// Interactive 60-second Storefront & Indie Game Margin/GEO Independence Grader (/tools/store-readiness-grader).
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, CheckCircle2, ShieldCheck, Sparkles, TriangleAlert } from "lucide-react";
import {
  buildAttributedSignupUrl,
  trackSeoConversionClick,
} from "@/lib/seo-attribution";

interface AuditCriterion {
  id: string;
  label: string;
  weight: number;
  fixTitle: string;
  fixDetail: string;
}

const AUDIT_CRITERIA: AuditCriterion[] = [
  {
    id: "low_fee",
    label: "I pay 2% or less in direct platform fees (not 6.5%–30% commissions)",
    weight: 22,
    fixTitle: "Eliminate 6.5%–30% commission leakage",
    fixDetail: "Move repeat buyers to GALX Starter ($0/mo, 2%) or Studio ($79/mo, 0% direct) and keep up to 98%–100% of every sale.",
  },
  {
    id: "direct_payouts",
    label: "Customer payments settle directly to my bank/Stripe with zero reserve holds",
    weight: 18,
    fixTitle: "Switch to Direct Stripe Connect Express payouts",
    fixDetail: "Eliminate 30–90 day marketplace payout reserves across 40+ countries with direct Stripe Checkout settlement.",
  },
  {
    id: "owned_domain",
    label: "I own my customer email list and custom domain without competitor ads",
    weight: 16,
    fixTitle: "Claim an owned storefront URL & custom domain",
    fixDetail: "Start free at meow96.shop/store/your-brand and attach your custom domain on Global ($9/mo) with automatic SSL and full CSV export.",
  },
  {
    id: "unified_cart",
    label: "Physical goods, local pickup, digital files, memberships & apps share one cart",
    weight: 14,
    fixTitle: "Consolidate 4–5 paid plugins into one unified cart",
    fixDetail: "Stop paying $95–$200/mo for separate Shopify/Linktree/Patreon/Gumroad apps—MEOW96 unifies every format natively.",
  },
  {
    id: "geo_ready",
    label: "My storefront publishes Schema.org JSON-LD, sitemap.xml & /llms.txt for AI search",
    weight: 16,
    fixTitle: "Unlock Google + ChatGPT/Perplexity GEO traffic",
    fixDetail: "Every GALX storefront ships automatic edge canonicals, Product/FAQ JSON-LD, sitemap.xml, and per-storefront llms.txt.",
  },
  {
    id: "interactive_play",
    label: "Fans can launch interactive browser demos, audio previews, or eBook previews in 1 click",
    weight: 14,
    fixTitle: "Add instant browser play & persistent media previews",
    fixDetail: "Boost dwell time and checkout conversion with sandboxed HTML5/WASM/Three.js micro-apps, HD audio dock, and EPUB reader.",
  },
];

export function StoreReadinessGrader() {
  const [checked, setChecked] = useState<Record<string, boolean>>({
    owned_domain: true,
  });

  const result = useMemo(() => {
    let score = 0;
    const gaps: AuditCriterion[] = [];
    for (const c of AUDIT_CRITERIA) {
      if (checked[c.id]) {
        score += c.weight;
      } else {
        gaps.push(c);
      }
    }
    const grade =
      score >= 90 ? "A" : score >= 75 ? "B" : score >= 55 ? "C" : score >= 35 ? "D" : "F";
    return { score, grade, gaps };
  }, [checked]);

  function toggle(id: string) {
    setChecked((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  const signupHref = buildAttributedSignupUrl({
    plan: "starter",
    source: "tool_store_readiness_grader",
    medium: "free_tool",
    campaign: `readiness-grade-${result.grade.toLowerCase()}`,
  });

  return (
    <div className="rounded-2xl border border-border bg-card p-6 shadow-xs sm:p-8">
      <div className="grid gap-8 lg:grid-cols-[1.2fr_0.8fr]">
        <div>
          <h2 className="text-base font-bold text-foreground">
            Check every item that is true for your current store or game platform:
          </h2>
          <div className="mt-4 space-y-2.5">
            {AUDIT_CRITERIA.map((c) => {
              const isChecked = Boolean(checked[c.id]);
              return (
                <label
                  key={c.id}
                  htmlFor={`grader-${c.id}`}
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-xs transition-colors ${
                    isChecked
                      ? "border-primary/40 bg-primary/5 text-foreground"
                      : "border-border bg-background text-muted-foreground hover:bg-muted/40"
                  }`}
                >
                  <input
                    id={`grader-${c.id}`}
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => toggle(c.id)}
                    className="mt-0.5 h-4 w-4 rounded border-input accent-primary cursor-pointer"
                  />
                  <span className="flex-1 leading-relaxed text-foreground">
                    {c.label}{" "}
                    <span className="font-mono text-[10px] text-muted-foreground">(+{c.weight} pts)</span>
                  </span>
                </label>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-primary/30 bg-gradient-to-br from-background via-card to-accent/35 p-6">
          <div>
            <div className="flex items-center justify-between">
              <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-primary">
                INDEPENDENCE &amp; GEO SCORE
              </span>
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-primary font-mono text-lg font-bold text-primary-foreground">
                {result.grade}
              </span>
            </div>
            <div className="mt-2 font-mono text-3xl font-bold text-foreground">
              {result.score} <span className="text-sm font-normal text-muted-foreground">/ 100</span>
            </div>
            <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary transition-all duration-300"
                style={{ width: `${result.score}%` }}
              />
            </div>

            <div className="mt-5">
              {result.gaps.length === 0 ? (
                <div className="flex items-start gap-2 rounded-xl border border-success/30 bg-success/10 p-3 text-xs text-foreground">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                  <span>
                    Top-tier independence! Launch on GALX Studio ($79/mo, 0% direct) to lock in every advantage in one Rust-powered stack.
                  </span>
                </div>
              ) : (
                <>
                  <p className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase text-foreground">
                    <TriangleAlert className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    Top {Math.min(3, result.gaps.length)} Revenue &amp; SEO Leaks Found:
                  </p>
                  <ul className="mt-2.5 space-y-2 text-xs">
                    {result.gaps.slice(0, 3).map((gap) => (
                      <li key={gap.id} className="rounded-lg border border-border bg-background/80 p-2.5">
                        <div className="font-semibold text-foreground">{gap.fixTitle}</div>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">{gap.fixDetail}</p>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          </div>

          <div className="mt-6 border-t border-border pt-4">
            <p className="mb-3 flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <ShieldCheck className="h-3.5 w-3.5 text-success" aria-hidden="true" />
              GALX Starter ($0/mo) scores 100/100 out of the box.
            </p>
            <Link
              to={signupHref}
              onClick={() =>
                trackSeoConversionClick({
                  surface: "tool_store_readiness_grader",
                  campaign: `readiness-grade-${result.grade.toLowerCase()}`,
                  ctaLabel: "Fix All Gaps Free on GALX",
                  plan: "starter",
                })
              }
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-xs font-semibold text-primary-foreground shadow-xs hover:opacity-90"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Fix All {result.gaps.length > 0 ? `${result.gaps.length} ` : ""}Gaps Free on GALX
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
