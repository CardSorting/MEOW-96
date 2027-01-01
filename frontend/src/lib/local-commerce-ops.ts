// [LAYER: UI]
import {
  clampInt,
  getSafeBrowserStorage,
  isPlainRecord as isRecord,
  normalizeAlphaKey,
  writeStorageJson,
} from "./ops-storage-helpers.ts";
import {
  COMMON_STORE_TIMEZONES,
  computeAsapPickupEtaFromSchedule,
  DEFAULT_OPERATING_HOURS,
  detectBrowserTimeZone,
  formatLocalDateKey,
  formatLocalTimeLabel,
  generatePickupSlotsFromSchedule,
  getAvailablePickupDatesFromSchedule,
  isValidIanaTimeZone,
  normalizeDateOverrides,
  normalizeOperatingHours,
  normalizeStoreTimezone,
  resolveSlotDate,
  type AsapPickupEtaResult,
  type AvailablePickupDatesResult,
  type DateHoursOverrides,
  type GeneratePickupSlotsOptions,
  type PickupSlot,
  type SlotScheduleConfig,
} from "./local-pickup-slots.ts";

export {
  COMMON_STORE_TIMEZONES,
  DEFAULT_OPERATING_HOURS,
  detectBrowserTimeZone,
  formatLocalDateKey,
  formatLocalTimeLabel,
  isValidIanaTimeZone,
  type AsapPickupEtaResult,
  type AvailablePickupDatesResult,
  type DateHoursOverrides,
  type PickupSlot,
};

export type LocalBusinessProfile =
  | "retail_brick_mortar"
  | "restaurant_kitchen"
  | "grocery_market"
  | "service_studio";

export const LOCAL_BUSINESS_PROFILES: readonly LocalBusinessProfile[] = [
  "retail_brick_mortar",
  "restaurant_kitchen",
  "grocery_market",
  "service_studio",
] as const;

export interface BusinessProfileCopy {
  profile: LocalBusinessProfile;
  label: string;
  shortLabel: string;
  description: string;
  opsLabel: string;
  pacingTitle: string;
  readyActionLabel: string;
  notesPlaceholder: string;
  slaLabel: string;
  handoffBadge: string;
  defaultBasePrepMinutes: number;
  defaultHoldWindowMinutes: number;
  defaultMaxAdvanceDays: number;
}

export const BUSINESS_PROFILE_COPY: Record<LocalBusinessProfile, BusinessProfileCopy> = {
  retail_brick_mortar: {
    profile: "retail_brick_mortar",
    label: "Brick & Mortar Retail",
    shortLabel: "Retail",
    description: "Boutiques, hardware, books, gifts, and local shops.",
    opsLabel: "Order Queue",
    pacingTitle: "Order Queue Pacing",
    readyActionLabel: "Ready for Pickup",
    notesPlaceholder: "Gift wrap, fragile items, or pickup notes",
    slaLabel: "Hold Window",
    handoffBadge: "Curbside / Counter Pickup",
    defaultBasePrepMinutes: 30,
    defaultHoldWindowMinutes: 2880,
    defaultMaxAdvanceDays: 7,
  },
  restaurant_kitchen: {
    profile: "restaurant_kitchen",
    label: "Restaurant / Kitchen",
    shortLabel: "Kitchen",
    description: "Cafes, bakeries, takeout kitchens, and food counters.",
    opsLabel: "Kitchen",
    pacingTitle: "Kitchen Pacing",
    readyActionLabel: "Order Up / Ready",
    notesPlaceholder: "Allergies, no utensils, extra sauce",
    slaLabel: "Hot/Cold Freshness SLA",
    handoffBadge: "Curbside / Counter Pickup",
    defaultBasePrepMinutes: 15,
    defaultHoldWindowMinutes: 45,
    defaultMaxAdvanceDays: 7,
  },
  grocery_market: {
    profile: "grocery_market",
    label: "Grocery / Market",
    shortLabel: "Market",
    description: "Corner markets, farm stands, florists, and specialty grocers.",
    opsLabel: "Packing Floor",
    pacingTitle: "Packing Floor Pacing",
    readyActionLabel: "Packed & Staged",
    notesPlaceholder: "Substitution preferences, cold-pack, or bag notes",
    slaLabel: "Cold-Chain Hold Window",
    handoffBadge: "Curbside / Counter Pickup",
    defaultBasePrepMinutes: 25,
    defaultHoldWindowMinutes: 180,
    defaultMaxAdvanceDays: 7,
  },
  service_studio: {
    profile: "service_studio",
    label: "Service / Studio",
    shortLabel: "Studio",
    description: "Print shops, dry cleaners, repair benches, and local studios.",
    opsLabel: "Front Desk",
    pacingTitle: "Front Desk Pacing",
    readyActionLabel: "Ready at Front Desk",
    notesPlaceholder: "Pickup person name, special handling, or desk notes",
    slaLabel: "Front Desk Hold Window",
    handoffBadge: "Curbside / Counter Pickup",
    defaultBasePrepMinutes: 30,
    defaultHoldWindowMinutes: 4320,
    defaultMaxAdvanceDays: 14,
  },
};

