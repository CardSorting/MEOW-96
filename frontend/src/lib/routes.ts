// [LAYER: UI]
import { slugify } from "./format.ts";

export const toCollectionSlug = slugify;

export const ROUTES = {
  // Public Dual-Ecosystem Home (.org Open Source + .com Managed Cloud), Installer, Extend, Playground & Discover
  home: "/",
  setup: "/setup",
  openSource: "/open-source",
  openSourceHosting: "/open-source/hosting",
  openSourceDevelopers: "/open-source/developers",
  openSourceCommunity: "/open-source/community",
  cloud: "/cloud",
  cloudAgencies: "/cloud/agencies",
  cloudVip: "/cloud/vip",
  cloudStudio: "/cloud/studio",
  playground: "/playground",
  extend: "/extend",
  extendBlueprints: "/extend/blueprints",
  showcase: "/showcase",
  pricing: "/pricing",
  terms: "/terms",
  play: "/play",
  playCategory: (category: string) => `/play/${encodeURIComponent(category)}`,
  templates: "/templates",
  templateDetail: (slug: string) => `/templates/${encodeURIComponent(slug)}`,
  benchmarks: "/benchmarks",
  benchmarkDetail: (slug: string) => `/benchmarks/${encodeURIComponent(slug)}`,
  compare: "/compare",
  sell: "/sell",
  sellDetail: (item: string) => `/sell/${encodeURIComponent(item)}`,
  countries: "/countries",
  countryDetail: (country: string) => `/countries/${encodeURIComponent(country)}`,
  engines: "/engines",
  engineDetail: (engine: string) => `/engines/${encodeURIComponent(engine)}`,
  versus: "/versus",
  versusDetail: (pair: string) => `/versus/${encodeURIComponent(pair)}`,
  alternatives: "/alternatives",
  alternativeDetail: (competitor: string) =>
    `/alternatives/${encodeURIComponent(competitor)}`,
  compareDetail: (slug: string) => `/compare/${encodeURIComponent(slug)}`,
  solutions: "/solutions",
  solutionDetail: (slug: string) => `/solutions/${encodeURIComponent(slug)}`,
  tools: "/tools",
  toolDetail: (slug: string) => `/tools/${encodeURIComponent(slug)}`,
  migrate: "/migrate",
  migrateDetail: (platform: string) => `/migrate/${encodeURIComponent(platform)}`,
  glossary: "/glossary",
  glossaryDetail: (term: string) => `/glossary/${encodeURIComponent(term)}`,
  blog: "/blog",
  blogArticle: (slug: string) => `/blog/${encodeURIComponent(slug)}`,
  discover: "/discover",
  discoverStores: "/discover/stores",
  discoverApps: "/discover/apps",
  discoverProductDetail: (productId: string, storeSlug?: string) =>
    storeSlug
      ? `/discover/products/${encodeURIComponent(productId)}?store=${encodeURIComponent(storeSlug)}`
      : `/discover/products/${encodeURIComponent(productId)}`,
  discoverStoreDetail: (storeSlug: string) =>
    `/discover/stores/${encodeURIComponent(storeSlug)}`,
  discoverAppDetail: (appId: string) =>
    `/discover/apps/${encodeURIComponent(appId)}`,

  // Dedicated Onboarding & Store/Plan Creation Schema
  onboarding: "/onboarding",
  onboardingPlan: "/onboarding/plan",
  onboardingStore: "/onboarding/store",

  // Merchant Store Workspace (Primary Surface)
  consoleRoot: "/console",
  consoleAuth: "/console/auth",
  consoleOnboarding: "/console/onboarding",
  consoleOverview: "/console/overview",
  consoleCreate: "/console/create",
  consoleAnalytics: "/console/analytics",
  consoleZenith: "/console/zenith",
  consoleProducts: "/console/products",
  consoleProductNew: "/console/products/new",
  consoleProductEdit: (productId: string) =>
    `/console/products/${encodeURIComponent(productId)}/edit`,
  consoleCollections: "/console/collections",
  consoleCollectionDetail: (collectionSlug: string) =>
    `/console/collections/${encodeURIComponent(collectionSlug)}`,
  consoleOrders: "/console/orders",
  consoleOrderDetail: (orderId: string) =>
    `/console/orders/${encodeURIComponent(orderId)}`,
  consoleOrderSection: (
    orderId: string,
    section: "overview" | "fulfillment" | "picking" | "returns",
  ) =>
    section === "overview"
      ? `/console/orders/${encodeURIComponent(orderId)}`
      : `/console/orders/${encodeURIComponent(orderId)}/${section}`,
  consoleDeliveryRoutes: "/console/delivery-routes",
  consoleCustomers: "/console/customers",
  consoleCustomerNew: "/console/customers/new",
  consoleCustomerDetail: (customerId: string) =>
    `/console/customers/${encodeURIComponent(customerId)}`,
  consoleSuppliers: "/console/suppliers",
  consoleSupplierDetail: (supplierId: string) =>
    `/console/suppliers/${encodeURIComponent(supplierId)}`,
  consoleSupport: "/console/support",
  consoleSupportTicket: (ticketId: string) =>
    `/console/support/${encodeURIComponent(ticketId)}`,
  consoleLinks: "/console/links",
  consoleBio: "/console/bio",
  consoleBioSection: (section: "checkout" | "links" | "share") =>
    `/console/bio/${encodeURIComponent(section)}`,
  consoleMessages: "/console/messages",
  consoleMessageThread: (threadId: string) =>
    `/console/messages/${encodeURIComponent(threadId)}`,
  consoleDigital: "/console/digital",
  consoleMicroapps: "/console/microapps",
  consoleMicroappNewStep: (
    step: "source" | "listing" | "data-safety" | "content-rating" | "review",
  ) => `/console/microapps/new/${step}`,
  consoleDigitalSection: (section: string) =>
    `/console/digital/${encodeURIComponent(section)}`,
  consoleEbooks: "/console/ebooks",
  consoleEbooksSection: (section: string) =>
    `/console/ebooks/${encodeURIComponent(section)}`,
  consoleMedia: "/console/media",
  consoleMediaSection: (section: string) =>
    `/console/media/${encodeURIComponent(section)}`,
  consoleCompliance: "/console/compliance",
  consoleComplianceSection: (section: string) =>
    `/console/compliance/${encodeURIComponent(section)}`,
  consoleStorefront: "/console/storefront",
  consoleStorefrontSection: (section: string) =>
    `/console/storefront/${encodeURIComponent(section)}`,
  consoleApps: "/console/apps",
  consoleBilling: "/console/billing",
  consoleBillingSection: (section: string) =>
    `/console/billing/${encodeURIComponent(section)}`,
  consoleBillingCrypto: "/console/billing/crypto",
  consoleBillingCryptoSetup: "/console/billing/crypto/setup",
  consoleBillingCryptoWithdraw: "/console/billing/crypto/withdraw",
  consoleBillingCryptoHistory: "/console/billing/crypto/history",
  consoleSettings: "/console/settings",
  consoleSettingsSection: (section: string) =>
    `/console/settings/${encodeURIComponent(section)}`,

  // Platform Administration
  adminRoot: "/galx/admin",
  adminTenants: "/galx/admin/tenants",
  adminUsers: "/galx/admin/users",
  adminOperations: "/galx/admin/operations",
  adminCompliance: "/galx/admin/compliance",
  adminConfig: "/galx/admin/config",
  adminBilling: "/galx/admin/billing",
  adminAudit: "/galx/admin/audit",

  // Customer Storefront
  storeRoot: (slug: string) => `/store/${encodeURIComponent(slug)}`,
  storeCollections: (slug: string, category?: string) =>
    category
      ? `/store/${encodeURIComponent(slug)}/collections/${encodeURIComponent(toCollectionSlug(category) || category)}`
      : `/store/${encodeURIComponent(slug)}/collections`,
  storeProducts: (slug: string) => `/store/${encodeURIComponent(slug)}/products`,
  storeProductDetail: (slug: string, productId: string) =>
    `/store/${encodeURIComponent(slug)}/products/${encodeURIComponent(productId)}`,
  storeCart: (slug: string) => `/store/${encodeURIComponent(slug)}/cart`,
  storeCheckout: (slug: string) => `/store/${encodeURIComponent(slug)}/checkout`,
  storeOrderConfirmation: (slug: string, orderId: string) =>
    `/store/${encodeURIComponent(slug)}/orders/${encodeURIComponent(orderId)}`,
  storeTrack: (slug: string) => `/store/${encodeURIComponent(slug)}/track`,
  storeDriverRun: (slug: string, routeId: string) =>
    `/store/${encodeURIComponent(slug)}/driver/${encodeURIComponent(routeId)}`,
  storeAccount: (slug: string) => `/store/${encodeURIComponent(slug)}/account`,
  storePage: (slug: string, pageSlug: string) =>
    `/store/${encodeURIComponent(slug)}/pages/${encodeURIComponent(pageSlug)}`,
  storeBio: (slug: string) => `/store/${encodeURIComponent(slug)}/bio`,
  storeBioItem: (slug: string, productId: string, variantId?: string) => {
    const base = `/store/${encodeURIComponent(slug)}/bio/item/${encodeURIComponent(productId)}`;
    return variantId ? `${base}?variant=${encodeURIComponent(variantId)}` : base;
  },
  storeBioBag: (slug: string) => `/store/${encodeURIComponent(slug)}/bio/bag`,
  storeBioDrop: (
    slug: string,
    params?: { pick?: string; promo?: string; title?: string },
  ) => {
    const base = `/store/${encodeURIComponent(slug)}/bio/drop`;
    if (!params) return base;
    const qs = new URLSearchParams();
    if (params.pick?.trim()) qs.set("pick", params.pick.trim());
    if (params.promo?.trim()) qs.set("promo", params.promo.trim());
    if (params.title?.trim()) qs.set("title", params.title.trim());
    const query = qs.toString();
    return query ? `${base}?${query}` : base;
  },
  storeBioShare: (slug: string) => `/store/${encodeURIComponent(slug)}/bio/share`,
  storeMessages: (slug: string) => `/store/${encodeURIComponent(slug)}/messages`,
  storeApps: (slug: string) => `/store/${encodeURIComponent(slug)}/apps`,
  storeAppDetail: (slug: string, appId: string) =>
    `/store/${encodeURIComponent(slug)}/apps/${encodeURIComponent(appId)}`,
  storeEbooks: (slug: string) => `/store/${encodeURIComponent(slug)}/ebooks`,
  storeMedia: (slug: string) => `/store/${encodeURIComponent(slug)}/media`,
  storeMediaAlbum: (slug: string, albumId: string) =>
    `/store/${encodeURIComponent(slug)}/media?tab=albums&album=${encodeURIComponent(albumId)}`,
  storeMediaPlaylist: (slug: string, playlistId: string) =>
    `/store/${encodeURIComponent(slug)}/media?tab=playlists&playlist=${encodeURIComponent(playlistId)}`,
} as const;

