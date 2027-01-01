// [LAYER: UI]
import {
  canonicalizeSeoPath,
  formatSegmentLabelWithOverrides,
  hasDiscoverFilterQuery,
  hasEditorialFilterQuery,
  safeDecodeUriSegment,
} from "../src/lib/seo-url-helpers.ts";
import { EXPANDED_ALTERNATIVE_EDGE_META } from "./_seo_catalog.ts";

export const CANONICAL_ORIGIN = "https://galx.ai";
export const DEFAULT_OG_IMAGE = `${CANONICAL_ORIGIN}/og-image.png`;
const DEFAULT_OG_IMAGE_TYPE = "image/png";
const DEFAULT_OG_IMAGE_ALT = "GALX — Own your storefront. Keep more of every sale.";

export const EDGE_INDEX_ROBOTS =
  "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1";
export const EDGE_NOINDEX_FOLLOW_ROBOTS = "noindex, follow";
export const EDGE_NOINDEX_NOFOLLOW_ROBOTS = "noindex, nofollow";

export const EDGE_DEFAULT_TITLE = "GALX — Independent Storefronts, Direct Stripe Payouts";
export const EDGE_DEFAULT_DESC =
  "Own your branded storefront on galx.ai or your custom domain. Sell physical goods, local pickup, digital downloads, and memberships with 0%–2% direct fees.";

export interface EdgeRouteMeta {
  title: string;
  description: string;
  canonicalUrl: string;
  ogType: "website" | "article" | "product";
  ogImage: string;
  ogImageType: string;
  ogImageAlt: string;
  robots: string;
  statusCode?: number;
}

export const NON_INDEXABLE_STORE_SEGMENTS = new Set([
  "cart",
  "checkout",
  "account",
  "orders",
  "track",
  "messages",
  "driver",
]);

const SEGMENT_LABELS: Record<string, string> = {
  openrouter: "OpenRouter",
  litellm: "LiteLLM",
  "cloudflare-ai-gateway": "Cloudflare AI Gateway",
  "together-ai": "Together AI",
  portkey: "Portkey",
  shopify: "Shopify",
  etsy: "Etsy",
  gumroad: "Gumroad",
  patreon: "Patreon",
  substack: "Substack",
  wordpress: "WordPress",
  bandcamp: "Bandcamp",
  tcgplayer: "TCGplayer",
  "itch-io": "Itch.io",
  "stan-store": "Stan Store",
  kofi: "Ko-fi",
  fourthwall: "Fourthwall",
  "square-online": "Square Online",
  helicone: "Helicone",
  solutions: "Solutions",
  tools: "Free Tools",
  migrate: "Migrate",
  glossary: "Glossary",
  pricing: "Pricing",
  play: "Play",
  templates: "Templates",
  benchmarks: "Benchmarks",
  compare: "Compare",
  sell: "Sell",
  countries: "Global Markets",
  engines: "Game Engines",
  versus: "3-Way Showdowns",
};

