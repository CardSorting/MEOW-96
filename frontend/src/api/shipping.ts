// [LAYER: UI]
import { opsDeleteJson, opsFetch, opsPutJson } from "@/api/console";
import type { CmsShipmentRecord } from "@/types/galx";

export type ByocShippingProvider = "easypost" | "shippo" | "shipengine";

export interface ByocShipFromAddress {
  name: string;
  company?: string;
  street1: string;
  street2?: string;
  city: string;
  state: string;
  zip: string;
  country: string;
  phone?: string;
  email?: string;
  lat?: number | null;
  lng?: number | null;
}

export interface ByocShippingSummary {
  configured: boolean;
  provider?: ByocShippingProvider;
  key_last4?: string;
  ship_from?: ByocShipFromAddress;
  test_mode: boolean;
  updated_at?: string;
}

export interface ShippingRateQuote {
  rate_id: string;
  shipment_ref?: string;
  carrier: string;
  service: string;
  amount_cents: number;
  currency: string;
  est_days?: number;
}

export interface PurchasedShippingLabel {
  provider: ByocShippingProvider;
  carrier: string;
  service: string;
  tracking_number: string;
  label_url?: string;
  rate_cents?: number;
  currency: string;
}

export function getByocShippingConfig(slug: string): Promise<ByocShippingSummary> {
  return opsFetch<ByocShippingSummary>(slug, "/ops/shipping/credentials", {
    method: "GET",
  });
}

export function saveByocShippingConfig(
  slug: string,
  req: {
    provider: ByocShippingProvider;
    api_key: string;
    ship_from: ByocShipFromAddress;
    test_mode: boolean;
  },
): Promise<ByocShippingSummary> {
  return opsPutJson<ByocShippingSummary>(slug, "/ops/shipping/credentials", req);
}

export function deleteByocShippingConfig(slug: string): Promise<{ deleted: boolean }> {
  return opsDeleteJson<{ deleted: boolean }>(slug, "/ops/shipping/credentials");
}

export function fetchByocOrderRates(
  slug: string,
  orderId: string,
  req: {
    weight_oz: number;
    length_in: number;
    width_in: number;
    height_in: number;
  },
): Promise<{ provider: ByocShippingProvider; rates: ShippingRateQuote[] }> {
  return opsFetch<{ provider: ByocShippingProvider; rates: ShippingRateQuote[] }>(
    slug,
    `/ops/orders/${encodeURIComponent(orderId)}/shipping/rates`,
    {
      method: "POST",
      body: JSON.stringify(req),
    },
  );
}

export function buyByocOrderLabel(
  slug: string,
  orderId: string,
  req: { rate_id: string; shipment_ref?: string; carrier?: string },
): Promise<{ label: PurchasedShippingLabel; shipment: CmsShipmentRecord }> {
  return opsFetch<{ label: PurchasedShippingLabel; shipment: CmsShipmentRecord }>(
    slug,
    `/ops/orders/${encodeURIComponent(orderId)}/shipping/buy-label`,
    {
      method: "POST",
      body: JSON.stringify(req),
    },
  );
}
