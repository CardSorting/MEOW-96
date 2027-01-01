// [LAYER: UI]
import type {
  CannedResponseMacro,
  MessengerPresenceSettings,
  OutreachCampaign,
} from "../lib/messaging-outreach.ts";
import type {
  ArrivalCheckinMethod,
  ArrivalCheckinRecord,
  KitchenPacingState,
  LocalPickupConfig,
} from "../lib/local-commerce-ops.ts";
import type { PickSession, StagingLocation } from "../lib/picking-fulfillment.ts";
import type {
  CustodyEvent,
  LastMileServiceContract,
} from "../lib/last-mile-contracts.ts";
import { opsFetch } from "./console.ts";
import { apiFetch, type ApiFetchOptions } from "./http.ts";

function sitePath(slug: string, subPath: string): string {
  return `/v1/cms/sites/${encodeURIComponent(slug)}${subPath}`;
}

function publicGet<T>(slug: string, subPath: string, options: ApiFetchOptions = {}): Promise<T> {
  return apiFetch<T>(sitePath(slug, subPath), {
    ...options,
    method: "GET",
    requireAuth: false,
  });
}

function publicPost<T>(
  slug: string,
  subPath: string,
  body: unknown,
  options: ApiFetchOptions = {},
): Promise<T> {
  return apiFetch<T>(sitePath(slug, subPath), {
    ...options,
    method: "POST",
    requireAuth: false,
    body: JSON.stringify(body),
  });
}

// ---------------------------------------------------------------------------
// 1. Outreach Campaigns, Macros & Messenger Settings
// ---------------------------------------------------------------------------

interface OutreachCampaignsResponse {
  campaigns: OutreachCampaign[];
}

interface OutreachMacrosResponse {
  macros: CannedResponseMacro[];
}

interface MessengerSettingsPayload extends MessengerPresenceSettings {
  supportEmail?: string;
}

export function listOutreachCampaigns(slug: string): Promise<OutreachCampaignsResponse> {
  return opsFetch<OutreachCampaignsResponse>(slug, "/ops/outreach/campaigns", { method: "GET" });
}

export function createOutreachCampaign(
  slug: string,
  campaign: OutreachCampaign,
): Promise<{ campaign: OutreachCampaign }> {
  return opsFetch<{ campaign: OutreachCampaign }>(slug, "/ops/outreach/campaigns", {
    method: "POST",
    body: JSON.stringify(campaign),
  });
}

export function updateOutreachCampaign(
  slug: string,
  campaignId: string,
  patch: Partial<OutreachCampaign>,
): Promise<{ campaign: OutreachCampaign }> {
  return opsFetch<{ campaign: OutreachCampaign }>(
    slug,
    `/ops/outreach/campaigns/${encodeURIComponent(campaignId)}`,
    {
      method: "PUT",
      body: JSON.stringify(patch),
    },
  );
}

export function deleteOutreachCampaign(
  slug: string,
  campaignId: string,
): Promise<{ deleted: boolean }> {
  return opsFetch<{ deleted: boolean }>(
    slug,
    `/ops/outreach/campaigns/${encodeURIComponent(campaignId)}`,
    { method: "DELETE" },
  );
}

export function listOutreachMacros(slug: string): Promise<OutreachMacrosResponse> {
  return opsFetch<OutreachMacrosResponse>(slug, "/ops/outreach/macros", { method: "GET" });
}

export function upsertOutreachMacro(
  slug: string,
  macro: CannedResponseMacro,
): Promise<{ macro: CannedResponseMacro }> {
  return opsFetch<{ macro: CannedResponseMacro }>(slug, "/ops/outreach/macros", {
    method: "POST",
    body: JSON.stringify(macro),
  });
}

export function deleteOutreachMacro(
  slug: string,
  macroId: string,
): Promise<{ deleted: boolean }> {
  return opsFetch<{ deleted: boolean }>(
    slug,
    `/ops/outreach/macros/${encodeURIComponent(macroId)}`,
    { method: "DELETE" },
  );
}

