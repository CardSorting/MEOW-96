// [LAYER: UI]
import {
  createPickingSessionRemote,
  listPickingSessionsRemote,
  stagePickingSessionRemote,
  updatePickingSessionRemote,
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

type PickingStrategy = "single_order" | "batch_wave" | "zone_aisle";
export type PickZone = "backroom" | "ambient_aisle" | "chilled" | "frozen" | "hot_expo" | "front_counter";
type PickItemStatus = "pending" | "picked" | "substituted" | "short_picked";
type SubstitutionPolicy = "allow_similar" | "contact_customer" | "refund_item";
type SubstitutionApprovalStatus = "auto_approved" | "pending_customer" | "approved" | "declined";
export type ShortPickReason = "out_of_stock" | "damaged" | "expired";
type PickSessionStatus = "in_progress" | "ready_to_stage" | "staged";

export interface PickLineItemInput {
  id?: string; sku: string; title: string; qtyRequested: number; unitPriceCents?: number;
  zone: PickZone; aisle?: string; bin?: string; fragile?: boolean; heavy?: boolean;
  substitutionPolicy?: SubstitutionPolicy;
}

interface SubstitutionRecord {
  replacementSku: string; replacementTitle: string; qtyReplaced: number; priceDeltaCents: number;
  approvalStatus: SubstitutionApprovalStatus; recordedAtIso: string; note?: string;
}

interface ShortPickRecord {
  reason: ShortPickReason; qtyShort: number; recordedAtIso: string; note?: string;
}

export interface PickLineItem {
  id: string; sku: string; title: string; qtyRequested: number; qtyPicked: number; unitPriceCents: number;
  zone: PickZone; aisle?: string; bin?: string; fragile: boolean; heavy: boolean;
  status: PickItemStatus; substitutionPolicy: SubstitutionPolicy;
  substitution: SubstitutionRecord | null; shortPick: ShortPickRecord | null;
  pickedAtIso: string | null; pickedBy: string | null;
}

interface PlannedPickStop<T extends PickLineItemInput = PickLineItemInput> {
  sequence: number; item: T; zoneRank: number; zoneLabel: string; locationLabel: string; handlingNote: string;
}

export interface BatchWaveOrderInput {
  orderId: string; orderLabel?: string; toteLabel?: string; slotIso?: string; routeId?: string;
  items: PickLineItemInput[];
}

interface BatchWaveTote {
  toteNumber: number; toteLabel: string; orderId: string; orderLabel: string;
  slotIso?: string; routeId?: string; totalUnits: number;
}

interface BatchWaveAllocation {
  orderId: string; orderLabel: string; toteNumber: number; toteLabel: string; qty: number;
}

interface BatchWavePickLine {
  sequence: number; sku: string; title: string; zone: PickZone; zoneLabel: string;
  aisle?: string; bin?: string; locationLabel: string; fragile: boolean; heavy: boolean;
  totalQty: number; allocations: BatchWaveAllocation[]; allocationSummary: string;
}

interface BatchWavePickList {
  waveId: string; strategy: "batch_wave"; orderCount: number; uniqueSkuCount: number;
  totalUnits: number; totes: BatchWaveTote[]; lines: BatchWavePickLine[]; createdAtIso: string;
}

export interface StagingLocation {
  binCode: string; zone: PickZone; bagCount: number; associateName: string; sealed: boolean; stagedAtIso: string;
}

export interface PickSession {
  schemaVersion: 1; orderId: string; storeSlug: string; strategy: PickingStrategy; status: PickSessionStatus;
  items: PickLineItem[]; staging: StagingLocation | null; createdAtIso: string; updatedAtIso: string;
}

interface PickProgress {
  totalLines: number; resolvedLines: number; pendingLines: number; pickedLines: number;
  substitutedLines: number; shortPickedLines: number; awaitingCustomerApprovalLines: number;
  totalUnitsRequested: number; totalUnitsFulfilled: number; percentComplete: number;
  missingCount: number; readyToStage: boolean; isStaged: boolean; priceDeltaCents: number;
}

interface SubstitutionSmsDraft {
  phoneNormalized: string; smsHref: string; messageBody: string; isValidPhone: boolean;
}

const STORAGE_PREFIX = "galxai_pick_session_v1";
const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]+/g;
const INVALID_PHONE_CHARS_RE = /[a-zA-Z<>]/;

