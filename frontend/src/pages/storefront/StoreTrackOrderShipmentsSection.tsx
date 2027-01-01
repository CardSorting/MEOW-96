// [LAYER: UI]
import { useState } from "react";
import { AlertCircle, Bike, Check, Copy, ExternalLink, KeyRound, Package, Truck } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { copyTextToClipboard } from "@/lib/format";
import { getArrivalCheckinForOrder } from "@/lib/local-commerce-ops";
import { sanitizeExternalUrl, sanitizeSafeImageUrl } from "@/lib/socials";
import { formatStatusLabel, statusTone } from "@/lib/status";
import {
  buildPickupMilestones,
  loadOrderPickupMetadata,
} from "@/lib/storefront-pickup-helpers";
import type { PublicOrderStatusRecord } from "@/types/commerce";

type MilestoneState = "completed" | "current" | "upcoming" | "failed";

interface OrderMilestone {
  key: string;
  label: string;
  detail?: string;
  state: MilestoneState;
}

function normalizeMilestoneState(raw: string): MilestoneState {
  const s = (raw || "").toLowerCase();
  if (s === "completed" || s === "complete" || s === "done" || s === "delivered") return "completed";
  if (s === "active" || s === "current" || s === "in_progress" || s === "processing") return "current";
  if (s === "failed" || s === "cancelled" || s === "canceled" || s === "refunded") return "failed";
  return "upcoming";
}

function buildOrderMilestones(order: PublicOrderStatusRecord): OrderMilestone[] {
  if (order.steps && order.steps.length > 0) {
    return order.steps.map((step) => ({
      key: step.key,
      label: step.label,
      detail: step.detail,
      state: normalizeMilestoneState(step.state),
    }));
  }
  const st = (order.status || "").toLowerCase();
  const isCancelled = st === "cancelled" || st === "canceled" || st === "refunded" || st === "failed";
  const hasDelivered =
    st === "delivered" ||
    st === "fulfilled" ||
    Boolean(order.shipments?.some((s) => (s.status || "").toLowerCase() === "delivered"));
  const hasShipped =
    hasDelivered ||
    st === "shipped" ||
    st === "in_transit" ||
    Boolean(order.shipments && order.shipments.length > 0);
  const isConfirmed =
    hasShipped || st === "confirmed" || st === "processing" || (order.payment_status || "").toLowerCase() === "captured";

  return [
    { key: "placed", label: "Order Placed", state: "completed" },
    {
      key: "confirmed",
      label: "Confirmed",
      state: isCancelled ? "failed" : isConfirmed ? "completed" : "current",
    },
    {
      key: "shipped",
      label: order.delivery_method === "local_pickup" ? "Ready for Pickup" : "Shipped",
      state: isCancelled ? "upcoming" : hasShipped ? (hasDelivered ? "completed" : "current") : isConfirmed ? "current" : "upcoming",
    },
    {
      key: "delivered",
      label: order.delivery_method === "local_pickup" ? "Picked Up" : "Delivered",
      state: isCancelled ? "upcoming" : hasDelivered ? "completed" : "upcoming",
    },
  ];
}

