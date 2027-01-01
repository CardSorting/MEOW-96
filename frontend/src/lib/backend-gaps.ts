// [LAYER: UI]
import type { BackendCapabilityGap } from "@/types/galx";

/**
 * Explicit registry of backend capabilities that are not yet exposed by the
 * Rust API. Per the reset directive, these are surfaced transparently rather
 * than simulated or fabricated in the frontend.
 */
export const BACKEND_CAPABILITY_GAPS: BackendCapabilityGap[] = [
  {
    id: "collections-crud",
    surface: "console",
    area: "Collections",
    summary: "Dedicated Collection entity metadata (banner image, SEO description, sort order) is not yet persisted by the backend.",
    expectedEndpoint: "POST / PUT / DELETE /v1/cms/sites/:slug/ops/collections",
    currentBehavior: "Collections are grouped dynamically from product `category` values and queried via `/v1/cms/sites/:slug/categories/:category_id/products`.",
  },
  {
    id: "merchant-supplier-update",
    surface: "console",
    area: "Suppliers",
    summary: "Supplier update/archive endpoints are not exposed; only creation and listing via workspace overview are available.",
    expectedEndpoint: "PUT / DELETE /v1/cms/sites/:slug/ops/suppliers/:supplier_id",
    currentBehavior: "Merchants can register new suppliers and view supplier-linked products.",
  },
  {
    id: "storefront-product-reviews",
    surface: "storefront",
    area: "Product Reviews & Testimonials",
    summary: "Verified buyer product review and testimonial endpoints are not yet exposed by the backend.",
    expectedEndpoint: "GET / POST /v1/cms/sites/:slug/products/:product_id/reviews",
    currentBehavior: "The storefront renders the product review section with a verified-reviews availability notice rather than fabricated ratings or testimonials.",
  },
];

export function getGapsForSurface(surface: BackendCapabilityGap["surface"]): BackendCapabilityGap[] {
  return BACKEND_CAPABILITY_GAPS.filter((g) => g.surface === surface);
}
