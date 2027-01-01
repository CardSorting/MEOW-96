// [LAYER: UI]
import type { TranslationKey } from "../i18n/types.ts";
import type { StoreArchetype } from "../types/galx.ts";
import { ROUTES } from "./routes.ts";

type NavTranslator = (key: TranslationKey, params?: Record<string, string | number>) => string;

interface NavEntryMeta {
  to: string;
  labelKey?: TranslationKey;
  fallbackLabel: string;
  group: string;
  groupKey?: TranslationKey;
  keywords: string[];
  end?: boolean;
}

interface NavGroupMeta {
  id: string;
  title: string;
  titleKey?: TranslationKey;
  items: NavEntryMeta[];
}

export const CONSOLE_NAV_GROUPS: NavGroupMeta[] = [
  {
    id: "home",
    title: "Home",
    titleKey: "store.nav.home" as TranslationKey,
    items: [
      { to: ROUTES.consoleOverview, labelKey: "console.nav.overview", fallbackLabel: "Home", group: "Home", groupKey: "store.nav.home" as TranslationKey, keywords: ["home", "overview", "dashboard", "summary", "metrics", "kpi", "checklist"] },
      { to: ROUTES.consoleAnalytics, labelKey: "console.nav.analytics", fallbackLabel: "Analytics", group: "Home", groupKey: "store.nav.home" as TranslationKey, keywords: ["revenue", "charts", "csv", "reports", "sales", "conversion"] },
      { to: ROUTES.consoleZenith, labelKey: "nav.item.zenith" as TranslationKey, fallbackLabel: "Zenith AI", group: "Home", groupKey: "store.nav.home" as TranslationKey, keywords: ["zenith", "ai", "operator", "conversion", "experiments", "marketing", "seo", "geo", "intelligence"] },
    ],
  },
  {
    id: "commerce",
    title: "Commerce",
    titleKey: "nav.group.commerce" as TranslationKey,
    items: [
      { to: ROUTES.consoleOrders, labelKey: "console.nav.orders", fallbackLabel: "Orders", group: "Commerce", groupKey: "nav.group.commerce" as TranslationKey, keywords: ["fulfillment", "checkout", "payments", "refunds", "ship", "shipping"] },
      { to: ROUTES.consoleProducts, labelKey: "console.nav.products", fallbackLabel: "Products", group: "Commerce", groupKey: "nav.group.commerce" as TranslationKey, keywords: ["catalog", "sku", "merch", "inventory", "items", "listings"] },
      { to: ROUTES.consoleCollections, labelKey: "console.nav.collections", fallbackLabel: "Collections", group: "Commerce", groupKey: "nav.group.commerce" as TranslationKey, keywords: ["categories", "bundles", "curated", "sets"] },
      { to: ROUTES.consoleCustomers, labelKey: "console.nav.customers", fallbackLabel: "Customers", group: "Commerce", groupKey: "nav.group.commerce" as TranslationKey, keywords: ["buyers", "fans", "patrons", "members", "crm", "directory"] },
      { to: ROUTES.consoleDeliveryRoutes, labelKey: "nav.item.deliveryRoutes" as TranslationKey, fallbackLabel: "Delivery Routes", group: "Commerce", groupKey: "nav.group.commerce" as TranslationKey, keywords: ["delivery", "routes", "driver", "dispatch", "local", "fleet", "optimize", "stops"] },
      { to: ROUTES.consoleSuppliers, labelKey: "console.nav.suppliers", fallbackLabel: "Suppliers", group: "Commerce", groupKey: "nav.group.commerce" as TranslationKey, keywords: ["vendors", "fulfillment", "print", "logistics", "wholesale"] },
    ],
  },
  {
    id: "marketing",
    title: "Marketing & Outreach",
    titleKey: "nav.group.marketing" as TranslationKey,
    items: [
      { to: ROUTES.consoleMessages, labelKey: "console.nav.messages", fallbackLabel: "Messages & Memberships", group: "Marketing & Outreach", groupKey: "nav.group.marketing" as TranslationKey, keywords: ["dm", "inbox", "chat", "outreach", "campaigns", "playbooks", "macros", "tips", "ppv", "tiers", "memberships"] },
      { to: ROUTES.consoleBio, labelKey: "console.nav.bio", fallbackLabel: "Link in Bio", group: "Marketing & Outreach", groupKey: "nav.group.marketing" as TranslationKey, keywords: ["profile", "instagram", "links", "nfc", "socials"] },
      { to: ROUTES.consoleLinks, labelKey: "console.nav.links", fallbackLabel: "Short Links", group: "Marketing & Outreach", groupKey: "nav.group.marketing" as TranslationKey, keywords: ["utm", "redirects", "galx.ai", "campaigns", "qr"] },
    ],
  },
  {
    id: "media",
    title: "Media & Digital",
    titleKey: "nav.group.media" as TranslationKey,
    items: [
      { to: ROUTES.consoleDigital, labelKey: "console.nav.digital", fallbackLabel: "Digital Assets", group: "Media & Digital", groupKey: "nav.group.media" as TranslationKey, keywords: ["downloads", "files", "cdn", "r2"] },
      { to: ROUTES.consoleMicroapps, labelKey: "nav.item.microapps" as TranslationKey, fallbackLabel: "Micro-App Store", group: "Media & Digital", groupKey: "nav.group.media" as TranslationKey, keywords: ["microapps", "github", "sandbox", "apps"] },
      { to: ROUTES.consoleEbooks, labelKey: "console.nav.ebooks", fallbackLabel: "Ebooks", group: "Media & Digital", groupKey: "nav.group.media" as TranslationKey, keywords: ["books", "comics", "artbook", "zine", "reader"] },
      { to: ROUTES.consoleMedia, labelKey: "console.nav.media", fallbackLabel: "Media Studio", group: "Media & Digital", groupKey: "nav.group.media" as TranslationKey, keywords: ["video", "audio", "r2", "vault", "streaming"] },
    ],
  },
  {
    id: "operations",
    title: "Online Store & Settings",
    titleKey: "nav.group.operations" as TranslationKey,
    items: [
      { to: ROUTES.consoleApps, fallbackLabel: "Apps", group: "Online Store & Settings", groupKey: "nav.group.operations" as TranslationKey, keywords: ["apps", "modules", "features", "plugins", "enable", "disable", "addons"] },
      { to: ROUTES.consoleStorefront, labelKey: "console.nav.storefront", fallbackLabel: "Online Store", group: "Online Store & Settings", groupKey: "nav.group.operations" as TranslationKey, keywords: ["storefront", "branding", "domain", "publish", "modules"] },
      { to: ROUTES.consoleSupport, labelKey: "console.nav.support", fallbackLabel: "Support", group: "Online Store & Settings", groupKey: "nav.group.operations" as TranslationKey, keywords: ["tickets", "helpdesk", "customer service"] },
      { to: ROUTES.consoleCompliance, labelKey: "console.nav.compliance", fallbackLabel: "Compliance", group: "Online Store & Settings", groupKey: "nav.group.operations" as TranslationKey, keywords: ["dmca", "copyright", "trust", "safety", "policies"] },
      { to: ROUTES.consoleBilling, labelKey: "console.nav.billing", fallbackLabel: "Billing & Payouts", group: "Online Store & Settings", groupKey: "nav.group.operations" as TranslationKey, keywords: ["billing", "plan", "pricing", "stripe", "connect", "payouts", "invoices", "subscription"] },
      { to: ROUTES.consoleSettings, labelKey: "console.nav.settings", fallbackLabel: "Settings", group: "Online Store & Settings", groupKey: "nav.group.operations" as TranslationKey, keywords: ["account", "api", "locales", "preferences", "security", "discounts", "team"] },
    ],
  },
];

