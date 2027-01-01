// [LAYER: UI]
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  KeyRound,
  MapPin,
  MessageSquare,
  Navigation,
  Package,
  Phone,
  ShieldAlert,
  ShieldCheck,
  Truck,
  UserCheck,
} from "lucide-react";
import type { DeliveryRouteDriverView, DeliveryRouteStop } from "@/api/local-commerce";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import {
  buildStopContactLinks,
  classifyDeliveryNote,
  computeStopPerishableAlert,
  resolveStopMapsLinks,
} from "@/lib/delivery-route-helpers";
import { copyTextToClipboard } from "@/lib/format";
import {
  appendCustodyEvent,
  canTransitionCustodyStage,
  listLastMileContracts,
  saveLastMileContract,
  verifyContractChain,
  type CustodyProof,
  type HandoffPreference,
  type LastMileServiceContract,
} from "@/lib/last-mile-contracts";
import { DriverProofPhotoCapture } from "./DriverProofPhotoCapture";

const DRIVER_HANDOFF_LABELS: Record<HandoffPreference, string> = {
  meet_at_door: "Meet at Door",
  leave_at_door_photo: "Leave at Door w/ Photo",
  curbside_trunk_drop: "Curbside Trunk Drop",
  pin_verified_handoff: "PIN Verified",
  proxy_pickup: "Proxy Pickup",
};

const QUICK_FAIL_REASONS = [
  "Buyer unreachable",
  "Gate / door locked",
  "Wrong address",
  "Refused delivery",
];

interface StoreDriverActiveStopCardProps {
  tenantSlug?: string;
  route: DeliveryRouteDriverView;
  activeStop: DeliveryRouteStop;
  showBackToActive: boolean;
  onBackToActive: () => void;
  routeReadyAtIso: string;
  perishableSlaMinutes: number;
  busy: boolean;
  pinInput: string;
  onPinInputChange: (val: string) => void;
  noteInput: string;
  onNoteInputChange: (val: string) => void;
  photoUrl: string;
  onPhotoUrlChange: (val: string) => void;
  failReason: string;
  onFailReasonChange: (val: string) => void;
  showFailBox: boolean;
  onShowFailBox: (show: boolean) => void;
  onTransition: (
    stop: DeliveryRouteStop,
    status: "en_route" | "arrived" | "delivered" | "failed" | "skipped",
  ) => void;
}

