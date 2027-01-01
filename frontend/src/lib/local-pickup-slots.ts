// [LAYER: UI]
import { resolveActiveLocale } from "./format.ts";
import { clampInt as clampSlotInt, isPlainRecord } from "./ops-storage-helpers.ts";

type WeekdayKey = "sun" | "mon" | "tue" | "wed" | "thu" | "fri" | "sat";

const WEEKDAY_KEYS: readonly WeekdayKey[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

const WEEKDAY_LABELS: Record<WeekdayKey, string> = {
  sun: "Sun",
  mon: "Mon",
  tue: "Tue",
  wed: "Wed",
  thu: "Thu",
  fri: "Fri",
  sat: "Sat",
};

interface OperatingTimeWindow {
  open: string;
  close: string;
}

interface DayOperatingHours {
  closed: boolean;
  open: string;
  close: string;
  windows?: OperatingTimeWindow[];
}

type WeeklyOperatingHours = Record<WeekdayKey, DayOperatingHours>;

interface DateHoursOverride {
  closed?: boolean;
  label?: string;
  windows?: OperatingTimeWindow[];
}

export type DateHoursOverrides = Record<string, DateHoursOverride>;

interface ResolvedDaySchedule {
  dateStr: string;
  weekday: WeekdayKey;
  isClosed: boolean;
  isOverride: boolean;
  overrideLabel: string;
  windows: OperatingTimeWindow[];
}

type AsapUnavailableReason =
  | "ok"
  | "disabled"
  | "paused"
  | "closed_today"
  | "before_open"
  | "past_cutoff";

export interface AsapPickupEtaResult {
  available: boolean;
  readyAtIso: string | null;
  etaMinutes: number | null;
  label: string;
  reason: AsapUnavailableReason;
  pacingMode: "normal" | "busy" | "rush" | "paused";
}

export interface PickupSlot {
  slotIso: string;
  label: string;
  endLabel: string;
  existingCount: number;
  remainingCapacity: number;
  slotRemainingCapacity: number;
  maxCapacity: number;
  orderWeight: number;
  isFull: boolean;
  isSoonest: boolean;
  windowIndex: number;
}

export interface GeneratePickupSlotsOptions {
  orderWeight?: number;
}

interface PickupDateOption {
  dateStr: string;
  weekday: WeekdayKey;
  weekdayLabel: string;
  isToday: boolean;
  isTomorrow: boolean;
  isOpen: boolean;
  isClosed: boolean;
  isOverride: boolean;
  overrideLabel: string;
  statusLabel: string;
  slotCount: number;
  firstSlotIso: string | null;
  firstSlotLabel: string | null;
}

export interface AvailablePickupDatesResult {
  dates: PickupDateOption[];
  earliestOpenDate: string | null;
  storeTimezone: string;
  maxAdvanceDays: number;
}

export interface SlotScheduleConfig {
  enabled: boolean;
  basePrepMinutes: number;
  slotIntervalMinutes: number;
  maxOrdersPerSlot: number;
  cutoffMinutesBeforeClose: number;
  maxAdvanceDays: number;
  storeTimezone: string;
  operatingHours: WeeklyOperatingHours;
  dateOverrides: DateHoursOverrides;
}

interface SlotPacingInput {
  mode: "normal" | "busy" | "rush" | "paused";
  extraMinutes: number;
  allowScheduledWhilePaused: boolean;
  pausedReason: string;
}

export const COMMON_STORE_TIMEZONES: readonly { value: string; label: string }[] = [
  { value: "", label: "Store Browser Local Time (Auto)" },
  { value: "America/New_York", label: "Eastern Time (America/New_York)" },
  { value: "America/Chicago", label: "Central Time (America/Chicago)" },
  { value: "America/Denver", label: "Mountain Time (America/Denver)" },
  { value: "America/Phoenix", label: "Arizona (America/Phoenix)" },
  { value: "America/Los_Angeles", label: "Pacific Time (America/Los_Angeles)" },
  { value: "America/Anchorage", label: "Alaska Time (America/Anchorage)" },
  { value: "Pacific/Honolulu", label: "Hawaii Time (Pacific/Honolulu)" },
  { value: "America/Toronto", label: "Toronto (America/Toronto)" },
  { value: "America/Vancouver", label: "Vancouver (America/Vancouver)" },
  { value: "Europe/London", label: "London (Europe/London)" },
  { value: "Europe/Paris", label: "Central Europe (Europe/Paris)" },
  { value: "Australia/Sydney", label: "Sydney (Australia/Sydney)" },
  { value: "UTC", label: "UTC" },
] as const;

export const DEFAULT_OPERATING_HOURS: WeeklyOperatingHours = {
  sun: { closed: false, open: "10:00", close: "20:00" },
  mon: { closed: false, open: "09:00", close: "21:00" },
  tue: { closed: false, open: "09:00", close: "21:00" },
  wed: { closed: false, open: "09:00", close: "21:00" },
  thu: { closed: false, open: "09:00", close: "21:00" },
  fri: { closed: false, open: "09:00", close: "22:00" },
  sat: { closed: false, open: "10:00", close: "22:00" },
};

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

interface WallClockParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekdayIndex: number;
}