export const ADMIN_NAV_GROUPS: NavGroupMeta[] = [
  {
    id: "overview",
    title: "Fleet & Access",
    titleKey: "nav.group.adminOverview" as TranslationKey,
    items: [
      { to: ROUTES.adminRoot, labelKey: "admin.nav.overview", fallbackLabel: "Overview", group: "Fleet & Access", groupKey: "nav.group.adminOverview" as TranslationKey, keywords: ["health", "status", "metrics", "admin"], end: true },
      { to: ROUTES.adminTenants, labelKey: "admin.nav.tenants", fallbackLabel: "Tenants", group: "Fleet & Access", groupKey: "nav.group.adminOverview" as TranslationKey, keywords: ["stores", "workspaces", "organizations"] },
      { to: ROUTES.adminUsers, labelKey: "admin.nav.users", fallbackLabel: "Users", group: "Fleet & Access", groupKey: "nav.group.adminOverview" as TranslationKey, keywords: ["accounts", "roles", "principals", "permissions"] },
      { to: ROUTES.adminOperations, labelKey: "admin.nav.operations", fallbackLabel: "Operations", group: "Fleet & Access", groupKey: "nav.group.adminOverview" as TranslationKey, keywords: ["jobs", "queues", "runtime", "infrastructure"] },
    ],
  },
  {
    id: "governance",
    title: "Governance & Trust",
    titleKey: "nav.group.adminGovernance" as TranslationKey,
    items: [
      { to: ROUTES.adminCompliance, labelKey: "admin.nav.compliance", fallbackLabel: "Compliance", group: "Governance & Trust", groupKey: "nav.group.adminGovernance" as TranslationKey, keywords: ["dmca", "moderation", "reports", "fraud", "safety"] },
      { to: ROUTES.adminAudit, labelKey: "admin.nav.audit", fallbackLabel: "Audit Log", group: "Governance & Trust", groupKey: "nav.group.adminGovernance" as TranslationKey, keywords: ["events", "security", "history", "ledger"] },
    ],
  },
  {
    id: "platform",
    title: "Platform",
    titleKey: "nav.group.adminPlatform" as TranslationKey,
    items: [
      { to: ROUTES.adminConfig, labelKey: "admin.nav.config", fallbackLabel: "Config", group: "Platform", groupKey: "nav.group.adminPlatform" as TranslationKey, keywords: ["flags", "environment", "settings", "federation"] },
      { to: ROUTES.adminBilling, labelKey: "admin.nav.billing", fallbackLabel: "Billing", group: "Platform", groupKey: "nav.group.adminPlatform" as TranslationKey, keywords: ["plans", "invoices", "subscriptions", "stripe"] },
    ],
  },
];