export function isLocalBusinessProfile(value: unknown): value is LocalBusinessProfile {
  return (
    value === "retail_brick_mortar" ||
    value === "restaurant_kitchen" ||
    value === "grocery_market" ||
    value === "service_studio"
  );
}

export function getBusinessProfileCopy(profile?: LocalBusinessProfile | string | null): BusinessProfileCopy {
  return isLocalBusinessProfile(profile) ? BUSINESS_PROFILE_COPY[profile] : BUSINESS_PROFILE_COPY.retail_brick_mortar;
}

export type KitchenPacingMode = "normal" | "busy" | "rush" | "paused";

interface KitchenPacingPreset {
  mode: KitchenPacingMode;
  label: string;
  shortLabel: string;
  extraMinutes: number;
  description: string;
  tone: "success" | "warning" | "danger";
}

export const KITCHEN_PACING_PRESETS: readonly KitchenPacingPreset[] = [
  { mode: "normal", label: "Normal", shortLabel: "Normal", extraMinutes: 0, description: "Standard prep time for steady order volume.", tone: "success" },
  { mode: "busy", label: "Busy (+15m)", shortLabel: "+15m Busy", extraMinutes: 15, description: "Adds 15 minutes to pickup ETAs during busy waves.", tone: "warning" },
  { mode: "rush", label: "Rush (+30m)", shortLabel: "+30m Rush", extraMinutes: 30, description: "Adds 30 minutes to pickup ETAs during peak demand.", tone: "warning" },
  { mode: "paused", label: "Pause ASAP", shortLabel: "Paused", extraMinutes: 0, description: "Stops ASAP pickup orders while your team catches up.", tone: "danger" },
] as const;

export interface KitchenPacingState {
  mode: KitchenPacingMode;
  extraMinutes: number;
  allowScheduledWhilePaused: boolean;
  pausedReason: string;
  updatedAtIso: string;
}

export interface LocalPickupConfig extends SlotScheduleConfig {
  businessProfile: LocalBusinessProfile;
  holdWindowMinutes: number;
  curbsideEnabled: boolean;
  pickupAddress: string;
  parkingInstructions: string;
  contactPhone: string;
  contactSmsEnabled: boolean;
  perishableSlaMinutes: number;
}

export type ArrivalCheckinMethod = "curbside" | "counter";

export interface ArrivalCheckinRecord {
  orderId: string;
  pickupCode: string;
  customerName: string;
  method: ArrivalCheckinMethod;
  vehicleNote: string;
  spotNumber: string;
  checkedInAtIso: string;
  acknowledgedAtIso: string | null;
  handedOffAtIso: string | null;
}

export interface SafeMapsLinks {
  googleMapsUrl: string;
  appleMapsUrl: string;
  wazeUrl: string;
}

type PerishableAlertLevel = "ok" | "warning" | "urgent";

export interface PerishableAlert {
  level: PerishableAlertLevel;
  elapsedMinutes: number;
  remainingMinutes: number;
  label: string;
}

interface HoldExpirationResult {
  expiresAtIso: string | null;
  isExpired: boolean;
  remainingMinutes: number;
  holdWindowMinutes: number;
  label: string;
}

