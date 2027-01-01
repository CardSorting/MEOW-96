// [LAYER: UI]
import {
  createOutreachCampaign,
  getLocalCommercePacing,
  getMessengerSettings,
  listLocalArrivalCheckins,
  listOutreachCampaigns,
  listOutreachMacros,
  saveLocalCommercePacing,
  saveMessengerSettingsRemote,
  submitPublicArrivalCheckin,
  updateOutreachCampaign,
  upsertOutreachMacro,
} from "../api/zenith-ops.ts";
import {
  loadArrivalCheckins,
  loadKitchenPacing,
  loadLocalPickupConfig,
  normalizeKitchenPacing,
  normalizeLocalPickupConfig,
  type ArrivalCheckinRecord,
  type KitchenPacingState,
  type LocalPickupConfig,
} from "./local-commerce-ops.ts";
import {
  loadCannedMacros,
  loadOutreachCampaigns,
  loadPresenceSettings,
  saveCannedMacros,
  saveOutreachCampaigns,
  savePresenceSettings,
  type CannedResponseMacro,
  type MessengerPresenceSettings,
  type OutreachCampaign,
} from "./messaging-outreach.ts";

export async function hydrateOutreachFromServer(
  slug: string,
  storage?: Storage | null,
): Promise<{
  campaigns: OutreachCampaign[];
  macros: CannedResponseMacro[];
  presence: MessengerPresenceSettings;
  fromServer: boolean;
}> {
  const fallback = {
    campaigns: loadOutreachCampaigns(slug, storage).data,
    macros: loadCannedMacros(slug, storage).data,
    presence: loadPresenceSettings(slug, storage).data,
    fromServer: false,
  };
  if (typeof fetch === "undefined") return fallback;
  const [campaignsRes, macrosRes, presenceRes] = await Promise.allSettled([
    listOutreachCampaigns(slug),
    listOutreachMacros(slug),
    getMessengerSettings(slug),
  ]);
  let anyServer = false;
  let campaigns = fallback.campaigns;
  let macros = fallback.macros;
  let presence = fallback.presence;
  if (campaignsRes.status === "fulfilled" && Array.isArray(campaignsRes.value?.campaigns)) {
    campaigns = campaignsRes.value.campaigns;
    saveOutreachCampaigns(slug, campaigns, storage);
    anyServer = true;
  }
  if (
    macrosRes.status === "fulfilled" &&
    Array.isArray(macrosRes.value?.macros) &&
    macrosRes.value.macros.length > 0
  ) {
    macros = macrosRes.value.macros;
    saveCannedMacros(slug, macros, storage);
    anyServer = true;
  }
  if (presenceRes.status === "fulfilled" && presenceRes.value) {
    presence = {
      status: presenceRes.value.status ?? presence.status,
      replyTimeLabel: presenceRes.value.replyTimeLabel || presence.replyTimeLabel,
      proactiveGreeting: presenceRes.value.proactiveGreeting || presence.proactiveGreeting,
      proactiveEnabled:
        typeof presenceRes.value.proactiveEnabled === "boolean"
          ? presenceRes.value.proactiveEnabled
          : presence.proactiveEnabled,
    };
    savePresenceSettings(slug, presence, storage);
    anyServer = true;
  }
  return { campaigns, macros, presence, fromServer: anyServer };
}

export async function syncOutreachCampaignToServer(
  slug: string,
  campaign: OutreachCampaign,
  mode: "create" | "update" = "update",
): Promise<boolean> {
  if (typeof fetch === "undefined") return false;
  try {
    if (mode === "create") await createOutreachCampaign(slug, campaign);
    else await updateOutreachCampaign(slug, campaign.id, campaign);
    return true;
  } catch {
    return false;
  }
}

export async function syncOutreachMacroToServer(
  slug: string,
  macro: CannedResponseMacro,
): Promise<boolean> {
  if (typeof fetch === "undefined") return false;
  try {
    await upsertOutreachMacro(slug, macro);
    return true;
  } catch {
    return false;
  }
}

export async function syncPresenceSettingsToServer(
  slug: string,
  settings: MessengerPresenceSettings,
): Promise<boolean> {
  if (typeof fetch === "undefined") return false;
  try {
    await saveMessengerSettingsRemote(slug, settings);
    return true;
  } catch {
    return false;
  }
}

export async function hydrateLocalCommerceOpsFromServer(storeSlug: string): Promise<{
  config: LocalPickupConfig;
  pacing: KitchenPacingState;
  checkins: ArrivalCheckinRecord[];
  fromServer: boolean;
}> {
  const fallback = {
    config: loadLocalPickupConfig(storeSlug),
    pacing: loadKitchenPacing(storeSlug),
    checkins: loadArrivalCheckins(storeSlug),
    fromServer: false,
  };
  if (typeof fetch === "undefined") return fallback;
  const [pacingRes, checkinsRes] = await Promise.allSettled([
    getLocalCommercePacing(storeSlug),
    listLocalArrivalCheckins(storeSlug),
  ]);
  let fromServer = false;
  let config = fallback.config;
  let pacing = fallback.pacing;
  let checkins = fallback.checkins;
  if (pacingRes.status === "fulfilled" && pacingRes.value) {
    config = normalizeLocalPickupConfig(pacingRes.value.config);
    pacing = normalizeKitchenPacing(pacingRes.value.pacing);
    if (typeof window !== "undefined" && window.localStorage) {
      try {
        window.localStorage.setItem(`galxai_local_ops_v1:${storeSlug}:config`, JSON.stringify(config));
        window.localStorage.setItem(`galxai_local_ops_v1:${storeSlug}:pacing`, JSON.stringify(pacing));
      } catch {
        // ignore storage quota errors
      }
    }
    fromServer = true;
  }
  if (checkinsRes.status === "fulfilled" && Array.isArray(checkinsRes.value?.checkins)) {
    checkins = checkinsRes.value.checkins;
    if (typeof window !== "undefined" && window.localStorage) {
      try {
        window.localStorage.setItem(
          `galxai_local_ops_v1:${storeSlug}:checkins`,
          JSON.stringify(checkins.slice(0, 200)),
        );
      } catch {
        // ignore storage quota errors
      }
    }
    fromServer = true;
  }
  return { config, pacing, checkins, fromServer };
}

export async function syncLocalCommercePacingToServer(
  storeSlug: string,
  config: LocalPickupConfig,
  pacing: KitchenPacingState,
): Promise<boolean> {
  if (typeof fetch === "undefined") return false;
  try {
    await saveLocalCommercePacing(storeSlug, { config, pacing });
    return true;
  } catch {
    return false;
  }
}

export async function syncArrivalCheckinToServer(
  storeSlug: string,
  record: ArrivalCheckinRecord,
): Promise<boolean> {
  if (typeof fetch === "undefined") return false;
  try {
    await submitPublicArrivalCheckin(storeSlug, record.orderId, {
      customerName: record.customerName,
      method: record.method,
      vehicleNote: record.vehicleNote,
      spotNumber: record.spotNumber,
    });
    return true;
  } catch {
    return false;
  }
}
