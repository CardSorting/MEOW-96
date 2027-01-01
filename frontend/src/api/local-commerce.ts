// [LAYER: UI]
import { opsDeleteJson, opsFetch, opsPatchJson, opsPostJson, opsPutJson } from "./console.ts";
import { apiFetch } from "./http.ts";
import type { ByocShipFromAddress } from "./shipping.ts";
import type { CmsShipmentRecord } from "../types/galx.ts";

export type UndeliverableAction = "return" | "leave_at_door";

export interface LocalDeliveryPolicy {
  enabled: boolean;
  pickup_enabled: boolean;
  pickup_instructions?: string | null;
  pickup_prep_minutes: number;
  max_radius_miles: number;
  allowed_postal_prefixes: string[];
  flat_customer_fee_cents?: number | null;
  free_delivery_over_cents?: number | null;
  max_courier_fee_cents: number;
  require_pin_above_cents: number;
  require_photo_proof: boolean;
  require_signature_above_cents?: number | null;
  undeliverable_action: UndeliverableAction;
  store_hours_note?: string | null;
  robo_courier_mode: boolean;
  self_delivery_enabled?: boolean;
  self_delivery_fee_cents?: number | null;
  self_delivery_free_over_cents?: number | null;
  self_delivery_eta_minutes?: number;
  self_delivery_window_note?: string | null;
  service_minutes_per_stop?: number;
  average_speed_mph?: number;
}

export interface LocalCommerceConfigSummary {
  configured: boolean;
  uber_connected: boolean;
  self_delivery_enabled?: boolean;
  provider?: "uber_direct" | "self_delivery" | "hybrid" | string | null;
  customer_id?: string | null;
  client_id_last4?: string | null;
  client_secret_last4?: string | null;
  webhook_secret_last4?: string | null;
  sandbox_mode: boolean;
  pickup_address?: ByocShipFromAddress | null;
  policy: LocalDeliveryPolicy;
  updated_at?: string | null;
}

interface SaveLocalCommerceConfigRequest {
  pickup_address: ByocShipFromAddress;
  policy: LocalDeliveryPolicy;
  customer_id?: string;
  client_id?: string;
  client_secret?: string;
  webhook_signing_key?: string;
  sandbox_mode: boolean;
}

export interface PublicLocalCommerceOptions {
  local_delivery_enabled: boolean;
  self_delivery_enabled?: boolean;
  self_delivery_fee_cents?: number | null;
  self_delivery_free_over_cents?: number | null;
  self_delivery_eta_minutes?: number;
  self_delivery_window_note?: string | null;
  pickup_enabled: boolean;
  pickup_label?: string | null;
  pickup_city?: string | null;
  pickup_state?: string | null;
  pickup_zip?: string | null;
  pickup_instructions?: string | null;
  pickup_prep_minutes: number;
  max_radius_miles: number;
  allowed_postal_prefixes: string[];
  flat_customer_fee_cents?: number | null;
  free_delivery_over_cents?: number | null;
  require_pin_above_cents: number;
  store_hours_note?: string | null;
  sandbox_mode: boolean;
}

interface LocalDeliveryQuoteRequest {
  dropoff_address: {
    label: string;
    line1: string;
    line2?: string | null;
    city: string;
    state?: string | null;
    postal_code: string;
    country: string;
    phone?: string | null;
    delivery_instructions?: string | null;
    lat?: number | null;
    lng?: number | null;
  };
  dropoff_phone?: string;
  order_subtotal_cents?: number;
  dropoff_notes?: string;
  delivery_mode?: "uber_direct" | "self_delivery";
}

export interface LocalDeliveryQuoteResponse {
  eligible: boolean;
  ineligible_reason?: string | null;
  quote_id?: string | null;
  provider: string;
  courier_fee_cents: number;
  customer_fee_cents: number;
  subsidized_cents: number;
  currency: string;
  pickup_eta_minutes?: number | null;
  dropoff_eta_minutes?: number | null;
  dropoff_eta?: string | null;
  expires_at?: string | null;
  verification_required: string[];
  sandbox_simulated: boolean;
}