export function StoreTrackOrderMilestoneStepper({
  order,
  slug,
}: {
  order: PublicOrderStatusRecord;
  slug?: string;
}) {
  const { t } = useI18n();
  const isPickup = order.delivery_method === "local_pickup";
  const milestones: OrderMilestone[] = isPickup
    ? buildPickupMilestones(
        order,
        slug ? loadOrderPickupMetadata(slug, order.order_id) : null,
        slug ? getArrivalCheckinForOrder(slug, order.order_id) : null,
      )
    : buildOrderMilestones(order);
  return (
    <div
      className="space-y-3"
      aria-label={t("store.order.progress")}
    >
      <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {t("store.order.progress")}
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
              className="relative flex gap-3 pb-4 last:pb-0 sm:flex-col sm:items-center sm:gap-2 sm:pb-0 sm:text-center"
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
                <div className="mt-0.5 text-[11px] text-muted-foreground">
                  {step.detail || formatStatusLabel(step.state)}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

interface StoreTrackOrderShipmentsSectionProps {
  shipments: PublicOrderStatusRecord["shipments"];
  locale: string;
}

export function StoreTrackOrderShipmentsSection({
  shipments,
}: StoreTrackOrderShipmentsSectionProps) {
  const { toast } = useToast();
  const { t, formatDate } = useI18n();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  if (!shipments || shipments.length === 0) return null;

  async function handleCopyValue(key: string, value: string) {
    if (!value) return;
    const ok = await copyTextToClipboard(value);
    if (!ok) {
      toast({ kind: "error", title: t("common.errorTitle") });
      return;
    }
    setCopiedId(key);
    window.setTimeout(() => setCopiedId((cur) => (cur === key ? null : cur)), 2000);
    toast({ kind: "success", title: t("common.copied") });
  }

  return (
    <div className="space-y-3 border-t border-border pt-4">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {t("store.ext.track.shipmentsTitle")} ({shipments.length})
        </div>
      </div>
      {shipments.map((sh) => {
        const safeTrackUrl = sh.tracking_url ? sanitizeExternalUrl(sh.tracking_url) : null;
        const safePodUrl = sh.proof_of_delivery_url
          ? sanitizeSafeImageUrl(sh.proof_of_delivery_url)
          : null;
        const isLocalDriver =
          sh.delivery_mode === "uber_direct" ||
          sh.delivery_mode === "self_delivery" ||
          Boolean(safeTrackUrl || sh.verification_pin || sh.courier_name || safePodUrl);
        const trackCopyKey = `track-${sh.shipment_id}`;
        const pinCopyKey = `pin-${sh.shipment_id}`;

        return (
          <div
            key={sh.shipment_id}
            className="space-y-3 rounded-xl border border-border bg-card p-3.5 text-xs shadow-2xs sm:p-4"
          >
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-start gap-2.5">
                <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Package className="h-4 w-4" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      {sh.carrier}
                    </span>
                    <Badge tone={statusTone(sh.status)}>{formatStatusLabel(sh.status)}</Badge>
                  </div>
                  <div className="break-all font-mono text-sm font-semibold text-foreground">
                    {sh.tracking_number}
                  </div>
                </div>
              </div>

              {sh.tracking_number && (
                <button
                  type="button"
                  onClick={() => void handleCopyValue(trackCopyKey, sh.tracking_number)}
                  aria-label={`${t("common.copy")} ${sh.tracking_number}`}
                  className="inline-flex min-h-11 w-full shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto"
                >
                  {copiedId === trackCopyKey ? (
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
              )}
            </div>

            {isLocalDriver && (
              <div className="space-y-2.5 rounded-lg border border-primary/20 bg-primary/5 p-3">
                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-start gap-2 font-medium text-foreground">
                    {sh.delivery_mode === "self_delivery" ? (
                      <Truck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    ) : (
                      <Bike className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    )}
                    <div className="min-w-0 leading-snug">
                      <span>
                        {sh.courier_name ||
                          (sh.delivery_mode === "self_delivery"
                            ? t("store.ext.checkout.localStoreDelivery")
                            : t("store.ext.checkout.localCourier"))}
                      </span>
                      {sh.courier_eta && (
                        <span className="block text-[11px] text-muted-foreground sm:ms-1 sm:inline">
                          {formatDate(sh.courier_eta)}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {safeTrackUrl && (
                      <a
                        href={safeTrackUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg border border-primary bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto"
                      >
                        {t("store.kb.orderLookupBtn")}
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    )}
                    {safePodUrl && !safePodUrl.startsWith("data:image/") && (
                      <a
                        href={safePodUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3.5 text-xs font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto"
                      >
                        {t("store.ext.track.proofOfDelivery")}
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </div>
                {safePodUrl && safePodUrl.startsWith("data:image/") && (
                  <div className="pt-1">
                    <img
                      src={safePodUrl}
                      alt={t("store.ext.track.proofOfDelivery")}
                      className="h-32 w-full max-w-[220px] rounded-lg border border-border object-cover"
                    />
                  </div>
                )}
                {sh.verification_pin && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/30 bg-card px-3 py-2">
                    <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs font-bold text-primary">
                      <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{t("store.ext.order.deliveryPin", { pin: sh.verification_pin })}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyValue(pinCopyKey, sh.verification_pin || "")}
                      className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-muted/50 px-3 font-sans text-xs font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {copiedId === pinCopyKey ? (
                        <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {copiedId === pinCopyKey ? t("common.copied") : t("common.copy")}
                    </button>
                  </div>
                )}
              </div>
            )}

            {(sh.events ?? []).length > 0 && (
              <ol className="relative space-y-3 border-t border-border/60 pt-3">
                {(sh.events ?? []).map((ev, evIdx) => (
                  <li key={ev.event_id} className="relative flex gap-3">
                    <div className="flex flex-col items-center">
                      <span
                        className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${
                          evIdx === 0
                            ? "bg-primary ring-4 ring-primary/15"
                            : "bg-muted-foreground/40"
                        }`}
                        aria-hidden="true"
                      />
                      {evIdx < (sh.events ?? []).length - 1 && (
                        <span className="mt-1 w-px flex-1 bg-border" aria-hidden="true" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 pb-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                        <span className="font-semibold text-foreground">
                          {formatStatusLabel(ev.status)}
                        </span>
                        <span className="text-[11px] tabular-nums text-muted-foreground">
                          {formatDate(ev.occurred_at)}
                        </span>
                      </div>
                      {ev.detail && (
                        <p className="mt-0.5 break-words text-muted-foreground">{ev.detail}</p>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>
        );
      })}
    </div>
  );
}
