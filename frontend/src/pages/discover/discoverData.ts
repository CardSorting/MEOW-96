// [LAYER: UI]
import { EN_DISCOVER_AUTH } from "../../i18n/packs/en/discover_auth.ts";
import type { TranslationKey } from "../../i18n/types.ts";
import {
  getCategoryLabel,
  inferStoreCategoryFromText,
  type DiscoverCategory,
  type DiscoverTranslator,
} from "./discoverCategories.ts";

export {
  getCategoryLabel,
  inferStoreCategoryFromText,
  type DiscoverCategory,
};

export type DiscoverFormat =
  | "digital"
  | "physical"
  | "membership"
  | "ebook"
  | "media"
  | "microapp";

export type DiscoverSort =
  | "recommended"
  | "trending"
  | "top_rated"
  | "best_selling"
  | "price_asc"
  | "price_desc"
  | "newest";

export type DiscoverStoreSort =
  | "featured"
  | "newest"
  | "most_products"
  | "top_rated"
  | "name_asc";

export interface StoreCollectionSummary {
  slug: string;
  name: string;
  category: Exclude<DiscoverCategory, "all">;
  productCount: number;
}

export interface DiscoverStore {
  slug: string;
  name: string;
  tagline: string;
  category: Exclude<DiscoverCategory, "all">;
  categories?: Array<Exclude<DiscoverCategory, "all">>;
  collections?: StoreCollectionSummary[];
  location: string;
  avatarInitials: string;
  coverImage: string;
  coverAlt: string;
  rating: number;
  reviewCount: number;
  followers: string;
  productCount: number;
  tierPriceCents: number;
  badges: string[];
  tags: string[];
  isLiveTenant?: boolean;
  siteUrl?: string;
  publishedAt?: string;
}

export interface DiscoverProduct {
  id: string;
  title: string;
  summary: string;
  description?: string;
  storeSlug: string;
  storeName: string;
  category: Exclude<DiscoverCategory, "all">;
  collection?: string;
  collectionSlug?: string;
  autoAssignedCategory?: boolean;
  classificationSignals?: string[];
  format: DiscoverFormat;
  formatLabel: string;
  priceCents: number;
  currency?: string;
  originalPriceCents?: number;
  rating: number;
  reviewCount: number;
  salesCount: number;
  rank?: number;
  isNew?: boolean;
  coverImage: string;
  coverAlt: string;
  tags: string[];
  includedSpecs: string[];
  isLiveTenant?: boolean;
  createdAt?: string;
}

export const DISCOVER_FORMATS: Array<{ id: DiscoverFormat; label: string }> = [
  { id: "digital", label: "Digital Pack" },
  { id: "physical", label: "Physical Merch" },
  { id: "membership", label: "Membership Tier" },
  { id: "ebook", label: "Ebook / Zine" },
  { id: "media", label: "Audio / Video Vault" },
  { id: "microapp", label: "Client Micro-App" },
];

const FORMAT_KEY_MAP: Record<DiscoverFormat, TranslationKey> = {
  digital: "discover.fmt.digital",
  physical: "discover.fmt.physical",
  membership: "discover.fmt.membership",
  ebook: "discover.fmt.ebook",
  media: "discover.fmt.media",
  microapp: "discover.fmt.microapp",
};

const EN_DISCOVER_FORMAT_FALLBACK = EN_DISCOVER_AUTH as Record<string, string>;

export function getFormatLabel(format: DiscoverFormat, t?: DiscoverTranslator): string {
  const key = FORMAT_KEY_MAP[format] ?? "discover.fmt.digital";
  if (t) return t(key);
  return EN_DISCOVER_FORMAT_FALLBACK[key] ?? format;
}
