// [LAYER: UI]
import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { trackGaPageView } from "./analytics.ts";
import { captureFirstTouchSeoAttribution } from "./seo-attribution.ts";
import {
  canonicalizeSeoPath,
  formatSegmentLabelWithOverrides,
  hasDiscoverFilterQuery,
  hasEditorialFilterQuery,
  safeDecodeUriSegment,
} from "./seo-url-helpers.ts";

export {
  canonicalizeSeoPath,
  hasEditorialFilterQuery,
  safeDecodeUriSegment,
};

export const INDEX_ROBOTS =
  "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1";

export const NOINDEX_FOLLOW_ROBOTS = "noindex, follow";
export const NOINDEX_NOFOLLOW_ROBOTS = "noindex, nofollow";

export const NOT_FOUND_SEO_META: Partial<RouteSeoMeta> = {
  title: "Page Not Found — GALXAI",
  description: "The requested page could not be found on GALXAI.",
  robots: NOINDEX_NOFOLLOW_ROBOTS,
  ogType: "website",
  jsonLd: null,
};

interface ArticleSeoMeta {
  publishedTime?: string;
  modifiedTime?: string;
  author?: string;
  section?: string;
  tags?: string[];
}

interface RouteSeoMeta {
  title: string;
  description: string;
  robots: string;
  canonicalPath: string;
  ogType?: "website" | "product" | "article";
  image?: string;
  priceAmount?: string;
  priceCurrency?: string;
  keywords?: string[];
  article?: ArticleSeoMeta;
  jsonLd?: Record<string, unknown> | Record<string, unknown>[] | null;
}

const DEFAULT_TITLE = "MEOW96 — Independent Storefronts, Direct Stripe Payouts";
const DEFAULT_DESC =
  "Own your branded storefront on galx.ai or your custom domain. Sell physical goods, local pickup, digital downloads, and memberships with 0%–2% direct fees.";
const DEFAULT_IMAGE_PATH = "/og-image.png";

const NON_INDEXABLE_STORE_SEGMENTS = new Set([
  "cart",
  "checkout",
  "account",
  "orders",
  "track",
  "messages",
]);