const PICK_ZONE_ORDER: Record<PickZone, number> = {
  backroom: 0, ambient_aisle: 1, chilled: 2, frozen: 3, hot_expo: 4, front_counter: 5,
};

export const PICK_ZONE_LABELS: Record<PickZone, string> = {
  backroom: "Backroom", ambient_aisle: "Ambient Aisle", chilled: "Chilled",
  frozen: "Frozen", hot_expo: "Hot Expo", front_counter: "Front Counter",
};

const VALID_ZONES = new Set<PickZone>(["backroom", "ambient_aisle", "chilled", "frozen", "hot_expo", "front_counter"]);
const VALID_STRATEGIES = new Set<PickingStrategy>(["single_order", "batch_wave", "zone_aisle"]);
const VALID_POLICIES = new Set<SubstitutionPolicy>(["allow_similar", "contact_customer", "refund_item"]);
const VALID_SHORT_REASONS = new Set<ShortPickReason>(["out_of_stock", "damaged", "expired"]);
const VALID_ITEM_STATUSES = new Set<PickItemStatus>(["pending", "picked", "substituted", "short_picked"]);

function normalizePositiveInt(value: unknown, fallback = 1): number {
  const num = typeof value === "number" ? value : Number(value);
  return Number.isFinite(num) && num >= 1 ? Math.floor(num) : fallback;
}

function normalizeNonNegativeInt(value: unknown, fallback = 0): number {
  const num = typeof value === "number" ? value : Number(value);
  return Number.isFinite(num) && num >= 0 ? Math.floor(num) : fallback;
}

function normalizeZone(zone: unknown): PickZone {
  return typeof zone === "string" && VALID_ZONES.has(zone as PickZone) ? (zone as PickZone) : "ambient_aisle";
}

function normalizePolicy(policy: unknown, fallback: SubstitutionPolicy = "allow_similar"): SubstitutionPolicy {
  return typeof policy === "string" && VALID_POLICIES.has(policy as SubstitutionPolicy) ? (policy as SubstitutionPolicy) : fallback;
}

function normalizeIso(iso?: string): string {
  return typeof iso === "string" && Number.isFinite(Date.parse(iso)) ? new Date(Date.parse(iso)).toISOString() : new Date().toISOString();
}

/** Natural alphanumeric comparison so "Aisle 2" sorts before "Aisle 10" and "A-01" equals "a-1". */
export function compareNatural(a: string, b: string): number {
  const partsA = a.trim().toLowerCase().split(/(\d+)/);
  const partsB = b.trim().toLowerCase().split(/(\d+)/);
  const len = Math.max(partsA.length, partsB.length);
  for (let i = 0; i < len; i++) {
    const segA = partsA[i] ?? "";
    const segB = partsB[i] ?? "";
    if (segA === segB) continue;
    const isNumA = /^\d+$/.test(segA);
    const isNumB = /^\d+$/.test(segB);
    if (isNumA && isNumB) {
      const diff = Number(segA) - Number(segB);
      if (diff !== 0) return diff;
      continue;
    }
    if (segA < segB) return -1;
    if (segA > segB) return 1;
  }
  return 0;
}

function handlingTier(item: PickLineItemInput): number {
  if (item.fragile) return 2;
  if (item.heavy) return 0;
  return 1;
}

