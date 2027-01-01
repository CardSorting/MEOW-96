// [LAYER: UI]
import {
  getSafeBrowserStorage,
  isPlainRecord as isRecord,
  normalizeAlphaKey,
} from "./ops-storage-helpers.ts";
import {
  DEFAULT_LOCAL_PICKUP_CONFIG,
  formatLocalDateKey,
  formatLocalTimeLabel,
  formatPickupCode,
  getBusinessProfileCopy,
  isLocalBusinessProfile,
  loadLocalPickupConfig,
  sanitizeOrderNote,
  type ArrivalCheckinMethod,
  type ArrivalCheckinRecord,
  type AsapPickupEtaResult,
  type LocalBusinessProfile,
  type LocalPickupConfig,
  type PickupSlot,
} from "./local-commerce-ops.ts";
import { parseDateParts } from "./local-pickup-slots.ts";
import {
  createLastMileContract,
  listLastMileContracts,
  loadLastMileContract,
  saveLastMileContract,
  type ContractSubstitutionPreference,
  type FulfillmentChannel,
  type HandoffPreference,
  type LastMileServiceContract,
  type TemperatureClass,
} from "./last-mile-contracts.ts";
import type { PublicLocalCommerceOptions } from "../api/local-commerce.ts";
import type { PublicOrderStatusRecord } from "../types/commerce.ts";

export type PickupTimingMode = "asap" | "scheduled";

export interface ProfileCheckoutCopy {
  profile: LocalBusinessProfile;
  opsLabel: string;
  pacingTitle: string;
  readyActionLabel: string;
  slaLabel: string;
  handoffBadge: string;
  notesLabel: string;
  notesPlaceholder: string;
  notesChips: readonly string[];
  contactCallLabel: string;
  contactTextLabel: string;
  notifyButtonLabel: string;
  preparingLabel: string;
}

const PROFILE_CHECKOUT_EXTRAS: Record<
  LocalBusinessProfile,
  Omit<ProfileCheckoutCopy, "profile" | "opsLabel" | "pacingTitle" | "readyActionLabel" | "slaLabel" | "handoffBadge" | "notesPlaceholder">
> = {
  retail_brick_mortar: {
    notesLabel: "Packing, Gift & Fragile Notes (optional)",
    notesChips: ["Gift wrap", "Fragile items", "No price tags", "Extra bag"],
    contactCallLabel: "Call Store", contactTextLabel: "Text Store",
    notifyButtonLabel: "I'm Here! Notify Store", preparingLabel: "Preparing Order",
  },
  restaurant_kitchen: {
    notesLabel: "Dietary, Allergy & Kitchen Notes (optional)",
    notesChips: ["No utensils", "Extra napkins", "Nut allergy", "Sauce on side"],
    contactCallLabel: "Call Kitchen", contactTextLabel: "Text Kitchen",
    notifyButtonLabel: "I'm Here! Notify Kitchen", preparingLabel: "Preparing in Kitchen",
  },
  grocery_market: {
    notesLabel: "Packing, Cold-Chain & Substitution Notes (optional)",
    notesChips: ["Keep chilled", "Paper bags", "Ripest produce", "No plastic bags"],
    contactCallLabel: "Call Market", contactTextLabel: "Text Market",
    notifyButtonLabel: "I'm Here! Notify Market", preparingLabel: "Packing Order",
  },
  service_studio: {
    notesLabel: "Front Desk & Special Handling Notes (optional)",
    notesChips: ["Call when ready", "Fragile handling", "Hold at front desk", "Keep flat"],
    contactCallLabel: "Call Front Desk", contactTextLabel: "Text Front Desk",
    notifyButtonLabel: "I'm Here! Notify Front Desk", preparingLabel: "Preparing at Front Desk",
  },
};

export function getProfileCheckoutCopy(profile?: LocalBusinessProfile | string | null): ProfileCheckoutCopy {
  const base = getBusinessProfileCopy(profile);
  return {
    profile: base.profile, opsLabel: base.opsLabel, pacingTitle: base.pacingTitle,
    readyActionLabel: base.readyActionLabel, slaLabel: base.slaLabel,
    handoffBadge: base.handoffBadge, notesPlaceholder: base.notesPlaceholder,
    ...PROFILE_CHECKOUT_EXTRAS[base.profile],
  };
}

