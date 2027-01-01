// [LAYER: UI]
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Copy, LocateFixed, MapPin, Navigation, ShieldCheck, Store, Trash2, Truck, Zap } from "lucide-react";
import { Link } from "react-router-dom";
import { deleteLocalCommerceConfig, getLocalCommerceConfig, saveLocalCommerceConfig, type LocalCommerceConfigSummary, type LocalDeliveryPolicy, type UndeliverableAction } from "@/api/local-commerce";
import { resolveBackendPath } from "@/api/http";
import { getByocShippingConfig } from "@/api/shipping";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field, Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import {
  buildSafeTelHref, computeAsapPickupEta, DEFAULT_KITCHEN_PACING, DEFAULT_LOCAL_PICKUP_CONFIG,
  getBusinessProfileCopy, KITCHEN_PACING_PRESETS, loadKitchenPacing, loadLocalPickupConfig,
  saveKitchenPacing, saveLocalPickupConfig, type DateHoursOverrides, type KitchenPacingMode,
  type KitchenPacingState, type LocalBusinessProfile, type LocalPickupConfig,
} from "@/lib/local-commerce-ops";
import { ROUTES } from "@/lib/routes";
import { SettingsLocalCommerceOpsSection } from "./SettingsLocalCommerceOpsSection";
import { SettingsLocalCommerceUberSection } from "./SettingsLocalCommerceUberSection";

const MOBILE_INPUT = "min-h-11 text-base sm:min-h-0 sm:text-sm";
const MOBILE_TAP = "min-h-11 sm:min-h-0";

interface OriginAddressForm {
  name: string;
  company: string;
  street1: string;
  street2: string;
  city: string;
  stateCode: string;
  zip: string;
  country: string;
  phone: string;
  depotLat: string;
  depotLng: string;
}

const EMPTY_ADDRESS: OriginAddressForm = {
  name: "", company: "", street1: "", street2: "", city: "", stateCode: "",
  zip: "", country: "US", phone: "", depotLat: "", depotLng: "",
};

const DEFAULT_POLICY: LocalDeliveryPolicy = {
  enabled: false, pickup_enabled: false, pickup_instructions: "", pickup_prep_minutes: 15,
  max_radius_miles: 10, allowed_postal_prefixes: [], flat_customer_fee_cents: null,
  free_delivery_over_cents: null, max_courier_fee_cents: 3500, require_pin_above_cents: 10000,
  require_photo_proof: true, require_signature_above_cents: null, undeliverable_action: "return",
  store_hours_note: "", robo_courier_mode: true, self_delivery_enabled: false,
  self_delivery_fee_cents: null, self_delivery_free_over_cents: null,
  self_delivery_eta_minutes: 120, self_delivery_window_note: "",
  service_minutes_per_stop: 5, average_speed_mph: 22,
};

function centsToUsdInput(cents?: number | null): string {
  return typeof cents === "number" && Number.isFinite(cents) ? (cents / 100).toFixed(2) : "";
}

function usdInputToCents(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number.parseFloat(trimmed);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 100) : null;
}