export function resolveRouteSeoMeta(pathname: string, search = ""): RouteSeoMeta {
  const clean = canonicalizeSeoPath(pathname);

  if (clean === "/") {
    const hasHomeFilter = hasDiscoverFilterQuery(search) || Boolean(search && new URLSearchParams(search).get("tag")?.trim());
    return {
      title: DEFAULT_TITLE,
      description: DEFAULT_DESC,
      robots: hasHomeFilter ? NOINDEX_FOLLOW_ROBOTS : INDEX_ROBOTS,
      canonicalPath: "/",
      ogType: "website",
    };
  }

  if (clean === "/discover" || clean.startsWith("/discover/")) {
    const params = search ? new URLSearchParams(search) : null;
    const query = params?.get("q")?.trim() || "";
    const tag = params?.get("tag")?.trim() || "";
    const hasNonTagFilter = hasDiscoverFilterQuery(search);
    if (query) {
      return {
        title: `Search: ${query} — Discover | GALX`,
        description: `Search results for "${query}" across creator storefronts and digital products on GALX.`,
        robots: NOINDEX_FOLLOW_ROBOTS,
        canonicalPath: clean,
        ogType: "website",
      };
    }
    if (hasNonTagFilter) {
      return {
        title: "Discover Creators, Stores & Digital Products — GALX",
        description:
          "Browse independent creator storefronts, digital downloads, eBooks, music, and micro-apps on GALX.",
        robots: NOINDEX_FOLLOW_ROBOTS,
        canonicalPath: clean,
        ogType: "website",
      };
    }
    if (tag) {
      return {
        title: `#${tag} — Discover | GALX`,
        description: `Explore ${tag} storefronts, products, and creator releases on GALX.`,
        robots: INDEX_ROBOTS,
        canonicalPath: clean,
        ogType: "website",
        keywords: [tag, "GALX", "creator storefront"],
      };
    }
    return {
      title: "Discover Creators, Stores & Digital Products — GALX",
      description:
        "Browse independent creator storefronts, digital downloads, eBooks, music, and micro-apps on GALX.",
      robots: INDEX_ROBOTS,
      canonicalPath: clean,
      ogType: "website",
    };
  }

  if (clean === "/terms") {
    return {
      title: "Terms, Privacy & Service Agreements — GALX",
      description:
        "Review GALX platform terms of service, privacy policy, acceptable use, and merchant payout agreements.",
      robots: INDEX_ROBOTS,
      canonicalPath: "/terms",
      ogType: "website",
    };
  }

  if (clean === "/pricing") {
    return {
      title: "GALX Pricing — $0 Starter (2%) to $79 Studio (0% Direct Fee)",
      description:
        "Transparent 2026 GALX pricing: Starter $0/mo (2%), Global $9/mo (1% + custom domain), Growth $29/mo (0.5%), Studio $79/mo (0% fee), 4.5% /discover, and 0% AI BYOK markup.",
      robots: INDEX_ROBOTS,
      canonicalPath: "/pricing",
      ogType: "website",
      keywords: ["GALX pricing", "0 percent storefront fee", "graduated listing fees", "Shopify pricing comparison"],
    };
  }

  if (clean === "/play") {
    return {
      title: "Play Instant Browser Games & Interactive Micro-Apps — No Download | GALX",
      description:
        "Play capability-sandboxed HTML5, WebAssembly (WASM), and Three.js browser games, synths, and creative micro-apps instantly with zero install. Sign up free to play or publish.",
      robots: INDEX_ROBOTS,
      canonicalPath: "/play",
      ogType: "website",
      keywords: ["play browser games free", "instant play webassembly games", "threejs browser games", "browser micro apps"],
    };
  }

  if (clean.startsWith("/play/")) {
    const segs = clean.split("/").filter(Boolean);
    const slug = safeDecodeUriSegment(segs[1] || "games");
    const label = formatSeoSegmentLabel(slug);
    return {
      title: `Play ${label} Online — No Download | GALX`,
      description: `Play sandboxed ${label} directly in your browser on GALX with zero install, or publish your own HTML5/WASM/Three.js build at 0%–2% direct fees.`,
      robots: INDEX_ROBOTS,
      canonicalPath: clean,
      ogType: "website",
      keywords: [label, "play browser games", "GALX Play"],
    };
  }

  if (clean === "/templates") {
    return {
      title: "Free Zero-Bloat Storefront Website Templates — No $350 Theme Tax | GALX",
      description:
        "Browse free, Core Web Vitals-optimized storefront templates for TCG card shops, indie game studios, musicians, bakeries, authors, and digital creators.",
      robots: INDEX_ROBOTS,
      canonicalPath: "/templates",
      ogType: "website",
      keywords: ["free ecommerce storefront templates", "tcg store template", "indie game website template"],
    };
  }

  if (clean.startsWith("/templates/")) {
    const segs = clean.split("/").filter(Boolean);
    const slug = safeDecodeUriSegment(segs[1] || "template");
    const label = formatSeoSegmentLabel(slug);
    return {
      title: `${label} — Free Storefront Template | GALX`,
      description: `Launch the free ${label} storefront template on GALX in 60 seconds with direct Stripe Connect payouts, 0%–2% direct fees, and built-in SEO/llms.txt.`,
      robots: INDEX_ROBOTS,
      canonicalPath: clean,
      ogType: "website",
      keywords: [label, "free storefront template", "GALX themes"],
    };
  }

  if (clean === "/compare") {
    return {
      title: "Compare MEOW96 vs Shopify, Etsy, Gumroad, Steam & Itch.io | MEOW96",
      description:
        "Interactive 2026 side-by-side comparison matrix: compare MEOW96 0%–2% direct fees, 0% self-hosting, and playable browser apps against 8 major commerce & game platforms.",
      robots: INDEX_ROBOTS,
      canonicalPath: "/compare",
      ogType: "website",
      keywords: ["compare ecommerce platforms 2026", "meow96 vs shopify vs gumroad", "steam vs itch vs meow96"],
    };
  }

  if (clean === "/sell") {
    return {
      title: "What You Can Sell on GALX — Games, TCG, Digital, Music, Food & Tickets",
      description:
        "Step-by-step 2026 launch playbooks to sell browser games, trading cards, digital downloads, music & vinyl, eBooks, memberships, and local baked goods at 0%–2% fees.",
      robots: INDEX_ROBOTS,
      canonicalPath: "/sell",
      ogType: "website",
      keywords: ["what to sell on galx", "sell browser games online", "sell trading cards low fees"],
    };
  }

  if (clean.startsWith("/sell/")) {
    const segs = clean.split("/").filter(Boolean);
    const slug = safeDecodeUriSegment(segs[1] || "products");
    const label = formatSeoSegmentLabel(slug);
    return {
      title: `How to Sell ${label} Online (0%–2% Direct Fees) | GALX`,
      description: `Step-by-step guide to selling ${label} online on GALX with 0%–2% direct fees, direct Stripe Connect payouts, and built-in SEO/llms.txt.`,
      robots: INDEX_ROBOTS,
      canonicalPath: clean,
      ogType: "article",
      keywords: [`sell ${label} online`, "GALX storefront", "0 percent fee ecommerce"],
    };
  }

  if (clean === "/countries") {
    return {
      title: "GALX Global Availability — 40+ Stripe Connect Countries & 19 RTL Languages",
      description:
        "Launch independent storefronts across the US, UK, Canada, Australia, Germany, France, Japan, Brazil, India, and UAE/MENA with 19 languages, Arabic RTL, and 0%–2% fees.",
      robots: INDEX_ROBOTS,
      canonicalPath: "/countries",
      ogType: "website",
      keywords: ["global ecommerce platform 19 languages", "arabic rtl storefront", "stripe connect 40 countries"],
    };
  }

  if (clean.startsWith("/countries/")) {
    const segs = clean.split("/").filter(Boolean);
    const slug = safeDecodeUriSegment(segs[1] || "global");
    const label = formatSeoSegmentLabel(slug);
    return {
      title: `GALX in ${label} — Independent Storefronts & 0%–2% Direct Fees`,
      description: `Launch an independent storefront in ${label} on GALX with direct Stripe Connect payouts, 19 languages, and 0%–2% direct fees.`,
      robots: INDEX_ROBOTS,
      canonicalPath: clean,
      ogType: "website",
      keywords: [`sell online ${label}`, "GALX global", "0 percent storefront fee"],
    };
  }

  if (clean === "/engines") {
    return {
      title: "Publish & Sell Godot, Unity WebGL, Three.js, Rust WASM & PICO-8 Games | GALX",
      description:
        "Export-to-payout guides for Godot 4 HTML5, Unity WebGL, Three.js, Rust/Bevy WASM, PICO-8, and Phaser developers. Instant browser play, signed Stripe unlocks, and 0%–2% fees.",
      robots: INDEX_ROBOTS,
      canonicalPath: "/engines",
      ogType: "website",
      keywords: ["host godot html5 game", "sell unity webgl game", "monetize threejs game", "publish rust wasm game"],
    };
  }

  if (clean.startsWith("/engines/")) {
    const segs = clean.split("/").filter(Boolean);
    const slug = safeDecodeUriSegment(segs[1] || "html5");
    const label = formatSeoSegmentLabel(slug);
    return {
      title: `Host & Monetize ${label} Browser Games (0%–2% Direct Fees) | GALX`,
      description: `Export and monetize ${label} browser games directly on GALX with instant play, signed Stripe unlocks, and 0%–2% direct fees.`,
      robots: INDEX_ROBOTS,
      canonicalPath: clean,
      ogType: "article",
      keywords: [`host ${label} game`, `sell ${label} browser game`, "GALX micro-apps"],
    };
  }

  if (clean === "/versus") {
    return {
      title: "2026 3-Way Platform Showdowns: Shopify vs Etsy, Steam vs Itch, Gumroad vs Patreon | MEOW96",
      description:
        "Honest 2026 3-way comparisons of top commerce and indie game platforms—side by side with MEOW96's 0%–2% direct storefronts and 0% Apache-2.0 self-hosting.",
      robots: INDEX_ROBOTS,
      canonicalPath: "/versus",
      ogType: "website",
      keywords: ["shopify vs etsy 2026", "gumroad vs patreon 2026", "steam vs itch io 2026", "bandcamp vs shopify 2026"],
    };
  }

  if (clean.startsWith("/versus/")) {
    const segs = clean.split("/").filter(Boolean);
    const slug = safeDecodeUriSegment(segs[1] || "comparison");
    const label = formatSeoSegmentLabel(slug);
    return {
      title: `${label} (2026) — 3-Way Verdict With MEOW96`,
      description: `Compare ${label} side-by-side against MEOW96's 0%–2% direct storefronts and 0% self-hosted Apache-2.0 kernel.`,
      robots: INDEX_ROBOTS,
      canonicalPath: clean,
      ogType: "article",
      keywords: [label, "2026 comparison", "MEOW96"],
    };
  }

  if (clean === "/benchmarks") {
    return {
      title: "2026 Creator Commerce, Indie Game & LLM Gateway Benchmarks | GALX",
      description:
        "Reproducible 2026 benchmark datasets comparing ecommerce fees, indie game revenue splits, TCG bulk listing economics, and federated LLM gateway TCO. Includes open JSON.",
      robots: INDEX_ROBOTS,
      canonicalPath: "/benchmarks",
      ogType: "website",
      keywords: ["creator commerce fee benchmark 2026", "indie game payout benchmark", "llm gateway tco benchmark"],
    };
  }

  if (clean.startsWith("/benchmarks/")) {
    const segs = clean.split("/").filter(Boolean);
    const slug = safeDecodeUriSegment(segs[1] || "benchmark");
    const label = formatSeoSegmentLabel(slug);
    return {
      title: `${label} — 2026 Open Benchmark Dataset | GALX`,
      description: `Inspect the reproducible ${label} 2026 dataset with full methodology, Markdown citation table, and open JSON on GALX.`,
      robots: INDEX_ROBOTS,
      canonicalPath: clean,
      ogType: "article",
      keywords: [label, "2026 benchmark dataset", "GALX research"],
    };
  }

  if (clean === "/solutions") {
    const hasFilter = hasEditorialFilterQuery(search);
    return {
      title: "GALX Solutions by Industry — Storefronts, Games, Local Commerce & AI",
      description:
        "Explore how TCG card shops, indie game devs, musicians, authors, bakeries, creators, and AI engineering teams save thousands per year on GALX.",
      robots: hasFilter ? NOINDEX_FOLLOW_ROBOTS : INDEX_ROBOTS,
      canonicalPath: "/solutions",
      ogType: "website",
      keywords: [
        "GALX solutions",
        "TCG storefront",
        "sell browser games",
        "direct to fan music store",
        "local pickup storefront",
        "federated AI gateway",
      ],
    };
  }

  if (clean.startsWith("/solutions/")) {
    const segs = clean.split("/").filter(Boolean);
    const slug = safeDecodeUriSegment(segs[1] || "solution");
    const label = formatSeoSegmentLabel(slug);
    return {
      title: `${label} Storefront & Workflow — GALX Solutions`,
      description: `Launch a purpose-built ${label} storefront on GALX with 0%–2% direct fees, direct Stripe Connect payouts, and built-in SEO/GEO.`,
      robots: INDEX_ROBOTS,
      canonicalPath: clean,
      ogType: "website",
      keywords: [label, "GALX solutions", "independent storefront"],
    };
  }

  if (clean === "/tools") {
    return {
      title: "Free Ecommerce, TCG & LLM Cost Calculators — GALX Tools",
      description:
        "Free interactive calculators for Shopify/Etsy/Gumroad/Bandcamp fees, bulk TCG card listing costs, LLM token reuse savings, and live storefront handle availability.",
      robots: INDEX_ROBOTS,
      canonicalPath: "/tools",
      ogType: "website",
      keywords: [
        "ecommerce fee calculator",
        "tcg listing calculator",
        "llm token savings calculator",
        "storefront handle checker",
      ],
    };
  }

  if (clean.startsWith("/tools/")) {
    const segs = clean.split("/").filter(Boolean);
    const slug = safeDecodeUriSegment(segs[1] || "tool");
    const label = formatSeoSegmentLabel(slug);
    return {
      title: `${label} — Free Interactive Tool | GALX`,
      description: `Use the free interactive ${label} on GALX to benchmark fees, margins, and storefront economics with zero login required.`,
      robots: INDEX_ROBOTS,
      canonicalPath: clean,
      ogType: "website",
      keywords: [label, "free calculator", "GALX tools"],
    };
  }

  if (clean === "/migrate") {
    return {
      title: "Migrate to MEOW96 — Zero-Downtime Switch Checklists (2026)",
      description:
        "Interactive zero-downtime migration playbooks to switch from Shopify, Etsy, Gumroad, Bandcamp, Patreon, TCGplayer, and Itch.io to MEOW96 in minutes.",
      robots: INDEX_ROBOTS,
      canonicalPath: "/migrate",
      ogType: "website",
      keywords: ["migrate to MEOW96", "leave Shopify", "switch from Gumroad", "migrate from Etsy"],
    };
  }

  if (clean.startsWith("/migrate/")) {
    const segs = clean.split("/").filter(Boolean);
    const slug = safeDecodeUriSegment(segs[1] || "platform");
    const label = formatSeoSegmentLabel(slug);
    return {
      title: `Migrate from ${label} to MEOW96 — Zero-Downtime Checklist`,
      description: `Step-by-step zero-downtime migration guide to switch from ${label} to MEOW96 while keeping your catalog, customer emails, and SEO.`,
      robots: INDEX_ROBOTS,
      canonicalPath: clean,
      ogType: "article",
      keywords: [`migrate from ${label}`, `${label} to MEOW96`, "zero downtime migration"],
    };
  }

  if (clean === "/glossary") {
    return {
      title: "Creator Commerce, Playable Apps & AI Gateway Glossary — GALX",
      description:
        "Canonical 2026 definitions of Direct Stripe Connect payouts, graduated listing fees, playable browser micro-apps, Single-Flight coalescing, JoyRide reuse, and GEO.",
      robots: INDEX_ROBOTS,
      canonicalPath: "/glossary",
      ogType: "website",
      keywords: ["creator commerce glossary", "GEO llms.txt", "single flight coalescing", "graduated listing fees"],
    };
  }

  if (clean.startsWith("/glossary/")) {
    const segs = clean.split("/").filter(Boolean);
    const slug = safeDecodeUriSegment(segs[1] || "term");
    const label = formatSeoSegmentLabel(slug);
    return {
      title: `${label} — Definition & 2026 Benchmark | GALX Glossary`,
      description: `Canonical definition, economics, and implementation of ${label} on GALX.`,
      robots: INDEX_ROBOTS,
      canonicalPath: clean,
      ogType: "article",
      keywords: [label, "GALX glossary", "commerce architecture"],
    };
  }

  if (clean === "/alternatives") {
    const hasFilter = hasEditorialFilterQuery(search);
    return {
      title: "MEOW96 Alternatives & Comparisons — Creator Commerce & Publishing",
      description:
        "Compare MEOW96 head-to-head against Shopify, Etsy, Gumroad, Bandcamp, TCGplayer, Itch.io, Patreon, Substack, and WordPress.",
      robots: hasFilter ? NOINDEX_FOLLOW_ROBOTS : INDEX_ROBOTS,
      canonicalPath: "/alternatives",
      ogType: "website",
      keywords: [
        "MEOW96 alternatives",
        "Shopify alternative",
        "Gumroad alternative",
        "Etsy alternative",
        "Bandcamp alternative",
        "Itch.io alternative",
      ],
    };
  }

  if (clean.startsWith("/alternatives/") || clean.startsWith("/compare/")) {
    const isCompareAlias = clean.startsWith("/compare/");
    const segs = clean.split("/").filter(Boolean);
    const rawSlug = safeDecodeUriSegment(segs[1] || "");
    const competitorSlug = rawSlug
      .replace(/^galxai-vs-/i, "")
      .replace(/^galx-vs-/i, "")
      .toLowerCase();
    const label = formatSeoSegmentLabel(competitorSlug);
    return {
      title: `GALXAI vs ${label} — Honest Comparison, TCO & Migration Guide`,
      description: `Side-by-side comparison of GALXAI and ${label}: pricing, features, performance, when to choose each, and step-by-step migration.`,
      robots: isCompareAlias ? NOINDEX_FOLLOW_ROBOTS : INDEX_ROBOTS,
      canonicalPath: competitorSlug ? `/alternatives/${encodeURIComponent(competitorSlug)}` : clean,
      ogType: "article",
      keywords: [`${label} alternative`, `GALXAI vs ${label}`, `${label} migration`],
    };
  }

  if (clean === "/blog") {
    const hasFilter = hasEditorialFilterQuery(search);
    return {
      title: "GALXAI Engineering & Commerce Blog — Benchmarks, Guides & Comparisons",
      description:
        "Deep-dive engineering benchmarks, federated inference architecture, creator commerce TCO analyses, and migration guides from the GALXAI team.",
      robots: hasFilter ? NOINDEX_FOLLOW_ROBOTS : INDEX_ROBOTS,
      canonicalPath: "/blog",
      ogType: "website",
      keywords: [
        "GALXAI blog",
        "federated inference",
        "JoyRide cache",
        "creator commerce",
        "HEAV3NS-PRESS",
      ],
    };
  }

  if (clean.startsWith("/blog/")) {
    const segs = clean.split("/").filter(Boolean);
    const slug = safeDecodeUriSegment(segs[1] || "article");
    const label = formatSeoSegmentLabel(slug);
    return {
      title: `${label} — GALXAI Blog`,
      description: `Read ${label} on the GALXAI Engineering & Creator Commerce Blog.`,
      robots: INDEX_ROBOTS,
      canonicalPath: clean,
      ogType: "article",
    };
  }

  if (clean.startsWith("/store/")) {
    const segs = clean.split("/").filter(Boolean);
    const slug = segs[1] || "store";
    const section = segs[2] || "";
    if (NON_INDEXABLE_STORE_SEGMENTS.has(section)) {
      return {
        title: `${slug} — GALX Storefront`,
        description: `Complete your order or manage your account at ${slug} on GALX.`,
        robots: "noindex, nofollow",
        canonicalPath: clean,
        ogType: "website",
      };
    }
    if (section === "bio") {
      const bioSub = segs[3] || "";
      if (bioSub === "bag") {
        return {
          title: `Bag — ${slug} Link in Bio | GALX`,
          description: `Review your selected items and proceed to express checkout at ${slug} on GALX.`,
          robots: NOINDEX_NOFOLLOW_ROBOTS,
          canonicalPath: clean,
          ogType: "website",
        };
      }
      if (bioSub === "item" && segs[4]) {
        const itemLabel = safeDecodeUriSegment(segs[4]).replace(/[-_]+/g, " ");
        return {
          title: `${itemLabel} — ${slug} | GALX`,
          description: `Shop ${itemLabel} directly from ${slug}'s Link-in-Bio express store on GALX.`,
          robots: INDEX_ROBOTS,
          canonicalPath: clean,
          ogType: "product",
        };
      }
      if (bioSub === "drop") {
        const rawTitle = search ? new URLSearchParams(search).get("title")?.trim() || "" : "";
        const dropTitle = rawTitle.replace(/[\u0000-\u001F\u007F]/g, " ").trim().slice(0, 80);
        return {
          title: `${dropTitle || "Featured Drop"} — ${slug} | GALX`,
          description: `Curated direct-to-cart drop bundle from ${slug} on GALX.`,
          robots: INDEX_ROBOTS,
          canonicalPath: clean,
          ogType: "website",
        };
      }
      if (bioSub === "share") {
        return {
          title: `Share & QR Pass — ${slug} | GALX`,
          description: `Scan QR, tap NFC, or save contact info for ${slug} on GALX.`,
          robots: INDEX_ROBOTS,
          canonicalPath: clean,
          ogType: "website",
        };
      }
    }
    const sectionTitles: Record<string, string> = {
      products: `Products — ${slug} | GALX`,
      collections: `Collections — ${slug} | GALX`,
      ebooks: `eBooks — ${slug} | GALX`,
      media: `Audio & Video — ${slug} | GALX`,
      apps: `Micro-Apps — ${slug} | GALX`,
      bio: `${slug} — Link in Bio | GALX`,
      pages: `${segs[3] ? safeDecodeUriSegment(segs[3]) : "Info"} — ${slug} | GALX`,
    };
    const sectionDescs: Record<string, string> = {
      products: `Browse all products from ${slug} on GALX.`,
      collections: `Explore curated collections from ${slug} on GALX.`,
      ebooks: `Read and purchase digital eBooks from ${slug} on GALX.`,
      media: `Stream and purchase audio and video releases from ${slug} on GALX.`,
      apps: `Launch interactive micro-apps and digital downloads from ${slug} on GALX.`,
      bio: `Links, highlights, and storefront shortcuts for ${slug} on GALX.`,
      pages: `Policies, support, and store details for ${slug} on GALX.`,
    };
    return {
      title: sectionTitles[section] ?? `${slug} — GALX Storefront`,
      description:
        sectionDescs[section] ??
        `Shop products, digital releases, and memberships from ${slug} on GALX.`,
      robots: INDEX_ROBOTS,
      canonicalPath: clean,
      ogType: section === "products" && segs[3] ? "product" : "website",
    };
  }

  if (
    clean.startsWith("/console") ||
    clean.startsWith("/galx/admin") ||
    clean.startsWith("/auth") ||
    clean === "/portal" ||
    clean.startsWith("/v1/")
  ) {
    return {
      title: clean.startsWith("/galx/admin")
        ? "Platform Admin — GALX"
        : "Merchant Console — GALX",
      description: DEFAULT_DESC,
      robots: "noindex, nofollow",
      canonicalPath: clean,
      ogType: "website",
    };
  }

  return {
    title: DEFAULT_TITLE,
    description: DEFAULT_DESC,
    robots: "noindex, nofollow",
    canonicalPath: clean,
    ogType: "website",
  };
}