export const ALL_CONSOLE_NAV_ITEMS: NavEntryMeta[] = CONSOLE_NAV_GROUPS.flatMap((g) => g.items);
export const ALL_ADMIN_NAV_ITEMS: NavEntryMeta[] = ADMIN_NAV_GROUPS.flatMap((g) => g.items);

interface ConsoleSubnavItem {
  to: string;
  label: string;
  labelKey?: TranslationKey;
  exact?: boolean;
}

export const CONSOLE_SECTION_SUBNAV: Record<string, ConsoleSubnavItem[]> = {
  [ROUTES.consoleProducts]: [
    { to: ROUTES.consoleProducts, label: "All Products", labelKey: "store.footer.allProducts", exact: true },
    { to: ROUTES.consoleProductNew, label: "Add Product", labelKey: "nav.sub.addProduct" as TranslationKey, exact: true },
  ],
  [ROUTES.consoleMessages]: [
    { to: ROUTES.consoleMessages, label: "Customer Inbox", labelKey: "nav.sub.inbox" as TranslationKey, exact: true },
    { to: `${ROUTES.consoleMessages}?tab=outreach`, label: "Outreach Campaigns", labelKey: "nav.sub.outreach" as TranslationKey, exact: true },
    { to: `${ROUTES.consoleMessages}?tab=macros`, label: "Quick Replies & Widget", labelKey: "nav.sub.macros" as TranslationKey, exact: true },
  ],
  [ROUTES.consoleStorefront]: [
    { to: ROUTES.consoleStorefront, label: "Brand & Address", labelKey: "nav.sub.brandAddress" as TranslationKey, exact: true },
    { to: ROUTES.consoleStorefrontSection("modules"), label: "Modules", labelKey: "nav.sub.modules" as TranslationKey },
    { to: ROUTES.consoleStorefrontSection("localization"), label: "Languages", labelKey: "lang.switcherLabel" },
    { to: ROUTES.consoleStorefrontSection("danger"), label: "Lifecycle", labelKey: "nav.sub.lifecycle" as TranslationKey },
  ],
  [ROUTES.consoleBilling]: [
    { to: ROUTES.consoleBilling, label: "Overview", labelKey: "console.nav.overview", exact: true },
    { to: ROUTES.consoleBillingSection("payouts"), label: "Stripe Payouts", labelKey: "nav.sub.stripePayouts" as TranslationKey },
    { to: ROUTES.consoleBillingCrypto, label: "Crypto Payouts", labelKey: "nav.sub.cryptoPayouts" as TranslationKey },
    { to: ROUTES.consoleBillingSection("plans"), label: "Plans & Usage", labelKey: "nav.sub.plansUsage" as TranslationKey },
    { to: ROUTES.consoleBillingSection("invoices"), label: "Fees & Invoices", labelKey: "nav.sub.feesInvoices" as TranslationKey },
  ],
  [ROUTES.consoleSettings]: [
    { to: ROUTES.consoleSettings, label: "General", labelKey: "nav.sub.general" as TranslationKey, exact: true },
    { to: ROUTES.consoleSettingsSection("team"), label: "Team & Access", labelKey: "nav.sub.teamAccess" as TranslationKey },
    { to: ROUTES.consoleSettingsSection("discounts"), label: "Discounts", labelKey: "nav.sub.discounts" as TranslationKey },
    { to: ROUTES.consoleSettingsSection("languages"), label: "Languages", labelKey: "lang.switcherLabel" },
    { to: ROUTES.consoleSettingsSection("developers"), label: "Apps & Automations", labelKey: "nav.sub.developers" as TranslationKey },
  ],
  [ROUTES.consoleMedia]: [
    { to: ROUTES.consoleMedia, label: "Tracks & Clips", labelKey: "nav.sub.tracksClips" as TranslationKey, exact: true },
    { to: ROUTES.consoleMediaSection("albums"), label: "Albums", labelKey: "nav.sub.albums" as TranslationKey },
    { to: ROUTES.consoleMediaSection("playlists"), label: "Playlists", labelKey: "nav.sub.playlists" as TranslationKey },
  ],
  [ROUTES.consoleEbooks]: [
    { to: ROUTES.consoleEbooks, label: "Library", labelKey: "nav.sub.library" as TranslationKey, exact: true },
    { to: ROUTES.consoleEbooksSection("upload"), label: "Upload eBook", labelKey: "nav.sub.uploadEbook" as TranslationKey },
    { to: ROUTES.consoleEbooksSection("compose"), label: "Write Manuscript", labelKey: "nav.sub.writeManuscript" as TranslationKey },
  ],
  [ROUTES.consoleBio]: [
    { to: ROUTES.consoleBio, label: "Profile & Tiles", exact: true },
    { to: ROUTES.consoleBioSection("checkout"), label: "Direct-Sale Checkout" },
    { to: ROUTES.consoleBioSection("links"), label: "Socials & Links" },
    { to: ROUTES.consoleBioSection("share"), label: "Drop Links & QR/NFC" },
  ],
  [ROUTES.consoleCompliance]: [
    { to: ROUTES.consoleCompliance, label: "Reports", labelKey: "nav.sub.reports" as TranslationKey, exact: true },
    { to: ROUTES.consoleComplianceSection("policy"), label: "Policy & Copyright", labelKey: "nav.sub.policyCopyright" as TranslationKey },
    { to: ROUTES.consoleComplianceSection("blocks"), label: "Message Blocks", labelKey: "nav.sub.messageBlocks" as TranslationKey },
    { to: ROUTES.consoleComplianceSection("events"), label: "Safety Log", labelKey: "nav.sub.safetyLog" as TranslationKey },
  ],
};

