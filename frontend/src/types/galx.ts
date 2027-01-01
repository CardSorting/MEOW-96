// [LAYER: UI]
import type { InferenceTierKind, SubscriptionBillingStatus } from "./billing.ts";

export * from "./admin.ts";
export * from "./billing.ts";

export interface IntendedUpgradePlan {
  tier: InferenceTierKind;
  billing: "monthly" | "annual";
  marketingPlan?: string;
}

export interface PlatformSettings {
  apiBaseUrl: string;
  bearerToken: string;
  tenantId: string;
  activeStoreSlug: string;
  themeMode: "light" | "dark";
  locale?: string;
  sessionActive?: boolean;
  intendedPlan?: IntendedUpgradePlan | null;
}

export interface PlatformAuthSession {
  account_id: string;
  email: string;
  display_name: string;
  tenant_id: string;
  tenant_name: string;
  tenant_slug: string;
  plan_tier: InferenceTierKind;
  subscription_status?: SubscriptionBillingStatus;
  tier_subscribed?: boolean;
  role_id: string;
  permissions: string[];
  is_platform_admin?: boolean;
  platform_role?: string | null;
  token_id: string;
  bearer_token: string;
  expires_at: string | null;
  initial_store?: CmsAppRecord;
  owner_portal_token?: string;
  initial_store_warning?: string;
}

export type StoreArchetype = "business" | "artist" | "creator" | "publisher";

export interface TenantStoreSetupRequest {
  name: string;
  tagline?: string;
  slug?: string;
  publish?: boolean;
  visibility?: "public" | "workspace" | "private";
  custom_domain?: string;
  currency?: string;
  support_email?: string;
  default_locale?: string;
  theme_id?: string;
  archetype?: StoreArchetype;
  ebooks_enabled?: boolean;
  media_enabled?: boolean;
  enabled_apps?: string[];
  auto_disambiguate_slug?: boolean;
}

export interface SlugAvailabilityResponse {
  requested: string;
  normalized: string;
  available: boolean;
  reason?: string;
  suggestions: string[];
}

export interface TenantStoreSetupResult {
  app: CmsAppRecord;
  published: boolean;
  slug?: string;
  public_path?: string;
  theme_id?: string;
  owner_portal_token?: string;
}

export interface PlatformPrincipal {
  tenant_id: string;
  account_id: string | null;
  email?: string | null;
  display_name?: string | null;
  role_id: string;
  permissions: string[];
  is_platform_admin?: boolean;
  platform_role?: string | null;
  plan_tier?: InferenceTierKind;
  subscription_status?: SubscriptionBillingStatus;
  tier_subscribed?: boolean;
  token_id?: string | null;
}

export interface PlatformWorkspaceSummary {
  tenant_id: string;
  name?: string;
  slug?: string;
  role_id: string;
  plan_tier: InferenceTierKind;
  is_active: boolean;
}

export interface PlatformSessionStatusResponse {
  authenticated: boolean;
  principal: PlatformPrincipal | null;
  workspaces?: PlatformWorkspaceSummary[];
}

export interface PlatformRoleInfo {
  role_id: string;
  scope?: "tenant" | "platform";
  description: string;
  permissions: string[];
}