export const ALTERNATIVE_EDGE_META: Record<string, { title: string; description: string }> = {
  openrouter: {
    title: "GALXAI vs OpenRouter — Federated Inference & JoyRide™ Reuse",
    description:
      "Compare GALXAI vs OpenRouter: Single-Flight request coalescing, JoyRide™ selective reuse, tenant key custody, and edge latency benchmarks.",
  },
  litellm: {
    title: "GALXAI vs LiteLLM — Rust Edge AI Gateway vs. Python Proxy",
    description:
      "Compare GALXAI vs LiteLLM: single Rust binary + Cloudflare Durable Objects vs. Python proxy + Redis, with JoyRide™ reuse and tenant spend caps.",
  },
  "cloudflare-ai-gateway": {
    title: "GALXAI vs Cloudflare AI Gateway — Selective Reuse & Commerce",
    description:
      "Compare GALXAI vs Cloudflare AI Gateway: Single-Flight coalescing, deterministic JoyRide™ reuse, D1 telemetry, and built-in monetization.",
  },
  "together-ai": {
    title: "GALXAI vs Together AI — Federated Multi-Provider Control Plane",
    description:
      "Compare GALXAI vs Together AI: route across Together AI, OpenAI, Anthropic, and local shards with JoyRide™ reuse and spend containment.",
  },
  portkey: {
    title: "GALXAI vs Portkey — Edge Federated Gateway & JoyRide™ Reuse",
    description:
      "Honest comparison of GALXAI vs Portkey: Rust + Cloudflare Edge latency, Single-Flight coalescing, 0% token markup, and OpenAI-SDK migration.",
  },
  shopify: {
    title: "GALX vs Shopify — $0–$79/mo All-In-One Storefront vs. Paid Apps",
    description:
      "Side-by-side comparison of GALX and Shopify: $0–$79/mo all-in-one pricing, 0%–2% direct fees, built-in digital/memberships, and zero app tax.",
  },
  etsy: {
    title: "GALX vs Etsy — 4.5% Marketplace Rate & Owned Storefront",
    description:
      "Compare GALX vs Etsy: 4.5% marketplace fee (vs. Etsy's 6.5% + Offsite Ads), 0%–2% direct storefront sales, and full customer ownership.",
  },
  gumroad: {
    title: "GALX vs Gumroad — 0%–2% Direct Fees vs. Gumroad's 10% Cut",
    description:
      "Compare GALX vs Gumroad: keep 98%–100% of digital, eBook, audio/video, and membership sales with direct Stripe Connect payouts.",
  },
  patreon: {
    title: "GALX vs Patreon — Memberships, Full Storefront & Zero-Leakage Inbox",
    description:
      "Compare GALX vs Patreon: 0%–2% membership fees vs. 8%–12%, unified physical + digital cart, and custom domain ownership.",
  },
  substack: {
    title: "GALX vs Substack — Own Your Subscribers, Storefront & Publishing",
    description:
      "Compare GALX vs Substack: publish with HEAV3NS-PRESS + Memberships, sell digital & physical goods, and keep 98%–100% of revenue.",
  },
  wordpress: {
    title: "GALX + HEAV3NS-PRESS vs WordPress — Zero-Plugin Rust CMS",
    description:
      "Compare GALX + HEAV3NS-PRESS vs WordPress: zero-plugin Rust edge publishing, built-in SEO/llms.txt, and native Stripe Connect storefronts.",
  },
  ...EXPANDED_ALTERNATIVE_EDGE_META,
};