const STOREFRONT_SECTION_LABELS: Record<string, string> = {
  overview: "Brand & Address",
  modules: "Modules & Features",
  localization: "Languages & Safety",
  danger: "Lifecycle & Danger",
};
const SETTINGS_SECTION_LABELS: Record<string, string> = {
  general: "General",
  team: "Team & Access",
  discounts: "Discounts",
  languages: "Languages",
  developers: "Apps & Automations",
};
const MEDIA_SECTION_LABELS: Record<string, string> = {
  tracks: "Tracks & Clips",
  albums: "Albums & Releases",
  playlists: "Playlists",
};
const DIGITAL_SECTION_LABELS: Record<string, string> = {
  assets: "Digital Assets",
  microapps: "GitHub Micro-Apps",
};
const EBOOKS_SECTION_LABELS: Record<string, string> = {
  library: "Library",
  upload: "Upload eBook",
  compose: "Write Manuscript",
};
const BIO_SECTION_LABELS: Record<string, string> = {
  checkout: "Direct-Sale Checkout",
  links: "Socials & Links",
  share: "Drop Links & QR/NFC",
};
const COMPLIANCE_SECTION_LABELS: Record<string, string> = {
  reports: "Reports",
  policy: "DM Policy & Copyright",
  blocks: "Blocks",
  events: "Safety Log",
};
const BILLING_SECTION_LABELS: Record<string, string> = {
  overview: "Billing Overview",
  payouts: "Stripe Connect Payouts",
  plans: "Plans & Usage",
  invoices: "Fees & Invoices",
};

