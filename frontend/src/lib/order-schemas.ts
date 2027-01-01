// [LAYER: UI]
import type { CmsOrderRecord } from "../types/galx.ts";

type OrderFulfillmentSchemaKind =
  | "parcel_shipping"
  | "local_pickup"
  | "local_delivery"
  | "digital";

export type OrderWorkspaceSection = "overview" | "fulfillment" | "picking" | "returns";

type OrderFulfillmentMethodTab = "carrier" | "labels" | "local_courier";

export interface OrderFulfillmentSchemaDescriptor {
  kind: OrderFulfillmentSchemaKind;
  label: string;
  shortLabel: string;
  description: string;
  defaultFulfillmentMethod: OrderFulfillmentMethodTab;
  showLocalOpsBanner: boolean;
  showPickingInPrimaryNav: boolean;
  showFulfillmentPage: boolean;
  primaryNextActionLabel: string;
}

export function normalizeOrderWorkspaceSection(raw?: string | null): OrderWorkspaceSection {
  switch ((raw ?? "").trim().toLowerCase()) {
    case "fulfillment":
    case "shipping":
      return "fulfillment";
    case "picking":
    case "custody":
      return "picking";
    case "returns":
    case "refunds":
      return "returns";
    default:
      return "overview";
  }
}

export function resolveOrderFulfillmentSchema(
  order: Pick<CmsOrderRecord, "delivery_method" | "shipping_address">,
): OrderFulfillmentSchemaDescriptor {
  const dm = (order.delivery_method ?? "").trim().toLowerCase();
  const addr = order.shipping_address;
  const isDigitalAddress =
    !addr ||
    ((addr.line1 ?? "").trim().toLowerCase() === "digital delivery" &&
      (addr.city ?? "").trim().toLowerCase() === "online");

  if (dm === "local_pickup") {
    return {
      kind: "local_pickup",
      label: "Local Store Pickup",
      shortLabel: "Pickup",
      description: "In-store or curbside counter handoff with pickup code and arrival check-in.",
      defaultFulfillmentMethod: "carrier",
      showLocalOpsBanner: true,
      showPickingInPrimaryNav: true,
      showFulfillmentPage: true,
      primaryNextActionLabel: "Manage Pickup Handoff",
    };
  }

  if (dm === "local_delivery_self" || dm === "local_courier_uber") {
    return {
      kind: "local_delivery",
      label: dm === "local_courier_uber" ? "Local Courier (Uber Direct)" : "Local Store Delivery",
      shortLabel: "Local Delivery",
      description: "Same-day local courier or store-fleet route dispatch with chain-of-custody.",
      defaultFulfillmentMethod: "local_courier",
      showLocalOpsBanner: true,
      showPickingInPrimaryNav: true,
      showFulfillmentPage: true,
      primaryNextActionLabel: "Dispatch Local Delivery",
    };
  }

  if (isDigitalAddress) {
    return {
      kind: "digital",
      label: "Instant Digital Delivery",
      shortLabel: "Digital",
      description: "Delivered electronically with no physical shipment or floor picking required.",
      defaultFulfillmentMethod: "carrier",
      showLocalOpsBanner: false,
      showPickingInPrimaryNav: false,
      showFulfillmentPage: false,
      primaryNextActionLabel: "Review Returns & Refunds",
    };
  }

  return {
    kind: "parcel_shipping",
    label: "Parcel Shipping",
    shortLabel: "Parcel",
    description: "Standard carrier parcel shipping with tracking or BYOC shipping labels.",
    defaultFulfillmentMethod: "carrier",
    showLocalOpsBanner: false,
    showPickingInPrimaryNav: false,
    showFulfillmentPage: true,
    primaryNextActionLabel: "Ship & Fulfill Order",
  };
}
