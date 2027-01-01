// [LAYER: UI]
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  FileSignature,
  KeyRound,
  ShieldAlert,
  ShieldCheck,
  Thermometer,
  Truck,
  UserCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input, Select } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { copyTextToClipboard } from "@/lib/format";
import {
  appendCustodyEvent,
  canTransitionCustodyStage,
  createLastMileContract,
  evaluateContractSla,
  isPickupChannel,
  listLastMileContracts,
  saveLastMileContract,
  verifyContractChain,
  type CustodyActorRole,
  type CustodyProof,
  type CustodyStage,
  type FragilityClass,
  type FulfillmentChannel,
  type HandoffPreference,
  type LastMileServiceContract,
  type TemperatureClass,
} from "@/lib/last-mile-contracts";
import { loadLocalPickupConfig } from "@/lib/local-commerce-ops";
import type { CmsOrderRecord } from "@/types/galx";

interface LastMileContractPanelProps {
  activeSlug: string;
  order: CmsOrderRecord;
  refreshKey?: number;
}

const CHANNEL_LABELS: Record<FulfillmentChannel, string> = {
  customer_pickup: "Customer Pickup",
  curbside_pickup: "Curbside Pickup",
  merchant_fleet: "Merchant Fleet",
  byoc_driver: "BYOC Driver",
  uber_direct: "Uber Direct",
};

export const HANDOFF_LABELS: Record<HandoffPreference, string> = {
  meet_at_door: "Meet at Door",
  leave_at_door_photo: "Leave at Door w/ Photo",
  curbside_trunk_drop: "Curbside Trunk Drop",
  pin_verified_handoff: "PIN Verified Handoff",
  proxy_pickup: "Proxy Pickup",
};

export const STAGE_LABELS: Record<CustodyStage, string> = {
  created: "Contract Bound",
  merchant_staged: "Merchant Staged",
  carrier_accepted: "Carrier Accepted",
  carrier_pickup_verified: "Carrier Pickup Verified",
  in_transit: "In Transit",
  recipient_handoff_verified: "Recipient Handoff Verified",
  cancelled: "Cancelled",
  disputed: "Disputed",
};

const REMEDY_LABELS: Record<string, string> = {
  none: "No remedy required",
  fee_waiver: "Delivery / Service Fee Waiver",
  partial_credit: "Partial Customer Credit",
  full_refund_or_redispatch: "Full Refund or Priority Re-Dispatch",
  restock_hold: "Restock / Hold Fee Policy",
};

const PICKUP_PIPELINE: readonly CustodyStage[] = [
  "created",
  "merchant_staged",
  "recipient_handoff_verified",
];

const DELIVERY_PIPELINE: readonly CustodyStage[] = [
  "created",
  "merchant_staged",
  "carrier_accepted",
  "carrier_pickup_verified",
  "in_transit",
  "recipient_handoff_verified",
];

function defaultChannelForOrder(order: CmsOrderRecord): FulfillmentChannel {
  if (order.delivery_method === "local_delivery_self") return "merchant_fleet";
  if (order.delivery_method === "local_courier_uber") return "uber_direct";
  return "customer_pickup";
}

function findContractForOrder(activeSlug: string, orderId: string): LastMileServiceContract | null {
  return listLastMileContracts(activeSlug).find((c) => c.orderId === orderId) ?? null;
}

