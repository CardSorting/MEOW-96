// [LAYER: UI]
import { ArrowRight, CheckCircle2, Coins, History, Send, ShieldCheck, Unlink, Wand2 } from "lucide-react";
import { Link } from "react-router-dom";
import { NowPaymentsSubNav } from "@/components/console/NowPaymentsSubNav";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { KpiGridSkeleton } from "@/components/ui/Skeleton";
import { ErrorState } from "@/components/ui/StateViews";
import { useNowPayments } from "@/lib/use-nowpayments";

export function NowPaymentsHubPage() {
  const { status, loading, busyKey, error, refresh, unlinkWallet, formatMoney } =
    useNowPayments();

  const isLinked = Boolean(status?.wallet_linked);

  return (
    <div className="w-full space-y-6">
      <NowPaymentsSubNav
        title="Crypto Payouts (NOWPayments)"
        description="Accept 350+ cryptocurrencies on your storefront without Stripe Connect. Manage your linked payout wallet, balances, and withdrawals."
        status={status}
        busyKey={busyKey}
        onRefresh={() => void refresh()}
      />

      {error && <ErrorState message={error} onRetry={() => void refresh()} />}

      {loading && !status ? (
        <KpiGridSkeleton count={3} />
      ) : (
        <>
          {status && !status.configured && (
            <div className="w-full rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-800 dark:text-amber-200">
              Platform NOWPayments credentials (<code>NOWPAYMENTS_API_KEY</code>) are not configured
              on this environment yet. You can still complete the Setup Wizard and save your payout
              wallet now.
            </div>
          )}

          {/* Full-width KPI Strip */}
          <div className="grid w-full gap-4 sm:grid-cols-3">
            <Card>
              <CardBody className="p-5">
                <div className="text-xs font-medium text-muted-foreground">Available for Payout</div>
                <div className="mt-1.5 text-2xl font-bold tracking-tight">
                  {formatMoney(status?.available_payout_cents ?? 0, "USD")}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  Min withdrawal: {formatMoney(status?.min_payout_cents ?? 1000, "USD")}
                </div>
              </CardBody>
            </Card>
            <Card>
              <CardBody className="p-5">
                <div className="text-xs font-medium text-muted-foreground">Pending Payouts</div>
                <div className="mt-1.5 text-2xl font-bold tracking-tight">
                  {formatMoney(status?.pending_payout_cents ?? 0, "USD")}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  Platform fee: {((status?.platform_fee_bps ?? 200) / 100).toFixed(2)}% per order
                </div>
              </CardBody>
            </Card>
            <Card>
              <CardBody className="p-5">
                <div className="text-xs font-medium text-muted-foreground">Total Paid Out</div>
                <div className="mt-1.5 text-2xl font-bold tracking-tight">
                  {formatMoney(status?.total_paid_out_cents ?? 0, "USD")}
                </div>
                <div className="mt-1 text-xs text-muted-foreground">
                  0% NOWPayments payout fee (network gas only)
                </div>
              </CardBody>
            </Card>
          </div>

          {/* Full-width Wallet & Quick Actions */}
          <div className="grid w-full gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-7">
              <CardHeader
                title="Linked Payout Wallet"
                description="Storefront crypto sales settle into GALXAI custody and withdraw directly to this address."
              />
              <CardBody className="space-y-4">
                {isLinked ? (
                  <div className="space-y-4">
                    <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                          <CheckCircle2 className="h-4 w-4" />
                          Storefront Crypto Checkout Active
                        </span>
                        <Badge tone="primary">
                          {status?.payout_currency?.toUpperCase() ?? "CRYPTO"}
                        </Badge>
                      </div>
                      <div className="break-all font-mono text-xs text-foreground">
                        {status?.wallet_address}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Link to="/console/billing/crypto/setup">
                        <Button variant="outline" size="sm">
                          <Wand2 className="h-3.5 w-3.5 mr-1.5" />
                          Change Wallet / Coin
                        </Button>
                      </Link>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void unlinkWallet()}
                        disabled={busyKey !== null}
                      >
                        <Unlink className="h-3.5 w-3.5 mr-1.5" />
                        Unlink Wallet
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="rounded-xl border border-dashed border-border p-5 text-sm text-muted-foreground">
                      No crypto payout wallet is linked yet. Launch the 3-step Touchless Setup
                      Wizard to pick your coin, verify your address, and enable crypto checkout on
                      your storefront.
                    </div>
                    <Link to="/console/billing/crypto/setup">
                      <Button>
                        <Wand2 className="h-4 w-4 mr-1.5" />
                        Launch Touchless Setup Wizard
                        <ArrowRight className="h-4 w-4 ml-1.5" />
                      </Button>
                    </Link>
                  </div>
                )}
              </CardBody>
            </Card>

            <Card className="lg:col-span-5">
              <CardHeader
                title="Quick Actions"
                description="Manage withdrawals and audit your payout ledger."
              />
              <CardBody className="space-y-3">
                <Link
                  to="/console/billing/crypto/withdraw"
                  className="flex items-center justify-between rounded-xl border border-border p-3.5 hover:bg-muted/50 transition"
                >
                  <div className="flex items-center gap-3">
                    <Send className="h-4 w-4 text-primary" />
                    <div>
                      <div className="text-sm font-medium">Request Withdrawal</div>
                      <div className="text-xs text-muted-foreground">
                        Send available balance to your linked wallet
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 text-muted-foreground" />
                </Link>
                <Link
                  to="/console/billing/crypto/history"
                  className="flex items-center justify-between rounded-xl border border-border p-3.5 hover:bg-muted/50 transition"
                >
                  <div className="flex items-center gap-3">
                    <History className="h-4 w-4 text-primary" />
                    <div>
                      <div className="text-sm font-medium">Payout History</div>
                      <div className="text-xs text-muted-foreground">
                        {status?.recent_payouts.length ?? 0} recent withdrawal(s)
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 text-muted-foreground" />
                </Link>
                <div className="flex items-start gap-2.5 rounded-xl bg-muted/40 p-3 text-xs text-muted-foreground">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-500 mt-0.5" />
                  <span>
                    Customers can pay in 350+ coins on your storefront; NOWPayments settles into
                    your selected payout coin.
                  </span>
                </div>
              </CardBody>
            </Card>
          </div>

          {status && status.recent_payouts.length > 0 && (
            <Card className="w-full">
              <CardHeader
                title="Latest Withdrawals"
                actions={
                  <Link to="/console/billing/crypto/history">
                    <Button variant="outline" size="sm">
                      View All <Coins className="h-3.5 w-3.5 ml-1.5" />
                    </Button>
                  </Link>
                }
              />
              <CardBody>
                <div className="divide-y divide-border rounded-xl border border-border">
                  {status.recent_payouts.slice(0, 5).map((p) => (
                    <div
                      key={p.payout_id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                    >
                      <div className="font-mono">
                        {formatMoney(p.amount_cents, "USD")} → {p.currency.toUpperCase()} (
                        {p.wallet_address.slice(0, 10)}…{p.wallet_address.slice(-6)})
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge
                          tone={
                            p.status === "finished"
                              ? "success"
                              : p.status === "failed"
                                ? "destructive"
                                : "neutral"
                          }
                        >
                          {p.status}
                        </Badge>
                        <span className="text-muted-foreground">
                          {new Date(p.created_at).toLocaleDateString()}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </CardBody>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
