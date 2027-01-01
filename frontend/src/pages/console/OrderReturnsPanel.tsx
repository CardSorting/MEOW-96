// [LAYER: UI]
import type { FormEvent } from "react";
import { RefreshCw } from "lucide-react";
import { Link } from "react-router-dom";
import { processReturn, recoverStaleRefunds } from "@/api/console";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field, Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { ROUTES } from "@/lib/routes";
import type { CmsOrderRecord, CmsRefundRecord, CmsReturnRecord } from "@/types/galx";

interface OrderReturnsPanelProps {
  activeSlug: string;
  order: CmsOrderRecord;
  orderReturns: CmsReturnRecord[];
  orderRefunds: CmsRefundRecord[];
  remainingCents: number;
  maxRefundDollars: string;
  refundDollars: string;
  setRefundDollars: (val: string) => void;
  refundReason: string;
  setRefundReason: (val: string) => void;
  busy: boolean;
  setBusy: (val: boolean) => void;
  onReload: () => Promise<void>;
  onRefundSubmit: (e: FormEvent) => void;
}

export function OrderReturnsPanel({
  activeSlug,
  order,
  orderReturns,
  orderRefunds,
  remainingCents,
  maxRefundDollars,
  refundDollars,
  setRefundDollars,
  refundReason,
  setRefundReason,
  busy,
  setBusy,
  onReload,
  onRefundSubmit,
}: OrderReturnsPanelProps) {
  const { toast } = useToast();
  const { t, formatMoney } = useI18n();

  return (
    <Card>
      <CardHeader
        title={t("console.ext.orders.returns")}
        description={`Remaining refundable balance: ${formatMoney(remainingCents, order.currency)}`}
      />
      <CardBody className="space-y-4">
        {orderReturns.length > 0 && (
          <div className="space-y-2">
            {orderReturns.map((r) => {
              const isTerminal = ["closed", "refunded", "rejected"].includes(
                r.status.toLowerCase(),
              );
              const amt = r.refund_amount_cents ?? r.refund_cents;
              const runReturnAction = async (
                payload: Parameters<typeof processReturn>[2],
                label: string,
              ) => {
                if (!activeSlug) return;
                setBusy(true);
                try {
                  await processReturn(activeSlug, r.return_id, payload);
                  toast({ kind: "success", title: label });
                  await onReload();
                } catch (err) {
                  toast({
                    kind: "error",
                    title: err instanceof Error ? err.message : "Return action failed",
                  });
                } finally {
                  setBusy(false);
                }
              };
              return (
                <div
                  key={r.return_id}
                  className="space-y-2 rounded-lg border border-border bg-background-lighter px-3 py-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono font-semibold">{r.return_id}</span> ·{" "}
                      <span>{r.reason}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono font-semibold">
                        {formatMoney(amt, order.currency)}
                      </span>
                      <Badge tone={statusTone(r.status)}>{formatStatusLabel(r.status)}</Badge>
                      {r.resolution && (
                        <Badge tone="neutral">
                          {formatStatusLabel(r.resolution.resolution_type)}:{" "}
                          {formatStatusLabel(r.resolution.status)}
                        </Badge>
                      )}
                    </div>
                  </div>
                  {r.resolution?.exchange_order_id && (
                    <div className="text-[11px] text-muted-foreground">
                      Replacement Order:{" "}
                      <Link
                        to={ROUTES.consoleOrderDetail(r.resolution.exchange_order_id)}
                        className="font-mono font-semibold text-primary hover:underline"
                      >
                        {r.resolution.exchange_order_id}
                      </Link>
                    </div>
                  )}
                  {r.resolution?.failure_reason && (
                    <div className="text-[11px] text-destructive">
                      Failure: {r.resolution.failure_reason}
                    </div>
                  )}
                  {!isTerminal && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {r.status.toLowerCase() === "requested" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() =>
                            void runReturnAction({ status: "approved" }, "Return approved")
                          }
                        >
                          Approve
                        </Button>
                      )}
                      {r.status.toLowerCase() !== "received" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() =>
                            void runReturnAction({ status: "received" }, "Marked received")
                          }
                        >
                          Mark Received
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        disabled={busy}
                        onClick={() =>
                          void runReturnAction(
                            {
                              status: "refunded",
                              approve_refund: true,
                              resolution_type: "refund",
                            },
                            "Refund resolution executed",
                          )
                        }
                      >
                        Refund
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          void runReturnAction(
                            {
                              status: "closed",
                              approve_refund: true,
                              resolution_type: "store_credit",
                            },
                            "Store credit issued",
                          )
                        }
                      >
                        Store Credit
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          void runReturnAction(
                            {
                              status: "approved",
                              approve_refund: true,
                              resolution_type: "exchange",
                            },
                            "Exchange replacement order created",
                          )
                        }
                      >
                        Exchange
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        disabled={busy}
                        onClick={() =>
                          void runReturnAction({ status: "rejected" }, "Return rejected")
                        }
                      >
                        Reject
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {orderRefunds.length > 0 && (
          <div className="space-y-2 border-t border-border pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Refund Ledger ({orderRefunds.length})
              </span>
              {orderRefunds.some((rf) => rf.status === "pending") && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={async () => {
                    if (!activeSlug) return;
                    setBusy(true);
                    try {
                      await recoverStaleRefunds(activeSlug, 0);
                      toast({ kind: "success", title: "Pending refunds reconciled" });
                      await onReload();
                    } catch (err) {
                      toast({
                        kind: "error",
                        title:
                          err instanceof Error ? err.message : "Refund reconciliation failed",
                      });
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Reconcile Pending
                </Button>
              )}
            </div>
            {orderRefunds.map((rf) => (
              <div
                key={rf.refund_id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-mono font-semibold">{rf.refund_id}</span> ·{" "}
                  <span>{rf.reason}</span>
                  {rf.provider_refund_id && (
                    <span className="ml-1.5 font-mono text-[11px] text-muted-foreground">
                      ({rf.provider_refund_id})
                    </span>
                  )}
                  {rf.failure_reason && (
                    <div className="text-[11px] text-destructive">{rf.failure_reason}</div>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="font-mono font-semibold">
                    {formatMoney(rf.amount_cents, order.currency)}
                  </span>
                  <Badge tone={statusTone(rf.status)}>{formatStatusLabel(rf.status)}</Badge>
                </div>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={onRefundSubmit} className="space-y-4">
          {remainingCents > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <span className="text-muted-foreground">Presets:</span>
              <button
                type="button"
                onClick={() => setRefundDollars((remainingCents / 100).toFixed(2))}
                className="cursor-pointer rounded-md border border-border px-2 py-0.5 font-medium hover:bg-muted"
              >
                Full ({formatMoney(remainingCents, order.currency)})
              </button>
              <button
                type="button"
                onClick={() =>
                  setRefundDollars((Math.round(remainingCents / 2) / 100).toFixed(2))
                }
                className="cursor-pointer rounded-md border border-border px-2 py-0.5 font-medium hover:bg-muted"
              >
                50% ({formatMoney(Math.round(remainingCents / 2), order.currency)})
              </button>
            </div>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={`Amount (${order.currency || "USD"})`} htmlFor="detail-refund-amt" required>
              <Input
                id="detail-refund-amt"
                type="number"
                min="0.01"
                max={maxRefundDollars}
                step="0.01"
                required
                value={refundDollars}
                onChange={(e) => setRefundDollars(e.target.value)}
              />
            </Field>
            <Field label={t("console.ext.common.reason")} htmlFor="detail-refund-reason" required>
              <Input
                id="detail-refund-reason"
                required
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
              />
            </Field>
          </div>
          <Button
            type="submit"
            size="sm"
            variant="destructive"
            disabled={order.status.toLowerCase() === "refunded" || remainingCents <= 0}
            loading={busy}
          >
            {t("console.ext.orders.issueRefund")}
          </Button>
        </form>
      </CardBody>
    </Card>
  );
}
