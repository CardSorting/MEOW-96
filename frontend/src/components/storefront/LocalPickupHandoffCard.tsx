// [LAYER: UI]
import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  BellRing,
  Car,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  MapPin,
  MessageSquare,
  Navigation,
  Phone,
  Store,
  UtensilsCrossed,
} from "lucide-react";
import { Link } from "react-router-dom";
import type { PublicLocalCommerceOptions } from "@/api/local-commerce";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field, Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { copyTextToClipboard } from "@/lib/format";
import {
  buildSafeMapsLinks,
  buildSafeSmsHref,
  buildSafeTelHref,
  formatPickupCode,
  getArrivalCheckinForOrder,
  recordCustomerArrivalCheckin,
  type ArrivalCheckinMethod,
  type ArrivalCheckinRecord,
} from "@/lib/local-commerce-ops";
import {
  buildPickupMilestones,
  buildPickupSmsTemplate,
  formatSafeTimeFromIso,
  formatScheduledDateTag,
  getProfileCheckoutCopy,
  loadOrderPickupMetadata,
  resolveEffectivePickupConfig,
} from "@/lib/storefront-pickup-helpers";
import { TouchlessContractSummary } from "@/components/storefront/TouchlessContractSummary";
import type { PublicOrderStatusRecord } from "@/types/galx";

interface LocalPickupHandoffCardProps {
  slug: string;
  order: PublicOrderStatusRecord;
  localOptions?: PublicLocalCommerceOptions | null;
  showStepper?: boolean;
  trackOrderHref?: string;
  onCheckinChange?: () => void;
}

