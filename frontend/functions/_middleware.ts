// [LAYER: UI]
import {
  BENCHMARK_EDGE_META,
  COUNTRY_EDGE_META,
  ENGINE_EDGE_META,
  GLOSSARY_EDGE_META,
  MIGRATE_EDGE_META,
  PLAY_EDGE_META,
  SELL_EDGE_META,
  SOLUTION_EDGE_META,
  TEMPLATE_EDGE_META,
  TOOL_EDGE_META,
  VERSUS_EDGE_META,
} from "./_seo_catalog.ts";
import {
  ALTERNATIVE_EDGE_META,
  BLOG_EDGE_META,
  EDGE_DEFAULT_DESC,
  EDGE_DEFAULT_TITLE,
  EDGE_INDEX_ROBOTS,
  EDGE_NOINDEX_FOLLOW_ROBOTS,
  EDGE_NOINDEX_NOFOLLOW_ROBOTS,
  NON_INDEXABLE_STORE_SEGMENTS,
  type EdgeRouteMeta,
  buildMeta,
  canonicalizePath,
  formatSlugLabel,
  hasDiscoverFilterParam,
  hasFilterParam,
  isGoneLegacyPath,
  resolveBlogOgImage,
  resolveCanonicalRedirect,
  safeDecode,
} from "./_seo_redirects.ts";
import {
  buildEdgeJsonLd,
  buildEdgeMarkdownBody,
  buildGeoDiscoveryLinkHeader,
  prefersMarkdownResponse,
} from "./_seo_jsonld.ts";

export {
  EDGE_DEFAULT_DESC,
  EDGE_DEFAULT_TITLE,
  EDGE_INDEX_ROBOTS,
  EDGE_NOINDEX_FOLLOW_ROBOTS,
  EDGE_NOINDEX_NOFOLLOW_ROBOTS,
  type EdgeRouteMeta,
  buildEdgeJsonLd,
  buildEdgeMarkdownBody,
  prefersMarkdownResponse,
  resolveCanonicalRedirect,
};