export function LastMileContractPanel({
  activeSlug,
  order,
  refreshKey = 0,
}: LastMileContractPanelProps) {
  const { toast } = useToast();
  const { t, formatDate } = useI18n();
  const [contract, setContract] = useState<LastMileServiceContract | null>(() =>
    findContractForOrder(activeSlug, order.order_id),
  );

  // Builder state when no contract is bound yet
  const [channel, setChannel] = useState<FulfillmentChannel>(() => defaultChannelForOrder(order));
  const [tempClass, setTempClass] = useState<TemperatureClass>("ambient");
  const [fragility, setFragility] = useState<FragilityClass>("standard");
  const [handoffPref, setHandoffPref] = useState<HandoffPreference>("pin_verified_handoff");
  const [safeDropGranted, setSafeDropGranted] = useState(true);
  const [safeDropLocation, setSafeDropLocation] = useState("Front porch");
  const [proxyName, setProxyName] = useState("");
  const [proxyRelation, setProxyRelation] = useState("");

  // Transition & proof inputs
  const [actorId, setActorId] = useState("Store Associate");
  const [pinInput, setPinInput] = useState("");
  const [photoUrlInput, setPhotoUrlInput] = useState("");
  const [signatureInput, setSignatureInput] = useState("");
  const [proxyVerifyInput, setProxyVerifyInput] = useState("");
  const [tempCInput, setTempCInput] = useState("");
  const [eventNote, setEventNote] = useState("");

  useEffect(() => {
    setContract(findContractForOrder(activeSlug, order.order_id));
  }, [activeSlug, order.order_id, refreshKey]);

  const verification = useMemo(
    () => (contract ? verifyContractChain(contract) : null),
    [contract],
  );
  const slaEval = useMemo(
    () => (contract ? evaluateContractSla(contract) : null),
    [contract],
  );

  function handleBindContract() {
    const nowMs = Date.now();
    const pickupCfg = loadLocalPickupConfig(activeSlug);
    try {
      const bound = createLastMileContract({
        orderId: order.order_id,
        storeSlug: activeSlug,
        fulfillmentChannel: channel,
        sla: {
          pickupWindowStartIso: new Date(nowMs + 15 * 60_000).toISOString(),
          pickupWindowEndIso: new Date(nowMs + 45 * 60_000).toISOString(),
          deliveryPromiseByIso: new Date(nowMs + 75 * 60_000).toISOString(),
          maxHoldMinutes: pickupCfg.holdWindowMinutes || 60,
          temperatureClass: tempClass,
          fragilityClass: fragility,
        },
        consumerTerms: {
          handoffPreference: handoffPref,
          substitutionPreference: "contact_customer",
          safeDropConsent:
            handoffPref === "leave_at_door_photo" || safeDropGranted
              ? {
                  granted: safeDropGranted,
                  consentedAtIso: safeDropGranted ? new Date(nowMs).toISOString() : undefined,
                  safeDropLocation: safeDropLocation.trim() || undefined,
                }
              : undefined,
          proxyRecipient:
            handoffPref === "proxy_pickup" && proxyName.trim()
              ? { name: proxyName.trim(), relationship: proxyRelation.trim() || undefined }
              : undefined,
        },
        createdBy: actorId.trim() || "merchant_console",
      });
      saveLastMileContract(bound);
      setContract(bound);
      toast({
        kind: "success",
        title: "Last-Mile Service Contract bound",
        description: `Verification PIN ${bound.consumerTerms.verificationPin} generated.`,
      });
    } catch (err) {
      toast({
        kind: "error",
        title: "Could not bind contract",
        description: err instanceof Error ? err.message : "Check contract inputs.",
      });
    }
  }

  function handleAppendStage(stage: CustodyStage, role: CustodyActorRole) {
    if (!contract) return;
    const proof: CustodyProof = {};
    if (pinInput.trim()) proof.pinProvided = pinInput.trim();
    if (photoUrlInput.trim()) proof.photoProofUrl = photoUrlInput.trim();
    if (signatureInput.trim()) proof.signatureName = signatureInput.trim();
    if (proxyVerifyInput.trim()) {
      proof.proxyVerifiedName = proxyVerifyInput.trim();
      if (!proof.signatureName) proof.signatureName = proxyVerifyInput.trim();
    }
    if (
      stage === "recipient_handoff_verified" &&
      contract.consumerTerms.safeDropConsent?.granted
    ) {
      proof.safeDropVerified = true;
    }
    const parsedTemp = Number.parseFloat(tempCInput);
    if (tempCInput.trim() && Number.isFinite(parsedTemp)) {
      proof.measuredTempC = parsedTemp;
    }

    try {
      const updated = appendCustodyEvent(contract, {
        stage,
        actorRole: role,
        actorId: actorId.trim() || (role === "carrier" ? "Driver" : "Store Associate"),
        note: eventNote.trim() || undefined,
        proof: Object.keys(proof).length > 0 ? proof : undefined,
      });
      saveLastMileContract(updated);
      setContract(updated);
      setPinInput("");
      setPhotoUrlInput("");
      setSignatureInput("");
      setProxyVerifyInput("");
      setTempCInput("");
      setEventNote("");
      toast({
        kind: "success",
        title: `Custody updated: ${STAGE_LABELS[stage]}`,
      });
    } catch (err) {
      toast({
        kind: "error",
        title: "Custody transition rejected",
        description: err instanceof Error ? err.message : "Verify required handoff proof.",
      });
    }
  }

  if (!contract) {
    return (
      <Card>
        <CardHeader
          title="Last-Mile Service Contract &amp; Custody"
          description="Bind verifiable SLA windows, touchless handoff terms, and tamper-evident custody tracking."
          actions={<FileSignature className="h-4 w-4 text-primary" aria-hidden="true" />}
        />
        <CardBody className="space-y-3 text-xs">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <label htmlFor={`lmc-chan-${order.order_id}`} className="text-[11px] font-medium text-muted-foreground">
                {t("console.ext.orders.fulfillment")}
              </label>
              <Select
                id={`lmc-chan-${order.order_id}`}
                value={channel}
                onChange={(e) => setChannel(e.target.value as FulfillmentChannel)}
                className="min-h-11 sm:min-h-9 text-base sm:text-sm"
              >
                {(Object.keys(CHANNEL_LABELS) as FulfillmentChannel[]).map((ch) => (
                  <option key={ch} value={ch}>
                    {CHANNEL_LABELS[ch]}
                  </option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <label htmlFor={`lmc-temp-${order.order_id}`} className="text-[11px] font-medium text-muted-foreground">
                Temperature Class
              </label>
              <Select
                id={`lmc-temp-${order.order_id}`}
                value={tempClass}
                onChange={(e) => setTempClass(e.target.value as TemperatureClass)}
                className="min-h-11 sm:min-h-9 text-base sm:text-sm"
              >
                <option value="ambient">Ambient</option>
                <option value="chilled">Chilled</option>
                <option value="frozen">Frozen</option>
                <option value="hot">Hot</option>
              </Select>
            </div>
            <div className="space-y-1">
              <label htmlFor={`lmc-frag-${order.order_id}`} className="text-[11px] font-medium text-muted-foreground">
                Fragility Class
              </label>
              <Select
                id={`lmc-frag-${order.order_id}`}
                value={fragility}
                onChange={(e) => setFragility(e.target.value as FragilityClass)}
                className="min-h-11 sm:min-h-9 text-base sm:text-sm"
              >
                <option value="standard">Standard</option>
                <option value="fragile">Fragile</option>
                <option value="heavy_bulky">Heavy / Bulky</option>
              </Select>
            </div>
            <div className="space-y-1">
              <label htmlFor={`lmc-handoff-${order.order_id}`} className="text-[11px] font-medium text-muted-foreground">
                Handoff Preference
              </label>
              <Select
                id={`lmc-handoff-${order.order_id}`}
                value={handoffPref}
                onChange={(e) => setHandoffPref(e.target.value as HandoffPreference)}
                className="min-h-11 sm:min-h-9 text-base sm:text-sm"
              >
                {(Object.keys(HANDOFF_LABELS) as HandoffPreference[]).map((pref) => (
                  <option key={pref} value={pref}>
                    {HANDOFF_LABELS[pref]}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {handoffPref === "leave_at_door_photo" && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-muted/30 p-2.5">
              <label className="inline-flex min-h-11 sm:min-h-9 cursor-pointer items-center gap-2 font-medium text-foreground">
                <input
                  type="checkbox"
                  checked={safeDropGranted}
                  onChange={(e) => setSafeDropGranted(e.target.checked)}
                  className="h-4 w-4 accent-primary"
                />
                Safe-drop consent granted
              </label>
              <Input
                aria-label="Safe-drop location"
                placeholder="Front porch, side gate..."
                value={safeDropLocation}
                onChange={(e) => setSafeDropLocation(e.target.value)}
                className="min-h-11 sm:min-h-9 flex-1 text-base sm:text-sm"
              />
            </div>
          )}

          {handoffPref === "proxy_pickup" && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Input
                aria-label="Authorized proxy recipient name"
                placeholder="Proxy recipient full name"
                value={proxyName}
                onChange={(e) => setProxyName(e.target.value)}
                className="min-h-11 sm:min-h-9 text-base sm:text-sm"
              />
              <Input
                aria-label="Proxy relationship"
                placeholder="Relationship (e.g. Spouse, Assistant)"
                value={proxyRelation}
                onChange={(e) => setProxyRelation(e.target.value)}
                className="min-h-11 sm:min-h-9 text-base sm:text-sm"
              />
            </div>
          )}

          <Button
            type="button"
            size="sm"
            className="min-h-11 sm:min-h-9"
            onClick={handleBindContract}
          >
            <FileSignature className="h-3.5 w-3.5" aria-hidden="true" />
            Bind Last-Mile Service Contract
          </Button>
        </CardBody>
      </Card>
    );
  }

  const pipeline = isPickupChannel(contract.fulfillmentChannel) ? PICKUP_PIPELINE : DELIVERY_PIPELINE;
  const completedStages = new Set(contract.custodyChain.map((e) => e.stage));
  const canStage = canTransitionCustodyStage(contract.fulfillmentChannel, contract.currentStage, "merchant_staged");
  const canAccept = canTransitionCustodyStage(contract.fulfillmentChannel, contract.currentStage, "carrier_accepted");
  const canCarrierPickup = canTransitionCustodyStage(contract.fulfillmentChannel, contract.currentStage, "carrier_pickup_verified");
  const canInTransit = canTransitionCustodyStage(contract.fulfillmentChannel, contract.currentStage, "in_transit");
  const canHandoff = canTransitionCustodyStage(contract.fulfillmentChannel, contract.currentStage, "recipient_handoff_verified");

  return (
    <Card>
      <CardHeader
        title="Last-Mile Service Contract &amp; Custody"
        description={`Contract ${contract.contractId} · ${CHANNEL_LABELS[contract.fulfillmentChannel]}`}
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            {verification?.valid ? (
              <Badge tone="success">
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Custody Chain Verified
                </span>
              </Badge>
            ) : (
              <Badge tone="destructive">
                <span className="inline-flex items-center gap-1">
                  <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                  Integrity Alert
                </span>
              </Badge>
            )}
            <Badge tone="primary">{STAGE_LABELS[contract.currentStage]}</Badge>
          </div>
        }
      />
      <CardBody className="space-y-4 text-xs">
        {/* Tamper alert */}
        {verification && !verification.valid && (
          <div className="space-y-1 rounded-xl border-2 border-destructive/60 bg-destructive/10 p-3 text-destructive">
            <div className="flex items-center gap-1.5 font-bold">
              <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
              Chain-of-Custody Integrity Alert
            </div>
            <ul className="list-disc space-y-0.5 ps-5">
              {verification.errors.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Bound Terms Grid */}
        <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-border bg-muted/20 p-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <div className="text-[11px] text-muted-foreground">Channel &amp; Handling</div>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-semibold text-foreground">
              <span>{CHANNEL_LABELS[contract.fulfillmentChannel]}</span>
              <Badge tone="neutral">{contract.sla.temperatureClass}</Badge>
              <Badge tone="neutral">{contract.sla.fragilityClass.replace(/_/g, " ")}</Badge>
            </div>
          </div>
          <div>
            <div className="text-[11px] text-muted-foreground">Handoff Preference</div>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-semibold text-foreground">
              <span>{HANDOFF_LABELS[contract.consumerTerms.handoffPreference]}</span>
              {contract.consumerTerms.safeDropConsent?.granted ? (
                <Badge tone="success">Safe-Drop Consented</Badge>
              ) : (
                <Badge tone="neutral">No Safe-Drop</Badge>
              )}
            </div>
            {contract.consumerTerms.proxyRecipient && (
              <div className="mt-1 inline-flex items-center gap-1 text-[11px] text-foreground">
                <UserCheck className="h-3 w-3 text-primary" aria-hidden="true" />
                Proxy: <strong>{contract.consumerTerms.proxyRecipient.name}</strong>
                {contract.consumerTerms.proxyRecipient.relationship
                  ? ` (${contract.consumerTerms.proxyRecipient.relationship})`
                  : ""}
              </div>
            )}
          </div>
          <div>
            <div className="text-[11px] text-muted-foreground">Verification PIN</div>
            <div className="mt-0.5 flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-md border border-primary/40 bg-primary/10 px-2 py-0.5 font-mono text-sm font-bold text-primary">
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                {contract.consumerTerms.verificationPin}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="min-h-11 sm:min-h-9"
                onClick={async () => {
                  const ok = await copyTextToClipboard(contract.consumerTerms.verificationPin);
                  toast({ kind: ok ? "success" : "error", title: ok ? "PIN copied" : "Copy failed" });
                }}
              >
                <Copy className="h-3 w-3" aria-hidden="true" />
                {t("common.copy")}
              </Button>
            </div>
          </div>
        </div>

        {/* Custody Pipeline Stepper */}
        <div className="flex flex-wrap items-center gap-1.5">
          {pipeline.map((stage) => {
            const done = completedStages.has(stage);
            const active = contract.currentStage === stage;
            return (
              <span
                key={stage}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : done
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                      : "border-border bg-muted/30 text-muted-foreground"
                }`}
              >
                {done && <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />}
                {STAGE_LABELS[stage]}
              </span>
            );
          })}
        </div>

        {/* Live Custody Timeline */}
        <div className="space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Custody Event Ledger ({contract.custodyChain.length} event{contract.custodyChain.length === 1 ? "" : "s"})
          </div>
          <ol className="space-y-1.5">
            {contract.custodyChain.map((ev) => (
              <li
                key={`${ev.seq}-${ev.eventHash}`}
                className="flex flex-col gap-1 rounded-lg border border-border bg-background-lighter px-3 py-2 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[10px] text-muted-foreground">#{ev.seq}</span>
                    <span className="font-semibold text-foreground">{STAGE_LABELS[ev.stage]}</span>
                    <Badge tone="neutral">{ev.actorRole}</Badge>
                    <span className="text-muted-foreground">by {ev.actorId}</span>
                  </div>
                  {ev.note && <div className="break-words text-foreground">{ev.note}</div>}
                  {ev.proof && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                      {ev.proof.pinProvided && <span>PIN verified</span>}
                      {ev.proof.photoProofUrl && <span>Photo proof attached</span>}
                      {ev.proof.signatureName && <span>Signed: {ev.proof.signatureName}</span>}
                      {ev.proof.proxyVerifiedName && <span>Proxy: {ev.proof.proxyVerifiedName}</span>}
                      {ev.proof.safeDropVerified && <span>Safe-drop verified</span>}
                      {typeof ev.proof.measuredTempC === "number" && (
                        <span className="inline-flex items-center gap-0.5">
                          <Thermometer className="h-3 w-3" aria-hidden="true" />
                          {ev.proof.measuredTempC}°C
                        </span>
                      )}
                    </div>
                  )}
                </div>
                <div className="shrink-0 text-right font-mono text-[10px] text-muted-foreground">
                  <div>{formatDate(ev.timestampIso)}</div>
                  <div>{ev.eventHash.slice(0, 12)}…</div>
                </div>
              </li>
            ))}
          </ol>
        </div>

        {/* 1-Tap Custody Transition Controls */}
        {(canStage || canAccept || canCarrierPickup || canInTransit || canHandoff) && (
          <div className="space-y-2.5 rounded-xl border border-border bg-muted/20 p-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Record Custody Handoff
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <Input
                aria-label="Custody actor name"
                placeholder="Actor (Associate / Driver)"
                value={actorId}
                onChange={(e) => setActorId(e.target.value)}
                className="min-h-11 sm:min-h-9 text-base sm:text-sm"
              />
              <Input
                aria-label="Measured temperature in Celsius (optional)"
                inputMode="decimal"
                placeholder="Temp °C (optional)"
                value={tempCInput}
                onChange={(e) => setTempCInput(e.target.value)}
                className="min-h-11 sm:min-h-9 text-base sm:text-sm"
              />
              <Input
                aria-label="Custody event note (optional)"
                placeholder="Handoff note (optional)"
                value={eventNote}
                onChange={(e) => setEventNote(e.target.value)}
                className="min-h-11 sm:min-h-9 text-base sm:text-sm"
              />
            </div>

            {canHandoff && (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <Input
                  aria-label="Customer 4-digit PIN"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder={`PIN (${contract.consumerTerms.verificationPin})`}
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  className="min-h-11 sm:min-h-9 font-mono text-base sm:text-sm"
                />
                <Input
                  aria-label="Photo proof URL"
                  placeholder="Photo URL (https://...)"
                  value={photoUrlInput}
                  onChange={(e) => setPhotoUrlInput(e.target.value)}
                  className="min-h-11 sm:min-h-9 text-base sm:text-sm"
                />
                <Input
                  aria-label="Recipient or proxy signature name"
                  placeholder={
                    contract.consumerTerms.proxyRecipient
                      ? `Proxy: ${contract.consumerTerms.proxyRecipient.name}`
                      : "Recipient signature name"
                  }
                  value={contract.consumerTerms.proxyRecipient ? proxyVerifyInput : signatureInput}
                  onChange={(e) =>
                    contract.consumerTerms.proxyRecipient
                      ? setProxyVerifyInput(e.target.value)
                      : setSignatureInput(e.target.value)
                  }
                  className="min-h-11 sm:min-h-9 text-base sm:text-sm"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              {canStage && (
                <Button
                  type="button"
                  size="sm"
                  className="min-h-11 sm:min-h-9"
                  onClick={() => handleAppendStage("merchant_staged", "merchant")}
                >
                  Mark Merchant Staged
                </Button>
              )}
              {canAccept && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="min-h-11 sm:min-h-9"
                  onClick={() => handleAppendStage("carrier_accepted", "carrier")}
                >
                  <Truck className="h-3.5 w-3.5" aria-hidden="true" />
                  Carrier Accepted
                </Button>
              )}
              {canCarrierPickup && (
                <Button
                  type="button"
                  size="sm"
                  className="min-h-11 sm:min-h-9"
                  onClick={() => handleAppendStage("carrier_pickup_verified", "carrier")}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Verify Carrier Pickup
                </Button>
              )}
              {canInTransit && (
                <Button
                  type="button"
                  size="sm"
                  className="min-h-11 sm:min-h-9"
                  onClick={() => handleAppendStage("in_transit", "carrier")}
                >
                  <Truck className="h-3.5 w-3.5" aria-hidden="true" />
                  Mark In Transit
                </Button>
              )}
              {canHandoff && (
                <Button
                  type="button"
                  size="sm"
                  className="min-h-11 sm:min-h-9"
                  onClick={() =>
                    handleAppendStage(
                      "recipient_handoff_verified",
                      isPickupChannel(contract.fulfillmentChannel) ? "merchant" : "carrier",
                    )
                  }
                >
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Complete Verified Handoff
                </Button>
              )}
            </div>
          </div>
        )}

        {/* Automated SLA & Liability Attribution */}
        {slaEval && (
          <div
            className={`space-y-2 rounded-xl border p-3 ${
              slaEval.compliant
                ? "border-emerald-500/40 bg-emerald-500/5"
                : "border-amber-500/60 bg-amber-500/10"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-bold text-foreground">
                {slaEval.compliant ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="h-4 w-4 text-amber-700 dark:text-amber-300" aria-hidden="true" />
                )}
                <span>Automated SLA &amp; Liability Attribution</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone={slaEval.compliant ? "success" : "destructive"}>
                  {slaEval.compliant ? "SLA Compliant" : `${slaEval.breaches.length} Breach${slaEval.breaches.length === 1 ? "" : "es"}`}
                </Badge>
                {!slaEval.compliant && (
                  <>
                    <Badge tone="warning">Liable: {slaEval.liability}</Badge>
                    <Badge tone="primary">
                      Remedy: {REMEDY_LABELS[slaEval.recommendedRemedy] ?? slaEval.recommendedRemedy}
                    </Badge>
                  </>
                )}
              </div>
            </div>

            {slaEval.compliant ? (
              <p className="text-muted-foreground">{slaEval.reason}</p>
            ) : (
              <ul className="space-y-1">
                {slaEval.breaches.map((b, idx) => (
                  <li key={`${b.code}-${idx}`} className="flex flex-wrap items-center gap-1.5 text-foreground">
                    <Badge tone="destructive">{b.code.replace(/_/g, " ")}</Badge>
                    <span>{b.reason}</span>
                    <span className="text-[11px] text-muted-foreground">
                      (Liable: <strong>{b.liability}</strong> · {REMEDY_LABELS[b.remedy] ?? b.remedy})
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
