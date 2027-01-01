// [LAYER: UI]
import {
  appendCustodyEventRemote,
  createLastMileContractRemote,
  listLastMileContractsRemote,
} from "../api/zenith-ops.ts";
import {
  createCollectionHydrator,
  deleteStoredRecord,
  listStoredRecords,
  loadStoredRecord,
  sanitizeKeySegment,
  sanitizeOpsText as sanitizeText,
  stripUnsafeUriSchemes,
  writeStorageJson,
} from "./ops-storage-helpers.ts";

export type FulfillmentChannel = "customer_pickup" | "curbside_pickup" | "merchant_fleet" | "byoc_driver" | "uber_direct";
export type TemperatureClass = "ambient" | "chilled" | "frozen" | "hot";
export type FragilityClass = "standard" | "fragile" | "heavy_bulky";
export type HandoffPreference = "meet_at_door" | "leave_at_door_photo" | "curbside_trunk_drop" | "pin_verified_handoff" | "proxy_pickup";
export type ContractSubstitutionPreference = "allow_similar" | "contact_customer" | "refund_item";
export type CustodyStage =
  | "created"
  | "merchant_staged"
  | "carrier_accepted"
  | "carrier_pickup_verified"
  | "in_transit"
  | "recipient_handoff_verified"
  | "cancelled"
  | "disputed";
export type CustodyActorRole = "system" | "merchant" | "carrier" | "consumer";
type SlaBreachCode = "late_staging" | "late_carrier_pickup" | "late_delivery" | "hold_expired" | "temp_excursion" | "missing_proof";
type LiabilityParty = "merchant" | "carrier" | "consumer" | "shared" | "none";
type RecommendedRemedy = "none" | "fee_waiver" | "partial_credit" | "full_refund_or_redispatch" | "restock_hold";

interface SafeDropConsent { granted: boolean; consentedAtIso?: string; safeDropLocation?: string; }
interface ProxyRecipient { name: string; relationship?: string; }
interface ContractSlaTerms {
  pickupWindowStartIso: string; pickupWindowEndIso: string; deliveryPromiseByIso: string;
  maxHoldMinutes: number; temperatureClass: TemperatureClass; fragilityClass: FragilityClass;
}
interface ConsumerTouchlessTerms {
  handoffPreference: HandoffPreference; substitutionPreference: ContractSubstitutionPreference;
  safeDropConsent?: SafeDropConsent; proxyRecipient?: ProxyRecipient; verificationPin: string;
}
export interface CustodyProof {
  pinProvided?: string; photoProofUrl?: string; photoHash?: string; signatureName?: string;
  safeDropVerified?: boolean; proxyVerifiedName?: string; measuredTempC?: number; gpsLat?: number; gpsLng?: number;
}
export interface CustodyEvent {
  seq: number; stage: CustodyStage; actorRole: CustodyActorRole; actorId: string;
  timestampIso: string; note?: string; proof?: CustodyProof; prevHash: string; eventHash: string;
}
export interface LastMileServiceContract {
  schemaVersion: 1; contractId: string; orderId: string; storeSlug: string;
  fulfillmentChannel: FulfillmentChannel; sla: ContractSlaTerms; consumerTerms: ConsumerTouchlessTerms;
  currentStage: CustodyStage; createdAtIso: string; updatedAtIso: string;
  custodyChain: CustodyEvent[]; contractFingerprint: string;
}
export interface CreateContractInput {
  contractId?: string; orderId: string; storeSlug: string; fulfillmentChannel: FulfillmentChannel;
  sla: ContractSlaTerms; consumerTerms: Omit<ConsumerTouchlessTerms, "verificationPin">;
  createdBy?: string; nowIso?: string;
}
interface AppendCustodyEventInput {
  stage: CustodyStage; actorRole: CustodyActorRole; actorId: string;
  timestampIso?: string; note?: string; proof?: CustodyProof;
}
interface ChainVerificationResult {
  valid: boolean; errors: string[]; verifiedEvents: number; tipHash: string | null;
}
interface SlaBreachDetail {
  code: SlaBreachCode; liability: Exclude<LiabilityParty, "none">; remedy: Exclude<RecommendedRemedy, "none">;
  reason: string; minutesOver?: number; measuredTempC?: number;
}
interface SlaEvaluationResult {
  compliant: boolean; breaches: SlaBreachDetail[]; liability: LiabilityParty;
  recommendedRemedy: RecommendedRemedy; reason: string; evaluatedAtIso: string;
}