export function resolveEdgeRouteMeta(pathname: string, search = ""): EdgeRouteMeta {
  const clean = canonicalizePath(pathname);

  if (clean === "/") {
    const hasHomeFilter =
      hasDiscoverFilterParam(search) ||
      Boolean(search && new URLSearchParams(search).get("tag")?.trim());
    return buildMeta({
      canonicalPath: "/",
      robots: hasHomeFilter ? EDGE_NOINDEX_FOLLOW_ROBOTS : EDGE_INDEX_ROBOTS,
    });
  }

  if (clean === "/discover" || clean.startsWith("/discover/")) {
    const params = search ? new URLSearchParams(search) : null;
    const query = params?.get("q")?.trim() || "";
    const hasFilter = hasDiscoverFilterParam(search);
    if (query) {
      return buildMeta({
        title: `Search: ${query} — Discover | GALX`,
        description: `Search independent storefronts and products matching "${query}" on GALX.`,
        canonicalPath: clean,
        robots: EDGE_NOINDEX_FOLLOW_ROBOTS,
      });
    }
    if (hasFilter) {
      return buildMeta({
        title: "Discover Storefronts & Products — GALX",
        description:
          "Browse independent storefronts, physical goods, digital downloads, eBooks, audio/video releases, and memberships on GALX.",
        canonicalPath: clean,
        robots: EDGE_NOINDEX_FOLLOW_ROBOTS,
      });
    }
    if (clean === "/discover/stores") {
      return buildMeta({
        title: "Discover Independent Storefronts — GALX",
        description:
          "Explore independent shops, local makers, artists, and publishers running their own storefronts on GALX.",
        canonicalPath: "/discover/stores",
      });
    }
    if (clean === "/discover/apps") {
      return buildMeta({
        title: "Discover Storefront Micro-Apps — GALX",
        description:
          "Browse interactive browser-based storefront apps and digital tools published by independent creators on GALX.",
        canonicalPath: "/discover/apps",
      });
    }
    return buildMeta({
      title: "Discover Storefronts & Products — GALX",
      description:
        "Browse independent storefronts, physical goods, digital downloads, eBooks, audio/video releases, and memberships on GALX.",
      canonicalPath: clean,
    });
  }

  if (clean === "/blog") {
    return buildMeta({
      title: "GALX Commerce & Engineering Blog — Guides, Benchmarks & Comparisons",
      description:
        "Independent commerce guides, platform fee comparisons, migration checklists, and engineering benchmarks from the GALX team.",
      canonicalPath: "/blog",
      robots: hasFilterParam(search) ? EDGE_NOINDEX_FOLLOW_ROBOTS : EDGE_INDEX_ROBOTS,
    });
  }

  if (clean.startsWith("/blog/")) {
    const slug = clean.split("/").filter(Boolean)[1] || "article";
    const known = BLOG_EDGE_META[slug.toLowerCase()];
    const label = formatSlugLabel(slug);
    return buildMeta({
      title: known?.title ?? `${label} — GALX Blog`,
      description:
        known?.description ??
        `Read ${label} on the GALX Commerce & Engineering Blog.`,
      canonicalPath: clean,
      ogType: "article",
      ogImage: resolveBlogOgImage(slug),
      ogImageType: "image/jpeg",
      ogImageAlt: known?.title ?? `${label} — GALX Blog`,
    });
  }

  if (clean === "/pricing") {
    return buildMeta({
      title: "GALX Pricing — $0 Starter (2%) to $79 Studio (0% Direct Fee)",
      description:
        "Transparent 2026 GALX pricing: Starter $0/mo (2%), Global $9/mo (1% + custom domain), Growth $29/mo (0.5%), Studio $79/mo (0% fee), 4.5% /discover, and 0% AI BYOK markup.",
      canonicalPath: "/pricing",
    });
  }

  if (clean === "/play") {
    return buildMeta({
      title: "Play Instant Browser Games & Interactive Micro-Apps — No Download | GALX",
      description:
        "Play capability-sandboxed HTML5, WebAssembly (WASM), and Three.js browser games, synths, and creative micro-apps instantly with zero install. Sign up free to play or publish.",
      canonicalPath: "/play",
    });
  }

  if (clean.startsWith("/play/")) {
    const slug = (clean.split("/").filter(Boolean)[1] || "").toLowerCase();
    const known = PLAY_EDGE_META[slug];
    if (!known) {
      return buildMeta({
        title: "Play Category Not Found — GALX",
        description: "The requested playable micro-app category could not be found on GALX.",
        canonicalPath: clean,
        robots: EDGE_NOINDEX_NOFOLLOW_ROBOTS,
        statusCode: 404,
      });
    }
    return buildMeta({
      title: known.title,
      description: known.description,
      canonicalPath: `/play/${slug}`,
      ogType: "website",
      ogImageAlt: known.title,
    });
  }

  if (clean === "/templates") {
    return buildMeta({
      title: "Free Zero-Bloat Storefront Website Templates — No $350 Theme Tax | GALX",
      description:
        "Browse free, Core Web Vitals-optimized storefront templates for TCG card shops, indie game studios, musicians, bakeries, authors, and digital creators.",
      canonicalPath: "/templates",
    });
  }

  if (clean.startsWith("/templates/")) {
    const slug = (clean.split("/").filter(Boolean)[1] || "").toLowerCase();
    const known = TEMPLATE_EDGE_META[slug];
    if (!known) {
      return buildMeta({
        title: "Template Not Found — GALX",
        description: "The requested storefront template could not be found on GALX.",
        canonicalPath: clean,
        robots: EDGE_NOINDEX_NOFOLLOW_ROBOTS,
        statusCode: 404,
      });
    }
    return buildMeta({
      title: known.title,
      description: known.description,
      canonicalPath: `/templates/${slug}`,
      ogType: "website",
      ogImageAlt: known.title,
    });
  }

  if (clean === "/compare") {
    return buildMeta({
      title: "Compare GALX vs Shopify, Etsy, Gumroad, Steam, Itch.io & OpenRouter | GALX",
      description:
        "Interactive 2026 side-by-side comparison matrix: compare GALX 0%–2% direct fees, playable browser apps, and 0% BYOK AI routing against 10+ major platforms.",
      canonicalPath: "/compare",
    });
  }

  if (clean === "/sell") {
    return buildMeta({
      title: "What You Can Sell on GALX — Games, TCG, Digital, Music & Local Food",
      description:
        "Step-by-step 2026 launch playbooks to sell browser games, trading cards, digital downloads, music & vinyl, eBooks, memberships, and local baked goods at 0%–2% fees.",
      canonicalPath: "/sell",
    });
  }

  if (clean.startsWith("/sell/")) {
    const slug = (clean.split("/").filter(Boolean)[1] || "").toLowerCase();
    const known = SELL_EDGE_META[slug];
    if (!known) {
      return buildMeta({
        title: "Selling Playbook Not Found — GALX",
        description: "The requested selling guide could not be found on GALX.",
        canonicalPath: clean,
        robots: EDGE_NOINDEX_NOFOLLOW_ROBOTS,
        statusCode: 404,
      });
    }
    return buildMeta({
      title: known.title,
      description: known.description,
      canonicalPath: `/sell/${slug}`,
      ogType: "article",
      ogImageAlt: known.title,
    });
  }

  if (clean === "/countries") {
    return buildMeta({
      title: "GALX Global Availability — 40+ Stripe Connect Countries & 19 RTL Languages",
      description:
        "Launch independent storefronts across the US, UK, Canada, Australia, Germany, France, Japan, Brazil, India, and UAE/MENA with 19 languages, Arabic RTL, and 0%–2% fees.",
      canonicalPath: "/countries",
    });
  }

  if (clean.startsWith("/countries/")) {
    const slug = (clean.split("/").filter(Boolean)[1] || "").toLowerCase();
    const known = COUNTRY_EDGE_META[slug];
    if (!known) {
      return buildMeta({
        title: "Region Guide Not Found — GALX",
        description: "The requested regional market guide could not be found on GALX.",
        canonicalPath: clean,
        robots: EDGE_NOINDEX_NOFOLLOW_ROBOTS,
        statusCode: 404,
      });
    }
    return buildMeta({
      title: known.title,
      description: known.description,
      canonicalPath: `/countries/${slug}`,
      ogType: "website",
      ogImageAlt: known.title,
    });
  }

  if (clean === "/engines") {
    return buildMeta({
      title: "Publish & Sell Godot, Unity WebGL, Three.js, Rust WASM & PICO-8 Games | GALX",
      description:
        "Export-to-payout guides for Godot 4 HTML5, Unity WebGL, Three.js, Rust/Bevy WASM, PICO-8, and Phaser developers. Instant browser play, signed Stripe unlocks, and 0%–2% fees.",
      canonicalPath: "/engines",
    });
  }

  if (clean.startsWith("/engines/")) {
    const slug = (clean.split("/").filter(Boolean)[1] || "").toLowerCase();
    const known = ENGINE_EDGE_META[slug];
    if (!known) {
      return buildMeta({
        title: "Engine Guide Not Found — GALX",
        description: "The requested game engine publishing guide could not be found on GALX.",
        canonicalPath: clean,
        robots: EDGE_NOINDEX_NOFOLLOW_ROBOTS,
        statusCode: 404,
      });
    }
    return buildMeta({
      title: known.title,
      description: known.description,
      canonicalPath: `/engines/${slug}`,
      ogType: "article",
      ogImageAlt: known.title,
    });
  }

  if (clean === "/versus") {
    return buildMeta({
      title: "2026 3-Way Platform Showdowns: Shopify vs Etsy, Steam vs Itch, OpenRouter vs LiteLLM | GALX",
      description:
        "Honest 2026 3-way comparisons of top commerce, indie game, and AI gateway incumbents—side by side with GALX's 0%–2% direct storefronts and 0% BYOK AI gateway.",
      canonicalPath: "/versus",
    });
  }

  if (clean.startsWith("/versus/")) {
    const slug = (clean.split("/").filter(Boolean)[1] || "").toLowerCase();
    const known = VERSUS_EDGE_META[slug];
    if (!known) {
      return buildMeta({
        title: "Comparison Not Found — GALX",
        description: "The requested 3-way platform comparison could not be found on GALX.",
        canonicalPath: clean,
        robots: EDGE_NOINDEX_NOFOLLOW_ROBOTS,
        statusCode: 404,
      });
    }
    return buildMeta({
      title: known.title,
      description: known.description,
      canonicalPath: `/versus/${slug}`,
      ogType: "article",
      ogImageAlt: known.title,
    });
  }

  if (clean === "/benchmarks") {
    return buildMeta({
      title: "2026 Creator Commerce, Indie Game & LLM Gateway Benchmarks | GALX",
      description:
        "Reproducible 2026 benchmark datasets comparing ecommerce fees, indie game revenue splits, TCG bulk listing economics, and federated LLM gateway TCO. Includes open JSON.",
      canonicalPath: "/benchmarks",
    });
  }

  if (clean.startsWith("/benchmarks/")) {
    const slug = (clean.split("/").filter(Boolean)[1] || "").toLowerCase();
    const known = BENCHMARK_EDGE_META[slug];
    if (!known) {
      return buildMeta({
        title: "Benchmark Not Found — GALX",
        description: "The requested 2026 benchmark dataset could not be found on GALX.",
        canonicalPath: clean,
        robots: EDGE_NOINDEX_NOFOLLOW_ROBOTS,
        statusCode: 404,
      });
    }
    return buildMeta({
      title: known.title,
      description: known.description,
      canonicalPath: `/benchmarks/${slug}`,
      ogType: "article",
      ogImageAlt: known.title,
    });
  }

  if (clean === "/solutions") {
    return buildMeta({
      title: "GALX Solutions by Industry — Storefronts, Games, Local Commerce & AI",
      description:
        "Explore how TCG card shops, indie game devs, musicians, authors, bakeries, creators, and AI engineering teams save thousands per year on GALX.",
      canonicalPath: "/solutions",
      robots: hasFilterParam(search) ? EDGE_NOINDEX_FOLLOW_ROBOTS : EDGE_INDEX_ROBOTS,
    });
  }

  if (clean.startsWith("/solutions/")) {
    const slug = (clean.split("/").filter(Boolean)[1] || "").toLowerCase();
    const known = SOLUTION_EDGE_META[slug];
    if (!known) {
      return buildMeta({
        title: "Solution Not Found — GALX",
        description: "The requested industry solution page could not be found on GALX.",
        canonicalPath: clean,
        robots: EDGE_NOINDEX_NOFOLLOW_ROBOTS,
        statusCode: 404,
      });
    }
    return buildMeta({
      title: known.title,
      description: known.description,
      canonicalPath: `/solutions/${slug}`,
      ogType: "website",
      ogImageAlt: known.title,
    });
  }

  if (clean === "/tools") {
    return buildMeta({
      title: "Free Ecommerce, TCG & LLM Cost Calculators — GALX Tools",
      description:
        "Free interactive calculators for Shopify/Etsy/Gumroad/Bandcamp fees, bulk TCG card listing costs, LLM token reuse savings, and live storefront handle availability.",
      canonicalPath: "/tools",
    });
  }

  if (clean.startsWith("/tools/")) {
    const slug = (clean.split("/").filter(Boolean)[1] || "").toLowerCase();
    const known = TOOL_EDGE_META[slug];
    if (!known) {
      return buildMeta({
        title: "Tool Not Found — GALX",
        description: "The requested calculator or tool could not be found on GALX.",
        canonicalPath: clean,
        robots: EDGE_NOINDEX_NOFOLLOW_ROBOTS,
        statusCode: 404,
      });
    }
    return buildMeta({
      title: known.title,
      description: known.description,
      canonicalPath: `/tools/${slug}`,
      ogType: "website",
      ogImageAlt: known.title,
    });
  }

  if (clean === "/migrate") {
    return buildMeta({
      title: "Migrate to GALX — Zero-Downtime Switch Checklists (2026)",
      description:
        "Interactive zero-downtime migration playbooks to switch from Shopify, Etsy, Gumroad, Bandcamp, Patreon, TCGplayer, Itch.io, and OpenRouter to GALX in minutes.",
      canonicalPath: "/migrate",
    });
  }

  if (clean.startsWith("/migrate/")) {
    const slug = (clean.split("/").filter(Boolean)[1] || "").toLowerCase();
    const known = MIGRATE_EDGE_META[slug];
    if (!known) {
      return buildMeta({
        title: "Migration Guide Not Found — GALX",
        description: "The requested migration guide could not be found on GALX.",
        canonicalPath: clean,
        robots: EDGE_NOINDEX_NOFOLLOW_ROBOTS,
        statusCode: 404,
      });
    }
    return buildMeta({
      title: known.title,
      description: known.description,
      canonicalPath: `/migrate/${slug}`,
      ogType: "article",
      ogImageAlt: known.title,
    });
  }

  if (clean === "/glossary") {
    return buildMeta({
      title: "Creator Commerce, Playable Apps & AI Gateway Glossary — GALX",
      description:
        "Canonical 2026 definitions of Direct Stripe Connect payouts, graduated listing fees, playable browser micro-apps, Single-Flight coalescing, JoyRide reuse, and GEO.",
      canonicalPath: "/glossary",
    });
  }

  if (clean.startsWith("/glossary/")) {
    const slug = (clean.split("/").filter(Boolean)[1] || "").toLowerCase();
    const known = GLOSSARY_EDGE_META[slug];
    if (!known) {
      return buildMeta({
        title: "Glossary Term Not Found — GALX",
        description: "The requested glossary definition could not be found on GALX.",
        canonicalPath: clean,
        robots: EDGE_NOINDEX_NOFOLLOW_ROBOTS,
        statusCode: 404,
      });
    }
    return buildMeta({
      title: known.title,
      description: known.description,
      canonicalPath: `/glossary/${slug}`,
      ogType: "article",
      ogImageAlt: known.title,
    });
  }

  if (clean === "/alternatives") {
    return buildMeta({
      title: "GALX Alternatives & Comparisons — Storefronts & AI Gateway",
      description:
        "Compare GALX side-by-side against Shopify, Etsy, Gumroad, Patreon, Substack, WordPress, OpenRouter, LiteLLM, Portkey, and Together AI.",
      canonicalPath: "/alternatives",
      robots: hasFilterParam(search) ? EDGE_NOINDEX_FOLLOW_ROBOTS : EDGE_INDEX_ROBOTS,
    });
  }

  if (clean.startsWith("/alternatives/") || clean.startsWith("/compare/")) {
    const isCompareAlias = clean.startsWith("/compare/");
    const rawSlug = safeDecode(clean.split("/").filter(Boolean)[1] || "");
    const competitorSlug = rawSlug
      .replace(/^galxai-vs-/i, "")
      .replace(/^galx-vs-/i, "")
      .toLowerCase();
    const known = ALTERNATIVE_EDGE_META[competitorSlug];
    const label = formatSlugLabel(competitorSlug || rawSlug);
    return buildMeta({
      title:
        known?.title ??
        `GALX vs ${label} — Honest Comparison, Pricing & Migration Guide`,
      description:
        known?.description ??
        `Side-by-side comparison of GALX and ${label}: pricing, features, architecture, and step-by-step migration.`,
      canonicalPath: competitorSlug
        ? `/alternatives/${encodeURIComponent(competitorSlug)}`
        : clean,
      ogType: "article",
      robots: isCompareAlias ? EDGE_NOINDEX_FOLLOW_ROBOTS : EDGE_INDEX_ROBOTS,
      ogImageAlt: `GALX vs ${label} Comparison`,
    });
  }

  if (clean === "/terms") {
    return buildMeta({
      title: "Terms, Privacy & Service Agreements — GALX",
      description:
        "Review GALX terms of service, privacy policy, acceptable use, and merchant payout agreements.",
      canonicalPath: "/terms",
    });
  }

  if (clean === "/privacy") {
    return buildMeta({
      title: "Privacy Policy — GALX",
      description:
        "Read how GALX protects merchant, buyer, and storefront privacy across galx.ai.",
      canonicalPath: "/privacy",
    });
  }

  if (clean.startsWith("/store/")) {
    const segs = clean.split("/").filter(Boolean);
    const slug = safeDecode(segs[1] || "store");
    const section = (segs[2] || "").toLowerCase();
    const displaySlug = formatSlugLabel(slug);

    if (NON_INDEXABLE_STORE_SEGMENTS.has(section)) {
      return buildMeta({
        title: `${displaySlug} — GALX Storefront`,
        description: "Complete your order or manage your customer account on GALX.",
        canonicalPath: clean,
        robots: EDGE_NOINDEX_NOFOLLOW_ROBOTS,
      });
    }

    if (section === "bio") {
      const bioSub = (segs[3] || "").toLowerCase();
      if (bioSub === "bag") {
        return buildMeta({
          title: `Bag — ${displaySlug} Link in Bio | GALX`,
          description: `Review your selected items and complete express checkout at ${displaySlug} on GALX.`,
          canonicalPath: clean,
          robots: EDGE_NOINDEX_NOFOLLOW_ROBOTS,
        });
      }
      if (bioSub === "item" && segs[4]) {
        const itemLabel = formatSlugLabel(safeDecode(segs[4]));
        return buildMeta({
          title: `${itemLabel} — ${displaySlug} | GALX`,
          description: `Shop ${itemLabel} directly from ${displaySlug}'s Link-in-Bio express store on GALX.`,
          canonicalPath: clean,
          ogType: "product",
          ogImageAlt: `${itemLabel} — ${displaySlug}`,
        });
      }
      if (bioSub === "drop") {
        const rawTitle = search ? new URLSearchParams(search).get("title")?.trim() || "" : "";
        const dropTitle = rawTitle.replace(/[\u0000-\u001F\u007F]/g, " ").trim().slice(0, 80);
        return buildMeta({
          title: `${dropTitle || "Featured Drop"} — ${displaySlug} | GALX`,
          description: `Curated direct-to-cart drop bundle from ${displaySlug} on GALX.`,
          canonicalPath: clean,
          ogImageAlt: `${dropTitle || "Featured Drop"} — ${displaySlug}`,
        });
      }
      if (bioSub === "share") {
        return buildMeta({
          title: `Share & QR Pass — ${displaySlug} | GALX`,
          description: `Scan QR, tap NFC, or save contact info for ${displaySlug} on GALX.`,
          canonicalPath: clean,
          ogImageAlt: `${displaySlug} QR & NFC Pass`,
        });
      }
    }

    const isProductDetail = section === "products" && Boolean(segs[3]);
    let sectionTitle: string | undefined;
    let sectionDesc: string | undefined;
    switch (section) {
      case "products":
        sectionTitle = `Products — ${displaySlug} | GALX`;
        sectionDesc = `Browse products from ${displaySlug} on GALX.`;
        break;
      case "collections":
        sectionTitle = `Collections — ${displaySlug} | GALX`;
        sectionDesc = `Explore collections from ${displaySlug} on GALX.`;
        break;
      case "ebooks":
        sectionTitle = `eBooks — ${displaySlug} | GALX`;
        sectionDesc = `Read and purchase digital eBooks from ${displaySlug} on GALX.`;
        break;
      case "media":
        sectionTitle = `Audio & Video — ${displaySlug} | GALX`;
        sectionDesc = `Stream and purchase audio and video releases from ${displaySlug} on GALX.`;
        break;
      case "apps":
        sectionTitle = `Storefront Apps — ${displaySlug} | GALX`;
        sectionDesc = `Launch interactive storefront apps from ${displaySlug} on GALX.`;
        break;
      case "bio":
        sectionTitle = `${displaySlug} — Link in Bio | GALX`;
        sectionDesc = `Links, highlights, and storefront shortcuts for ${displaySlug} on GALX.`;
        break;
      case "pages":
        sectionTitle = `${segs[3] ? formatSlugLabel(segs[3]) : "Info"} — ${displaySlug} | GALX`;
        sectionDesc = `Store policies, support, and details for ${displaySlug} on GALX.`;
        break;
      default:
        break;
    }

    return buildMeta({
      title: sectionTitle ?? `${displaySlug} — GALX Storefront`,
      description:
        sectionDesc ??
        `Shop physical goods, digital releases, and memberships directly from ${displaySlug} on GALX.`,
      canonicalPath: clean,
      ogType: isProductDetail ? "product" : "website",
      ogImageAlt: `${displaySlug} — GALX Storefront`,
    });
  }

  if (
    clean === "/console" ||
    clean.startsWith("/console/") ||
    clean === "/onboarding" ||
    clean.startsWith("/onboarding/") ||
    clean === "/create" ||
    clean === "/galx/admin" ||
    clean.startsWith("/galx/admin/") ||
    clean === "/auth" ||
    clean.startsWith("/auth/") ||
    clean === "/portal" ||
    clean.startsWith("/v1/")
  ) {
    return buildMeta({
      title: clean.startsWith("/galx/admin")
        ? "Platform Admin — GALX"
        : "Merchant Console — GALX",
      description: EDGE_DEFAULT_DESC,
      canonicalPath: clean,
      robots: EDGE_NOINDEX_NOFOLLOW_ROBOTS,
    });
  }

  return buildMeta({
    title: "Page Not Found — GALX",
    description: "The requested page could not be found on GALX.",
    canonicalPath: clean,
    robots: EDGE_NOINDEX_NOFOLLOW_ROBOTS,
    statusCode: isGoneLegacyPath(clean) ? 410 : 404,
  });
}