function buildLocationLabel(zone: PickZone, aisle?: string, bin?: string): string {
  const parts: string[] = [PICK_ZONE_LABELS[zone]];
  const cleanAisle = sanitizeText(aisle, 32);
  const cleanBin = sanitizeText(bin, 32);
  if (cleanAisle) parts.push(`Aisle ${cleanAisle}`);
  if (cleanBin) parts.push(`Bin ${cleanBin}`);
  return parts.join(" · ");
}

function buildHandlingNote(item: PickLineItemInput): string {
  if (item.zone === "hot_expo" || item.zone === "front_counter") return "Pick last to preserve heat & freshness";
  if (item.zone === "frozen") return "Pick near end; keep in insulated frozen bag";
  if (item.zone === "chilled") return "Keep chilled; separate from hot items";
  if (item.fragile) return "Fragile — place on top of tote";
  if (item.heavy) return "Heavy — place at bottom of tote";
  return "Standard handling";
}

/**
 * Deterministically orders line items: Backroom -> Ambient Aisles -> Chilled -> Frozen -> Hot Expo -> Front Counter.
 * Within each zone: Heavy -> Standard -> Fragile, then natural aisle/bin, then SKU/title.
 */
export function planPickPath<T extends PickLineItemInput>(items: readonly T[]): PlannedPickStop<T>[] {
  const indexed = items.map((item, originalIndex) => ({ item, originalIndex }));
  indexed.sort((left, right) => {
    const a = left.item;
    const b = right.item;
    return (
      PICK_ZONE_ORDER[normalizeZone(a.zone)] - PICK_ZONE_ORDER[normalizeZone(b.zone)] ||
      handlingTier(a) - handlingTier(b) ||
      compareNatural(a.aisle ?? "", b.aisle ?? "") ||
      compareNatural(a.bin ?? "", b.bin ?? "") ||
      compareNatural(a.sku, b.sku) ||
      compareNatural(a.title, b.title) ||
      left.originalIndex - right.originalIndex
    );
  });

  return indexed.map(({ item }, idx) => {
    const zone = normalizeZone(item.zone);
    return {
      sequence: idx + 1,
      item,
      zoneRank: PICK_ZONE_ORDER[zone],
      zoneLabel: PICK_ZONE_LABELS[zone],
      locationLabel: buildLocationLabel(zone, item.aisle, item.bin),
      handlingNote: buildHandlingNote(item),
    };
  });
}