const STORAGE_PREFIX = "galxai_last_mile_contract_v1";
const GENESIS_HASH = "GENESIS";
const SAFE_PHOTO_URL_RE = /^(?:https?:\/\/|blob:)/i;
const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]+/g;

const PICKUP_CHANNELS = new Set<FulfillmentChannel>(["customer_pickup", "curbside_pickup"]);
const VALID_CHANNELS = new Set<FulfillmentChannel>(["customer_pickup", "curbside_pickup", "merchant_fleet", "byoc_driver", "uber_direct"]);
const VALID_TEMP_CLASSES = new Set<TemperatureClass>(["ambient", "chilled", "frozen", "hot"]);
const VALID_FRAGILITY = new Set<FragilityClass>(["standard", "fragile", "heavy_bulky"]);
const VALID_HANDOFF_PREFS = new Set<HandoffPreference>(["meet_at_door", "leave_at_door_photo", "curbside_trunk_drop", "pin_verified_handoff", "proxy_pickup"]);
const VALID_SUB_PREFS = new Set<ContractSubstitutionPreference>(["allow_similar", "contact_customer", "refund_item"]);
const VALID_ACTOR_ROLES = new Set<CustodyActorRole>(["system", "merchant", "carrier", "consumer"]);
const VALID_STAGES = new Set<CustodyStage>([
  "created", "merchant_staged", "carrier_accepted", "carrier_pickup_verified",
  "in_transit", "recipient_handoff_verified", "cancelled", "disputed",
]);

const PICKUP_TRANSITIONS: Record<CustodyStage, readonly CustodyStage[]> = {
  created: ["merchant_staged", "cancelled"],
  merchant_staged: ["recipient_handoff_verified", "cancelled", "disputed"],
  carrier_accepted: [],
  carrier_pickup_verified: [],
  in_transit: [],
  recipient_handoff_verified: ["disputed"],
  cancelled: [],
  disputed: [],
};

const DELIVERY_TRANSITIONS: Record<CustodyStage, readonly CustodyStage[]> = {
  created: ["merchant_staged", "cancelled"],
  merchant_staged: ["carrier_accepted", "cancelled", "disputed"],
  carrier_accepted: ["carrier_pickup_verified", "cancelled", "disputed"],
  carrier_pickup_verified: ["in_transit", "disputed"],
  in_transit: ["recipient_handoff_verified", "disputed"],
  recipient_handoff_verified: ["disputed"],
  cancelled: [],
  disputed: [],
};

const REMEDY_SEVERITY: Record<RecommendedRemedy, number> = {
  none: 0, restock_hold: 1, fee_waiver: 2, partial_credit: 3, full_refund_or_redispatch: 4,
};

function sanitizePhotoUrl(url: unknown): string | undefined {
  if (typeof url !== "string") return undefined;
  const trimmed = url.replace(CONTROL_CHARS_RE, "").trim().slice(0, 512);
  return trimmed && stripUnsafeUriSchemes(trimmed) === trimmed && SAFE_PHOTO_URL_RE.test(trimmed) ? trimmed : undefined;
}

function parseFiniteMs(iso: unknown): number | null {
  if (typeof iso !== "string") return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

function normalizeIso(iso: string | undefined, fieldName?: string): string {
  if (typeof iso === "string" && Number.isFinite(Date.parse(iso))) return new Date(Date.parse(iso)).toISOString();
  if (fieldName) throw new Error(`Invalid ISO timestamp for ${fieldName}`);
  return new Date().toISOString();
}

/** Pure synchronous 128-bit integrity digest (4-lane FNV-1a + avalanche) returning 32-char lowercase hex. */
function computeSyncDigest(input: string): string {
  const state = [0x811c9dc5, 0x9e3779b9, 0x85ebca6b, 0xc2b2ae35];
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    for (let lane = 0; lane < 4; lane++) {
      let h = state[lane] ^ ((code + lane * 31 + i) & 0xff);
      h = Math.imul(h, 0x01000193);
      state[lane] = (h ^ (h >>> 13)) >>> 0;
    }
  }
  for (let lane = 0; lane < 4; lane++) {
    let h = state[lane] ^ state[(lane + 1) % 4];
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    state[lane] = (h ^ (h >>> 16)) >>> 0;
  }
  return state.map((n) => n.toString(16).padStart(8, "0")).join("");
}

function canonicalStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((item) => canonicalStringify(item)).join(",")}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).filter((k) => obj[k] !== undefined).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalStringify(obj[k])}`).join(",")}}`;
}

