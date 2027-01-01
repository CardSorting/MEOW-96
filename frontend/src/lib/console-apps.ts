// [LAYER: UI]
import type { StoreArchetype, StorefrontBrandingConfig } from "../types/galx.ts";
import { ROUTES } from "./routes.ts";

export type ConsoleAppId =
  | "zenith"
  | "delivery_routes"
  | "suppliers"
  | "messages"
  | "bio"
  | "links"
  | "digital"
  | "microapps"
  | "ebooks"
  | "media";

interface ConsoleAppDefinition {
  id: ConsoleAppId;
  route: string;
  name: string;
  shortDesc: string;
  storefrontToggleKey?: "ebooksEnabled" | "mediaEnabled";
  keywords: string[];
}

const CONSOLE_APPS: ConsoleAppDefinition[] = [
  {
    id: "digital",
    route: ROUTES.consoleDigital,
    name: "Digital Assets",
    shortDesc: "Downloadable files, templates, and license keys.",
    keywords: ["downloads", "files", "digital", "licenses"],
  },
  {
    id: "microapps",
    route: ROUTES.consoleMicroapps,
    name: "Micro-App Store",
    shortDesc: "Interactive web tools and embeddable apps.",
    keywords: ["microapps", "tools", "apps", "interactive"],
  },
  {
    id: "ebooks",
    route: ROUTES.consoleEbooks,
    name: "eBooks & Reading",
    shortDesc: "PDF/EPUB books, comics, and online reader.",
    storefrontToggleKey: "ebooksEnabled",
    keywords: ["books", "comics", "artbook", "zine", "reader", "epub"],
  },
  {
    id: "media",
    route: ROUTES.consoleMedia,
    name: "Music & Video",
    shortDesc: "Stream audio tracks, albums, playlists, and video clips.",
    storefrontToggleKey: "mediaEnabled",
    keywords: ["video", "audio", "music", "tracks", "albums", "streaming"],
  },
  {
    id: "messages",
    route: ROUTES.consoleMessages,
    name: "Buyer Inbox & Memberships",
    shortDesc: "Direct customer messages, membership tiers, and automated follow-ups.",
    keywords: ["dm", "inbox", "chat", "outreach", "campaigns", "memberships", "tiers"],
  },
  {
    id: "bio",
    route: ROUTES.consoleBio,
    name: "Link in Bio",
    shortDesc: "Mobile bio page for social profiles and QR hubs.",
    keywords: ["profile", "instagram", "tiktok", "links", "socials"],
  },
  {
    id: "links",
    route: ROUTES.consoleLinks,
    name: "Short Links & QR",
    shortDesc: "Branded short URLs, campaign tracking, and QR codes.",
    keywords: ["redirects", "short", "campaigns", "qr"],
  },
  {
    id: "suppliers",
    route: ROUTES.consoleSuppliers,
    name: "Suppliers & Vendors",
    shortDesc: "Print-on-demand partners and wholesale fulfillment.",
    keywords: ["vendors", "fulfillment", "print", "wholesale"],
  },
  {
    id: "delivery_routes",
    route: ROUTES.consoleDeliveryRoutes,
    name: "Local Delivery Routes",
    shortDesc: "Plan driver stops and local delivery dispatch.",
    keywords: ["delivery", "routes", "driver", "dispatch", "local"],
  },
  {
    id: "zenith",
    route: ROUTES.consoleZenith,
    name: "AI Store Assistant",
    shortDesc: "AI product copy, search visibility, and conversion tips.",
    keywords: ["zenith", "ai", "assistant", "conversion", "seo"],
  },
];

type ConsoleAppBundleSection = "sell" | "grow";

export interface ConsoleAppBundle {
  id: string;
  section: ConsoleAppBundleSection;
  title: string;
  shortDesc: string;
  includesText?: string;
  iconAppId: ConsoleAppId;
  appIds: ConsoleAppId[];
  recommendedFor: StoreArchetype[];
  primaryRoute: string;
}