export function formatHandoffPreferenceLabel(pref: HandoffPreference | undefined): string {
  const labels: Record<HandoffPreference, string> = {
    curbside_trunk_drop: "Curbside Trunk Drop",
    proxy_pickup: "Proxy Pickup",
    leave_at_door_photo: "Leave at Door (Photo Proof)",
    pin_verified_handoff: "PIN-Verified Handoff",
    meet_at_door: "Meet at Door",
  };
  return pref ? labels[pref] : "Counter Pickup";
}

export function formatSubstitutionPreferenceLabel(pref: ContractSubstitutionPreference | undefined): string {
  if (pref === "contact_customer") return "Text me before substituting";
  if (pref === "refund_item") return "Refund unavailable items";
  return "Allow similar replacement";
}

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatShortCalendarDate(dateKey: string): string {
  const parts = parseDateParts(dateKey);
  if (!parts) return sanitizeOrderNote(dateKey, 20);
  const monthLabel = MONTH_SHORT[parts.month - 1] ?? String(parts.month);
  return `${monthLabel} ${parts.day}`;
}

export interface LocalOrderPickupMetadata {
  orderId: string;
  slug: string;
  deliveryMethod: "local_pickup" | "local_delivery_self" | "local_courier_uber";
  timingMode: PickupTimingMode;
  scheduledSlotIso: string | null;
  scheduledSlotLabel: string | null;
  scheduledDateKey: string | null;
  asapEtaMinutes: number | null;
  asapReadyAtIso: string | null;
  handoffMethod: ArrivalCheckinMethod;
  vehicleNote: string;
  spotNumber: string;
  dietaryNotes: string;
  gateInstructions: string;
  pickupAddress: string;
  pickupLabel: string;
  parkingInstructions: string;
  contactPhone: string;
  contactSmsEnabled: boolean;
  customerName: string;
  savedAtIso: string;
  contractId?: string | null;
  handoffPreference?: HandoffPreference;
  substitutionPreference?: ContractSubstitutionPreference;
  proxyRecipientName?: string;
  proxyRecipientRelationship?: string;
  safeDropConsentGranted?: boolean;
  safeDropLocation?: string;
  businessProfile?: LocalBusinessProfile;
}

type PickupMilestoneState = "completed" | "current" | "upcoming" | "failed";

interface PickupMilestone {
  key: string;
  label: string;
  detail?: string;
  state: PickupMilestoneState;
}

const ORDER_META_PREFIX = "galxai_local_order_meta_v1";
const SLOT_COUNTS_PREFIX = "galxai_local_slot_counts_v1";
const MAX_SLOT_COUNT_KEYS = 250;

function normalizeKeyPart(raw: string): string {
  return normalizeAlphaKey(raw, 96, sanitizeOrderNote);
}

function getSafeStorage(): Storage | null {
  return getSafeBrowserStorage("localStorage");
}

function orderMetaStorageKey(slug: string, orderId: string): string {
  return `${ORDER_META_PREFIX}:${normalizeKeyPart(slug)}:${normalizeKeyPart(orderId)}`;
}

function slotCountsStorageKey(slug: string): string {
  return `${SLOT_COUNTS_PREFIX}:${normalizeKeyPart(slug)}`;
}

export function resolveEffectivePickupConfig(
  slug: string,
  localOptions: PublicLocalCommerceOptions | null | undefined,
): LocalPickupConfig {
  const localCfg = loadLocalPickupConfig(slug);
  const fallbackAddressParts = [
    localOptions?.pickup_label,
    localOptions?.pickup_city,
    localOptions?.pickup_state,
    localOptions?.pickup_zip,
  ]
    .map((part) => (typeof part === "string" ? part.trim() : ""))
    .filter(Boolean);
  const fallbackAddress = sanitizeOrderNote(fallbackAddressParts.join(", "), 240);

  const serverPrep =
    typeof localOptions?.pickup_prep_minutes === "number" &&
    Number.isFinite(localOptions.pickup_prep_minutes) &&
    localOptions.pickup_prep_minutes >= 0
      ? Math.round(localOptions.pickup_prep_minutes)
      : null;

  const basePrepMinutes =
    localCfg.basePrepMinutes !== DEFAULT_LOCAL_PICKUP_CONFIG.basePrepMinutes
      ? localCfg.basePrepMinutes
      : (serverPrep ?? localCfg.basePrepMinutes);

  const enabled =
    localOptions && localOptions.pickup_enabled === false ? false : localCfg.enabled;

  return {
    ...localCfg,
    enabled,
    basePrepMinutes,
    pickupAddress: localCfg.pickupAddress || fallbackAddress,
    parkingInstructions:
      localCfg.parkingInstructions ||
      sanitizeOrderNote(localOptions?.pickup_instructions ?? "", 280),
  };
}