const STORAGE_PREFIX = "galxai_local_ops_v1";
const MAX_CHECKIN_RECORDS = 200;
const UNSAFE_URI_RE = /(?:javascript|data|vbscript|file):/i;
const ANGLE_BRACKET_RE = /[<>]/;

export const DEFAULT_LOCAL_PICKUP_CONFIG: LocalPickupConfig = {
  enabled: true,
  businessProfile: "retail_brick_mortar",
  basePrepMinutes: 15,
  slotIntervalMinutes: 15,
  maxOrdersPerSlot: 8,
  cutoffMinutesBeforeClose: 20,
  maxAdvanceDays: 7,
  holdWindowMinutes: 2880,
  storeTimezone: "",
  operatingHours: DEFAULT_OPERATING_HOURS,
  dateOverrides: {},
  curbsideEnabled: false,
  pickupAddress: "",
  parkingInstructions: "",
  contactPhone: "",
  contactSmsEnabled: true,
  perishableSlaMinutes: 30,
};

export const DEFAULT_KITCHEN_PACING: KitchenPacingState = {
  mode: "normal",
  extraMinutes: 0,
  allowScheduledWhilePaused: true,
  pausedReason: "",
  updatedAtIso: "",
};

function normalizeStoreKey(storeKey: string): string {
  return normalizeAlphaKey(storeKey, 80, sanitizeOrderNote);
}

function storageKey(storeKey: string, suffix: "config" | "pacing" | "checkins"): string {
  return `${STORAGE_PREFIX}:${normalizeStoreKey(storeKey)}:${suffix}`;
}

function readJsonStorage(key: string): unknown {
  const ls = getSafeBrowserStorage("localStorage");
  if (!ls) return null;
  try {
    const raw = ls.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeJsonStorage(key: string, value: unknown): boolean {
  return writeStorageJson(key, value);
}

function isKitchenPacingMode(v: unknown): v is KitchenPacingMode {
  return v === "normal" || v === "busy" || v === "rush" || v === "paused";
}

function getPresetExtraMinutes(mode: KitchenPacingMode): number {
  return KITCHEN_PACING_PRESETS.find((p) => p.mode === mode)?.extraMinutes ?? 0;
}

export function sanitizeOrderNote(raw: string | null | undefined, maxLen = 280): string {
  if (typeof raw !== "string") return "";
  const limit = clampInt(maxLen, 280, 1, 2000);
  let out = "";
  let prevSpace = false;
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code === 9 || code === 10 || code === 13 || code === 32) {
      if (out.length > 0 && !prevSpace) {
        out += " ";
        prevSpace = true;
      }
      continue;
    }
    if (code < 32 || (code >= 127 && code <= 159)) continue;
    out += raw[i];
    prevSpace = false;
  }
  const trimmed = out.trim();
  return trimmed.length > limit ? trimmed.slice(0, limit).trimEnd() : trimmed;
}

export function normalizeLocalPickupConfig(raw: unknown): LocalPickupConfig {
  const src = isRecord(raw) ? raw : {};
  const d = DEFAULT_LOCAL_PICKUP_CONFIG;
  const businessProfile: LocalBusinessProfile = isLocalBusinessProfile(src.businessProfile)
    ? src.businessProfile
    : d.businessProfile;
  const profileDefaults = BUSINESS_PROFILE_COPY[businessProfile];
  return {
    enabled: typeof src.enabled === "boolean" ? src.enabled : d.enabled,
    businessProfile,
    basePrepMinutes: clampInt(src.basePrepMinutes, d.basePrepMinutes, 0, 240),
    slotIntervalMinutes: clampInt(src.slotIntervalMinutes, d.slotIntervalMinutes, 5, 60),
    maxOrdersPerSlot: clampInt(src.maxOrdersPerSlot, d.maxOrdersPerSlot, 1, 500),
    cutoffMinutesBeforeClose: clampInt(src.cutoffMinutesBeforeClose, d.cutoffMinutesBeforeClose, 0, 240),
    maxAdvanceDays: clampInt(src.maxAdvanceDays, d.maxAdvanceDays, 1, 30),
    holdWindowMinutes: clampInt(src.holdWindowMinutes, profileDefaults.defaultHoldWindowMinutes, 5, 43200),
    storeTimezone: normalizeStoreTimezone(src.storeTimezone),
    operatingHours: normalizeOperatingHours(src.operatingHours),
    dateOverrides: normalizeDateOverrides(src.dateOverrides),
    curbsideEnabled: typeof src.curbsideEnabled === "boolean" ? src.curbsideEnabled : d.curbsideEnabled,
    pickupAddress: sanitizeOrderNote(typeof src.pickupAddress === "string" ? src.pickupAddress : "", 240),
    parkingInstructions: sanitizeOrderNote(typeof src.parkingInstructions === "string" ? src.parkingInstructions : "", 280),
    contactPhone: sanitizeOrderNote(typeof src.contactPhone === "string" ? src.contactPhone : "", 32),
    contactSmsEnabled: typeof src.contactSmsEnabled === "boolean" ? src.contactSmsEnabled : d.contactSmsEnabled,
    perishableSlaMinutes: clampInt(src.perishableSlaMinutes, d.perishableSlaMinutes, 5, 240),
  };
}

