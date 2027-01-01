// [LAYER: UI]

export type MobilePriceBand = "all" | "under_25" | "25_50" | "50_100" | "100_plus";

interface StickyBarContext {
  pagePath?: string;
  cartItemCount?: number;
}

/**
 * Determines whether the current storefront route renders a mobile sticky
 * purchase / checkout / reservation bar directly above the mobile bottom nav.
 */
export function hasMobileStickyActionBar(
  pagePath?: string,
  cartItemCount?: number,
): boolean {
  if (!pagePath) return false;
  const clean = pagePath.split("?")[0].replace(/\/+$/, "");

  // Product detail page: /store/:slug/products/:productId
  if (/^\/store\/[^/]+\/products\/[^/]+$/.test(clean)) {
    return true;
  }

  // Event detail page: /store/:slug/events/:eventId
  if (/^\/store\/[^/]+\/events\/[^/]+$/.test(clean)) {
    return true;
  }

  // Cart page: /store/:slug/cart (only when cart has items or count is unknown)
  if (/^\/store\/[^/]+\/cart$/.test(clean)) {
    return cartItemCount === undefined ? true : cartItemCount > 0;
  }

  // Link-in-Bio direct-sale pages: sticky purchase / checkout / drop bars
  if (/^\/store\/[^/]+\/bio\/(item\/[^/]+|drop)$/.test(clean)) {
    return true;
  }
  if (/^\/store\/[^/]+\/bio(\/(bag|share))?$/.test(clean)) {
    return (cartItemCount ?? 0) > 0;
  }

  return false;
}

/**
 * Returns the Tailwind positioning classes for the floating StoreMessengerWidget
 * container so its launcher bubble and proactive toast never collide with
 * StorefrontMobileBottomNav or any page-level sticky mobile CTA bar.
 */
export function getMessengerMobileOffsetClass(ctx: StickyBarContext = {}): string {
  const elevated = hasMobileStickyActionBar(ctx.pagePath, ctx.cartItemCount);
  if (elevated) {
    return "bottom-[calc(8.75rem+env(safe-area-inset-bottom))] end-4 lg:bottom-5 lg:end-5";
  }
  return "bottom-[calc(4.75rem+env(safe-area-inset-bottom))] end-4 lg:bottom-5 lg:end-5";
}

/**
 * Shared Tailwind class for page-level sticky mobile CTA bars
 * (Product Quick Purchase, Cart Sticky Checkout, Event Sticky Reserve).
 * Sits flush above the 56px (3.5rem) StorefrontMobileBottomNav + iOS safe-area.
 */
export const STICKY_MOBILE_ACTION_BAR_CLASS =
  "fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-30 flex items-center justify-between gap-3 border-t border-border bg-card/95 px-4 py-2.5 shadow-lg backdrop-blur lg:hidden";

/**
 * Returns bottom padding class for <main> in StorefrontLayout so scrollable
 * page content clears both the mobile bottom nav and any sticky action bar.
 */
export function getStorefrontMainBottomPaddingClass(ctx: StickyBarContext = {}): string {
  if (hasMobileStickyActionBar(ctx.pagePath, ctx.cartItemCount)) {
    return "pb-[calc(10rem+env(safe-area-inset-bottom))] lg:pb-8";
  }
  return "pb-[calc(6rem+env(safe-area-inset-bottom))] lg:pb-8";
}

interface CatalogFilterStateInput {
  categoryId?: string | null;
  query?: string | null;
  selectedTag?: string | null;
  priceBand?: MobilePriceBand;
  inStockOnly?: boolean;
}

/**
 * Counts how many user-selected catalog filters are active for the mobile
 * Filter button badge.
 */
export function countActiveCatalogFilters(input: CatalogFilterStateInput): number {
  let count = 0;
  if (input.categoryId?.trim()) count += 1;
  if (input.query?.trim()) count += 1;
  if (input.selectedTag?.trim()) count += 1;
  if (input.priceBand && input.priceBand !== "all") count += 1;
  if (input.inStockOnly) count += 1;
  return count;
}

interface CartTotalInput {
  subtotalCents?: number;
  discountCents?: number;
  shippingCents?: number;
  taxCents?: number;
  totalCents?: number;
  appliedPromoDiscountCents?: number | null;
}

/**
 * Computes the displayed estimated total in cents for Cart sticky bar & summary.
 */
export function computeCartEstimatedTotalCents(input: CartTotalInput): number {
  if (
    input.appliedPromoDiscountCents !== undefined &&
    input.appliedPromoDiscountCents !== null
  ) {
    const discountedSubtotal = Math.max(
      0,
      (input.subtotalCents ?? 0) - Math.max(0, input.appliedPromoDiscountCents),
    );
    return discountedSubtotal + (input.shippingCents ?? 0) + (input.taxCents ?? 0);
  }
  return Math.max(0, input.totalCents ?? 0);
}

/**
 * Formats a concise item count label for mobile sticky bars and accordions.
 */
export function formatMobileItemCount(count: number): string {
  const safe = Math.max(0, Math.floor(count));
  return `${safe} ${safe === 1 ? "item" : "items"}`;
}
