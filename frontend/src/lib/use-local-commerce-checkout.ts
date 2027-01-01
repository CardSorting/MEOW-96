// [LAYER: UI]
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  getPublicLocalCommerceOptions,
  quotePublicLocalDelivery,
  type LocalDeliveryQuoteResponse,
  type PublicLocalCommerceOptions,
} from "@/api/local-commerce";
import type { CheckoutShippingId } from "@/lib/checkout-storage";
import { getDeviceProfile } from "@/lib/device-profile";
import type {
  ContractSubstitutionPreference,
  HandoffPreference,
  LastMileServiceContract,
} from "@/lib/last-mile-contracts";
import {
  computeAsapPickupEta,
  generatePickupSlots,
  getAvailablePickupDates,
  getBusinessProfileCopy,
  loadKitchenPacing,
  sanitizeOrderNote,
  type ArrivalCheckinMethod,
  type AsapPickupEtaResult,
  type AvailablePickupDatesResult,
  type BusinessProfileCopy,
  type KitchenPacingState,
  type LocalPickupConfig,
  type PickupSlot,
} from "@/lib/local-commerce-ops";
import {
  composeCheckoutOrderInstructions,
  createAndSaveConsumerContract,
  formatScheduledDateTag,
  getOffsetDateKey,
  getProfileCheckoutCopy,
  incrementScheduledSlotCount,
  loadScheduledSlotCounts,
  resolveEffectivePickupConfig,
  saveOrderPickupMetadata,
  type PickupTimingMode,
  type ProfileCheckoutCopy,
} from "@/lib/storefront-pickup-helpers";

export type PickupHandoffPref = "pin_verified_handoff" | "curbside_trunk_drop" | "proxy_pickup";
export type DeliveryHandoffPref = "meet_at_door" | "leave_at_door_photo" | "pin_verified_handoff";

interface UseLocalCommerceCheckoutParams {
  slug: string;
  name: string;
  line1: string;
  line2: string;
  city: string;
  region: string;
  postalCode: string;
  country: string;
  dropoffPhone: string;
  deliveryInstructions: string;
  subtotalCents: number;
  itemCount?: number;
  disabled?: boolean;
}

export interface LocalPickupCheckoutState {
  pickupConfig: LocalPickupConfig;
  businessProfileCopy: BusinessProfileCopy;
  profileCheckoutCopy: ProfileCheckoutCopy;
  kitchenPacing: KitchenPacingState;
  asapEta: AsapPickupEtaResult;
  timingMode: PickupTimingMode;
  setTimingMode: (mode: PickupTimingMode) => void;
  availableDates: AvailablePickupDatesResult;
  scheduledDateKey: string;
  setScheduledDateKey: (dateKey: string) => void;
  orderWeight: number;
  pickupSlots: PickupSlot[];
  selectedSlotIso: string;
  setSelectedSlotIso: (slotIso: string) => void;
  selectedSlot: PickupSlot | null;
  handoffMethod: ArrivalCheckinMethod;
  setHandoffMethod: (method: ArrivalCheckinMethod) => void;
  pickupHandoffPref: PickupHandoffPref;
  setPickupHandoffPref: (pref: PickupHandoffPref) => void;
  deliveryHandoffPref: DeliveryHandoffPref;
  setDeliveryHandoffPref: (pref: DeliveryHandoffPref) => void;
  substitutionPreference: ContractSubstitutionPreference;
  setSubstitutionPreference: (pref: ContractSubstitutionPreference) => void;
  proxyRecipientName: string;
  setProxyRecipientName: (val: string) => void;
  proxyRecipientRelationship: string;
  setProxyRecipientRelationship: (val: string) => void;
  safeDropConsentGranted: boolean;
  setSafeDropConsentGranted: (val: boolean) => void;
  safeDropLocation: string;
  setSafeDropLocation: (val: string) => void;
  vehicleNote: string;
  setVehicleNote: (val: string) => void;
  spotNumber: string;
  setSpotNumber: (val: string) => void;
  dietaryNotes: string;
  setDietaryNotes: (val: string) => void;
  gateInstructions: string;
  setGateInstructions: (val: string) => void;
  canSubmitPickup: boolean;
  pickupValidationError: string | null;
  deliveryValidationError: string | null;
}