export function normalizeKitchenPacing(raw: unknown): KitchenPacingState {
  const src = isRecord(raw) ? raw : {};
  const mode: KitchenPacingMode = isKitchenPacingMode(src.mode) ? src.mode : "normal";
  const defaultExtra = getPresetExtraMinutes(mode);
  const extraMinutes =
    mode === "paused"
      ? 0
      : typeof src.extraMinutes === "number" && Number.isFinite(src.extraMinutes)
        ? clampInt(src.extraMinutes, defaultExtra, 0, 180)
        : defaultExtra;
  return {
    mode,
    extraMinutes,
    allowScheduledWhilePaused: typeof src.allowScheduledWhilePaused === "boolean" ? src.allowScheduledWhilePaused : true,
    pausedReason: sanitizeOrderNote(typeof src.pausedReason === "string" ? src.pausedReason : "", 160),
    updatedAtIso: typeof src.updatedAtIso === "string" && !Number.isNaN(Date.parse(src.updatedAtIso)) ? src.updatedAtIso : "",
  };
}

export function loadLocalPickupConfig(storeKey: string): LocalPickupConfig {
  return normalizeLocalPickupConfig(readJsonStorage(storageKey(storeKey, "config")));
}

export function saveLocalPickupConfig(storeKey: string, patch: Partial<LocalPickupConfig>): LocalPickupConfig {
  const current = loadLocalPickupConfig(storeKey);
  const next = normalizeLocalPickupConfig({
    ...current,
    ...patch,
    operatingHours: patch.operatingHours ? { ...current.operatingHours, ...patch.operatingHours } : current.operatingHours,
    dateOverrides: patch.dateOverrides !== undefined ? patch.dateOverrides : current.dateOverrides,
  });
  writeJsonStorage(storageKey(storeKey, "config"), next);
  return next;
}

export function loadKitchenPacing(storeKey: string): KitchenPacingState {
  return normalizeKitchenPacing(readJsonStorage(storageKey(storeKey, "pacing")));
}

export function saveKitchenPacing(
  storeKey: string,
  patch: Partial<KitchenPacingState> & { mode?: KitchenPacingMode },
  now?: Date | string,
): KitchenPacingState {
  const current = loadKitchenPacing(storeKey);
  const nextMode: KitchenPacingMode = isKitchenPacingMode(patch.mode) ? patch.mode : current.mode;
  const nextExtra =
    typeof patch.extraMinutes === "number"
      ? patch.extraMinutes
      : patch.mode !== undefined
        ? getPresetExtraMinutes(nextMode)
        : current.extraMinutes;
  const next = normalizeKitchenPacing({
    ...current,
    ...patch,
    mode: nextMode,
    extraMinutes: nextExtra,
    updatedAtIso: resolveSlotDate(now).toISOString(),
  });
  writeJsonStorage(storageKey(storeKey, "pacing"), next);
  return next;
}

export function formatPickupCode(orderId: string): string {
  const cleaned = sanitizeOrderNote(orderId, 128).replace(/[^a-zA-Z0-9]/g, "");
  return cleaned ? `#${cleaned.slice(-4).toUpperCase()}` : "#0000";
}