export const CONSOLE_APP_BUNDLES: ConsoleAppBundle[] = [
  {
    id: "digital_apps",
    section: "sell",
    title: "Digital Downloads & Apps",
    shortDesc: "Sell downloadable files, templates, license keys, and interactive web tools with instant delivery.",
    includesText: "Digital Assets + Micro-App Store",
    iconAppId: "digital",
    appIds: ["digital", "microapps"],
    recommendedFor: ["artist", "publisher"],
    primaryRoute: ROUTES.consoleDigital,
  },
  {
    id: "ebooks",
    section: "sell",
    title: "eBooks & Reading",
    shortDesc: "Publish PDF or EPUB books, comics, and zines with a built-in online reader for buyers.",
    iconAppId: "ebooks",
    appIds: ["ebooks"],
    recommendedFor: ["publisher"],
    primaryRoute: ROUTES.consoleEbooks,
  },
  {
    id: "media",
    section: "sell",
    title: "Music & Video",
    shortDesc: "Stream audio tracks, albums, playlists, and video clips directly on your storefront.",
    iconAppId: "media",
    appIds: ["media"],
    recommendedFor: ["artist", "creator", "publisher"],
    primaryRoute: ROUTES.consoleMedia,
  },
  {
    id: "community",
    section: "grow",
    title: "Memberships & Buyer Chat",
    shortDesc: "Offer paid memberships, subscriber perks, and direct messaging with your buyers.",
    includesText: "Buyer Inbox + Memberships",
    iconAppId: "messages",
    appIds: ["messages"],
    recommendedFor: ["artist", "creator", "publisher"],
    primaryRoute: ROUTES.consoleMessages,
  },
  {
    id: "social_links",
    section: "grow",
    title: "Link in Bio & Short Links",
    shortDesc: "Build a mobile bio page for Instagram & TikTok, plus branded short links and QR codes.",
    includesText: "Link in Bio + Short Links",
    iconAppId: "bio",
    appIds: ["bio", "links"],
    recommendedFor: ["artist", "creator"],
    primaryRoute: ROUTES.consoleBio,
  },
  {
    id: "fulfillment",
    section: "grow",
    title: "Suppliers & Local Delivery",
    shortDesc: "Connect wholesale or print-on-demand partners and plan local delivery driver routes.",
    includesText: "Suppliers + Delivery Routes",
    iconAppId: "suppliers",
    appIds: ["suppliers", "delivery_routes"],
    recommendedFor: ["business"],
    primaryRoute: ROUTES.consoleSuppliers,
  },
  {
    id: "ai_growth",
    section: "grow",
    title: "AI Store Assistant",
    shortDesc: "Let AI help write product listings, improve search visibility, and boost store sales.",
    iconAppId: "zenith",
    appIds: ["zenith"],
    recommendedFor: ["business", "creator"],
    primaryRoute: ROUTES.consoleZenith,
  },
];

const CONSOLE_APP_BY_ID: Record<ConsoleAppId, ConsoleAppDefinition> = CONSOLE_APPS.reduce(
  (acc, app) => {
    acc[app.id] = app;
    return acc;
  },
  {} as Record<ConsoleAppId, ConsoleAppDefinition>,
);

const CONSOLE_APP_BY_ROUTE: Record<string, ConsoleAppDefinition> = CONSOLE_APPS.reduce(
  (acc, app) => {
    acc[app.route] = app;
    return acc;
  },
  {} as Record<string, ConsoleAppDefinition>,
);

const CORE_CONSOLE_ROUTES = new Set<string>([
  ROUTES.consoleOverview,
  ROUTES.consoleAnalytics,
  ROUTES.consoleOrders,
  ROUTES.consoleProducts,
  ROUTES.consoleCollections,
  ROUTES.consoleCustomers,
  ROUTES.consoleApps,
  ROUTES.consoleStorefront,
  ROUTES.consoleSupport,
  ROUTES.consoleCompliance,
  ROUTES.consoleBilling,
  ROUTES.consoleSettings,
]);