export function getMessengerSettings(slug: string): Promise<MessengerSettingsPayload> {
  return opsFetch<MessengerSettingsPayload>(slug, "/ops/messenger/settings", { method: "GET" });
}

export function saveMessengerSettingsRemote(
  slug: string,
  settings: MessengerSettingsPayload,
): Promise<MessengerSettingsPayload> {
  return opsFetch<MessengerSettingsPayload>(slug, "/ops/messenger/settings", {
    method: "PUT",
    body: JSON.stringify(settings),
  });
}

export function getPublicMessengerConfig(
  slug: string,
  options?: ApiFetchOptions,
): Promise<MessengerSettingsPayload> {
  return publicGet<MessengerSettingsPayload>(slug, "/messenger/public", options);
}

// ---------------------------------------------------------------------------
// 2. Local Commerce Pacing, Slots & Curbside Arrival Check-ins
// ---------------------------------------------------------------------------

interface LocalCommercePacingPayload {
  config: LocalPickupConfig;
  pacing: KitchenPacingState;
}

interface PublicLocalCommerceStatusResponse {
  config: LocalPickupConfig;
  pacing: KitchenPacingState;
  asapEtaMinutes?: number | null;
}

interface LocalCommerceSlotsResponse {
  countsBySlotIso: Record<string, number>;
}

interface ArrivalCheckinRequest {
  customerName?: string;
  method?: ArrivalCheckinMethod;
  vehicleNote?: string;
  spotNumber?: string;
}

export function getLocalCommercePacing(slug: string): Promise<LocalCommercePacingPayload> {
  return opsFetch<LocalCommercePacingPayload>(slug, "/ops/local-commerce/pacing", {
    method: "GET",
  });
}