export function StoreDriverActiveStopCard({
  tenantSlug = "",
  route,
  activeStop,
  showBackToActive,
  onBackToActive,
  routeReadyAtIso,
  perishableSlaMinutes,
  busy,
  pinInput,
  onPinInputChange,
  noteInput,
  onNoteInputChange,
  photoUrl,
  onPhotoUrlChange,
  failReason,
  onFailReasonChange,
  showFailBox,
  onShowFailBox,
  onTransition,
}: StoreDriverActiveStopCardProps) {
  const { toast } = useToast();
  const { t, formatDate, formatNumber } = useI18n();
  const [contract, setContract] = useState<LastMileServiceContract | null>(() =>
    tenantSlug
      ? listLastMileContracts(tenantSlug).find((c) => c.orderId === activeStop.order_id) ?? null
      : null,
  );
  const [proxyVerifyName, setProxyVerifyName] = useState("");
  const [safeDropConfirmed, setSafeDropConfirmed] = useState(true);

  useEffect(() => {
    setContract(
      tenantSlug
        ? listLastMileContracts(tenantSlug).find((c) => c.orderId === activeStop.order_id) ?? null
        : null,
    );
    setProxyVerifyName("");
    setSafeDropConfirmed(true);
  }, [tenantSlug, activeStop.order_id]);

  const contractVerification = useMemo(
    () => (contract ? verifyContractChain(contract) : null),
    [contract],
  );

  const needsPin =
    activeStop.require_pin ||
    contract?.consumerTerms.handoffPreference === "pin_verified_handoff";
  const needsPhoto =
    activeStop.require_photo ||
    contract?.consumerTerms.handoffPreference === "leave_at_door_photo";
  const needsProxy = contract?.consumerTerms.handoffPreference === "proxy_pickup";
  const canVerifyPickup = Boolean(
    contract &&
      (contract.currentStage === "merchant_staged" ||
        contract.currentStage === "carrier_accepted" ||
        contract.currentStage === "carrier_pickup_verified"),
  );

  function handleVerifyPickupCustody() {
    if (!contract) return;
    const driverId = route.driver_name || "Driver";
    try {
      let next = contract;
      if (canTransitionCustodyStage(next.fulfillmentChannel, next.currentStage, "carrier_accepted")) {
        next = appendCustodyEvent(next, {
          stage: "carrier_accepted",
          actorRole: "carrier",
          actorId: driverId,
          note: `Accepted on route ${route.name}`,
        });
      }
      if (canTransitionCustodyStage(next.fulfillmentChannel, next.currentStage, "carrier_pickup_verified")) {
        next = appendCustodyEvent(next, {
          stage: "carrier_pickup_verified",
          actorRole: "carrier",
          actorId: driverId,
          note: `Pickup verified at depot for Stop #${activeStop.sequence}`,
        });
      }
      if (canTransitionCustodyStage(next.fulfillmentChannel, next.currentStage, "in_transit")) {
        next = appendCustodyEvent(next, {
          stage: "in_transit",
          actorRole: "carrier",
          actorId: driverId,
          note: `En route to ${activeStop.customer_name}`,
        });
      }
      saveLastMileContract(next);
      setContract(next);
      toast({
        kind: "success",
        title: t("store.ext.driver.verifyPickup"),
        description: next.contractId,
      });
    } catch (err) {
      toast({
        kind: "error",
        title: t("common.errorTitle"),
        description: err instanceof Error ? err.message : undefined,
      });
    }
  }

  function handleVerifiedHandoff() {
    if (contract) {
      const driverId = route.driver_name || "Driver";
      const proof: CustodyProof = {};
      if (pinInput.trim()) proof.pinProvided = pinInput.trim();
      const trimmedPhoto = photoUrl.trim();
      if (trimmedPhoto) {
        if (/^(?:https?:\/\/|blob:)/i.test(trimmedPhoto)) {
          proof.photoProofUrl = trimmedPhoto;
        } else if (/^data:image\/(?:png|jpe?g|webp|heic|gif);base64,/i.test(trimmedPhoto)) {
          proof.photoHash = `data_photo_${trimmedPhoto.length}`;
        }
      }
      if (noteInput.trim()) proof.signatureName = noteInput.trim();
      if (proxyVerifyName.trim()) {
        proof.proxyVerifiedName = proxyVerifyName.trim();
        proof.signatureName = proof.signatureName || proxyVerifyName.trim();
      }
      if (safeDropConfirmed && contract.consumerTerms.safeDropConsent?.granted) {
        proof.safeDropVerified = true;
      }

      try {
        let next = contract;
        if (next.currentStage !== "recipient_handoff_verified") {
          if (canTransitionCustodyStage(next.fulfillmentChannel, next.currentStage, "carrier_accepted")) {
            next = appendCustodyEvent(next, { stage: "carrier_accepted", actorRole: "carrier", actorId: driverId });
          }
          if (canTransitionCustodyStage(next.fulfillmentChannel, next.currentStage, "carrier_pickup_verified")) {
            next = appendCustodyEvent(next, { stage: "carrier_pickup_verified", actorRole: "carrier", actorId: driverId });
          }
          if (canTransitionCustodyStage(next.fulfillmentChannel, next.currentStage, "in_transit")) {
            next = appendCustodyEvent(next, { stage: "in_transit", actorRole: "carrier", actorId: driverId });
          }
          if (!canTransitionCustodyStage(next.fulfillmentChannel, next.currentStage, "recipient_handoff_verified")) {
            toast({
              kind: "error",
              title: t("common.errorTitle"),
              description: next.currentStage,
            });
            return;
          }
          next = appendCustodyEvent(next, {
            stage: "recipient_handoff_verified",
            actorRole: "carrier",
            actorId: driverId,
            note: noteInput.trim() || `#${activeStop.sequence}`,
            proof,
          });
          saveLastMileContract(next);
          setContract(next);
        }
      } catch (err) {
        toast({
          kind: "error",
          title: t("common.errorTitle"),
          description: err instanceof Error ? err.message : undefined,
        });
        return;
      }
    }
    onTransition(activeStop, "delivered");
  }

  const mapsLinks = resolveStopMapsLinks(activeStop);
  const contact = buildStopContactLinks(
    activeStop,
    route.store_name || route.depot_address.company || t("store.ext.driver.runFallback"),
  );
  const noteInfo = classifyDeliveryNote(
    activeStop.delivery_notes ?? activeStop.address.delivery_instructions,
  );
  const perishableAlert = computeStopPerishableAlert(
    activeStop,
    routeReadyAtIso,
    perishableSlaMinutes,
  );

  return (
    <Card className="border-primary/40">
      <CardHeader
        title={t("store.ext.driver.stopTitle", { seq: activeStop.sequence, name: activeStop.customer_name })}
        description={`${t("store.order.title", { orderId: activeStop.order_id })} (${contact.pickupCode}) · +${formatNumber(Number(activeStop.distance_from_prev_miles.toFixed(1)))} mi${activeStop.estimated_arrival_at ? ` · ${formatDate(activeStop.estimated_arrival_at)}` : ""}`}
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            {showBackToActive && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="min-h-11 sm:min-h-8"
                onClick={onBackToActive}
              >
                {t("common.back")}
              </Button>
            )}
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
            <Badge tone={statusTone(activeStop.status)}>
              {formatStatusLabel(activeStop.status)}
            </Badge>
          </div>
        }
      />
      <CardBody className="space-y-4 text-sm">
        <div className="space-y-2 rounded-xl border border-border bg-muted/30 p-3">
          <div className="flex items-start gap-2 font-semibold text-foreground">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <span className="min-w-0 break-words">
              {activeStop.address.line1}, {activeStop.address.city} {activeStop.address.postal_code}
            </span>
          </div>
          <div className="flex items-start gap-2 text-xs text-muted-foreground">
            <Package className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-words">{activeStop.items_summary}</span>
          </div>
        </div>

        {contract && (
          <div className="space-y-2 rounded-xl border border-primary/35 bg-primary/5 p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex flex-wrap items-center gap-1.5 font-semibold text-foreground">
                <ShieldCheck className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <span>{t("store.ext.driver.handoffContract")}</span>
              </div>
              {contractVerification && (
                <Badge tone={contractVerification.valid ? "success" : "destructive"}>
                  {contractVerification.valid ? t("common.active") : t("common.errorTitle")}
                </Badge>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone="primary">
                {DRIVER_HANDOFF_LABELS[contract.consumerTerms.handoffPreference]}
              </Badge>
              {contract.consumerTerms.safeDropConsent?.granted ? (
                <Badge tone="success">
                  {t("common.yes")}
                  {contract.consumerTerms.safeDropConsent.safeDropLocation
                    ? ` · ${contract.consumerTerms.safeDropConsent.safeDropLocation}`
                    : ""}
                </Badge>
              ) : (
                <Badge tone="neutral">{t("common.no")}</Badge>
              )}
              <Badge tone="neutral">{contract.sla.temperatureClass}</Badge>
              {contract.consumerTerms.proxyRecipient && (
                <Badge tone="warning">
                  <span className="inline-flex items-center gap-1">
                    <UserCheck className="h-3 w-3" aria-hidden="true" />
                    {contract.consumerTerms.proxyRecipient.name}
                  </span>
                </Badge>
              )}
            </div>
            {canVerifyPickup && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="min-h-11 sm:min-h-9 w-full"
                onClick={handleVerifyPickupCustody}
              >
                <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                {t("store.ext.driver.verifyPickup")}
              </Button>
            )}
          </div>
        )}

        {noteInfo && (
          <div
            role="note"
            aria-label={t("store.ext.driver.dropoffNotes")}
            className={`space-y-1.5 rounded-xl border-2 p-3 ${
              noteInfo.isUrgent
                ? "border-amber-500 bg-amber-500/15 text-foreground"
                : "border-primary/40 bg-primary/10 text-foreground"
            }`}
          >
            <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold uppercase tracking-wide">
              <AlertTriangle
                className={`h-4 w-4 shrink-0 ${
                  noteInfo.isUrgent ? "text-amber-700 dark:text-amber-300" : "text-primary"
                }`}
                aria-hidden="true"
              />
              <span>{t("store.ext.driver.dropoffNotes")}</span>
              {noteInfo.tags.map((tag) => (
                <Badge key={tag} tone={tag === "Allergy / Dietary" ? "destructive" : "warning"}>
                  {tag}
                </Badge>
              ))}
            </div>
            <p className="break-words text-sm font-semibold leading-snug text-foreground">
              {noteInfo.text}
            </p>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {mapsLinks?.googleMapsUrl && (
            <a
              href={mapsLinks.googleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Navigation className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">Google Maps</span>
            </a>
          )}
          {mapsLinks?.appleMapsUrl && (
            <a
              href={mapsLinks.appleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="truncate">Apple Maps</span>
            </a>
          )}
          {mapsLinks?.wazeUrl && (
            <a
              href={mapsLinks.wazeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="truncate">Waze</span>
            </a>
          )}
          {contact.telHref && (
            <a
              href={contact.telHref}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Phone className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <span className="truncate">{t("store.ext.driver.callCustomer")}</span>
            </a>
          )}
          {contact.smsEtaHref && (
            <a
              href={contact.smsEtaHref}
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-primary/40 bg-primary/10 px-3 text-xs font-semibold text-primary hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <MessageSquare className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{t("store.ext.driver.textEta")}</span>
            </a>
          )}
          <button
            type="button"
            onClick={async () => {
              const full = `${activeStop.address.line1}, ${activeStop.address.city} ${activeStop.address.postal_code}`;
              const copied = await copyTextToClipboard(full);
              toast({
                kind: copied ? "success" : "error",
                title: copied ? t("common.copied") : t("common.errorTitle"),
              });
            }}
            className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Copy className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <span className="truncate">{t("common.copy")}</span>
          </button>
        </div>

        {needsPin && (
          <div className="space-y-1.5">
            <label
              htmlFor="drv-pin"
              className="flex items-center gap-1.5 text-xs font-semibold text-foreground"
            >
              <KeyRound className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              {t("store.ext.driver.pinLabel")} ({t("common.required")})
            </label>
            {activeStop.pin_locked ? (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {t("store.ext.driver.pinLocked")}
              </div>
            ) : (
              <Input
                id="drv-pin"
                inputMode="numeric"
                maxLength={6}
                placeholder={t("store.ext.driver.pinLabel")}
                value={pinInput}
                onChange={(e) => onPinInputChange(e.target.value)}
                className="min-h-11 font-mono text-base tracking-widest sm:text-sm"
              />
            )}
          </div>
        )}

        {needsProxy && contract?.consumerTerms.proxyRecipient && (
          <div className="space-y-1.5">
            <label
              htmlFor="drv-proxy-name"
              className="flex items-center gap-1.5 text-xs font-semibold text-foreground"
            >
              <UserCheck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              {contract.consumerTerms.proxyRecipient.name}
            </label>
            <Input
              id="drv-proxy-name"
              placeholder={contract.consumerTerms.proxyRecipient.name}
              value={proxyVerifyName}
              onChange={(e) => setProxyVerifyName(e.target.value)}
              className="min-h-11 text-base sm:text-sm"
            />
          </div>
        )}

        {needsPhoto && (
          <DriverProofPhotoCapture photoUrl={photoUrl} onChange={onPhotoUrlChange} />
        )}

        {contract?.consumerTerms.safeDropConsent?.granted && (
          <label className="inline-flex min-h-11 sm:min-h-9 cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
            <input
              type="checkbox"
              checked={safeDropConfirmed}
              onChange={(e) => setSafeDropConfirmed(e.target.checked)}
              className="h-4 w-4 accent-primary"
            />
            {t("store.ext.driver.safeDropCheck")}
          </label>
        )}

        <div className="space-y-1.5">
          <label htmlFor="drv-note" className="text-xs font-medium text-muted-foreground">
            {t("store.ext.driver.dropoffNotes")} ({t("common.optional")})
          </label>
          <Input
            id="drv-note"
            placeholder={t("store.ext.driver.dropoffNotes")}
            value={noteInput}
            onChange={(e) => onNoteInputChange(e.target.value)}
            className="min-h-11 text-base sm:text-sm"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          {activeStop.status === "pending" && (
            <Button
              type="button"
              size="lg"
              variant="outline"
              className="min-h-11 flex-1"
              loading={busy}
              disabled={route.status === "draft"}
              onClick={() => onTransition(activeStop, "en_route")}
            >
              <Truck className="h-4 w-4" aria-hidden="true" />
              {t("store.ext.driver.onMyWay")}
            </Button>
          )}
          {(activeStop.status === "en_route" || activeStop.status === "pending") && (
            <Button
              type="button"
              size="lg"
              variant="outline"
              className="min-h-11 flex-1"
              loading={busy}
              disabled={route.status === "draft"}
              onClick={() => onTransition(activeStop, "arrived")}
            >
              {t("store.ext.driver.arrived")}
            </Button>
          )}
          <Button
            type="button"
            size="lg"
            className="min-h-11 flex-1"
            loading={busy}
            disabled={
              route.status === "draft" ||
              Boolean(activeStop.pin_locked) ||
              (needsPin && !pinInput.trim())
            }
            onClick={handleVerifiedHandoff}
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            {t("store.ext.driver.markDelivered")}
          </Button>
        </div>

        <div className="border-t border-border pt-2">
          {!showFailBox ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onShowFailBox(true)}
                className="inline-flex min-h-11 cursor-pointer items-center text-xs font-medium text-destructive hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t("store.ext.driver.reportIssue")}
              </button>
              <button
                type="button"
                disabled={busy || route.status === "draft"}
                onClick={() => onTransition(activeStop, "skipped")}
                className="inline-flex min-h-11 cursor-pointer items-center text-xs font-medium text-muted-foreground hover:text-foreground hover:underline disabled:opacity-50"
              >
                {t("store.ext.driver.skipStop")}
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1.5">
                {QUICK_FAIL_REASONS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => onFailReasonChange(chip)}
                    className="inline-flex min-h-11 cursor-pointer items-center rounded-full border border-border bg-muted/40 px-3 text-xs font-medium text-foreground hover:bg-muted"
                  >
                    {chip}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  aria-label={t("store.ext.driver.reportIssue")}
                  placeholder={t("store.ext.driver.reportIssue")}
                  value={failReason}
                  onChange={(e) => onFailReasonChange(e.target.value)}
                  className="min-h-11 flex-1 text-base sm:text-sm"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="min-h-11"
                  disabled={!failReason.trim() || route.status === "draft"}
                  loading={busy}
                  onClick={() => onTransition(activeStop, "failed")}
                >
                  <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("store.ext.driver.reportIssue")}
                </Button>
              </div>
            </div>
          )}
        </div>
      </CardBody>
    </Card>
  );
}
