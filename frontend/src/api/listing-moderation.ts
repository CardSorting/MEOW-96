// [LAYER: UI]
import { opsFetch } from "./console";

interface ListingEnrichmentSuggestion {
  seoTitle: string;
  seoDescription: string;
  suggestedSlug: string;
  suggestedCategory: string;
  suggestedTags: string[];
  suggestedPriceCents?: number | null;
  suggestedCompareAtPriceCents?: number | null;
  pricingRationale: string;
  listingQualityScore: number;
  qualityTips: string[];
  source: string;
}

export interface ListingModerationScreenResult {
  decision: "approve" | "review" | "reject";
  riskScore: number;
  confidence: number;
  stageResolved: string;
  clairicEscalated: boolean;
  policyCode?: string | null;
  policyTitle?: string | null;
  reasons: string[];
  enrichment?: ListingEnrichmentSuggestion | null;
  cacheHit: boolean;
  latencyUs: number;
}

export async function screenAndOptimizeListing(
  slug: string,
  payload: {
    title: string;
    description: string;
    category?: string;
    tags?: string[];
    priceCents?: number | null;
    imageDataUrls?: string[];
    imageHashes?: string[];
    includeEnrichment?: boolean;
    r18Disclosed?: boolean;
  },
): Promise<ListingModerationScreenResult> {
  return opsFetch<ListingModerationScreenResult>(slug, "/compliance/screen-listing", {
    method: "POST",
    timeoutMs: 30_000,
    body: JSON.stringify({
      ...payload,
      includeEnrichment: payload.includeEnrichment ?? true,
    }),
  });
}