const SEGMENT_LABEL_OVERRIDES: Record<string, string> = {
  alternatives: "Alternatives",
  compare: "Compare",
  pricing: "Pricing",
  play: "Play",
  templates: "Templates",
  solutions: "Solutions",
  tools: "Free Tools",
  migrate: "Migrate",
  glossary: "Glossary",
  blog: "Blog",
  discover: "Discover",
  feed: "Feed",
  stores: "Stores",
  apps: "Micro-Apps",
  products: "Products",
  terms: "Terms & Privacy",
  openrouter: "OpenRouter",
  litellm: "LiteLLM",
  portkey: "Portkey",
  helicone: "Helicone",
  "cloudflare-ai-gateway": "Cloudflare AI Gateway",
  "together-ai": "Together AI",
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
  "tcg-card-shops": "TCG & Card Shops",
  "indie-game-micro-app-developers": "Indie Games & Micro-Apps",
  "independent-musicians-labels": "Musicians & Labels",
  "indie-authors-publishers": "Authors & Publishers",
  "local-food-pickup-delivery": "Local Pickup & Delivery",
  "digital-creators-downloads": "Digital Downloads",
  "creators-memberships-paid-dms": "Memberships & Paid DMs",
  "apparel-merch-drops": "Apparel & Merch Drops",
  "artists-makers-prints": "Artists & Makers",
  "ai-engineering-teams-inference": "AI Engineering Teams",
  "global-multilingual-crypto-sellers": "Global 19-Language & Crypto",
  "marketplace-fee-calculator": "Marketplace Fee Calculator",
  "tcg-bulk-listing-cost-calculator": "TCG Bulk Listing Calculator",
  "llm-token-savings-calculator": "LLM Token Savings Calculator",
  "store-handle-checker": "Store Handle Checker",
};