export const BLOG_EDGE_META: Record<string, { title: string; description: string }> = {
  "openrouter-alternative-federated-inference-joyride": {
    title: "Why We Built JoyRide™ & Single-Flight Coalescing as an OpenRouter Alternative",
    description:
      "How GALXAI cuts duplicate LLM token spend and tail latency using Single-Flight coalescing and JoyRide™ selective reuse at the edge.",
  },
  "shopify-vs-galx-creator-commerce-tco": {
    title: "Shopify vs. GALX: The Hidden App Tax in Creator Commerce (2026 TCO)",
    description:
      "A transparent 2026 total cost of ownership breakdown comparing Shopify + required paid apps against GALX's all-in-one storefront tiers.",
  },
  "etsy-alternative-owned-storefront-lower-fees": {
    title: "Etsy Alternative: Pairing Marketplace Reach with an Owned Storefront",
    description:
      "Why independent makers are moving repeat buyers from Etsy's 6.5% + Offsite Ads tax to owned GALX storefronts with 0%–2% direct fees.",
  },
  "gumroad-alternative-zero-percent-studio": {
    title: "Outgrowing Gumroad's 10% Fee: Moving Digital Products & Media to 0%",
    description:
      "How digital creators move eBooks, downloads, audio/video, and memberships off Gumroad's 10% flat cut onto direct Stripe payouts.",
  },
  "litellm-vs-rust-edge-ai-gateway": {
    title: "From Python Proxy to Rust + Durable Objects: Scaling an Edge AI Gateway",
    description:
      "Engineering benchmarks comparing Python proxy workers against Rust + Cloudflare Durable Objects for multi-tenant LLM routing.",
  },
  "wordpress-alternative-heav3ns-press-zero-plugin-cms": {
    title: "HEAV3NS-PRESS: Why We Built a Zero-Plugin, MCP-Native Rust CMS",
    description:
      "How HEAV3NS-PRESS replaces fragile WordPress plugin stacks with deterministic Markdown publishing, native SEO, and llms.txt.",
  },
  "best-openrouter-alternatives-2026": {
    title: "Best OpenRouter Alternatives in 2026: Latency, Reuse & Key Custody",
    description:
      "Comparing the top OpenRouter alternatives in 2026 across edge latency, request coalescing, BYOK vault security, and TCO.",
  },
  "best-shopify-alternatives-creators-2026": {
    title: "Best Shopify Alternatives for Creators & Makers in 2026 — GALX Blog",
    description:
      "The best Shopify alternatives in 2026 for independent makers selling physical goods, local pickup, digital downloads, and memberships.",
  },
  "best-gumroad-alternatives-lower-fees": {
    title: "Best Gumroad Alternatives with Lower Fees for Digital Creators (2026)",
    description:
      "Compare lower-fee Gumroad alternatives for selling digital downloads, eBooks, courses, and recurring memberships with direct Stripe payouts.",
  },
  "best-etsy-alternatives-owned-storefront": {
    title: "Best Etsy Alternatives: Keep Marketplace Reach While Owning Your Store",
    description:
      "Compare the best Etsy alternatives that combine organic marketplace discovery with an owned, custom-domain storefront.",
  },
  "ai-inference-cost-optimization-single-flight-coalescing": {
    title: "Cutting LLM API Costs with Single-Flight Coalescing & JoyRide™ Reuse",
    description:
      "Practical guide to reducing LLM API inference bills by 30%–70% with Single-Flight request coalescing and deterministic edge caching.",
  },
  "federated-ai-gateway-vs-centralized-proxy": {
    title: "Federated AI Gateway vs. Centralized Proxy: Architecture & Failover",
    description:
      "Why federated edge routing outperforms centralized AI proxies on failover, regional latency, and multi-provider resilience.",
  },
  "migrate-from-shopify-to-galx-checklist": {
    title: "How to Migrate from Shopify to GALX: Complete 2026 Checklist",
    description:
      "Step-by-step checklist to export your Shopify catalog, connect Stripe payouts, preserve SEO URLs, and point your custom domain to GALX.",
  },
  "migrate-from-openrouter-to-galxai-guide": {
    title: "Migrating from OpenRouter to GALXAI: Drop-In Endpoint & Vault Guide",
    description:
      "Drop-in migration guide from OpenRouter to GALXAI: swap your OpenAI-compatible base URL, import keys, and enable JoyRide™ reuse.",
  },
  "llm-total-cost-of-ownership-tco-guide": {
    title: "LLM Total Cost of Ownership (TCO) in 2026: Token Spend & Cache Economics",
    description:
      "Calculate your real LLM Total Cost of Ownership (TCO) in 2026: token markups, retry amplification, proxy latency tax, and Single-Flight coalescing.",
  },
  "llm-streaming-latency-ttft-edge-benchmarks": {
    title: "LLM Streaming Latency & TTFT Benchmarks: Edge vs. Centralized Proxies",
    description:
      "Deep dive into LLM streaming latency, Time-to-First-Token (TTFT), and p99 tail latency across Rust Cloudflare edge gateways vs. centralized proxies.",
  },
  "replacing-litellm-portkey-production-edge-gateway": {
    title: "Replacing LiteLLM & Portkey in Production: Zero-Markup Edge Gateway",
    description:
      "Production guide to replacing LiteLLM and Portkey with GALXAI: eliminate Python/Redis ops, remove per-seat SaaS markups, and keep OpenAI SDK compatibility.",
  },
  "independent-storefront-seo-geo-llms-txt-guide": {
    title: "Independent Storefront SEO & GEO Guide (2026): Google, AI Search & llms.txt",
    description:
      "2026 SEO and Generative Engine Optimization (GEO) guide for independent storefronts: edge canonicals, Schema.org Product JSON-LD, sitemap.xml, and llms.txt.",
  },
  "direct-stripe-connect-payouts-vs-marketplace-holds": {
    title: "Direct Stripe Connect Payouts vs. Marketplace Holds: Maker Cash Flow",
    description:
      "Why marketplace payment reserves hurt small makers—and how direct Stripe Connect Express payouts on GALX give you fast cash flow with 0%–2% fees.",
  },
  "unified-cart-physical-local-pickup-digital-downloads": {
    title: "Selling Physical Goods, Local Pickup & Digital Downloads in One Cart",
    description:
      "Learn how to sell physical products, local pickup/delivery, digital downloads, eBooks, audio/video, and memberships in a single unified checkout on GALX.",
  },
  "ai-photo-to-listing-tcg-bulk-catalog-guide": {
    title: "AI Photo-to-Listing & Bulk TCG Catalog Provisioning — GALX",
    description:
      "Turn product and trading card photos into live storefront listings in bulk using GALX's AI Photo-to-Listing Wizard, graduated fees, and TCGplayer/eBay CSV export.",
  },
  "sell-browser-micro-apps-wasm-tools-stripe": {
    title: "Monetizing Browser Micro-Apps, WASM & Three.js Tools on GALX",
    description:
      "Sell interactive browser micro-apps, WebAssembly tools, Three.js experiences, and HTML5 apps with capability-scoped sandboxing and direct Stripe payouts.",
  },
  "local-pickup-delivery-routes-uber-direct-storefront": {
    title: "Local Pickup Windows, Self-Delivery Routes & Uber Direct — GALX",
    description:
      "Replace 30% delivery marketplace commissions with scheduled local pickup windows, driver route planning, PIN handoff verification, and Uber Direct on GALX.",
  },
  "zenith-commerce-intelligence-srm-ab-testing-seo": {
    title: "Zenith Commerce Intelligence: SEO/GEO Audits & SRM A/B Testing",
    description:
      "Inside GALX Zenith Commerce Intelligence: deterministic SEO & llms.txt GEO audits, Sample Ratio Mismatch (SRM) experiment guards, and causal attribution.",
  },
  "multi-tenant-ai-key-vault-economic-containment": {
    title: "AES-256-GCM Tenant Key Vault & Economic Containment — GALXAI",
    description:
      "How GALXAI secures multi-tenant AI API keys with AES-256-GCM envelope encryption, Cloudflare Durable Object rate limits, and deterministic economic containment.",
  },
  "direct-to-fan-music-ebooks-paid-dms-zero-commission": {
    title: "Direct-to-Fan Music, Interactive eBooks & Paid DMs — GALX",
    description:
      "Bandcamp & Patreon alternative: sell HD music, lossless audio/video, interactive eBooks, recurring memberships, and paid DMs with 0%–2% direct fees.",
  },
  "flash-sale-checkout-admission-stripe-idempotency": {
    title: "Flash-Sale Checkout Admission & Stripe Idempotency — GALX",
    description:
      "Inside GALX's high-concurrency checkout architecture: Rust admission control, stable Stripe idempotency keys, and 429/503 capacity protection for viral drops.",
  },
  "multilingual-rtl-storefronts-19-languages-wcag": {
    title: "19-Language Storefronts, Arabic RTL & WCAG Accessibility — GALX",
    description:
      "Sell globally in 19 languages with automatic locale negotiation, full Arabic right-to-left (RTL) layout support, and WCAG 2.1 AA contrast built into every GALX store.",
  },
  "linktree-alternative-nfc-bio-storefront-checkout": {
    title: "Linktree Alternative with Built-In Checkout & NFC Tap-to-Shop — GALX",
    description:
      "Why creators and local shops are replacing Linktree with GALX Link-in-Bio storefronts: branded short links, NFC tap-to-shop cards, and native Stripe checkout.",
  },
  "d1-r2-disaster-recovery-automated-listing-moderation": {
    title: "Cloudflare D1/R2 Disaster Recovery & Listing Moderation — GALX",
    description:
      "Inside GALX's edge resilience: Cloudflare D1 & R2 disaster recovery snapshots, Pirate Ship bulk shipping CSVs, and automated text/OCR listing moderation.",
  },
  "stripe-webhook-refund-reconciliation-digital-revocation": {
    title: "HMAC-Verified Webhooks & Digital Entitlement Revocation — GALX",
    description:
      "Inside GALX's Rust payment webhook engine: Stripe-Signature & Adyen HMAC verification, stale refund recovery, and automatic digital entitlement revocation on disputes.",
  },
  "federated-llm-failover-simulation-cost-forecasting": {
    title: "Pre-Production LLM Failover & Cost Simulation — GALXAI",
    description:
      "Simulate multi-provider LLM failover, shard latency, and JoyRide™ token savings before production using GALXAI's Rust simulation and federation engine.",
  },
  "zero-bloat-storefront-themes-community-css-overlays": {
    title: "Zero-Bloat Storefront Themes & Live CSS Overlays — GALX",
    description:
      "Replace $350 bloated storefront themes with GALX's community theme marketplace, scoped CSS overlays, and sub-second edge rendering built for Core Web Vitals.",
  },
};

