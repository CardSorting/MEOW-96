// [LAYER: UI]
import { type FormEvent, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  Bike,
  Mail,
  PackageSearch,
  RefreshCw,
  ShoppingBag,
  Store,
  Truck,
} from "lucide-react";
import {
  StoreTrackOrderMilestoneStepper,
  StoreTrackOrderShipmentsSection,
} from "./StoreTrackOrderShipmentsSection";
import {
  getPublicLocalCommerceOptions,
  type PublicLocalCommerceOptions,
} from "@/api/local-commerce";
import {
  cancelCustomerOrder,
  createCustomerReturn,
  lookupOrderTracking,
  reorderIntoCart,
  requestOrderTrackingLink,
  updateCustomerOrderShipping,
} from "@/api/storefront";
import { LocalPickupHandoffCard } from "@/components/storefront/LocalPickupHandoffCard";
import { TouchlessContractSummary } from "@/components/storefront/TouchlessContractSummary";
import { loadOrderPickupMetadata, resolveEffectivePickupConfig } from "@/lib/storefront-pickup-helpers";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field, Input } from "@/components/ui/Input";
import { ErrorState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useStorefront } from "@/layouts/StorefrontLayout";
import { getDeviceProfile } from "@/lib/device-profile";
import { ROUTES } from "@/lib/routes";
import { formatStatusLabel, statusTone } from "@/lib/status";
import { loadStorefrontToken } from "@/lib/storage";
import type { PublicOrderStatusRecord } from "@/types/galx";
import { OrderSupportSection } from "./OrderSupportSection";