/** Consolidates identical SKUs across multiple orders into a walk-optimized wave pick list with per-order tote allocations. */
export function buildBatchWavePickList(
  orders: readonly BatchWaveOrderInput[],
  options?: { waveId?: string; nowIso?: string },
): BatchWavePickList {
  const createdAtIso = normalizeIso(options?.nowIso);
  const waveId = sanitizeText(options?.waveId, 64) || `wave_${createdAtIso.slice(0, 19).replace(/[:T-]/g, "")}`;
  const totes: BatchWaveTote[] = [];

  interface ConsolidatedBucket {
    sku: string;
    title: string;
    zone: PickZone;
    aisle?: string;
    bin?: string;
    fragile: boolean;
    heavy: boolean;
    qtyRequested: number;
    allocations: Map<string, BatchWaveAllocation>;
  }
  const buckets = new Map<string, ConsolidatedBucket>();

  orders.forEach((order, idx) => {
    const toteNumber = idx + 1;
    const orderId = sanitizeText(order.orderId, 64) || `order_${toteNumber}`;
    const orderLabel = sanitizeText(order.orderLabel, 64) || `Order #${orderId}`;
    const toteLabel = sanitizeText(order.toteLabel, 32) || `Tote ${toteNumber}`;
    let orderUnits = 0;

    for (const rawItem of order.items) {
      const sku = sanitizeText(rawItem.sku, 64);
      if (!sku) continue;
      const qty = normalizePositiveInt(rawItem.qtyRequested, 1);
      orderUnits += qty;
      const zone = normalizeZone(rawItem.zone);
      const aisle = sanitizeText(rawItem.aisle, 32) || undefined;
      const bin = sanitizeText(rawItem.bin, 32) || undefined;
      const key = `${sku.toLowerCase()}|${zone}|${(aisle ?? "").toLowerCase()}|${(bin ?? "").toLowerCase()}`;

      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = {
          sku,
          title: sanitizeText(rawItem.title, 160) || sku,
          zone,
          aisle,
          bin,
          fragile: Boolean(rawItem.fragile),
          heavy: Boolean(rawItem.heavy),
          qtyRequested: 0,
          allocations: new Map(),
        };
        buckets.set(key, bucket);
      } else {
        bucket.fragile = bucket.fragile || Boolean(rawItem.fragile);
        bucket.heavy = bucket.heavy || Boolean(rawItem.heavy);
      }

      bucket.qtyRequested += qty;
      const alloc = bucket.allocations.get(orderId);
      if (alloc) alloc.qty += qty;
      else bucket.allocations.set(orderId, { orderId, orderLabel, toteNumber, toteLabel, qty });
    }

    totes.push({
      toteNumber,
      toteLabel,
      orderId,
      orderLabel,
      slotIso: order.slotIso ? normalizeIso(order.slotIso) : undefined,
      routeId: sanitizeText(order.routeId, 64) || undefined,
      totalUnits: orderUnits,
    });
  });

  const planned = planPickPath(Array.from(buckets.values()));
  let totalUnits = 0;
  const lines: BatchWavePickLine[] = planned.map((stop) => {
    const b = stop.item;
    totalUnits += b.qtyRequested;
    const allocations = Array.from(b.allocations.values()).sort((x, y) => x.toteNumber - y.toteNumber);
    return {
      sequence: stop.sequence,
      sku: b.sku,
      title: b.title,
      zone: b.zone,
      zoneLabel: stop.zoneLabel,
      aisle: b.aisle,
      bin: b.bin,
      locationLabel: stop.locationLabel,
      fragile: b.fragile,
      heavy: b.heavy,
      totalQty: b.qtyRequested,
      allocations,
      allocationSummary: allocations.map((a) => `${a.orderLabel} -> ${a.toteLabel} (x${a.qty})`).join(", "),
    };
  });

  return { waveId, strategy: "batch_wave", orderCount: totes.length, uniqueSkuCount: lines.length, totalUnits, totes, lines, createdAtIso };
}

export function createPickSession(params: {
  orderId: string;
  storeSlug: string;
  items: readonly PickLineItemInput[];
  strategy?: PickingStrategy;
  defaultSubstitutionPolicy?: SubstitutionPolicy;
  nowIso?: string;
}): PickSession {
  const orderId = sanitizeText(params.orderId, 64);
  const storeSlug = sanitizeText(params.storeSlug, 64);
  if (!orderId) throw new Error("orderId is required to create a pick session");
  if (!storeSlug) throw new Error("storeSlug is required to create a pick session");

  const strategy = params.strategy && VALID_STRATEGIES.has(params.strategy) ? params.strategy : "single_order";
  const defaultPolicy = normalizePolicy(params.defaultSubstitutionPolicy, "allow_similar");
  const nowIso = normalizeIso(params.nowIso);

  const planned = planPickPath(params.items);
  const seenIds = new Set<string>();
  const items: PickLineItem[] = planned.map((stop, idx) => {
    const raw = stop.item;
    const sku = sanitizeText(raw.sku, 64) || `SKU-${idx + 1}`;
    let id = sanitizeText(raw.id, 64) || sku;
    if (seenIds.has(id)) id = `${id}#${idx + 1}`;
    seenIds.add(id);

    return {
      id,
      sku,
      title: sanitizeText(raw.title, 160) || sku,
      qtyRequested: normalizePositiveInt(raw.qtyRequested, 1),
      qtyPicked: 0,
      unitPriceCents: normalizeNonNegativeInt(raw.unitPriceCents, 0),
      zone: normalizeZone(raw.zone),
      aisle: sanitizeText(raw.aisle, 32) || undefined,
      bin: sanitizeText(raw.bin, 32) || undefined,
      fragile: Boolean(raw.fragile),
      heavy: Boolean(raw.heavy),
      status: "pending",
      substitutionPolicy: normalizePolicy(raw.substitutionPolicy, defaultPolicy),
      substitution: null,
      shortPick: null,
      pickedAtIso: null,
      pickedBy: null,
    };
  });

  return syncSessionStatus({
    schemaVersion: 1,
    orderId,
    storeSlug,
    strategy,
    status: "in_progress",
    items,
    staging: null,
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
  });
}