function formatSeoSegmentLabel(raw: string): string {
  return formatSegmentLabelWithOverrides(raw, SEGMENT_LABEL_OVERRIDES);
}

export function buildBreadcrumbJsonLd(
  pathname: string,
  origin: string,
  leafLabelOverride?: string,
): Record<string, unknown> | null {
  const clean = canonicalizeSeoPath(pathname);
  if (clean === "/") return null;
  const segs = clean.split("/").filter(Boolean);
  const items: Array<{ "@type": string; position: number; name: string; item: string }> = [
    { "@type": "ListItem", position: 1, name: "GALX", item: `${origin}/` },
  ];
  let acc = "";
  for (let i = 0; i < segs.length; i++) {
    acc += `/${segs[i]}`;
    const isLeaf = i === segs.length - 1;
    items.push({
      "@type": "ListItem",
      position: i + 2,
      name: isLeaf && leafLabelOverride ? leafLabelOverride : formatSeoSegmentLabel(segs[i]),
      item: `${origin}${acc}`,
    });
  }
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items,
  };
}

function upsertMeta(attr: "name" | "property", key: string, content: string): void {
  let el = document.querySelector(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function removeMeta(attr: "name" | "property", key: string): void {
  const el = document.querySelector(`meta[${attr}="${key}"]`);
  if (el) el.remove();
}

function upsertLink(rel: string, href: string, extraAttrs: Record<string, string> = {}): void {
  const selectorParts = [`link[rel="${rel}"]`];
  for (const [k, v] of Object.entries(extraAttrs)) {
    selectorParts.push(`[${k}="${v}"]`);
  }
  let el = document.querySelector(selectorParts.join(""));
  if (!el) {
    el = document.createElement("link");
    el.setAttribute("rel", rel);
    for (const [k, v] of Object.entries(extraAttrs)) {
      el.setAttribute(k, v);
    }
    document.head.appendChild(el);
  }
  el.setAttribute("href", href);
}

function upsertRouteJsonLd(payload: Record<string, unknown> | null): void {
  const existing = document.getElementById("galx-route-jsonld");
  if (!payload) {
    if (existing) existing.remove();
    return;
  }
  let script = existing as HTMLScriptElement | null;
  if (!script) {
    script = document.createElement("script");
    script.id = "galx-route-jsonld";
    script.type = "application/ld+json";
    document.head.appendChild(script);
  }
  script.textContent = JSON.stringify(payload);
}

const OG_LOCALE_MAP: Record<string, string> = {
  en: "en_US", ar: "ar_AR", ca: "ca_ES", de: "de_DE", fr: "fr_FR", hi: "hi_IN",
  id: "id_ID", it: "it_IT", pl: "pl_PL", ru: "ru_RU", tr: "tr_TR", uk: "uk_UA", vi: "vi_VN",
};

function toOpenGraphLocale(bcp47: string): string {
  const clean = (bcp47 || "en-US").trim();
  if (clean.includes("-")) {
    const [lang, region] = clean.split("-");
    return `${lang.toLowerCase()}_${region.toUpperCase()}`;
  }
  return OG_LOCALE_MAP[clean.toLowerCase()] ?? `${clean.toLowerCase()}_${clean.toUpperCase()}`;
}

function applySeoToDocument(
  meta: RouteSeoMeta,
  origin: string,
  activeLocale?: string,
): void {
  const cleanCanonicalPath = canonicalizeSeoPath(meta.canonicalPath);
  const canonicalUrl = `${origin}${cleanCanonicalPath}`;
  const bcp47 =
    (activeLocale ?? "").trim() ||
    (typeof document !== "undefined" ? document.documentElement?.lang?.trim() : "") ||
    "en";
  const imageUrl = meta.image
    ? meta.image.startsWith("http")
      ? meta.image
      : `${origin}${meta.image.startsWith("/") ? "" : "/"}${meta.image}`
    : `${origin}${DEFAULT_IMAGE_PATH}`;

  document.title = meta.title;
  upsertMeta("name", "description", meta.description);
  upsertMeta("name", "robots", meta.robots);
  upsertMeta("property", "og:type", meta.ogType ?? "website");
  upsertMeta("property", "og:locale", toOpenGraphLocale(bcp47));
  upsertMeta("property", "og:title", meta.title);
  upsertMeta("property", "og:description", meta.description);
  upsertMeta("property", "og:url", canonicalUrl);
  upsertMeta("property", "og:image", imageUrl);
  upsertMeta("property", "og:image:alt", meta.title);
  upsertMeta("name", "twitter:card", "summary_large_image");
  upsertMeta("name", "twitter:title", meta.title);
  upsertMeta("name", "twitter:description", meta.description);
  upsertMeta("name", "twitter:image", imageUrl);
  upsertLink("canonical", canonicalUrl);
  upsertLink("alternate", canonicalUrl, { hreflang: bcp47 });
  if (bcp47.toLowerCase() !== "en" && !bcp47.toLowerCase().startsWith("en-")) {
    upsertLink("alternate", canonicalUrl, { hreflang: "en" });
  }
  upsertLink("alternate", canonicalUrl, { hreflang: "x-default" });

  if (meta.priceAmount && meta.priceCurrency) {
    upsertMeta("property", "product:price:amount", meta.priceAmount);
    upsertMeta("property", "product:price:currency", meta.priceCurrency);
  } else {
    removeMeta("property", "product:price:amount");
    removeMeta("property", "product:price:currency");
  }

  if (meta.keywords && meta.keywords.length > 0) {
    upsertMeta("name", "keywords", meta.keywords.slice(0, 12).join(", "));
  } else {
    removeMeta("name", "keywords");
  }

  if (meta.ogType === "article" && meta.article) {
    const a = meta.article;
    if (a.publishedTime) upsertMeta("property", "article:published_time", a.publishedTime);
    else removeMeta("property", "article:published_time");
    if (a.modifiedTime) upsertMeta("property", "article:modified_time", a.modifiedTime);
    else removeMeta("property", "article:modified_time");
    if (a.author) upsertMeta("property", "article:author", a.author);
    else removeMeta("property", "article:author");
    if (a.section) upsertMeta("property", "article:section", a.section);
    else removeMeta("property", "article:section");
  } else {
    removeMeta("property", "article:published_time");
    removeMeta("property", "article:modified_time");
    removeMeta("property", "article:author");
    removeMeta("property", "article:section");
  }

  const breadcrumb = buildBreadcrumbJsonLd(meta.canonicalPath, origin);
  if (cleanCanonicalPath !== "/") {
    const primaryLd = document.getElementById("galx-primary-jsonld");
    if (primaryLd) primaryLd.remove();
  }
  if (meta.jsonLd) {
    const extraNodes = Array.isArray(meta.jsonLd) ? meta.jsonLd : [meta.jsonLd];
    const graph = breadcrumb ? [breadcrumb, ...extraNodes] : extraNodes;
    upsertRouteJsonLd({ "@context": "https://schema.org", "@graph": graph });
  } else {
    upsertRouteJsonLd(breadcrumb);
  }
}

export function buildBlogPostingJsonLd(input: {
  title: string;
  description: string;
  url: string;
  image?: string;
  author?: string;
  publishedAt?: string;
  updatedAt?: string;
  section?: string;
  keywords?: string[];
}): Record<string, unknown> {
  return {
    "@type": "BlogPosting",
    headline: input.title,
    description: input.description,
    url: input.url,
    mainEntityOfPage: { "@type": "WebPage", "@id": input.url },
    image: input.image || "https://galx.ai/og-image.png",
    author: {
      "@type": "Organization",
      name: input.author || "GALX Engineering",
    },
    publisher: {
      "@type": "Organization",
      name: "GALX",
      logo: { "@type": "ImageObject", url: "https://galx.ai/og-image.png" },
    },
    datePublished: input.publishedAt || undefined,
    dateModified: input.updatedAt || input.publishedAt || undefined,
    articleSection: input.section || undefined,
    keywords: input.keywords?.join(", ") || undefined,
    speakable: {
      "@type": "SpeakableSpecification",
      cssSelector: ["h1", "[data-aeo-tldr]", "article h2"],
    },
  };
}

export function buildHowToJsonLd(input: {
  name: string;
  description: string;
  steps: Array<{ title: string; detail: string }>;
}): Record<string, unknown> | null {
  if (!input.steps || input.steps.length === 0) return null;
  return {
    "@type": "HowTo",
    name: input.name,
    description: input.description,
    step: input.steps.map((s, idx) => ({
      "@type": "HowToStep",
      position: idx + 1,
      name: s.title,
      text: s.detail,
    })),
  };
}

export function buildFaqPageJsonLd(
  faqs: Array<{ question: string; answer: string }>,
): Record<string, unknown> | null {
  if (!faqs || faqs.length === 0) return null;
  return {
    "@type": "FAQPage",
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: faq.answer,
      },
    })),
  };
}

