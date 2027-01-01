// [LAYER: UI]
import { useEffect, useId, useState } from "react";
import { Check, ChevronDown, ChevronUp, Copy, CreditCard, Sparkles, Tag, X } from "lucide-react";
import { getBillingPlans } from "@/api/billing";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import { ROUTES } from "@/lib/routes";
import { formatFeeRate, redirectOrNotify } from "@/lib/stripe-redirect";
import type {
  BillingInterval,
  StorefrontMonetizationPlan,
  SubscribeTierResponse,
} from "@/types/galx";

const FALLBACK_TIERS: Array<{
  code: string;
  tier: string;
  name: string;
  tagline: string;
  monthly_price_cents: number;
  annual_monthly_price_cents: number;
  platform_fee_bps: number;
  highlighted: boolean;
  features: string[];
}> = [
  {
    code: "starter",
    tier: "free",
    name: "Starter",
    tagline: "Launch your first storefront free — no card required",
    monthly_price_cents: 0,
    annual_monthly_price_cents: 0,
    platform_fee_bps: 200,
    highlighted: false,
    features: ["1 storefront included", "Up to 25 products", "Instant Stripe payouts"],
  },
  {
    code: "global",
    tier: "global",
    name: "Global",
    tagline: "Custom domain & multi-currency for growing brands",
    monthly_price_cents: 900,
    annual_monthly_price_cents: 700,
    platform_fee_bps: 150,
    highlighted: false,
    features: ["1 storefront + custom domain", "Unlimited products", "Multi-currency pricing"],
  },
  {
    code: "growth",
    tier: "standard",
    name: "Growth",
    tagline: "Lower fees and up to 2 isolated storefronts",
    monthly_price_cents: 2900,
    annual_monthly_price_cents: 2300,
    platform_fee_bps: 100,
    highlighted: true,
    features: ["Up to 2 storefronts", "1.0% platform fee", "Paid memberships & PPV"],
  },
  {
    code: "studio",
    tier: "pro",
    name: "Studio",
    tagline: "Multi-brand scale with lowest 0.5% platform fee",
    monthly_price_cents: 7900,
    annual_monthly_price_cents: 6300,
    platform_fee_bps: 50,
    highlighted: false,
    features: ["Up to 5 storefronts", "0.5% platform fee", "Expanded R2 storage & team"],
  },
];

function normalizePlanCode(raw?: string | null): string {
  const clean = (raw ?? "").trim().toLowerCase();
  if (!clean || clean === "free" || clean === "starter") return "starter";
  if (clean === "global" || clean === "creator" || clean === "international") return "global";
  if (clean === "standard" || clean === "growth") return "growth";
  if (clean === "pro" || clean === "studio" || clean === "scale") return "studio";
  return "starter";
}

interface TierSelectionPanelProps {
  initialPlan?: string | null;
  initialBilling?: BillingInterval;
  initialPromoCode?: string | null;
  checkoutReturnPath?: string;
  checkoutCanceled?: boolean;
  compact?: boolean;
  onSubscribed: (res: SubscribeTierResponse) => void;
}

const ONBOARDING_PROMO_KEY = "galx_onboarding_promo";

function loadOnboardingPromo(initial?: string | null): string {
  const fromProp = (initial ?? "").trim().toUpperCase();
  if (fromProp) return fromProp;
  if (typeof sessionStorage === "undefined") return "";
  try {
    return (sessionStorage.getItem(ONBOARDING_PROMO_KEY) ?? "").trim().toUpperCase();
  } catch {
    return "";
  }
}