function findItemIndex(session: PickSession, skuOrId: string): number {
  const needle = sanitizeText(skuOrId, 64);
  const byId = session.items.findIndex((item) => item.id === needle);
  return byId >= 0 ? byId : session.items.findIndex((item) => item.sku.toLowerCase() === needle.toLowerCase());
}

function syncSessionStatus(session: PickSession): PickSession {
  const progress = computePickProgress(session);
  const nextStatus: PickSessionStatus = session.staging ? "staged" : progress.readyToStage ? "ready_to_stage" : "in_progress";
  return nextStatus === session.status ? session : { ...session, status: nextStatus };
}

export function recordItemPick(
  session: PickSession,
  skuOrId: string,
  options?: { qtyPicked?: number; associateName?: string; nowIso?: string },
): PickSession {
  const idx = findItemIndex(session, skuOrId);
  if (idx < 0) throw new Error(`Pick item not found: ${skuOrId}`);
  const current = session.items[idx];
  const nowIso = normalizeIso(options?.nowIso);
  const qty = options?.qtyPicked !== undefined
    ? Math.min(current.qtyRequested, normalizeNonNegativeInt(options.qtyPicked, 0))
    : current.qtyRequested;
  const status: PickItemStatus = qty >= current.qtyRequested ? "picked" : "pending";

  const items = session.items.slice();
  items[idx] = {
    ...current,
    qtyPicked: qty,
    status,
    substitution: null,
    shortPick: null,
    pickedAtIso: qty > 0 ? nowIso : null,
    pickedBy: sanitizeText(options?.associateName, 80) || current.pickedBy,
  };

  return syncSessionStatus({ ...session, items, staging: status === "pending" ? null : session.staging, updatedAtIso: nowIso });
}

