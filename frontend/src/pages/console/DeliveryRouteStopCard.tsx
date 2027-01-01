// [LAYER: UI]
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Clock,
  ExternalLink,
  KeyRound,
  MessageSquare,
  Navigation,
  Phone,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Truck,
} from "lucide-react";
import { Link } from "react-router-dom";
import type { DeliveryRouteRecord, DeliveryRouteStop } from "@/api/local-commerce";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useI18n } from "@/i18n/context";
import {
  buildStopContactLinks,
  classifyDeliveryNote,
  computeStopPerishableAlert,
  resolveStopMapsLinks,
} from "@/lib/delivery-route-helpers";
import { verifyContractChain, type LastMileServiceContract } from "@/lib/last-mile-contracts";
import { ROUTES } from "@/lib/routes";
import { sanitizeSafeImageUrl } from "@/lib/socials";
import { HANDOFF_LABELS, STAGE_LABELS } from "./LastMileContractPanel";

interface DeliveryRouteStopCardProps {
  routeStatus: DeliveryRouteRecord["status"];
  stop: DeliveryRouteStop;
  idx: number;
  totalStops: number;
  storeName?: string;
  routeReadyAtIso?: string;
  perishableSlaMinutes?: number;
  contract?: LastMileServiceContract | null;
  busyAction: string | null;
  pinValue: string;
  noteValue: string;
  failValue: string;
  onPinChange: (val: string) => void;
  onNoteChange: (val: string) => void;
  onFailChange: (val: string) => void;
  onMoveStop: (idx: number, delta: -1 | 1) => void;
  onRemoveStop: (stop: DeliveryRouteStop) => void;
  onRequeueStop: (stop: DeliveryRouteStop) => void;
  onStopStatus: (
    stop: DeliveryRouteStop,
    status: "en_route" | "arrived" | "delivered" | "failed",
    pinOverride?: boolean,
  ) => void;
}