const SECTION_LABEL_KEYS: Record<string, Record<string, TranslationKey>> = {
  [ROUTES.consoleStorefront]: { overview: "nav.sub.brandAddress" as TranslationKey, modules: "nav.sub.modules" as TranslationKey, localization: "lang.switcherLabel", danger: "nav.sub.lifecycle" as TranslationKey },
  [ROUTES.consoleSettings]: { general: "nav.sub.general" as TranslationKey, team: "nav.sub.teamAccess" as TranslationKey, discounts: "nav.sub.discounts" as TranslationKey, languages: "lang.switcherLabel", developers: "nav.sub.developers" as TranslationKey },
  [ROUTES.consoleMedia]: { tracks: "nav.sub.tracksClips" as TranslationKey, albums: "nav.sub.albums" as TranslationKey, playlists: "nav.sub.playlists" as TranslationKey },
  [ROUTES.consoleDigital]: { assets: "console.nav.digital", microapps: "nav.item.microapps" as TranslationKey },
  [ROUTES.consoleEbooks]: { library: "nav.sub.library" as TranslationKey, upload: "nav.sub.uploadEbook" as TranslationKey, compose: "nav.sub.writeManuscript" as TranslationKey },
  [ROUTES.consoleCompliance]: { reports: "nav.sub.reports" as TranslationKey, policy: "nav.sub.policyCopyright" as TranslationKey, blocks: "nav.sub.messageBlocks" as TranslationKey, events: "nav.sub.safetyLog" as TranslationKey },
  [ROUTES.consoleBilling]: { overview: "console.nav.overview", payouts: "nav.sub.stripePayouts" as TranslationKey, plans: "nav.sub.plansUsage" as TranslationKey, invoices: "nav.sub.feesInvoices" as TranslationKey },
};

function humanizeSlug(slug: string): string {
  const decoded = decodeURIComponent(slug).replace(/[-_]+/g, " ").trim();
  if (!decoded) return slug;
  return decoded.replace(/\b\w/g, (c) => c.toUpperCase());
}

interface BreadcrumbTrail {
  surfaceLabel: string;
  surfaceTo: string;
  groupLabel: string | null;
  groupLabelKey?: TranslationKey;
  groupTo: string | null;
  pageLabel: string;
  pageLabelKey?: TranslationKey;
}