interface CfElement {
  setAttribute(name: string, value: string): void;
  setInnerContent(content: string, options?: { html?: boolean }): void;
  remove(): void;
}

interface CfHtmlRewriter {
  on(selector: string, handler: { element(el: CfElement): void }): CfHtmlRewriter;
  transform(response: Response): Response;
}

declare const HTMLRewriter: {
  new (): CfHtmlRewriter;
};

interface PagesMiddlewareContext {
  request: Request;
  next: () => Promise<Response>;
}

export async function onRequest(context: PagesMiddlewareContext): Promise<Response> {
  const redirectTarget = resolveCanonicalRedirect(context.request.url);
  if (redirectTarget) {
    return Response.redirect(redirectTarget, 301);
  }

  const reqUrl = new URL(context.request.url);
  if (
    reqUrl.pathname.startsWith("/v1/") ||
    reqUrl.pathname === "/healthz" ||
    reqUrl.pathname === "/readyz"
  ) {
    return context.next();
  }

  const method = context.request.method.toUpperCase();
  if ((method === "GET" || method === "HEAD") && prefersMarkdownResponse(context.request)) {
    const meta = resolveEdgeRouteMeta(reqUrl.pathname, reqUrl.search);
    if (!meta.statusCode || meta.statusCode < 400) {
      const mdHeaders = new Headers({
        "content-type": "text/markdown; charset=utf-8",
        "cache-control": "public, max-age=600",
        vary: "Accept",
        link: buildGeoDiscoveryLinkHeader(meta.canonicalUrl),
        "x-content-source": "galx-edge-geo",
      });
      if (meta.robots !== EDGE_INDEX_ROBOTS) {
        mdHeaders.set("x-robots-tag", meta.robots);
      }
      return new Response(method === "HEAD" ? null : buildEdgeMarkdownBody(meta), {
        status: 200,
        headers: mdHeaders,
      });
    }
  }

  const response = await context.next();

  if (method !== "GET" && method !== "HEAD") {
    return response;
  }

  const contentType = response.headers.get("content-type") || "";
  if (!contentType.toLowerCase().includes("text/html")) {
    return response;
  }

  if (typeof HTMLRewriter === "undefined") {
    return response;
  }

  const meta = resolveEdgeRouteMeta(reqUrl.pathname, reqUrl.search);
  const edgeJsonLd = buildEdgeJsonLd(reqUrl.pathname, meta);

  let rewriter = new HTMLRewriter()
    .on("title", {
      element(el) {
        el.setInnerContent(meta.title);
      },
    })
    .on('meta[name="description"]', {
      element(el) {
        el.setAttribute("content", meta.description);
      },
    })
    .on('meta[name="robots"]', {
      element(el) {
        el.setAttribute("content", meta.robots);
      },
    })
    .on('link[rel="canonical"]', {
      element(el) {
        el.setAttribute("href", meta.canonicalUrl);
      },
    })
    .on('link[rel="alternate"][hreflang]', {
      element(el) {
        el.setAttribute("href", meta.canonicalUrl);
      },
    })
    .on('meta[property="og:type"]', {
      element(el) {
        el.setAttribute("content", meta.ogType);
      },
    })
    .on('meta[property="og:title"]', {
      element(el) {
        el.setAttribute("content", meta.title);
      },
    })
    .on('meta[property="og:description"]', {
      element(el) {
        el.setAttribute("content", meta.description);
      },
    })
    .on('meta[property="og:url"]', {
      element(el) {
        el.setAttribute("content", meta.canonicalUrl);
      },
    })
    .on('meta[property="og:image"]', {
      element(el) {
        el.setAttribute("content", meta.ogImage);
      },
    })
    .on('meta[property="og:image:secure_url"]', {
      element(el) {
        el.setAttribute("content", meta.ogImage);
      },
    })
    .on('meta[property="og:image:type"]', {
      element(el) {
        el.setAttribute("content", meta.ogImageType);
      },
    })
    .on('meta[property="og:image:alt"]', {
      element(el) {
        el.setAttribute("content", meta.ogImageAlt);
      },
    })
    .on('meta[name="twitter:title"]', {
      element(el) {
        el.setAttribute("content", meta.title);
      },
    })
    .on('meta[name="twitter:description"]', {
      element(el) {
        el.setAttribute("content", meta.description);
      },
    })
    .on('meta[name="twitter:image"]', {
      element(el) {
        el.setAttribute("content", meta.ogImage);
      },
    })
    .on('meta[name="twitter:image:alt"]', {
      element(el) {
        el.setAttribute("content", meta.ogImageAlt);
      },
    })
    .on("noscript main h1", {
      element(el) {
        el.setInnerContent(meta.title);
      },
    })
    .on("noscript main p", {
      element(el) {
        el.setInnerContent(meta.description);
      },
    });

  if (edgeJsonLd === "remove") {
    rewriter = rewriter.on("script#galx-primary-jsonld", {
      element(el) {
        el.remove();
      },
    });
  } else if (edgeJsonLd !== null) {
    const serialized = JSON.stringify(edgeJsonLd).replace(/</g, "\\u003c");
    rewriter = rewriter.on("script#galx-primary-jsonld", {
      element(el) {
        el.setInnerContent(serialized, { html: true });
      },
    });
  }

  const transformed = rewriter.transform(response);
  const headers = new Headers(transformed.headers);

  if (meta.statusCode && meta.statusCode >= 400) {
    headers.set("x-robots-tag", meta.robots);
    headers.set("cache-control", "no-store");
    return new Response(transformed.body, {
      status: meta.statusCode,
      headers,
    });
  }

  headers.set("link", buildGeoDiscoveryLinkHeader(meta.canonicalUrl));
  headers.append("vary", "Accept");
  if (meta.robots !== EDGE_INDEX_ROBOTS) {
    headers.set("x-robots-tag", meta.robots);
  }
  return new Response(transformed.body, {
    status: transformed.status,
    statusText: transformed.statusText,
    headers,
  });
}
