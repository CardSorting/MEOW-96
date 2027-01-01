// [LAYER: UI]
import { useState } from "react";
import {
  Bike,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  KeyRound,
  MessageSquare,
  Navigation,
  Phone,
  RefreshCw,
  ShieldAlert,
  Store,
  Truck,
  XCircle,
} from "lucide-react";
import { Link } from "react-router-dom";
import { fulfillOrder } from "@/api/console";
import {
  cancelOrderUberDirect,
  dispatchOrderUberDirect,
  quoteOrderLocalDelivery,
  syncOrderUberDirectStatus,
  type LocalDeliveryQuoteResponse,
} from "@/api/local-commerce";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { copyTextToClipboard } from "@/lib/format";
import {
  buildSafeSmsHref,
  buildSafeTelHref,
  computePerishableAlert,
  formatPickupCode,
  loadLocalPickupConfig,
} from "@/lib/local-commerce-ops";
import { ROUTES } from "@/lib/routes";
import { sanitizeExternalUrl, sanitizeSafeImageUrl } from "@/lib/socials";
import type { CmsCustomerRecord, CmsOrderRecord, CmsShipmentRecord } from "@/types/galx";

interface OrderDetailUberPanelProps {
  activeSlug: string;
  orderId: string;
  order: CmsOrderRecord;
  customer: CmsCustomerRecord | null;
  orderShipments: CmsShipmentRecord[];
  disabled?: boolean;
  onLabelPurchased: () => Promise<void>;
}