export const canonicalizePath = canonicalizeSeoPath;
export const safeDecode = safeDecodeUriSegment;

export function formatSlugLabel(raw: string): string {
  return formatSegmentLabelWithOverrides(raw, SEGMENT_LABELS);
}

export const hasFilterParam = hasEditorialFilterQuery;
export const hasDiscoverFilterParam = hasDiscoverFilterQuery;

const CANONICAL_EXACT_REDIRECTS: Record<string, string> = {
  "/faq": "/#faq",
  "/about": "/",
  "/privacy": "/terms",
  "/tools/context-window-visualizer": "/blog/ai-inference-cost-optimization-single-flight-coalescing",
  "/tools/prompt-caching-calculator": "/blog/ai-inference-cost-optimization-single-flight-coalescing",
  "/docs": "/blog",
  "/knowledge-base": "/blog",
  "/developers": "/blog",
  "/status": "/",
};

function resolveLegacyPrefixRedirect(cleanPath: string): string | null {
  if (CANONICAL_EXACT_REDIRECTS[cleanPath]) return CANONICAL_EXACT_REDIRECTS[cleanPath];
  if (cleanPath.startsWith("/docs/") || cleanPath.startsWith("/knowledge-base/")) return "/blog";
  if (cleanPath === "/compliance" || cleanPath.startsWith("/compliance/")) return "/terms";
  return null;
}