export function useLocalCommerceCheckout(params: UseLocalCommerceCheckoutParams) {
  const {
    slug,
    name,
    line1,
    line2,
    city,
    region,
    postalCode,
    country,
    dropoffPhone,
    deliveryInstructions,
    subtotalCents,
    itemCount = 1,
    disabled = false,
  } = params;

  const orderWeight = Math.max(1, Math.min(50, Math.floor(itemCount || 1)));

  const [localOptions, setLocalOptions] = useState<PublicLocalCommerceOptions | null>(null);
  const [localQuote, setLocalQuote] = useState<LocalDeliveryQuoteResponse | null>(null);
  const [localQuoteLoading, setLocalQuoteLoading] = useState(false);
  const [localQuoteError, setLocalQuoteError] = useState<string | null>(null);

  const [selfDeliveryQuote, setSelfDeliveryQuote] = useState<LocalDeliveryQuoteResponse | null>(
    null,
  );
  const [selfDeliveryQuoteLoading, setSelfDeliveryQuoteLoading] = useState(false);
  const [selfDeliveryQuoteError, setSelfDeliveryQuoteError] = useState<string | null>(null);

  const [clockTick, setClockTick] = useState(() => Date.now());
  const [kitchenPacing, setKitchenPacing] = useState<KitchenPacingState>(() =>
    loadKitchenPacing(slug),
  );
  const [slotCounts, setSlotCounts] = useState<Record<string, number>>(() =>
    loadScheduledSlotCounts(slug),
  );
  const [timingMode, setTimingMode] = useState<PickupTimingMode>("asap");
  const [selectedDateKey, setSelectedDateKey] = useState<string>("");
  const [selectedSlotIso, setSelectedSlotIso] = useState("");
  const [pickupHandoffPref, setPickupHandoffPrefState] =
    useState<PickupHandoffPref>("pin_verified_handoff");
  const [deliveryHandoffPref, setDeliveryHandoffPref] =
    useState<DeliveryHandoffPref>("meet_at_door");
  const [substitutionPreference, setSubstitutionPreference] =
    useState<ContractSubstitutionPreference>("allow_similar");
  const [proxyRecipientName, setProxyRecipientName] = useState("");
  const [proxyRecipientRelationship, setProxyRecipientRelationship] = useState("");
  const [safeDropConsentGranted, setSafeDropConsentGranted] = useState(false);
  const [safeDropLocation, setSafeDropLocation] = useState("");
  const [vehicleNote, setVehicleNote] = useState("");
  const [spotNumber, setSpotNumber] = useState("");
  const [dietaryNotes, setDietaryNotes] = useState("");
  const [gateInstructions, setGateInstructions] = useState("");

  useEffect(() => {
    setKitchenPacing(loadKitchenPacing(slug));
    setSlotCounts(loadScheduledSlotCounts(slug));
  }, [slug]);

  useEffect(() => {
    if (disabled) return;
    const intervalMs = Math.round(30_000 * getDeviceProfile().limits.pollMultiplier);
    const interval = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      setClockTick(Date.now());
      setKitchenPacing(loadKitchenPacing(slug));
    }, intervalMs);
    return () => window.clearInterval(interval);
  }, [slug, disabled]);

  const pickupConfig = useMemo(
    () => resolveEffectivePickupConfig(slug, localOptions),
    [slug, localOptions],
  );
  const businessProfileCopy = useMemo(
    () => getBusinessProfileCopy(pickupConfig.businessProfile),
    [pickupConfig.businessProfile],
  );
  const profileCheckoutCopy = useMemo(
    () => getProfileCheckoutCopy(pickupConfig.businessProfile),
    [pickupConfig.businessProfile],
  );

  const nowDate = useMemo(() => new Date(clockTick), [clockTick]);

  const asapEta = useMemo(
    () => computeAsapPickupEta(pickupConfig, kitchenPacing, nowDate),
    [pickupConfig, kitchenPacing, nowDate],
  );

  const availableDates = useMemo(
    () =>
      getAvailablePickupDates(pickupConfig, kitchenPacing, nowDate, slotCounts, {
        orderWeight,
      }),
    [pickupConfig, kitchenPacing, nowDate, slotCounts, orderWeight],
  );

  const scheduledDateKey = useMemo(() => {
    if (selectedDateKey && availableDates.dates.some((d) => d.dateStr === selectedDateKey)) {
      return selectedDateKey;
    }
    return availableDates.earliestOpenDate ?? availableDates.dates[0]?.dateStr ?? getOffsetDateKey(0, nowDate);
  }, [selectedDateKey, availableDates, nowDate]);

  useEffect(() => {
    if (!selectedDateKey && availableDates.earliestOpenDate) {
      setSelectedDateKey(availableDates.earliestOpenDate);
    }
  }, [selectedDateKey, availableDates.earliestOpenDate]);

  const pickupSlots = useMemo(
    () =>
      generatePickupSlots(pickupConfig, kitchenPacing, slotCounts, scheduledDateKey, nowDate, {
        orderWeight,
      }),
    [pickupConfig, kitchenPacing, slotCounts, scheduledDateKey, nowDate, orderWeight],
  );

  // Auto-switch to scheduled when ASAP is unavailable and an open date exists
  useEffect(() => {
    if (!asapEta.available && timingMode === "asap") {
      if (pickupSlots.some((s) => !s.isFull)) {
        setTimingMode("scheduled");
      } else if (availableDates.earliestOpenDate) {
        setSelectedDateKey(availableDates.earliestOpenDate);
        setTimingMode("scheduled");
      }
    }
  }, [asapEta.available, timingMode, pickupSlots, availableDates.earliestOpenDate]);

  // Keep selectedSlotIso valid and defaulting to the soonest open slot
  useEffect(() => {
    const valid = pickupSlots.find((s) => s.slotIso === selectedSlotIso && !s.isFull);
    if (valid) return;
    const soonest = pickupSlots.find((s) => s.isSoonest) ?? pickupSlots.find((s) => !s.isFull);
    setSelectedSlotIso(soonest?.slotIso ?? "");
  }, [pickupSlots, selectedSlotIso]);

  // Reset curbside preference to counter if merchant disables curbside
  useEffect(() => {
    if (!pickupConfig.curbsideEnabled && pickupHandoffPref === "curbside_trunk_drop") {
      setPickupHandoffPrefState("pin_verified_handoff");
    }
  }, [pickupConfig.curbsideEnabled, pickupHandoffPref]);

  const effectivePickupPref: PickupHandoffPref =
    !pickupConfig.curbsideEnabled && pickupHandoffPref === "curbside_trunk_drop"
      ? "pin_verified_handoff"
      : pickupHandoffPref;

  const effectiveHandoff: ArrivalCheckinMethod =
    effectivePickupPref === "curbside_trunk_drop" ? "curbside" : "counter";

  const setHandoffMethod = useCallback(
    (method: ArrivalCheckinMethod) => {
      setPickupHandoffPrefState(
        method === "curbside" && pickupConfig.curbsideEnabled
          ? "curbside_trunk_drop"
          : "pin_verified_handoff",
      );
    },
    [pickupConfig.curbsideEnabled],
  );

  const setPickupHandoffPref = useCallback(
    (pref: PickupHandoffPref) => {
      if (pref === "curbside_trunk_drop" && !pickupConfig.curbsideEnabled) {
        setPickupHandoffPrefState("pin_verified_handoff");
        return;
      }
      setPickupHandoffPrefState(pref);
    },
    [pickupConfig.curbsideEnabled],
  );

  const selectedSlot = useMemo(
    () => pickupSlots.find((s) => s.slotIso === selectedSlotIso) ?? null,
    [pickupSlots, selectedSlotIso],
  );

  const pickupValidationError = useMemo(() => {
    if (!pickupConfig.enabled) return "Store pickup is currently unavailable.";
    if (timingMode === "asap" && !asapEta.available) {
      return asapEta.label || "ASAP pickup is currently unavailable. Choose a scheduled slot.";
    }
    if (timingMode === "scheduled") {
      if (!selectedSlot || selectedSlot.isFull) {
        return "Select an available pickup time slot to continue.";
      }
    }
    if (effectivePickupPref === "proxy_pickup" && !sanitizeOrderNote(proxyRecipientName, 100)) {
      return "Enter the authorized person's name for Proxy Pickup.";
    }
    return null;
  }, [
    pickupConfig.enabled,
    timingMode,
    asapEta.available,
    asapEta.label,
    selectedSlot,
    effectivePickupPref,
    proxyRecipientName,
  ]);

  const deliveryValidationError = useMemo(() => {
    if (deliveryHandoffPref === "leave_at_door_photo" && !safeDropConsentGranted) {
      return "Confirm Safe-Drop consent to leave your order at the door with photo proof.";
    }
    return null;
  }, [deliveryHandoffPref, safeDropConsentGranted]);

  // Keep volatile contact/notes outside quote effect deps so typing phone/gate code does not re-quote
  const combinedDropoffNotes = useMemo(
    () =>
      sanitizeOrderNote(
        [safeDropLocation, gateInstructions, dietaryNotes, deliveryInstructions]
          .filter((v) => v.trim())
          .join(" | "),
        320,
      ),
    [safeDropLocation, gateInstructions, dietaryNotes, deliveryInstructions],
  );
  const contactRef = useRef({ name, dropoffPhone, deliveryInstructions: combinedDropoffNotes });
  contactRef.current = { name, dropoffPhone, deliveryInstructions: combinedDropoffNotes };

  const hasQuotedOnceRef = useRef(false);

  useEffect(() => {
    if (disabled) {
      setLocalOptions(null);
      return;
    }
    const controller = new AbortController();
    void getPublicLocalCommerceOptions(slug, controller.signal)
      .then((opts) => {
        if (!controller.signal.aborted) setLocalOptions(opts);
      })
      .catch(() => null);
    return () => controller.abort();
  }, [slug, disabled]);

  useEffect(() => {
    const uberOn = !disabled && Boolean(localOptions?.local_delivery_enabled);
    const selfOn = !disabled && Boolean(localOptions?.self_delivery_enabled);
    if (!uberOn) {
      setLocalQuote(null);
      setLocalQuoteError(null);
      setLocalQuoteLoading(false);
    }
    if (!selfOn) {
      setSelfDeliveryQuote(null);
      setSelfDeliveryQuoteError(null);
      setSelfDeliveryQuoteLoading(false);
    }
    if ((!uberOn && !selfOn) || !line1.trim() || !city.trim() || !postalCode.trim()) {
      setLocalQuote(null);
      setLocalQuoteError(null);
      setSelfDeliveryQuote(null);
      setSelfDeliveryQuoteError(null);
      return;
    }

    const controller = new AbortController();
    const delayMs = hasQuotedOnceRef.current ? 350 : 0;
    const timer = window.setTimeout(() => {
      hasQuotedOnceRef.current = true;
      const contact = contactRef.current;
      const baseReq = {
        dropoff_address: {
          label: contact.name.trim() || "Customer",
          line1: line1.trim(),
          line2: line2.trim() || undefined,
          city: city.trim(),
          state: region.trim() || undefined,
          postal_code: postalCode.trim(),
          country: country.trim() || "US",
          phone: contact.dropoffPhone.trim() || undefined,
          delivery_instructions: contact.deliveryInstructions.trim() || undefined,
        },
        dropoff_phone: contact.dropoffPhone.trim() || undefined,
        order_subtotal_cents: subtotalCents,
        dropoff_notes: contact.deliveryInstructions.trim() || undefined,
      };
      if (uberOn) {
        setLocalQuoteLoading(true);
        setLocalQuoteError(null);
        void quotePublicLocalDelivery(
          slug,
          { ...baseReq, delivery_mode: "uber_direct" },
          controller.signal,
        )
          .then((q) => {
            if (!controller.signal.aborted) setLocalQuote(q);
          })
          .catch((err) => {
            if (!controller.signal.aborted) {
              setLocalQuote(null);
              setLocalQuoteError(err instanceof Error ? err.message : "Unable to quote courier");
            }
          })
          .finally(() => {
            if (!controller.signal.aborted) setLocalQuoteLoading(false);
          });
      }
      if (selfOn) {
        setSelfDeliveryQuoteLoading(true);
        setSelfDeliveryQuoteError(null);
        void quotePublicLocalDelivery(
          slug,
          { ...baseReq, delivery_mode: "self_delivery" },
          controller.signal,
        )
          .then((q) => {
            if (!controller.signal.aborted) setSelfDeliveryQuote(q);
          })
          .catch((err) => {
            if (!controller.signal.aborted) {
              setSelfDeliveryQuote(null);
              setSelfDeliveryQuoteError(
                err instanceof Error ? err.message : "Unable to quote store delivery",
              );
            }
          })
          .finally(() => {
            if (!controller.signal.aborted) setSelfDeliveryQuoteLoading(false);
          });
      }
    }, delayMs);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
      setLocalQuoteLoading(false);
      setSelfDeliveryQuoteLoading(false);
    };
  }, [
    slug,
    disabled,
    localOptions?.local_delivery_enabled,
    localOptions?.self_delivery_enabled,
    line1,
    line2,
    city,
    region,
    postalCode,
    country,
    subtotalCents,
  ]);

  const buildOrderInstructions = useCallback(
    (shippingId: CheckoutShippingId) => {
      const activePref: HandoffPreference =
        shippingId === "local_pickup" ? effectivePickupPref : deliveryHandoffPref;
      return composeCheckoutOrderInstructions({
        shippingId,
        timingMode,
        scheduledSlotLabel: selectedSlot ? `${selectedSlot.label} – ${selectedSlot.endLabel}` : null,
        scheduledDateLabel: formatScheduledDateTag(scheduledDateKey, nowDate),
        asapEtaMinutes: asapEta.etaMinutes,
        handoffMethod: effectiveHandoff,
        handoffPreference: activePref,
        proxyRecipientName: effectivePickupPref === "proxy_pickup" ? proxyRecipientName : "",
        safeDropConsentGranted:
          deliveryHandoffPref === "leave_at_door_photo" ? safeDropConsentGranted : false,
        safeDropLocation: deliveryHandoffPref === "leave_at_door_photo" ? safeDropLocation : "",
        substitutionPreference,
        vehicleNote,
        spotNumber,
        dietaryNotes,
        gateInstructions,
        deliveryInstructions,
      });
    },
    [
      effectivePickupPref,
      deliveryHandoffPref,
      timingMode,
      selectedSlot,
      scheduledDateKey,
      nowDate,
      asapEta.etaMinutes,
      effectiveHandoff,
      proxyRecipientName,
      safeDropConsentGranted,
      safeDropLocation,
      substitutionPreference,
      vehicleNote,
      spotNumber,
      dietaryNotes,
      gateInstructions,
      deliveryInstructions,
    ],
  );

  const persistOrderLocalMeta = useCallback(
    (orderId: string, shippingId: CheckoutShippingId): LastMileServiceContract | null => {
      if (
        shippingId !== "local_pickup" &&
        shippingId !== "local_delivery_self" &&
        shippingId !== "local_courier_uber"
      ) {
        return null;
      }
      const activePref: HandoffPreference =
        shippingId === "local_pickup" ? effectivePickupPref : deliveryHandoffPref;
      const deliveryEtaMinutes =
        shippingId === "local_delivery_self"
          ? (localOptions?.self_delivery_eta_minutes ?? 120)
          : shippingId === "local_courier_uber"
            ? (localQuote?.dropoff_eta_minutes ?? 45)
            : null;
      const contract = createAndSaveConsumerContract({
        slug,
        orderId,
        shippingId,
        pickupConfig,
        timingMode,
        selectedSlot,
        asapEta,
        handoffPreference: activePref,
        substitutionPreference,
        proxyRecipientName: activePref === "proxy_pickup" ? proxyRecipientName : "",
        proxyRecipientRelationship: activePref === "proxy_pickup" ? proxyRecipientRelationship : "",
        safeDropConsentGranted:
          activePref === "leave_at_door_photo" ? safeDropConsentGranted : false,
        safeDropLocation: activePref === "leave_at_door_photo" ? safeDropLocation : "",
        dietaryNotes,
        deliveryEtaMinutes,
        customerName: name,
      });

      const slotLabel = selectedSlot ? `${selectedSlot.label} – ${selectedSlot.endLabel}` : null;
      saveOrderPickupMetadata(slug, orderId, {
        deliveryMethod: shippingId,
        timingMode,
        scheduledSlotIso: timingMode === "scheduled" ? (selectedSlot?.slotIso ?? null) : null,
        scheduledSlotLabel: timingMode === "scheduled" ? slotLabel : null,
        scheduledDateKey: timingMode === "scheduled" ? scheduledDateKey : null,
        asapEtaMinutes: timingMode === "asap" ? asapEta.etaMinutes : null,
        asapReadyAtIso: timingMode === "asap" ? asapEta.readyAtIso : null,
        handoffMethod: effectiveHandoff,
        vehicleNote,
        spotNumber,
        dietaryNotes,
        gateInstructions,
        pickupAddress: pickupConfig.pickupAddress,
        pickupLabel: localOptions?.pickup_label || "Store Pickup Counter",
        parkingInstructions: pickupConfig.parkingInstructions,
        contactPhone: pickupConfig.contactPhone,
        contactSmsEnabled: pickupConfig.contactSmsEnabled,
        customerName: name,
        contractId: contract?.contractId ?? null,
        handoffPreference: activePref,
        substitutionPreference,
        proxyRecipientName: activePref === "proxy_pickup" ? proxyRecipientName : "",
        proxyRecipientRelationship: activePref === "proxy_pickup" ? proxyRecipientRelationship : "",
        safeDropConsentGranted:
          activePref === "leave_at_door_photo" ? safeDropConsentGranted : false,
        safeDropLocation: activePref === "leave_at_door_photo" ? safeDropLocation : "",
        businessProfile: pickupConfig.businessProfile,
      });
      if (shippingId === "local_pickup" && timingMode === "scheduled" && selectedSlot?.slotIso) {
        setSlotCounts(incrementScheduledSlotCount(slug, selectedSlot.slotIso, orderWeight));
      }
      return contract;
    },
    [
      slug,
      effectivePickupPref,
      deliveryHandoffPref,
      localOptions?.self_delivery_eta_minutes,
      localOptions?.pickup_label,
      localQuote?.dropoff_eta_minutes,
      pickupConfig,
      timingMode,
      selectedSlot,
      asapEta,
      substitutionPreference,
      proxyRecipientName,
      proxyRecipientRelationship,
      safeDropConsentGranted,
      safeDropLocation,
      dietaryNotes,
      name,
      scheduledDateKey,
      effectiveHandoff,
      vehicleNote,
      spotNumber,
      gateInstructions,
      orderWeight,
    ],
  );

  const pickupState: LocalPickupCheckoutState = {
    pickupConfig,
    businessProfileCopy,
    profileCheckoutCopy,
    kitchenPacing,
    asapEta,
    timingMode,
    setTimingMode,
    availableDates,
    scheduledDateKey,
    setScheduledDateKey: setSelectedDateKey,
    orderWeight,
    pickupSlots,
    selectedSlotIso,
    setSelectedSlotIso,
    selectedSlot,
    handoffMethod: effectiveHandoff,
    setHandoffMethod,
    pickupHandoffPref: effectivePickupPref,
    setPickupHandoffPref,
    deliveryHandoffPref,
    setDeliveryHandoffPref,
    substitutionPreference,
    setSubstitutionPreference,
    proxyRecipientName,
    setProxyRecipientName,
    proxyRecipientRelationship,
    setProxyRecipientRelationship,
    safeDropConsentGranted,
    setSafeDropConsentGranted,
    safeDropLocation,
    setSafeDropLocation,
    vehicleNote,
    setVehicleNote,
    spotNumber,
    setSpotNumber,
    dietaryNotes,
    setDietaryNotes,
    gateInstructions,
    setGateInstructions,
    canSubmitPickup: pickupValidationError === null,
    pickupValidationError,
    deliveryValidationError,
  };

  return {
    localOptions,
    localQuote,
    localQuoteLoading,
    localQuoteError,
    selfDeliveryQuote,
    selfDeliveryQuoteLoading,
    selfDeliveryQuoteError,
    pickupState,
    buildOrderInstructions,
    persistOrderLocalMeta,
  };
}