export function recordItemSubstitution(
  session: PickSession,
  skuOrId: string,
  params: {
    replacementSku: string;
    replacementTitle: string;
    qtyReplaced?: number;
    priceDeltaCents?: number;
    customerApproved?: boolean;
    overridePolicy?: boolean;
    note?: string;
    associateName?: string;
    nowIso?: string;
  },
): PickSession {
  const idx = findItemIndex(session, skuOrId);
  if (idx < 0) throw new Error(`Pick item not found: ${skuOrId}`);
  const current = session.items[idx];
  if (current.substitutionPolicy === "refund_item" && !params.overridePolicy) {
    throw new Error(`Substitution blocked for ${current.sku}: customer policy is "refund_item". Record a short pick instead.`);
  }

  const replacementSku = sanitizeText(params.replacementSku, 64);
  const replacementTitle = sanitizeText(params.replacementTitle, 160);
  if (!replacementSku || !replacementTitle) throw new Error("replacementSku and replacementTitle are required for substitution");

  const nowIso = normalizeIso(params.nowIso);
  const qtyReplaced = normalizePositiveInt(params.qtyReplaced ?? current.qtyRequested, current.qtyRequested);
  const priceDeltaCents = typeof params.priceDeltaCents === "number" && Number.isFinite(params.priceDeltaCents)
    ? Math.round(params.priceDeltaCents)
    : 0;

  const approvalStatus: SubstitutionApprovalStatus =
    current.substitutionPolicy === "allow_similar"
      ? "auto_approved"
      : params.customerApproved === true
        ? "approved"
        : params.customerApproved === false
          ? "declined"
          : "pending_customer";

  const substitution: SubstitutionRecord = {
    replacementSku, replacementTitle, qtyReplaced, priceDeltaCents, approvalStatus,
    recordedAtIso: nowIso, note: sanitizeText(params.note, 200) || undefined,
  };

  const items = session.items.slice();
  items[idx] = approvalStatus === "declined"
    ? {
        ...current,
        qtyPicked: 0,
        status: "short_picked",
        substitution,
        shortPick: { reason: "out_of_stock", qtyShort: current.qtyRequested, recordedAtIso: nowIso, note: "Customer declined substitution" },
        pickedAtIso: nowIso,
        pickedBy: sanitizeText(params.associateName, 80) || current.pickedBy,
      }
    : {
        ...current,
        qtyPicked: qtyReplaced,
        status: "substituted",
        substitution,
        shortPick: null,
        pickedAtIso: nowIso,
        pickedBy: sanitizeText(params.associateName, 80) || current.pickedBy,
      };

  return syncSessionStatus({
    ...session,
    items,
    staging: approvalStatus === "pending_customer" ? null : session.staging,
    updatedAtIso: nowIso,
  });
}

export function resolveSubstitutionApproval(
  session: PickSession,
  skuOrId: string,
  approved: boolean,
  nowIso?: string,
): PickSession {
  const idx = findItemIndex(session, skuOrId);
  if (idx < 0) throw new Error(`Pick item not found: ${skuOrId}`);
  const current = session.items[idx];
  if (!current.substitution) throw new Error(`Item ${current.sku} does not have a pending substitution`);

  const ts = normalizeIso(nowIso);
  const updatedSub: SubstitutionRecord = { ...current.substitution, approvalStatus: approved ? "approved" : "declined", recordedAtIso: ts };
  const items = session.items.slice();
  items[idx] = approved
    ? { ...current, qtyPicked: current.substitution.qtyReplaced, status: "substituted", substitution: updatedSub, shortPick: null }
    : {
        ...current,
        qtyPicked: 0,
        status: "short_picked",
        substitution: updatedSub,
        shortPick: { reason: "out_of_stock", qtyShort: current.qtyRequested, recordedAtIso: ts, note: "Customer declined substitution" },
      };

  return syncSessionStatus({ ...session, items, updatedAtIso: ts });
}

export function recordItemShortPick(
  session: PickSession,
  skuOrId: string,
  params: { reason: ShortPickReason; qtyShort?: number; qtyPicked?: number; note?: string; associateName?: string; nowIso?: string },
): PickSession {
  const idx = findItemIndex(session, skuOrId);
  if (idx < 0) throw new Error(`Pick item not found: ${skuOrId}`);
  if (!VALID_SHORT_REASONS.has(params.reason)) throw new Error(`Invalid short-pick reason: ${String(params.reason)}`);

  const current = session.items[idx];
  const nowIso = normalizeIso(params.nowIso);
  const qtyPicked = params.qtyPicked !== undefined
    ? Math.min(current.qtyRequested - 1, normalizeNonNegativeInt(params.qtyPicked, 0))
    : 0;
  const maxShort = Math.max(1, current.qtyRequested - qtyPicked);
  const qtyShort = params.qtyShort !== undefined
    ? Math.min(maxShort, normalizePositiveInt(params.qtyShort, maxShort))
    : maxShort;

  const items = session.items.slice();
  items[idx] = {
    ...current,
    qtyPicked,
    status: "short_picked",
    substitution: null,
    shortPick: { reason: params.reason, qtyShort, recordedAtIso: nowIso, note: sanitizeText(params.note, 200) || undefined },
    pickedAtIso: nowIso,
    pickedBy: sanitizeText(params.associateName, 80) || current.pickedBy,
  };

  return syncSessionStatus({ ...session, items, updatedAtIso: nowIso });
}