function parseNonNegInt(raw: string, fallback: number): number {
  const parsed = Number.parseInt(raw.trim(), 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function formatAddressLine(a: OriginAddressForm): string {
  return [a.street1.trim(), a.street2.trim(), a.city.trim(), [a.stateCode.trim(), a.zip.trim()].filter(Boolean).join(" ")]
    .filter(Boolean)
    .join(", ");
}

export function SettingsLocalCommerceCard() {
  const { activeSlug } = useAuth();
  const { toast } = useToast();
  const { t } = useI18n();

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [summary, setSummary] = useState<LocalCommerceConfigSummary | null>(null);

  const [enabled, setEnabled] = useState(false);
  const [pickupEnabled, setPickupEnabled] = useState(false);
  const [pickupInstructions, setPickupInstructions] = useState("");
  const [pickupPrepMinutes, setPickupPrepMinutes] = useState("15");
  const [storeHoursNote, setStoreHoursNote] = useState("");

  // Business profile, pacing, pickup slots, horizon, hold window, timezone & overrides
  const [businessProfile, setBusinessProfile] = useState<LocalBusinessProfile>(DEFAULT_LOCAL_PICKUP_CONFIG.businessProfile);
  const [kitchenPacing, setKitchenPacing] = useState<KitchenPacingState>(DEFAULT_KITCHEN_PACING);
  const [operatingHours, setOperatingHours] = useState(DEFAULT_LOCAL_PICKUP_CONFIG.operatingHours);
  const [dateOverrides, setDateOverrides] = useState<DateHoursOverrides>({});
  const [slotIntervalMinutes, setSlotIntervalMinutes] = useState("15");
  const [maxOrdersPerSlot, setMaxOrdersPerSlot] = useState("8");
  const [cutoffMinutesBeforeClose, setCutoffMinutesBeforeClose] = useState("20");
  const [maxAdvanceDays, setMaxAdvanceDays] = useState("7");
  const [holdWindowMinutes, setHoldWindowMinutes] = useState(String(DEFAULT_LOCAL_PICKUP_CONFIG.holdWindowMinutes));
  const [storeTimezone, setStoreTimezone] = useState("");
  const [curbsideEnabled, setCurbsideEnabled] = useState(false);
  const [parkingInstructions, setParkingInstructions] = useState("");
  const [kitchenContactPhone, setKitchenContactPhone] = useState("");
  const [contactSmsEnabled, setContactSmsEnabled] = useState(true);
  const [perishableSlaMinutes, setPerishableSlaMinutes] = useState("30");

  const [sandboxMode, setSandboxMode] = useState(true);
  const [roboCourierMode, setRoboCourierMode] = useState(true);
  const [customerId, setCustomerId] = useState("");
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [webhookKey, setWebhookKey] = useState("");

  const [addr, setAddr] = useState<OriginAddressForm>(EMPTY_ADDRESS);
  const patchAddr = (patch: Partial<OriginAddressForm>) => setAddr((prev) => ({ ...prev, ...patch }));

  const [zipPrefixes, setZipPrefixes] = useState("");
  const [maxRadius, setMaxRadius] = useState("10");
  const [flatFeeUsd, setFlatFeeUsd] = useState("");
  const [freeOverUsd, setFreeOverUsd] = useState("");
  const [maxSurgeUsd, setMaxSurgeUsd] = useState("35.00");
  const [pinAboveUsd, setPinAboveUsd] = useState("100.00");
  const [sigAboveUsd, setSigAboveUsd] = useState("");
  const [requirePhotoProof, setRequirePhotoProof] = useState(true);
  const [undeliverableAction, setUndeliverableAction] = useState<UndeliverableAction>("return");

  const [selfDeliveryEnabled, setSelfDeliveryEnabled] = useState(false);
  const [selfFeeUsd, setSelfFeeUsd] = useState("");
  const [selfFreeOverUsd, setSelfFreeOverUsd] = useState("");
  const [selfEtaMinutes, setSelfEtaMinutes] = useState("120");
  const [selfWindowNote, setSelfWindowNote] = useState("");
  const [serviceMinutesPerStop, setServiceMinutesPerStop] = useState("5");
  const [averageSpeedMph, setAverageSpeedMph] = useState("22");

  function hydrateOpsLocal(slug: string) {
    const opsCfg = loadLocalPickupConfig(slug);
    setBusinessProfile(opsCfg.businessProfile);
    setKitchenPacing(loadKitchenPacing(slug));
    setOperatingHours(opsCfg.operatingHours);
    setDateOverrides(opsCfg.dateOverrides);
    setSlotIntervalMinutes(String(opsCfg.slotIntervalMinutes));
    setMaxOrdersPerSlot(String(opsCfg.maxOrdersPerSlot));
    setCutoffMinutesBeforeClose(String(opsCfg.cutoffMinutesBeforeClose));
    setMaxAdvanceDays(String(opsCfg.maxAdvanceDays));
    setHoldWindowMinutes(String(opsCfg.holdWindowMinutes));
    setStoreTimezone(opsCfg.storeTimezone);
    setCurbsideEnabled(opsCfg.curbsideEnabled);
    setParkingInstructions(opsCfg.parkingInstructions);
    setKitchenContactPhone(opsCfg.contactPhone);
    setContactSmsEnabled(opsCfg.contactSmsEnabled);
    setPerishableSlaMinutes(String(opsCfg.perishableSlaMinutes));
  }

  function hydrate(cfg: LocalCommerceConfigSummary) {
    setSummary(cfg);
    setSandboxMode(cfg.sandbox_mode);
    setCustomerId(cfg.customer_id ?? "");
    const p = cfg.policy ?? DEFAULT_POLICY;
    setEnabled(p.enabled);
    setPickupEnabled(p.pickup_enabled);
    setPickupInstructions(p.pickup_instructions ?? "");
    setPickupPrepMinutes(String(p.pickup_prep_minutes ?? 15));
    setStoreHoursNote(p.store_hours_note ?? "");
    setRoboCourierMode(p.robo_courier_mode);
    setZipPrefixes((p.allowed_postal_prefixes ?? []).join(", "));
    setMaxRadius(String(p.max_radius_miles || 10));
    setFlatFeeUsd(centsToUsdInput(p.flat_customer_fee_cents));
    setFreeOverUsd(centsToUsdInput(p.free_delivery_over_cents));
    setMaxSurgeUsd(centsToUsdInput(p.max_courier_fee_cents) || "35.00");
    setPinAboveUsd(centsToUsdInput(p.require_pin_above_cents) || "100.00");
    setSigAboveUsd(centsToUsdInput(p.require_signature_above_cents));
    setRequirePhotoProof(p.require_photo_proof ?? true);
    setUndeliverableAction(p.undeliverable_action ?? "return");
    setSelfDeliveryEnabled(Boolean(p.self_delivery_enabled));
    setSelfFeeUsd(centsToUsdInput(p.self_delivery_fee_cents));
    setSelfFreeOverUsd(centsToUsdInput(p.self_delivery_free_over_cents));
    setSelfEtaMinutes(String(p.self_delivery_eta_minutes || 120));
    setSelfWindowNote(p.self_delivery_window_note ?? "");
    setServiceMinutesPerStop(String(p.service_minutes_per_stop ?? 5));
    setAverageSpeedMph(String(p.average_speed_mph || 22));
    if (cfg.pickup_address) {
      const a = cfg.pickup_address;
      setAddr({
        name: a.name || "", company: a.company ?? "", street1: a.street1 || "",
        street2: a.street2 ?? "", city: a.city || "", stateCode: a.state || "",
        zip: a.zip || "", country: a.country || "US", phone: a.phone ?? "",
        depotLat: typeof a.lat === "number" ? String(a.lat) : "",
        depotLng: typeof a.lng === "number" ? String(a.lng) : "",
      });
    }
  }

  useEffect(() => {
    if (!activeSlug) return;
    let mounted = true;
    hydrateOpsLocal(activeSlug);
    setLoading(true);
    void getLocalCommerceConfig(activeSlug)
      .then((cfg) => { if (mounted) hydrate(cfg); })
      .catch(() => null)
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [activeSlug]);

  const draftOpsConfig = useMemo<LocalPickupConfig>(() => {
    const parsedHold = Number.parseInt(holdWindowMinutes || "", 10);
    const profileDefaults = getBusinessProfileCopy(businessProfile);
    const resolvedHold = Number.isFinite(parsedHold) && parsedHold >= 5
      ? parsedHold
      : profileDefaults.defaultHoldWindowMinutes;
    const resolvedPerishableSla = businessProfile === "restaurant_kitchen" || businessProfile === "grocery_market"
      ? Math.min(240, Math.max(5, resolvedHold))
      : Number.parseInt(perishableSlaMinutes || "30", 10) || 30;
    return {
      ...DEFAULT_LOCAL_PICKUP_CONFIG,
      businessProfile,
      operatingHours,
      dateOverrides,
      enabled: pickupEnabled,
      basePrepMinutes: parseNonNegInt(pickupPrepMinutes, 15),
      slotIntervalMinutes: Number.parseInt(slotIntervalMinutes || "15", 10) || 15,
      maxOrdersPerSlot: Number.parseInt(maxOrdersPerSlot || "8", 10) || 8,
      cutoffMinutesBeforeClose: parseNonNegInt(cutoffMinutesBeforeClose, 20),
      maxAdvanceDays: Number.parseInt(maxAdvanceDays || "7", 10) || 7,
      holdWindowMinutes: resolvedHold,
      storeTimezone,
      curbsideEnabled,
      pickupAddress: formatAddressLine(addr),
      parkingInstructions,
      contactPhone: kitchenContactPhone.trim() || addr.phone.trim(),
      contactSmsEnabled,
      perishableSlaMinutes: resolvedPerishableSla,
    };
  }, [
    businessProfile, operatingHours, dateOverrides, pickupEnabled, pickupPrepMinutes,
    slotIntervalMinutes, maxOrdersPerSlot, cutoffMinutesBeforeClose, maxAdvanceDays,
    holdWindowMinutes, storeTimezone, curbsideEnabled, addr, parkingInstructions,
    kitchenContactPhone, contactSmsEnabled, perishableSlaMinutes,
  ]);

  const liveEtaPreview = useMemo(
    () => computeAsapPickupEta(draftOpsConfig, kitchenPacing),
    [draftOpsConfig, kitchenPacing],
  );

  if (!activeSlug) return null;

  const webhookPath = resolveBackendPath(
    `/v1/cms/sites/${encodeURIComponent(activeSlug)}/ops/local-commerce/webhook/uber`,
  );
  const fullWebhookUrl =
    typeof window !== "undefined" && webhookPath.startsWith("/")
      ? `${window.location.origin}${webhookPath}`
      : webhookPath;

  const effectiveContactPhone = kitchenContactPhone.trim() || addr.phone.trim();
  const contactPhoneValid = !effectiveContactPhone || Boolean(buildSafeTelHref(effectiveContactPhone));
  const profileCopy = getBusinessProfileCopy(businessProfile);

  function handleSelectBusinessProfile(nextProfile: LocalBusinessProfile) {
    const nextCopy = getBusinessProfileCopy(nextProfile);
    setBusinessProfile(nextProfile);
    setHoldWindowMinutes(String(nextCopy.defaultHoldWindowMinutes));
    setMaxAdvanceDays(String(nextCopy.defaultMaxAdvanceDays));
    if (activeSlug) {
      saveLocalPickupConfig(activeSlug, {
        businessProfile: nextProfile,
        holdWindowMinutes: nextCopy.defaultHoldWindowMinutes,
        maxAdvanceDays: nextCopy.defaultMaxAdvanceDays,
      });
    }
    toast({ kind: "info", title: `Business profile set to ${nextCopy.label}` });
  }

  function handleAddClosedDateOverride(dateStr: string, label: string) {
    setDateOverrides((prev) => {
      const next: DateHoursOverrides = { ...prev, [dateStr]: { closed: true, label } };
      if (activeSlug) saveLocalPickupConfig(activeSlug, { dateOverrides: next });
      return next;
    });
    toast({ kind: "info", title: `Added closed date override for ${dateStr}` });
  }

  function handleRemoveDateOverride(dateStr: string) {
    setDateOverrides((prev) => {
      const next = { ...prev };
      delete next[dateStr];
      if (activeSlug) saveLocalPickupConfig(activeSlug, { dateOverrides: next });
      return next;
    });
    toast({ kind: "info", title: `Removed date override for ${dateStr}` });
  }

  function handleSelectPacingMode(mode: KitchenPacingMode) {
    if (!activeSlug) return;
    const saved = saveKitchenPacing(activeSlug, {
      mode,
      allowScheduledWhilePaused: kitchenPacing.allowScheduledWhilePaused,
      pausedReason: kitchenPacing.pausedReason,
    });
    setKitchenPacing(saved);
    const preset = KITCHEN_PACING_PRESETS.find((p) => p.mode === mode);
    toast({ kind: mode === "paused" ? "info" : "success", title: `${profileCopy.pacingTitle} set to ${preset?.label ?? mode}` });
  }

  function handlePausedScheduledToggle(allow: boolean) {
    if (!activeSlug) return;
    setKitchenPacing(saveKitchenPacing(activeSlug, { allowScheduledWhilePaused: allow }));
  }

  function fillInHousePreset() {
    setSelfDeliveryEnabled(true);
    setPickupEnabled(true);
    setCurbsideEnabled(true);
    setPickupPrepMinutes("15");
    if (!selfFeeUsd.trim()) setSelfFeeUsd("5.00");
    if (!selfFreeOverUsd.trim()) setSelfFreeOverUsd("100.00");
    if (!selfWindowNote.trim()) setSelfWindowNote("Same-day local run · 2:00 PM – 6:00 PM");
    if (!parkingInstructions.trim()) {
      setParkingInstructions("Pull into curbside spots 1–3 by the side entrance and tap I'm Here.");
    }
    setAddr((prev) => ({
      ...prev,
      name: prev.name.trim() || "Kitchen & Dispatch Counter",
      street1: prev.street1.trim() || "100 Market St",
      city: prev.city.trim() || "San Francisco",
      stateCode: prev.stateCode.trim() || "CA",
      zip: prev.zip.trim() || "94105",
      phone: prev.phone.trim() || "+14155550100",
      depotLat: prev.depotLat.trim() || "37.7936",
      depotLng: prev.depotLng.trim() || "-122.3965",
    }));
    if (!kitchenContactPhone.trim()) setKitchenContactPhone("+14155550100");
    if (!storeHoursNote.trim()) setStoreHoursNote("Daily 10:00 AM – 8:00 PM");
    toast({ kind: "info", title: "Local Kitchen & In-House Delivery preset filled" });
  }

  function fillSandboxPreset() {
    setSandboxMode(true);
    setRoboCourierMode(true);
    setEnabled(true);
    setPickupEnabled(true);
    setCustomerId((prev) => prev || "sandbox_sim_store");
    setClientId("sandbox_sim_client_demo");
    setClientSecret("sandbox_sim_secret_demo");
    setWebhookKey("whsec_sandbox_local_demo");
    setAddr((prev) => ({
      ...prev,
      name: prev.name.trim() || "Store Dispatch Desk",
      street1: prev.street1.trim() || "100 Market St",
      city: prev.city.trim() || "San Francisco",
      stateCode: prev.stateCode.trim() || "CA",
      zip: prev.zip.trim() || "94105",
      phone: prev.phone.trim() || "+14155550100",
    }));
    if (!storeHoursNote.trim()) setStoreHoursNote("Daily 10:00 AM – 7:00 PM");
    toast({ kind: "info", title: "Sandbox simulator preset filled" });
  }

  function handleUseCurrentGps() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      toast({ kind: "error", title: "Geolocation is unavailable in this browser." });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        patchAddr({ depotLat: pos.coords.latitude.toFixed(6), depotLng: pos.coords.longitude.toFixed(6) });
        toast({ kind: "success", title: "Depot GPS coordinates populated" });
      },
      (err) => { toast({ kind: "error", title: "GPS lookup failed", description: err.message }); },
      { timeout: 8000 },
    );
  }

  async function handleCopyParcelShipFrom() {
    if (!activeSlug) return;
    try {
      const cfg = await getByocShippingConfig(activeSlug);
      const sf = cfg.ship_from;
      if (!sf || !sf.street1?.trim()) {
        toast({
          kind: "info",
          title: "No parcel ship-from address saved",
          description: "Save a Ship-From address in BYOC Parcel Shipping above first.",
        });
        return;
      }
      setAddr((prev) => ({
        name: sf.name || prev.name,
        company: sf.company ?? "",
        street1: sf.street1,
        street2: sf.street2 ?? "",
        city: sf.city,
        stateCode: sf.state,
        zip: sf.zip,
        country: sf.country || "US",
        phone: sf.phone || prev.phone,
        depotLat: typeof sf.lat === "number" ? String(sf.lat) : prev.depotLat,
        depotLng: typeof sf.lng === "number" ? String(sf.lng) : prev.depotLng,
      }));
      if (sf.phone && !kitchenContactPhone.trim()) setKitchenContactPhone(sf.phone);
      toast({ kind: "success", title: "Copied from Parcel Ship-From address" });
    } catch (err) {
      toast({
        kind: "error",
        title: "Failed to load Parcel Ship-From address",
        description: err instanceof Error ? err.message : undefined,
      });
    }
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!activeSlug) return;
    let parsedLat: number | undefined;
    let parsedLng: number | undefined;
    if (addr.depotLat.trim() || addr.depotLng.trim()) {
      const la = Number.parseFloat(addr.depotLat.trim());
      const ln = Number.parseFloat(addr.depotLng.trim());
      if (!Number.isFinite(la) || !Number.isFinite(ln) || la < -90 || la > 90 || ln < -180 || ln > 180) {
        toast({
          kind: "error",
          title: "Invalid Depot Coordinates",
          description: "Enter both latitude (-90..90) and longitude (-180..180), or leave both blank.",
        });
        return;
      }
      parsedLat = la;
      parsedLng = ln;
    }

    const { operatingHours: _preserveHours, ...opsPatch } = draftOpsConfig;
    saveLocalPickupConfig(activeSlug, opsPatch);
    saveKitchenPacing(activeSlug, kitchenPacing);

    setSaving(true);
    try {
      const prefixes = zipPrefixes.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean);
      const saved = await saveLocalCommerceConfig(activeSlug, {
        sandbox_mode: sandboxMode,
        customer_id: customerId.trim() || undefined,
        client_id: clientId.trim() || undefined,
        client_secret: clientSecret.trim() || undefined,
        webhook_signing_key: webhookKey.trim() || undefined,
        pickup_address: {
          name: addr.name.trim() || "Storefront Pickup",
          company: addr.company.trim() || undefined,
          street1: addr.street1.trim(),
          street2: addr.street2.trim() || undefined,
          city: addr.city.trim(),
          state: addr.stateCode.trim(),
          zip: addr.zip.trim(),
          country: addr.country.trim() || "US",
          phone: addr.phone.trim() || undefined,
          lat: parsedLat,
          lng: parsedLng,
        },
        policy: {
          enabled,
          pickup_enabled: pickupEnabled,
          pickup_instructions: pickupInstructions.trim() || null,
          pickup_prep_minutes: parseNonNegInt(pickupPrepMinutes, 15),
          max_radius_miles: Math.max(0.5, Number.parseFloat(maxRadius || "10") || 10),
          allowed_postal_prefixes: prefixes,
          flat_customer_fee_cents: usdInputToCents(flatFeeUsd),
          free_delivery_over_cents: usdInputToCents(freeOverUsd),
          max_courier_fee_cents: usdInputToCents(maxSurgeUsd) ?? 3500,
          require_pin_above_cents: usdInputToCents(pinAboveUsd) ?? 0,
          require_signature_above_cents: usdInputToCents(sigAboveUsd),
          require_photo_proof: requirePhotoProof,
          undeliverable_action: undeliverableAction,
          store_hours_note: storeHoursNote.trim() || null,
          robo_courier_mode: roboCourierMode,
          self_delivery_enabled: selfDeliveryEnabled,
          self_delivery_fee_cents: usdInputToCents(selfFeeUsd),
          self_delivery_free_over_cents: usdInputToCents(selfFreeOverUsd),
          self_delivery_eta_minutes: Math.max(15, Number.parseInt(selfEtaMinutes || "120", 10) || 120),
          self_delivery_window_note: selfWindowNote.trim() || null,
          service_minutes_per_stop: parseNonNegInt(serviceMinutesPerStop, 5),
          average_speed_mph: Math.max(5, Number.parseFloat(averageSpeedMph || "22") || 22),
        },
      });
      hydrate(saved);
      setClientId("");
      setClientSecret("");
      setWebhookKey("");
      toast({ kind: "success", title: "Local Commerce, Kitchen Pacing & Delivery settings saved" });
    } catch (err) {
      toast({
        kind: "error",
        title: "Failed to save Local Commerce settings",
        description: err instanceof Error ? err.message : "Check fields and retry.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!activeSlug) return;
    setSaving(true);
    try {
      await deleteLocalCommerceConfig(activeSlug);
      setSummary(null);
      setEnabled(false);
      setPickupEnabled(false);
      setSelfDeliveryEnabled(false);
      patchAddr({ depotLat: "", depotLng: "" });
      setCustomerId("");
      setClientId("");
      setClientSecret("");
      setWebhookKey("");
      toast({ kind: "info", title: "Local Commerce disconnected" });
    } catch (err) {
      toast({
        kind: "error",
        title: "Disconnect failed",
        description: err instanceof Error ? err.message : "Unable to remove config",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="overflow-hidden">
      <CardHeader
        title={`${t("console.ext.settings.localCommerce")} — ${profileCopy.pacingTitle}`}
        description="Manage business profile defaults, live prep pacing, multi-day pickup slots, holiday closures, curbside handoff, and zero-fee local delivery."
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone="neutral">{profileCopy.shortLabel}</Badge>
            {selfDeliveryEnabled && <Badge tone="success">Own Fleet Active</Badge>}
            {summary?.uber_connected ? (
              <Badge tone="success">Uber Direct {summary.sandbox_mode ? "Sandbox" : "Live"}</Badge>
            ) : !selfDeliveryEnabled ? (
              <Badge tone="neutral">{loading ? t("common.loading") : t("console.ext.connect.badgeNotConnected")}</Badge>
            ) : null}
            {pickupEnabled && <Badge tone="primary">Pickup Active</Badge>}
            {curbsideEnabled && <Badge tone="primary">Curbside On</Badge>}
          </div>
        }
      />
      <CardBody className="min-w-0 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/30 p-3 text-xs">
          <div className="flex min-w-0 items-start gap-2.5">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <div className="min-w-0">
              <strong>Built for Local Shops, Kitchens, Markets &amp; Studios:</strong> Zero third-party commission on
              store pickup, curbside handoff, and your own local delivery routes.
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant="outline" className={MOBILE_TAP} onClick={fillInHousePreset}>
              <Truck className="h-3.5 w-3.5" aria-hidden="true" />
              Fill Kitchen / In-House Demo
            </Button>
            <Button type="button" size="sm" variant="outline" className={MOBILE_TAP} onClick={fillSandboxPreset}>
              <Zap className="h-3.5 w-3.5" aria-hidden="true" />
              Fill Uber Simulator
            </Button>
            <Link
              to={ROUTES.consoleDeliveryRoutes}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted sm:min-h-8"
            >
              <Navigation className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Open Route Planner
            </Link>
          </div>
        </div>

        <form onSubmit={handleSave} className="min-w-0 space-y-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-background p-3 text-xs">
              <input type="checkbox" checked={pickupEnabled} onChange={(e) => setPickupEnabled(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 rounded border-input" />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 font-semibold text-foreground">
                  <Store className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  In-Store &amp; Curbside Pickup
                </div>
                <div className="text-muted-foreground">Free pickup with live prep ETAs, scheduled slots, and 1-tap arrival check-in.</div>
              </div>
            </label>

            <label className="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-background p-3 text-xs">
              <input type="checkbox" checked={selfDeliveryEnabled} onChange={(e) => setSelfDeliveryEnabled(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 rounded border-input" />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 font-semibold text-foreground">
                  <Truck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  In-House Local Delivery
                </div>
                <div className="text-muted-foreground">Deliver locally with your own vehicle &amp; multi-stop routes. $0 courier fees.</div>
              </div>
            </label>

            <label className="flex min-h-11 cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-background p-3 text-xs">
              <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 rounded border-input" />
              <div className="min-w-0">
                <div className="font-semibold text-foreground">{t("console.ext.orders.uberDirect")}</div>
                <div className="text-muted-foreground">Optional third-party 1-hour courier quotes via your own Uber Direct org.</div>
              </div>
            </label>
          </div>

          <SettingsLocalCommerceOpsSection
            businessProfile={businessProfile}
            onSelectBusinessProfile={handleSelectBusinessProfile}
            kitchenPacing={kitchenPacing}
            onSelectPacingMode={handleSelectPacingMode}
            onToggleAllowScheduledWhilePaused={handlePausedScheduledToggle}
            onChangePausedReason={(reason) => setKitchenPacing((prev) => ({ ...prev, pausedReason: reason }))}
            onBlurPausedReason={() => {
              if (activeSlug) setKitchenPacing(saveKitchenPacing(activeSlug, { pausedReason: kitchenPacing.pausedReason }));
            }}
            liveEtaPreview={liveEtaPreview}
            pickupPrepMinutes={pickupPrepMinutes}
            setPickupPrepMinutes={setPickupPrepMinutes}
            slotIntervalMinutes={slotIntervalMinutes}
            setSlotIntervalMinutes={setSlotIntervalMinutes}
            maxOrdersPerSlot={maxOrdersPerSlot}
            setMaxOrdersPerSlot={setMaxOrdersPerSlot}
            cutoffMinutesBeforeClose={cutoffMinutesBeforeClose}
            setCutoffMinutesBeforeClose={setCutoffMinutesBeforeClose}
            maxAdvanceDays={maxAdvanceDays}
            setMaxAdvanceDays={setMaxAdvanceDays}
            holdWindowMinutes={holdWindowMinutes}
            setHoldWindowMinutes={setHoldWindowMinutes}
            storeTimezone={storeTimezone}
            setStoreTimezone={setStoreTimezone}
            dateOverrides={dateOverrides}
            onAddClosedDateOverride={handleAddClosedDateOverride}
            onRemoveDateOverride={handleRemoveDateOverride}
            curbsideEnabled={curbsideEnabled}
            setCurbsideEnabled={setCurbsideEnabled}
            parkingInstructions={parkingInstructions}
            setParkingInstructions={setParkingInstructions}
            kitchenContactPhone={kitchenContactPhone}
            setKitchenContactPhone={setKitchenContactPhone}
            contactSmsEnabled={contactSmsEnabled}
            setContactSmsEnabled={setContactSmsEnabled}
            contactPhoneValid={contactPhoneValid}
          />

          {selfDeliveryEnabled && (
            <div className="space-y-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-foreground">
                <span>In-House Delivery &amp; Fleet Optimization Policy</span>
                <Link to={ROUTES.consoleDeliveryRoutes} className="inline-flex min-h-11 items-center text-primary hover:underline sm:min-h-0">
                  Plan &amp; Dispatch Routes →
                </Link>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Self-Delivery Flat Fee (USD)" htmlFor="lc-self-fee">
                  <Input id="lc-self-fee" className={MOBILE_INPUT} placeholder="e.g. 5.00 (0 = Free)" value={selfFeeUsd} onChange={(e) => setSelfFeeUsd(e.target.value)} />
                </Field>
                <Field label="Free Self-Delivery Over (USD)" htmlFor="lc-self-free-over">
                  <Input id="lc-self-free-over" className={MOBILE_INPUT} placeholder="e.g. 100.00" value={selfFreeOverUsd} onChange={(e) => setSelfFreeOverUsd(e.target.value)} />
                </Field>
                <Field label="Delivery Window Note" htmlFor="lc-self-window">
                  <Input id="lc-self-window" className={MOBILE_INPUT} placeholder="Daily local run · 2 PM – 6 PM" value={selfWindowNote} onChange={(e) => setSelfWindowNote(e.target.value)} />
                </Field>
                <Field label="Estimated ETA (Minutes)" htmlFor="lc-self-eta">
                  <Input id="lc-self-eta" className={MOBILE_INPUT} type="number" min={15} max={10080} value={selfEtaMinutes} onChange={(e) => setSelfEtaMinutes(e.target.value)} />
                </Field>
                <Field label="Service Time Per Stop (Minutes)" htmlFor="lc-self-svc-min">
                  <Input id="lc-self-svc-min" className={MOBILE_INPUT} type="number" min={0} max={120} value={serviceMinutesPerStop} onChange={(e) => setServiceMinutesPerStop(e.target.value)} />
                </Field>
                <Field label="Avg Local Speed (MPH)" htmlFor="lc-self-mph">
                  <Input id="lc-self-mph" className={MOBILE_INPUT} type="number" min={5} max={80} value={averageSpeedMph} onChange={(e) => setAverageSpeedMph(e.target.value)} />
                </Field>
              </div>
            </div>
          )}

          {(enabled || Boolean(summary?.uber_connected)) && (
            <SettingsLocalCommerceUberSection
              enabled={enabled} summary={summary} sandboxMode={sandboxMode} setSandboxMode={setSandboxMode}
              roboCourierMode={roboCourierMode} setRoboCourierMode={setRoboCourierMode}
              customerId={customerId} setCustomerId={setCustomerId} clientId={clientId} setClientId={setClientId}
              clientSecret={clientSecret} setClientSecret={setClientSecret} webhookKey={webhookKey} setWebhookKey={setWebhookKey}
              fullWebhookUrl={fullWebhookUrl} flatFeeUsd={flatFeeUsd} setFlatFeeUsd={setFlatFeeUsd}
              freeOverUsd={freeOverUsd} setFreeOverUsd={setFreeOverUsd} maxSurgeUsd={maxSurgeUsd} setMaxSurgeUsd={setMaxSurgeUsd}
              sigAboveUsd={sigAboveUsd} setSigAboveUsd={setSigAboveUsd} requirePhotoProof={requirePhotoProof}
              setRequirePhotoProof={setRequirePhotoProof} undeliverableAction={undeliverableAction} setUndeliverableAction={setUndeliverableAction}
            />
          )}

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <MapPin className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                Pickup Origin Address &amp; Dispatch Contact
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" size="sm" variant="outline" className={MOBILE_TAP} onClick={handleUseCurrentGps} disabled={loading || saving}>
                  <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
                  Use Current GPS
                </Button>
                <Button type="button" size="sm" variant="outline" className={MOBILE_TAP} onClick={handleCopyParcelShipFrom} disabled={loading || saving}>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  Copy from Parcel Ship-From
                </Button>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Contact Name" htmlFor="lc-name" required>
                <Input id="lc-name" className={MOBILE_INPUT} required value={addr.name} onChange={(e) => patchAddr({ name: e.target.value })} />
              </Field>
              <Field label="Store / Company" htmlFor="lc-company">
                <Input id="lc-company" className={MOBILE_INPUT} value={addr.company} onChange={(e) => patchAddr({ company: e.target.value })} />
              </Field>
              <Field label="Pickup Phone (Required for Uber)" htmlFor="lc-phone" required={enabled}>
                <Input id="lc-phone" className={MOBILE_INPUT} type="tel" inputMode="tel" required={enabled} placeholder="+14155550100" value={addr.phone} onChange={(e) => patchAddr({ phone: e.target.value })} />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("store.checkout.address1")} htmlFor="lc-street1" required>
                <Input id="lc-street1" className={MOBILE_INPUT} required value={addr.street1} onChange={(e) => patchAddr({ street1: e.target.value })} />
              </Field>
              <Field label={t("store.checkout.address2")} htmlFor="lc-street2">
                <Input id="lc-street2" className={MOBILE_INPUT} value={addr.street2} onChange={(e) => patchAddr({ street2: e.target.value })} />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <Field label={t("store.checkout.city")} htmlFor="lc-city" required>
                <Input id="lc-city" className={MOBILE_INPUT} required value={addr.city} onChange={(e) => patchAddr({ city: e.target.value })} />
              </Field>
              <Field label={t("store.checkout.region")} htmlFor="lc-state" required>
                <Input id="lc-state" className={MOBILE_INPUT} required value={addr.stateCode} onChange={(e) => patchAddr({ stateCode: e.target.value })} />
              </Field>
              <Field label={t("store.checkout.postalCode")} htmlFor="lc-zip" required>
                <Input id="lc-zip" className={MOBILE_INPUT} required value={addr.zip} onChange={(e) => patchAddr({ zip: e.target.value })} />
              </Field>
              <Field label={t("store.checkout.country")} htmlFor="lc-country" required>
                <Input id="lc-country" className={MOBILE_INPUT} required value={addr.country} onChange={(e) => patchAddr({ country: e.target.value })} />
              </Field>
              <Field label="Depot Lat (GPS)" htmlFor="lc-depot-lat">
                <Input id="lc-depot-lat" className={MOBILE_INPUT} placeholder="37.7936" value={addr.depotLat} onChange={(e) => patchAddr({ depotLat: e.target.value })} />
              </Field>
              <Field label="Depot Lng (GPS)" htmlFor="lc-depot-lng">
                <Input id="lc-depot-lng" className={MOBILE_INPUT} placeholder="-122.3965" value={addr.depotLng} onChange={(e) => patchAddr({ depotLng: e.target.value })} />
              </Field>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Allowed ZIP Prefixes (comma-separated)" htmlFor="lc-zips">
              <Input id="lc-zips" className={MOBILE_INPUT} placeholder="941, 940 (blank = same metro)" value={zipPrefixes} onChange={(e) => setZipPrefixes(e.target.value)} />
            </Field>
            <Field label="Require 4-Digit PIN Above USD" htmlFor="lc-pin-thresh">
              <Input id="lc-pin-thresh" className={MOBILE_INPUT} value={pinAboveUsd} onChange={(e) => setPinAboveUsd(e.target.value)} />
            </Field>
            <Field label="Max Radius (Miles)" htmlFor="lc-radius">
              <Input id="lc-radius" className={MOBILE_INPUT} type="number" min={0.5} step="0.5" value={maxRadius} onChange={(e) => setMaxRadius(e.target.value)} />
            </Field>
            <Field label="Store Hours Note" htmlFor="lc-hours">
              <Input id="lc-hours" className={MOBILE_INPUT} placeholder="Mon–Sat 10:00 AM – 8:00 PM" value={storeHoursNote} onChange={(e) => setStoreHoursNote(e.target.value)} />
            </Field>
            <Field label="Customer Pickup / Delivery Instructions" htmlFor="lc-pickup-notes">
              <Input id="lc-pickup-notes" className={MOBILE_INPUT} placeholder="Ring doorbell at pickup window" value={pickupInstructions} onChange={(e) => setPickupInstructions(e.target.value)} />
            </Field>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button type="submit" size="sm" className={MOBILE_TAP} loading={saving}>
              {t("console.ext.common.saveChanges")}
            </Button>
            {summary?.configured && (
              <Button type="button" size="sm" variant="outline" className={MOBILE_TAP} disabled={saving} onClick={handleDelete}>
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Disconnect
              </Button>
            )}
          </div>
        </form>
      </CardBody>
    </Card>
  );
}