/** Generates a deterministic 4-digit handoff verification PIN from orderId and contractId. */
export function generateHandoffPin(orderId: string, contractId: string): string {
  const digest = computeSyncDigest(`pin:v1:${sanitizeText(orderId, 64)}:${sanitizeText(contractId, 80)}`);
  return String(parseInt(digest.slice(0, 8), 16) % 10000).padStart(4, "0");
}

export function isPickupChannel(channel: FulfillmentChannel): boolean {
  return PICKUP_CHANNELS.has(channel);
}

export function canTransitionCustodyStage(channel: FulfillmentChannel, from: CustodyStage, to: CustodyStage): boolean {
  const table = isPickupChannel(channel) ? PICKUP_TRANSITIONS : DELIVERY_TRANSITIONS;
  return table[from]?.includes(to) ?? false;
}

function computeEventHash(contractId: string, orderId: string, event: Omit<CustodyEvent, "eventHash">): string {
  return computeSyncDigest(canonicalStringify({ v: 1, contractId, orderId, ...event }));
}

function computeContractFingerprint(contract: Omit<LastMileServiceContract, "contractFingerprint">): string {
  const tipHash = contract.custodyChain.length > 0
    ? contract.custodyChain[contract.custodyChain.length - 1].eventHash
    : GENESIS_HASH;
  return computeSyncDigest(canonicalStringify({
    v: 1,
    contractId: contract.contractId,
    orderId: contract.orderId,
    storeSlug: contract.storeSlug,
    fulfillmentChannel: contract.fulfillmentChannel,
    sla: contract.sla,
    consumerTerms: contract.consumerTerms,
    currentStage: contract.currentStage,
    createdAtIso: contract.createdAtIso,
    tipHash,
  }));
}