export function buildComparisonSoftwareAppJsonLd(input: {
  competitorName: string;
  url: string;
  description: string;
}): Record<string, unknown> {
  return {
    "@type": "SoftwareApplication",
    name: "GALXAI",
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    url: input.url,
    description: input.description,
    isSimilarTo: {
      "@type": "SoftwareApplication",
      name: input.competitorName,
    },
    offers: {
      "@type": "AggregateOffer",
      lowPrice: "0",
      highPrice: "299",
      priceCurrency: "USD",
      offerCount: "5",
    },
  };
}

export function buildCollectionPageJsonLd(input: {
  name: string;
  description: string;
  url: string;
  items: Array<{ name: string; url: string }>;
}): Record<string, unknown> {
  return {
    "@type": "CollectionPage",
    name: input.name,
    description: input.description,
    url: input.url,
    mainEntity: {
      "@type": "ItemList",
      itemListElement: input.items.slice(0, 20).map((item, idx) => ({
        "@type": "ListItem",
        position: idx + 1,
        name: item.name,
        url: item.url,
      })),
    },
  };
}

function useDocumentLang(): string {
  const [lang, setLang] = useState<string>(() =>
    typeof document !== "undefined" ? document.documentElement?.lang || "en" : "en",
  );
  useEffect(() => {
    if (typeof document === "undefined" || typeof MutationObserver === "undefined") return;
    const root = document.documentElement;
    setLang(root.lang || "en");
    const obs = new MutationObserver(() => setLang(root.lang || "en"));
    obs.observe(root, { attributes: true, attributeFilter: ["lang"] });
    return () => obs.disconnect();
  }, []);
  return lang;
}

