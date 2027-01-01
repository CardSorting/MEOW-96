// [LAYER: UI]
import {
  CalendarClock,
  Camera,
  Car,
  Clock,
  ExternalLink,
  Globe,
  KeyRound,
  MapPin,
  MessageSquare,
  Navigation,
  Phone,
  RefreshCw,
  ShieldCheck,
  Store,
  UserCheck,
  Users,
} from "lucide-react";
import type { PublicLocalCommerceOptions } from "@/api/local-commerce";
import { Badge } from "@/components/ui/Badge";
import { Field, Input } from "@/components/ui/Input";
import { useI18n } from "@/i18n/context";
import type { ContractSubstitutionPreference } from "@/lib/last-mile-contracts";
import {
  buildSafeMapsLinks,
  buildSafeSmsHref,
  buildSafeTelHref,
  formatHoldWindowLabel,
  sanitizeOrderNote,
} from "@/lib/local-commerce-ops";
import { formatShortCalendarDate } from "@/lib/storefront-pickup-helpers";
import type {
  DeliveryHandoffPref,
  LocalPickupCheckoutState,
  PickupHandoffPref,
} from "@/lib/use-local-commerce-checkout";

const GATE_QUICK_CHIPS = ["Leave at door", "Ring buzzer", "Call on arrival", "Meet outside"] as const;

function appendChipNote(current: string, chip: string, maxLen: number): string {
  const clean = sanitizeOrderNote(current, maxLen);
  if (clean.toLowerCase().includes(chip.toLowerCase())) return clean;
  return sanitizeOrderNote(clean ? `${clean}, ${chip}` : chip, maxLen);
}