function sanitizeProof(proof?: CustodyProof): CustodyProof | undefined {
  if (!proof) return undefined;
  const cleaned: CustodyProof = {};
  if (typeof proof.pinProvided === "string" && proof.pinProvided.trim()) cleaned.pinProvided = proof.pinProvided.replace(/\D/g, "").slice(0, 8);
  const safePhoto = sanitizePhotoUrl(proof.photoProofUrl);
  if (safePhoto) cleaned.photoProofUrl = safePhoto;
  const safePhotoHash = sanitizeText(proof.photoHash, 128);
  if (safePhotoHash) cleaned.photoHash = safePhotoHash;
  const safeSig = sanitizeText(proof.signatureName, 100);
  if (safeSig) cleaned.signatureName = safeSig;
  if (typeof proof.safeDropVerified === "boolean") cleaned.safeDropVerified = proof.safeDropVerified;
  const safeProxy = sanitizeText(proof.proxyVerifiedName, 100);
  if (safeProxy) cleaned.proxyVerifiedName = safeProxy;
  if (typeof proof.measuredTempC === "number" && Number.isFinite(proof.measuredTempC)) cleaned.measuredTempC = Math.round(proof.measuredTempC * 10) / 10;
  if (typeof proof.gpsLat === "number" && Number.isFinite(proof.gpsLat) && Math.abs(proof.gpsLat) <= 90) cleaned.gpsLat = proof.gpsLat;
  if (typeof proof.gpsLng === "number" && Number.isFinite(proof.gpsLng) && Math.abs(proof.gpsLng) <= 180) cleaned.gpsLng = proof.gpsLng;
  return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

function validateHandoffProof(
  contract: Pick<LastMileServiceContract, "consumerTerms">,
  proof?: CustodyProof,
): { valid: boolean; reason?: string } {
  if (!proof) return { valid: false, reason: "Recipient handoff requires verification proof (PIN, photo, signature, or safe-drop consent)." };

  const terms = contract.consumerTerms;
  const pinMatches = Boolean(proof.pinProvided && proof.pinProvided === terms.verificationPin);
  const hasPhoto = Boolean(sanitizePhotoUrl(proof.photoProofUrl) || sanitizeText(proof.photoHash, 128));
  const hasSignature = Boolean(sanitizeText(proof.signatureName, 100));
  const hasSafeDrop = Boolean(proof.safeDropVerified === true && terms.safeDropConsent?.granted === true);

  if (terms.handoffPreference === "pin_verified_handoff") {
    return pinMatches ? { valid: true } : { valid: false, reason: "PIN-verified handoff requires the matching 4-digit customer PIN." };
  }
  if (terms.handoffPreference === "leave_at_door_photo") {
    if (!terms.safeDropConsent?.granted) return { valid: false, reason: "Safe-drop consent was not granted on this contract." };
    return hasPhoto ? { valid: true } : { valid: false, reason: "Leave-at-door photo handoff requires a valid photo proof URL or photo hash." };
  }
  if (terms.handoffPreference === "proxy_pickup") {
    const expected = sanitizeText(terms.proxyRecipient?.name, 100).toLowerCase();
    const provided = sanitizeText(proof.proxyVerifiedName, 100).toLowerCase();
    const proxyOk = Boolean(expected && provided && expected === provided && (hasSignature || hasPhoto));
    return pinMatches || proxyOk
      ? { valid: true }
      : { valid: false, reason: "Proxy pickup requires matching verification PIN or verified proxy recipient identity with signature/photo." };
  }
  return pinMatches || hasPhoto || hasSignature || hasSafeDrop
    ? { valid: true }
    : { valid: false, reason: "Handoff verification failed: provide a matching PIN, photo proof, signature, or verified safe-drop consent." };
}

export function createLastMileContract(input: CreateContractInput): LastMileServiceContract {
  const orderId = sanitizeText(input.orderId, 64);
  const storeSlug = sanitizeText(input.storeSlug, 64);
  if (!orderId) throw new Error("orderId is required");
  if (!storeSlug) throw new Error("storeSlug is required");
  if (!VALID_CHANNELS.has(input.fulfillmentChannel)) throw new Error(`Invalid fulfillmentChannel: ${String(input.fulfillmentChannel)}`);
  if (!VALID_TEMP_CLASSES.has(input.sla.temperatureClass)) throw new Error(`Invalid temperatureClass: ${String(input.sla.temperatureClass)}`);
  if (!VALID_FRAGILITY.has(input.sla.fragilityClass)) throw new Error(`Invalid fragilityClass: ${String(input.sla.fragilityClass)}`);
  if (!VALID_HANDOFF_PREFS.has(input.consumerTerms.handoffPreference)) throw new Error(`Invalid handoffPreference: ${String(input.consumerTerms.handoffPreference)}`);
  if (!VALID_SUB_PREFS.has(input.consumerTerms.substitutionPreference)) throw new Error(`Invalid substitutionPreference: ${String(input.consumerTerms.substitutionPreference)}`);

  const pickupWindowStartIso = normalizeIso(input.sla.pickupWindowStartIso, "pickupWindowStartIso");
  const pickupWindowEndIso = normalizeIso(input.sla.pickupWindowEndIso, "pickupWindowEndIso");
  const deliveryPromiseByIso = normalizeIso(input.sla.deliveryPromiseByIso, "deliveryPromiseByIso");
  if (Date.parse(pickupWindowEndIso) < Date.parse(pickupWindowStartIso)) {
    throw new Error("pickupWindowEndIso cannot be earlier than pickupWindowStartIso");
  }

  const maxHoldMinutes = Number.isFinite(input.sla.maxHoldMinutes) && input.sla.maxHoldMinutes > 0
    ? Math.floor(input.sla.maxHoldMinutes)
    : 30;

  const safeDropConsent: SafeDropConsent | undefined = input.consumerTerms.safeDropConsent
    ? {
        granted: Boolean(input.consumerTerms.safeDropConsent.granted),
        consentedAtIso: input.consumerTerms.safeDropConsent.consentedAtIso
          ? normalizeIso(input.consumerTerms.safeDropConsent.consentedAtIso)
          : undefined,
        safeDropLocation: sanitizeText(input.consumerTerms.safeDropConsent.safeDropLocation, 120) || undefined,
      }
    : undefined;
  if (input.consumerTerms.handoffPreference === "leave_at_door_photo" && !safeDropConsent?.granted) {
    throw new Error("leave_at_door_photo requires safeDropConsent.granted = true at checkout.");
  }

  const cleanProxyName = sanitizeText(input.consumerTerms.proxyRecipient?.name, 100);
  const proxyRecipient: ProxyRecipient | undefined = cleanProxyName
    ? { name: cleanProxyName, relationship: sanitizeText(input.consumerTerms.proxyRecipient?.relationship, 60) || undefined }
    : undefined;
  if (input.consumerTerms.handoffPreference === "proxy_pickup" && !proxyRecipient?.name) {
    throw new Error("proxy_pickup requires a non-empty sanitized proxyRecipient.name.");
  }

  const nowIso = normalizeIso(input.nowIso);
  const contractId = sanitizeText(input.contractId, 80) || `lmc_${sanitizeKeySegment(storeSlug)}_${sanitizeKeySegment(orderId)}`;
  const verificationPin = generateHandoffPin(orderId, contractId);
  const genesisBase: Omit<CustodyEvent, "eventHash"> = {
    seq: 0,
    stage: "created",
    actorRole: "system",
    actorId: sanitizeText(input.createdBy, 80) || "checkout",
    timestampIso: nowIso,
    note: "Contract bound at checkout",
    prevHash: GENESIS_HASH,
  };

  const draft: Omit<LastMileServiceContract, "contractFingerprint"> = {
    schemaVersion: 1,
    contractId,
    orderId,
    storeSlug,
    fulfillmentChannel: input.fulfillmentChannel,
    sla: {
      pickupWindowStartIso,
      pickupWindowEndIso,
      deliveryPromiseByIso,
      maxHoldMinutes,
      temperatureClass: input.sla.temperatureClass,
      fragilityClass: input.sla.fragilityClass,
    },
    consumerTerms: {
      handoffPreference: input.consumerTerms.handoffPreference,
      substitutionPreference: input.consumerTerms.substitutionPreference,
      safeDropConsent,
      proxyRecipient,
      verificationPin,
    },
    currentStage: "created",
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
    custodyChain: [{ ...genesisBase, eventHash: computeEventHash(contractId, orderId, genesisBase) }],
  };

  return { ...draft, contractFingerprint: computeContractFingerprint(draft) };
}

export function appendCustodyEvent(contract: LastMileServiceContract, input: AppendCustodyEventInput): LastMileServiceContract {
  const integrity = verifyContractChain(contract);
  if (!integrity.valid) throw new Error(`Cannot append to tampered contract ${contract.contractId}: ${integrity.errors[0]}`);
  if (!VALID_STAGES.has(input.stage)) throw new Error(`Invalid custody stage: ${String(input.stage)}`);
  if (!VALID_ACTOR_ROLES.has(input.actorRole)) throw new Error(`Invalid custody actorRole: ${String(input.actorRole)}`);
  if (!canTransitionCustodyStage(contract.fulfillmentChannel, contract.currentStage, input.stage)) {
    throw new Error(`Illegal custody transition for ${contract.fulfillmentChannel}: "${contract.currentStage}" -> "${input.stage}"`);
  }

  const cleanProof = sanitizeProof(input.proof);
  if (input.stage === "recipient_handoff_verified") {
    const proofCheck = validateHandoffProof(contract, cleanProof);
    if (!proofCheck.valid) throw new Error(proofCheck.reason ?? "Recipient handoff proof missing or invalid.");
  }

  const prevEvent = contract.custodyChain[contract.custodyChain.length - 1];
  const timestampIso = normalizeIso(input.timestampIso);
  if (Date.parse(timestampIso) < Date.parse(prevEvent.timestampIso)) {
    throw new Error("Custody event timestamp cannot precede the previous custody event.");
  }
  const actorId = sanitizeText(input.actorId, 80);
  if (!actorId) throw new Error("actorId is required for custody events");

  const nextBase: Omit<CustodyEvent, "eventHash"> = {
    seq: prevEvent.seq + 1,
    stage: input.stage,
    actorRole: input.actorRole,
    actorId,
    timestampIso,
    note: sanitizeText(input.note, 200) || undefined,
    proof: cleanProof,
    prevHash: prevEvent.eventHash,
  };
  const nextEvent: CustodyEvent = { ...nextBase, eventHash: computeEventHash(contract.contractId, contract.orderId, nextBase) };
  const draft: Omit<LastMileServiceContract, "contractFingerprint"> = {
    ...contract,
    currentStage: input.stage,
    updatedAtIso: timestampIso,
    custodyChain: [...contract.custodyChain, nextEvent],
  };
  return { ...draft, contractFingerprint: computeContractFingerprint(draft) };
}

export function verifyContractChain(contract: LastMileServiceContract): ChainVerificationResult {
  const errors: string[] = [];
  if (!contract || !Array.isArray(contract.custodyChain) || contract.custodyChain.length === 0) {
    return { valid: false, errors: ["Custody chain is missing or empty."], verifiedEvents: 0, tipHash: null };
  }
  if (contract.consumerTerms.verificationPin !== generateHandoffPin(contract.orderId, contract.contractId)) {
    errors.push("verificationPin does not match deterministic contract PIN.");
  }

  let verifiedEvents = 0;
  let prevHash = GENESIS_HASH;
  let prevTs = -Infinity;

  for (let i = 0; i < contract.custodyChain.length; i++) {
    const ev = contract.custodyChain[i];
    if (ev.seq !== i) errors.push(`Event #${i} has unexpected seq ${ev.seq}.`);
    if (i === 0 && ev.stage !== "created") errors.push(`Genesis event must have stage "created", got "${ev.stage}".`);
    if (i > 0) {
      const prevStage = contract.custodyChain[i - 1].stage;
      if (!canTransitionCustodyStage(contract.fulfillmentChannel, prevStage, ev.stage)) {
        errors.push(`Illegal stage transition at seq ${ev.seq}: "${prevStage}" -> "${ev.stage}".`);
      }
    }
    if (ev.prevHash !== prevHash) errors.push(`Hash chain broken at seq ${ev.seq}: prevHash mismatch.`);
    const ts = Date.parse(ev.timestampIso);
    if (!Number.isFinite(ts)) errors.push(`Event seq ${ev.seq} has invalid timestampIso.`);
    else if (ts < prevTs) errors.push(`Event seq ${ev.seq} timestamp precedes prior event.`);
    else prevTs = ts;

    const { eventHash, ...rest } = ev;
    if (eventHash !== computeEventHash(contract.contractId, contract.orderId, rest)) {
      errors.push(`Event seq ${ev.seq} hash mismatch (possible tampering).`);
    } else {
      verifiedEvents += 1;
    }
    prevHash = ev.eventHash;
  }

  const lastEvent = contract.custodyChain[contract.custodyChain.length - 1];
  if (contract.currentStage !== lastEvent.stage) {
    errors.push(`currentStage "${contract.currentStage}" does not match chain tip "${lastEvent.stage}".`);
  }
  const { contractFingerprint, ...withoutFp } = contract;
  if (contractFingerprint !== computeContractFingerprint(withoutFp)) {
    errors.push("contractFingerprint mismatch (contract terms or chain modified).");
  }

  return { valid: errors.length === 0, errors, verifiedEvents, tipHash: lastEvent.eventHash };
}

function isTempExcursion(tempClass: TemperatureClass, tempC: number): boolean {
  if (tempClass === "frozen") return tempC > -10;
  if (tempClass === "chilled") return tempC > 8 || tempC < -2;
  if (tempClass === "hot") return tempC < 57;
  return tempC < -10 || tempC > 45;
}

function findStageEvent(contract: LastMileServiceContract, stage: CustodyStage): CustodyEvent | undefined {
  return contract.custodyChain.find((ev) => ev.stage === stage);
}

/** Evaluates SLA compliance, detects breaches, attributes liability, and recommends remedies. */
export function evaluateContractSla(contract: LastMileServiceContract, nowIso?: string): SlaEvaluationResult {
  const evaluatedAtIso = normalizeIso(nowIso);
  const nowMs = Date.parse(evaluatedAtIso);
  const breaches: SlaBreachDetail[] = [];

  const pickupStartMs = parseFiniteMs(contract.sla.pickupWindowStartIso);
  const pickupEndMs = parseFiniteMs(contract.sla.pickupWindowEndIso);
  const deliveryPromiseMs = parseFiniteMs(contract.sla.deliveryPromiseByIso);
  const maxHoldMinutes = Number.isFinite(contract.sla.maxHoldMinutes) && contract.sla.maxHoldMinutes > 0
    ? contract.sla.maxHoldMinutes
    : 30;
  const isPickup = isPickupChannel(contract.fulfillmentChannel);
  const stagedEvent = findStageEvent(contract, "merchant_staged");
  const carrierPickupEvent = findStageEvent(contract, "carrier_pickup_verified");
  const handoffEvent = findStageEvent(contract, "recipient_handoff_verified");
  const isCancelled = contract.currentStage === "cancelled";

  const stagedAtMs = parseFiniteMs(stagedEvent?.timestampIso);
  let merchantStagedLate = false;
  if (!isCancelled && pickupStartMs !== null) {
    const compareMs = stagedAtMs ?? nowMs;
    if (compareMs > pickupStartMs) {
      merchantStagedLate = true;
      const mins = Math.ceil((compareMs - pickupStartMs) / 60000);
      breaches.push({
        code: "late_staging",
        liability: "merchant",
        remedy: mins >= 20 ? "partial_credit" : "fee_waiver",
        reason: stagedAtMs !== null
          ? `Merchant staged order ${mins} min after pickup window start.`
          : `Order not staged ${mins} min past pickup window start.`,
        minutesOver: mins,
      });
    }
  }

  const carrierPickupMs = parseFiniteMs(carrierPickupEvent?.timestampIso);
  let carrierPickedUpLate = false;
  if (!isPickup && !isCancelled && stagedAtMs !== null && pickupEndMs !== null) {
    const compareMs = carrierPickupMs ?? nowMs;
    if (compareMs > pickupEndMs) {
      carrierPickedUpLate = true;
      const mins = Math.ceil((compareMs - pickupEndMs) / 60000);
      breaches.push({
        code: "late_carrier_pickup",
        liability: merchantStagedLate ? "shared" : "carrier",
        remedy: mins >= 25 ? "partial_credit" : "fee_waiver",
        reason: carrierPickupMs !== null
          ? `Carrier verified pickup ${mins} min after pickup window closed.`
          : `Carrier has not picked up order ${mins} min past pickup window close.`,
        minutesOver: mins,
      });
    }
  }

  const handoffAtMs = parseFiniteMs(handoffEvent?.timestampIso);
  let holdExpiredByConsumer = false;
  if (!isCancelled && stagedAtMs !== null) {
    const releaseMs = isPickup ? (handoffAtMs ?? nowMs) : (carrierPickupMs ?? nowMs);
    const heldMinutes = (releaseMs - stagedAtMs) / 60000;
    if (Number.isFinite(heldMinutes) && heldMinutes > maxHoldMinutes) {
      const over = Math.ceil(heldMinutes - maxHoldMinutes);
      if (isPickup) {
        holdExpiredByConsumer = true;
        breaches.push({
          code: "hold_expired",
          liability: "consumer",
          remedy: "restock_hold",
          reason: `Customer pickup exceeded max hold window (${maxHoldMinutes}m) by ${over} min.`,
          minutesOver: over,
        });
      } else {
        breaches.push({
          code: "hold_expired",
          liability: "carrier",
          remedy: "partial_credit",
          reason: `Staged order waited ${over} min beyond max hold time for carrier pickup.`,
          minutesOver: over,
        });
      }
    }
  }

  if (!isPickup && !isCancelled && deliveryPromiseMs !== null) {
    const deliveredMs = handoffAtMs ?? nowMs;
    if (deliveredMs > deliveryPromiseMs) {
      const mins = Math.ceil((deliveredMs - deliveryPromiseMs) / 60000);
      const liability: Exclude<LiabilityParty, "none"> =
        merchantStagedLate && !carrierPickedUpLate ? "merchant" : merchantStagedLate && carrierPickedUpLate ? "shared" : "carrier";
      breaches.push({
        code: "late_delivery",
        liability,
        remedy: mins >= 30 ? "full_refund_or_redispatch" : "partial_credit",
        reason: handoffAtMs !== null ? `Delivered ${mins} min after promised delivery deadline.` : `Undelivered ${mins} min past promised delivery deadline.`,
        minutesOver: mins,
      });
    }
  }

  for (const ev of contract.custodyChain) {
    const temp = ev.proof?.measuredTempC;
    if (typeof temp === "number" && Number.isFinite(temp) && isTempExcursion(contract.sla.temperatureClass, temp)) {
      const liability: Exclude<LiabilityParty, "none"> =
        ev.stage === "merchant_staged" || ev.actorRole === "merchant"
          ? "merchant"
          : (isPickup && holdExpiredByConsumer) || ev.actorRole === "consumer"
            ? "consumer"
            : "carrier";
      breaches.push({
        code: "temp_excursion",
        liability,
        remedy: liability === "consumer" ? "restock_hold" : "full_refund_or_redispatch",
        reason: `Temperature excursion (${temp}°C) outside ${contract.sla.temperatureClass} safe band at stage "${ev.stage}".`,
        measuredTempC: temp,
      });
      break;
    }
  }

  if (handoffEvent) {
    const proofCheck = validateHandoffProof(contract, handoffEvent.proof);
    if (!proofCheck.valid) {
      breaches.push({
        code: "missing_proof",
        liability: isPickup ? "merchant" : "carrier",
        remedy: "full_refund_or_redispatch",
        reason: `Completed handoff lacks required proof: ${proofCheck.reason ?? "missing verification"}.`,
      });
    }
  }

  if (breaches.length === 0) {
    return {
      compliant: true, breaches: [], liability: "none", recommendedRemedy: "none",
      reason: "All SLA windows, temperature bands, and custody proofs are compliant.", evaluatedAtIso,
    };
  }

  const parties = new Set<LiabilityParty>(breaches.map((b) => b.liability));
  const liability: LiabilityParty = parties.has("shared") || parties.size > 1 ? "shared" : breaches[0].liability;
  const recommendedRemedy = breaches.reduce<RecommendedRemedy>(
    (best, b) => (REMEDY_SEVERITY[b.remedy] > REMEDY_SEVERITY[best] ? b.remedy : best),
    "none",
  );
  return {
    compliant: false, breaches, liability, recommendedRemedy,
    reason: breaches.map((b) => b.reason).join(" "), evaluatedAtIso,
  };
}

function contractStorageKey(storeSlug: string, contractId: string): string {
  return `${STORAGE_PREFIX}:${sanitizeKeySegment(storeSlug)}:${sanitizeKeySegment(contractId)}`;
}

function isValidContractShape(value: unknown): value is LastMileServiceContract {
  if (!value || typeof value !== "object") return false;
  const rec = value as Record<string, unknown>;
  if (
    rec.schemaVersion !== 1 ||
    typeof rec.contractId !== "string" || !rec.contractId.trim() ||
    typeof rec.orderId !== "string" || !rec.orderId.trim() ||
    typeof rec.storeSlug !== "string" || !rec.storeSlug.trim() ||
    typeof rec.createdAtIso !== "string" || typeof rec.updatedAtIso !== "string" ||
    !VALID_CHANNELS.has(rec.fulfillmentChannel as FulfillmentChannel) ||
    !VALID_STAGES.has(rec.currentStage as CustodyStage) ||
    typeof rec.contractFingerprint !== "string" || !rec.contractFingerprint ||
    !Array.isArray(rec.custodyChain) || rec.custodyChain.length === 0 ||
    !rec.sla || typeof rec.sla !== "object" ||
    !rec.consumerTerms || typeof rec.consumerTerms !== "object"
  ) {
    return false;
  }
  const sla = rec.sla as Record<string, unknown>;
  const terms = rec.consumerTerms as Record<string, unknown>;
  if (
    typeof sla.pickupWindowStartIso !== "string" || typeof sla.pickupWindowEndIso !== "string" ||
    typeof sla.deliveryPromiseByIso !== "string" || typeof sla.maxHoldMinutes !== "number" ||
    !Number.isFinite(sla.maxHoldMinutes) || !VALID_TEMP_CLASSES.has(sla.temperatureClass as TemperatureClass) ||
    !VALID_FRAGILITY.has(sla.fragilityClass as FragilityClass) ||
    !VALID_HANDOFF_PREFS.has(terms.handoffPreference as HandoffPreference) ||
    !VALID_SUB_PREFS.has(terms.substitutionPreference as ContractSubstitutionPreference) ||
    typeof terms.verificationPin !== "string"
  ) {
    return false;
  }
  return rec.custodyChain.every((ev) => {
    if (!ev || typeof ev !== "object") return false;
    const e = ev as Record<string, unknown>;
    return (
      typeof e.seq === "number" && Number.isFinite(e.seq) &&
      VALID_STAGES.has(e.stage as CustodyStage) &&
      VALID_ACTOR_ROLES.has(e.actorRole as CustodyActorRole) &&
      typeof e.actorId === "string" && typeof e.timestampIso === "string" &&
      typeof e.prevHash === "string" && typeof e.eventHash === "string"
    );
  });
}

export function saveLastMileContract(contract: LastMileServiceContract): boolean {
  return writeStorageJson(contractStorageKey(contract.storeSlug, contract.contractId), contract);
}

export function loadLastMileContract(storeSlug: string, contractId: string): LastMileServiceContract | null {
  return loadStoredRecord(contractStorageKey(storeSlug, contractId), isValidContractShape);
}

export function listLastMileContracts(storeSlug: string): LastMileServiceContract[] {
  return listStoredRecords(`${STORAGE_PREFIX}:${sanitizeKeySegment(storeSlug)}:`, isValidContractShape);
}

export function deleteLastMileContract(storeSlug: string, contractId: string): boolean {
  return deleteStoredRecord(contractStorageKey(storeSlug, contractId));
}

export const hydrateLastMileContractsFromServer = createCollectionHydrator(
  "contracts",
  listLastMileContracts,
  (slug) => listLastMileContractsRemote(slug).then((r) => r?.contracts),
  isValidContractShape,
  saveLastMileContract,
);

export async function syncLastMileContractToServer(
  contract: LastMileServiceContract,
): Promise<boolean> {
  saveLastMileContract(contract);
  if (typeof fetch === "undefined") return false;
  try {
    await createLastMileContractRemote(contract.storeSlug, contract);
    return true;
  } catch {
    return false;
  }
}

export async function syncCustodyEventToServer(
  storeSlug: string,
  contractId: string,
  event: CustodyEvent,
): Promise<boolean> {
  if (typeof fetch === "undefined") return false;
  try {
    await appendCustodyEventRemote(storeSlug, contractId, event);
    return true;
  } catch {
    return false;
  }
}
