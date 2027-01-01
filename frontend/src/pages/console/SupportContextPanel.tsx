// [LAYER: UI]
import { useEffect, useState } from "react";
import {
  CreditCard,
  ExternalLink,
  Link2,
  Package,
  RefreshCw,
  Truck,
  User,
} from "lucide-react";
import { Link } from "react-router-dom";
import { getCustomerStoreCredit } from "@/api/console";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Select } from "@/components/ui/Input";
import { useI18n } from "@/i18n/context";
import { ROUTES } from "@/lib/routes";
import type {
  CmsCustomerRecord,
  CmsOrderRecord,
  CmsRefundRecord,
  CmsReturnRecord,
  CmsShipmentRecord,
  StoreCreditBalanceRecord,
} from "@/types/galx";

interface SupportContextPanelProps {
  slug: string;
  customerId?: string | null;
  orderId?: string | null;
  customers: CmsCustomerRecord[];
  orders: CmsOrderRecord[];
  shipments: CmsShipmentRecord[];
  returns: CmsReturnRecord[];
  refunds: CmsRefundRecord[];
  canLinkChat?: boolean;
  linkBusy?: boolean;
  onLinkCommerce?: (req: { customer_id?: string; order_id?: string }) => Promise<void>;
}

export function SupportContextPanel({
  slug,
  customerId,
  orderId,
  customers,
  orders,
  shipments,
  returns,
  refunds,
  canLinkChat = false,
  linkBusy = false,
  onLinkCommerce,
}: SupportContextPanelProps) {
  const { t, formatMoney, formatDate } = useI18n();
  const [creditBalance, setCreditBalance] = useState<StoreCreditBalanceRecord | null>(null);
  const [creditLoading, setCreditLoading] = useState(false);
  const [creditError, setCreditError] = useState(false);
  const [selectedLinkOrderId, setSelectedLinkOrderId] = useState("");

  const activeOrder = orderId ? orders.find((o) => o.order_id === orderId) ?? null : null;
  const effectiveCustomerId = customerId ?? activeOrder?.customer_id ?? null;
  const activeCustomer = effectiveCustomerId
    ? customers.find((c) => c.customer_id === effectiveCustomerId) ?? null
    : null;

  const customerOrders = effectiveCustomerId
    ? orders
        .filter((o) => o.customer_id === effectiveCustomerId)
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, 5)
    : [];

  const orderShipments = activeOrder
    ? shipments.filter((s) => s.order_id === activeOrder.order_id)
    : [];
  const orderReturns = activeOrder
    ? returns.filter((r) => r.order_id === activeOrder.order_id)
    : [];
  const orderRefunds = activeOrder
    ? refunds.filter((r) => r.order_id === activeOrder.order_id)
    : [];

  useEffect(() => {
    setSelectedLinkOrderId("");
  }, [orderId, customerId]);

  useEffect(() => {
    let active = true;
    setCreditBalance(null);
    setCreditError(false);
    if (!slug || !effectiveCustomerId) {
      setCreditLoading(false);
      return;
    }
    setCreditLoading(true);
    void getCustomerStoreCredit(slug, effectiveCustomerId)
      .then((res) => {
        if (active) {
          setCreditBalance(res);
          setCreditLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          setCreditBalance(null);
          setCreditError(true);
          setCreditLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [slug, effectiveCustomerId]);

  const linkableOrders = effectiveCustomerId ? customerOrders : orders.slice(0, 25);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title="Customer Context"
          description={
            activeCustomer
              ? `${activeCustomer.segment} · ${activeCustomer.orders_count} orders`
              : "No customer linked yet"
          }
          actions={
            activeCustomer ? (
              <Link
                to={ROUTES.consoleCustomerDetail(activeCustomer.customer_id)}
                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
              >
                Profile
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </Link>
            ) : undefined
          }
        />
        <CardBody className="space-y-3 text-xs">
          {activeCustomer ? (
            <>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 font-semibold text-foreground">
                    <User className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                    <span className="truncate">{activeCustomer.name}</span>
                  </div>
                  <div className="truncate text-muted-foreground">{activeCustomer.email}</div>
                </div>
                <div className="text-end">
                  <div className="text-[11px] text-muted-foreground">{t("console.ext.customers.lifetimeSpend")}</div>
                  <div className="font-semibold text-foreground">
                    {formatMoney(activeCustomer.lifetime_value_cents)}
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between rounded-md border border-border bg-muted/30 px-2.5 py-2">
                <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                  <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
                  Store Credit
                </span>
                <span className="font-semibold text-foreground">
                  {creditLoading
                    ? t("common.loading")
                    : creditError
                      ? "Unavailable"
                      : creditBalance
                        ? formatMoney(creditBalance.balance_cents)
                        : "—"}
                </span>
              </div>
            </>
          ) : (
            <div className="text-muted-foreground">
              {effectiveCustomerId
                ? `Customer ${effectiveCustomerId} not found in overview.`
                : "Anonymous visitor or unlinked conversation."}
            </div>
          )}

          {canLinkChat && onLinkCommerce && linkableOrders.length > 0 && (
            <div className="space-y-2 border-t border-border pt-3">
              <div className="text-[11px] font-medium text-muted-foreground">
                {activeOrder ? "Change linked order" : "Link conversation to order"}
              </div>
              <div className="flex gap-2">
                <Select
                  aria-label="Select order to link"
                  value={selectedLinkOrderId}
                  onChange={(e) => setSelectedLinkOrderId(e.target.value)}
                  className="h-8 flex-1 text-xs"
                >
                  <option value="">Choose order…</option>
                  {linkableOrders.map((o) => (
                    <option key={o.order_id} value={o.order_id}>
                      {o.order_id} · {formatMoney(o.total_cents)} ({o.status})
                    </option>
                  ))}
                </Select>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!selectedLinkOrderId || linkBusy}
                  loading={linkBusy}
                  onClick={() =>
                    void onLinkCommerce({
                      customer_id: effectiveCustomerId ?? undefined,
                      order_id: selectedLinkOrderId,
                    })
                  }
                >
                  <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Link
                </Button>
              </div>
            </div>
          )}
        </CardBody>
      </Card>

      {activeOrder ? (
        <Card>
          <CardHeader
            title={t("store.order.title", { orderId: activeOrder.order_id })}
            description={formatDate(activeOrder.created_at)}
            actions={
              <Link
                to={ROUTES.consoleOrderDetail(activeOrder.order_id)}
                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
              >
                {t("console.ext.common.view")}
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </Link>
            }
          />
          <CardBody className="space-y-4 text-xs">
            <div className="flex flex-wrap gap-1.5">
              <Badge tone={statusTone(activeOrder.status)}>
                {formatStatusLabel(activeOrder.status)}
              </Badge>
              <Badge tone={statusTone(activeOrder.fulfillment_status)}>
                {t("console.ext.orders.fulfillment")}: {formatStatusLabel(activeOrder.fulfillment_status)}
              </Badge>
              <Badge tone={statusTone(activeOrder.payment_status)}>
                Payment: {formatStatusLabel(activeOrder.payment_status)}
              </Badge>
            </div>

            <div className="space-y-1.5 rounded-md border border-border p-2.5">
              <div className="flex items-center gap-1.5 font-medium text-foreground">
                <Package className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                Items ({activeOrder.items.length})
              </div>
              {activeOrder.items.map((item, idx) => (
                <div
                  key={`${item.product_id}-${item.variant_id ?? idx}`}
                  className="flex items-center justify-between gap-2 text-muted-foreground"
                >
                  <span className="truncate">
                    {item.quantity}× {item.title}
                  </span>
                  <span className="font-mono text-foreground">
                    {formatMoney(item.unit_price_cents * item.quantity)}
                  </span>
                </div>
              ))}
              <div className="flex items-center justify-between border-t border-border pt-1.5 font-semibold text-foreground">
                <span>{t("store.order.total")}</span>
                <span>
                  {formatMoney(activeOrder.total_cents)}
                  {activeOrder.refunded_cents > 0
                    ? ` (${formatMoney(activeOrder.refunded_cents)} refunded)`
                    : ""}
                </span>
              </div>
            </div>

            {orderShipments.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 font-medium text-foreground">
                  <Truck className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                  Shipments
                </div>
                {orderShipments.map((s) => (
                  <div
                    key={s.shipment_id}
                    className="flex items-center justify-between rounded-md border border-border bg-muted/20 px-2.5 py-1.5"
                  >
                    <span className="font-mono text-foreground">
                      {s.carrier} · {s.tracking_number}
                    </span>
                    <Badge tone={statusTone(s.status)}>{formatStatusLabel(s.status)}</Badge>
                  </div>
                ))}
              </div>
            )}

            {orderReturns.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 font-medium text-foreground">
                  <RefreshCw className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                  Returns & Resolutions
                </div>
                {orderReturns.map((r) => (
                  <div
                    key={r.return_id}
                    className="space-y-1 rounded-md border border-border bg-muted/20 px-2.5 py-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-foreground">{r.return_id}</span>
                      <Badge tone={statusTone(r.status)}>{formatStatusLabel(r.status)}</Badge>
                    </div>
                    <div className="text-muted-foreground">{r.reason}</div>
                    {r.resolution && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <Badge tone={statusTone(r.resolution.status)}>
                          {formatStatusLabel(r.resolution.resolution_type)}:{" "}
                          {formatStatusLabel(r.resolution.status)}
                        </Badge>
                        {r.resolution.exchange_order_id && (
                          <Link
                            to={ROUTES.consoleOrderDetail(r.resolution.exchange_order_id)}
                            className="font-mono text-primary hover:underline"
                          >
                            Replacement {r.resolution.exchange_order_id}
                          </Link>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {orderRefunds.length > 0 && (
              <div className="space-y-1.5">
                <div className="font-medium text-foreground">Refunds</div>
                {orderRefunds.map((rf) => (
                  <div
                    key={rf.refund_id}
                    className="flex items-center justify-between rounded-md border border-border bg-muted/20 px-2.5 py-1.5"
                  >
                    <span className="font-mono text-foreground">
                      {rf.refund_id} · {formatMoney(rf.amount_cents)}
                    </span>
                    <Badge tone={statusTone(rf.status)}>{formatStatusLabel(rf.status)}</Badge>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      ) : (
        customerOrders.length > 0 && (
          <Card>
            <CardHeader
              title={`${t("console.ext.overview.recentOrders")} (${customerOrders.length})`}
              description={t("console.ext.customers.orderHistory")}
            />
            <CardBody className="divide-y divide-border p-0 text-xs">
              {customerOrders.map((o) => (
                <div key={o.order_id} className="flex items-center justify-between gap-2 px-4 py-2.5">
                  <div>
                    <Link
                      to={ROUTES.consoleOrderDetail(o.order_id)}
                      className="font-mono font-medium text-primary hover:underline"
                    >
                      {o.order_id}
                    </Link>
                    <div className="text-[11px] text-muted-foreground">
                      {formatMoney(o.total_cents)} · {formatStatusLabel(o.status)}
                    </div>
                  </div>
                  {canLinkChat && onLinkCommerce && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={linkBusy}
                      onClick={() =>
                        void onLinkCommerce({
                          customer_id: o.customer_id,
                          order_id: o.order_id,
                        })
                      }
                    >
                      Link
                    </Button>
                  )}
                </div>
              ))}
            </CardBody>
          </Card>
        )
      )}
    </div>
  );
}