const MAX_TZ_FORMATTER_CACHE = 64;
const tzFormatterCache = new Map<string, Intl.DateTimeFormat>();

function getTzPartsFormatter(timeZone: string): Intl.DateTimeFormat {
  let fmt = tzFormatterCache.get(timeZone);
  if (!fmt) {
    if (tzFormatterCache.size >= MAX_TZ_FORMATTER_CACHE) {
      const oldest = tzFormatterCache.keys().next().value;
      if (oldest !== undefined) tzFormatterCache.delete(oldest);
    }
    fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    tzFormatterCache.set(timeZone, fmt);
  }
  return fmt;
}

function cleanLabel(raw: unknown, maxLen = 80): string {
  if (typeof raw !== "string") return "";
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
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen).trimEnd() : trimmed;
}

const MAX_TZ_VALIDATION_CACHE = 128;
const validTzCache = new Map<string, boolean>();
const MAX_TIME_LABEL_CACHE = 64;
const timeLabelFormatterCache = new Map<string, Intl.DateTimeFormat>();

export function isValidIanaTimeZone(timeZone: unknown): timeZone is string {
  if (typeof timeZone !== "string") return false;
  const trimmed = timeZone.trim();
  if (!trimmed || trimmed.length > 64) return false;
  const cached = validTzCache.get(trimmed);
  if (cached !== undefined) return cached;
  let ok = false;
  try {
    new Intl.DateTimeFormat(undefined, { timeZone: trimmed });
    ok = true;
  } catch {
    ok = false;
  }
  if (validTzCache.size >= MAX_TZ_VALIDATION_CACHE) {
    const oldest = validTzCache.keys().next().value;
    if (oldest !== undefined) validTzCache.delete(oldest);
  }
  validTzCache.set(trimmed, ok);
  return ok;
}

export function normalizeStoreTimezone(raw: unknown): string {
  return isValidIanaTimeZone(raw) ? raw.trim() : "";
}

export function detectBrowserTimeZone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return isValidIanaTimeZone(tz) ? tz : "";
  } catch {
    return "";
  }
}