export function saveLocalCommercePacing(
  slug: string,
  payload: LocalCommercePacingPayload,
): Promise<LocalCommercePacingPayload> {
  return opsFetch<LocalCommercePacingPayload>(slug, "/ops/local-commerce/pacing", {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export function getPublicLocalCommerceStatus(
  slug: string,
  options?: ApiFetchOptions,
): Promise<PublicLocalCommerceStatusResponse> {
  return publicGet<PublicLocalCommerceStatusResponse>(slug, "/local-commerce/status", options);
}

export function getPublicLocalCommerceSlots(
  slug: string,
  date?: string,
  options?: ApiFetchOptions,
): Promise<LocalCommerceSlotsResponse> {
  const query = date ? `?date=${encodeURIComponent(date)}` : "";
  return publicGet<LocalCommerceSlotsResponse>(slug, `/local-commerce/slots${query}`, options);
}

export function listLocalArrivalCheckins(
  slug: string,
): Promise<{ checkins: ArrivalCheckinRecord[] }> {
  return opsFetch<{ checkins: ArrivalCheckinRecord[] }>(slug, "/ops/local-commerce/checkins", {
    method: "GET",
  });
}

export function submitPublicArrivalCheckin(
  slug: string,
  orderId: string,
  payload: ArrivalCheckinRequest,
  options?: ApiFetchOptions,
): Promise<{ checkin: ArrivalCheckinRecord }> {
  return publicPost<{ checkin: ArrivalCheckinRecord }>(
    slug,
    `/orders/${encodeURIComponent(orderId)}/arrival-checkin`,
    payload,
    options,
  );
}

export function acknowledgeLocalArrivalCheckin(
  slug: string,
  orderId: string,
): Promise<{ checkin: ArrivalCheckinRecord }> {
  return opsFetch<{ checkin: ArrivalCheckinRecord }>(
    slug,
    `/ops/local-commerce/checkins/${encodeURIComponent(orderId)}/ack`,
    { method: "POST", body: JSON.stringify({}) },
  );
}

export function completeLocalArrivalCheckin(
  slug: string,
  orderId: string,
): Promise<{ checkin: ArrivalCheckinRecord }> {
  return opsFetch<{ checkin: ArrivalCheckinRecord }>(
    slug,
    `/ops/local-commerce/checkins/${encodeURIComponent(orderId)}/complete`,
    { method: "POST", body: JSON.stringify({}) },
  );
}

// ---------------------------------------------------------------------------
// 3. Associate Picking & Staging
// ---------------------------------------------------------------------------

export function listPickingSessionsRemote(slug: string): Promise<{ sessions: PickSession[] }> {
  return opsFetch<{ sessions: PickSession[] }>(slug, "/ops/picking/sessions", { method: "GET" });
}

export function createPickingSessionRemote(
  slug: string,
  session: PickSession,
): Promise<{ session: PickSession }> {
  return opsFetch<{ session: PickSession }>(slug, "/ops/picking/sessions", {
    method: "POST",
    body: JSON.stringify(session),
  });
}

export function updatePickingSessionRemote(
  slug: string,
  orderId: string,
  session: Partial<PickSession>,
): Promise<{ session: PickSession }> {
  return opsFetch<{ session: PickSession }>(
    slug,
    `/ops/picking/sessions/${encodeURIComponent(orderId)}`,
    {
      method: "PUT",
      body: JSON.stringify(session),
    },
  );
}

export function stagePickingSessionRemote(
  slug: string,
  orderId: string,
  staging: StagingLocation,
): Promise<{ session: PickSession }> {
  return opsFetch<{ session: PickSession }>(
    slug,
    `/ops/picking/sessions/${encodeURIComponent(orderId)}/stage`,
    {
      method: "POST",
      body: JSON.stringify(staging),
    },
  );
}

// ---------------------------------------------------------------------------
// 4. Binding Last-Mile Service Contracts & Chain-of-Custody
// ---------------------------------------------------------------------------

export function listLastMileContractsRemote(
  slug: string,
): Promise<{ contracts: LastMileServiceContract[] }> {
  return opsFetch<{ contracts: LastMileServiceContract[] }>(slug, "/ops/last-mile/contracts", {
    method: "GET",
  });
}

export function createLastMileContractRemote(
  slug: string,
  contract: LastMileServiceContract,
): Promise<{ contract: LastMileServiceContract }> {
  return opsFetch<{ contract: LastMileServiceContract }>(slug, "/ops/last-mile/contracts", {
    method: "POST",
    body: JSON.stringify(contract),
  });
}

export function getLastMileContractRemote(
  slug: string,
  contractId: string,
): Promise<{ contract: LastMileServiceContract }> {
  return opsFetch<{ contract: LastMileServiceContract }>(
    slug,
    `/ops/last-mile/contracts/${encodeURIComponent(contractId)}`,
    { method: "GET" },
  );
}

export function appendCustodyEventRemote(
  slug: string,
  contractId: string,
  event: CustodyEvent,
): Promise<{ contract: LastMileServiceContract }> {
  return opsFetch<{ contract: LastMileServiceContract }>(
    slug,
    `/ops/last-mile/contracts/${encodeURIComponent(contractId)}/custody-events`,
    {
      method: "POST",
      body: JSON.stringify(event),
    },
  );
}

export function getPublicOrderContract(
  slug: string,
  orderId: string,
  options?: ApiFetchOptions,
): Promise<{ contract: LastMileServiceContract }> {
  return publicGet<{ contract: LastMileServiceContract }>(
    slug,
    `/orders/${encodeURIComponent(orderId)}/contract`,
    options,
  );
}

export function createPublicOrderContract(
  slug: string,
  orderId: string,
  contract: LastMileServiceContract,
  options?: ApiFetchOptions,
): Promise<{ contract: LastMileServiceContract }> {
  return publicPost<{ contract: LastMileServiceContract }>(
    slug,
    `/orders/${encodeURIComponent(orderId)}/contract`,
    contract,
    options,
  );
}