export function TierSelectionPanel({
  initialPlan,
  initialBilling = "annual",
  initialPromoCode,
  checkoutReturnPath = ROUTES.onboarding,
  checkoutCanceled = false,
  compact = false,
  onSubscribed,
}: TierSelectionPanelProps) {
  const { activateTierSubscription, refreshSession } = useAuth();
  const { toast } = useToast();
  const { t, formatMoney } = useI18n();
  const promoInputId = useId();

  const [promoCode, setPromoCode] = useState<string>(() => loadOnboardingPromo(initialPromoCode));
  const [promoApplied, setPromoApplied] = useState<string>(() => loadOnboardingPromo(initialPromoCode));
  const [promoExpanded, setPromoExpanded] = useState<boolean>(() => Boolean(loadOnboardingPromo(initialPromoCode)));
  const [promoCopied, setPromoCopied] = useState(false);

  const isVipGrowthPromo = promoApplied.startsWith("GALXVIP");

  const [interval, setInterval] = useState<BillingInterval>(initialBilling);
  const [selectedCode, setSelectedCode] = useState<string>(() =>
    loadOnboardingPromo(initialPromoCode).startsWith("GALXVIP") ? "growth" : normalizePlanCode(initialPlan),
  );
  const [plans, setPlans] = useState<StorefrontMonetizationPlan[]>([]);
  const [busyCode, setBusyCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function persistPromoCode(next: string) {
    if (typeof sessionStorage === "undefined") return;
    try {
      if (next) {
        sessionStorage.setItem(ONBOARDING_PROMO_KEY, next);
      } else {
        sessionStorage.removeItem(ONBOARDING_PROMO_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }

  function handleApplyOnboardingPromo() {
    const clean = promoCode.trim().toUpperCase();
    if (!clean) return;
    if (!/^[A-Z0-9_-]{3,64}$/.test(clean)) {
      setError("Promo codes may only contain letters, numbers, hyphens, or underscores.");
      return;
    }
    setError(null);
    setPromoApplied(clean);
    setPromoCode(clean);
    persistPromoCode(clean);
    if (clean.startsWith("GALXVIP")) {
      setSelectedCode("growth");
    }
    toast({
      kind: "success",
      title: `Promo code ${clean} ready`,
      description: clean.startsWith("GALXVIP")
        ? "Growth plan selected — enter this code on the Stripe Checkout screen for 1 year free."
        : "Enter this code on the Stripe Checkout screen to apply your discount.",
    });
  }

  function handleClearOnboardingPromo() {
    setPromoApplied("");
    setPromoCode("");
    setPromoCopied(false);
    persistPromoCode("");
  }

  async function handleCopyPromo() {
    if (!promoApplied || typeof navigator === "undefined" || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(promoApplied);
      setPromoCopied(true);
      setTimeout(() => setPromoCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  }

  useEffect(() => {
    let active = true;
    void getBillingPlans()
      .then((res) => {
        if (active && Array.isArray(res?.plans)) {
          setPlans(res.plans.filter((p) => p.self_serve));
        }
      })
      .catch(() => {
        // Fallback tiers already rendered cleanly
      });
    return () => {
      active = false;
    };
  }, []);

  const displayPlans = plans.length > 0 ? plans : FALLBACK_TIERS;

  async function handleSelectAndActivate(code: string) {
    setError(null);
    setBusyCode(code);
    const isFree = code === "starter" || code === "free";
    try {
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      const sep = checkoutReturnPath.includes("?") ? "&" : "?";
      const successUrl = origin
        ? `${origin}${checkoutReturnPath}${sep}checkout=success&session_id={CHECKOUT_SESSION_ID}`
        : undefined;
      const cancelUrl = origin
        ? `${origin}${checkoutReturnPath}${sep}checkout=canceled`
        : undefined;

      const res = await activateTierSubscription({
        plan: isFree ? "free" : code,
        interval,
        ...(isFree ? {} : { success_url: successUrl, cancel_url: cancelUrl }),
      });

      if (res.activated) {
        await refreshSession().catch(() => undefined);
        toast({
          kind: "success",
          title: isFree ? "Free Starter plan activated!" : "Subscription activated!",
          description: "Your account is ready — now let's launch your storefront.",
        });
        onSubscribed(res);
        return;
      }

      if (res.requires_checkout && res.checkout_url) {
        redirectOrNotify(
          res.checkout_url,
          res.mode ?? "live",
          `Redirecting to Stripe Checkout for ${code}`,
          toast,
          () => {
            void refreshSession().finally(() => onSubscribed(res));
          },
        );
        return;
      }

      // Fallback if backend returned neither activated nor checkout_url
      await refreshSession().catch(() => undefined);
      onSubscribed(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not activate plan right now.";
      setError(msg);
      toast({
        kind: "error",
        title: "Plan activation failed",
        description: msg,
      });
    } finally {
      setBusyCode(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-foreground">
            {t("console.ext.billing.choosePlanTitle")}
          </h3>
          <p className="text-xs text-muted-foreground">
            Start free in one click or activate a paid tier immediately with Stripe.
          </p>
        </div>
        <div className="inline-flex rounded-lg border border-border bg-muted/50 p-0.5 text-xs">
          <button
            type="button"
            aria-pressed={interval === "monthly"}
            onClick={() => setInterval("monthly")}
            className={`rounded-md px-2.5 py-1 font-medium cursor-pointer ${
              interval === "monthly"
                ? "bg-card text-foreground shadow-2xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {t("console.ext.billing.monthly")}
          </button>
          <button
            type="button"
            aria-pressed={interval === "annual"}
            onClick={() => setInterval("annual")}
            className={`rounded-md px-2.5 py-1 font-medium cursor-pointer ${
              interval === "annual"
                ? "bg-card text-foreground shadow-2xs"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {t("console.ext.billing.annualSave")}
          </button>
        </div>
      </div>

      {checkoutCanceled && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300/60 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200"
        >
          <span>{t("console.ext.billing.checkoutCanceled")}</span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            loading={busyCode === "starter"}
            disabled={busyCode !== null}
            onClick={() => void handleSelectAndActivate("starter")}
          >
            {t("console.ext.billing.continueFree")}
          </Button>
        </div>
      )}

      <div className="rounded-xl border border-border bg-muted/25 px-3.5 py-2.5">
        {promoApplied ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex min-w-0 items-center gap-2">
              <Tag className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-medium text-foreground">
                  Promo code ready:{" "}
                  <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-300">
                    {promoApplied}
                  </span>
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {isVipGrowthPromo
                    ? "Select Growth below and paste this code in Stripe Checkout for 1 year free ($0.00 due today)."
                    : "Click Subscribe below and enter this code on the Stripe Checkout screen."}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void handleCopyPromo()}
              >
                <Copy className="mr-1 h-3 w-3" aria-hidden="true" />
                {promoCopied ? "Copied" : "Copy code"}
              </Button>
              <button
                type="button"
                aria-label="Remove promo code"
                onClick={handleClearOnboardingPromo}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground hover:bg-background hover:text-destructive cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <button
              type="button"
              aria-expanded={promoExpanded}
              onClick={() => setPromoExpanded((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline cursor-pointer"
            >
              <Tag className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Have a VIP or promo code?</span>
              {promoExpanded ? (
                <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
              )}
            </button>
            {promoExpanded && (
              <div className="flex flex-wrap gap-2">
                <label htmlFor={promoInputId} className="sr-only">
                  VIP or promo code
                </label>
                <Input
                  id={promoInputId}
                  placeholder="Enter VIP or promo code (e.g. GALXVIP-...)"
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleApplyOnboardingPromo();
                    }
                  }}
                  className="min-w-[200px] flex-1 font-mono text-sm uppercase tracking-wide"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!promoCode.trim()}
                  onClick={handleApplyOnboardingPromo}
                >
                  Apply code
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      <div
        className={`grid gap-3 ${
          compact ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1 sm:grid-cols-2"
        }`}
      >
        {displayPlans.map((plan) => {
          const isFree = plan.monthly_price_cents === 0;
          const isSelected = selectedCode === plan.code;
          const isVipMatch = isVipGrowthPromo && plan.code === "growth";
          const priceCents =
            interval === "annual" ? plan.annual_monthly_price_cents : plan.monthly_price_cents;

          return (
            <div
              key={plan.code}
              onClick={() => setSelectedCode(plan.code)}
              className={`flex flex-col justify-between rounded-xl border p-3.5 transition-colors cursor-pointer ${
                isSelected
                  ? "border-primary bg-primary/5 ring-1 ring-primary"
                  : "border-border bg-card hover:bg-muted/40"
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-foreground">{plan.name}</span>
                  {isVipMatch ? (
                    <Badge tone="success">VIP 1 Year Free</Badge>
                  ) : isFree ? (
                    <Badge tone="success">{t("store.checkout.free")}</Badge>
                  ) : plan.highlighted ? (
                    <Badge tone="primary">{t("console.ext.billing.popular")}</Badge>
                  ) : null}
                </div>
                <div className="flex items-baseline gap-1">
                  <span className="font-mono text-xl font-bold text-foreground">
                    {formatMoney(priceCents)}
                  </span>
                  <span className="text-[11px] text-muted-foreground">/mo</span>
                  <span className="ms-auto font-mono text-[11px] text-primary">
                    {t("console.ext.billing.platformFee", { rate: formatFeeRate(plan.platform_fee_bps) })}
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground">{plan.tagline}</p>
                <ul className="space-y-1 border-t border-border pt-2 text-[11px] text-foreground">
                  {plan.features.slice(0, 3).map((feat) => (
                    <li key={feat} className="flex items-start gap-1.5">
                      <Check
                        className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-400"
                        aria-hidden="true"
                      />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-3 pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant={isSelected || isFree ? "primary" : "outline"}
                  className="w-full"
                  loading={busyCode === plan.code}
                  disabled={busyCode !== null}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedCode(plan.code);
                    void handleSelectAndActivate(plan.code);
                  }}
                >
                  {isFree ? (
                    <>
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      {t("console.ext.billing.continueFree")}
                    </>
                  ) : (
                    <>
                      <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                      {t("console.ext.billing.subscribeTo", { plan: plan.name })}
                    </>
                  )}
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      {error && (
        <p role="alert" className="text-xs font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