export function computePickProgress(session: PickSession): PickProgress {
  let pickedLines = 0;
  let substitutedLines = 0;
  let shortPickedLines = 0;
  let pendingLines = 0;
  let awaitingCustomerApprovalLines = 0;
  let totalUnitsRequested = 0;
  let totalUnitsFulfilled = 0;
  let priceDeltaCents = 0;

  for (const item of session.items) {
    totalUnitsRequested += item.qtyRequested;
    if (item.status === "picked") {
      pickedLines += 1;
      totalUnitsFulfilled += item.qtyPicked;
    } else if (item.status === "substituted") {
      substitutedLines += 1;
      if (item.substitution?.approvalStatus === "pending_customer") {
        awaitingCustomerApprovalLines += 1;
      } else {
        totalUnitsFulfilled += item.qtyPicked;
        priceDeltaCents += item.substitution?.priceDeltaCents ?? 0;
      }
    } else if (item.status === "short_picked") {
      shortPickedLines += 1;
      totalUnitsFulfilled += item.qtyPicked;
    } else {
      pendingLines += 1;
    }
  }

  const totalLines = session.items.length;
  const missingCount = pendingLines + awaitingCustomerApprovalLines;
  const resolvedLines = totalLines - missingCount;
  return {
    totalLines, resolvedLines, pendingLines, pickedLines, substitutedLines, shortPickedLines,
    awaitingCustomerApprovalLines, totalUnitsRequested, totalUnitsFulfilled,
    percentComplete: totalLines === 0 ? 0 : Math.round((resolvedLines / totalLines) * 100),
    missingCount, readyToStage: totalLines > 0 && missingCount === 0,
    isStaged: session.staging !== null, priceDeltaCents,
  };
}

function normalizePhoneForSms(rawPhone: string): string {
  if (typeof rawPhone !== "string") return "";
  const trimmed = rawPhone.replace(CONTROL_CHARS_RE, "").trim().slice(0, 40);
  if (!trimmed || stripUnsafeUriSchemes(trimmed) !== trimmed || INVALID_PHONE_CHARS_RE.test(trimmed)) return "";
  const hasPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15 ? (hasPlus ? `+${digits}` : digits) : "";
}

function formatPriceDelta(priceDeltaCents?: number): string {
  if (typeof priceDeltaCents !== "number" || !Number.isFinite(priceDeltaCents) || priceDeltaCents === 0) return "no extra charge";
  return `${priceDeltaCents > 0 ? "+" : "-"}$${(Math.abs(priceDeltaCents) / 100).toFixed(2)}`;
}

export function buildSubstitutionSmsDraft(
  orderId: string,
  originalItem: { title: string; sku?: string },
  replacementItem: { title: string; sku?: string; priceDeltaCents?: number },
  phone: string,
): SubstitutionSmsDraft {
  const safeOrderId = sanitizeText(orderId, 48) || "your order";
  const origTitle = sanitizeText(originalItem.title, 100) || "original item";
  const replTitle = sanitizeText(replacementItem.title, 100) || "replacement item";
  const deltaText = formatPriceDelta(replacementItem.priceDeltaCents);
  const phoneNormalized = normalizePhoneForSms(phone);
  const messageBody = `Order #${safeOrderId}: "${origTitle}" is unavailable. May we substitute "${replTitle}" (${deltaText})? Reply YES to approve or NO to refund.`;
  const isValidPhone = phoneNormalized.length > 0;
  return {
    phoneNormalized,
    smsHref: isValidPhone ? `sms:${phoneNormalized}?body=${encodeURIComponent(messageBody)}` : "",
    messageBody,
    isValidPhone,
  };
}