export function usePageSeo(override: Partial<RouteSeoMeta> | null): void {
  const { pathname } = useLocation();
  const docLang = useDocumentLang();
  const lastAppliedSigRef = useRef<string>("");
  const lastOverrideObjRef = useRef<Partial<RouteSeoMeta> | null>(null);
  const cachedSerializedRef = useRef<string>("");

  let serialized = "";
  if (override) {
    if (override === lastOverrideObjRef.current) {
      serialized = cachedSerializedRef.current;
    } else {
      serialized = JSON.stringify(override);
      lastOverrideObjRef.current = override;
      cachedSerializedRef.current = serialized;
    }
  } else {
    lastOverrideObjRef.current = null;
    cachedSerializedRef.current = "";
  }

  useEffect(() => {
    if (!override) return;
    const sig = `${pathname}|${docLang}|${serialized}`;
    if (sig === lastAppliedSigRef.current) return;
    lastAppliedSigRef.current = sig;
    const origin =
      typeof window !== "undefined" && window.location?.origin
        ? window.location.origin
        : "https://galx.ai";
    const base = resolveRouteSeoMeta(pathname);
    applySeoToDocument(
      { ...base, ...override, canonicalPath: override.canonicalPath ?? base.canonicalPath },
      origin,
      docLang,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, serialized, docLang]);
}

export function buildDiscoverDetailSeo(input: {
  kind: "product" | "store" | "app";
  store?: { slug: string; name: string; tagline?: string; coverImage?: string };
  product?: {
    id: string;
    title: string;
    summary?: string;
    storeName?: string;
    category?: string;
    tags?: string[];
    rating?: number;
    reviewCount?: number;
    priceCents?: number;
    currency?: string;
    coverImage?: string;
  };
  microApp?: { id: string; title: string; tagline?: string; coverImage?: string };
}): Partial<RouteSeoMeta> | null {
  if (input.kind === "store" && input.store) {
    const desc =
      input.store.tagline ||
      `Shop products, digital releases, and memberships from ${input.store.name} on GALX.`;
    return {
      title: `${input.store.name} — Discover on GALX`,
      description: desc,
      ogType: "website",
      image: input.store.coverImage,
      jsonLd: {
        "@type": "Store",
        name: input.store.name,
        description: desc,
        url: `https://galx.ai/discover/stores/${encodeURIComponent(input.store.slug)}`,
      },
    };
  }
  if (input.kind === "product" && input.product) {
    const price = ((input.product.priceCents ?? 0) / 100).toFixed(2);
    const currency = (input.product.currency || "USD").toUpperCase();
    const desc =
      input.product.summary || `Buy ${input.product.title} on GALX.`;
    const productLd: Record<string, unknown> = {
      "@type": "Product",
      name: input.product.title,
      description: desc,
      category: input.product.category || undefined,
      brand: input.product.storeName
        ? { "@type": "Brand", name: input.product.storeName }
        : undefined,
      offers: {
        "@type": "Offer",
        price,
        priceCurrency: currency,
        availability: "https://schema.org/InStock",
      },
    };
    if (
      typeof input.product.reviewCount === "number" &&
      input.product.reviewCount > 0 &&
      typeof input.product.rating === "number" &&
      input.product.rating > 0
    ) {
      productLd.aggregateRating = {
        "@type": "AggregateRating",
        ratingValue: input.product.rating.toFixed(1),
        reviewCount: input.product.reviewCount,
      };
    }
    return {
      title: `${input.product.title}${input.product.storeName ? ` — ${input.product.storeName}` : ""} | GALX`,
      description: desc,
      ogType: "product",
      image: input.product.coverImage,
      priceAmount: price,
      priceCurrency: currency,
      keywords: input.product.tags,
      jsonLd: productLd,
    };
  }
  if (input.kind === "app" && input.microApp) {
    const desc =
      input.microApp.tagline || `Launch ${input.microApp.title} on GALX.`;
    return {
      title: `${input.microApp.title} — Micro-App on GALX`,
      description: desc,
      ogType: "website",
      image: input.microApp.coverImage,
      jsonLd: {
        "@type": "SoftwareApplication",
        name: input.microApp.title,
        applicationCategory: "WebApplication",
        operatingSystem: "Web",
      },
    };
  }
  return null;
}

export function RouteSeoManager(): null {
  const { pathname, search } = useLocation();
  const docLang = useDocumentLang();

  useEffect(() => {
    const origin =
      typeof window !== "undefined" && window.location?.origin
        ? window.location.origin
        : "https://galx.ai";
    captureFirstTouchSeoAttribution(pathname, search);
    applySeoToDocument(resolveRouteSeoMeta(pathname, search), origin, docLang);
    trackGaPageView(pathname, search, typeof document !== "undefined" ? document.title : undefined);
  }, [pathname, search, docLang]);

  return null;
}