function SubstitutionPreferenceSection({
  value,
  onChange,
  idPrefix,
}: {
  value: ContractSubstitutionPreference;
  onChange: (pref: ContractSubstitutionPreference) => void;
  idPrefix: string;
}) {
  const { t } = useI18n();
  const options: readonly { value: ContractSubstitutionPreference; label: string; hint: string }[] = [
    { value: "allow_similar", label: t("store.ext.pickup.subSimilar"), hint: t("store.ext.pickup.subSimilarHint") },
    { value: "contact_customer", label: t("store.ext.pickup.subContact"), hint: t("store.ext.pickup.subContactHint") },
    { value: "refund_item", label: t("store.ext.pickup.subRefund"), hint: t("store.ext.pickup.subRefundHint") },
  ];
  return (
    <div className="space-y-2 border-t border-border/70 pt-3">
      <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-foreground">
        <RefreshCw className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
        {t("store.ext.pickup.subHeading")}
      </div>
      <div
        role="radiogroup"
        aria-label={t("store.ext.pickup.subHeading")}
        className="grid grid-cols-1 gap-2 sm:grid-cols-3"
      >
        {options.map((opt) => {
          const selected = value === opt.value;
          return (
            <button
              key={`${idPrefix}-${opt.value}`}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(opt.value)}
              className={`flex min-h-11 sm:min-h-9 flex-col items-start justify-center rounded-lg border px-3 py-2 text-start transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                selected
                  ? "border-primary bg-background text-foreground shadow-2xs"
                  : "border-border bg-background/70 text-muted-foreground hover:text-foreground"
              }`}
            >
              <span className="text-xs font-semibold text-foreground">{opt.label}</span>
              <span className="text-[11px] text-muted-foreground">{opt.hint}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function CheckoutPickupDetailsPanel({
  localOptions,
  pickupState,
}: {
  localOptions: PublicLocalCommerceOptions | null;
  pickupState: LocalPickupCheckoutState;
}) {
  const { t } = useI18n();
  const {
    pickupConfig,
    businessProfileCopy,
    profileCheckoutCopy,
    kitchenPacing,
    asapEta,
    timingMode,
    setTimingMode,
    availableDates,
    scheduledDateKey,
    setScheduledDateKey,
    orderWeight,
    pickupSlots,
    selectedSlotIso,
    setSelectedSlotIso,
    pickupHandoffPref,
    setPickupHandoffPref,
    substitutionPreference,
    setSubstitutionPreference,
    proxyRecipientName,
    setProxyRecipientName,
    proxyRecipientRelationship,
    setProxyRecipientRelationship,
    vehicleNote,
    setVehicleNote,
    spotNumber,
    setSpotNumber,
    dietaryNotes,
    setDietaryNotes,
  } = pickupState;

  const mapsLinks = buildSafeMapsLinks(pickupConfig.pickupAddress);
  const telHref = buildSafeTelHref(pickupConfig.contactPhone);
  const smsHref = pickupConfig.contactSmsEnabled
    ? buildSafeSmsHref(pickupConfig.contactPhone, "Hi! Quick question about a pickup order.")
    : null;

  const opsLabel = businessProfileCopy.opsLabel;
  const pacingBadge =
    kitchenPacing.mode === "paused"
      ? { label: "ASAP Paused", tone: "destructive" as const }
      : kitchenPacing.mode === "rush"
        ? { label: `Rush ${opsLabel}`, tone: "warning" as const }
        : kitchenPacing.mode === "busy"
          ? { label: `Busy ${opsLabel}`, tone: "warning" as const }
          : { label: `${opsLabel} Normal`, tone: "success" as const };

  const activeDateOption = availableDates.dates.find((d) => d.dateStr === scheduledDateKey) ?? null;
  const holdWindowLabel = formatHoldWindowLabel(pickupConfig.holdWindowMinutes);

  const pickupHandoffChoices: {
    value: PickupHandoffPref;
    label: string;
    hint: string;
    icon: typeof Store;
  }[] = [
    { value: "pin_verified_handoff", label: t("store.ext.checkout.storeCounter"), hint: t("store.ext.pickup.sharePinHint"), icon: Store },
    ...(pickupConfig.curbsideEnabled
      ? [{ value: "curbside_trunk_drop" as const, label: t("store.ext.checkout.curbside"), hint: t("store.ext.pickup.curbsideHint"), icon: Car }]
      : []),
    { value: "proxy_pickup", label: t("store.ext.pickup.proxyPickup"), hint: t("store.ext.pickup.proxyHint"), icon: Users },
  ];

  return (
    <div className="space-y-4 rounded-xl border border-primary/25 bg-primary/5 p-3.5 sm:p-4">
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-foreground">
            <Clock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            {t("store.ext.pickup.timingHeading")}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone="neutral">
              {businessProfileCopy.slaLabel}: {holdWindowLabel}
            </Badge>
            <Badge tone={pacingBadge.tone}>{pacingBadge.label}</Badge>
          </div>
        </div>

        <div role="radiogroup" aria-label={t("store.ext.pickup.timingHeading")} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            role="radio"
            aria-checked={timingMode === "asap"}
            disabled={!asapEta.available}
            onClick={() => setTimingMode("asap")}
            className={`flex min-h-11 flex-col items-start justify-center rounded-xl border px-3.5 py-2.5 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              !asapEta.available
                ? "cursor-not-allowed border-border/60 bg-muted/40 opacity-70"
                : timingMode === "asap"
                  ? "cursor-pointer border-primary bg-background shadow-2xs"
                  : "cursor-pointer border-border bg-background/70 hover:bg-background"
            }`}
          >
            <span className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
              <Clock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              {t("store.ext.pickup.asapPickup")}
            </span>
            <span className="mt-0.5 text-xs text-muted-foreground">{asapEta.label}</span>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={timingMode === "scheduled"}
            onClick={() => setTimingMode("scheduled")}
            className={`flex min-h-11 flex-col items-start justify-center rounded-xl border px-3.5 py-2.5 text-start transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              timingMode === "scheduled"
                ? "border-primary bg-background shadow-2xs"
                : "border-border bg-background/70 hover:bg-background"
            }`}
          >
            <span className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
              <CalendarClock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              {t("store.ext.pickup.scheduleAhead")}
            </span>
            <span className="mt-0.5 text-xs text-muted-foreground">
              {t("store.ext.pickup.scheduleAheadSub", { days: availableDates.maxAdvanceDays, interval: pickupConfig.slotIntervalMinutes })}
            </span>
          </button>
        </div>

        {timingMode === "scheduled" && (
          <div className="space-y-3 rounded-lg border border-border bg-background p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-muted-foreground">
                Choose pickup day &amp; window
              </span>
              {availableDates.storeTimezone && (
                <Badge tone="neutral">
                  <Globe className="me-1 h-3 w-3" aria-hidden="true" />
                  {availableDates.storeTimezone}
                </Badge>
              )}
            </div>

            {/* Horizontal-scroll Multi-Day Date Rail */}
            <div
              role="radiogroup"
              aria-label="Available pickup dates"
              className="flex gap-2 overflow-x-auto pb-1 snap-x"
            >
              {availableDates.dates.map((opt) => {
                const selected = scheduledDateKey === opt.dateStr;
                const dayTitle = opt.isToday
                  ? "Today"
                  : opt.isTomorrow
                    ? "Tomorrow"
                    : `${opt.weekdayLabel}, ${formatShortCalendarDate(opt.dateStr)}`;
                const unavailable = opt.isClosed || opt.slotCount === 0;
                return (
                  <button
                    key={opt.dateStr}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setScheduledDateKey(opt.dateStr)}
                    className={`flex min-h-11 shrink-0 snap-start flex-col items-start justify-center rounded-lg border px-3 py-1.5 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      selected
                        ? "border-primary bg-primary text-primary-foreground"
                        : unavailable
                          ? "border-border/70 bg-muted/40 text-muted-foreground hover:bg-muted/60"
                          : "border-border bg-background text-foreground hover:bg-muted/40"
                    }`}
                  >
                    <span className="text-xs font-semibold whitespace-nowrap">{dayTitle}</span>
                    <span
                      className={`text-[11px] whitespace-nowrap ${
                        selected ? "text-primary-foreground/85" : "text-muted-foreground"
                      }`}
                    >
                      {opt.isClosed
                        ? opt.overrideLabel || "Closed"
                        : opt.slotCount === 0
                          ? "No slots"
                          : opt.overrideLabel
                            ? `${opt.overrideLabel} · ${opt.slotCount}`
                            : `${opt.slotCount} slot${opt.slotCount === 1 ? "" : "s"}`}
                    </span>
                  </button>
                );
              })}
            </div>

            {activeDateOption?.isOverride && activeDateOption.overrideLabel && (
              <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-medium text-amber-900 dark:text-amber-200">
                {activeDateOption.isClosed
                  ? `Closed for ${activeDateOption.overrideLabel}. Pick another open day above.`
                  : `Special hours (${activeDateOption.overrideLabel}) apply on this date.`}
              </div>
            )}

            {pickupSlots.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border px-3 py-3 text-center text-xs text-muted-foreground">
                {activeDateOption?.isClosed
                  ? `${activeDateOption.overrideLabel || "Store is closed"} on this day. Select another open day above.`
                  : "No pickup windows available for this date. Select another open day above."}
              </div>
            ) : (
              <div
                role="radiogroup"
                aria-label="Available pickup time slots"
                className="grid max-h-52 grid-cols-2 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-3"
              >
                {pickupSlots.map((slot) => {
                  const selected = selectedSlotIso === slot.slotIso;
                  const capLabel = slot.isFull
                    ? slot.slotRemainingCapacity > 0 && orderWeight > 1
                      ? `Needs ${orderWeight} cap`
                      : "Full"
                    : slot.isSoonest
                      ? `Soonest · ${slot.slotRemainingCapacity} left`
                      : slot.slotRemainingCapacity <= 3 || orderWeight > 1
                        ? `${slot.slotRemainingCapacity} cap left`
                        : `to ${slot.endLabel}`;
                  return (
                    <button
                      key={slot.slotIso}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      disabled={slot.isFull}
                      onClick={() => setSelectedSlotIso(slot.slotIso)}
                      className={`flex min-h-11 flex-col items-start justify-center rounded-lg border px-2.5 py-2 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        slot.isFull
                          ? "cursor-not-allowed border-border/60 bg-muted/50 text-muted-foreground line-through opacity-60"
                          : selected
                            ? "cursor-pointer border-primary bg-primary/10 font-semibold text-foreground"
                            : "cursor-pointer border-border bg-background hover:bg-muted/40"
                      }`}
                    >
                      <span className="font-semibold text-foreground">{slot.label}</span>
                      <span className="text-[11px] text-muted-foreground">{capLabel}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Binding Pickup Handoff Contract */}
      <div className="space-y-2.5 border-t border-border/70 pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-foreground">
            <ShieldCheck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            Handoff Preference
          </div>
          <span className="text-[11px] text-muted-foreground">4-digit Verification PIN bound on checkout</span>
        </div>

        <div
          role="radiogroup"
          aria-label="Pickup handoff preference"
          className={`grid grid-cols-1 gap-2 ${pickupHandoffChoices.length === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}
        >
          {pickupHandoffChoices.map((choice) => {
            const Icon = choice.icon;
            const selected = pickupHandoffPref === choice.value;
            return (
              <button
                key={choice.value}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setPickupHandoffPref(choice.value)}
                className={`flex min-h-11 flex-col items-start justify-center rounded-lg border px-3 py-2 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  selected
                    ? "border-primary bg-background text-foreground shadow-2xs"
                    : "border-border bg-background/70 text-muted-foreground hover:text-foreground"
                }`}
              >
                <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Icon className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  {choice.label}
                </span>
                <span className="text-[11px] text-muted-foreground">{choice.hint}</span>
              </button>
            );
          })}
        </div>

        {pickupHandoffPref === "curbside_trunk_drop" && (
          <div className="grid gap-3 pt-1 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Field label="Vehicle Make / Color (optional)" htmlFor="chk-vehicle-note">
                <Input
                  id="chk-vehicle-note"
                  placeholder="e.g. Blue Honda Civic"
                  maxLength={140}
                  value={vehicleNote}
                  onChange={(e) => setVehicleNote(e.target.value)}
                  className="min-h-11 text-base sm:text-sm"
                />
              </Field>
            </div>
            <Field label="Parking Spot (optional)" htmlFor="chk-spot-number">
              <Input
                id="chk-spot-number"
                placeholder="e.g. #2"
                maxLength={24}
                value={spotNumber}
                onChange={(e) => setSpotNumber(e.target.value)}
                className="min-h-11 text-base sm:text-sm"
              />
            </Field>
          </div>
        )}

        {pickupHandoffPref === "proxy_pickup" && (
          <div className="grid gap-3 rounded-lg border border-primary/25 bg-background p-3 sm:grid-cols-2">
            <Field label="Authorized Person's Full Name" htmlFor="chk-proxy-name" required>
              <Input
                id="chk-proxy-name"
                required
                placeholder="e.g. Jordan Taylor"
                maxLength={100}
                value={proxyRecipientName}
                onChange={(e) => setProxyRecipientName(e.target.value)}
                className="min-h-11 text-base sm:text-sm"
              />
            </Field>
            <Field label="Relationship (optional)" htmlFor="chk-proxy-rel">
              <Input
                id="chk-proxy-rel"
                placeholder="e.g. Spouse, Friend, Assistant"
                maxLength={60}
                value={proxyRecipientRelationship}
                onChange={(e) => setProxyRecipientRelationship(e.target.value)}
                className="min-h-11 text-base sm:text-sm"
              />
            </Field>
          </div>
        )}
      </div>

      <SubstitutionPreferenceSection
        value={substitutionPreference}
        onChange={setSubstitutionPreference}
        idPrefix="pickup-sub"
      />

      {/* Pickup Address, Directions & Contact */}
      {(pickupConfig.pickupAddress || telHref || localOptions?.store_hours_note) && (
        <div className="space-y-2.5 border-t border-border/70 pt-3">
          <div className="flex items-start gap-2 text-xs">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <div className="min-w-0 space-y-0.5">
              <div className="font-semibold text-foreground">
                {localOptions?.pickup_label || "Store Pickup Location"}
              </div>
              {pickupConfig.pickupAddress && (
                <div className="break-words text-muted-foreground">{pickupConfig.pickupAddress}</div>
              )}
              {pickupConfig.parkingInstructions && (
                <div className="text-muted-foreground">{pickupConfig.parkingInstructions}</div>
              )}
              {localOptions?.store_hours_note && (
                <div className="text-[11px] text-muted-foreground">{localOptions.store_hours_note}</div>
              )}
            </div>
          </div>

          {(mapsLinks || telHref || smsHref) && (
            <div className="flex flex-wrap gap-2">
              {mapsLinks && (
                <>
                  <a
                    href={mapsLinks.googleMapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <Navigation className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    Google Maps
                    <ExternalLink className="h-3 w-3 opacity-60" aria-hidden="true" />
                  </a>
                  <a
                    href={mapsLinks.appleMapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <MapPin className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    Apple Maps
                    <ExternalLink className="h-3 w-3 opacity-60" aria-hidden="true" />
                  </a>
                </>
              )}
              {telHref && (
                <a
                  href={telHref}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Phone className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  {profileCheckoutCopy.contactCallLabel}
                </a>
              )}
              {smsHref && (
                <a
                  href={smsHref}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <MessageSquare className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  {profileCheckoutCopy.contactTextLabel}
                </a>
              )}
            </div>
          )}
        </div>
      )}

      {/* Vertical-Adaptive Order Notes */}
      <div className="space-y-2 border-t border-border/70 pt-3">
        <Field label={profileCheckoutCopy.notesLabel} htmlFor="chk-dietary-notes">
          <Input
            id="chk-dietary-notes"
            placeholder={profileCheckoutCopy.notesPlaceholder}
            maxLength={280}
            value={dietaryNotes}
            onChange={(e) => setDietaryNotes(e.target.value)}
            className="min-h-11 text-base sm:text-sm"
          />
        </Field>
        <div className="flex flex-wrap gap-1.5">
          {profileCheckoutCopy.notesChips.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => setDietaryNotes(appendChipNote(dietaryNotes, chip, 280))}
              className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-full border border-border bg-background px-3 text-xs sm:text-[11px] font-medium text-foreground transition-colors hover:border-primary/50 hover:bg-muted cursor-pointer"
            >
              + {chip}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function CheckoutLocalDeliveryNotesPanel({
  pickupState,
}: {
  pickupState: LocalPickupCheckoutState;
}) {
  const { t } = useI18n();
  const {
    profileCheckoutCopy,
    deliveryHandoffPref,
    setDeliveryHandoffPref,
    safeDropConsentGranted,
    setSafeDropConsentGranted,
    safeDropLocation,
    setSafeDropLocation,
    substitutionPreference,
    setSubstitutionPreference,
    gateInstructions,
    setGateInstructions,
    dietaryNotes,
    setDietaryNotes,
  } = pickupState;

  const deliveryChoices: {
    value: DeliveryHandoffPref;
    label: string;
    hint: string;
    icon: typeof UserCheck;
  }[] = [
    { value: "meet_at_door", label: t("store.ext.pickup.meetAtDoor"), hint: t("store.ext.pickup.meetAtDoorHint"), icon: UserCheck },
    { value: "leave_at_door_photo", label: t("store.ext.pickup.leaveAtDoor"), hint: t("store.ext.pickup.leaveAtDoorHint"), icon: Camera },
    { value: "pin_verified_handoff", label: t("store.ext.pickup.pinHandoff"), hint: t("store.ext.pickup.sharePinHint"), icon: KeyRound },
  ];

  return (
    <div className="space-y-4 rounded-xl border border-primary/25 bg-primary/5 p-3.5 sm:p-4">
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-foreground">
            <ShieldCheck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            {t("store.ext.pickup.handoffCustody")}
          </div>
        </div>

        <div
          role="radiogroup"
          aria-label={t("store.ext.pickup.handoffCustody")}
          className="grid grid-cols-1 gap-2 sm:grid-cols-3"
        >
          {deliveryChoices.map((choice) => {
            const Icon = choice.icon;
            const selected = deliveryHandoffPref === choice.value;
            return (
              <button
                key={choice.value}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setDeliveryHandoffPref(choice.value)}
                className={`flex min-h-11 flex-col items-start justify-center rounded-lg border px-3 py-2 text-start transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  selected
                    ? "border-primary bg-background text-foreground shadow-2xs"
                    : "border-border bg-background/70 text-muted-foreground hover:text-foreground"
                }`}
              >
                <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Icon className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  {choice.label}
                </span>
                <span className="text-[11px] text-muted-foreground">{choice.hint}</span>
              </button>
            );
          })}
        </div>

        {deliveryHandoffPref === "leave_at_door_photo" && (
          <div className="space-y-3 rounded-lg border border-primary/25 bg-background p-3">
            <label
              htmlFor="chk-safe-drop-consent"
              className="flex min-h-11 cursor-pointer items-start gap-2.5 text-xs text-foreground"
            >
              <input
                id="chk-safe-drop-consent"
                type="checkbox"
                checked={safeDropConsentGranted}
                onChange={(e) => setSafeDropConsentGranted(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-input"
              />
              <span>{t("store.ext.pickup.safeDropConsent")}</span>
            </label>
            <Field label={t("store.ext.pickup.safeDropSpot")} htmlFor="chk-safe-drop-location">
              <Input
                id="chk-safe-drop-location"
                placeholder={t("store.ext.pickup.safeDropSpot")}
                maxLength={120}
                value={safeDropLocation}
                onChange={(e) => setSafeDropLocation(e.target.value)}
                className="min-h-11 text-base sm:text-sm"
              />
            </Field>
          </div>
        )}
      </div>

      <SubstitutionPreferenceSection
        value={substitutionPreference}
        onChange={setSubstitutionPreference}
        idPrefix="delivery-sub"
      />

      <div className="space-y-2 border-t border-border/70 pt-3">
        <Field label={t("store.ext.checkout.deliveryNotes")} htmlFor="chk-gate-notes">
          <Input
            id="chk-gate-notes"
            placeholder={t("store.ext.checkout.deliveryNotesPlaceholder")}
            maxLength={240}
            value={gateInstructions}
            onChange={(e) => setGateInstructions(e.target.value)}
            className="min-h-11 text-base sm:text-sm"
          />
        </Field>
        <div className="flex flex-wrap gap-1.5">
          {GATE_QUICK_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => setGateInstructions(appendChipNote(gateInstructions, chip, 240))}
              className="inline-flex min-h-11 sm:min-h-9 items-center rounded-full border border-border bg-background px-3 text-xs sm:text-[11px] font-medium text-foreground transition-colors hover:border-primary/50 hover:bg-muted cursor-pointer"
            >
              + {chip}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2 border-t border-border/70 pt-3">
        <Field label={profileCheckoutCopy.notesLabel} htmlFor="chk-delivery-dietary-notes">
          <Input
            id="chk-delivery-dietary-notes"
            placeholder={profileCheckoutCopy.notesPlaceholder}
            maxLength={280}
            value={dietaryNotes}
            onChange={(e) => setDietaryNotes(e.target.value)}
            className="min-h-11 text-base sm:text-sm"
          />
        </Field>
        <div className="flex flex-wrap gap-1.5">
          {profileCheckoutCopy.notesChips.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => setDietaryNotes(appendChipNote(dietaryNotes, chip, 280))}
              className="inline-flex min-h-11 sm:min-h-9 items-center gap-1 rounded-full border border-border bg-background px-3 text-xs sm:text-[11px] font-medium text-foreground transition-colors hover:border-primary/50 hover:bg-muted cursor-pointer"
            >
              + {chip}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
