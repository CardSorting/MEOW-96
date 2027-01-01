// [LAYER: UI]
import { useMemo, useState } from "react";
import { Coins, Search, Send } from "lucide-react";
import { Link } from "react-router-dom";
import { NowPaymentsSubNav } from "@/components/console/NowPaymentsSubNav";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { EmptyState, ErrorState } from "@/components/ui/StateViews";
import { useNowPayments } from "@/lib/use-nowpayments";

type StatusFilter = "all" | "finished" | "pending" | "failed";

export function NowPaymentsHistoryPage() {
  const { status, busyKey, error, refresh, formatMoney } = useNowPayments();
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [query, setQuery] = useState("");

  const payouts = status?.recent_payouts ?? [];
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return payouts.filter((p) => {
      const st = p.status.toLowerCase();
      if (filter === "finished" && st !== "finished") return false;
      if (filter === "failed" && st !== "failed") return false;
      if (filter === "pending" && (st === "finished" || st === "failed")) return false;
      if (!q) return true;
      return (
        p.payout_id.toLowerCase().includes(q) ||
        p.wallet_address.toLowerCase().includes(q) ||
        p.currency.toLowerCase().includes(q) ||
        (p.nowpayments_withdrawal_id ?? "").toLowerCase().includes(q)
      );
    });
  }, [payouts, filter, query]);

  return (
    <div className="w-full space-y-6">
      <NowPaymentsSubNav
        title="Crypto Payout History"
        description="Full audit log of NOWPayments withdrawals to your linked store wallet."
        status={status}
        busyKey={busyKey}
        onRefresh={() => void refresh()}
      />

      {error && <ErrorState message={error} onRetry={() => void refresh()} />}

      <Card className="w-full">
        <CardHeader
          title={`Withdrawals (${filtered.length})`}
          actions={
            <Link to="/console/billing/crypto/withdraw">
              <Button size="sm">
                <Send className="h-3.5 w-3.5 mr-1.5" />
                New Withdrawal
              </Button>
            </Link>
          }
        />
        <CardBody className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(["all", "finished", "pending", "failed"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilter(tab)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition ${
                    filter === tab
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search ID, address, or coin"
                placeholder="Search ID, address, or coin..."
                className="pl-9"
              />
            </div>
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              icon={<Coins className="h-6 w-6" />}
              title="No crypto payouts found"
              description="Once you request a withdrawal from your settled crypto balance, it will appear here."
            />
          ) : (
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-medium">Payout ID</th>
                    <th className="px-4 py-3 font-medium">Amount</th>
                    <th className="px-4 py-3 font-medium">Asset</th>
                    <th className="px-4 py-3 font-medium">Destination</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filtered.map((p) => (
                    <tr key={p.payout_id} className="hover:bg-muted/20">
                      <td className="px-4 py-3 font-mono">
                        <div>{p.payout_id}</div>
                        {p.nowpayments_withdrawal_id && (
                          <div className="text-[11px] text-muted-foreground">
                            NP #{p.nowpayments_withdrawal_id}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-semibold">
                        {formatMoney(p.amount_cents, "USD")}
                      </td>
                      <td className="px-4 py-3 uppercase font-mono">{p.currency}</td>
                      <td className="px-4 py-3 font-mono">
                        {p.wallet_address.slice(0, 12)}…{p.wallet_address.slice(-8)}
                        {p.error_detail && (
                          <div className="mt-0.5 text-[11px] text-destructive">
                            {p.error_detail}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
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
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {new Date(p.created_at).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