function sessionStorageKey(storeSlug: string, orderId: string): string {
  return `${STORAGE_PREFIX}:${sanitizeKeySegment(storeSlug)}:${sanitizeKeySegment(orderId)}`;
}

export function assignStagingLocation(
  session: PickSession,
  params: { binCode: string; zone: PickZone; bagCount: number; associateName: string; sealed: boolean; nowIso?: string },
): PickSession {
  const progress = computePickProgress(session);
  if (!progress.readyToStage) {
    throw new Error(`Cannot stage order ${session.orderId}: ${progress.missingCount} item(s) still pending or awaiting customer approval.`);
  }
  const binCode = sanitizeText(params.binCode, 40);
  const associateName = sanitizeText(params.associateName, 80);
  if (!binCode) throw new Error("binCode is required to assign a staging location");
  if (!associateName) throw new Error("associateName is required to assign a staging location");

  const nowIso = normalizeIso(params.nowIso);
  const stagedSession: PickSession = {
    ...session,
    status: "staged",
    staging: { binCode, zone: normalizeZone(params.zone), bagCount: normalizePositiveInt(params.bagCount, 1), associateName, sealed: Boolean(params.sealed), stagedAtIso: nowIso },
    updatedAtIso: nowIso,
  };
  savePickSession(stagedSession);
  return stagedSession;
}

function isValidPickSession(value: unknown): value is PickSession {
  if (!value || typeof value !== "object") return false;
  const rec = value as Record<string, unknown>;
  if (rec.schemaVersion !== 1 || typeof rec.orderId !== "string" || !rec.orderId.trim()) return false;
  if (typeof rec.storeSlug !== "string" || !rec.storeSlug.trim() || !VALID_STRATEGIES.has(rec.strategy as PickingStrategy)) return false;
  if (typeof rec.createdAtIso !== "string" || typeof rec.updatedAtIso !== "string") return false;
  if (!Array.isArray(rec.items)) return false;
  return rec.items.every((item) => {
    if (!item || typeof item !== "object") return false;
    const it = item as Record<string, unknown>;
    return typeof it.id === "string" && typeof it.sku === "string" && typeof it.title === "string" &&
      typeof it.qtyRequested === "number" && Number.isFinite(it.qtyRequested) &&
      VALID_ZONES.has(it.zone as PickZone) && VALID_ITEM_STATUSES.has(it.status as PickItemStatus);
  });
}

export function savePickSession(session: PickSession): boolean {
  return writeStorageJson(sessionStorageKey(session.storeSlug, session.orderId), session);
}

export function loadPickSession(storeSlug: string, orderId: string): PickSession | null {
  return loadStoredRecord(sessionStorageKey(storeSlug, orderId), isValidPickSession);
}

export function listPickSessions(storeSlug: string): PickSession[] {
  return listStoredRecords(`${STORAGE_PREFIX}:${sanitizeKeySegment(storeSlug)}:`, isValidPickSession);
}

export function deletePickSession(storeSlug: string, orderId: string): boolean {
  return deleteStoredRecord(sessionStorageKey(storeSlug, orderId));
}

export const hydratePickSessionsFromServer = createCollectionHydrator(
  "sessions",
  listPickSessions,
  (slug) => listPickingSessionsRemote(slug).then((r) => r?.sessions),
  isValidPickSession,
  savePickSession,
);

export async function syncPickSessionToServer(session: PickSession): Promise<boolean> {
  savePickSession(session);
  if (typeof fetch === "undefined") return false;
  try {
    await updatePickingSessionRemote(session.storeSlug, session.orderId, session).catch(() =>
      createPickingSessionRemote(session.storeSlug, session),
    );
    if (session.status === "staged" && session.staging) {
      await stagePickingSessionRemote(session.storeSlug, session.orderId, session.staging);
    }
    return true;
  } catch {
    return false;
  }
}