export function isGoneLegacyPath(cleanPath: string): boolean {
  return (
    cleanPath.startsWith("/gacha/") ||
    cleanPath === "/gacha" ||
    cleanPath.startsWith("/marketplace/") ||
    cleanPath === "/marketplace" ||
    cleanPath.startsWith("/profile/") ||
    cleanPath === "/profile" ||
    cleanPath.startsWith("/studio/") ||
    cleanPath === "/studio" ||
    cleanPath === "/stars" ||
    cleanPath === "/keys" ||
    cleanPath === "/teams" ||
    cleanPath.startsWith("/teams/")
  );
}

export function resolveCanonicalRedirect(requestUrl: string): string | null {
  try {
    const url = new URL(requestUrl);
    const cleanPath = canonicalizePath(url.pathname);
    if (cleanPath === "/.well-known/llms.txt") {
      return `${CANONICAL_ORIGIN}/llms.txt`;
    }
    if (cleanPath === "/.well-known/geo-facts.json") {
      return `${CANONICAL_ORIGIN}/geo-facts.json`;
    }
    const legacyTarget = resolveLegacyPrefixRedirect(cleanPath);
    if (legacyTarget) {
      return `${CANONICAL_ORIGIN}${legacyTarget}`;
    }
    if (url.hostname.toLowerCase() === "www.galx.ai") {
      return `${CANONICAL_ORIGIN}${url.pathname}${url.search}`;
    }
  } catch {
    return null;
  }
  return null;
}

export function buildMeta(
  overrides: Partial<EdgeRouteMeta> & { canonicalPath: string },
): EdgeRouteMeta {
  const cleanPath = canonicalizePath(overrides.canonicalPath);
  const title = overrides.title ?? EDGE_DEFAULT_TITLE;
  return {
    title,
    description: overrides.description ?? EDGE_DEFAULT_DESC,
    canonicalUrl: `${CANONICAL_ORIGIN}${cleanPath}`,
    ogType: overrides.ogType ?? "website",
    ogImage: overrides.ogImage ?? DEFAULT_OG_IMAGE,
    ogImageType: overrides.ogImageType ?? DEFAULT_OG_IMAGE_TYPE,
    ogImageAlt: overrides.ogImageAlt ?? DEFAULT_OG_IMAGE_ALT,
    robots: overrides.robots ?? EDGE_INDEX_ROBOTS,
    statusCode: overrides.statusCode,
  };
}

export function resolveBlogOgImage(slug: string): string {
  const s = slug.toLowerCase();
  if (
    s.includes("seo-geo") ||
    s.includes("zenith") ||
    s.includes("key-vault") ||
    s.includes("idempotency") ||
    s.includes("disaster-recovery") ||
    s.includes("webhook-refund")
  ) {
    return `${CANONICAL_ORIGIN}/images/blog/seo-geo-zenith-security.jpg`;
  }
  if (
    s.includes("photo-to-listing") ||
    s.includes("micro-apps") ||
    s.includes("local-pickup") ||
    s.includes("linktree-alternative")
  ) {
    return `${CANONICAL_ORIGIN}/images/blog/ai-photo-tcg-local-commerce.jpg`;
  }
  if (
    s.includes("openrouter") ||
    s.includes("litellm") ||
    s.includes("portkey") ||
    s.includes("inference") ||
    s.includes("llm-") ||
    s.includes("federated-ai")
  ) {
    return `${CANONICAL_ORIGIN}/images/blog/inference-tco-edge.jpg`;
  }
  return `${CANONICAL_ORIGIN}/images/blog/commerce-storefront-payouts.jpg`;
}