function normalizeIsoOrNull(value: unknown): string | null {
  return typeof value === "string" && !Number.isNaN(Date.parse(value)) ? value : null;
}

function normalizeArrivalCheckin(raw: unknown): ArrivalCheckinRecord | null {
  if (!isRecord(raw)) return null;
  const orderId = sanitizeOrderNote(typeof raw.orderId === "string" ? raw.orderId : "", 96);
  if (!orderId) return null;
  return {
    orderId,
    pickupCode: formatPickupCode(orderId),
    customerName: sanitizeOrderNote(typeof raw.customerName === "string" ? raw.customerName : "", 80),
    method: raw.method === "curbside" ? "curbside" : "counter",
    vehicleNote: sanitizeOrderNote(typeof raw.vehicleNote === "string" ? raw.vehicleNote : "", 140),
    spotNumber: sanitizeOrderNote(typeof raw.spotNumber === "string" ? raw.spotNumber : "", 24),
    checkedInAtIso: normalizeIsoOrNull(raw.checkedInAtIso) ?? new Date(0).toISOString(),
    acknowledgedAtIso: normalizeIsoOrNull(raw.acknowledgedAtIso),
    handedOffAtIso: normalizeIsoOrNull(raw.handedOffAtIso),
  };
}

export function loadArrivalCheckins(storeKey: string): ArrivalCheckinRecord[] {
  const parsed = readJsonStorage(storageKey(storeKey, "checkins"));
  if (!Array.isArray(parsed)) return [];
  const seen = new Set<string>();
  const records: ArrivalCheckinRecord[] = [];
  for (const item of parsed) {
    const rec = normalizeArrivalCheckin(item);
    if (!rec || seen.has(rec.orderId)) continue;
    seen.add(rec.orderId);
    records.push(rec);
  }
  records.sort((a, b) => Date.parse(b.checkedInAtIso) - Date.parse(a.checkedInAtIso));
  return records.slice(0, MAX_CHECKIN_RECORDS);
}

export function recordCustomerArrivalCheckin(
  storeKey: string,
  input: {
    orderId: string;
    customerName?: string;
    method?: ArrivalCheckinMethod;
    vehicleNote?: string;
    spotNumber?: string;
    now?: Date | string;
  },
): ArrivalCheckinRecord {
  const orderId = sanitizeOrderNote(input.orderId, 96);
  if (!orderId) throw new Error("orderId is required for arrival check-in");
  const existing = loadArrivalCheckins(storeKey);
  const prev = existing.find((r) => r.orderId === orderId);
  const record: ArrivalCheckinRecord = {
    orderId,
    pickupCode: formatPickupCode(orderId),
    customerName: sanitizeOrderNote(input.customerName ?? prev?.customerName ?? "", 80),
    method: input.method === "curbside" ? "curbside" : "counter",
    vehicleNote: sanitizeOrderNote(input.vehicleNote ?? prev?.vehicleNote ?? "", 140),
    spotNumber: sanitizeOrderNote(input.spotNumber ?? prev?.spotNumber ?? "", 24),
    checkedInAtIso: resolveSlotDate(input.now).toISOString(),
    acknowledgedAtIso: prev?.acknowledgedAtIso ?? null,
    handedOffAtIso: prev?.handedOffAtIso ?? null,
  };
  const next = [record, ...existing.filter((r) => r.orderId !== orderId)].slice(0, MAX_CHECKIN_RECORDS);
  writeJsonStorage(storageKey(storeKey, "checkins"), next);
  return record;
}

export function acknowledgeArrivalCheckin(storeKey: string, orderId: string, now?: Date | string): ArrivalCheckinRecord | null {
  const targetId = sanitizeOrderNote(orderId, 96);
  const existing = loadArrivalCheckins(storeKey);
  const idx = existing.findIndex((r) => r.orderId === targetId);
  if (idx === -1) return null;
  const updated: ArrivalCheckinRecord = { ...existing[idx], acknowledgedAtIso: resolveSlotDate(now).toISOString() };
  const next = [...existing];
  next[idx] = updated;
  writeJsonStorage(storageKey(storeKey, "checkins"), next);
  return updated;
}

