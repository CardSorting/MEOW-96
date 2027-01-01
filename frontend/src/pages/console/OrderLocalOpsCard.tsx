// [LAYER: UI]
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BellRing,
  Car,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  MessageSquare,
  Phone,
  Store,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { classifyDeliveryNote } from "@/lib/delivery-route-helpers";
import { copyTextToClipboard } from "@/lib/format";
import {
  acknowledgeArrivalCheckin,
  buildSafeSmsHref,
  buildSafeTelHref,
  completeArrivalCheckin,
  computeHoldExpiration,
  computePerishableAlert,
  formatPickupCode,
  getArrivalCheckinForOrder,
  getBusinessProfileCopy,
  loadLocalPickupConfig,
  type ArrivalCheckinRecord,
} from "@/lib/local-commerce-ops";
import type { CmsCustomerRecord, CmsOrderRecord } from "@/types/galx";

interface OrderLocalOpsCardProps {
  activeSlug: string;
  order: CmsOrderRecord;
  customer: CmsCustomerRecord | null;
}

export function OrderLocalOpsCard({
  activeSlug,
  order,
  customer,
}: OrderLocalOpsCardProps) {
  const { toast } = useToast();
  const { t } = useI18n();
  const [arrival, setArrival] = useState<ArrivalCheckinRecord | null>(() =>
    getArrivalCheckinForOrder(activeSlug, order.order_id),
  );

  const refreshArrival = useCallback(() => {
    setArrival(getArrivalCheckinForOrder(activeSlug, order.order_id));
  }, [activeSlug, order.order_id]);

  useEffect(() => {
    refreshArrival();
    if (typeof window === "undefined") return;
    const onSync = () => refreshArrival();
    window.addEventListener("storage", onSync);
    window.addEventListener("focus", onSync);
    return () => {
      window.removeEventListener("storage", onSync);
      window.removeEventListener("focus", onSync);
    };
  }, [refreshArrival]);

  const pickupCode = useMemo(() => formatPickupCode(order.order_id), [order.order_id]);
  const pickupConfig = useMemo(() => loadLocalPickupConfig(activeSlug), [activeSlug]);
  const profileCopy = useMemo(
    () => getBusinessProfileCopy(pickupConfig.businessProfile),
    [pickupConfig.businessProfile],
  );
  const noteInfo = useMemo(
    () => classifyDeliveryNote(order.shipping_address?.delivery_instructions),
    [order.shipping_address?.delivery_instructions],
  );

  const phone = order.shipping_address?.phone || customer?.phone || "";
  const telHref = useMemo(() => buildSafeTelHref(phone), [phone]);
  const smsHref = useMemo(
    () =>
      buildSafeSmsHref(
        phone,
        `Your order ${pickupCode} is ${profileCopy.readyActionLabel.toLowerCase()}!`,
      ),
    [phone, pickupCode, profileCopy.readyActionLabel],
  );

  const orderStatus = (order.status ?? "").toLowerCase();
  const fulfillmentStatus = (order.fulfillment_status ?? "").toLowerCase();
  const isOpen =
    fulfillmentStatus !== "fulfilled" &&
    orderStatus !== "fulfilled" &&
    orderStatus !== "cancelled" &&
    orderStatus !== "refunded";
  const isLocalOrder =
    order.delivery_method === "local_pickup" ||
    order.delivery_method === "local_delivery_self" ||
    order.delivery_method === "local_courier_uber" ||
    Boolean(arrival);

  const perishableAlert = useMemo(() => {
    if (!isOpen || !isLocalOrder) return null;
    if (pickupConfig.businessProfile === "restaurant_kitchen" || pickupConfig.businessProfile === "grocery_market") {
      const readyRef = arrival?.checkedInAtIso || order.updated_at || order.created_at;
      return computePerishableAlert(readyRef, pickupConfig.perishableSlaMinutes);
    }
    return null;
  }, [
    isOpen,
    isLocalOrder,
    pickupConfig.businessProfile,
    arrival?.checkedInAtIso,
    order.updated_at,
    order.created_at,
    pickupConfig.perishableSlaMinutes,
  ]);

  const holdExpiration = useMemo(() => {
    if (!isOpen || !isLocalOrder || perishableAlert) return null;
    const readyRef = arrival?.checkedInAtIso || order.updated_at || order.created_at;
    return computeHoldExpiration(readyRef, pickupConfig.holdWindowMinutes);
  }, [
    isOpen,
    isLocalOrder,
    perishableAlert,
    arrival?.checkedInAtIso,
    order.updated_at,
    order.created_at,
    pickupConfig.holdWindowMinutes,
  ]);

  function handleAcknowledge() {
    const updated = acknowledgeArrivalCheckin(activeSlug, order.order_id);
    setArrival(updated);
    if (updated) {
      toast({
        kind: "success",
        title: `Acknowledged arrival ${updated.pickupCode}`,
        description: "Customer notified that staff is on the way.",
      });
    }
  }

  function handleHandOff() {
    const updated = completeArrivalCheckin(activeSlug, order.order_id);
    setArrival(updated);
    if (updated) {
      toast({
        kind: "success",
        title: `Marked ${updated.pickupCode} handed off`,
      });
    }
  }

  const activeArrival = arrival && !arrival.handedOffAtIso ? arrival : null;

  return (
    <section
      aria-label={t("console.ext.orders.localOps")}
      className="space-y-3 rounded-2xl border border-border bg-card p-4 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/10 px-2.5 py-1 font-mono text-sm font-bold text-primary">
            {t("console.ext.orders.localOps")} · {pickupCode}
          </span>
          <button
            type="button"
            onClick={async () => {
              const ok = await copyTextToClipboard(pickupCode);
              toast({
                kind: ok ? "success" : "error",
                title: ok ? `Copied pickup code ${pickupCode}` : "Copy failed",
              });
            }}
            className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted sm:min-h-9"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            {t("common.copy")}
          </button>
          <Badge tone="neutral">{profileCopy.opsLabel}</Badge>
          {perishableAlert && (
            <Badge
              tone={
                perishableAlert.level === "urgent"
                  ? "destructive"
                  : perishableAlert.level === "warning"
                    ? "warning"
                    : "success"
              }
            >
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3" aria-hidden="true" />
                {profileCopy.slaLabel}: {perishableAlert.label}
              </span>
            </Badge>
          )}
          {holdExpiration && (
            <Badge tone={holdExpiration.isExpired ? "destructive" : "success"}>
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3" aria-hidden="true" />
                {profileCopy.slaLabel}: {holdExpiration.label}
              </span>
            </Badge>
          )}
        </div>

        {(telHref || smsHref) && (
          <div className="flex flex-wrap items-center gap-2">
            {telHref && (
              <a
                href={telHref}
                className="inline-flex min-h-11 sm:min-h-9 items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-3.5 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Phone className="h-4 w-4 text-primary" aria-hidden="true" />
                Call Customer
              </a>
            )}
            {smsHref && (
              <a
                href={smsHref}
                className="inline-flex min-h-11 sm:min-h-9 items-center justify-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <MessageSquare className="h-4 w-4" aria-hidden="true" />
                Text {profileCopy.readyActionLabel}
              </a>
            )}
          </div>
        )}
      </div>

      {activeArrival && (
        <div className="flex flex-col gap-3 rounded-xl border-2 border-amber-500/60 bg-amber-500/10 p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-foreground">
              <BellRing className="h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
              <span>Customer Checked In — I&apos;m Here!</span>
              <Badge tone={activeArrival.method === "curbside" ? "primary" : "neutral"}>
                {activeArrival.method === "curbside" ? (
                  <span className="inline-flex items-center gap-1">
                    <Car className="h-3 w-3" aria-hidden="true" />
                    Curbside
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1">
                    <Store className="h-3 w-3" aria-hidden="true" />
                    Counter
                  </span>
                )}
              </Badge>
              {activeArrival.spotNumber && (
                <Badge tone="warning">Spot {activeArrival.spotNumber}</Badge>
              )}
              {activeArrival.acknowledgedAtIso && <Badge tone="success">Acknowledged</Badge>}
            </div>
            {activeArrival.vehicleNote && (
              <div className="text-xs font-medium text-foreground">
                Vehicle / Location: {activeArrival.vehicleNote}
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={Boolean(activeArrival.acknowledgedAtIso)}
              className="min-h-11 flex-1 sm:flex-none"
              onClick={handleAcknowledge}
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              {activeArrival.acknowledgedAtIso ? "Acknowledged" : "Acknowledge"}
            </Button>
            <Button
              type="button"
              size="sm"
              className="min-h-11 flex-1 sm:flex-none"
              onClick={handleHandOff}
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              Handed Off
            </Button>
          </div>
        </div>
      )}

      {noteInfo && (
        <div
          className={`space-y-1.5 rounded-xl border-2 p-3 text-xs ${
            noteInfo.isUrgent
              ? "border-amber-500/70 bg-amber-500/10 text-foreground"
              : "border-primary/30 bg-primary/5 text-foreground"
          }`}
        >
          <div className="flex flex-wrap items-center gap-1.5 font-bold">
            <AlertTriangle
              className={`h-4 w-4 shrink-0 ${
                noteInfo.isUrgent ? "text-amber-700 dark:text-amber-300" : "text-primary"
              }`}
              aria-hidden="true"
            />
            <span>Dietary / Allergy / Gate &amp; Drop-Off Notes</span>
            {noteInfo.tags.map((tag) => (
              <Badge key={tag} tone={tag === "Allergy / Dietary" ? "destructive" : "warning"}>
                {tag}
              </Badge>
            ))}
          </div>
          <p className="break-words text-sm font-medium leading-snug text-foreground">
            {noteInfo.text}
          </p>
        </div>
      )}
    </section>
  );
}
