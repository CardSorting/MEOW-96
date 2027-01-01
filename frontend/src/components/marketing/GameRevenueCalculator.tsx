// [LAYER: UI]
// Interactive Indie Game & Playable Micro-App Revenue Split Calculator (GALX Direct/Discover vs. Steam, App Store, Itch.io, Patreon).
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Gamepad2, Sparkles } from "lucide-react";
import {
  buildAttributedSignupUrl,
  trackSeoConversionClick,
} from "@/lib/seo-attribution";

function usd(n: number): string {
  return `$${Math.round(n).toLocaleString("en-US")}`;
}

export function GameRevenueCalculator() {
  const [unitPrice, setUnitPrice] = useState(12);
  const [monthlyCopies, setMonthlyCopies] = useState(400);
  const [ostAttachMonthly, setOstAttachMonthly] = useState(800);
  const [directSharePct, setDirectSharePct] = useState(75);

  const calc = useMemo(() => {
    const monthlyGross = unitPrice * monthlyCopies + ostAttachMonthly;
    const annualGross = monthlyGross * 12;
    const directRatio = directSharePct / 100;
    const discoverRatio = 1 - directRatio;

    const galxStarterFee = monthlyGross * (directRatio * 0.02 + discoverRatio * 0.045);
    const galxStudioFee = 79 + monthlyGross * (discoverRatio * 0.045);
    const bestGalxPlan = galxStudioFee < galxStarterFee ? "studio" : "starter";
    const bestGalxFee = Math.min(galxStarterFee, galxStudioFee);

    const itchDefaultFee = monthlyGross * 0.1;
    const patreonFee = monthlyGross * 0.1;
    const appStoreSmallFee = monthlyGross * 0.15;
    const steamFee = monthlyGross * 0.3;

    const rows = [
      {
        name: bestGalxPlan === "studio" ? "GALX Studio ($79/mo + 0% direct / 4.5% /discover)" : "GALX Starter ($0/mo + 2% direct / 4.5% /discover)",
        monthlyFee: bestGalxFee,
        annualNet: (monthlyGross - bestGalxFee) * 12,
        effectivePct: monthlyGross > 0 ? (bestGalxFee / monthlyGross) * 100 : 0,
        highlight: true,
      },
      {
        name: "Itch.io (10% default open rev-share)",
        monthlyFee: itchDefaultFee,
        annualNet: (monthlyGross - itchDefaultFee) * 12,
        effectivePct: 10,
        highlight: false,
      },
      {
        name: "Patreon Pro (10% blended cut)",
        monthlyFee: patreonFee,
        annualNet: (monthlyGross - patreonFee) * 12,
        effectivePct: 10,
        highlight: false,
      },
      {
        name: "Apple / Google Small Business (15% IAP)",
        monthlyFee: appStoreSmallFee,
        annualNet: (monthlyGross - appStoreSmallFee) * 12,
        effectivePct: 15,
        highlight: false,
      },
      {
        name: "Steam / Standard App Store (30% cut)",
        monthlyFee: steamFee,
        annualNet: (monthlyGross - steamFee) * 12,
        effectivePct: 30,
        highlight: false,
      },
    ];

    const annualSavingsVsSteam = Math.max(0, (steamFee - bestGalxFee) * 12);
    const annualSavingsVsItch = Math.max(0, (itchDefaultFee - bestGalxFee) * 12);

    return {
      monthlyGross,
      annualGross,
      bestGalxPlan,
      rows,
      annualSavingsVsSteam,
      annualSavingsVsItch,
    };
  }, [unitPrice, monthlyCopies, ostAttachMonthly, directSharePct]);

  const signupHref = buildAttributedSignupUrl({
    archetype: "artist",
    theme: "cine-noir",
    plan: calc.bestGalxPlan,
    source: "tool_game_revenue_calculator",
    medium: "free_tool",
    campaign: "game-revenue-calculator",
  });

  return (
    <div className="rounded-2xl border border-border bg-card p-6 shadow-xs sm:p-8">
      <div className="grid gap-6 md:grid-cols-2">
        <div>
          <label htmlFor="game-unit-price" className="flex items-center justify-between text-xs font-semibold text-foreground">
            <span>Game / Micro-App Unlock Price</span>
            <span className="font-mono text-primary">{usd(unitPrice)}</span>
          </label>
          <input
            id="game-unit-price"
            type="range"
            min={2}
            max={60}
            step={1}
            value={unitPrice}
            onChange={(e) => setUnitPrice(Number(e.target.value))}
            className="mt-2 w-full accent-primary cursor-pointer"
          />
        </div>

        <div>
          <label htmlFor="game-monthly-copies" className="flex items-center justify-between text-xs font-semibold text-foreground">
            <span>Monthly Paid Unlocks / Copies</span>
            <span className="font-mono text-primary">{monthlyCopies.toLocaleString("en-US")}/mo</span>
          </label>
          <input
            id="game-monthly-copies"
            type="range"
            min={25}
            max={5000}
            step={25}
            value={monthlyCopies}
            onChange={(e) => setMonthlyCopies(Number(e.target.value))}
            className="mt-2 w-full accent-primary cursor-pointer"
          />
        </div>

        <div>
          <label htmlFor="game-ost-attach" className="flex items-center justify-between text-xs font-semibold text-foreground">
            <span>Monthly OST, Artbook &amp; Merch Revenue</span>
            <span className="font-mono text-primary">{usd(ostAttachMonthly)}/mo</span>
          </label>
          <input
            id="game-ost-attach"
            type="range"
            min={0}
            max={15000}
            step={100}
            value={ostAttachMonthly}
            onChange={(e) => setOstAttachMonthly(Number(e.target.value))}
            className="mt-2 w-full accent-primary cursor-pointer"
          />
        </div>

        <div>
          <label htmlFor="game-direct-share" className="flex items-center justify-between text-xs font-semibold text-foreground">
            <span>Direct Storefront Traffic vs. /discover</span>
            <span className="font-mono text-primary">{directSharePct}% direct / {100 - directSharePct}% /discover</span>
          </label>
          <input
            id="game-direct-share"
            type="range"
            min={0}
            max={100}
            step={5}
            value={directSharePct}
            onChange={(e) => setDirectSharePct(Number(e.target.value))}
            className="mt-2 w-full accent-primary cursor-pointer"
          />
        </div>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-background-lighter p-4">
          <div className="font-mono text-[10px] uppercase text-muted-foreground">Annual Gross Revenue</div>
          <div className="mt-1 font-mono text-xl font-bold text-foreground">{usd(calc.annualGross)}</div>
        </div>
        <div className="rounded-xl border border-primary/30 bg-accent/35 p-4">
          <div className="font-mono text-[10px] uppercase text-primary">Saved / Year vs. Steam (30%)</div>
          <div className="mt-1 font-mono text-xl font-bold text-foreground">{usd(calc.annualSavingsVsSteam)}</div>
        </div>
        <div className="rounded-xl border border-border bg-background-lighter p-4">
          <div className="font-mono text-[10px] uppercase text-muted-foreground">Saved / Year vs. Itch.io (10%)</div>
          <div className="mt-1 font-mono text-xl font-bold text-success">{usd(calc.annualSavingsVsItch)}</div>
        </div>
      </div>

      <div className="mt-6 overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[520px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-border bg-muted/40">
              <th className="px-4 py-3 font-semibold text-foreground">Distribution Platform</th>
              <th className="px-4 py-3 font-semibold text-foreground">Effective Platform Cut</th>
              <th className="px-4 py-3 font-semibold text-foreground">Platform Fee / Mo</th>
              <th className="px-4 py-3 font-semibold text-foreground">Annual Developer Take-Home*</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {calc.rows.map((row) => (
              <tr key={row.name} className={row.highlight ? "bg-primary/5 font-semibold" : ""}>
                <td className="px-4 py-3 text-foreground">{row.name}</td>
                <td className="px-4 py-3 font-mono text-foreground">{row.effectivePct.toFixed(1)}%</td>
                <td className="px-4 py-3 font-mono text-muted-foreground">{usd(row.monthlyFee)}/mo</td>
                <td className="px-4 py-3 font-mono font-bold text-foreground">{usd(row.annualNet)}/yr</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-5 flex flex-col items-start justify-between gap-4 rounded-xl border border-primary/25 bg-accent/30 p-4 sm:flex-row sm:items-center">
        <div className="flex items-start gap-2.5 text-xs">
          <Gamepad2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <p className="text-foreground">
            <Sparkles className="mr-1 inline h-3.5 w-3.5 text-primary" aria-hidden="true" />
            Optimal GALX tier for this volume:{" "}
            <strong className="uppercase">{calc.bestGalxPlan}</strong>. Launch your Ciné Noir playable studio free and keep up to{" "}
            <strong>{usd(calc.annualSavingsVsSteam)}/yr</strong> more than Steam.
          </p>
        </div>
        <Link
          to={signupHref}
          onClick={() =>
            trackSeoConversionClick({
              surface: "tool_game_revenue_calculator",
              campaign: "game-revenue-calculator",
              ctaLabel: "Launch Indie Studio Free",
              plan: calc.bestGalxPlan,
              archetype: "artist",
            })
          }
          className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-primary px-5 text-xs font-semibold text-primary-foreground shadow-xs hover:opacity-90"
        >
          Launch Indie Studio Free
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
      <p className="mt-3 text-[11px] text-muted-foreground">
        *Excludes standard payment processor fees (~2.9% + $0.30 Stripe card processing) to isolate platform distribution commissions cleanly.
      </p>
    </div>
  );
}
