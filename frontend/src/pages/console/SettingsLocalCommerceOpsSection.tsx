// [LAYER: UI]
import { useMemo, useState } from "react";
import { CalendarOff, Car, Clock, Flame, Globe, Phone, Plus, Store, X } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Input";
import { useI18n } from "@/i18n/context";
import {
  BUSINESS_PROFILE_COPY,
  COMMON_STORE_TIMEZONES,
  detectBrowserTimeZone,
  formatHoldWindowLabel,
  getBusinessProfileCopy,
  KITCHEN_PACING_PRESETS,
  LOCAL_BUSINESS_PROFILES,
  sanitizeOrderNote,
  type AsapPickupEtaResult,
  type DateHoursOverrides,
  type KitchenPacingMode,
  type KitchenPacingState,
  type LocalBusinessProfile,
} from "@/lib/local-commerce-ops";
import { parseDateParts } from "@/lib/local-pickup-slots";

const MOBILE_INPUT = "min-h-11 text-base sm:min-h-0 sm:text-sm";
const MOBILE_TAP = "min-h-11 sm:min-h-0";

interface SettingsLocalCommerceOpsSectionProps {
  businessProfile: LocalBusinessProfile;
  onSelectBusinessProfile: (profile: LocalBusinessProfile) => void;
  kitchenPacing: KitchenPacingState;
  onSelectPacingMode: (mode: KitchenPacingMode) => void;
  onToggleAllowScheduledWhilePaused: (allow: boolean) => void;
  onChangePausedReason: (reason: string) => void;
  onBlurPausedReason: () => void;
  liveEtaPreview: AsapPickupEtaResult;
  pickupPrepMinutes: string;
  setPickupPrepMinutes: (v: string) => void;
  slotIntervalMinutes: string;
  setSlotIntervalMinutes: (v: string) => void;
  maxOrdersPerSlot: string;
  setMaxOrdersPerSlot: (v: string) => void;
  cutoffMinutesBeforeClose: string;
  setCutoffMinutesBeforeClose: (v: string) => void;
  maxAdvanceDays: string;
  setMaxAdvanceDays: (v: string) => void;
  holdWindowMinutes: string;
  setHoldWindowMinutes: (v: string) => void;
  storeTimezone: string;
  setStoreTimezone: (v: string) => void;
  dateOverrides: DateHoursOverrides;
  onAddClosedDateOverride: (dateStr: string, label: string) => void;
  onRemoveDateOverride: (dateStr: string) => void;
  curbsideEnabled: boolean;
  setCurbsideEnabled: (v: boolean) => void;
  parkingInstructions: string;
  setParkingInstructions: (v: string) => void;
  kitchenContactPhone: string;
  setKitchenContactPhone: (v: string) => void;
  contactSmsEnabled: boolean;
  setContactSmsEnabled: (v: boolean) => void;
  contactPhoneValid: boolean;
}