export function resolveRouteBreadcrumb(pathname: string): BreadcrumbTrail | null {
  const cleanPath = pathname.replace(/\/+$/, "") || "/";

  const consoleMatch = ALL_CONSOLE_NAV_ITEMS.find((item) => item.to === cleanPath);
  if (consoleMatch) {
    const groupObj = CONSOLE_NAV_GROUPS.find((g) => g.title === consoleMatch.group);
    return {
      surfaceLabel: "Console",
      surfaceTo: ROUTES.consoleOverview,
      groupLabel: consoleMatch.group,
      groupLabelKey: consoleMatch.groupKey ?? groupObj?.titleKey,
      groupTo: groupObj?.items[0]?.to ?? null,
      pageLabel: consoleMatch.fallbackLabel,
      pageLabelKey: consoleMatch.labelKey,
    };
  }

  if (cleanPath === ROUTES.consoleProductNew) {
    return { surfaceLabel: "Console", surfaceTo: ROUTES.consoleOverview, groupLabel: "Products", groupLabelKey: "console.nav.products", groupTo: ROUTES.consoleProducts, pageLabel: "Add Product", pageLabelKey: "nav.sub.addProduct" as TranslationKey };
  }
  if (cleanPath.startsWith(`${ROUTES.consoleProducts}/`) && cleanPath.endsWith("/edit")) {
    return { surfaceLabel: "Console", surfaceTo: ROUTES.consoleOverview, groupLabel: "Products", groupLabelKey: "console.nav.products", groupTo: ROUTES.consoleProducts, pageLabel: "Edit Product", pageLabelKey: "nav.crumb.editProduct" as TranslationKey };
  }
  if (cleanPath.startsWith(`${ROUTES.consoleOrders}/`)) {
    const rest = cleanPath.slice(`${ROUTES.consoleOrders}/`.length);
    const [rawOrderId, rawSub] = rest.split("/");
    const orderId = decodeURIComponent(rawOrderId ?? "");
    const subLabels: Record<string, string> = {
      fulfillment: "Fulfillment",
      picking: "Picking & Custody",
      returns: "Returns & Refunds",
    };
    const subLabel = rawSub ? subLabels[rawSub.toLowerCase()] : undefined;
    return {
      surfaceLabel: "Console",
      surfaceTo: ROUTES.consoleOverview,
      groupLabel: "Orders",
      groupLabelKey: "console.nav.orders",
      groupTo: ROUTES.consoleOrders,
      pageLabel: subLabel ? `Order ${orderId} · ${subLabel}` : `Order ${orderId}`,
    };
  }
  if (cleanPath.startsWith(`${ROUTES.consoleMicroapps}/new`)) {
    return { surfaceLabel: "Console", surfaceTo: ROUTES.consoleOverview, groupLabel: "Micro-App Store", groupLabelKey: "nav.item.microapps" as TranslationKey, groupTo: ROUTES.consoleMicroapps, pageLabel: "Release App", pageLabelKey: "nav.crumb.releaseApp" as TranslationKey };
  }
  if (cleanPath === ROUTES.consoleCustomerNew) {
    return { surfaceLabel: "Console", surfaceTo: ROUTES.consoleOverview, groupLabel: "Customers", groupLabelKey: "console.nav.customers", groupTo: ROUTES.consoleCustomers, pageLabel: "Add Customer", pageLabelKey: "nav.crumb.addCustomer" as TranslationKey };
  }
  if (cleanPath.startsWith(`${ROUTES.consoleCustomers}/`)) {
    return { surfaceLabel: "Console", surfaceTo: ROUTES.consoleOverview, groupLabel: "Customers", groupLabelKey: "console.nav.customers", groupTo: ROUTES.consoleCustomers, pageLabel: "Customer Profile", pageLabelKey: "nav.crumb.customerProfile" as TranslationKey };
  }
  if (cleanPath.startsWith(`${ROUTES.consoleCollections}/`)) {
    const slug = cleanPath.slice(`${ROUTES.consoleCollections}/`.length);
    return { surfaceLabel: "Console", surfaceTo: ROUTES.consoleOverview, groupLabel: "Collections", groupLabelKey: "console.nav.collections", groupTo: ROUTES.consoleCollections, pageLabel: humanizeSlug(slug) };
  }
  if (cleanPath.startsWith(`${ROUTES.consoleSuppliers}/`)) {
    return { surfaceLabel: "Console", surfaceTo: ROUTES.consoleOverview, groupLabel: "Suppliers", groupLabelKey: "console.nav.suppliers", groupTo: ROUTES.consoleSuppliers, pageLabel: "Supplier Profile", pageLabelKey: "nav.crumb.supplierProfile" as TranslationKey };
  }
  if (cleanPath.startsWith(`${ROUTES.consoleSupport}/`)) {
    const ticketId = decodeURIComponent(cleanPath.slice(`${ROUTES.consoleSupport}/`.length));
    return { surfaceLabel: "Console", surfaceTo: ROUTES.consoleOverview, groupLabel: "Support", groupLabelKey: "console.nav.support", groupTo: ROUTES.consoleSupport, pageLabel: `Ticket ${ticketId}` };
  }
  if (cleanPath.startsWith(`${ROUTES.consoleMessages}/`)) {
    return { surfaceLabel: "Console", surfaceTo: ROUTES.consoleOverview, groupLabel: "Messages", groupLabelKey: "console.nav.messages", groupTo: ROUTES.consoleMessages, pageLabel: "Conversation", pageLabelKey: "nav.crumb.conversation" as TranslationKey };
  }

  const sectionMaps: Array<{
    prefix: string;
    groupLabel: string;
    groupLabelKey: TranslationKey;
    groupTo: string;
    labels: Record<string, string>;
  }> = [
    { prefix: `${ROUTES.consoleStorefront}/`, groupLabel: "Storefront", groupLabelKey: "console.nav.storefront", groupTo: ROUTES.consoleStorefront, labels: STOREFRONT_SECTION_LABELS },
    { prefix: `${ROUTES.consoleSettings}/`, groupLabel: "Settings", groupLabelKey: "console.nav.settings", groupTo: ROUTES.consoleSettings, labels: SETTINGS_SECTION_LABELS },
    { prefix: `${ROUTES.consoleMedia}/`, groupLabel: "Media Studio", groupLabelKey: "console.nav.media", groupTo: ROUTES.consoleMedia, labels: MEDIA_SECTION_LABELS },
    { prefix: `${ROUTES.consoleDigital}/`, groupLabel: "Digital & Apps", groupLabelKey: "console.nav.digital", groupTo: ROUTES.consoleDigital, labels: DIGITAL_SECTION_LABELS },
    { prefix: `${ROUTES.consoleEbooks}/`, groupLabel: "Ebooks", groupLabelKey: "console.nav.ebooks", groupTo: ROUTES.consoleEbooks, labels: EBOOKS_SECTION_LABELS },
    { prefix: `${ROUTES.consoleBio}/`, groupLabel: "Link in Bio", groupLabelKey: "console.nav.bio", groupTo: ROUTES.consoleBio, labels: BIO_SECTION_LABELS },
    { prefix: `${ROUTES.consoleCompliance}/`, groupLabel: "Compliance", groupLabelKey: "console.nav.compliance", groupTo: ROUTES.consoleCompliance, labels: COMPLIANCE_SECTION_LABELS },
    { prefix: `${ROUTES.consoleBilling}/`, groupLabel: "Billing & Payouts", groupLabelKey: "console.nav.billing", groupTo: ROUTES.consoleBilling, labels: BILLING_SECTION_LABELS },
  ];

  for (const entry of sectionMaps) {
    if (cleanPath.startsWith(entry.prefix)) {
      const section = decodeURIComponent(cleanPath.slice(entry.prefix.length)).toLowerCase();
      const mapped = entry.labels[section];
      const pageLabelKey = SECTION_LABEL_KEYS[entry.groupTo]?.[section];
      return {
        surfaceLabel: "Console",
        surfaceTo: ROUTES.consoleOverview,
        groupLabel: entry.groupLabel,
        groupLabelKey: entry.groupLabelKey,
        groupTo: entry.groupTo,
        pageLabel: mapped ?? humanizeSlug(section),
        pageLabelKey,
      };
    }
  }

  const adminMatch = ALL_ADMIN_NAV_ITEMS.find((item) => item.to === cleanPath);
  if (adminMatch) {
    const groupObj = ADMIN_NAV_GROUPS.find((g) => g.title === adminMatch.group);
    return {
      surfaceLabel: "Platform Admin",
      surfaceTo: ROUTES.adminRoot,
      groupLabel: adminMatch.group,
      groupLabelKey: adminMatch.groupKey ?? groupObj?.titleKey,
      groupTo: groupObj?.items[0]?.to ?? null,
      pageLabel: adminMatch.fallbackLabel,
      pageLabelKey: adminMatch.labelKey,
    };
  }

  return null;
}

