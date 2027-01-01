// [LAYER: UI]
import type {
  EditorialArticle,
  EditorialListParams,
  EditorialSummary,
} from "../api/editorial.ts";
import { RAW_AEO_GUIDES } from "./editorialFallbackAeoGuides.ts";
import { RAW_BLOG_ARTICLES } from "./editorialFallbackBlog.ts";
import { RAW_COMMERCE_ALTERNATIVES } from "./editorialFallbackCommerce.ts";
import { RAW_DEEP_GUIDES } from "./editorialFallbackDeepGuides.ts";
import { RAW_EXPANSION_ALTERNATIVES } from "./editorialFallbackExpansion.ts";
import {
  RAW_INFERENCE_ALTERNATIVES,
  type RawEditorialArticle,
} from "./editorialFallbackInference.ts";

function toSummary(article: RawEditorialArticle): EditorialSummary {
  return {
    slug: article.slug,
    title: article.title,
    subtitle: article.subtitle,
    kind: article.kind,
    pillar: article.pillar,
    competitor: article.competitor,
    competitor_name: article.competitor_name,
    canonical_path: article.canonical_path,
    meta_description: article.meta_description,
    author: article.author,
    published_at: article.published_at,
    updated_at: article.updated_at,
    category: article.category,
    tags: article.tags,
    verdict_tldr: article.verdict_tldr,
    cta_label: article.cta_label,
    cta_href: article.cta_href,
    reading_time_minutes: article.reading_time_minutes,
  };
}

const RAW_ARTICLES: RawEditorialArticle[] = [
  ...RAW_INFERENCE_ALTERNATIVES,
  ...RAW_COMMERCE_ALTERNATIVES,
  ...RAW_EXPANSION_ALTERNATIVES,
  ...RAW_BLOG_ARTICLES,
  ...RAW_DEEP_GUIDES,
  ...RAW_AEO_GUIDES,
];

const ALL_SUMMARIES = RAW_ARTICLES.map(toSummary);

export const FALLBACK_EDITORIAL_ARTICLES: EditorialArticle[] = RAW_ARTICLES.map((item) => {
  const related_alternatives = ALL_SUMMARIES.filter(
    (s) =>
      s.kind === "alternative" &&
      s.slug !== item.slug &&
      (s.pillar === item.pillar || s.competitor === item.competitor),
  ).slice(0, 4);

  const related_posts = ALL_SUMMARIES.filter(
    (s) =>
      s.kind === "blog" &&
      s.slug !== item.slug &&
      (s.pillar === item.pillar || s.competitor === item.competitor),
  ).slice(0, 3);

  return {
    ...item,
    related_alternatives,
    related_posts,
  };
});

export function listFallbackEditorialArticles(params: EditorialListParams = {}): {
  items: EditorialSummary[];
  total: number;
} {
  let filtered = ALL_SUMMARIES;
  if (params.kind) {
    filtered = filtered.filter((a) => a.kind === params.kind);
  }
  if (params.pillar) {
    filtered = filtered.filter((a) => a.pillar === params.pillar);
  }
  if (params.competitor) {
    const comp = params.competitor.toLowerCase();
    filtered = filtered.filter((a) => a.competitor?.toLowerCase() === comp);
  }
  if (params.category) {
    const cat = params.category.toLowerCase();
    filtered = filtered.filter((a) => a.category.toLowerCase() === cat);
  }
  if (params.tag) {
    const tag = params.tag.toLowerCase();
    filtered = filtered.filter((a) => a.tags.some((t) => t.toLowerCase() === tag));
  }
  if (params.q?.trim()) {
    const q = params.q.trim().toLowerCase();
    filtered = filtered.filter((a) => {
      const hay = `${a.title} ${a.subtitle} ${a.competitor_name ?? ""} ${a.category} ${a.tags.join(" ")}`.toLowerCase();
      return hay.includes(q);
    });
  }
  const total = filtered.length;
  const offset = params.offset ?? 0;
  const limit = params.limit ?? 50;
  return {
    items: filtered.slice(offset, offset + limit),
    total,
  };
}

export function getFallbackEditorialArticle(slug: string): EditorialArticle | null {
  const clean = slug.trim().toLowerCase();
  return (
    FALLBACK_EDITORIAL_ARTICLES.find((a) => a.slug.toLowerCase() === clean) ??
    FALLBACK_EDITORIAL_ARTICLES.find((a) => a.competitor?.toLowerCase() === clean) ??
    null
  );
}
