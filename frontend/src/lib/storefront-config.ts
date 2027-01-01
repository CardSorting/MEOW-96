// [LAYER: UI]
import type { CmsAppRecord, StorefrontBrandingConfig } from "../types/galx.ts";

export const DEFAULT_STOREFRONT_CONFIG: StorefrontBrandingConfig = {
  storeName: "My GALX Store",
  tagline: "Curated commerce powered by GALX",
  supportEmail: "",
  announcementText: "",
  currency: "USD",
  featuredCategories: [],
  customDomain: "",
  socials: [],
  defaultLocale: "en",
  enabledLocales: [],
  strictWcagMode: true,
  enabledApps: [],
  bio: {
    headline: "",
    handle: "",
    bio: "",
    showStoreCatalogLink: true,
    showSupportLink: true,
    featuredProductIds: [],
    customLinks: [],
    shopLayout: "grid",
    tapBehavior: "quick_bag",
    shopTitle: "",
    quickCheckoutCta: "",
    promoCode: "",
    promoLabel: "",
    freeShippingThresholdCents: 0,
    enableBundleAddAll: false,
    bundleLabel: "",
    showSearch: true,
  },
};

export function parseStorefrontConfig(app: CmsAppRecord | null): StorefrontBrandingConfig {
  if (!app) {
    return {
      ...DEFAULT_STOREFRONT_CONFIG,
      socials: [],
      shortLinks: [],
    };
  }
  const file = app.files.find((f) => f.path === "storefront.config.json");
  if (!file) {
    return {
      ...DEFAULT_STOREFRONT_CONFIG,
      storeName: app.name || DEFAULT_STOREFRONT_CONFIG.storeName,
      tagline: app.description || DEFAULT_STOREFRONT_CONFIG.tagline,
      customDomain: app.published?.custom_domain ?? "",
      socials: [],
      shortLinks: [],
    };
  }
  try {
    const parsed = JSON.parse(file.content) as Partial<StorefrontBrandingConfig>;
    return {
      ...DEFAULT_STOREFRONT_CONFIG,
      storeName: app.name || DEFAULT_STOREFRONT_CONFIG.storeName,
      ...parsed,
      enabledApps: Array.isArray(parsed.enabledApps) ? [...parsed.enabledApps] : [],
      socials: [...(parsed.socials ?? [])],
      shortLinks: [...(parsed.shortLinks ?? [])],
      subscriptionTiers: (parsed.subscriptionTiers ?? []).map((t) => ({
        ...t,
        perks: [...(t.perks ?? [])],
      })),
      dmBroadcasts: (parsed.dmBroadcasts ?? []).map((m) => ({ ...m })),
      bio: parsed.bio
        ? {
            ...DEFAULT_STOREFRONT_CONFIG.bio!,
            ...parsed.bio,
            featuredProductIds: [...(parsed.bio.featuredProductIds ?? [])],
            customLinks: [...(parsed.bio.customLinks ?? [])],
          }
        : undefined,
    };
  } catch {
    return {
      ...DEFAULT_STOREFRONT_CONFIG,
      storeName: app.name || DEFAULT_STOREFRONT_CONFIG.storeName,
      socials: [],
      shortLinks: [],
    };
  }
}
