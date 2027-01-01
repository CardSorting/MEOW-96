// [LAYER: UI]
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Coins, Loader2, ShieldCheck, Sparkles, Wallet } from "lucide-react";
import { Link } from "react-router-dom";
import { NowPaymentsSubNav } from "@/components/console/NowPaymentsSubNav";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field, Input } from "@/components/ui/Input";
import { useAuth } from "@/lib/auth-context";
import { ROUTES } from "@/lib/routes";
import { PAYOUT_CURRENCY_OPTIONS, useNowPayments } from "@/lib/use-nowpayments";

type WizardStep = 1 | 2 | 3;

export function NowPaymentsSetupWizardPage() {
  const { activeStore } = useAuth();
  const { status, busyKey, refresh, linkWallet, formatMoney } = useNowPayments();

  const [step, setStep] = useState<WizardStep>(1);
  const [selectedCurrency, setSelectedCurrency] = useState<string>(
    status?.payout_currency ?? "usdcbase",
  );
  const [customCurrency, setCustomCurrency] = useState("");
  const [walletAddress, setWalletAddress] = useState(status?.wallet_address ?? "");

  useEffect(() => {
    if (status?.payout_currency) {
      setSelectedCurrency(status.payout_currency);
    }
    if (status?.wallet_address) {
      setWalletAddress(status.wallet_address);
    }
  }, [status?.payout_currency, status?.wallet_address]);

  const effectiveCurrency = (customCurrency.trim() || selectedCurrency).toLowerCase();
  const activeOption = useMemo(
    () => PAYOUT_CURRENCY_OPTIONS.find((o) => o.value === effectiveCurrency),
    [effectiveCurrency],
  );

  const addressSyntaxValid = useMemo(() => {
    const trimmed = walletAddress.trim();
    return trimmed.length >= 16 && trimmed.length <= 128 && /^[A-Za-z0-9:_-]+$/.test(trimmed);
  }, [walletAddress]);

  const handleSelectCurrency = (code: string) => {
    setSelectedCurrency(code);
    setCustomCurrency("");
    setStep(2);
  };

  const handleVerifyAndSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!addressSyntaxValid) return;
    await linkWallet(walletAddress.trim(), effectiveCurrency);
    setStep(3);
  };

  const storefrontSlug = activeStore?.app_id;

  return (
    <div className="w-full space-y-6">
      <NowPaymentsSubNav
        title="Touchless Crypto Setup Wizard"
        description="Link your store's payout wallet in three guided steps—no Stripe onboarding or separate merchant account required."
        status={status}
        busyKey={busyKey}
        onRefresh={() => void refresh()}
      />

      {/* Full-width Stepper */}
      <div className="grid w-full gap-3 sm:grid-cols-3">
        {[
          { num: 1 as const, title: "1. Choose Payout Coin", desc: "Pick network & asset" },
          { num: 2 as const, title: "2. Link & Verify Wallet", desc: "Auto-validated address" },
          { num: 3 as const, title: "3. Ready for Checkout", desc: "Accept 350+ coins" },
        ].map((item) => {
          const isCurrent = step === item.num;
          const isDone = step > item.num;
          return (
            <button
              key={item.num}
              type="button"
              onClick={() => {
                if (item.num <= step || (item.num === 2 && effectiveCurrency)) {
                  setStep(item.num);
                }
              }}
              className={`flex items-center gap-3 rounded-xl border p-4 text-left transition ${
                isCurrent
                  ? "border-primary bg-primary/5 ring-1 ring-primary"
                  : isDone
                    ? "border-emerald-500/40 bg-emerald-500/5"
                    : "border-border bg-card opacity-70"
              }`}
            >
              <div
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                  isDone
                    ? "bg-emerald-500 text-white"
                    : isCurrent
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground"
                }`}
              >
                {isDone ? <Check className="h-4 w-4" /> : item.num}
              </div>
              <div>
                <div className="text-sm font-semibold">{item.title}</div>
                <div className="text-xs text-muted-foreground">{item.desc}</div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Step 1: Coin & Network Selection */}
      {step === 1 && (
        <Card className="w-full">
          <CardHeader
            title="Step 1 — Select Your Store's Payout Coin & Network"
            description="Buyers can pay in any of 350+ coins; your payouts will settle in the coin you choose below."
          />
          <CardBody className="space-y-5">
            <div className="grid w-full gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {PAYOUT_CURRENCY_OPTIONS.map((opt) => {
                const selected = effectiveCurrency === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleSelectCurrency(opt.value)}
                    className={`flex flex-col justify-between rounded-xl border p-4 text-left transition hover:border-primary/60 ${
                      selected
                        ? "border-primary bg-primary/5 ring-1 ring-primary"
                        : "border-border bg-card"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold">{opt.label}</span>
                      <Badge tone={selected ? "primary" : "neutral"}>{opt.network}</Badge>
                    </div>
                    <div className="mt-2 text-xs text-muted-foreground">{opt.hint}</div>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-end gap-3 border-t border-border pt-4">
              <div className="w-full sm:w-72">
                <Field label="Or enter a custom NOWPayments ticker">
                  <Input
                    value={customCurrency}
                    onChange={(e) => setCustomCurrency(e.target.value)}
                    placeholder="e.g. usdce, ltc, doge, xmr"
                  />
                </Field>
              </div>
              <Button type="button" onClick={() => setStep(2)}>
                Continue with {effectiveCurrency.toUpperCase()}
                <ArrowRight className="h-4 w-4 ml-1.5" />
              </Button>
            </div>
          </CardBody>
        </Card>
      )}

      {/* Step 2: Wallet Linking & Verification */}
      {step === 2 && (
        <Card className="w-full">
          <CardHeader
            title={`Step 2 — Link Your ${activeOption?.label ?? effectiveCurrency.toUpperCase()} Wallet`}
            description="Paste your receiving wallet address. We validate its format and verify it against NOWPayments."
          />
          <CardBody>
            <form onSubmit={handleVerifyAndSave} className="space-y-5">
              <div className="rounded-xl border border-border bg-muted/30 p-4 text-xs text-muted-foreground flex flex-wrap items-center justify-between gap-2">
                <span>
                  Selected payout asset:{" "}
                  <strong className="text-foreground">
                    {activeOption?.label ?? effectiveCurrency.toUpperCase()}
                  </strong>
                  {activeOption ? ` (${activeOption.hint})` : ""}
                </span>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="text-primary font-medium hover:underline"
                >
                  Change coin
                </button>
              </div>

              <Field label="Receiving Wallet Address" required>
                <Input
                  value={walletAddress}
                  onChange={(e) => setWalletAddress(e.target.value)}
                  placeholder={
                    activeOption?.prefix
                      ? `${activeOption.prefix}...`
                      : "Enter your receiving wallet address"
                  }
                  className="font-mono text-sm"
                  required
                />
              </Field>

              <div className="flex items-center gap-2 text-xs">
                <ShieldCheck
                  className={`h-4 w-4 ${addressSyntaxValid ? "text-emerald-500" : "text-muted-foreground"}`}
                />
                <span className={addressSyntaxValid ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"}>
                  {addressSyntaxValid
                    ? "Address format looks valid. Click Save & Verify to activate."
                    : "Enter a valid wallet address (16–128 alphanumeric characters)."}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                <Button type="button" variant="outline" onClick={() => setStep(1)}>
                  <ArrowLeft className="h-4 w-4 mr-1.5" />
                  Back
                </Button>
                <Button type="submit" disabled={!addressSyntaxValid || busyKey !== null}>
                  {busyKey === "link" ? (
                    <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                  ) : (
                    <Wallet className="h-4 w-4 mr-1.5" />
                  )}
                  Save & Verify Wallet
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>
      )}

      {/* Step 3: Live Confirmation */}
      {step === 3 && (
        <Card className="w-full">
          <CardHeader
            title="Step 3 — Crypto Checkout Is Live"
            description="Your storefront now accepts NOWPayments alongside or instead of Stripe."
          />
          <CardBody className="space-y-5">
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-5 space-y-2">
              <div className="flex items-center gap-2 text-base font-semibold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-5 w-5" />
                Wallet Linked & Ready for Payouts
              </div>
              <div className="text-xs text-muted-foreground">
                Payout Coin:{" "}
                <strong className="text-foreground">{effectiveCurrency.toUpperCase()}</strong> ·
                Min Withdrawal:{" "}
                <strong className="text-foreground">
                  {formatMoney(status?.min_payout_cents ?? 1000, "USD")}
                </strong>
              </div>
              <div className="break-all font-mono text-xs text-foreground">{walletAddress}</div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Link to="/console/billing/crypto">
                <Button>
                  <Coins className="h-4 w-4 mr-1.5" />
                  Go to Crypto Payouts Hub
                </Button>
              </Link>
              {storefrontSlug && (
                <Link to={ROUTES.storeCheckout(storefrontSlug)}>
                  <Button variant="outline">
                    <Sparkles className="h-4 w-4 mr-1.5" />
                    Preview Storefront Checkout
                  </Button>
                </Link>
              )}
            </div>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