interface DispatchUberDirectRequest {
  quote_id?: string;
  dropoff_phone?: string;
  dropoff_notes?: string;
  tip_cents?: number;
  manifest_size?: "small" | "medium" | "large";
  force_robo_courier?: boolean;
  idempotency_key?: string;
}

export function getLocalCommerceConfig(slug: string): Promise<LocalCommerceConfigSummary> {
  return opsFetch<LocalCommerceConfigSummary>(slug, "/ops/local-commerce/config", {
    method: "GET",
  });
}

export function saveLocalCommerceConfig(
  slug: string,
  req: SaveLocalCommerceConfigRequest,
): Promise<LocalCommerceConfigSummary> {
  return opsPutJson<LocalCommerceConfigSummary>(slug, "/ops/local-commerce/config", req);
}

export function deleteLocalCommerceConfig(slug: string): Promise<{ deleted: boolean }> {
  return opsDeleteJson<{ deleted: boolean }>(slug, "/ops/local-commerce/config");
}

const LOCAL_OPTIONS_TTL_MS = 30_000;
const MAX_LOCAL_OPTIONS_INFLIGHT = 64;
const LOCAL_OPTIONS_DEADLINE_MS = 15_000;
const localOptionsCache = new Map<string, { expiresAt: number; data: PublicLocalCommerceOptions }>();
const localOptionsInflight = new Map<string, Promise<PublicLocalCommerceOptions>>();