export interface ScopedTokenSummary {
  token_id: string;
  tenant_id: string;
  account_id: string | null;
  role_id: string;
  label: string;
  permissions: string[];
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export interface IssuedScopedTokenResponse extends ScopedTokenSummary {
  bearer_token: string;
}

export interface PlatformAuditRecord {
  event_id: string;
  tenant_id: string;
  actor_account_id: string | null;
  actor_role_id: string;
  action: string;
  target_type: string;
  target_id: string | null;
  outcome: string;
  reason: string | null;
  created_at: string;
}

export interface CmsAppPublished {
  slug: string;
  visibility: "public" | "workspace" | "private";
  custom_domain?: string | null;
  published_at: string;
  public_url?: string;
}

export interface CmsAppFile {
  path: string;
  content: string;
  language?: string;
  layer?: string;
}

export interface CmsAppRecord {
  app_id: string;
  tenant_id: string;
  name: string;
  description: string;
  model?: string;
  pool_id?: string | null;
  files: CmsAppFile[];
  pages: unknown[];
  micro_revision: number;
  theme_binding?: {
    theme_id: string;
    theme_version: string;
    overrides?: ThemeUserOverrides;
    applied_at?: string;
  } | null;
  published: CmsAppPublished | null;
  created_at: string;
  updated_at: string;
}

export type SocialPlatform =
  | "instagram"
  | "tiktok"
  | "youtube"
  | "x"
  | "linkedin"
  | "github"
  | "discord"
  | "website"
  | "email";

export interface SocialLinkItem {
  platform: SocialPlatform;
  url: string;
  label?: string;
  showInFooter: boolean;
}

export interface BioCustomLink {
  id: string;
  title: string;
  subtitle?: string;
  url: string;
  badge?: string;
  active: boolean;
}

export type BioShopLayout = "grid" | "spotlight" | "compact";

export type BioTapBehavior = "quick_bag" | "express_checkout" | "open_drawer";

export interface BioPageConfig {
  headline: string;
  handle: string;
  bio: string;
  avatarUrl?: string;
  showStoreCatalogLink: boolean;
  showSupportLink: boolean;
  featuredProductIds: string[];
  customLinks: BioCustomLink[];
  shopLayout?: BioShopLayout;
  tapBehavior?: BioTapBehavior;
  shopTitle?: string;
  quickCheckoutCta?: string;
  promoCode?: string;
  promoLabel?: string;
  freeShippingThresholdCents?: number;
  enableBundleAddAll?: boolean;
  bundleLabel?: string;
  showSearch?: boolean;
}

export interface ShortLinkRecord {
  id: string;
  code: string;
  title: string;
  destinationUrl: string;
  channel: string;
  utmCampaign?: string;
  createdAt: string;
}

export interface SubscriptionTierRecord {
  id: string;
  name: string;
  priceCents: number;
  currency?: string;
  description: string;
  perks: string[];
  discount3MoPct?: number;
  discount6MoPct?: number;
  discount12MoPct?: number;
  badge?: string;
  active: boolean;
}

export interface DirectMessageRecord {
  id: string;
  threadId: string;
  senderRole: "merchant" | "customer";
  senderName: string;
  body: string;
  priceCents: number;
  unlockableUrl?: string;
  unlockableNote?: string;
  createdAt: string;
}

export interface DirectMessageThread {
  id: string;
  customerName: string;
  customerHandle?: string;
  isSubscriber?: boolean;
  unreadCount: number;
  updatedAt: string;
}

export interface StorefrontBrandingConfig {
  storeName: string;
  tagline: string;
  supportEmail: string;
  announcementText: string;
  currency: string;
  featuredCategories: string[];
  storeTags?: string[];
  customDomain: string;
  logoUrl?: string;
  heroImageUrl?: string;
  ebooksEnabled?: boolean;
  mediaEnabled?: boolean;
  enabledApps?: string[];
  socials?: SocialLinkItem[];
  bio?: BioPageConfig;
  shortLinks?: ShortLinkRecord[];
  subscriptionTiers?: SubscriptionTierRecord[];
  dmWelcomeMessage?: string;
  dmAllowTips?: boolean;
  dmBroadcasts?: DirectMessageRecord[];
  legalEntityName?: string;
  copyrightNotice?: string;
  dmcaContactEmail?: string;
  defaultLocale?: string;
  enabledLocales?: string[];
  strictWcagMode?: boolean;
}

export * from "./compliance.ts";

export interface ThemeUserOverrides {
  palette?: {
    primary?: string;
    secondary?: string;
    background?: string;
    surface?: string;
    text?: string;
    muted?: string;
    accent?: string;
  };
  typography?: {
    heading_font?: string;
    body_font?: string;
    mono_font?: string;
  };
  layout?: {
    radius?: string;
    density?: string;
    hero_style?: string;
  };
}

export interface ThemeManifest {
  theme_id: string;
  name: string;
  version: string;
  category: string;
  tagline?: string;
  description?: string;
  surface?: string;
  layout?: string;
  font_pairing?: string;
  palette?: Record<string, string>;
}

export interface AppThemeStateResponse {
  app_id: string;
  binding: {
    theme_id: string;
    version: string;
    overrides: ThemeUserOverrides;
    applied_at: string;
  } | null;
  manifest: ThemeManifest | null;
}

export * from "./commerce.ts";

export interface CatalogFindingRecord {
  finding_id: string;
  product_id: string;
  severity: string;
  category: string;
  message: string;
  owner?: string;
}

export interface CatalogQualityReport {
  findings: CatalogFindingRecord[];
  projections?: {
    source_version?: number;
    last_event_seq?: number;
    dirty?: boolean;
    search_index?: unknown[];
    rebuilt_at?: string | null;
  };
  events_count?: number;
}

export interface DailyVisitBucket {
  date: string;
  visits: number;
  unique_visitors?: number;
}

export interface CmsSiteAnalyticsRecord {
  app_id: string;
  slug: string;
  total_visits: number;
  unique_visitors: number;
  bio_visits: number;
  total_link_clicks: number;
  page_views: Record<string, number>;
  link_clicks: Record<string, number>;
  daily_visits: DailyVisitBucket[];
  referrer_counts: Record<string, number>;
  channel_counts: Record<string, number>;
  updated_at: string;
}

export interface BackendCapabilityGap {
  id: string;
  surface: "admin" | "console" | "storefront";
  area: string;
  summary: string;
  expectedEndpoint: string;
  currentBehavior: string;
}