export function getOffsetDateKey(offsetDays: number, now?: Date): string {
  const base = now ? new Date(now.getTime()) : new Date();
  const shifted = new Date(
    base.getFullYear(),
    base.getMonth(),
    base.getDate() + Math.trunc(offsetDays),
    12,
    0,
    0,
    0,
  );
  return formatLocalDateKey(shifted);
}

export function formatSafeTimeFromIso(iso: string | null | undefined): string | null {
  if (typeof iso !== "string" || !iso.trim()) return null;
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return null;
  return formatLocalTimeLabel(new Date(ts));
}

export function formatScheduledDateTag(dateKey: string | null | undefined, now?: Date): string {
  const clean = sanitizeOrderNote(dateKey, 20);
  if (!clean) return "";
  if (clean === getOffsetDateKey(0, now)) return "Today";
  if (clean === getOffsetDateKey(1, now)) return "Tomorrow";
  return clean;
}

export function loadScheduledSlotCounts(slug: string): Record<string, number> {
  const ls = getSafeStorage();
  if (!ls) return {};
  try {
    const raw = ls.getItem(slotCountsStorageKey(slug));
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "number" && Number.isFinite(v) && v > 0) {
        out[k] = Math.floor(v);
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function incrementScheduledSlotCount(
  slug: string,
  slotIso: string,
  weight = 1,
): Record<string, number> {
  const cleanIso = sanitizeOrderNote(slotIso, 64);
  const current = loadScheduledSlotCounts(slug);
  if (!cleanIso || Number.isNaN(Date.parse(cleanIso))) return current;
  const step = typeof weight === "number" && Number.isFinite(weight) && weight >= 1 ? Math.floor(weight) : 1;
  const normalizedIso = new Date(Date.parse(cleanIso)).toISOString();
  const next: Record<string, number> = {
    ...current,
    [normalizedIso]: (current[normalizedIso] ?? 0) + step,
  };
  const keys = Object.keys(next);
  if (keys.length > MAX_SLOT_COUNT_KEYS) {
    keys.sort((a, b) => Date.parse(b) - Date.parse(a));
    for (const staleKey of keys.slice(MAX_SLOT_COUNT_KEYS)) {
      delete next[staleKey];
    }
  }
  const ls = getSafeStorage();
  if (ls) {
    try {
      ls.setItem(slotCountsStorageKey(slug), JSON.stringify(next));
    } catch {
      // ignore storage write failures
    }
  }
  return next;
}

export function saveOrderPickupMetadata(
  slug: string,
  orderId: string,
  input: Omit<LocalOrderPickupMetadata, "orderId" | "slug" | "savedAtIso">,
  now?: Date | string,
): LocalOrderPickupMetadata {
  const cleanOrderId = sanitizeOrderNote(orderId, 96);
  const savedAt =
    now instanceof Date && !Number.isNaN(now.getTime())
      ? now.toISOString()
      : typeof now === "string" && !Number.isNaN(Date.parse(now))
        ? new Date(Date.parse(now)).toISOString()
        : new Date().toISOString();

  const record: LocalOrderPickupMetadata = {
    orderId: cleanOrderId,
    slug: normalizeKeyPart(slug),
    deliveryMethod: input.deliveryMethod,
    timingMode: input.timingMode === "scheduled" ? "scheduled" : "asap",
    scheduledSlotIso:
      input.scheduledSlotIso && !Number.isNaN(Date.parse(input.scheduledSlotIso))
        ? new Date(Date.parse(input.scheduledSlotIso)).toISOString()
        : null,
    scheduledSlotLabel: input.scheduledSlotLabel
      ? sanitizeOrderNote(input.scheduledSlotLabel, 80)
      : null,
    scheduledDateKey: input.scheduledDateKey
      ? sanitizeOrderNote(input.scheduledDateKey, 20)
      : null,
    asapEtaMinutes:
      typeof input.asapEtaMinutes === "number" && Number.isFinite(input.asapEtaMinutes)
        ? Math.max(0, Math.round(input.asapEtaMinutes))
        : null,
    asapReadyAtIso:
      input.asapReadyAtIso && !Number.isNaN(Date.parse(input.asapReadyAtIso))
        ? new Date(Date.parse(input.asapReadyAtIso)).toISOString()
        : null,
    handoffMethod: input.handoffMethod === "curbside" ? "curbside" : "counter",
    vehicleNote: sanitizeOrderNote(input.vehicleNote, 140),
    spotNumber: sanitizeOrderNote(input.spotNumber, 24),
    dietaryNotes: sanitizeOrderNote(input.dietaryNotes, 280),
    gateInstructions: sanitizeOrderNote(input.gateInstructions, 240),
    pickupAddress: sanitizeOrderNote(input.pickupAddress, 240),
    pickupLabel: sanitizeOrderNote(input.pickupLabel, 120),
    parkingInstructions: sanitizeOrderNote(input.parkingInstructions, 280),
    contactPhone: sanitizeOrderNote(input.contactPhone, 32),
    contactSmsEnabled: Boolean(input.contactSmsEnabled),
    customerName: sanitizeOrderNote(input.customerName, 80),
    savedAtIso: savedAt,
    contractId: input.contractId ? sanitizeOrderNote(input.contractId, 80) : null,
    handoffPreference: input.handoffPreference,
    substitutionPreference: input.substitutionPreference,
    proxyRecipientName: sanitizeOrderNote(input.proxyRecipientName ?? "", 100),
    proxyRecipientRelationship: sanitizeOrderNote(input.proxyRecipientRelationship ?? "", 60),
    safeDropConsentGranted: Boolean(input.safeDropConsentGranted),
    safeDropLocation: sanitizeOrderNote(input.safeDropLocation ?? "", 120),
    businessProfile: isLocalBusinessProfile(input.businessProfile) ? input.businessProfile : undefined,
  };

  const ls = getSafeStorage();
  if (ls && cleanOrderId) {
    try {
      ls.setItem(orderMetaStorageKey(slug, cleanOrderId), JSON.stringify(record));
    } catch {
      // ignore storage errors
    }
  }
  return record;
}

export function loadOrderPickupMetadata(
  slug: string,
  orderId: string,
): LocalOrderPickupMetadata | null {
  const cleanOrderId = sanitizeOrderNote(orderId, 96);
  if (!cleanOrderId) return null;
  const ls = getSafeStorage();
  if (!ls) return null;
  try {
    const raw = ls.getItem(orderMetaStorageKey(slug, cleanOrderId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return null;
    const deliveryMethod =
      parsed.deliveryMethod === "local_delivery_self" ||
      parsed.deliveryMethod === "local_courier_uber"
        ? parsed.deliveryMethod
        : "local_pickup";
    return {
      orderId: sanitizeOrderNote(typeof parsed.orderId === "string" ? parsed.orderId : cleanOrderId, 96),
      slug: normalizeKeyPart(typeof parsed.slug === "string" ? parsed.slug : slug),
      deliveryMethod,
      timingMode: parsed.timingMode === "scheduled" ? "scheduled" : "asap",
      scheduledSlotIso:
        typeof parsed.scheduledSlotIso === "string" && !Number.isNaN(Date.parse(parsed.scheduledSlotIso))
          ? parsed.scheduledSlotIso
          : null,
      scheduledSlotLabel:
        typeof parsed.scheduledSlotLabel === "string" && parsed.scheduledSlotLabel.trim()
          ? sanitizeOrderNote(parsed.scheduledSlotLabel, 80)
          : null,
      scheduledDateKey:
        typeof parsed.scheduledDateKey === "string" && parsed.scheduledDateKey.trim()
          ? sanitizeOrderNote(parsed.scheduledDateKey, 20)
          : null,
      asapEtaMinutes:
        typeof parsed.asapEtaMinutes === "number" && Number.isFinite(parsed.asapEtaMinutes)
          ? Math.max(0, Math.round(parsed.asapEtaMinutes))
          : null,
      asapReadyAtIso:
        typeof parsed.asapReadyAtIso === "string" && !Number.isNaN(Date.parse(parsed.asapReadyAtIso))
          ? parsed.asapReadyAtIso
          : null,
      handoffMethod: parsed.handoffMethod === "curbside" ? "curbside" : "counter",
      vehicleNote: sanitizeOrderNote(typeof parsed.vehicleNote === "string" ? parsed.vehicleNote : "", 140),
      spotNumber: sanitizeOrderNote(typeof parsed.spotNumber === "string" ? parsed.spotNumber : "", 24),
      dietaryNotes: sanitizeOrderNote(typeof parsed.dietaryNotes === "string" ? parsed.dietaryNotes : "", 280),
      gateInstructions: sanitizeOrderNote(typeof parsed.gateInstructions === "string" ? parsed.gateInstructions : "", 240),
      pickupAddress: sanitizeOrderNote(typeof parsed.pickupAddress === "string" ? parsed.pickupAddress : "", 240),
      pickupLabel: sanitizeOrderNote(typeof parsed.pickupLabel === "string" ? parsed.pickupLabel : "", 120),
      parkingInstructions: sanitizeOrderNote(typeof parsed.parkingInstructions === "string" ? parsed.parkingInstructions : "", 280),
      contactPhone: sanitizeOrderNote(typeof parsed.contactPhone === "string" ? parsed.contactPhone : "", 32),
      contactSmsEnabled: typeof parsed.contactSmsEnabled === "boolean" ? parsed.contactSmsEnabled : true,
      customerName: sanitizeOrderNote(typeof parsed.customerName === "string" ? parsed.customerName : "", 80),
      savedAtIso: typeof parsed.savedAtIso === "string" && !Number.isNaN(Date.parse(parsed.savedAtIso)) ? parsed.savedAtIso : "",
      contractId: typeof parsed.contractId === "string" && parsed.contractId.trim() ? sanitizeOrderNote(parsed.contractId, 80) : null,
      handoffPreference:
        parsed.handoffPreference === "meet_at_door" || parsed.handoffPreference === "leave_at_door_photo" ||
        parsed.handoffPreference === "curbside_trunk_drop" || parsed.handoffPreference === "pin_verified_handoff" ||
        parsed.handoffPreference === "proxy_pickup" ? parsed.handoffPreference : undefined,
      substitutionPreference:
        parsed.substitutionPreference === "allow_similar" || parsed.substitutionPreference === "contact_customer" ||
        parsed.substitutionPreference === "refund_item" ? parsed.substitutionPreference : undefined,
      proxyRecipientName: sanitizeOrderNote(typeof parsed.proxyRecipientName === "string" ? parsed.proxyRecipientName : "", 100),
      proxyRecipientRelationship: sanitizeOrderNote(typeof parsed.proxyRecipientRelationship === "string" ? parsed.proxyRecipientRelationship : "", 60),
      safeDropConsentGranted: Boolean(parsed.safeDropConsentGranted),
      safeDropLocation: sanitizeOrderNote(typeof parsed.safeDropLocation === "string" ? parsed.safeDropLocation : "", 120),
      businessProfile: isLocalBusinessProfile(parsed.businessProfile) ? parsed.businessProfile : undefined,
    };
  } catch {
    return null;
  }
}

export function composeCheckoutOrderInstructions(params: {
  shippingId: string;
  timingMode: PickupTimingMode;
  scheduledSlotLabel?: string | null;
  scheduledDateLabel?: string | null;
  asapEtaMinutes?: number | null;
  handoffMethod: ArrivalCheckinMethod;
  handoffPreference?: HandoffPreference;
  proxyRecipientName?: string;
  safeDropConsentGranted?: boolean;
  safeDropLocation?: string;
  substitutionPreference?: ContractSubstitutionPreference;
  vehicleNote?: string;
  spotNumber?: string;
  dietaryNotes?: string;
  gateInstructions?: string;
  deliveryInstructions?: string;
}): string {
  const parts: string[] = [];
  const cleanDietary = sanitizeOrderNote(params.dietaryNotes, 240);
  const cleanGate = sanitizeOrderNote(params.gateInstructions, 200);
  const cleanLegacy = sanitizeOrderNote(params.deliveryInstructions, 200);
  const cleanProxy = sanitizeOrderNote(params.proxyRecipientName, 100);
  const cleanSafeDrop = sanitizeOrderNote(params.safeDropLocation, 120);

  if (params.shippingId === "local_pickup") {
    if (params.timingMode === "scheduled" && params.scheduledSlotLabel) {
      const dayPrefix = params.scheduledDateLabel ? `${params.scheduledDateLabel} ` : "";
      parts.push(`Pickup: Scheduled ${dayPrefix}${sanitizeOrderNote(params.scheduledSlotLabel, 60)}`);
    } else if (typeof params.asapEtaMinutes === "number" && Number.isFinite(params.asapEtaMinutes)) {
      parts.push(`Pickup: ASAP (~${Math.max(0, Math.round(params.asapEtaMinutes))} min)`);
    } else {
      parts.push("Pickup: ASAP");
    }

    if (params.handoffPreference === "proxy_pickup" && cleanProxy) {
      parts.push(`Proxy pickup (${cleanProxy})`);
    } else if (params.handoffMethod === "curbside" || params.handoffPreference === "curbside_trunk_drop") {
      const vehicle = sanitizeOrderNote(params.vehicleNote, 100);
      const spot = sanitizeOrderNote(params.spotNumber, 24);
      const carBits = [vehicle, spot ? `Spot ${spot}` : ""].filter(Boolean).join(", ");
      parts.push(carBits ? `Curbside (${carBits})` : "Curbside");
    } else {
      parts.push("Counter pickup");
    }
  } else if (
    params.shippingId === "local_delivery_self" ||
    params.shippingId === "local_courier_uber"
  ) {
    if (params.handoffPreference === "leave_at_door_photo" && params.safeDropConsentGranted) {
      parts.push(cleanSafeDrop ? `Leave at door (photo): ${cleanSafeDrop}` : "Leave at door (photo proof)");
    } else if (params.handoffPreference === "pin_verified_handoff") {
      parts.push("PIN-verified handoff");
    }
    if (cleanGate) parts.push(`Drop-off: ${cleanGate}`);
  }

  if (params.substitutionPreference && params.substitutionPreference !== "allow_similar") {
    parts.push(`Subs: ${formatSubstitutionPreferenceLabel(params.substitutionPreference)}`);
  }
  if (cleanDietary) parts.push(`Notes: ${cleanDietary}`);
  if (cleanLegacy && cleanLegacy !== cleanGate && cleanLegacy !== cleanDietary) {
    parts.push(cleanLegacy);
  }

  return sanitizeOrderNote(parts.join(" | "), 480);
}

export function buildPickupSmsTemplate(
  orderId: string,
  handoffMethod: ArrivalCheckinMethod,
  vehicleNote?: string,
  spotNumber?: string,
): string {
  const code = formatPickupCode(orderId);
  const car = sanitizeOrderNote(vehicleNote, 80);
  const spot = sanitizeOrderNote(spotNumber, 20);
  if (handoffMethod === "curbside") {
    const details = [car, spot ? `spot ${spot}` : ""].filter(Boolean).join(", ");
    return sanitizeOrderNote(
      details
        ? `Hi! I'm here for curbside pickup order ${code} (${details}).`
        : `Hi! I'm here for curbside pickup order ${code}.`,
      240,
    );
  }
  return sanitizeOrderNote(`Hi! Checking on pickup order ${code}.`, 240);
}

export function buildPickupMilestones(
  order: Pick<
    PublicOrderStatusRecord,
    "order_id" | "status" | "fulfillment_status" | "payment_status" | "shipments"
  >,
  meta?: LocalOrderPickupMetadata | null,
  checkin?: ArrivalCheckinRecord | null,
  businessProfile?: LocalBusinessProfile,
): PickupMilestone[] {
  const effectiveProfile = businessProfile ?? meta?.businessProfile;
  const profileCopy = effectiveProfile ? getProfileCheckoutCopy(effectiveProfile) : null;
  const st = (order.status || "").toLowerCase();
  const ff = (order.fulfillment_status || "").toLowerCase();
  const pay = (order.payment_status || "").toLowerCase();
  const shipStatuses = (order.shipments ?? []).map((s) => (s.status || "").toLowerCase());

  const isCancelled =
    st === "cancelled" || st === "canceled" || st === "refunded" || st === "failed" || pay === "failed" || pay === "voided";
  const isPickedUp =
    Boolean(checkin?.handedOffAtIso) ||
    st === "delivered" || st === "fulfilled" || st === "picked_up" || st === "completed" ||
    ff === "fulfilled" || ff === "picked_up" || ff === "delivered" ||
    shipStatuses.some((s) => s === "delivered" || s === "picked_up");
  const isReady =
    isPickedUp ||
    st === "ready" || st === "ready_for_pickup" || st === "shipped" ||
    ff === "ready" || ff === "ready_for_pickup" ||
    shipStatuses.some((s) => s === "ready" || s === "ready_for_pickup" || s === "shipped");
  const isPreparing =
    isReady ||
    st === "preparing" || st === "confirmed" || st === "processing" ||
    ff === "preparing" || ff === "in_progress" || pay === "captured";

  const pickupCode = formatPickupCode(order.order_id);
  const scheduledDayTag = formatScheduledDateTag(meta?.scheduledDateKey);
  const timingDetail =
    meta?.timingMode === "scheduled" && meta.scheduledSlotLabel
      ? `Target ${scheduledDayTag ? `${scheduledDayTag} ` : ""}${meta.scheduledSlotLabel}`
      : typeof meta?.asapEtaMinutes === "number"
        ? `Est. ~${meta.asapEtaMinutes} min`
        : profileCopy
          ? `${profileCopy.opsLabel} preparing your items`
          : "Kitchen preparing your items";

  const checkedInTime = formatSafeTimeFromIso(checkin?.checkedInAtIso);
  const handedOffTime = formatSafeTimeFromIso(checkin?.handedOffAtIso);
  const readyDetail = checkedInTime ? `Checked in at ${checkedInTime}` : `Pickup code ${pickupCode}`;
  const pickedUpDetail = handedOffTime
    ? `Handed off at ${handedOffTime}`
    : meta?.handoffPreference === "proxy_pickup" && meta.proxyRecipientName
      ? `Proxy handoff (${meta.proxyRecipientName})`
      : meta?.handoffMethod === "curbside"
        ? "Curbside handoff"
        : "Counter handoff";

  return [
    { key: "received", label: "Order Received", detail: `Code ${pickupCode}`, state: "completed" },
    {
      key: "preparing",
      label: profileCopy ? profileCopy.preparingLabel : "Preparing in Kitchen",
      detail: isCancelled ? "Order cancelled" : timingDetail,
      state: isCancelled ? "failed" : isReady ? "completed" : isPreparing ? "current" : "upcoming",
    },
    {
      key: "ready",
      label: profileCopy ? profileCopy.readyActionLabel : "Ready for Pickup",
      detail: readyDetail,
      state: isCancelled ? "upcoming" : isPickedUp ? "completed" : isReady ? "current" : "upcoming",
    },
    {
      key: "picked_up",
      label: "Picked Up",
      detail: pickedUpDetail,
      state: isCancelled ? "upcoming" : isPickedUp ? "completed" : "upcoming",
    },
  ];
}

function resolveTemperatureClass(profile: LocalBusinessProfile): TemperatureClass {
  if (profile === "restaurant_kitchen") return "hot";
  if (profile === "grocery_market") return "chilled";
  return "ambient";
}

export function createAndSaveConsumerContract(params: {
  slug: string;
  orderId: string;
  shippingId: "local_pickup" | "local_delivery_self" | "local_courier_uber";
  pickupConfig: LocalPickupConfig;
  timingMode: PickupTimingMode;
  selectedSlot?: PickupSlot | null;
  asapEta?: AsapPickupEtaResult | null;
  handoffPreference: HandoffPreference;
  substitutionPreference: ContractSubstitutionPreference;
  proxyRecipientName?: string;
  proxyRecipientRelationship?: string;
  safeDropConsentGranted?: boolean;
  safeDropLocation?: string;
  dietaryNotes?: string;
  deliveryEtaMinutes?: number | null;
  customerName?: string;
  now?: Date | string;
}): LastMileServiceContract | null {
  const nowDate =
    params.now instanceof Date && !Number.isNaN(params.now.getTime())
      ? params.now
      : typeof params.now === "string" && !Number.isNaN(Date.parse(params.now))
        ? new Date(Date.parse(params.now))
        : new Date();
  const nowMs = nowDate.getTime();
  const channel: FulfillmentChannel =
    params.shippingId === "local_delivery_self"
      ? "merchant_fleet"
      : params.shippingId === "local_courier_uber"
        ? "uber_direct"
        : params.handoffPreference === "curbside_trunk_drop"
          ? "curbside_pickup"
          : "customer_pickup";

  const startMs =
    params.shippingId === "local_pickup" && params.timingMode === "scheduled" && params.selectedSlot?.slotIso
      ? Date.parse(params.selectedSlot.slotIso)
      : params.shippingId === "local_pickup" && params.asapEta?.readyAtIso
        ? Date.parse(params.asapEta.readyAtIso)
        : nowMs + Math.max(10, params.pickupConfig.basePrepMinutes) * 60_000;
  const safeStartMs = Number.isFinite(startMs) ? startMs : nowMs + 15 * 60_000;
  const endMs = safeStartMs + Math.max(15, params.pickupConfig.slotIntervalMinutes) * 60_000;
  const deliveryEtaMs =
    params.shippingId === "local_pickup"
      ? endMs
      : Math.max(endMs, nowMs + Math.max(30, params.deliveryEtaMinutes ?? 90) * 60_000);

  const isFragile = /fragile|glass|cake|floral/i.test(params.dietaryNotes ?? "");
  try {
    const contract = createLastMileContract({
      orderId: params.orderId,
      storeSlug: params.slug,
      fulfillmentChannel: channel,
      sla: {
        pickupWindowStartIso: new Date(safeStartMs).toISOString(),
        pickupWindowEndIso: new Date(endMs).toISOString(),
        deliveryPromiseByIso: new Date(deliveryEtaMs).toISOString(),
        maxHoldMinutes: Math.max(5, params.pickupConfig.holdWindowMinutes),
        temperatureClass: resolveTemperatureClass(params.pickupConfig.businessProfile),
        fragilityClass: isFragile ? "fragile" : "standard",
      },
      consumerTerms: {
        handoffPreference: params.handoffPreference,
        substitutionPreference: params.substitutionPreference,
        safeDropConsent:
          params.handoffPreference === "leave_at_door_photo"
            ? {
                granted: Boolean(params.safeDropConsentGranted),
                consentedAtIso: params.safeDropConsentGranted ? nowDate.toISOString() : undefined,
                safeDropLocation: sanitizeOrderNote(params.safeDropLocation ?? "", 120) || undefined,
              }
            : undefined,
        proxyRecipient:
          params.handoffPreference === "proxy_pickup" && params.proxyRecipientName?.trim()
            ? {
                name: sanitizeOrderNote(params.proxyRecipientName, 100),
                relationship: sanitizeOrderNote(params.proxyRecipientRelationship ?? "", 60) || undefined,
              }
            : undefined,
      },
      createdBy: sanitizeOrderNote(params.customerName ?? "", 80) || "checkout",
      nowIso: nowDate.toISOString(),
    });
    saveLastMileContract(contract);
    return contract;
  } catch {
    return null;
  }
}

export function findOrderContract(
  slug: string,
  orderId: string,
  contractId?: string | null,
): LastMileServiceContract | null {
  const cleanOrderId = sanitizeOrderNote(orderId, 96);
  if (!cleanOrderId) return null;
  if (contractId) {
    const byId = loadLastMileContract(slug, contractId);
    if (byId) return byId;
  }
  const cleanSlugSeg = sanitizeOrderNote(slug, 80).replace(/[^a-zA-Z0-9._-]/g, "_") || "default";
  const cleanOrderSeg = sanitizeOrderNote(cleanOrderId, 80).replace(/[^a-zA-Z0-9._-]/g, "_") || "default";
  const direct = loadLastMileContract(slug, `lmc_${cleanSlugSeg}_${cleanOrderSeg}`);
  if (direct) return direct;
  return listLastMileContracts(slug).find((c) => c.orderId === cleanOrderId) ?? null;
}
