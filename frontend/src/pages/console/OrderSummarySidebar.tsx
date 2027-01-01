// [LAYER: UI]
import { Copy, Phone, Printer, RotateCcw } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { copyTextToClipboard } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import type { CmsCustomerRecord, CmsOrderRecord } from "@/types/galx";

interface OrderSummarySidebarProps {
  order: CmsOrderRecord;
  customer: CmsCustomerRecord | null;
  busy: boolean;
  returnsCount?: number;
  showReturnsLink?: boolean;
  onRequestAction: (kind: "capture" | "cancel") => void;
}

export function OrderSummarySidebar({
  order,
  customer,
  busy,
  returnsCount = 0,
  showReturnsLink = true,
  onRequestAction,
}: OrderSummarySidebarProps) {
  const { toast } = useToast();
  const { t, formatMoney } = useI18n();
  const orderStatus = order.status.toLowerCase();
  const isClosed = orderStatus === "cancelled" || orderStatus === "refunded";
  const isCaptured = order.payment_status.toLowerCase() === "captured";

  return (
    <div className="space-y-4 lg:col-span-4">
      <Card>
        <CardHeader title="Customer &amp; Shipping" />
        <CardBody className="space-y-4 text-xs">
          {/* Buyer */}
          <div className="space-y-1">
            {customer ? (
              <>
                <Link
                  to={ROUTES.consoleCustomerDetail(customer.customer_id)}
                  className="text-sm font-semibold text-foreground hover:text-primary hover:underline"
                >
                  {customer.name}
                </Link>
                <div className="flex items-center justify-between gap-2 text-muted-foreground">
                  <span className="truncate">{customer.email}</span>
                  <button
                    type="button"
                    onClick={() => {
                      void copyTextToClipboard(customer.email);
                      toast({ kind: "success", title: "Email copied" });
                    }}
                    className="shrink-0 cursor-pointer text-muted-foreground hover:text-foreground"
                    aria-label="Copy customer email"
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </>
            ) : (
              <div className="font-mono text-muted-foreground">{order.customer_id}</div>
            )}
          </div>

          {/* Shipping address */}
          {order.shipping_address && (
            <div className="space-y-1 border-t border-border pt-3 text-foreground">
              <div className="text-[11px] font-medium text-muted-foreground">Ship to</div>
              {order.shipping_address.label && (
                <div className="font-medium">{order.shipping_address.label}</div>
              )}
              {order.shipping_address.line1 && <div>{order.shipping_address.line1}</div>}
              {order.shipping_address.line2 && <div>{order.shipping_address.line2}</div>}
              <div className="text-muted-foreground">
                {[
                  order.shipping_address.city,
                  order.shipping_address.state,
                  order.shipping_address.postal_code,
                  order.shipping_address.country,
                ]
                  .filter(Boolean)
                  .join(", ")}
              </div>
              {order.shipping_address.phone && (
                <div className="flex items-center gap-1.5 pt-0.5">
                  <Phone className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
                  <a
                    href={`tel:${order.shipping_address.phone}`}
                    className="font-mono hover:underline"
                  >
                    {order.shipping_address.phone}
                  </a>
                </div>
              )}
              {order.shipping_address.delivery_instructions && (
                <div className="mt-1.5 rounded-lg border border-border bg-muted/40 px-2.5 py-1.5 text-[11px] text-foreground">
                  {order.shipping_address.delivery_instructions}
                </div>
              )}
            </div>
          )}

          {/* Utility row */}
          <div className="flex flex-wrap gap-2 border-t border-border pt-3">
            {order.shipping_address && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  const addr = order.shipping_address;
                  const formatted = [
                    addr?.label,
                    addr?.line1,
                    addr?.line2,
                    [addr?.city, addr?.state, addr?.postal_code, addr?.country]
                      .filter(Boolean)
                      .join(", "),
                  ]
                    .filter(Boolean)
                    .join("\n");
                  void copyTextToClipboard(formatted);
                  toast({ kind: "success", title: "Shipping address copied" });
                }}
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                Copy address
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => window.print()}
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              Packing slip
            </Button>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardBody className="space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">Payment</span>
            <span className="font-semibold tabular-nums text-foreground">
              {isCaptured ? "Captured" : order.payment_status} · {formatMoney(order.total_cents, order.currency)}
            </span>
          </div>
          {order.refunded_cents > 0 && (
            <div className="flex items-center justify-between text-destructive">
              <span>Refunded</span>
              <span className="font-semibold tabular-nums">
                -{formatMoney(order.refunded_cents, order.currency)}
              </span>
            </div>
          )}

          <div className="space-y-2 border-t border-border pt-3">
            {showReturnsLink && (
              <Link
                to={ROUTES.consoleOrderSection(order.order_id, "returns")}
                className="flex h-9 w-full items-center justify-between rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="inline-flex items-center gap-1.5">
                  <RotateCcw className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                  Returns &amp; Refunds
                </span>
                {returnsCount > 0 && (
                  <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold">
                    {returnsCount}
                  </span>
                )}
              </Link>
            )}
            {!isClosed && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="w-full text-muted-foreground hover:text-destructive"
                loading={busy}
                onClick={() => onRequestAction("cancel")}
              >
                {t("console.ext.orders.cancelOrder")}
              </Button>
            )}
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