export function DeliveryRouteStopCard({
  routeStatus,
  stop,
  idx,
  totalStops,
  storeName,
  routeReadyAtIso,
  perishableSlaMinutes = 30,
  contract = null,
  busyAction,
  pinValue,
  noteValue,
  failValue,
  onPinChange,
  onNoteChange,
  onFailChange,
  onMoveStop,
  onRemoveStop,
  onRequeueStop,
  onStopStatus,
}: DeliveryRouteStopCardProps) {
  const { t, formatMoney, formatDate } = useI18n();
  const mapsLinks = resolveStopMapsLinks(stop);
  const contact = buildStopContactLinks(stop, storeName);
  const noteInfo = classifyDeliveryNote(stop.delivery_notes ?? stop.address.delivery_instructions);
  const perishableAlert = computeStopPerishableAlert(stop, routeReadyAtIso, perishableSlaMinutes);
  const contractVerification = contract ? verifyContractChain(contract) : null;
  const isTerminal = ["delivered", "failed", "skipped"].includes(stop.status);
  const hasNote = Boolean(noteValue.trim());

  return (
    <li className="space-y-2.5 rounded-xl border border-border bg-card p-3.5 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/15 font-mono text-xs font-bold text-primary">
            {stop.sequence}
          </span>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-foreground">{stop.customer_name}</span>
              <span className="rounded border border-primary/30 bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-primary">
                {contact.pickupCode}
              </span>
              <Link
                to={ROUTES.consoleOrderDetail(stop.order_id)}
                className="font-mono text-[11px] text-primary hover:underline"
              >
                {stop.order_id}
              </Link>
              <span className="text-[11px] text-muted-foreground">
                {formatMoney(stop.order_total_cents)}
              </span>
            </div>
            <div className="break-words text-foreground">
              {stop.address.line1}, {stop.address.city} {stop.address.postal_code}
            </div>
            <div className="text-muted-foreground">
              Items: {stop.items_summary} · +{stop.distance_from_prev_miles.toFixed(1)} mi ·{" "}
              {stop.estimated_arrival_at
                ? `ETA ${formatDate(stop.estimated_arrival_at)}`
                : `+${stop.eta_minutes_from_start}m`}
            </div>
            {contract && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                <Badge tone="primary">
                  {HANDOFF_LABELS[contract.consumerTerms.handoffPreference]}
                </Badge>
                {contract.consumerTerms.safeDropConsent?.granted && (
                  <Badge tone="success">Safe-Drop Consented</Badge>
                )}
                <Badge tone="neutral">{STAGE_LABELS[contract.currentStage]}</Badge>
                {contractVerification && (
                  <Badge tone={contractVerification.valid ? "success" : "destructive"}>
                    <span className="inline-flex items-center gap-1">
                      {contractVerification.valid ? (
                        <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                      )}
                      {contractVerification.valid ? "Custody Verified" : "Integrity Alert"}
                    </span>
                  </Badge>
                )}
              </div>
            )}
            {noteInfo && (
              <div
                className={`space-y-1 rounded-lg border-2 px-2.5 py-2 text-xs ${
                  noteInfo.isUrgent
                    ? "border-amber-500/70 bg-amber-500/10 text-foreground"
                    : "border-primary/30 bg-primary/5 text-foreground"
                }`}
              >
                <div className="flex flex-wrap items-center gap-1.5 font-bold">
                  <AlertTriangle
                    className={`h-3.5 w-3.5 shrink-0 ${
                      noteInfo.isUrgent ? "text-amber-700 dark:text-amber-300" : "text-primary"
                    }`}
                    aria-hidden="true"
                  />
                  <span>Drop-Off / Gate / Allergy Note</span>
                  {noteInfo.tags.map((tag) => (
                    <Badge key={tag} tone={tag === "Allergy / Dietary" ? "destructive" : "warning"}>
                      {tag}
                    </Badge>
                  ))}
                </div>
                <div className="break-words font-medium leading-snug">{noteInfo.text}</div>
              </div>
            )}
            {stop.failure_reason && (
              <div className="flex items-center gap-1.5 text-destructive">
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{stop.failure_reason}</span>
              </div>
            )}
            {stop.proof_photo_url && (() => {
              const safePod = sanitizeSafeImageUrl(stop.proof_photo_url);
              if (!safePod) return null;
              return safePod.startsWith("data:image/") ? (
                <img
                  src={safePod}
                  alt={`Stop #${stop.sequence} delivery proof`}
                  className="mt-1 h-20 w-32 rounded border border-border object-cover"
                />
              ) : (
                <a
                  href={safePod}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                >
                  View proof photo <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              );
            })()}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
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
                {perishableAlert.label}
              </span>
            </Badge>
          )}
          {stop.pin_locked && <Badge tone="destructive">PIN Locked</Badge>}
          {stop.require_pin && stop.verification_pin && (
            <span className="inline-flex items-center gap-1 rounded border border-primary/30 bg-primary/10 px-2 py-0.5 font-mono font-bold text-primary">
              <KeyRound className="h-3 w-3" aria-hidden="true" />
              PIN {stop.verification_pin}
            </span>
          )}
          <Badge tone={statusTone(stop.status)}>{formatStatusLabel(stop.status)}</Badge>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {mapsLinks?.googleMapsUrl && (
            <a
              href={mapsLinks.googleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-border px-2.5 text-[11px] font-medium text-foreground hover:bg-muted sm:min-h-8"
            >
              <Navigation className="h-3 w-3 text-primary" aria-hidden="true" />
              Google Maps <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
            </a>
          )}
          {mapsLinks?.appleMapsUrl && (
            <a
              href={mapsLinks.appleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-border px-2.5 text-[11px] font-medium text-foreground hover:bg-muted sm:min-h-8"
            >
              Apple Maps <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
            </a>
          )}
          {mapsLinks?.wazeUrl && (
            <a
              href={mapsLinks.wazeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-border px-2.5 text-[11px] font-medium text-foreground hover:bg-muted sm:min-h-8"
            >
              Waze <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
            </a>
          )}
          {contact.telHref && (
            <a
              href={contact.telHref}
              className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-[11px] font-semibold text-foreground hover:bg-muted sm:min-h-8"
            >
              <Phone className="h-3 w-3 text-primary" aria-hidden="true" />
              Call Customer
            </a>
          )}
          {contact.smsEtaHref && (
            <a
              href={contact.smsEtaHref}
              className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-primary/40 bg-primary/10 px-2.5 text-[11px] font-semibold text-primary hover:bg-primary/15 sm:min-h-8"
            >
              <MessageSquare className="h-3 w-3" aria-hidden="true" />
              Text ETA (~5m)
            </a>
          )}
        </div>

        {routeStatus === "draft" && (
          <div className="flex items-center gap-1">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={idx === 0 || busyAction !== null}
              aria-label={`Move stop ${stop.sequence} up`}
              onClick={() => onMoveStop(idx, -1)}
            >
              <ArrowUp className="h-3 w-3" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={idx === totalStops - 1 || busyAction !== null}
              aria-label={`Move stop ${stop.sequence} down`}
              onClick={() => onMoveStop(idx, 1)}
            >
              <ArrowDown className="h-3 w-3" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={totalStops <= 1 || busyAction !== null}
              loading={busyAction === `remove:${stop.stop_id}`}
              aria-label={`Remove stop ${stop.sequence} from draft`}
              onClick={() => onRemoveStop(stop)}
            >
              <Trash2 className="h-3 w-3 text-destructive" aria-hidden="true" />
            </Button>
          </div>
        )}

        {stop.status === "failed" && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            loading={busyAction === `requeue:${stop.stop_id}`}
            onClick={() => onRequeueStop(stop)}
          >
            <RotateCcw className="h-3 w-3 text-primary" aria-hidden="true" />
            Return to Queue (Redeliver Later)
          </Button>
        )}

        {(routeStatus === "in_progress" || routeStatus === "dispatched") && !isTerminal && (
          <div className="flex flex-wrap items-center gap-1.5">
            {stop.status === "pending" && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                loading={busyAction === `${stop.stop_id}:en_route`}
                onClick={() => onStopStatus(stop, "en_route")}
              >
                <Truck className="h-3 w-3" aria-hidden="true" />
                Start Stop
              </Button>
            )}
            {stop.require_pin && (
              <Input
                aria-label={`Verification PIN for stop ${stop.sequence}`}
                placeholder="4-digit PIN"
                maxLength={6}
                value={pinValue}
                onChange={(e) => onPinChange(e.target.value)}
                className="h-11 w-28 font-mono text-base sm:h-8 sm:w-24 sm:text-xs"
              />
            )}
            <Input
              aria-label={`Delivery note for stop ${stop.sequence}`}
              placeholder="Handoff / override note"
              value={noteValue}
              onChange={(e) => onNoteChange(e.target.value)}
              className="h-11 w-44 text-base sm:h-8 sm:w-40 sm:text-xs"
            />
            <Button
              type="button"
              size="sm"
              loading={busyAction === `${stop.stop_id}:delivered`}
              onClick={() => onStopStatus(stop, "delivered")}
            >
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
              Mark Delivered
            </Button>
            {stop.require_pin && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!hasNote}
                loading={busyAction === `${stop.stop_id}:delivered`}
                title="Enter an audit note to override PIN"
                onClick={() => onStopStatus(stop, "delivered", true)}
              >
                Staff Override PIN
              </Button>
            )}
            <Input
              aria-label={t("console.ext.common.reason")}
              placeholder={t("console.ext.common.reason")}
              value={failValue}
              onChange={(e) => onFailChange(e.target.value)}
              className="h-11 w-36 text-base sm:h-8 sm:w-32 sm:text-xs"
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!failValue.trim()}
              loading={busyAction === `${stop.stop_id}:failed`}
              onClick={() => onStopStatus(stop, "failed")}
            >
              {t("console.ext.common.failed")}
            </Button>
          </div>
        )}
      </div>
    </li>
  );
}
