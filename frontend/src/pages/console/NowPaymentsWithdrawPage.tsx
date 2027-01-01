// [LAYER: UI]
import { useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, Loader2, Send, Wallet, Wand2 } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { NowPaymentsSubNav } from "@/components/console/NowPaymentsSubNav";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field, Input } from "@/components/ui/Input";
import { ErrorState } from "@/components/ui/StateViews";
import { useNowPayments } from "@/lib/use-nowpayments";

export function NowPaymentsWithdrawPage() {
  const navigate = useNavigate();
  const { status, busyKey, error, refresh, requestPayout, formatMoney } = useNowPayments();

  const availableCents = status?.available_payout_cents ?? 0;
  const minCents = status?.min_payout_cents ?? 1000;
  const pendingCents = status?.pending_payout_cents ?? 0;
  const isLinked = Boolean(status?.wallet_linked);

  const [amountDollars, setAmountDollars] = useState(
    availableCents > 0 ? (availableCents / 100).toFixed(2) : "",
  );

  useEffect(() => {
    if (availableCents > 0) {
      setAmountDollars((availableCents / 100).toFixed(2));
    }
  }, [availableCents]);

  const parsedCents = Math.round((Number.parseFloat(amountDollars || "0") || 0) * 100);
  const canSubmit =
    isLinked &&
    Boolean(status?.payouts_api_configured) &&
    pendingCents === 0 &&
    parsedCents >= minCents &&
    parsedCents <= availableCents;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    await requestPayout(parsedCents);
    navigate("/console/billing/crypto/history");
  };

  return (
    <div className="w-full space-y-6">
      <NowPaymentsSubNav
        title="Withdraw Crypto Balance"
        description="Transfer settled storefront crypto earnings from GALXAI custody to your linked store wallet."
        status={status}
        busyKey={busyKey}
        onRefresh={() => void refresh()}
      />

      {error && <ErrorState message={error} onRetry={() => void refresh()} />}

      <div className="grid w-full gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader
            title="Request Payout"
            description="0% NOWPayments service fee — only the underlying blockchain network gas fee applies."
          />
          <CardBody>
            {!isLinked ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
                  Link a crypto payout wallet before requesting a withdrawal.
                </div>
                <Link to="/console/billing/crypto/setup">
                  <Button>
                    <Wand2 className="h-4 w-4 mr-1.5" />
                    Open Setup Wizard
                  </Button>
                </Link>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-5">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-border bg-muted/30 p-4">
                    <div className="text-xs text-muted-foreground">Available Balance</div>
                    <div className="mt-1 text-xl font-bold">
                      {formatMoney(availableCents, "USD")}
                    </div>
                  </div>
                  <div className="rounded-xl border border-border bg-muted/30 p-4">
                    <div className="text-xs text-muted-foreground">Pending in Transit</div>
                    <div className="mt-1 text-xl font-bold">
                      {formatMoney(pendingCents, "USD")}
                    </div>
                  </div>
                </div>

                {!status?.payouts_api_configured && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-200">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>
                      Automated payouts require <code>NOWPAYMENTS_AUTH_EMAIL</code> and{" "}
                      <code>NOWPAYMENTS_AUTH_PASSWORD</code> to be configured on the backend.
                    </span>
                  </div>
                )}

                <Field label={`Withdrawal Amount (USD, min ${formatMoney(minCents, "USD")})`}>
                  <div className="flex items-center gap-2">
                    <Input
                      type="number"
                      step="0.01"
                      min={(minCents / 100).toFixed(2)}
                      max={(availableCents / 100).toFixed(2)}
                      value={amountDollars}
                      onChange={(e) => setAmountDollars(e.target.value)}
                      placeholder="10.00"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setAmountDollars((availableCents / 100).toFixed(2))}
                      disabled={availableCents <= 0}
                    >
                      Max
                    </Button>
                  </div>
                </Field>

                <Button type="submit" disabled={!canSubmit || busyKey !== null} className="w-full sm:w-auto">
                  {busyKey === "payout" ? (
                    <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4 mr-1.5" />
                  )}
                  Send {parsedCents > 0 ? formatMoney(parsedCents, "USD") : "Payout"} to Wallet
                </Button>
              </form>
            )}
          </CardBody>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader title="Destination Wallet" />
          <CardBody className="space-y-4 text-xs">
            <div className="rounded-xl border border-border bg-muted/30 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                  <Wallet className="h-4 w-4 text-primary" />
                  Target Asset
                </span>
                <Badge tone="primary">
                  {status?.payout_currency?.toUpperCase() ?? "Unset"}
                </Badge>
              </div>
              <div className="break-all font-mono text-muted-foreground">
                {status?.wallet_address ?? "No wallet linked"}
              </div>
            </div>
            <p className="text-muted-foreground">
              Need to change your receiving address or network? Use the{" "}
              <Link to="/console/billing/crypto/setup" className="text-primary hover:underline">
                Setup Wizard
              </Link>{" "}
              before initiating a withdrawal.
            </p>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