type SurfaceKind =
  | "landing"
  | "marketing"
  | "blog"
  | "discover"
  | "console"
  | "admin"
  | "storefront";

export function detectSurface(pathname: string): SurfaceKind {
  if (pathname === "/" || pathname === "/terms") return "landing";
  if (
    pathname === "/setup" ||
    pathname === "/open-source" ||
    pathname.startsWith("/open-source/") ||
    pathname === "/cloud" ||
    pathname.startsWith("/cloud/") ||
    pathname === "/playground" ||
    pathname === "/extend" ||
    pathname.startsWith("/extend/") ||
    pathname === "/showcase" ||
    pathname === "/pricing" ||
    pathname === "/play" ||
    pathname.startsWith("/play/") ||
    pathname === "/templates" ||
    pathname.startsWith("/templates/") ||
    pathname === "/alternatives" ||
    pathname.startsWith("/alternatives/") ||
    pathname.startsWith("/compare/") ||
    pathname === "/solutions" ||
    pathname.startsWith("/solutions/") ||
    pathname === "/tools" ||
    pathname.startsWith("/tools/") ||
    pathname === "/migrate" ||
    pathname.startsWith("/migrate/") ||
    pathname === "/glossary" ||
    pathname.startsWith("/glossary/")
  ) {
    return "marketing";
  }
  if (pathname === "/blog" || pathname.startsWith("/blog/")) return "blog";
  if (pathname === "/discover" || pathname.startsWith("/discover/")) return "discover";
  if (pathname.startsWith("/galx/admin")) return "admin";
  if (pathname.startsWith("/store/")) return "storefront";
  return "console";
}
