// [LAYER: UI]
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Copy,
  CreditCard,
  Plus,
  XCircle,
} from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  captureOrderPayment,
  fulfillOrder,
  getOpsOverview,
  peekOpsOverview,
  refundOrder,
  transitionOrderStatus,
} from "@/api/console";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { EmptyState, ErrorState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import { useConsoleMetrics } from "@/lib/console-metrics-context";
import { copyTextToClipboard } from "@/lib/format";
import { formatPickupCode } from "@/lib/local-commerce-ops";
import {
  normalizeOrderWorkspaceSection,
  resolveOrderFulfillmentSchema,
  type OrderWorkspaceSection,
} from "@/lib/order-schemas";
import { ROUTES } from "@/lib/routes";
import type {
  CmsCustomerRecord,
  CmsOrderRecord,
  CmsRefundRecord,
  CmsReturnRecord,
  CmsShipmentRecord,
} from "@/types/galx";
import { AssociatePickingPanel } from "./AssociatePickingPanel";
import { LastMileContractPanel } from "./LastMileContractPanel";
import { NoStoreState } from "./NoStoreState";
import { OrderFulfillmentPanel } from "./OrderFulfillmentPanel";
import { OrderLocalOpsCard } from "./OrderLocalOpsCard";
import { OrderReturnsPanel } from "./OrderReturnsPanel";
import { OrderSummarySidebar } from "./OrderSummarySidebar";

export function OrderDetailPage() {
  const { orderId: rawOrderId, section: rawSection } = useParams<{
    orderId: string;
    section?: string;
  }>();
  const orderId = rawOrderId ?? "";
  const activeSection: OrderWorkspaceSection = normalizeOrderWorkspaceSection(rawSection);
  const navigate = useNavigate();
  const { activeSlug } = useAuth();
  const { t, formatMoney, formatDate } = useI18n();
  const { refreshMetrics } = useConsoleMetrics();
  const { toast } = useToast();

  const initialOv = activeSlug ? peekOpsOverview(activeSlug) : null;
  const [orders, setOrders] = useState<CmsOrderRecord[]>(() => initialOv?.orders ?? []);
  const [customers, setCustomers] = useState<CmsCustomerRecord[]>(() => initialOv?.customers ?? []);
  const [shipments, setShipments] = useState<CmsShipmentRecord[]>(() => initialOv?.shipments ?? []);
  const [returns, setReturns] = useState<CmsReturnRecord[]>(() => initialOv?.returns ?? []);
  const [refunds, setRefunds] = useState<CmsRefundRecord[]>(() => initialOv?.refunds ?? []);
  const [loading, setLoading] = useState(() => !initialOv);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [carrier, setCarrier] = useState("UPS");
  const [trackingNumber, setTrackingNumber] = useState("");
  const [showAdditionalShipment, setShowAdditionalShipment] = useState(false);
  const [refundDollars, setRefundDollars] = useState("");
  const [refundReason, setRefundReason] = useState("Customer request");
  const [contractRefreshKey, setContractRefreshKey] = useState(0);
  const [pendingAction, setPendingAction] = useState<
    | { kind: "capture" }
    | { kind: "cancel" }
    | { kind: "refund"; cents: number; reason: string }
    | null
  >(null);

  const loadSeqRef = useRef(0);

  const load = useCallback(
    async (force = false) => {
      if (!activeSlug) return;
      const reqSeq = ++loadSeqRef.current;
      if (force || !peekOpsOverview(activeSlug)) {
        setLoading(true);
      }
      setError(null);
      try {
        const ov = await getOpsOverview(activeSlug, force);
        if (reqSeq !== loadSeqRef.current) return;
        setOrders(ov.orders ?? []);
        setCustomers(ov.customers ?? []);
        setShipments(ov.shipments ?? []);
        setReturns(ov.returns ?? []);
        setRefunds(ov.refunds ?? []);
      } catch (err) {
        if (reqSeq !== loadSeqRef.current) return;
        setError(err instanceof Error ? err.message : "Failed to load order details");
      } finally {
        if (reqSeq === loadSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [activeSlug],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const orderIndex = useMemo(
    () => orders.findIndex((o) => o.order_id === orderId),
    [orders, orderId],
  );
  const order = orderIndex >= 0 ? orders[orderIndex] : null;
  const prevOrder = orderIndex > 0 ? orders[orderIndex - 1] : null;
  const nextOrder = orderIndex >= 0 && orderIndex < orders.length - 1 ? orders[orderIndex + 1] : null;

  const customer = useMemo(
    () => (order ? customers.find((c) => c.customer_id === order.customer_id) ?? null : null),
    [customers, order],
  );
  const orderShipments = useMemo(
    () => (order ? shipments.filter((s) => s.order_id === order.order_id) : []),
    [shipments, order],
  );
  const orderReturns = useMemo(
    () => (order ? returns.filter((r) => r.order_id === order.order_id) : []),
    [returns, order],
  );
  const orderRefunds = useMemo(
    () => (order ? refunds.filter((r) => r.order_id === order.order_id) : []),
    [refunds, order],
  );

  useEffect(() => {
    if (!order) return;
    const remaining = Math.max(0, order.total_cents - (order.refunded_cents || 0));
    setRefundDollars((remaining / 100).toFixed(2));
    setShowAdditionalShipment(false);
  }, [order]);

  async function runAction(fn: () => Promise<unknown>, successTitle: string): Promise<boolean> {
    setBusy(true);
    try {
      const raw = await fn();
      const unwrapped =
        raw && typeof raw === "object" && "order" in raw
          ? (raw as { order: CmsOrderRecord }).order
          : (raw as CmsOrderRecord | null);
      if (unwrapped?.order_id && typeof unwrapped.payment_status === "string") {
        setOrders((prev) =>
          prev.map((o) => (o.order_id === unwrapped.order_id ? unwrapped : o)),
        );
      }
      await load(true);
      void refreshMetrics(true);
      toast({
        kind: "success",
        title: successTitle,
        description: unwrapped?.order_id ?? order?.order_id,
      });
      return true;
    } catch (err) {
      toast({
        kind: "error",
        title: "Order action failed",
        description: err instanceof Error ? err.message : "Error",
      });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function handleFulfill(e: FormEvent) {
    e.preventDefault();
    if (!activeSlug || !order) return;
    const ok = await runAction(
      () =>
        fulfillOrder(activeSlug, order.order_id, {
          carrier: carrier.trim(),
          tracking_number: trackingNumber.trim(),
        }),
      "Order marked fulfilled",
    );
    if (ok) {
      setTrackingNumber("");
      setShowAdditionalShipment(false);
    }
  }

  function handleRefundSubmit(e: FormEvent) {
    e.preventDefault();
    if (!order) return;
    const cents = Math.round(Number.parseFloat(refundDollars || "0") * 100);
    if (!Number.isFinite(cents) || cents <= 0) {
      toast({ kind: "error", title: "Enter a valid refund amount above $0.00" });
      return;
    }
    setPendingAction({
      kind: "refund",
      cents,
      reason: refundReason.trim() || "Customer request",
    });
  }

  if (!activeSlug) {
    return <NoStoreState description="Select a store to view order details." />;
  }

  if (loading && orders.length === 0) {
    return (
      <div className="space-y-6">
        <TableSkeleton rows={5} columns={4} label={t("store.order.loading")} />
      </div>
    );
  }

  if (error) return <ErrorState message={error} onRetry={() => void load(true)} />;

  if (!order) {
    return (
      <EmptyState
        title={t("store.order.notFound")}
        description="This order may belong to a different store or may not have synced yet."
        action={
          <Button variant="outline" size="sm" onClick={() => navigate(ROUTES.consoleOrders)}>
            Back to Orders
          </Button>
        }
      />
    );
  }

  const remainingCents = Math.max(0, order.total_cents - (order.refunded_cents || 0));
  const maxRefundDollars = (remainingCents / 100).toFixed(2);
  const paymentStatus = (order.payment_status ?? "").toLowerCase();
  const fulfillmentStatus = (order.fulfillment_status ?? "").toLowerCase();
  const orderStatus = (order.status ?? "").toLowerCase();
  const isPaid = paymentStatus === "captured" || orderStatus === "paid" || orderStatus === "fulfilled";
  const isFulfilled = fulfillmentStatus === "fulfilled" || orderStatus === "fulfilled";
  const isClosedNegative = orderStatus === "cancelled" || orderStatus === "refunded";

  const schema = resolveOrderFulfillmentSchema(order);
  const shortCode = formatPickupCode(order.order_id);
  const returnsBadgeCount = orderReturns.length + orderRefunds.length;

  const primaryBadge = isClosedNegative
    ? { label: formatStatusLabel(order.status), tone: statusTone(order.status) }
    : !isPaid
      ? { label: "Awaiting Payment", tone: "warning" as const }
      : isFulfilled || schema.kind === "digital"
        ? { label: "Fulfilled", tone: "success" as const }
        : { label: "Needs Fulfillment", tone: "warning" as const };

  const isReturnsPage = activeSection === "returns";
  const isPickingPage = activeSection === "picking";

  return (
    <div className="space-y-6">
      {/* Compact, calm single-row order header */}
      <header className="space-y-2 border-b border-border pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            to={
              isReturnsPage || isPickingPage
                ? ROUTES.consoleOrderDetail(order.order_id)
                : ROUTES.consoleOrders
            }
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
            {isReturnsPage || isPickingPage ? `Back to Order ${shortCode}` : "Orders"}
          </Link>

          <div className="flex items-center gap-1.5">
            {prevOrder && (
              <Link
                to={ROUTES.consoleOrderSection(
                  prevOrder.order_id,
                  isReturnsPage ? "returns" : "overview",
                )}
                aria-label="Previous order"
                className="inline-flex h-8 items-center gap-1 rounded-md border border-border bg-card px-2.5 text-xs font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
                <span className="hidden sm:inline">{t("common.previous")}</span>
              </Link>
            )}
            {nextOrder && (
              <Link
                to={ROUTES.consoleOrderSection(
                  nextOrder.order_id,
                  isReturnsPage ? "returns" : "overview",
                )}
                aria-label="Next order"
                className="inline-flex h-8 items-center gap-1 rounded-md border border-border bg-card px-2.5 text-xs font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="hidden sm:inline">{t("common.next")}</span>
                <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
              </Link>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
            {isReturnsPage
              ? `Returns & Refunds · ${shortCode}`
              : isPickingPage
                ? `Picking & Custody · ${shortCode}`
                : `Order ${shortCode}`}
          </h1>
          <Badge tone={primaryBadge.tone}>{primaryBadge.label}</Badge>
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span>{t("store.order.placed", { date: formatDate(order.created_at) })}</span>
          <span aria-hidden="true">·</span>
          <span>{schema.label}</span>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => {
              void copyTextToClipboard(order.order_id);
              toast({ kind: "success", title: "Order ID copied" });
            }}
            className="inline-flex cursor-pointer items-center gap-1 font-mono text-[11px] hover:text-foreground"
            title="Copy full order ID"
          >
            <span className="max-w-[180px] truncate sm:max-w-none">{order.order_id}</span>
            <Copy className="h-3 w-3 shrink-0" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Dedicated Returns & Refunds sub-page */}
      {isReturnsPage && (
        <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
          <div className="space-y-6 lg:col-span-8 [&_input]:text-base sm:[&_input]:text-sm [&_select]:text-base sm:[&_select]:text-sm">
            <OrderReturnsPanel
              activeSlug={activeSlug}
              order={order}
              orderReturns={orderReturns}
              orderRefunds={orderRefunds}
              remainingCents={remainingCents}
              maxRefundDollars={maxRefundDollars}
              refundDollars={refundDollars}
              setRefundDollars={setRefundDollars}
              refundReason={refundReason}
              setRefundReason={setRefundReason}
              busy={busy}
              setBusy={setBusy}
              onReload={async () => {
                await load(true);
              }}
              onRefundSubmit={handleRefundSubmit}
            />
          </div>
          <OrderSummarySidebar
            order={order}
            customer={customer}
            busy={busy}
            showReturnsLink={false}
            onRequestAction={(kind) => setPendingAction({ kind })}
          />
        </div>
      )}

      {/* Dedicated Picking & Custody sub-page (reachable from local pickup/delivery orders) */}
      {isPickingPage && (
        <div className="space-y-6 [&_input]:text-base sm:[&_input]:text-sm [&_select]:text-base sm:[&_select]:text-sm">
          <AssociatePickingPanel
            activeSlug={activeSlug}
            order={order}
            customer={customer}
            onContractUpdated={() => setContractRefreshKey((k) => k + 1)}
          />
          <LastMileContractPanel
            activeSlug={activeSlug}
            order={order}
            refreshKey={contractRefreshKey}
          />
        </div>
      )}

      {/* Default Order Detail Page — ONE Clear Directive + Items + Customer Summary */}
      {!isReturnsPage && !isPickingPage && (
        <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
          <div className="space-y-6 lg:col-span-8 [&_input]:text-base sm:[&_input]:text-sm [&_select]:text-base sm:[&_select]:text-sm">
            {/* SINGLE NEXT-STEP DIRECTIVE */}
            {isClosedNegative ? (
              <Card>
                <CardBody className="flex items-center gap-2.5 py-4 text-xs font-medium text-destructive">
                  <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    This order is <strong>{formatStatusLabel(order.status)}</strong>.
                    {order.refunded_cents > 0 &&
                      ` Total refunded: ${formatMoney(order.refunded_cents, order.currency)}.`}
                  </span>
                </CardBody>
              </Card>
            ) : !isPaid ? (
              <Card>
                <CardHeader
                  title="Next step: Capture payment"
                  description="Payment is authorized and ready to capture before fulfilling this order."
                  actions={<CreditCard className="h-4 w-4 text-primary" aria-hidden="true" />}
                />
                <CardBody>
                  <Button
                    type="button"
                    size="sm"
                    loading={busy}
                    onClick={() => setPendingAction({ kind: "capture" })}
                  >
                    Capture {formatMoney(order.total_cents, order.currency)}
                  </Button>
                </CardBody>
              </Card>
            ) : isFulfilled || schema.kind === "digital" ? (
              <Card>
                <CardBody className="space-y-3 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 text-sm font-medium text-foreground">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                      <span>
                        {schema.kind === "digital"
                          ? "Delivered electronically"
                          : orderShipments.length > 0
                            ? `Shipped via ${orderShipments[0].carrier} · ${orderShipments[0].tracking_number}`
                            : "Order fulfilled"}
                      </span>
                    </div>
                    {schema.showFulfillmentPage && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setShowAdditionalShipment((v) => !v)}
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        Add tracking
                      </Button>
                    )}
                  </div>
                  {orderShipments.length > 1 && (
                    <div className="space-y-1.5 border-t border-border pt-2.5 text-xs">
                      {orderShipments.slice(1).map((s) => (
                        <div key={s.shipment_id} className="flex items-center justify-between">
                          <span className="font-mono text-muted-foreground">
                            {s.carrier} · {s.tracking_number}
                          </span>
                          <Badge tone={statusTone(s.status)}>{formatStatusLabel(s.status)}</Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </CardBody>
              </Card>
            ) : schema.kind === "local_pickup" ? (
              <div className="space-y-3">
                <OrderLocalOpsCard activeSlug={activeSlug} order={order} customer={customer} />
                <div className="flex justify-end">
                  <Link
                    to={ROUTES.consoleOrderSection(order.order_id, "picking")}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
                  >
                    <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
                    Open floor picking &amp; staging
                  </Link>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {schema.showLocalOpsBanner && (
                  <OrderLocalOpsCard activeSlug={activeSlug} order={order} customer={customer} />
                )}
                <OrderFulfillmentPanel
                  activeSlug={activeSlug}
                  order={order}
                  customer={customer}
                  schema={schema}
                  orderShipments={orderShipments}
                  carrier={carrier}
                  setCarrier={setCarrier}
                  trackingNumber={trackingNumber}
                  setTrackingNumber={setTrackingNumber}
                  busy={busy}
                  onFulfill={handleFulfill}
                  onLabelPurchased={async () => {
                    await load(true);
                    void refreshMetrics(true);
                  }}
                />
                {schema.kind === "local_delivery" && (
                  <div className="flex justify-end">
                    <Link
                      to={ROUTES.consoleOrderSection(order.order_id, "picking")}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
                    >
                      <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
                      Open floor picking &amp; custody contract
                    </Link>
                  </div>
                )}
              </div>
            )}

            {showAdditionalShipment && isFulfilled && !isClosedNegative && (
              <OrderFulfillmentPanel
                activeSlug={activeSlug}
                order={order}
                customer={customer}
                schema={schema}
                orderShipments={orderShipments}
                carrier={carrier}
                setCarrier={setCarrier}
                trackingNumber={trackingNumber}
                setTrackingNumber={setTrackingNumber}
                busy={busy}
                onFulfill={handleFulfill}
                onLabelPurchased={async () => {
                  await load(true);
                  void refreshMetrics(true);
                }}
              />
            )}

            {/* ORDER ITEMS & TOTALS */}
            <Card>
              <CardHeader
                title={t("store.order.itemsTotals")}
                description={`${order.items.reduce((s, i) => s + i.quantity, 0)} item(s)${order.promo_code ? ` · Promo ${order.promo_code}` : ""}`}
              />
              <CardBody className="p-0">
                <div className="divide-y divide-border">
                  {order.items.map((item) => (
                    <div
                      key={`${item.product_id}-${item.variant_id || item.sku}`}
                      className="flex items-start justify-between gap-3 px-4 py-3.5 text-sm sm:px-5"
                    >
                      <div className="min-w-0 flex-1">
                        <Link
                          to={ROUTES.consoleProductEdit(item.product_id)}
                          className="break-words font-medium text-foreground hover:text-primary hover:underline"
                        >
                          {item.title}
                        </Link>
                        <div className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
                          {t("console.ext.products.sku")}: {item.sku} ·{" "}
                          {formatMoney(item.unit_price_cents, order.currency)} × {item.quantity}
                        </div>
                      </div>
                      <span className="shrink-0 font-semibold tabular-nums">
                        {formatMoney(item.line_total_cents, order.currency)}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="space-y-1.5 border-t border-border bg-muted/25 px-5 py-4 text-xs">
                  <div className="flex justify-between text-muted-foreground">
                    <span>{t("store.cart.subtotal")}</span>
                    <span className="tabular-nums">
                      {formatMoney(order.subtotal_cents, order.currency)}
                    </span>
                  </div>
                  {order.discount_cents > 0 && (
                    <div className="flex justify-between text-emerald-700 dark:text-emerald-300">
                      <span>
                        {t("store.cart.discount")} {order.promo_code ? `(${order.promo_code})` : ""}
                      </span>
                      <span className="tabular-nums">
                        -{formatMoney(order.discount_cents, order.currency)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-muted-foreground">
                    <span>{t("store.cart.shipping")}</span>
                    <span className="tabular-nums">
                      {formatMoney(order.shipping_cents, order.currency)}
                    </span>
                  </div>
                  <div className="flex justify-between text-muted-foreground">
                    <span>{t("store.checkout.taxLabel")}</span>
                    <span className="tabular-nums">
                      {formatMoney(order.tax_cents, order.currency)}
                    </span>
                  </div>
                  {order.refunded_cents > 0 && (
                    <div className="flex justify-between text-destructive">
                      <span>Refunded</span>
                      <span className="tabular-nums">
                        -{formatMoney(order.refunded_cents, order.currency)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between border-t border-border pt-2 text-sm font-semibold text-foreground">
                    <span>{t("store.order.total")}</span>
                    <span className="tabular-nums">
                      {formatMoney(order.total_cents, order.currency)}
                    </span>
                  </div>
                </div>
              </CardBody>
            </Card>
          </div>

          <OrderSummarySidebar
            order={order}
            customer={customer}
            busy={busy}
            returnsCount={returnsBadgeCount}
            onRequestAction={(kind) => setPendingAction({ kind })}
          />
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingAction)}
        onClose={() => setPendingAction(null)}
        tone={pendingAction?.kind === "capture" ? "primary" : "destructive"}
        title={
          pendingAction?.kind === "capture"
            ? `Capture payment for ${shortCode}?`
            : pendingAction?.kind === "cancel"
              ? `${t("console.ext.orders.cancelOrder")} ${shortCode}?`
              : pendingAction?.kind === "refund"
                ? `${t("console.ext.orders.issueRefund")} (${formatMoney(pendingAction.cents, order.currency)})?`
                : "Confirm action"
        }
        description={
          pendingAction?.kind === "capture"
            ? `This will capture ${formatMoney(order.total_cents, order.currency)} on the authorized customer payment.`
            : pendingAction?.kind === "cancel"
              ? "Cancelling this order stops fulfillment and notifies the customer order status view."
              : pendingAction?.kind === "refund"
                ? `This refunds ${formatMoney(pendingAction.cents, order.currency)} to the customer (${pendingAction.reason}).`
                : ""
        }
        confirmLabel={
          pendingAction?.kind === "capture"
            ? "Capture Payment"
            : pendingAction?.kind === "cancel"
              ? t("console.ext.orders.cancelOrder")
              : t("console.ext.orders.issueRefund")
        }
        loading={busy}
        onConfirm={async () => {
          if (!pendingAction) return;
          const act = pendingAction;
          setPendingAction(null);
          if (act.kind === "capture") {
            await runAction(
              () => captureOrderPayment(activeSlug, order.order_id),
              "Payment captured",
            );
          } else if (act.kind === "cancel") {
            await runAction(
              () => transitionOrderStatus(activeSlug, order.order_id, "cancelled"),
              "Order cancelled",
            );
          } else {
            await runAction(
              () =>
                refundOrder(activeSlug, order.order_id, {
                  amount_cents: act.cents,
                  reason: act.reason,
                }),
              "Refund issued",
            );
          }
        }}
      />
    </div>
  );
}