export function resolveSlotDate(now?: Date | string): Date {
  if (now instanceof Date) return Number.isNaN(now.getTime()) ? new Date() : new Date(now.getTime());
  if (typeof now === "string" && now.trim()) {
    const parsed = new Date(now);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return new Date();
}

function parseClockMinutes(hhmm: string): number | null {
  const m = TIME_RE.exec(hhmm.trim());
  return m ? Number.parseInt(m[1], 10) * 60 + Number.parseInt(m[2], 10) : null;
}

function sanitizeClock(value: unknown, fallback: string): string {
  return typeof value === "string" && TIME_RE.test(value.trim()) ? value.trim() : fallback;
}

function formatClockFromMinutes(totalMinutes: number): string {
  const clamped = Math.min(23 * 60 + 59, Math.max(0, totalMinutes));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function normalizeOperatingWindows(raw: unknown): OperatingTimeWindow[] {
  if (!Array.isArray(raw)) return [];
  const parsed: Array<{ openMin: number; closeMin: number }> = [];
  for (const item of raw) {
    if (!isPlainRecord(item)) continue;
    const open = typeof item.open === "string" ? item.open.trim() : "";
    const close = typeof item.close === "string" ? item.close.trim() : "";
    const openMin = parseClockMinutes(open);
    const closeMin = parseClockMinutes(close);
    if (openMin === null || closeMin === null || closeMin <= openMin) continue;
    parsed.push({ openMin, closeMin });
  }
  if (parsed.length === 0) return [];
  parsed.sort((a, b) => a.openMin - b.openMin || a.closeMin - b.closeMin);
  const merged: Array<{ openMin: number; closeMin: number }> = [parsed[0]];
  for (let i = 1; i < parsed.length; i += 1) {
    const prev = merged[merged.length - 1];
    const curr = parsed[i];
    if (curr.openMin <= prev.closeMin) {
      prev.closeMin = Math.max(prev.closeMin, curr.closeMin);
    } else {
      merged.push(curr);
    }
  }
  return merged.map((w) => ({
    open: formatClockFromMinutes(w.openMin),
    close: formatClockFromMinutes(w.closeMin),
  }));
}

export function normalizeOperatingHours(raw: unknown): WeeklyOperatingHours {
  const out = {} as WeeklyOperatingHours;
  const src = isPlainRecord(raw) ? raw : {};
  for (const day of WEEKDAY_KEYS) {
    const fb = DEFAULT_OPERATING_HOURS[day];
    const e = isPlainRecord(src[day]) ? src[day] : {};
    const closed = typeof e.closed === "boolean" ? e.closed : fb.closed;
    const windows = normalizeOperatingWindows(e.windows);
    if (windows.length > 0) {
      out[day] = {
        closed,
        open: windows[0].open,
        close: windows[windows.length - 1].close,
        windows,
      };
      continue;
    }
    const open = sanitizeClock(e.open, fb.open);
    const close = sanitizeClock(e.close, fb.close);
    const validOrder = (parseClockMinutes(close) ?? 1260) > (parseClockMinutes(open) ?? 540);
    out[day] = {
      closed,
      open: validOrder ? open : fb.open,
      close: validOrder ? close : fb.close,
    };
  }
  return out;
}

export function parseDateParts(dateStr: string): { year: number; month: number; day: number } | null {
  const m = DATE_RE.exec(dateStr.trim());
  if (!m) return null;
  const year = Number.parseInt(m[1], 10);
  const month = Number.parseInt(m[2], 10);
  const day = Number.parseInt(m[3], 10);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    return null;
  }
  return { year, month, day };
}

export function normalizeDateOverrides(raw: unknown): DateHoursOverrides {
  if (!isPlainRecord(raw)) return {};
  const out: DateHoursOverrides = {};
  for (const [key, val] of Object.entries(raw)) {
    const parts = parseDateParts(key);
    if (!parts || !isPlainRecord(val)) continue;
    const normalizedKey = `${String(parts.year).padStart(4, "0")}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
    const closed = typeof val.closed === "boolean" ? val.closed : undefined;
    const label = cleanLabel(val.label, 80);
    const windows = normalizeOperatingWindows(val.windows);
    const entry: DateHoursOverride = {};
    if (closed !== undefined) entry.closed = closed;
    if (label) entry.label = label;
    if (!closed && windows.length > 0) entry.windows = windows;
    if (entry.closed !== undefined || entry.label || (entry.windows && entry.windows.length > 0)) {
      out[normalizedKey] = entry;
    }
  }
  return out;
}

function getWallClockParts(date: Date, timeZone?: string): WallClockParts {
  const tz = normalizeStoreTimezone(timeZone);
  if (!tz) {
    return {
      year: date.getFullYear(),
      month: date.getMonth() + 1,
      day: date.getDate(),
      hour: date.getHours(),
      minute: date.getMinutes(),
      second: date.getSeconds(),
      weekdayIndex: date.getDay(),
    };
  }
  const parts = getTzPartsFormatter(tz).formatToParts(date);
  let year = 1970;
  let month = 1;
  let day = 1;
  let hour = 0;
  let minute = 0;
  let second = 0;
  for (const part of parts) {
    const n = Number.parseInt(part.value, 10);
    if (part.type === "year") year = n;
    else if (part.type === "month") month = n;
    else if (part.type === "day") day = n;
    else if (part.type === "hour") hour = n === 24 ? 0 : n;
    else if (part.type === "minute") minute = n;
    else if (part.type === "second") second = n;
  }
  const weekdayIndex = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return { year, month, day, hour, minute, second, weekdayIndex };
}

function getTimeZoneOffsetMs(epochMs: number, timeZone: string): number {
  const wholeSecondMs = Math.floor(epochMs / 1000) * 1000;
  const p = getWallClockParts(new Date(wholeSecondMs), timeZone);
  const asUtcMs = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second, 0);
  return asUtcMs - wholeSecondMs;
}

function wallClockToEpochMs(
  year: number,
  month: number,
  day: number,
  minutesFromMidnight: number,
  timeZone?: string,
): number {
  const hour = Math.floor(minutesFromMidnight / 60);
  const minute = minutesFromMidnight % 60;
  const tz = normalizeStoreTimezone(timeZone);
  if (!tz) {
    return new Date(year, month - 1, day, hour, minute, 0, 0).getTime();
  }
  const targetUtcGuess = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const offset1 = getTimeZoneOffsetMs(targetUtcGuess, tz);
  const candidate = targetUtcGuess - offset1;
  const offset2 = getTimeZoneOffsetMs(candidate, tz);
  return targetUtcGuess - offset2;
}

export function formatLocalTimeLabel(date: Date, timeZone?: string, locale?: string): string {
  const tz = normalizeStoreTimezone(timeZone);
  const resolvedLocale = resolveActiveLocale(locale);
  const cacheKey = `${resolvedLocale}::${tz}`;
  try {
    let fmt = timeLabelFormatterCache.get(cacheKey);
    if (!fmt) {
      if (timeLabelFormatterCache.size >= MAX_TIME_LABEL_CACHE) {
        const oldest = timeLabelFormatterCache.keys().next().value;
        if (oldest !== undefined) timeLabelFormatterCache.delete(oldest);
      }
      fmt = new Intl.DateTimeFormat(resolvedLocale, {
        hour: "numeric",
        minute: "2-digit",
        ...(tz ? { timeZone: tz } : {}),
      });
      timeLabelFormatterCache.set(cacheKey, fmt);
    }
    return fmt.format(date);
  } catch {
    const p = getWallClockParts(date, timeZone);
    const h12 = p.hour % 12 === 0 ? 12 : p.hour % 12;
    return `${h12}:${String(p.minute).padStart(2, "0")} ${p.hour >= 12 ? "PM" : "AM"}`;
  }
}

export function formatLocalDateKey(date: Date, timeZone?: string): string {
  const p = getWallClockParts(date, timeZone);
  return `${String(p.year).padStart(4, "0")}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

function addCalendarDays(dateStr: string, offsetDays: number): string {
  const parts = parseDateParts(dateStr);
  if (!parts) return dateStr;
  const utc = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + offsetDays));
  return `${String(utc.getUTCFullYear()).padStart(4, "0")}-${String(utc.getUTCMonth() + 1).padStart(2, "0")}-${String(utc.getUTCDate()).padStart(2, "0")}`;
}

function diffCalendarDays(fromDateStr: string, toDateStr: string): number {
  const a = parseDateParts(fromDateStr);
  const b = parseDateParts(toDateStr);
  if (!a || !b) return Number.NaN;
  const utcA = Date.UTC(a.year, a.month - 1, a.day);
  const utcB = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((utcB - utcA) / MS_PER_DAY);
}

function resolveOperatingWindowsForDate(
  config: Pick<SlotScheduleConfig, "operatingHours" | "dateOverrides">,
  dateStr: string,
): ResolvedDaySchedule | null {
  const parts = parseDateParts(dateStr);
  if (!parts) return null;
  const normalizedDate = `${String(parts.year).padStart(4, "0")}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
  const weekday = WEEKDAY_KEYS[new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay()];
  const override = config.dateOverrides?.[normalizedDate];

  if (override) {
    const overrideLabel = cleanLabel(override.label, 80);
    if (override.closed) {
      return {
        dateStr: normalizedDate,
        weekday,
        isClosed: true,
        isOverride: true,
        overrideLabel,
        windows: [],
      };
    }
    const overrideWindows = normalizeOperatingWindows(override.windows);
    if (overrideWindows.length > 0) {
      return {
        dateStr: normalizedDate,
        weekday,
        isClosed: false,
        isOverride: true,
        overrideLabel,
        windows: overrideWindows,
      };
    }
  }

  const dayHours = config.operatingHours[weekday];
  if (!dayHours || (dayHours.closed && override?.closed !== false)) {
    return {
      dateStr: normalizedDate,
      weekday,
      isClosed: true,
      isOverride: Boolean(override),
      overrideLabel: cleanLabel(override?.label, 80),
      windows: [],
    };
  }

  const dayWindows = normalizeOperatingWindows(dayHours.windows);
  if (dayWindows.length > 0) {
    return {
      dateStr: normalizedDate,
      weekday,
      isClosed: false,
      isOverride: Boolean(override),
      overrideLabel: cleanLabel(override?.label, 80),
      windows: dayWindows,
    };
  }

  const openMin = parseClockMinutes(dayHours.open);
  const closeMin = parseClockMinutes(dayHours.close);
  if (openMin === null || closeMin === null || closeMin <= openMin) {
    return {
      dateStr: normalizedDate,
      weekday,
      isClosed: true,
      isOverride: Boolean(override),
      overrideLabel: cleanLabel(override?.label, 80),
      windows: [],
    };
  }

  return {
    dateStr: normalizedDate,
    weekday,
    isClosed: false,
    isOverride: Boolean(override),
    overrideLabel: cleanLabel(override?.label, 80),
    windows: [{ open: dayHours.open, close: dayHours.close }],
  };
}

function computeEffectivePrep(config: Pick<SlotScheduleConfig, "basePrepMinutes">, pacing: SlotPacingInput): number {
  const base = clampSlotInt(config.basePrepMinutes, 15, 0, 240);
  if (pacing.mode === "paused") return base;
  return base + clampSlotInt(pacing.extraMinutes, 0, 0, 180);
}

function unavailableEta(
  reason: AsapUnavailableReason,
  label: string,
  pacingMode: SlotPacingInput["mode"],
): AsapPickupEtaResult {
  return { available: false, readyAtIso: null, etaMinutes: null, label, reason, pacingMode };
}

export function computeAsapPickupEtaFromSchedule(
  cfg: SlotScheduleConfig,
  pac: SlotPacingInput,
  now?: Date | string,
): AsapPickupEtaResult {
  const current = resolveSlotDate(now);
  if (!cfg.enabled) return unavailableEta("disabled", "Store pickup is currently disabled", pac.mode);
  if (pac.mode === "paused") {
    const msg = pac.pausedReason
      ? `ASAP paused — ${pac.pausedReason}`
      : pac.allowScheduledWhilePaused
        ? "ASAP paused — schedule a later pickup slot"
        : "Pickup orders are temporarily paused";
    return unavailableEta("paused", msg, pac.mode);
  }

  const tz = normalizeStoreTimezone(cfg.storeTimezone);
  const todayStr = formatLocalDateKey(current, tz);
  const todayParts = parseDateParts(todayStr);
  const schedule = resolveOperatingWindowsForDate(cfg, todayStr);
  if (!todayParts || !schedule || schedule.isClosed || schedule.windows.length === 0) {
    const label = schedule?.overrideLabel
      ? `Closed today (${schedule.overrideLabel})`
      : "Closed for pickup today";
    return unavailableEta("closed_today", label, pac.mode);
  }

  const nowMs = current.getTime();
  const etaMinutes = computeEffectivePrep(cfg, pac);
  const readyMs = nowMs + etaMinutes * 60_000;
  const cutoffMinutes = clampSlotInt(cfg.cutoffMinutesBeforeClose, 20, 0, 240);

  const resolvedWindows = schedule.windows
    .map((w) => {
      const openMin = parseClockMinutes(w.open);
      const closeMin = parseClockMinutes(w.close);
      if (openMin === null || closeMin === null || closeMin <= openMin) return null;
      const openMs = wallClockToEpochMs(todayParts.year, todayParts.month, todayParts.day, openMin, tz);
      const closeMs = wallClockToEpochMs(todayParts.year, todayParts.month, todayParts.day, closeMin, tz);
      return { openMs, closeMs };
    })
    .filter((w): w is { openMs: number; closeMs: number } => w !== null);

  if (resolvedWindows.length === 0) {
    return unavailableEta("closed_today", "Closed for pickup today", pac.mode);
  }

  for (let i = 0; i < resolvedWindows.length; i += 1) {
    const { openMs, closeMs } = resolvedWindows[i];
    if (nowMs < openMs) {
      const prefix = i === 0 ? "Opens" : "Reopens";
      return unavailableEta("before_open", `${prefix} at ${formatLocalTimeLabel(new Date(openMs), tz)}`, pac.mode);
    }
    const cutoffMs = closeMs - cutoffMinutes * 60_000;
    if (nowMs <= cutoffMs && readyMs <= closeMs) {
      const readyDate = new Date(readyMs);
      return {
        available: true,
        readyAtIso: readyDate.toISOString(),
        etaMinutes,
        label: `Ready in ~${etaMinutes} min (${formatLocalTimeLabel(readyDate, tz)})`,
        reason: "ok",
        pacingMode: pac.mode,
      };
    }
    const nextWindow = resolvedWindows[i + 1];
    if (nextWindow && nowMs < nextWindow.openMs) {
      return unavailableEta("before_open", `Reopens at ${formatLocalTimeLabel(new Date(nextWindow.openMs), tz)}`, pac.mode);
    }
  }

  const lastCloseMs = resolvedWindows[resolvedWindows.length - 1].closeMs;
  return unavailableEta(
    "past_cutoff",
    `Order cutoff passed (closes ${formatLocalTimeLabel(new Date(lastCloseMs), tz)})`,
    pac.mode,
  );
}

export function generatePickupSlotsFromSchedule(
  cfg: SlotScheduleConfig,
  pac: SlotPacingInput,
  existingCountsBySlotIso: Record<string, number>,
  dateStr: string,
  now?: Date | string,
  options?: GeneratePickupSlotsOptions,
): PickupSlot[] {
  if (!cfg.enabled || (pac.mode === "paused" && !pac.allowScheduledWhilePaused)) return [];

  const targetParts = parseDateParts(dateStr);
  if (!targetParts) return [];

  const current = resolveSlotDate(now);
  const tz = normalizeStoreTimezone(cfg.storeTimezone);
  const todayStr = formatLocalDateKey(current, tz);
  const normalizedTargetStr = `${String(targetParts.year).padStart(4, "0")}-${String(targetParts.month).padStart(2, "0")}-${String(targetParts.day).padStart(2, "0")}`;
  const dayDiff = diffCalendarDays(todayStr, normalizedTargetStr);
  const maxAdvanceDays = clampSlotInt(cfg.maxAdvanceDays, 7, 1, 30);
  if (Number.isNaN(dayDiff) || dayDiff < 0 || dayDiff >= maxAdvanceDays) return [];

  const schedule = resolveOperatingWindowsForDate(cfg, normalizedTargetStr);
  if (!schedule || schedule.isClosed || schedule.windows.length === 0) return [];

  const slotIntervalMinutes = clampSlotInt(cfg.slotIntervalMinutes, 15, 5, 60);
  const cutoffMinutesBeforeClose = clampSlotInt(cfg.cutoffMinutesBeforeClose, 20, 0, 240);
  const maxOrdersPerSlot = clampSlotInt(cfg.maxOrdersPerSlot, 8, 1, 500);
  const intervalMs = slotIntervalMinutes * 60_000;
  const prepMs = computeEffectivePrep(cfg, pac) * 60_000;
  const isToday = dayDiff === 0;
  const orderWeight = clampSlotInt(options?.orderWeight, 1, 1, 500);

  const normalizedCounts = new Map<string, number>();
  if (isPlainRecord(existingCountsBySlotIso)) {
    for (const [k, v] of Object.entries(existingCountsBySlotIso)) {
      const count = typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0;
      normalizedCounts.set(k, count);
      const ts = Date.parse(k);
      if (!Number.isNaN(ts)) normalizedCounts.set(new Date(ts).toISOString(), count);
    }
  }

  const slots: PickupSlot[] = [];
  let assignedSoonest = false;

  for (let windowIndex = 0; windowIndex < schedule.windows.length; windowIndex += 1) {
    const win = schedule.windows[windowIndex];
    const openMin = parseClockMinutes(win.open);
    const closeMin = parseClockMinutes(win.close);
    if (openMin === null || closeMin === null || closeMin <= openMin) continue;

    const openMs = wallClockToEpochMs(targetParts.year, targetParts.month, targetParts.day, openMin, tz);
    const closeMs = wallClockToEpochMs(targetParts.year, targetParts.month, targetParts.day, closeMin, tz);
    const cutoffMs = closeMs - cutoffMinutesBeforeClose * 60_000;
    if (cutoffMs < openMs) continue;

    const earliestRawMs = Math.max(openMs + prepMs, isToday ? current.getTime() + prepMs : openMs);
    let cursorMs = openMs + Math.max(0, Math.ceil((earliestRawMs - openMs) / intervalMs)) * intervalMs;

    while (cursorMs <= cutoffMs && cursorMs < closeMs) {
      const slotDate = new Date(cursorMs);
      const endDate = new Date(Math.min(cursorMs + intervalMs, closeMs));
      const slotIso = slotDate.toISOString();
      const existingCount = normalizedCounts.get(slotIso) ?? 0;
      const remainingCapacity = Math.max(0, maxOrdersPerSlot - existingCount);
      const isFull = remainingCapacity < orderWeight;
      const isSoonest = !isFull && !assignedSoonest;
      if (isSoonest) assignedSoonest = true;
      slots.push({
        slotIso,
        label: formatLocalTimeLabel(slotDate, tz),
        endLabel: formatLocalTimeLabel(endDate, tz),
        existingCount,
        remainingCapacity,
        slotRemainingCapacity: remainingCapacity,
        maxCapacity: maxOrdersPerSlot,
        orderWeight,
        isFull,
        isSoonest,
        windowIndex,
      });
      cursorMs += intervalMs;
    }
  }

  return slots;
}

export function getAvailablePickupDatesFromSchedule(
  cfg: SlotScheduleConfig,
  pac: SlotPacingInput,
  now?: Date | string,
  existingCountsBySlotIso?: Record<string, number>,
  options?: GeneratePickupSlotsOptions,
): AvailablePickupDatesResult {
  const current = resolveSlotDate(now);
  const tz = normalizeStoreTimezone(cfg.storeTimezone);
  const todayStr = formatLocalDateKey(current, tz);
  const maxAdvanceDays = clampSlotInt(cfg.maxAdvanceDays, 7, 1, 30);
  const dates: PickupDateOption[] = [];
  let earliestOpenDate: string | null = null;

  for (let offset = 0; offset < maxAdvanceDays; offset += 1) {
    const dateStr = addCalendarDays(todayStr, offset);
    const schedule = resolveOperatingWindowsForDate(cfg, dateStr);
    const weekday = schedule?.weekday ?? "mon";
    const slots = generatePickupSlotsFromSchedule(
      cfg,
      pac,
      existingCountsBySlotIso ?? {},
      dateStr,
      current,
      options,
    );
    const openSlots = slots.filter((s) => !s.isFull);
    const isClosed = schedule ? schedule.isClosed : true;
    const isOverride = schedule ? schedule.isOverride : false;
    const overrideLabel = schedule?.overrideLabel ?? "";
    const isOpen = cfg.enabled && !isClosed && openSlots.length > 0;
    if (isOpen && !earliestOpenDate) earliestOpenDate = dateStr;

    let statusLabel: string;
    if (!cfg.enabled) {
      statusLabel = "Pickup disabled";
    } else if (isClosed) {
      statusLabel = overrideLabel ? `Closed · ${overrideLabel}` : "Closed";
    } else if (openSlots.length === 0) {
      statusLabel = pac.mode === "paused" && !pac.allowScheduledWhilePaused ? "Paused" : "No slots left";
    } else if (isOverride && overrideLabel) {
      statusLabel = `${overrideLabel} · ${openSlots.length} slot${openSlots.length === 1 ? "" : "s"}`;
    } else {
      statusLabel = `${openSlots.length} slot${openSlots.length === 1 ? "" : "s"}`;
    }

    dates.push({
      dateStr,
      weekday,
      weekdayLabel: WEEKDAY_LABELS[weekday],
      isToday: offset === 0,
      isTomorrow: offset === 1,
      isOpen,
      isClosed,
      isOverride,
      overrideLabel,
      statusLabel,
      slotCount: openSlots.length,
      firstSlotIso: openSlots[0]?.slotIso ?? null,
      firstSlotLabel: openSlots[0]?.label ?? null,
    });
  }

  return {
    dates,
    earliestOpenDate,
    storeTimezone: tz,
    maxAdvanceDays,
  };
}