export function completeArrivalCheckin(storeKey: string, orderId: string, now?: Date | string): ArrivalCheckinRecord | null {
  const targetId = sanitizeOrderNote(orderId, 96);
  const existing = loadArrivalCheckins(storeKey);
  const idx = existing.findIndex((r) => r.orderId === targetId);
  if (idx === -1) return null;
  const nowIso = resolveSlotDate(now).toISOString();
  const updated: ArrivalCheckinRecord = {
    ...existing[idx],
    acknowledgedAtIso: existing[idx].acknowledgedAtIso ?? nowIso,
    handedOffAtIso: nowIso,
  };
  const next = [...existing];
  next[idx] = updated;
  writeJsonStorage(storageKey(storeKey, "checkins"), next);
  return updated;
}

export function getArrivalCheckinForOrder(storeKey: string, orderId: string): ArrivalCheckinRecord | null {
  const targetId = sanitizeOrderNote(orderId, 96);
  return targetId ? loadArrivalCheckins(storeKey).find((r) => r.orderId === targetId) ?? null : null;
}

export function getEffectivePrepMinutes(
  config: Pick<LocalPickupConfig, "basePrepMinutes">,
  pacing: Pick<KitchenPacingState, "mode" | "extraMinutes">,
): number {
  const base = clampInt(config.basePrepMinutes, 15, 0, 240);
  if (pacing.mode === "paused") return base;
  return base + clampInt(pacing.extraMinutes, getPresetExtraMinutes(pacing.mode), 0, 180);
}

export function computeAsapPickupEta(
  config: Partial<LocalPickupConfig>,
  pacing: Partial<KitchenPacingState>,
  now?: Date | string,
): AsapPickupEtaResult {
  return computeAsapPickupEtaFromSchedule(
    normalizeLocalPickupConfig(config),
    normalizeKitchenPacing(pacing),
    now,
  );
}

export function generatePickupSlots(
  config: Partial<LocalPickupConfig>,
  pacing: Partial<KitchenPacingState>,
  existingCountsBySlotIso: Record<string, number>,
  dateStr: string,
  now?: Date | string,
  options?: GeneratePickupSlotsOptions,
): PickupSlot[] {
  return generatePickupSlotsFromSchedule(
    normalizeLocalPickupConfig(config),
    normalizeKitchenPacing(pacing),
    existingCountsBySlotIso,
    dateStr,
    now,
    options,
  );
}

export function getAvailablePickupDates(
  config: Partial<LocalPickupConfig>,
  pacing: Partial<KitchenPacingState>,
  now?: Date | string,
  existingCountsBySlotIso?: Record<string, number>,
  options?: GeneratePickupSlotsOptions,
): AvailablePickupDatesResult {
  return getAvailablePickupDatesFromSchedule(
    normalizeLocalPickupConfig(config),
    normalizeKitchenPacing(pacing),
    now,
    existingCountsBySlotIso,
    options,
  );
}

export function normalizeSafePhone(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || UNSAFE_URI_RE.test(trimmed) || ANGLE_BRACKET_RE.test(trimmed) || /[a-zA-Z]/.test(trimmed)) {
    return null;
  }
  const hasPlus = trimmed.startsWith("+");
  const stripped = trimmed.replace(/[\s().-]/g, "");
  const digits = hasPlus ? stripped.slice(1) : stripped;
  return /^\d{7,15}$/.test(digits) ? (hasPlus ? `+${digits}` : digits) : null;
}

export function buildSafeTelHref(phone: string | null | undefined): string | null {
  const normalized = normalizeSafePhone(phone);
  return normalized ? `tel:${normalized}` : null;
}

export function buildSafeSmsHref(phone: string | null | undefined, body?: string | null): string | null {
  const normalized = normalizeSafePhone(phone);
  if (!normalized) return null;
  const cleanBody = sanitizeOrderNote(body ?? "", 320);
  return cleanBody ? `sms:${normalized}?body=${encodeURIComponent(cleanBody)}` : `sms:${normalized}`;
}