export function StoreTrackOrderPage() {
  const { slug, branding, setCartDirect } = useStorefront();
  const { t, locale, formatMoney, formatDate } = useI18n();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [orderId, setOrderId] = useState(searchParams.get("order_id") || "");
  const [email, setEmail] = useState("");
  const [token, setToken] = useState(searchParams.get("order_token") || searchParams.get("token") || "");
  const [loading, setLoading] = useState(false);
  const [emailBusy, setEmailBusy] = useState(false);
  const [reorderBusy, setReorderBusy] = useState(false);
  const [showReturnForm, setShowReturnForm] = useState(false);
  const [returnReason, setReturnReason] = useState("");
  const [returnBusy, setReturnBusy] = useState(false);
  const [showShippingForm, setShowShippingForm] = useState(false);
  const [shipLine1, setShipLine1] = useState("");
  const [shipCity, setShipCity] = useState("");
  const [shipPostal, setShipPostal] = useState("");
  const [shipCountry, setShipCountry] = useState("US");
  const [orderOpBusy, setOrderOpBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [order, setOrder] = useState<PublicOrderStatusRecord | null>(null);
  const [localOptions, setLocalOptions] = useState<PublicLocalCommerceOptions | null>(null);
  const [checkinVersion, setCheckinVersion] = useState(0);

  useEffect(() => {
    if (
      order?.delivery_method !== "local_pickup" &&
      order?.delivery_method !== "local_delivery_self" &&
      order?.delivery_method !== "local_courier_uber"
    ) {
      return;
    }
    const controller = new AbortController();
    void getPublicLocalCommerceOptions(slug, controller.signal)
      .then((opts) => {
        if (!controller.signal.aborted) setLocalOptions(opts);
      })
      .catch(() => null);
    return () => controller.abort();
  }, [slug, order?.delivery_method]);
  const hasActiveLocalCourier = Boolean(
    order?.shipments?.some(
      (s) =>
        (s.delivery_mode === "uber_direct" || s.delivery_mode === "self_delivery") &&
        s.status !== "delivered" &&
        s.status !== "returned" &&
        s.status !== "canceled",
    ),
  );
  const pollCredsRef = useRef({ slug, email, token });
  pollCredsRef.current = { slug, email, token };

  useEffect(() => {
    if (!order || !hasActiveLocalCourier) return;
    let active = true;
    let inFlight = false;
    const pollIntervalMs = Math.round(20_000 * getDeviceProfile().limits.pollMultiplier);
    const interval = window.setInterval(() => {
      if (!active || inFlight || (typeof document !== "undefined" && document.hidden)) {
        return;
      }
      const { slug: curSlug, email: curEmail, token: curToken } = pollCredsRef.current;
      const effTok = curToken.trim() || order.tracking_token?.trim() || "";
      if (!curEmail.trim() && !effTok) return;
      inFlight = true;
      void lookupOrderTracking(curSlug, order.order_id, {
        email: curEmail.trim() || undefined,
        order_token: effTok || undefined,
      })
        .then((next) => {
          if (active) setOrder(next);
        })
        .catch(() => null)
        .finally(() => {
          inFlight = false;
        });
    }, pollIntervalMs);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [order?.order_id, order?.tracking_token, hasActiveLocalCourier]);
  const initialOrderId = (searchParams.get("order_id") || "").trim();
  const initialToken = (
    searchParams.get("order_token") ||
    searchParams.get("token") ||
    ""
  ).trim();
  const tRef = useRef(t);
  tRef.current = t;

  useEffect(() => {
    if (!initialOrderId || !initialToken) return;
    let active = true;
    setLoading(true);
    setError(null);
    void lookupOrderTracking(slug, initialOrderId, { email: "", order_token: initialToken })
      .then((data) => {
        if (active) setOrder(data);
      })
      .catch((err) => {
        if (active) {
          setOrder(null);
          setError(
            err instanceof Error
              ? err.message
              : tRef.current("store.order.notFound"),
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug, initialOrderId, initialToken]);

  async function refreshOrderById(targetOrderId: string) {
    const oid = targetOrderId.trim();
    if (!oid) return;
    setLoading(true);
    setError(null);
    setStatusMsg(null);
    try {
      const data = await lookupOrderTracking(slug, oid, { email, order_token: token });
      setOrder(data);
    } catch (err) {
      setOrder(null);
      setError(
        err instanceof Error
          ? err.message
          : t("store.order.notFound"),
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleLookup(e: FormEvent) {
    e.preventDefault();
    await refreshOrderById(orderId);
  }

  async function handleRequestMagicLink() {
    const oid = orderId.trim();
    if (!oid) {
      setError(t("store.ext.track.enterOrderId"));
      return;
    }
    setEmailBusy(true);
    setError(null);
    try {
      await requestOrderTrackingLink(slug, oid);
      setStatusMsg(t("store.ext.track.magicLinkSent"));
      toast({ kind: "info", title: t("store.ext.track.magicLinkSent") });
    } catch (err) {
      setError(err instanceof Error ? err.message : t("common.errorTitle"));
    } finally {
      setEmailBusy(false);
    }
  }

  async function handleBuyAgain() {
    if (!order) return;
    setReorderBusy(true);
    try {
      const creds: { email?: string; order_token?: string } = {};
      if (email.trim()) creds.email = email.trim();
      const effTok = token.trim() || order.tracking_token?.trim() || "";
      if (effTok) creds.order_token = effTok;
      const nextCart = await reorderIntoCart(
        slug,
        order.order_id,
        Object.keys(creds).length > 0 ? creds : undefined,
      );
      setCartDirect(nextCart);
      toast({ kind: "success", title: t("store.ext.cart.addedToCart") });
      navigate(ROUTES.storeCart(slug));
    } catch (err) {
      toast({
        kind: "error",
        title: t("common.errorTitle"),
        description: err instanceof Error ? err.message : t("common.errorTitle"),
      });
    } finally {
      setReorderBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          {t("store.account.trackTitle")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t("store.ext.track.subtitle")}
        </p>
      </div>

      <Card>
        <CardHeader
          title={t("store.kb.orderLookupTitle")}
          description={t("store.ext.track.lookupDesc")}
          actions={<PackageSearch className="h-4 w-4 text-primary" aria-hidden="true" />}
        />
        <CardBody>
          <form onSubmit={handleLookup} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("store.account.orderId")} htmlFor="track-order-id" required>
                <Input
                  id="track-order-id"
                  required
                  placeholder="ord_..."
                  value={orderId}
                  onChange={(e) => setOrderId(e.target.value)}
                  className="min-h-11 text-base sm:text-sm"
                />
              </Field>
              <Field label={t("store.checkout.email")} htmlFor="track-order-email">
                <Input
                  id="track-order-email"
                  type="email"
                  autoComplete="email"
                  placeholder={t("store.checkout.email")}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="min-h-11 text-base sm:text-sm"
                />
              </Field>
            </div>
            <Field label={t("store.account.trackingToken")} htmlFor="track-order-token">
              <Input
                id="track-order-token"
                placeholder="otk_..."
                value={token}
                onChange={(e) => setToken(e.target.value)}
                className="min-h-11 text-base sm:text-sm"
              />
            </Field>
            <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
              <Button
                id="btn-track-order"
                type="submit"
                loading={loading}
                className="min-h-11 w-full sm:w-auto"
              >
                <Truck className="h-4 w-4" aria-hidden="true" />
                {t("store.kb.orderLookupBtn")}
              </Button>
              <Button
                id="btn-email-track-link"
                type="button"
                variant="outline"
                loading={emailBusy}
                onClick={() => void handleRequestMagicLink()}
                className="min-h-11 w-full sm:w-auto"
              >
                <Mail className="h-4 w-4" aria-hidden="true" />
                {t("store.ext.track.emailLinkBtn")}
              </Button>
            </div>
          </form>

          {statusMsg && (
            <div
              role="status"
              className="mt-4 rounded-lg border border-success/30 bg-success/10 px-3.5 py-2.5 text-xs text-foreground"
            >
              {statusMsg}
            </div>
          )}
          {error && (
            <div className="mt-4">
              <ErrorState message={error} />
            </div>
          )}
        </CardBody>
      </Card>

      {order && (
        <div id="order-status-panel" className="space-y-4">
          <Card>
            <CardHeader
              title={t("store.order.title", { orderId: order.order_id })}
              description={t("store.order.placed", { date: formatDate(order.created_at) })}
              actions={
                <div className="flex flex-wrap items-center gap-2">
                  {order.delivery_method === "local_pickup" && (
                    <Badge tone="primary">
                      <Store className="me-1 h-3 w-3" aria-hidden="true" />
                      {t("store.ext.checkout.localPickup")}
                    </Badge>
                  )}
                  {order.delivery_method === "local_courier_uber" && (
                    <Badge tone="primary">
                      <Bike className="me-1 h-3 w-3" aria-hidden="true" />
                      {t("store.ext.checkout.localCourier")}
                    </Badge>
                  )}
                  {order.delivery_method === "local_delivery_self" && (
                    <Badge tone="primary">
                      <Truck className="me-1 h-3 w-3" aria-hidden="true" />
                      {t("store.ext.checkout.localStoreDelivery")}
                    </Badge>
                  )}
                  {hasActiveLocalCourier && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="min-h-11"
                      onClick={() => void refreshOrderById(order.order_id)}
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      {t("report.refreshStatus")}
                    </Button>
                  )}
                  <Badge tone={statusTone(order.status)}>
                    {formatStatusLabel(order.status)}
                  </Badge>
                  <Badge tone={statusTone(order.payment_status)}>
                    {formatStatusLabel(order.payment_status)}
                  </Badge>
                </div>
              }
            />
            <CardBody className="space-y-5">
              {order.local_delivery_live && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-xs">
                  <div className="font-medium text-foreground">
                    {order.local_delivery_live.stop_status === "arrived"
                      ? t("store.ext.track.driverArrived")
                      : order.local_delivery_live.stops_ahead === 0
                        ? t("store.ext.track.driverNext")
                        : t("store.ext.track.stopsAhead", {
                            ahead: order.local_delivery_live.stops_ahead,
                            stop: order.local_delivery_live.stop_sequence,
                            total: order.local_delivery_live.total_stops,
                          })}
                  </div>
                  {order.local_delivery_live.estimated_arrival_at && (
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {formatDate(order.local_delivery_live.estimated_arrival_at)}
                    </span>
                  )}
                </div>
              )}
              <StoreTrackOrderMilestoneStepper
                key={`${order.order_id}:${checkinVersion}`}
                order={order}
                slug={slug}
              />

              {order.delivery_method === "local_pickup" && (
                <LocalPickupHandoffCard
                  slug={slug}
                  order={order}
                  localOptions={localOptions}
                  showStepper={false}
                  onCheckinChange={() => setCheckinVersion((v) => v + 1)}
                />
              )}

              {(order.delivery_method === "local_delivery_self" ||
                order.delivery_method === "local_courier_uber") && (
                <TouchlessContractSummary
                  slug={slug}
                  orderId={order.order_id}
                  orderMeta={loadOrderPickupMetadata(slug, order.order_id)}
                  pickupConfig={resolveEffectivePickupConfig(slug, localOptions)}
                  fallbackShipmentPin={order.shipments?.find((s) => s.verification_pin)?.verification_pin}
                />
              )}

              <div className="space-y-2 border-t border-border pt-4">
                <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {t("store.order.itemsTotals")} ({order.items.length})
                </div>
                <ul className="divide-y divide-border/70">
                  {order.items.map((it, idx) => (
                    <li
                      key={`${it.product_id}-${it.variant_id ?? idx}`}
                      className="flex items-start justify-between gap-3 py-2.5 text-sm"
                    >
                      <span className="min-w-0 break-words">
                        {it.title} × {it.quantity}
                      </span>
                      <span className="shrink-0 font-mono font-medium tabular-nums">
                        {formatMoney(it.line_total_cents, branding.currency)}
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="flex items-center justify-between border-t border-border pt-2.5 text-sm font-bold">
                  <span>{t("store.order.total")}</span>
                  <span className="font-mono tabular-nums">
                    {formatMoney(order.total_cents, branding.currency)}
                  </span>
                </div>
              </div>

              <StoreTrackOrderShipmentsSection shipments={order.shipments} locale={locale} />

              {order.returns && order.returns.length > 0 && (
                <div className="space-y-2 border-t border-border pt-4">
                  <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {t("store.ext.track.returnsTitle")} ({order.returns.length})
                  </div>
                  <ul className="space-y-2">
                    {order.returns.map((ret) => (
                      <li
                        key={ret.return_id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background p-2.5 text-xs"
                      >
                        <div className="space-y-0.5">
                          <div>
                            <strong className="font-mono">{ret.return_id}</strong> · {ret.reason}
                          </div>
                          {ret.exchange_order_id && (
                            <div className="text-[11px] text-muted-foreground">
                              {t("store.order.title", { orderId: ret.exchange_order_id })}
                            </div>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge tone={statusTone(ret.status)}>
                            {formatStatusLabel(ret.status)}
                          </Badge>
                          {ret.resolution_type && (
                            <Badge tone="neutral">
                              {formatStatusLabel(ret.resolution_type)}
                              {ret.resolution_status
                                ? `: ${formatStatusLabel(ret.resolution_status)}`
                                : ""}
                            </Badge>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <OrderSupportSection
                slug={slug}
                orderId={order.order_id}
                orderSummaries={order.tickets ?? []}
                onTicketMutated={async () => {
                  await refreshOrderById(order.order_id);
                }}
              />

              {(() => {
                const viewerScope = (
                  order as PublicOrderStatusRecord & { viewer_scope?: string }
                ).viewer_scope;
                const canUseSelfService =
                  Boolean(loadStorefrontToken(slug)) || viewerScope === "customer";
                const hasEligibleAction =
                  order.can_request_return || order.can_edit_shipping || order.can_cancel;
                return (
                  <>
                    <div className="flex flex-col gap-2.5 border-t border-border pt-4 sm:flex-row sm:flex-wrap sm:items-center">
                      {order.can_reorder && (
                        <Button
                          type="button"
                          size="sm"
                          loading={reorderBusy}
                          className="min-h-11 w-full sm:w-auto"
                          onClick={() => void handleBuyAgain()}
                        >
                          <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                          {t("store.order.reorder")}
                        </Button>
                      )}
                      {canUseSelfService && order.can_request_return && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="min-h-11 w-full sm:w-auto"
                          onClick={() => setShowReturnForm((prev) => !prev)}
                        >
                          {showReturnForm ? t("common.cancel") : t("store.ext.track.requestReturn")}
                        </Button>
                      )}
                      {canUseSelfService && order.can_edit_shipping && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="min-h-11 w-full sm:w-auto"
                          onClick={() => {
                            setShipLine1(order.shipping_address?.line1 ?? "");
                            setShipCity(order.shipping_address?.city ?? "");
                            setShipPostal(order.shipping_address?.postal_code ?? "");
                            setShipCountry(order.shipping_address?.country ?? "US");
                            setShowShippingForm((prev) => !prev);
                          }}
                        >
                          {showShippingForm ? t("common.close") : t("store.ext.track.editShipping")}
                        </Button>
                      )}
                      {canUseSelfService && order.can_cancel && (
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          loading={orderOpBusy}
                          className="min-h-11 w-full sm:w-auto"
                          onClick={async () => {
                            if (!slug) return;
                            setOrderOpBusy(true);
                            try {
                              await cancelCustomerOrder(slug, order.order_id, {
                                reason: "Cancelled by customer in Order Center",
                              });
                              toast({ kind: "success", title: t("store.ext.track.orderCancelled") });
                              await refreshOrderById(order.order_id);
                            } catch (err) {
                              toast({
                                kind: "error",
                                title:
                                  err instanceof Error ? err.message : t("common.errorTitle"),
                              });
                            } finally {
                              setOrderOpBusy(false);
                            }
                          }}
                        >
                          {t("store.ext.track.cancelOrder")}
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="min-h-11 w-full sm:w-auto"
                        onClick={() => void refreshOrderById(order.order_id)}
                      >
                        <RefreshCw className="h-4 w-4" aria-hidden="true" />
                        {t("report.refreshStatus")}
                      </Button>
                      <Link
                        to={ROUTES.storeProducts(slug)}
                        className="inline-flex min-h-11 w-full items-center justify-center rounded-lg px-3 text-sm font-medium text-primary hover:bg-muted/50 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto sm:text-xs"
                      >
                        {t("store.cart.continueShopping")} →
                      </Link>
                    </div>
                    {!canUseSelfService && hasEligibleAction && (
                      <div className="rounded-lg border border-border bg-muted/20 px-3.5 py-2.5 text-xs text-muted-foreground">
                        <Link
                          to={ROUTES.storeAccount(slug)}
                          className="font-medium text-primary hover:underline"
                        >
                          {t("store.info.signInCta")}
                        </Link>{" "}
                        · {t("store.ext.track.signInForActions")}
                      </div>
                    )}
                    {canUseSelfService && showReturnForm && order.can_request_return && (
                      <form
                        className="space-y-3 border-t border-border pt-4"
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (!slug || !returnReason.trim()) return;
                          setReturnBusy(true);
                          try {
                            const amount = Math.max(
                              1,
                              order.total_cents - (order.refunded_cents || 0),
                            );
                            await createCustomerReturn(slug, {
                              order_id: order.order_id,
                              reason: returnReason.trim(),
                              refund_amount_cents: amount,
                            });
                            setReturnReason("");
                            setShowReturnForm(false);
                            toast({ kind: "success", title: t("store.ext.track.returnSubmitted") });
                            await refreshOrderById(order.order_id);
                          } catch (err) {
                            toast({
                              kind: "error",
                              title:
                                err instanceof Error
                                  ? err.message
                                  : t("common.errorTitle"),
                            });
                          } finally {
                            setReturnBusy(false);
                          }
                        }}
                      >
                        <Field
                          label={t("store.ext.track.returnReasonLabel")}
                          htmlFor="track-return-reason"
                          required
                        >
                          <Input
                            id="track-return-reason"
                            required
                            placeholder={t("store.ext.track.returnReasonPlaceholder")}
                            value={returnReason}
                            onChange={(e) => setReturnReason(e.target.value)}
                            className="min-h-11 text-base sm:text-sm"
                          />
                        </Field>
                        <Button type="submit" size="sm" loading={returnBusy} className="min-h-11 w-full sm:w-auto">
                          {t("store.ext.track.submitReturn")}
                        </Button>
                      </form>
                    )}

                    {canUseSelfService && showShippingForm && order.can_edit_shipping && (
                      <form
                        className="space-y-3 border-t border-border pt-4"
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (!slug) return;
                          setOrderOpBusy(true);
                          try {
                            await updateCustomerOrderShipping(slug, order.order_id, {
                              shipping_address: {
                                line1: shipLine1.trim(),
                                city: shipCity.trim(),
                                postal_code: shipPostal.trim(),
                                country: shipCountry.trim() || "US",
                              },
                            });
                            setShowShippingForm(false);
                            toast({ kind: "success", title: t("store.ext.track.shippingUpdated") });
                            await refreshOrderById(order.order_id);
                          } catch (err) {
                            toast({
                              kind: "error",
                              title:
                                err instanceof Error
                                  ? err.message
                                  : t("common.errorTitle"),
                            });
                          } finally {
                            setOrderOpBusy(false);
                          }
                        }}
                      >
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <Field label={t("store.checkout.address1")} htmlFor="track-ship-line1" required>
                            <Input
                              id="track-ship-line1"
                              required
                              value={shipLine1}
                              onChange={(e) => setShipLine1(e.target.value)}
                              className="min-h-11 text-base sm:text-sm"
                            />
                          </Field>
                          <Field label={t("store.checkout.city")} htmlFor="track-ship-city" required>
                            <Input
                              id="track-ship-city"
                              required
                              value={shipCity}
                              onChange={(e) => setShipCity(e.target.value)}
                              className="min-h-11 text-base sm:text-sm"
                            />
                          </Field>
                          <Field label={t("store.checkout.postalCode")} htmlFor="track-ship-postal" required>
                            <Input
                              id="track-ship-postal"
                              required
                              value={shipPostal}
                              onChange={(e) => setShipPostal(e.target.value)}
                              className="min-h-11 text-base sm:text-sm"
                            />
                          </Field>
                          <Field label={t("store.checkout.country")} htmlFor="track-ship-country" required>
                            <Input
                              id="track-ship-country"
                              required
                              value={shipCountry}
                              onChange={(e) => setShipCountry(e.target.value)}
                              className="min-h-11 text-base sm:text-sm"
                            />
                          </Field>
                        </div>
                        <Button type="submit" size="sm" loading={orderOpBusy} className="min-h-11 w-full sm:w-auto">
                          {t("common.save")}
                        </Button>
                      </form>
                    )}
                  </>
                );
              })()}
            </CardBody>
          </Card>
        </div>
      )}
    </div>
  );
}