async function raceLocalOptionsDeadline<T>(promise: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadlinePromise = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () =>
        reject(
          new Error(`getPublicLocalCommerceOptions timed out after ${LOCAL_OPTIONS_DEADLINE_MS}ms`),
        ),
      LOCAL_OPTIONS_DEADLINE_MS,
    );
  });
  try {
    return await Promise.race([promise, deadlinePromise]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export function getPublicLocalCommerceOptions(
  slug: string,
  signal?: AbortSignal,
): Promise<PublicLocalCommerceOptions> {
  if (typeof window !== "undefined") {
    const cached = localOptionsCache.get(slug);
    if (cached && Date.now() < cached.expiresAt) {
      return Promise.resolve(cached.data);
    }
    const existing = localOptionsInflight.get(slug);
    if (existing) return raceLocalOptionsDeadline(existing);
  }
  const runFetch = () =>
    apiFetch<PublicLocalCommerceOptions>(
      `/v1/cms/sites/${encodeURIComponent(slug)}/ops/local-commerce/options`,
      { method: "GET", requireAuth: false, signal },
    ).then((data) => {
      if (typeof window !== "undefined") {
        if (localOptionsCache.size >= 24) {
          const oldestKey = localOptionsCache.keys().next().value;
          if (oldestKey !== undefined) localOptionsCache.delete(oldestKey);
        }
        localOptionsCache.set(slug, { data, expiresAt: Date.now() + LOCAL_OPTIONS_TTL_MS });
      }
      return data;
    });

  if (typeof window !== "undefined" && localOptionsInflight.size >= MAX_LOCAL_OPTIONS_INFLIGHT) {
    return raceLocalOptionsDeadline(runFetch());
  }

  const req = runFetch().finally(() => {
    if (localOptionsInflight.get(slug) === req) {
      localOptionsInflight.delete(slug);
    }
  });
  if (typeof window !== "undefined") {
    localOptionsInflight.set(slug, req);
  }
  return raceLocalOptionsDeadline(req);
}

export function quotePublicLocalDelivery(
  slug: string,
  req: LocalDeliveryQuoteRequest,
  signal?: AbortSignal,
): Promise<LocalDeliveryQuoteResponse> {
  return apiFetch<LocalDeliveryQuoteResponse>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/ops/local-commerce/quote`,
    {
      method: "POST",
      body: JSON.stringify(req),
      requireAuth: false,
      signal,
    },
  );
}

export function quoteOrderLocalDelivery(
  slug: string,
  orderId: string,
): Promise<LocalDeliveryQuoteResponse> {
  return opsPostJson<LocalDeliveryQuoteResponse>(
    slug,
    `/ops/orders/${encodeURIComponent(orderId)}/local-delivery/quote`,
  );
}

export function dispatchOrderUberDirect(
  slug: string,
  orderId: string,
  req: DispatchUberDirectRequest = {},
): Promise<CmsShipmentRecord> {
  return opsPostJson<CmsShipmentRecord>(
    slug,
    `/ops/orders/${encodeURIComponent(orderId)}/local-delivery/dispatch`,
    req,
  );
}

export function syncOrderUberDirectStatus(
  slug: string,
  orderId: string,
): Promise<CmsShipmentRecord> {
  return opsPostJson<CmsShipmentRecord>(
    slug,
    `/ops/orders/${encodeURIComponent(orderId)}/local-delivery/sync`,
  );
}

export function cancelOrderUberDirect(
  slug: string,
  orderId: string,
  reason = "",
): Promise<CmsShipmentRecord> {
  return opsPostJson<CmsShipmentRecord>(
    slug,
    `/ops/orders/${encodeURIComponent(orderId)}/local-delivery/cancel`,
    { reason },
  );
}

type RouteStatus = "draft" | "dispatched" | "in_progress" | "completed" | "canceled";
type RouteStopStatus =
  | "pending"
  | "en_route"
  | "arrived"
  | "delivered"
  | "failed"
  | "skipped";
type RouteDistanceSource = "coordinates" | "postal_heuristic" | "hybrid";

export interface DeliveryRouteAddress {
  label: string;
  line1: string;
  city: string;
  state?: string | null;
  country: string;
  postal_code: string;
  phone?: string | null;
  delivery_instructions?: string | null;
  lat?: number | null;
  lng?: number | null;
}

export interface DeliveryRouteStop {
  stop_id: string;
  sequence: number;
  order_id: string;
  shipment_id?: string | null;
  customer_name: string;
  customer_phone?: string | null;
  address: DeliveryRouteAddress;
  lat?: number | null;
  lng?: number | null;
  item_count: number;
  items_summary: string;
  order_total_cents: number;
  delivery_notes?: string | null;
  verification_pin?: string | null;
  require_pin: boolean;
  require_signature: boolean;
  require_photo: boolean;
  distance_from_prev_miles: number;
  eta_minutes_from_start: number;
  estimated_arrival_at?: string | null;
  status: RouteStopStatus;
  completed_at?: string | null;
  proof_note?: string | null;
  proof_photo_url?: string | null;
  failure_reason?: string | null;
  google_maps_url: string;
  apple_maps_url: string;
  waze_url?: string;
  pin_attempts?: number;
  pin_locked?: boolean;
}

export interface DeliveryRouteRecord {
  route_id: string;
  name: string;
  driver_name: string;
  driver_phone?: string | null;
  vehicle_label?: string | null;
  status: RouteStatus;
  return_to_depot: boolean;
  depot_address: ByocShipFromAddress;
  depot_lat?: number | null;
  depot_lng?: number | null;
  distance_source: RouteDistanceSource;
  baseline_distance_miles: number;
  optimized_distance_miles: number;
  distance_saved_miles: number;
  estimated_drive_minutes: number;
  estimated_total_minutes: number;
  planned_departure_at: string;
  started_at?: string | null;
  completed_at?: string | null;
  driver_token?: string;
  google_maps_leg_urls: string[];
  stops: DeliveryRouteStop[];
  created_at: string;
  updated_at: string;
}

export interface DeliveryRouteDriverView extends Omit<DeliveryRouteRecord, "driver_token"> {
  store_name?: string | null;
  completed_stops: number;
  total_stops: number;
}

export interface EligibleLocalOrderItem {
  order_id: string;
  customer_name: string;
  customer_phone?: string | null;
  delivery_method?: string | null;
  shipping_address: DeliveryRouteAddress;
  item_count: number;
  items_summary: string;
  total_cents: number;
  currency: string;
  created_at: string;
  active_route_id?: string | null;
  is_self_delivery: boolean;
}

interface OptimizeRouteRequest {
  order_ids: string[];
  include_all_unfulfilled?: boolean;
  driver_count?: number;
  return_to_depot?: boolean;
  planned_departure_at?: string;
  depot_lat?: number;
  depot_lng?: number;
  stop_coordinates?: Array<{ order_id: string; lat: number; lng: number }>;
}

interface OptimizedRoutePlanPreview {
  route_index: number;
  label: string;
  distance_source: RouteDistanceSource;
  baseline_distance_miles: number;
  optimized_distance_miles: number;
  distance_saved_miles: number;
  estimated_drive_minutes: number;
  estimated_total_minutes: number;
  google_maps_leg_urls: string[];
  stops: DeliveryRouteStop[];
}

export interface OptimizeRouteResponse {
  total_stops: number;
  total_baseline_miles: number;
  total_optimized_miles: number;
  total_saved_miles: number;
  plans: OptimizedRoutePlanPreview[];
}

interface CreateDeliveryRouteRequest {
  name?: string;
  driver_name: string;
  driver_phone?: string;
  vehicle_label?: string;
  order_ids: string[];
  include_all_unfulfilled?: boolean;
  driver_count?: number;
  return_to_depot?: boolean;
  planned_departure_at?: string;
  depot_lat?: number;
  depot_lng?: number;
  stop_coordinates?: Array<{ order_id: string; lat: number; lng: number }>;
  optimize?: boolean;
}

interface UpdateRouteStopStatusRequest {
  status: RouteStopStatus;
  verification_pin?: string;
  pin_override?: boolean;
  proof_note?: string;
  proof_photo_url?: string;
  failure_reason?: string;
  auto_advance_next?: boolean;
}

interface RouteMutationResponse {
  route: DeliveryRouteRecord;
  affected_order_ids: string[];
}

interface UpdateDeliveryRouteRequest {
  name?: string;
  driver_name?: string;
  driver_phone?: string;
  vehicle_label?: string;
  planned_departure_at?: string;
  return_to_depot?: boolean;
}

export function listEligibleLocalOrders(
  slug: string,
  includeAllUnfulfilled = false,
): Promise<EligibleLocalOrderItem[]> {
  const qs = includeAllUnfulfilled ? "?include_all=true" : "";
  return opsFetch<EligibleLocalOrderItem[]>(
    slug,
    `/ops/local-commerce/eligible-orders${qs}`,
    { method: "GET" },
  );
}

export function optimizeLocalDeliveryRoute(
  slug: string,
  req: OptimizeRouteRequest,
): Promise<OptimizeRouteResponse> {
  return opsPostJson<OptimizeRouteResponse>(slug, "/ops/local-commerce/routes/optimize", req);
}

export function listDeliveryRoutes(slug: string): Promise<DeliveryRouteRecord[]> {
  return opsFetch<DeliveryRouteRecord[]>(slug, "/ops/local-commerce/routes", {
    method: "GET",
  });
}

export function getDeliveryRoute(slug: string, routeId: string): Promise<DeliveryRouteRecord> {
  return opsFetch<DeliveryRouteRecord>(
    slug,
    `/ops/local-commerce/routes/${encodeURIComponent(routeId)}`,
    { method: "GET" },
  );
}

export function createDeliveryRoutes(
  slug: string,
  req: CreateDeliveryRouteRequest,
): Promise<DeliveryRouteRecord[]> {
  return opsPostJson<DeliveryRouteRecord[]>(slug, "/ops/local-commerce/routes", req);
}

export function reorderDeliveryRouteStops(
  slug: string,
  routeId: string,
  req: { stop_ids: string[]; reoptimize?: boolean },
): Promise<DeliveryRouteRecord> {
  return opsPutJson<DeliveryRouteRecord>(
    slug,
    `/ops/local-commerce/routes/${encodeURIComponent(routeId)}/reorder`,
    req,
  );
}

export function dispatchDeliveryRoute(
  slug: string,
  routeId: string,
): Promise<RouteMutationResponse> {
  return opsPostJson<RouteMutationResponse>(
    slug,
    `/ops/local-commerce/routes/${encodeURIComponent(routeId)}/dispatch`,
  );
}

export function cancelDeliveryRoute(
  slug: string,
  routeId: string,
  reason = "",
): Promise<RouteMutationResponse> {
  return opsPostJson<RouteMutationResponse>(
    slug,
    `/ops/local-commerce/routes/${encodeURIComponent(routeId)}/cancel`,
    { reason },
  );
}

export function updateDeliveryRouteStopStatus(
  slug: string,
  routeId: string,
  stopId: string,
  req: UpdateRouteStopStatusRequest,
  driverToken?: string,
): Promise<RouteMutationResponse> {
  const path = `/ops/local-commerce/routes/${encodeURIComponent(routeId)}/stops/${encodeURIComponent(stopId)}/status`;
  if (driverToken && driverToken.trim()) {
    return apiFetch<RouteMutationResponse>(
      `/v1/cms/sites/${encodeURIComponent(slug)}${path}`,
      {
        method: "POST",
        requireAuth: false,
        headers: { "x-driver-token": driverToken.trim() },
        body: JSON.stringify(req),
      },
    );
  }
  return opsFetch<RouteMutationResponse>(slug, path, {
    method: "POST",
    body: JSON.stringify(req),
  });
}

export function getDriverDeliveryRoute(
  slug: string,
  routeId: string,
  driverToken?: string,
): Promise<DeliveryRouteDriverView> {
  const cleanTok = driverToken?.trim() || "";
  if (cleanTok) {
    return apiFetch<DeliveryRouteDriverView>(
      `/v1/cms/sites/${encodeURIComponent(slug)}/ops/local-commerce/driver/${encodeURIComponent(routeId)}`,
      {
        method: "GET",
        requireAuth: false,
        headers: { "x-driver-token": cleanTok },
      },
    );
  }
  return opsFetch<DeliveryRouteDriverView>(
    slug,
    `/ops/local-commerce/driver/${encodeURIComponent(routeId)}`,
    { method: "GET" },
  );
}

export function updateDeliveryRoute(
  slug: string,
  routeId: string,
  req: UpdateDeliveryRouteRequest,
): Promise<RouteMutationResponse> {
  return opsPatchJson<RouteMutationResponse>(
    slug,
    `/ops/local-commerce/routes/${encodeURIComponent(routeId)}`,
    req,
  );
}

export function removeDeliveryRouteStop(
  slug: string,
  routeId: string,
  stopId: string,
): Promise<DeliveryRouteRecord> {
  return opsFetch<DeliveryRouteRecord>(
    slug,
    `/ops/local-commerce/routes/${encodeURIComponent(routeId)}/stops/${encodeURIComponent(stopId)}`,
    { method: "DELETE" },
  );
}

export function rotateDeliveryRouteToken(
  slug: string,
  routeId: string,
): Promise<DeliveryRouteRecord> {
  return opsFetch<DeliveryRouteRecord>(
    slug,
    `/ops/local-commerce/routes/${encodeURIComponent(routeId)}/rotate-token`,
    { method: "POST", body: JSON.stringify({}) },
  );
}

export function requeueDeliveryRouteStop(
  slug: string,
  routeId: string,
  stopId: string,
  reason = "",
): Promise<RouteMutationResponse> {
  return opsFetch<RouteMutationResponse>(
    slug,
    `/ops/local-commerce/routes/${encodeURIComponent(routeId)}/stops/${encodeURIComponent(stopId)}/requeue`,
    { method: "POST", body: JSON.stringify({ reason }) },
  );
}

export function addDeliveryRouteStops(
  slug: string,
  routeId: string,
  req: { order_ids: string[]; reoptimize?: boolean },
): Promise<DeliveryRouteRecord> {
  return opsFetch<DeliveryRouteRecord>(
    slug,
    `/ops/local-commerce/routes/${encodeURIComponent(routeId)}/stops`,
    { method: "POST", body: JSON.stringify(req) },
  );
}
