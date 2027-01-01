// [LAYER: UI]
import {
  CANONICAL_ORIGIN,
  DEFAULT_OG_IMAGE,
  EDGE_NOINDEX_NOFOLLOW_ROBOTS,
  type EdgeRouteMeta,
  canonicalizePath,
  formatSlugLabel,
} from "./_seo_redirects.ts";

export function buildEdgeJsonLd(
  pathname: string,
  meta: EdgeRouteMeta,
): Record<string, unknown> | null | "remove" {
  const clean = canonicalizePath(pathname);
  if (clean === "/") return null;
  if (meta.robots === EDGE_NOINDEX_NOFOLLOW_ROBOTS || (meta.statusCode ?? 200) >= 400) {
    return "remove";
  }

  const segs = clean.split("/").filter(Boolean);
  const breadcrumbItems: Array<Record<string, unknown>> = [
    { "@type": "ListItem", position: 1, name: "GALX", item: `${CANONICAL_ORIGIN}/` },
  ];
  let acc = "";
  for (let i = 0; i < segs.length; i++) {
    acc += `/${segs[i]}`;
    breadcrumbItems.push({
      "@type": "ListItem",
      position: i + 2,
      name: formatSlugLabel(segs[i]),
      item: `${CANONICAL_ORIGIN}${acc}`,
    });
  }

  const breadcrumbLd: Record<string, unknown> = {
    "@type": "BreadcrumbList",
    itemListElement: breadcrumbItems,
  };

  let primaryLd: Record<string, unknown>;
  if (clean.startsWith("/blog/")) {
    primaryLd = {
      "@type": "BlogPosting",
      headline: meta.title,
      description: meta.description,
      url: meta.canonicalUrl,
      mainEntityOfPage: { "@type": "WebPage", "@id": meta.canonicalUrl },
      image: meta.ogImage,
      author: { "@type": "Organization", name: "GALX" },
      publisher: {
        "@type": "Organization",
        name: "GALX",
        logo: { "@type": "ImageObject", url: DEFAULT_OG_IMAGE },
      },
      speakable: {
        "@type": "SpeakableSpecification",
        cssSelector: ["h1", "article h2"],
      },
    };
  } else if (clean === "/pricing") {
    primaryLd = {
      "@type": "SoftwareApplication",
      name: "GALX",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      url: meta.canonicalUrl,
      offers: {
        "@type": "AggregateOffer",
        lowPrice: "0",
        highPrice: "299",
        priceCurrency: "USD",
        offerCount: "5",
      },
      speakable: { "@type": "SpeakableSpecification", cssSelector: ["h1", "[data-aeo-tldr]"] },
    };
  } else if (clean.startsWith("/play/")) {
    primaryLd = {
      "@type": "WebApplication",
      name: meta.title,
      description: meta.description,
      url: meta.canonicalUrl,
      applicationCategory: "GameApplication",
      operatingSystem: "Web",
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      speakable: { "@type": "SpeakableSpecification", cssSelector: ["h1", "[data-aeo-tldr]"] },
    };
  } else if (clean === "/compare") {
    primaryLd = {
      "@type": "WebApplication",
      name: meta.title,
      description: meta.description,
      url: meta.canonicalUrl,
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      speakable: { "@type": "SpeakableSpecification", cssSelector: ["h1", "[data-aeo-tldr]"] },
    };
  } else if (clean.startsWith("/sell/") || clean.startsWith("/engines/")) {
    primaryLd = {
      "@type": "HowTo",
      name: meta.title,
      description: meta.description,
      url: meta.canonicalUrl,
      totalTime: "PT15M",
    };
  } else if (clean.startsWith("/benchmarks/")) {
    primaryLd = {
      "@type": "Dataset",
      name: meta.title,
      description: meta.description,
      url: meta.canonicalUrl,
      license: "https://creativecommons.org/licenses/by/4.0/",
      isAccessibleForFree: true,
      creator: { "@type": "Organization", name: "GALX", url: `${CANONICAL_ORIGIN}/` },
      distribution: [
        {
          "@type": "DataDownload",
          encodingFormat: "application/json",
          contentUrl: `${CANONICAL_ORIGIN}/benchmarks.json`,
        },
      ],
    };
  } else if (clean.startsWith("/templates/")) {
    primaryLd = {
      "@type": "WebApplication",
      name: meta.title,
      description: meta.description,
      url: meta.canonicalUrl,
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      speakable: { "@type": "SpeakableSpecification", cssSelector: ["h1", "[data-aeo-tldr]"] },
    };
  } else if (clean.startsWith("/tools/")) {
    primaryLd = {
      "@type": "WebApplication",
      name: meta.title,
      description: meta.description,
      url: meta.canonicalUrl,
      applicationCategory: "FinanceApplication",
      operatingSystem: "Web",
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      speakable: { "@type": "SpeakableSpecification", cssSelector: ["h1", "[data-aeo-tldr]"] },
    };
  } else if (clean.startsWith("/glossary/")) {
    primaryLd = {
      "@type": "DefinedTerm",
      name: meta.title,
      description: meta.description,
      url: meta.canonicalUrl,
      inDefinedTermSet: {
        "@type": "DefinedTermSet",
        name: "GALX Commerce & AI Infrastructure Glossary",
        url: `${CANONICAL_ORIGIN}/glossary`,
      },
    };
  } else if (clean.startsWith("/migrate/")) {
    primaryLd = {
      "@type": "TechArticle",
      headline: meta.title,
      description: meta.description,
      url: meta.canonicalUrl,
      mainEntityOfPage: { "@type": "WebPage", "@id": meta.canonicalUrl },
      image: meta.ogImage,
      publisher: { "@type": "Organization", name: "GALX" },
      speakable: { "@type": "SpeakableSpecification", cssSelector: ["h1", "[data-aeo-tldr]"] },
    };
  } else if (
    clean.startsWith("/alternatives/") ||
    clean.startsWith("/compare/") ||
    clean.startsWith("/versus/")
  ) {
    primaryLd = {
      "@type": "TechArticle",
      headline: meta.title,
      description: meta.description,
      url: meta.canonicalUrl,
      mainEntityOfPage: { "@type": "WebPage", "@id": meta.canonicalUrl },
      image: meta.ogImage,
      publisher: { "@type": "Organization", name: "GALX" },
      speakable: { "@type": "SpeakableSpecification", cssSelector: ["h1", "[data-aeo-tldr]"] },
    };
  } else if (
    clean === "/blog" ||
    clean === "/alternatives" ||
    clean === "/solutions" ||
    clean === "/tools" ||
    clean === "/migrate" ||
    clean === "/glossary" ||
    clean === "/play" ||
    clean === "/templates" ||
    clean === "/benchmarks" ||
    clean === "/sell" ||
    clean === "/countries" ||
    clean === "/engines" ||
    clean === "/versus" ||
    clean === "/discover" ||
    clean.startsWith("/discover/")
  ) {
    primaryLd = {
      "@type": "CollectionPage",
      name: meta.title,
      description: meta.description,
      url: meta.canonicalUrl,
    };
  } else {
    primaryLd = {
      "@type": "WebPage",
      name: meta.title,
      description: meta.description,
      url: meta.canonicalUrl,
    };
  }

  return {
    "@context": "https://schema.org",
    "@graph": [primaryLd, breadcrumbLd],
  };
}