export function SettingsLocalCommerceOpsSection({
  businessProfile,
  onSelectBusinessProfile,
  kitchenPacing,
  onSelectPacingMode,
  onToggleAllowScheduledWhilePaused,
  onChangePausedReason,
  onBlurPausedReason,
  liveEtaPreview,
  pickupPrepMinutes,
  setPickupPrepMinutes,
  slotIntervalMinutes,
  setSlotIntervalMinutes,
  maxOrdersPerSlot,
  setMaxOrdersPerSlot,
  cutoffMinutesBeforeClose,
  setCutoffMinutesBeforeClose,
  maxAdvanceDays,
  setMaxAdvanceDays,
  holdWindowMinutes,
  setHoldWindowMinutes,
  storeTimezone,
  setStoreTimezone,
  dateOverrides,
  onAddClosedDateOverride,
  onRemoveDateOverride,
  curbsideEnabled,
  setCurbsideEnabled,
  parkingInstructions,
  setParkingInstructions,
  kitchenContactPhone,
  setKitchenContactPhone,
  contactSmsEnabled,
  setContactSmsEnabled,
  contactPhoneValid,
}: SettingsLocalCommerceOpsSectionProps) {
  const { t } = useI18n();
  const [newOverrideDate, setNewOverrideDate] = useState("");
  const [newOverrideLabel, setNewOverrideLabel] = useState("");
  const [overrideError, setOverrideError] = useState<string | undefined>(undefined);

  const profileCopy = getBusinessProfileCopy(businessProfile);
  const parsedHoldMins = Number.parseInt(holdWindowMinutes || "", 10);
  const holdHint = Number.isFinite(parsedHoldMins) && parsedHoldMins >= 5
    ? `Orders held for ${formatHoldWindowLabel(parsedHoldMins)}`
    : `Default: ${formatHoldWindowLabel(profileCopy.defaultHoldWindowMinutes)}`;

  const timezoneOptions = useMemo(() => {
    const detected = detectBrowserTimeZone();
    const list = [...COMMON_STORE_TIMEZONES];
    if (detected && !list.some((item) => item.value === detected)) {
      list.splice(1, 0, { value: detected, label: `Detected (${detected})` });
    }
    if (storeTimezone && !list.some((item) => item.value === storeTimezone)) {
      list.push({ value: storeTimezone, label: storeTimezone });
    }
    return list;
  }, [storeTimezone]);

  const sortedOverrides = useMemo(
    () => Object.entries(dateOverrides).sort(([a], [b]) => a.localeCompare(b)),
    [dateOverrides],
  );

  function handleAddOverride() {
    const trimmedDate = newOverrideDate.trim();
    if (!parseDateParts(trimmedDate)) {
      setOverrideError("Select a valid date (YYYY-MM-DD).");
      return;
    }
    const cleanLabel = sanitizeOrderNote(newOverrideLabel, 80) || "Holiday / Closed";
    onAddClosedDateOverride(trimmedDate, cleanLabel);
    setNewOverrideDate("");
    setNewOverrideLabel("");
    setOverrideError(undefined);
  }

  return (
    <div className="space-y-4 rounded-xl border border-primary/25 bg-primary/5 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <Flame className="h-4 w-4 text-primary" aria-hidden="true" />
          {profileCopy.pacingTitle}, Pickup Slots &amp; {profileCopy.slaLabel}
        </div>
        <Badge tone={liveEtaPreview.available ? "success" : "warning"}>
          <Clock className="mr-1 h-3 w-3" aria-hidden="true" />
          {liveEtaPreview.label}
        </Badge>
      </div>

      <div className="space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
          <Store className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          Business Profile (1-tap terminology &amp; hold defaults)
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {LOCAL_BUSINESS_PROFILES.map((profileKey) => {
            const copy = BUSINESS_PROFILE_COPY[profileKey];
            const active = businessProfile === profileKey;
            return (
              <button
                key={profileKey}
                type="button"
                onClick={() => onSelectBusinessProfile(profileKey)}
                aria-pressed={active}
                className={`flex min-h-11 flex-col items-start justify-center rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                  active
                    ? "border-primary bg-primary/15 text-foreground"
                    : "border-border bg-card text-muted-foreground hover:bg-muted"
                }`}
              >
                <span className="font-semibold text-foreground">{copy.label}</span>
                <span className="line-clamp-1 text-[11px] text-muted-foreground">{copy.description}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-2">
        <div className="text-xs font-medium text-foreground">
          Live {profileCopy.pacingTitle} (1-tap instant update)
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {KITCHEN_PACING_PRESETS.map((preset) => {
            const active = kitchenPacing.mode === preset.mode;
            return (
              <button
                key={preset.mode}
                type="button"
                onClick={() => onSelectPacingMode(preset.mode)}
                aria-pressed={active}
                className={`flex min-h-11 flex-col items-start justify-center rounded-lg border px-3 py-2 text-left text-xs transition-colors sm:min-h-10 ${
                  active
                    ? preset.mode === "paused"
                      ? "border-destructive bg-destructive/10 text-destructive"
                      : "border-primary bg-primary/15 text-foreground"
                    : "border-border bg-card text-muted-foreground hover:bg-muted"
                }`}
              >
                <span className="font-semibold text-foreground">{preset.label}</span>
                <span className="line-clamp-1 text-[11px] text-muted-foreground">
                  {preset.mode === "paused"
                    ? "Blocks ASAP orders"
                    : preset.extraMinutes === 0
                      ? "Base prep time"
                      : `+${preset.extraMinutes} min buffer`}
                </span>
              </button>
            );
          })}
        </div>
        {kitchenPacing.mode === "paused" && (
          <div className="grid gap-3 rounded-lg border border-destructive/30 bg-background p-3 sm:grid-cols-2">
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-xs text-foreground sm:min-h-0">
              <input
                type="checkbox"
                checked={kitchenPacing.allowScheduledWhilePaused}
                onChange={(e) => onToggleAllowScheduledWhilePaused(e.target.checked)}
                className="h-4 w-4 shrink-0 rounded border-input"
              />
              Allow customers to schedule a later pickup slot while ASAP is paused
            </label>
            <Field label="Optional Pause Note for Customers" htmlFor="lc-paused-reason">
              <Input
                id="lc-paused-reason"
                className={MOBILE_INPUT}
                placeholder={`Catching up on ${profileCopy.opsLabel.toLowerCase()} volume — back soon!`}
                value={kitchenPacing.pausedReason}
                onChange={(e) => onChangePausedReason(e.target.value)}
                onBlur={onBlurPausedReason}
              />
            </Field>
          </div>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Base Prep Time (min)" htmlFor="lc-prep-min">
          <Input
            id="lc-prep-min"
            className={MOBILE_INPUT}
            type="number"
            min={0}
            max={240}
            value={pickupPrepMinutes}
            onChange={(e) => setPickupPrepMinutes(e.target.value)}
          />
        </Field>
        <Field label="Pickup Slot Interval" htmlFor="lc-slot-interval">
          <Select
            id="lc-slot-interval"
            className={MOBILE_INPUT}
            value={slotIntervalMinutes}
            onChange={(e) => setSlotIntervalMinutes(e.target.value)}
          >
            <option value="10">Every 10 min</option>
            <option value="15">Every 15 min</option>
            <option value="30">Every 30 min</option>
            <option value="60">Every 60 min</option>
          </Select>
        </Field>
        <Field label="Max Orders / Slot" htmlFor="lc-max-slot">
          <Input
            id="lc-max-slot"
            className={MOBILE_INPUT}
            type="number"
            min={1}
            max={500}
            value={maxOrdersPerSlot}
            onChange={(e) => setMaxOrdersPerSlot(e.target.value)}
          />
        </Field>
        <Field label="Cutoff Before Close (min)" htmlFor="lc-cutoff-min">
          <Input
            id="lc-cutoff-min"
            className={MOBILE_INPUT}
            type="number"
            min={0}
            max={240}
            value={cutoffMinutesBeforeClose}
            onChange={(e) => setCutoffMinutesBeforeClose(e.target.value)}
          />
        </Field>
        <Field label="Max Advance Days (1–30)" htmlFor="lc-max-advance-days" hint="How many days ahead customers can book.">
          <Input
            id="lc-max-advance-days"
            className={MOBILE_INPUT}
            type="number"
            min={1}
            max={30}
            value={maxAdvanceDays}
            onChange={(e) => setMaxAdvanceDays(e.target.value)}
          />
        </Field>
        <Field label={`${profileCopy.slaLabel} (min)`} htmlFor="lc-hold-window-min" hint={holdHint}>
          <Input
            id="lc-hold-window-min"
            className={MOBILE_INPUT}
            type="number"
            min={5}
            max={43200}
            value={holdWindowMinutes}
            onChange={(e) => setHoldWindowMinutes(e.target.value)}
          />
        </Field>
        <div className="sm:col-span-2">
          <Field
            label={t("console.ext.events.timezone")}
            htmlFor="lc-store-timezone"
            hint="Slot times, cutoffs, and holiday dates always use the store's local clock."
          >
            <Select
              id="lc-store-timezone"
              className={MOBILE_INPUT}
              value={storeTimezone}
              onChange={(e) => setStoreTimezone(e.target.value)}
            >
              {timezoneOptions.map((tz) => (
                <option key={tz.value || "auto"} value={tz.value}>
                  {tz.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </div>

      <div className="space-y-2.5 border-t border-border/60 pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
            <CalendarOff className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            Holiday &amp; Blackout Date Overrides
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
            <Globe className="h-3 w-3" aria-hidden="true" />
            {storeTimezone || "Local store clock"}
          </span>
        </div>
        <div className="grid gap-2 sm:grid-cols-[180px_1fr_auto] sm:items-end">
          <Field label={t("console.ext.common.date")} htmlFor="lc-override-date" error={overrideError}>
            <Input
              id="lc-override-date"
              type="date"
              className={MOBILE_INPUT}
              value={newOverrideDate}
              onChange={(e) => {
                setNewOverrideDate(e.target.value);
                if (overrideError) setOverrideError(undefined);
              }}
            />
          </Field>
          <Field label="Holiday / Blackout Label" htmlFor="lc-override-label">
            <Input
              id="lc-override-label"
              className={MOBILE_INPUT}
              placeholder="e.g. Christmas Day, Annual Inventory"
              value={newOverrideLabel}
              onChange={(e) => setNewOverrideLabel(e.target.value)}
            />
          </Field>
          <Button type="button" size="sm" variant="outline" className={MOBILE_TAP} onClick={handleAddOverride}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add Closed Date
          </Button>
        </div>
        {sortedOverrides.length > 0 ? (
          <div className="flex flex-wrap gap-2 pt-1">
            {sortedOverrides.map(([dateKey, ov]) => (
              <div
                key={dateKey}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs sm:min-h-8"
              >
                <span className="font-mono font-semibold text-foreground">{dateKey}</span>
                <span className="text-muted-foreground">
                  {ov.label || (ov.closed ? "Closed" : "Special Hours")}
                </span>
                <Badge tone={ov.closed ? "destructive" : "warning"}>
                  {ov.closed ? "Closed" : "Special"}
                </Badge>
                <button
                  type="button"
                  onClick={() => onRemoveDateOverride(dateKey)}
                  aria-label={`Remove date override for ${dateKey}`}
                  className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-[11px] text-muted-foreground">
            No holiday or blackout closures scheduled. Regular weekly operating hours apply.
          </p>
        )}
      </div>

      <div className="grid gap-3 border-t border-border/60 pt-3 sm:grid-cols-2">
        <div className="space-y-2.5">
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-xs font-semibold text-foreground sm:min-h-0">
            <input
              type="checkbox"
              checked={curbsideEnabled}
              onChange={(e) => setCurbsideEnabled(e.target.checked)}
              className="h-4 w-4 shrink-0 rounded border-input"
            />
            <Car className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            Enable Curbside Pickup (&ldquo;I&apos;m Here!&rdquo; Check-In)
          </label>
          <Field
            label="Parking &amp; Entrance Instructions"
            htmlFor="lc-parking-notes"
            hint="Shown on checkout and the customer's live pickup pass."
          >
            <Input
              id="lc-parking-notes"
              className={MOBILE_INPUT}
              placeholder="Park in numbered spots 1–4 by the front entrance"
              value={parkingInstructions}
              onChange={(e) => setParkingInstructions(e.target.value)}
            />
          </Field>
        </div>
        <div className="space-y-2.5">
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-xs font-semibold text-foreground sm:min-h-0">
            <input
              type="checkbox"
              checked={contactSmsEnabled}
              onChange={(e) => setContactSmsEnabled(e.target.checked)}
              className="h-4 w-4 shrink-0 rounded border-input"
            />
            <Phone className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            Allow 1-Tap Customer SMS Text-In
          </label>
          <Field
            label={`Direct ${profileCopy.opsLabel} Phone / SMS Number`}
            htmlFor="lc-kitchen-phone"
            error={contactPhoneValid ? undefined : "Enter a valid phone number (7–15 digits, optional leading +)."}
            hint="Used for 1-tap Call & Text buttons on pickup passes."
          >
            <Input
              id="lc-kitchen-phone"
              className={MOBILE_INPUT}
              type="tel"
              inputMode="tel"
              placeholder="+1 (415) 555-0100"
              value={kitchenContactPhone}
              onChange={(e) => setKitchenContactPhone(e.target.value)}
            />
          </Field>
        </div>
      </div>
    </div>
  );
}