interface StorefrontCrumb {
  label: string;
  to?: string;
}

const INFO_PAGE_LABELS: Record<string, { label: string; key: TranslationKey }> = {
  about: { label: "About Us", key: "store.footer.aboutUs" },
  contact: { label: "Contact Support", key: "store.footer.contactSupport" },
  returns: { label: "Purchase & Returns", key: "store.footer.purchaseReturns" },
  faq: { label: "Support Knowledge Base", key: "store.footer.supportKb" },
  privacy: { label: "Privacy Policy", key: "store.footer.privacyPolicy" },
  cookies: { label: "Cookie Policy", key: "store.footer.cookiePolicy" },
  terms: { label: "Terms of Service", key: "store.footer.termsOfService" },
  copyright: { label: "Copyright & DMCA", key: "store.footer.copyrightDmca" },
  conduct: { label: "Conduct & Safety", key: "store.footer.conductSafety" },
  safety: { label: "Conduct & Safety", key: "store.footer.conductSafety" },
  fraud: { label: "Anti-Fraud Policy", key: "store.footer.conductSafety" },
  accessibility: { label: "Accessibility Statement", key: "store.footer.accessibilityStatement" },
};

function tx(t: NavTranslator | undefined, key: TranslationKey, fallback: string, params?: Record<string, string | number>): string {
  if (!t) return fallback;
  const val = t(key, params);
  return val && val !== key ? val : fallback;
}