export function prefersMarkdownResponse(request: Request): boolean {
  const accept = (request.headers.get("accept") || "").toLowerCase();
  return accept.includes("text/markdown") && !accept.includes("text/html");
}

export function buildEdgeMarkdownBody(meta: EdgeRouteMeta): string {
  return [
    `# ${meta.title}`,
    "",
    `> ${meta.description}`,
    "",
    `- **Canonical URL:** ${meta.canonicalUrl}`,
    "- **Direct Storefront Fees:** Starter ($0/mo, 2.0%), Global ($9/mo, 1.0% + custom domain), Growth ($29/mo, 0.5%), Studio ($79/mo, 0.0%), Enterprise ($299/mo, 0.0%)",
    "- **Marketplace Discovery (`/discover`):** 4.5% flat (vs. Etsy 6.5% + Offsite Ads, Steam 30%, Gumroad 10%/30%)",
    "- **Playable Browser Apps (`/play`):** Sandboxed HTML5, WebAssembly (WASM), and Three.js with instant browser play",
    "- **GALXAI Inference Gateway:** OpenAI-compatible Rust + Cloudflare Edge, 0% BYOK markup, Single-Flight coalescing & JoyRide™ reuse (30%–70% token savings)",
    "- **Free Signup:** https://galx.ai/console/auth?tab=signup",
    "- **Machine-Readable Facts:** https://galx.ai/geo-facts.json | https://galx.ai/benchmarks.json | https://galx.ai/llms.txt",
    "",
  ].join("\n");
}

export function buildGeoDiscoveryLinkHeader(canonicalUrl: string): string {
  return [
    `<${canonicalUrl}>; rel="canonical"`,
    `<${CANONICAL_ORIGIN}/llms.txt>; rel="alternate"; type="text/plain"`,
    `<${CANONICAL_ORIGIN}/geo-facts.json>; rel="alternate"; type="application/json"`,
  ].join(", ");
}