export const CORE_CONSOLE_FEATURES_SUMMARY: { label: string; route: string }[] = [
  { label: "Home & Overview", route: ROUTES.consoleOverview },
  { label: "Analytics", route: ROUTES.consoleAnalytics },
  { label: "Orders & Checkout", route: ROUTES.consoleOrders },
  { label: "Products & Catalog", route: ROUTES.consoleProducts },
  { label: "Collections", route: ROUTES.consoleCollections },
  { label: "Customers", route: ROUTES.consoleCustomers },
  { label: "Customer Support", route: ROUTES.consoleSupport },
  { label: "Safety & Policies", route: ROUTES.consoleCompliance },
  { label: "Online Store", route: ROUTES.consoleStorefront },
  { label: "Billing & Payouts", route: ROUTES.consoleBilling },
  { label: "Settings", route: ROUTES.consoleSettings },
];

export function defaultAppsForArchetype(archetype?: StoreArchetype | string | null): ConsoleAppId[] {
  switch (archetype) {
    case "artist":
      return ["media", "digital", "microapps", "messages", "bio", "links"];
    case "creator":
      return ["media", "messages", "bio", "links"];
    case "publisher":
      return ["ebooks", "media", "digital", "microapps", "messages"];
    case "business":
    default:
      return ["suppliers", "delivery_routes"];
  }
}

export function sanitizeEnabledAppIds(raw: unknown): ConsoleAppId[] {
  if (!Array.isArray(raw)) return [];
  const valid = new Set<ConsoleAppId>();
  for (const item of raw) {
    if (typeof item === "string" && item in CONSOLE_APP_BY_ID) {
      valid.add(item as ConsoleAppId);
    }
  }
  return Array.from(valid);
}

/**
 * Resolves the effective set of enabled auxiliary console apps for a store strictly from `cfg.enabledApps`.
 */
export function resolveEnabledAppIds(
  cfg: StorefrontBrandingConfig | null | undefined,
): Set<ConsoleAppId> {
  return new Set(sanitizeEnabledAppIds(cfg?.enabledApps));
}

export function isConsoleRouteEnabled(
  route: string,
  cfg: StorefrontBrandingConfig | null | undefined,
): boolean {
  if (CORE_CONSOLE_ROUTES.has(route)) return true;
  const app = CONSOLE_APP_BY_ROUTE[route];
  if (!app) return true;
  return resolveEnabledAppIds(cfg).has(app.id);
}

export function isBundleEnabled(
  bundle: ConsoleAppBundle,
  enabledSet: Set<ConsoleAppId>,
): boolean {
  return bundle.appIds.some((id) => enabledSet.has(id));
}

export function toggleBundleInAppList(
  bundle: ConsoleAppBundle,
  selectedApps: ConsoleAppId[],
  enable?: boolean,
): ConsoleAppId[] {
  const next = new Set(selectedApps);
  const shouldEnable = enable ?? !isBundleEnabled(bundle, next);
  for (const id of bundle.appIds) {
    if (shouldEnable) {
      next.add(id);
    } else {
      next.delete(id);
    }
  }
  return Array.from(next);
}

export function applyAppToggleToConfig(
  cfg: StorefrontBrandingConfig,
  appId: ConsoleAppId,
  enabled: boolean,
): StorefrontBrandingConfig {
  const nextSet = resolveEnabledAppIds(cfg);
  if (enabled) {
    nextSet.add(appId);
  } else {
    nextSet.delete(appId);
  }
  const app = CONSOLE_APP_BY_ID[appId];
  const next: StorefrontBrandingConfig = {
    ...cfg,
    enabledApps: Array.from(nextSet),
  };
  if (app?.storefrontToggleKey) {
    next[app.storefrontToggleKey] = enabled;
  }
  return next;
}

export function applyBundleToggleToConfig(
  cfg: StorefrontBrandingConfig,
  bundle: ConsoleAppBundle,
  enabled: boolean,
): StorefrontBrandingConfig {
  let next = cfg;
  for (const appId of bundle.appIds) {
    next = applyAppToggleToConfig(next, appId, enabled);
  }
  return next;
}