export function buildSafeMapsLinks(address: string | null | undefined): SafeMapsLinks | null {
  if (typeof address !== "string") return null;
  const clean = sanitizeOrderNote(address, 240);
  const compact = clean.replace(/\s+/g, "");
  if (
    clean.length < 3 ||
    UNSAFE_URI_RE.test(address) ||
    UNSAFE_URI_RE.test(clean) ||
    UNSAFE_URI_RE.test(compact) ||
    ANGLE_BRACKET_RE.test(address) ||
    ANGLE_BRACKET_RE.test(clean)
  ) {
    return null;
  }
  const q = encodeURIComponent(clean);
  return {
    googleMapsUrl: `https://www.google.com/maps/search/?api=1&query=${q}`,
    appleMapsUrl: `https://maps.apple.com/?q=${q}`,
    wazeUrl: `https://waze.com/ul?q=${q}&navigate=yes`,
  };
}

export function formatHoldWindowLabel(minutes: number): string {
  const mins = clampInt(minutes, 2880, 0, 43200);
  if (mins === 0) return "0 min";
  if (mins % 1440 === 0) {
    const days = mins / 1440;
    return `${days} day${days === 1 ? "" : "s"}`;
  }
  if (mins >= 120 && mins % 60 === 0) {
    const hours = mins / 60;
    return `${hours} hours`;
  }
  if (mins > 60) {
    const hours = Math.floor(mins / 60);
    const rem = mins % 60;
    return `${hours}h ${rem}m`;
  }
  return `${mins} min`;
}

export function computeHoldExpiration(
  readyAtIso: string | null | undefined,
  holdWindowMinutes = 2880,
  now?: Date | string,
): HoldExpirationResult {
  const holdMins = clampInt(holdWindowMinutes, 2880, 5, 43200);
  const readyMs = typeof readyAtIso === "string" && readyAtIso.trim() ? Date.parse(readyAtIso) : Number.NaN;
  if (Number.isNaN(readyMs)) {
    return {
      expiresAtIso: null,
      isExpired: false,
      remainingMinutes: holdMins,
      holdWindowMinutes: holdMins,
      label: `Hold window: ${formatHoldWindowLabel(holdMins)}`,
    };
  }
  const expiresMs = readyMs + holdMins * 60_000;
  const nowMs = resolveSlotDate(now).getTime();
  const remainingMinutes = Math.max(0, Math.ceil((expiresMs - nowMs) / 60_000));
  const isExpired = nowMs >= expiresMs;
  return {
    expiresAtIso: new Date(expiresMs).toISOString(),
    isExpired,
    remainingMinutes,
    holdWindowMinutes: holdMins,
    label: isExpired
      ? `Hold expired (${formatHoldWindowLabel(holdMins)} window elapsed)`
      : `Held for ${formatHoldWindowLabel(remainingMinutes)} more`,
  };
}

export function computePerishableAlert(
  readyAtIso: string | null | undefined,
  slaMinutes = 30,
  now?: Date | string,
): PerishableAlert {
  const sla = clampInt(slaMinutes, 30, 5, 240);
  const readyMs = typeof readyAtIso === "string" && readyAtIso.trim() ? Date.parse(readyAtIso) : Number.NaN;
  if (Number.isNaN(readyMs)) {
    return { level: "ok", elapsedMinutes: 0, remainingMinutes: sla, label: "Not ready yet" };
  }
  const nowMs = resolveSlotDate(now).getTime();
  if (nowMs < readyMs) {
    return { level: "ok", elapsedMinutes: 0, remainingMinutes: sla, label: "Prep in progress" };
  }
  const elapsedMinutes = Math.floor((nowMs - readyMs) / 60_000);
  const remainingMinutes = Math.max(0, sla - elapsedMinutes);
  if (elapsedMinutes >= sla) {
    return { level: "urgent", elapsedMinutes, remainingMinutes: 0, label: `Sitting ${elapsedMinutes}m — past ${sla}m hold SLA` };
  }
  if (elapsedMinutes >= Math.ceil(sla * 0.65)) {
    return { level: "warning", elapsedMinutes, remainingMinutes, label: `Sitting ${elapsedMinutes}m — ${remainingMinutes}m left in hold window` };
  }
  return {
    level: "ok",
    elapsedMinutes,
    remainingMinutes,
    label: elapsedMinutes === 0 ? "Just marked ready" : `Fresh · ${elapsedMinutes}m since ready`,
  };
}
