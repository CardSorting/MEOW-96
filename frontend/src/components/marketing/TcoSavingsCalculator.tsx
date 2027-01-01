// [LAYER: UI]
import { useCallback, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Calculator, Cpu, ShoppingBag } from "lucide-react";
import { useI18n } from "@/i18n/context";
import { cn } from "@/lib/format";
import {
  buildAttributedSignupUrl,
  trackSeoConversionClick,
} from "@/lib/seo-attribution";

type CalculatorMode = "commerce" | "inference";

export function TcoSavingsCalculator({
  defaultMode = "commerce",
  competitorSlug,
}: {
  defaultMode?: CalculatorMode;
  competitorSlug?: string;
}) {
  const { t, meta } = useI18n();
  const [mode, setMode] = useState<CalculatorMode>(defaultMode);
  const [monthlyGmv, setMonthlyGmv] = useState(3500);
  const [monthlyRequestsK, setMonthlyRequestsK] = useState(2500); // in thousands (2.5M)
  const [reuseRatePct, setReuseRatePct] = useState(38);

  const usdFmt = useMemo(
    () =>
      new Intl.NumberFormat(meta.bcp47, {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 0,
      }),
    [meta.bcp47],
  );
  const compactFmt = useMemo(
    () => new Intl.NumberFormat(meta.bcp47, { notation: "compact" }),
    [meta.bcp47],
  );
  const decimalFmt = useMemo(
    () =>
      new Intl.NumberFormat(meta.bcp47, {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      }),
    [meta.bcp47],
  );

  const formatUsd = useCallback((amount: number) => usdFmt.format(amount), [usdFmt]);
  const formatCompact = useCallback((value: number) => compactFmt.format(value), [compactFmt]);
  const formatDecimal = useCallback((value: number) => decimalFmt.format(value), [decimalFmt]);

  const commerceMetrics = useMemo(() => {
    const galxStarter = monthlyGmv * 0.02;
    const galxGrowth = 29 + monthlyGmv * 0.005;
    const galxStudio = 79;
    const bestGalxCost = Math.min(galxStarter, galxGrowth, galxStudio);
    const bestPlan =
      bestGalxCost === galxStudio
        ? t("marketing.tco.planLabel", { name: "Studio", price: formatUsd(79), fee: "0%" })
        : bestGalxCost === galxGrowth
          ? t("marketing.tco.planLabel", { name: "Growth", price: formatUsd(29), fee: "0.5%" })
          : t("marketing.tco.planLabel", { name: "Starter", price: formatUsd(0), fee: "2%" });

    const shopifyWithApps = 39 + 120; // Basic $39 + typical digital/membership/bio apps
    const etsyFees = monthlyGmv * 0.065 + 25;
    const gumroadFees = monthlyGmv * 0.1;
    const bandcampFees = monthlyGmv * 0.15;
    const patreonFees = monthlyGmv * 0.1;
    const tcgplayerFees = monthlyGmv * 0.1275;
    const stanStoreFees = 99;
    const kofiFees = monthlyGmv * 0.05;
    const itchFees = monthlyGmv * 0.1;

    const bestPlanKey =
      bestGalxCost === galxStudio
        ? "studio"
        : bestGalxCost === galxGrowth
          ? "growth"
          : "starter";

    const competitorCost =
      competitorSlug === "shopify"
        ? shopifyWithApps
        : competitorSlug === "etsy"
          ? etsyFees
          : competitorSlug === "gumroad"
            ? gumroadFees
            : competitorSlug === "bandcamp"
              ? bandcampFees
              : competitorSlug === "patreon"
                ? patreonFees
                : competitorSlug === "tcgplayer"
                  ? tcgplayerFees
                  : competitorSlug === "stan-store"
                    ? stanStoreFees
                    : competitorSlug === "kofi"
                      ? kofiFees
                      : competitorSlug === "itch-io"
                        ? itchFees
                        : Math.max(shopifyWithApps, gumroadFees);

    const competitorLabel =
      competitorSlug === "shopify"
        ? t("marketing.tco.compShopify", { price: formatUsd(159) })
        : competitorSlug === "etsy"
          ? t("marketing.tco.compEtsy")
          : competitorSlug === "gumroad"
            ? t("marketing.tco.compGumroad")
            : competitorSlug === "bandcamp"
              ? "Bandcamp (15% digital cut)"
              : competitorSlug === "patreon"
                ? "Patreon (8%–12% Pro/Premium)"
                : competitorSlug === "tcgplayer"
                  ? "TCGplayer (~12.75% blended fee)"
                  : competitorSlug === "stan-store"
                    ? "Stan Store Pro ($99/mo)"
                    : competitorSlug === "kofi"
                      ? "Ko-fi (5% platform fee)"
                      : competitorSlug === "itch-io"
                        ? "Itch.io (10% default share)"
                        : t("marketing.tco.compDefault");

    const monthlySavings = Math.max(0, competitorCost - bestGalxCost);
    return {
      bestGalxCost,
      bestPlan,
      bestPlanKey,
      competitorCost,
      competitorLabel,
      monthlySavings,
      annualSavings: monthlySavings * 12,
    };
  }, [competitorSlug, formatUsd, monthlyGmv, t]);

  const inferenceMetrics = useMemo(() => {
    const totalRequests = monthlyRequestsK * 1000;
    const baselineCostPer1k = 1.8; // illustrative blended token cost ($1.80 / 1k requests)
    const baselineSpend = (totalRequests / 1000) * baselineCostPer1k;
    const avoidedCalls = Math.round(totalRequests * (reuseRatePct / 100));
    const monthlySavings = baselineSpend * (reuseRatePct / 100);
    return {
      totalRequests,
      baselineSpend,
      avoidedCalls,
      monthlySavings,
      annualSavings: monthlySavings * 12,
    };
  }, [monthlyRequestsK, reuseRatePct]);

  return (
    <section
      aria-labelledby="tco-calculator-heading"
      className="rounded-3xl border border-border bg-card p-6 shadow-xs sm:p-8"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-primary">
            <Calculator className="h-3.5 w-3.5" aria-hidden="true" />
            {t("marketing.tco.eyebrow")}
          </p>
          <h2 id="tco-calculator-heading" className="mt-1 text-xl font-bold text-foreground">
            {t("marketing.tco.title")}
          </h2>
        </div>

        <div className="inline-flex rounded-xl border border-border bg-background p-1">
          <button
            type="button"
            onClick={() => setMode("commerce")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
              mode === "commerce"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
            {t("marketing.tco.modeCommerce")}
          </button>
          <button
            type="button"
            onClick={() => setMode("inference")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
              mode === "inference"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
            {t("marketing.tco.modeInference")}
          </button>
        </div>
      </div>

      {mode === "commerce" ? (
        <div className="mt-6 grid gap-6 lg:grid-cols-[1.2fr_1fr] lg:items-center">
          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="tco-gmv-slider" className="font-medium text-foreground">
                  {t("marketing.tco.monthlyGmv")}
                </label>
                <span className="font-mono text-sm font-bold text-primary">
                  {t("marketing.tco.perMo", { amount: formatUsd(monthlyGmv) })}
                </span>
              </div>
              <input
                id="tco-gmv-slider"
                type="range"
                min={500}
                max={25000}
                step={250}
                value={monthlyGmv}
                onChange={(e) => setMonthlyGmv(Number(e.target.value))}
                className="mt-2 w-full accent-primary cursor-pointer"
              />
              <div className="mt-1 flex justify-between font-mono text-[10px] text-muted-foreground">
                <span>{t("marketing.tco.perMo", { amount: formatUsd(500) })}</span>
                <span>{t("marketing.tco.perMo", { amount: formatUsd(12500) })}</span>
                <span>{t("marketing.tco.perMo", { amount: formatUsd(25000) })}</span>
              </div>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {t("marketing.tco.bestTierNote", { plan: commerceMetrics.bestPlan })}
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-border bg-background-lighter p-4">
              <div className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                {commerceMetrics.competitorLabel}
              </div>
              <div className="mt-1 text-xl font-bold text-foreground">
                {t("marketing.tco.perMo", { amount: formatUsd(commerceMetrics.competitorCost) })}
              </div>
            </div>
            <div className="rounded-2xl border border-primary/30 bg-accent/40 p-4">
              <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-primary">
                {t("marketing.tco.estAnnualSavings")}
              </div>
              <div className="mt-1 text-xl font-bold text-primary">
                {t("marketing.tco.perYr", { amount: formatUsd(commerceMetrics.annualSavings) })}
              </div>
              <div className="mt-0.5 text-[11px] text-muted-foreground">
                {t("marketing.tco.galxCost", { amount: formatUsd(commerceMetrics.bestGalxCost) })}
              </div>
            </div>
            <div className="sm:col-span-2">
              <Link
                to={buildAttributedSignupUrl({
                  plan: commerceMetrics.bestPlanKey,
                  source: "tco_calculator",
                  medium: "calculator_cta",
                  campaign: competitorSlug || "commerce_tco",
                })}
                onClick={() =>
                  trackSeoConversionClick({
                    surface: "tco_calculator",
                    campaign: competitorSlug || "commerce_tco",
                    ctaLabel: `Keep ${formatUsd(commerceMetrics.annualSavings)}/yr — Start Free on MEOW96`,
                    plan: commerceMetrics.bestPlanKey,
                  })
                }
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-xs transition-opacity hover:opacity-90"
              >
                <span>
                  Keep {formatUsd(commerceMetrics.annualSavings)}/yr — Start Free on MEOW96
                </span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-[1.2fr_1fr] lg:items-center">
          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="tco-req-slider" className="font-medium text-foreground">
                  {t("marketing.tco.monthlyRequests")}
                </label>
                <span className="font-mono text-sm font-bold text-primary">
                  {t("marketing.tco.millionsPerMo", { count: formatDecimal(monthlyRequestsK / 1000) })}
                </span>
              </div>
              <input
                id="tco-req-slider"
                type="range"
                min={100}
                max={20000}
                step={100}
                value={monthlyRequestsK}
                onChange={(e) => setMonthlyRequestsK(Number(e.target.value))}
                className="mt-2 w-full accent-primary cursor-pointer"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="tco-hit-slider" className="font-medium text-foreground">
                  {t("marketing.tco.reuseRate")}
                </label>
                <span className="font-mono text-sm font-bold text-primary">{reuseRatePct}%</span>
              </div>
              <input
                id="tco-hit-slider"
                type="range"
                min={10}
                max={75}
                step={1}
                value={reuseRatePct}
                onChange={(e) => setReuseRatePct(Number(e.target.value))}
                className="mt-2 w-full accent-primary cursor-pointer"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-border bg-background-lighter p-4">
              <div className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                {t("marketing.tco.callsAvoided")}
              </div>
              <div className="mt-1 text-xl font-bold text-foreground">
                {t("marketing.tco.perMo", { amount: formatCompact(inferenceMetrics.avoidedCalls) })}
              </div>
            </div>
            <div className="rounded-2xl border border-primary/30 bg-accent/40 p-4">
              <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-primary">
                {t("marketing.tco.estTokenSavings")}
              </div>
              <div className="mt-1 text-xl font-bold text-primary">
                {t("marketing.tco.perYr", { amount: formatUsd(inferenceMetrics.annualSavings) })}
              </div>
              <div className="mt-0.5 text-[11px] text-muted-foreground">
                {t("marketing.tco.monthlySaved", { amount: formatUsd(inferenceMetrics.monthlySavings) })}
              </div>
            </div>
            <div className="sm:col-span-2">
              <Link
                to={buildAttributedSignupUrl({
                  plan: "starter",
                  archetype: "business",
                  source: "tco_calculator",
                  medium: "inference_calculator_cta",
                  campaign: competitorSlug || "inference_tco",
                })}
                onClick={() =>
                  trackSeoConversionClick({
                    surface: "tco_calculator",
                    campaign: competitorSlug || "inference_tco",
                    ctaLabel: `Save ${formatUsd(inferenceMetrics.annualSavings)}/yr — Launch GALXAI Gateway`,
                    plan: "starter",
                  })
                }
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-xs transition-opacity hover:opacity-90"
              >
                <span>
                  Save {formatUsd(inferenceMetrics.annualSavings)}/yr — Launch GALXAI Gateway Free
                </span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