export function LocalPickupHandoffCard({
  slug,
  order,
  localOptions,
  showStepper = false,
  trackOrderHref,
  onCheckinChange,
}: LocalPickupHandoffCardProps) {
  const { toast } = useToast();
  const { t } = useI18n();
  const orderMeta = useMemo(
    () => loadOrderPickupMetadata(slug, order.order_id),
    [slug, order.order_id],
  );
  const pickupConfig = useMemo(
    () => resolveEffectivePickupConfig(slug, localOptions),
    [slug, localOptions],
  );

  const [checkin, setCheckin] = useState<ArrivalCheckinRecord | null>(() =>
    getArrivalCheckinForOrder(slug, order.order_id),
  );
  const [editingArrival, setEditingArrival] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [method, setMethod] = useState<ArrivalCheckinMethod>(
    () => checkin?.method ?? orderMeta?.handoffMethod ?? "counter",
  );
  const [vehicleNote, setVehicleNote] = useState(
    () => checkin?.vehicleNote ?? orderMeta?.vehicleNote ?? "",
  );
  const [spotNumber, setSpotNumber] = useState(
    () => checkin?.spotNumber ?? orderMeta?.spotNumber ?? "",
  );

  useEffect(() => {
    const existing = getArrivalCheckinForOrder(slug, order.order_id);
    setCheckin(existing);
    setMethod(existing?.method ?? orderMeta?.handoffMethod ?? "counter");
    setVehicleNote(existing?.vehicleNote ?? orderMeta?.vehicleNote ?? "");
    setSpotNumber(existing?.spotNumber ?? orderMeta?.spotNumber ?? "");
    setEditingArrival(false);
  }, [slug, order.order_id, orderMeta]);

  const activeProfile = orderMeta?.businessProfile ?? pickupConfig.businessProfile;
  const profileCopy = useMemo(() => getProfileCheckoutCopy(activeProfile), [activeProfile]);
  const pickupCode = formatPickupCode(order.order_id);
  const milestones = useMemo(
    () => buildPickupMilestones(order, orderMeta, checkin, activeProfile),
    [order, orderMeta, checkin, activeProfile],
  );

  const st = (order.status || "").toLowerCase();
  const ff = (order.fulfillment_status || "").toLowerCase();
  const isCancelled = st === "cancelled" || st === "canceled" || st === "refunded" || st === "failed";
  const isPickedUp =
    Boolean(checkin?.handedOffAtIso) ||
    st === "delivered" ||
    st === "fulfilled" ||
    st === "picked_up" ||
    ff === "fulfilled" ||
    ff === "picked_up";

  const pickupAddress = orderMeta?.pickupAddress || pickupConfig.pickupAddress;
  const pickupLabel = orderMeta?.pickupLabel || localOptions?.pickup_label || "Store Pickup Counter";
  const parkingNote =
    orderMeta?.parkingInstructions ||
    pickupConfig.parkingInstructions ||
    localOptions?.pickup_instructions ||
    "";
  const contactPhone = orderMeta?.contactPhone || pickupConfig.contactPhone;
  const smsEnabled = orderMeta?.contactSmsEnabled ?? pickupConfig.contactSmsEnabled;

  const effectiveMethod: ArrivalCheckinMethod = pickupConfig.curbsideEnabled ? method : "counter";
  const mapsLinks = buildSafeMapsLinks(pickupAddress);
  const telHref = buildSafeTelHref(contactPhone);
  const smsHref = smsEnabled
    ? buildSafeSmsHref(
        contactPhone,
        buildPickupSmsTemplate(
          order.order_id,
          effectiveMethod,
          effectiveMethod === "curbside" ? vehicleNote : "",
          effectiveMethod === "curbside" ? spotNumber : "",
        ),
      )
    : null;

  async function handleCopyCode() {
    const ok = await copyTextToClipboard(pickupCode);
    if (!ok) {
      toast({ kind: "error", title: t("common.errorTitle") });
      return;
    }
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 2000);
    toast({ kind: "success", title: t("common.copied") });
  }

  function handleNotifyArrival() {
    try {
      const record = recordCustomerArrivalCheckin(slug, {
        orderId: order.order_id,
        customerName: orderMeta?.customerName || "",
        method: effectiveMethod,
        vehicleNote: effectiveMethod === "curbside" ? vehicleNote : "",
        spotNumber: effectiveMethod === "curbside" ? spotNumber : "",
      });
      setCheckin(record);
      setEditingArrival(false);
      onCheckinChange?.();
      toast({
        kind: "success",
        title: `${profileCopy.opsLabel} notified!`,
        description:
          effectiveMethod === "curbside"
            ? "Stay in your car — we'll bring your order right out."
            : "Head to the pickup counter and show your pickup code & PIN.",
      });
    } catch (err) {
      toast({
        kind: "error",
        title: "Could not send arrival notice",
        description: err instanceof Error ? err.message : "Try again",
      });
    }
  }

  const scheduledDayTag = formatScheduledDateTag(orderMeta?.scheduledDateKey);
  const timingSummary =
    orderMeta?.timingMode === "scheduled" && orderMeta.scheduledSlotLabel
      ? `Scheduled: ${scheduledDayTag ? `${scheduledDayTag} ` : ""}${orderMeta.scheduledSlotLabel}`
      : typeof orderMeta?.asapEtaMinutes === "number"
        ? `ASAP Pickup (~${orderMeta.asapEtaMinutes} min)`
        : localOptions?.pickup_prep_minutes
          ? `Estimated prep: ~${localOptions.pickup_prep_minutes} min`
          : "Preparing at store";
  const handedOffTimeLabel = formatSafeTimeFromIso(checkin?.handedOffAtIso);
  const ackTimeLabel = formatSafeTimeFromIso(checkin?.acknowledgedAtIso);
  const checkedInTimeLabel = formatSafeTimeFromIso(checkin?.checkedInAtIso);

  return (
    <Card>
      <CardHeader
        title={t("store.ext.checkout.localPickup")}
        description={t("store.ext.pickup.handoffDesc")}
        actions={<Store className="h-4 w-4 text-primary" aria-hidden="true" />}
      />
      <CardBody className="space-y-4">
        <div className="flex flex-col gap-3 rounded-xl border-2 border-primary/30 bg-primary/5 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {t("store.ext.pickup.pickupCode")}
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                data-testid="pickup-code-badge"
                className="font-mono text-3xl font-black tracking-widest text-foreground sm:text-4xl"
              >
                {pickupCode}
              </span>
              <Badge tone={effectiveMethod === "curbside" ? "primary" : "neutral"}>
                {effectiveMethod === "curbside" ? t("store.ext.checkout.curbside") : t("store.ext.checkout.storeCounter")}
              </Badge>
            </div>
            <div className="text-xs text-muted-foreground">{timingSummary}</div>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyCode()}
            aria-label={t("common.copy")}
            className="inline-flex min-h-11 w-full shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-4 text-xs font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto"
          >
            {copiedCode ? (
              <>
                <Check className="h-4 w-4 text-success" aria-hidden="true" />
                {t("common.copied")}
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" aria-hidden="true" />
                {t("common.copy")}
              </>
            )}
          </button>
        </div>

        {/* Live Touchless Handoff, Verification PIN, Staging & Custody Chain */}
        <TouchlessContractSummary
          slug={slug}
          orderId={order.order_id}
          orderMeta={orderMeta}
          pickupConfig={pickupConfig}
          fallbackShipmentPin={order.shipments?.find((s) => s.verification_pin)?.verification_pin}
        />

        {/* Vertical-Aware Pickup Status Stepper */}
        {showStepper && (
          <div className="space-y-2.5" aria-label={`${profileCopy.opsLabel} pickup status`}>
            <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {profileCopy.opsLabel} Progress
            </div>
            <ol className="flex flex-col gap-0 sm:grid sm:grid-cols-4 sm:gap-2">
              {milestones.map((step, idx) => {
                const isLast = idx === milestones.length - 1;
                const isDone = step.state === "completed";
                const isCurrent = step.state === "current";
                const isFailed = step.state === "failed";
                return (
                  <li
                    key={step.key}
                    aria-current={isCurrent ? "step" : undefined}
                    className="relative flex gap-3 pb-3.5 last:pb-0 sm:flex-col sm:items-center sm:gap-1.5 sm:pb-0 sm:text-center"
                  >
                    {!isLast && (
                      <span
                        aria-hidden="true"
                        className={`absolute start-3.5 top-7 bottom-0 w-0.5 sm:start-[calc(50%+16px)] sm:top-3.5 sm:bottom-auto sm:h-0.5 sm:w-[calc(100%-24px)] ${
                          isDone ? "bg-primary" : "bg-border"
                        }`}
                      />
                    )}
                    <span
                      aria-hidden="true"
                      className={`relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 text-xs font-bold ${
                        isDone
                          ? "border-primary bg-primary text-primary-foreground"
                          : isCurrent
                            ? "border-primary bg-background text-primary ring-4 ring-primary/15"
                            : isFailed
                              ? "border-destructive bg-destructive/10 text-destructive"
                              : "border-border bg-muted/40 text-muted-foreground"
                      }`}
                    >
                      {isDone ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : isFailed ? (
                        <AlertCircle className="h-3.5 w-3.5" />
                      ) : (
                        idx + 1
                      )}
                    </span>
                    <div className="min-w-0 pt-0.5 sm:pt-0">
                      <div
                        className={`text-xs font-semibold ${
                          isDone || isCurrent
                            ? "text-foreground"
                            : isFailed
                              ? "text-destructive"
                              : "text-muted-foreground"
                        }`}
                      >
                        {step.label}
                      </div>
                      {step.detail && (
                        <div className="mt-0.5 text-[11px] text-muted-foreground">{step.detail}</div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        )}

        {/* 1-Tap "I'm Here! Notify Kitchen" Section */}
        {!isCancelled && (
          <div className="space-y-3 rounded-xl border border-border bg-card p-3.5">
            {isPickedUp ? (
              <div className="flex items-start gap-2.5 text-xs text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div className="min-w-0 font-medium">
                  {handedOffTimeLabel
                    ? `Picked up at ${handedOffTimeLabel} — enjoy your order!`
                    : "Order picked up — enjoy!"}
                </div>
              </div>
            ) : checkin && !editingArrival ? (
              <div
                role="status"
                className="space-y-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-900 dark:text-emerald-200"
              >
                <div className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="font-semibold">
                      {ackTimeLabel
                        ? `${profileCopy.opsLabel} confirmed at ${ackTimeLabel} — bringing your order right out!`
                        : `${profileCopy.opsLabel} notified${checkedInTimeLabel ? ` at ${checkedInTimeLabel}` : ""} — ${
                            checkin.method === "curbside"
                              ? "we'll bring it right out!"
                              : "we'll have it ready at the counter!"
                          }`}
                    </div>
                    {(checkin.vehicleNote || checkin.spotNumber) && (
                      <div className="text-[11px] opacity-90">
                        Curbside details:{" "}
                        {[checkin.vehicleNote, checkin.spotNumber ? `Spot ${checkin.spotNumber}` : ""]
                          .filter(Boolean)
                          .join(" · ")}
                      </div>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingArrival(true)}
                  className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-current/25 bg-background/80 px-3 text-xs font-semibold text-foreground hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Update arrival / spot details
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                  <BellRing className="h-4 w-4 text-primary" aria-hidden="true" />
                  <span>{t("store.ext.pickup.arrivedQuestion")}</span>
                </div>

                {pickupConfig.curbsideEnabled && (
                  <div role="radiogroup" aria-label={t("store.ext.pickup.handoffCustody")} className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={method === "counter"}
                      onClick={() => setMethod("counter")}
                      className={`flex min-h-11 items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        method === "counter"
                          ? "border-primary bg-primary/10 text-foreground"
                          : "border-border bg-background text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <Store className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      {t("store.ext.checkout.storeCounter")}
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={method === "curbside"}
                      onClick={() => setMethod("curbside")}
                      className={`flex min-h-11 items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        method === "curbside"
                          ? "border-primary bg-primary/10 text-foreground"
                          : "border-border bg-background text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <Car className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      {t("store.ext.checkout.curbside")}
                    </button>
                  </div>
                )}

                {effectiveMethod === "curbside" && (
                  <div className="grid gap-2.5 sm:grid-cols-3">
                    <div className="sm:col-span-2">
                      <Field label={t("store.ext.pickup.vehicleLabel")} htmlFor={`arr-car-${order.order_id}`}>
                        <Input
                          id={`arr-car-${order.order_id}`}
                          placeholder={t("store.ext.pickup.vehicleLabel")}
                          maxLength={140}
                          value={vehicleNote}
                          onChange={(e) => setVehicleNote(e.target.value)}
                          className="min-h-11 text-base sm:text-sm"
                        />
                      </Field>
                    </div>
                    <Field label={t("store.ext.pickup.spotLabel")} htmlFor={`arr-spot-${order.order_id}`}>
                      <Input
                        id={`arr-spot-${order.order_id}`}
                        placeholder="#2"
                        maxLength={24}
                        value={spotNumber}
                        onChange={(e) => setSpotNumber(e.target.value)}
                        className="min-h-11 text-base sm:text-sm"
                      />
                    </Field>
                  </div>
                )}

                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <Button
                    type="button"
                    size="md"
                    onClick={handleNotifyArrival}
                    className="min-h-12 w-full sm:w-auto"
                  >
                    <BellRing className="h-4 w-4" aria-hidden="true" />
                    {t("store.ext.pickup.imHereBtn")}
                  </Button>
                  {editingArrival && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setEditingArrival(false)}
                      className="min-h-11 w-full sm:w-auto"
                    >
                      {t("common.cancel")}
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Pickup Location, Notes & 1-Tap Contact / Directions */}
        <div className="space-y-3 text-xs">
          {(pickupAddress || parkingNote || localOptions?.store_hours_note) && (
            <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/30 p-3">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <div className="min-w-0 space-y-0.5">
                <div className="font-semibold text-foreground">{pickupLabel}</div>
                {pickupAddress && <div className="break-words text-muted-foreground">{pickupAddress}</div>}
                {parkingNote && <div className="text-foreground">{parkingNote}</div>}
                {localOptions?.store_hours_note && (
                  <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                    <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>{localOptions.store_hours_note}</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {(orderMeta?.dietaryNotes || order.shipping_address?.delivery_instructions) && (
            <div className="flex items-start gap-2 rounded-lg border border-border bg-background px-3 py-2">
              <UtensilsCrossed className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
              <div className="min-w-0 break-words text-muted-foreground">
                <span className="font-semibold text-foreground">Order Notes: </span>
                {orderMeta?.dietaryNotes || order.shipping_address?.delivery_instructions}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {telHref && (
              <a
                href={telHref}
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-initial"
              >
                <Phone className="h-4 w-4 text-primary" aria-hidden="true" />
                {profileCopy.contactCallLabel}
              </a>
            )}
            {smsHref && (
              <a
                href={smsHref}
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-initial"
              >
                <MessageSquare className="h-4 w-4 text-primary" aria-hidden="true" />
                {profileCopy.contactTextLabel}
              </a>
            )}
            {mapsLinks && (
              <>
                <a
                  href={mapsLinks.googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-initial"
                >
                  <Navigation className="h-4 w-4 text-primary" aria-hidden="true" />
                  Google Maps
                  <ExternalLink className="h-3 w-3 opacity-60" aria-hidden="true" />
                </a>
                <a
                  href={mapsLinks.appleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:flex-initial"
                >
                  <MapPin className="h-4 w-4 text-primary" aria-hidden="true" />
                  Apple Maps
                  <ExternalLink className="h-3 w-3 opacity-60" aria-hidden="true" />
                </a>
              </>
            )}
            {trackOrderHref && (
              <Link
                to={trackOrderHref}
                className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto"
              >
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                View Live Pickup Status
              </Link>
            )}
          </div>
        </div>
      </CardBody>
    </Card>
  );
}