export function OrderDetailUberPanel({
  activeSlug,
  orderId,
  order,
  customer,
  orderShipments,
  disabled,
  onLabelPurchased,
}: OrderDetailUberPanelProps) {
  const { toast } = useToast();
  const { t, formatMoney, formatDate } = useI18n();

  const [quote, setQuote] = useState<LocalDeliveryQuoteResponse | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [dispatching, setDispatching] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [canceling, setCanceling] = useState(false);

  const [dropoffPhone, setDropoffPhone] = useState(
    order.shipping_address?.phone || customer?.phone || "",
  );
  const [dropoffNotes, setDropoffNotes] = useState(
    order.shipping_address?.delivery_instructions || "",
  );
  const [tipUsd, setTipUsd] = useState("0");
  const [manifestSize, setManifestSize] = useState<"small" | "medium" | "large">("small");
  const [forceRoboCourier, setForceRoboCourier] = useState(true);
  const [cancelReason, setCancelReason] = useState("");
  const [completingPickup, setCompletingPickup] = useState(false);

  const activeUber = orderShipments.find(
    (s) =>
      s.delivery_mode === "uber_direct" &&
      s.status !== "canceled" &&
      s.status !== "returned",
  );
  const activeSelfDelivery = orderShipments.find(
    (s) =>
      s.delivery_mode === "self_delivery" &&
      s.status !== "canceled" &&
      s.status !== "returned",
  );
  const selfRouteId = activeSelfDelivery?.external_delivery_id?.split(":")[0]?.trim() || "";
  const isTerminal =
    activeUber?.status === "delivered" || activeUber?.status === "returned";
  const isQuoteExpired = Boolean(
    quote?.expires_at && Date.parse(quote.expires_at) < Date.now(),
  );

  async function handleQuote() {
    setQuoting(true);
    try {
      const res = await quoteOrderLocalDelivery(activeSlug, orderId);
      setQuote(res);
      if (!res.eligible) {
        toast({
          kind: "error",
          title: "Not eligible for Uber Direct",
          description: res.ineligible_reason || "Address outside configured local delivery zone.",
        });
      }
    } catch (err) {
      toast({
        kind: "error",
        title: "Uber Direct quote failed",
        description: err instanceof Error ? err.message : "Verify Uber Direct settings.",
      });
    } finally {
      setQuoting(false);
    }
  }

  async function handleDispatch() {
    setDispatching(true);
    try {
      const tipNum = Number.parseFloat(tipUsd || "0");
      const tipCents = Number.isFinite(tipNum) && tipNum > 0 ? Math.round(tipNum * 100) : 0;
      const sh = await dispatchOrderUberDirect(activeSlug, orderId, {
        quote_id: quote?.quote_id && !isQuoteExpired ? quote.quote_id : undefined,
        dropoff_phone: dropoffPhone.trim() || undefined,
        dropoff_notes: dropoffNotes.trim() || undefined,
        tip_cents: tipCents > 0 ? tipCents : undefined,
        manifest_size: manifestSize,
        force_robo_courier: forceRoboCourier,
      });
      toast({
        kind: "success",
        title: "Uber Direct Courier Dispatched",
        description: `Delivery ${sh.external_delivery_id || sh.tracking_number}`,
      });
      await onLabelPurchased();
    } catch (err) {
      toast({
        kind: "error",
        title: "Courier dispatch failed",
        description: err instanceof Error ? err.message : "Unable to dispatch courier.",
      });
    } finally {
      setDispatching(false);
    }
  }

  async function handleSync() {
    setSyncing(true);
    try {
      const sh = await syncOrderUberDirectStatus(activeSlug, orderId);
      toast({
        kind: "success",
        title: "Courier status synced",
        description: formatStatusLabel(sh.status),
      });
      await onLabelPurchased();
    } catch (err) {
      toast({
        kind: "error",
        title: "Sync failed",
        description: err instanceof Error ? err.message : "Unable to poll Uber Direct status.",
      });
    } finally {
      setSyncing(false);
    }
  }

  async function handleCancel() {
    setCanceling(true);
    try {
      await cancelOrderUberDirect(activeSlug, orderId, cancelReason.trim());
      toast({ kind: "info", title: "Uber Direct courier canceled" });
      await onLabelPurchased();
    } catch (err) {
      toast({
        kind: "error",
        title: "Cancel failed",
        description: err instanceof Error ? err.message : "Unable to cancel courier.",
      });
    } finally {
      setCanceling(false);
    }
  }

  async function handleCompletePickup() {
    setCompletingPickup(true);
    try {
      await fulfillOrder(activeSlug, orderId, {
        carrier: "Local Store Pickup",
        tracking_number: `PICKUP-${orderId.slice(-8).toUpperCase()}`,
      });
      toast({ kind: "success", title: "Store pickup marked picked up" });
      await onLabelPurchased();
    } catch (err) {
      toast({
        kind: "error",
        title: "Pickup completion failed",
        description: err instanceof Error ? err.message : "Unable to mark store pickup.",
      });
    } finally {
      setCompletingPickup(false);
    }
  }

  const safeTrackUrl = activeUber?.tracking_url ? sanitizeExternalUrl(activeUber.tracking_url) : null;
  const safePodUrl = activeUber?.proof_of_delivery_url
    ? sanitizeExternalUrl(activeUber.proof_of_delivery_url)
    : null;
  const pickupCode = formatPickupCode(orderId);
  const pickupConfig = loadLocalPickupConfig(activeSlug);
  const safeCustomerTel = buildSafeTelHref(dropoffPhone || customer?.phone);
  const safeCustomerSms = buildSafeSmsHref(
    dropoffPhone || customer?.phone,
    order.delivery_method === "local_pickup"
      ? `Your order ${pickupCode} is ready for pickup!`
      : `Your local delivery order ${pickupCode} is getting ready!`,
  );
  const openLocalSla =
    order.fulfillment_status.toLowerCase() !== "fulfilled"
      ? computePerishableAlert(order.updated_at || order.created_at, pickupConfig.perishableSlaMinutes)
      : null;

  return (
    <div className="space-y-3 rounded-xl border border-border bg-background-lighter p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-foreground">
          <Bike className="h-4 w-4 text-primary" aria-hidden="true" />
          {t("console.ext.orders.uberDirect")}
          <span className="rounded border border-primary/30 bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-primary">
            {pickupCode}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {openLocalSla && openLocalSla.level !== "ok" && (
            <Badge tone={openLocalSla.level === "urgent" ? "destructive" : "warning"}>
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3" aria-hidden="true" />
                {openLocalSla.label}
              </span>
            </Badge>
          )}
          {order.delivery_method === "local_courier_uber" && (
            <Badge tone="primary">Buyer Selected Local Courier</Badge>
          )}
          {order.delivery_method === "local_delivery_self" && (
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="success">Buyer Selected Store Local Delivery</Badge>
              {!activeSelfDelivery && (
                <Link
                  to={`${ROUTES.consoleDeliveryRoutes}?orders=${encodeURIComponent(orderId)}`}
                  className="inline-flex min-h-11 items-center gap-1 rounded-md border border-primary/40 bg-primary/5 px-2.5 text-[11px] font-semibold text-primary hover:bg-primary/10 sm:min-h-7"
                >
                  <Navigation className="h-3 w-3" aria-hidden="true" />
                  Add to Delivery Route
                </Link>
              )}
            </div>
          )}
          {order.delivery_method === "local_pickup" && (
            <Badge tone="warning">Buyer Selected Store Pickup</Badge>
          )}
        </div>
      </div>

      {(safeCustomerTel || safeCustomerSms) && (
        <div className="flex flex-wrap items-center gap-2">
          {safeCustomerTel && (
            <a
              href={safeCustomerTel}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Phone className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Call Customer
            </a>
          )}
          {safeCustomerSms && (
            <a
              href={safeCustomerSms}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <MessageSquare className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Text Customer
            </a>
          )}
        </div>
      )}

      {activeSelfDelivery ? (
        <div className="space-y-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-semibold text-foreground">
              <Truck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              In-House Local Delivery · {activeSelfDelivery.tracking_number}
            </div>
            <Badge tone={statusTone(activeSelfDelivery.status)}>
              {formatStatusLabel(activeSelfDelivery.status)}
            </Badge>
          </div>
          {activeSelfDelivery.courier_name && (
            <div className="text-muted-foreground">
              {t("console.ext.routes.driverName")}: <strong className="text-foreground">{activeSelfDelivery.courier_name}</strong>
              {activeSelfDelivery.courier_eta
                ? ` · ETA ${formatDate(activeSelfDelivery.courier_eta)}`
                : ""}
            </div>
          )}
          {activeSelfDelivery.verification_pin && (
            <div className="inline-flex items-center gap-1.5 rounded border border-primary/30 bg-card px-2 py-0.5 font-mono font-bold text-primary">
              <KeyRound className="h-3 w-3" aria-hidden="true" />
              PIN: {activeSelfDelivery.verification_pin}
            </div>
          )}
          {activeSelfDelivery.proof_of_delivery_url && (() => {
            const safeSelfPod = sanitizeSafeImageUrl(activeSelfDelivery.proof_of_delivery_url);
            if (!safeSelfPod) return null;
            return safeSelfPod.startsWith("data:image/") ? (
              <img
                src={safeSelfPod}
                alt="In-house delivery proof photo"
                className="h-24 w-36 rounded-md border border-border object-cover"
              />
            ) : (
              <div>
                <a
                  href={safeSelfPod}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                >
                  View Delivery Proof Photo
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              </div>
            );
          })()}
          <div>
            <Link
              to={
                selfRouteId
                  ? `${ROUTES.consoleDeliveryRoutes}?route=${encodeURIComponent(selfRouteId)}`
                  : ROUTES.consoleDeliveryRoutes
              }
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-3 font-medium text-foreground hover:bg-muted"
            >
              <Navigation className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Manage in Delivery Routes
            </Link>
          </div>
        </div>
      ) : activeUber ? (
        <div className="space-y-3 rounded-lg border border-border bg-card p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-mono font-semibold text-foreground">
                {activeUber.external_delivery_id || activeUber.tracking_number}
              </div>
              {activeUber.courier_name && (
                <div className="text-muted-foreground">Courier: {activeUber.courier_name}</div>
              )}
              {activeUber.courier_eta && (
                <div className="text-muted-foreground">
                  ETA: {formatDate(activeUber.courier_eta)}
                </div>
              )}
            </div>
            <Badge tone={statusTone(activeUber.status)}>
              {formatStatusLabel(activeUber.status)}
            </Badge>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeUber.verification_pin && (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-primary/30 bg-primary/10 px-2.5 py-1 font-mono font-bold text-primary">
                <KeyRound className="h-3 w-3" aria-hidden="true" />
                PIN: {activeUber.verification_pin}
                <button
                  type="button"
                  onClick={() => {
                    void copyTextToClipboard(activeUber.verification_pin || "");
                    toast({ kind: "success", title: "Delivery PIN copied" });
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded border border-border bg-card px-1.5 py-0.5 font-sans text-[10px] font-medium text-foreground hover:bg-muted"
                >
                  <Copy className="h-2.5 w-2.5" aria-hidden="true" />
                  {t("common.copy")}
                </button>
              </span>
            )}
            {safeTrackUrl && (
              <a
                href={safeTrackUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 font-medium text-foreground hover:bg-muted"
              >
                Live Map <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            )}
            {safePodUrl && (
              <a
                href={safePodUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-md border border-success/40 bg-success/10 px-2.5 py-1 font-medium text-foreground hover:bg-success/20"
              >
                POD Photo <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-border pt-2.5">
            <Button type="button" size="sm" variant="outline" loading={syncing} onClick={handleSync}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {t("console.ext.common.refreshStatus")}
            </Button>
            {!isTerminal && (
              <div className="flex flex-1 flex-wrap items-center gap-2">
                <Input
                  id="uber-cancel-reason"
                  aria-label={t("console.ext.common.reason")}
                  placeholder={t("console.ext.common.reason")}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  className="h-8 max-w-xs text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  loading={canceling}
                  onClick={handleCancel}
                >
                  <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("common.cancel")}
                </Button>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3 text-xs">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Dropoff Phone" htmlFor="uber-dropoff-phone" required>
              <Input
                id="uber-dropoff-phone"
                placeholder="+14155550199"
                value={dropoffPhone}
                onChange={(e) => setDropoffPhone(e.target.value)}
              />
            </Field>
            <Field label="Dropoff Notes" htmlFor="uber-dropoff-notes">
              <Input
                id="uber-dropoff-notes"
                placeholder="Gate code, meet at lobby, etc."
                value={dropoffNotes}
                onChange={(e) => setDropoffNotes(e.target.value)}
              />
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Package Size" htmlFor="uber-size">
              <Select
                id="uber-size"
                value={manifestSize}
                onChange={(e) => setManifestSize(e.target.value as "small" | "medium" | "large")}
              >
                <option value="small">Small (Singles / Deck Box)</option>
                <option value="medium">Medium (Booster / ETB)</option>
                <option value="large">Large (Sealed Case)</option>
              </Select>
            </Field>
            <Field label="Courier Tip (USD)" htmlFor="uber-tip">
              <Input
                id="uber-tip"
                value={tipUsd}
                onChange={(e) => setTipUsd(e.target.value)}
              />
            </Field>
            <div className="flex items-end pb-2">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={forceRoboCourier}
                  onChange={(e) => setForceRoboCourier(e.target.checked)}
                  className="rounded border-input"
                />
                Robo Courier (Sandbox)
              </label>
            </div>
          </div>

          {quote && (
            <div className="rounded-lg border border-border bg-card p-2.5 text-xs">
              {quote.eligible ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <strong>Courier Quote:</strong>{" "}
                    {formatMoney(quote.courier_fee_cents, order.currency)}{" "}
                    <span className="text-muted-foreground">
                      (Buyer fee: {formatMoney(quote.customer_fee_cents, order.currency)}, Subsidy:{" "}
                      {formatMoney(quote.subsidized_cents, order.currency)})
                    </span>
                    {quote.dropoff_eta_minutes && (
                      <span className="ms-2 text-muted-foreground">
                        ETA ~{quote.dropoff_eta_minutes}m
                      </span>
                    )}
                    {isQuoteExpired && (
                      <span className="ms-2 font-semibold text-amber-600 dark:text-amber-400">
                        (Quote expired — refresh before dispatch)
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {quote.verification_required.map((v) => (
                      <Badge key={v} tone="neutral">
                        {v}
                      </Badge>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-destructive">
                  <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{quote.ineligible_reason}</span>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {order.delivery_method === "local_pickup" &&
              order.fulfillment_status.toLowerCase() !== "fulfilled" && (
                <Button
                  type="button"
                  size="sm"
                  disabled={disabled}
                  loading={completingPickup}
                  onClick={handleCompletePickup}
                >
                  <Store className="h-3.5 w-3.5" aria-hidden="true" />
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Complete Store Pickup
                </Button>
              )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={disabled}
              loading={quoting}
              onClick={handleQuote}
            >
              Get Uber Quote
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={disabled || !dropoffPhone.trim()}
              loading={dispatching}
              onClick={handleDispatch}
            >
              <Bike className="h-3.5 w-3.5" aria-hidden="true" />
              Dispatch Uber Direct Courier
            </Button>
            {order.fulfillment_status.toLowerCase() !== "fulfilled" && (
              <Link
                to={`${ROUTES.consoleDeliveryRoutes}?order=${encodeURIComponent(orderId)}`}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted"
              >
                <Navigation className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                Plan on Delivery Route
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