export function resolveStorefrontBreadcrumb(
  pathname: string,
  slug: string,
  storeName: string,
  t?: NavTranslator,
): StorefrontCrumb[] | null {
  if (!slug) return null;
  const clean = pathname.replace(/\/+$/, "");
  const rootPath = ROUTES.storeRoot(slug);
  if (!clean.startsWith(rootPath) || clean === rootPath) return null;

  const rest = clean.slice(rootPath.length);
  const homeCrumb: StorefrontCrumb = { label: storeName || slug, to: rootPath };

  if (rest === "/track") return [homeCrumb, { label: tx(t, "store.kb.orderLookupBtn", "Track Order") }];
  if (rest === "/account") return [homeCrumb, { label: tx(t, "store.account.customerTitle", "Customer Account") }];
  if (rest === "/messages") return [homeCrumb, { label: tx(t, "store.nav.messages", "Direct Messages") }];
  if (rest === "/apps") return [homeCrumb, { label: tx(t, "store.nav.apps", "Digital & Micro-Apps") }];
  if (rest === "/ebooks") return [homeCrumb, { label: tx(t, "store.footer.ebooksReader", "eBooks Library") }];
  if (rest === "/media") return [homeCrumb, { label: tx(t, "store.footer.audioVideo", "Audio & Video") }];
  if (rest === "/bio") return [homeCrumb, { label: tx(t, "store.nav.linkInBio", "Link in Bio") }];
  if (rest === "/bio/bag") {
    return [
      homeCrumb,
      { label: tx(t, "store.nav.linkInBio", "Link in Bio"), to: ROUTES.storeBio(slug) },
      { label: tx(t, "store.cart.drawerTitle", "Bag") },
    ];
  }
  if (rest === "/bio/drop") {
    return [
      homeCrumb,
      { label: tx(t, "store.nav.linkInBio", "Link in Bio"), to: ROUTES.storeBio(slug) },
      { label: tx(t, "store.ext.bio.dropKitTitle", "Featured Drop") },
    ];
  }
  if (rest === "/bio/share") {
    return [
      homeCrumb,
      { label: tx(t, "store.nav.linkInBio", "Link in Bio"), to: ROUTES.storeBio(slug) },
      { label: tx(t, "store.bio.tapShare", "Share & Pass") },
    ];
  }
  if (rest.startsWith("/bio/item/")) {
    const itemSlug = rest.slice("/bio/item/".length);
    return [
      homeCrumb,
      { label: tx(t, "store.nav.linkInBio", "Link in Bio"), to: ROUTES.storeBio(slug) },
      { label: humanizeSlug(itemSlug) },
    ];
  }
  if (rest.startsWith("/orders/")) {
    const orderId = decodeURIComponent(rest.slice("/orders/".length));
    return [
      homeCrumb,
      { label: tx(t, "store.nav.account", "Account"), to: ROUTES.storeAccount(slug) },
      { label: tx(t, "store.order.title", `Order ${orderId}`, { orderId }) },
    ];
  }
  if (rest.startsWith("/pages/")) {
    const pageSlug = decodeURIComponent(rest.slice("/pages/".length)).toLowerCase();
    const info = INFO_PAGE_LABELS[pageSlug];
    return [homeCrumb, { label: info ? tx(t, info.key, info.label) : pageSlug }];
  }
  return null;
}

export interface CreateStoreModalPreset {
  archetype?: StoreArchetype;
  name?: string;
  handle?: string;
  themeId?: string;
  currency?: string;
}

export function openCreateStoreModal(
  presetOrArchetype?: StoreArchetype | CreateStoreModalPreset,
): void {
  if (typeof window !== "undefined") {
    const detail: CreateStoreModalPreset | undefined =
      typeof presetOrArchetype === "string" ? { archetype: presetOrArchetype } : presetOrArchetype;
    window.dispatchEvent(new CustomEvent("galx:open-create-store", { detail }));
  }
}
