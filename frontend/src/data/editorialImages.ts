// [LAYER: UI]

interface EditorialCoverImage {
  path: string;
  url: string;
  alt: string;
}

const COVERS = {
  inference: {
    path: "/images/blog/inference-tco-edge.jpg",
    url: "https://galx.ai/images/blog/inference-tco-edge.jpg",
    alt: "Isometric edge AI gateway crystal coalescing distributed model inference streams",
  },
  commerce: {
    path: "/images/blog/commerce-storefront-payouts.jpg",
    url: "https://galx.ai/images/blog/commerce-storefront-payouts.jpg",
    alt: "Independent storefront window showcasing physical goods, vinyl media, and direct Stripe payouts",
  },
  automation: {
    path: "/images/blog/ai-photo-tcg-local-commerce.jpg",
    url: "https://galx.ai/images/blog/ai-photo-tcg-local-commerce.jpg",
    alt: "AI photo-to-listing camera scanning trading cards, artisan goods, and local pickup pins",
  },
  security: {
    path: "/images/blog/seo-geo-zenith-security.jpg",
    url: "https://galx.ai/images/blog/seo-geo-zenith-security.jpg",
    alt: "Geometric security shield prism and structured search-index graph nodes for SEO, GEO, and AEO",
  },
} as const;

const AUTOMATION_SLUGS = new Set([
  "ai-photo-to-listing-tcg-bulk-catalog-guide",
  "sell-browser-micro-apps-wasm-tools-stripe",
  "local-pickup-delivery-routes-uber-direct-storefront",
  "linktree-alternative-nfc-bio-storefront-checkout",
]);

const SECURITY_SLUGS = new Set([
  "independent-storefront-seo-geo-llms-txt-guide",
  "zenith-commerce-intelligence-srm-ab-testing-seo",
  "multi-tenant-ai-key-vault-economic-containment",
  "flash-sale-checkout-admission-stripe-idempotency",
  "d1-r2-disaster-recovery-automated-listing-moderation",
  "stripe-webhook-refund-reconciliation-digital-revocation",
]);

export function resolveEditorialCoverImage(input: {
  slug: string;
  pillar?: string;
  category?: string;
}): EditorialCoverImage {
  const cleanSlug = (input.slug || "").toLowerCase();
  if (SECURITY_SLUGS.has(cleanSlug)) return COVERS.security;
  if (AUTOMATION_SLUGS.has(cleanSlug)) return COVERS.automation;
  if (input.pillar === "inference") return COVERS.inference;
  const cat = (input.category || "").toLowerCase();
  if (cat.includes("security") || cat.includes("seo") || cat.includes("intelligence")) {
    return COVERS.security;
  }
  if (cat.includes("automation") || cat.includes("local")) {
    return COVERS.automation;
  }
  return COVERS.commerce;
}
