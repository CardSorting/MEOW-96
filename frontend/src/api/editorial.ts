// [LAYER: UI]
import { apiFetch } from "./http.ts";
import {
  FALLBACK_EDITORIAL_ARTICLES,
  getFallbackEditorialArticle,
  listFallbackEditorialArticles,
} from "../data/editorialFallback.ts";

type EditorialKind = "blog" | "alternative";
export type EditorialPillar = "inference" | "commerce" | "publishing";

interface EditorialTocEntry {
  id: string;
  text: string;
  level: number;
}

interface EditorialFaqItem {
  question: string;
  answer: string;
}

interface EditorialComparisonRow {
  capability: string;
  galx: string;
  competitor: string;
  category?: string;
}

export interface EditorialSummary {
  slug: string;
  title: string;
  subtitle: string;
  kind: EditorialKind;
  pillar: EditorialPillar;
  competitor?: string;
  competitor_name?: string;
  canonical_path: string;
  meta_description: string;
  author: string;
  published_at: string;
  updated_at: string;
  category: string;
  tags: string[];
  verdict_tldr: string;
  cta_label: string;
  cta_href: string;
  reading_time_minutes: number;
  word_count?: number;
}

export interface EditorialArticle extends EditorialSummary {
  html: string;
  toc: EditorialTocEntry[];
  faqs: EditorialFaqItem[];
  comparison_rows?: EditorialComparisonRow[];
  when_to_choose_competitor?: string[];
  when_to_choose_galx?: string[];
  migration_steps?: Array<{ step: string; title: string; detail: string }>;
  related_alternatives: EditorialSummary[];
  related_posts: EditorialSummary[];
  json_ld?: Record<string, unknown>;
}

interface EditorialFacets {
  categories: string[];
  competitors: Array<{ slug: string; name: string }>;
  pillars: EditorialPillar[];
  tags: string[];
}

interface EditorialListResponse {
  items: EditorialSummary[];
  total: number;
  facets: EditorialFacets;
  source: "api" | "fallback";
}

interface EditorialDetailResponse {
  item: EditorialArticle;
  source: "api" | "fallback";
}

export interface EditorialListParams {
  kind?: EditorialKind;
  pillar?: EditorialPillar;
  competitor?: string;
  category?: string;
  tag?: string;
  q?: string;
  sort?: "newest" | "reading_time";
  limit?: number;
  offset?: number;
}

interface RawApiFacets {
  categories?: string[];
  competitors?: Array<string | { slug: string; name: string }>;
  pillars?: EditorialPillar[];
  tags?: string[];
}

function normalizeFacets(raw: RawApiFacets | undefined): EditorialFacets {
  const fallback = buildFallbackFacets();
  if (!raw) return fallback;
  const nameBySlug = new Map(fallback.competitors.map((c) => [c.slug, c.name]));
  const competitors = Array.isArray(raw.competitors)
    ? raw.competitors.map((entry) =>
        typeof entry === "string"
          ? { slug: entry, name: nameBySlug.get(entry) ?? entry }
          : entry,
      )
    : fallback.competitors;
  return {
    categories: Array.isArray(raw.categories) ? raw.categories : fallback.categories,
    competitors,
    pillars: Array.isArray(raw.pillars) ? raw.pillars : fallback.pillars,
    tags: Array.isArray(raw.tags) ? raw.tags : fallback.tags,
  };
}

export async function listEditorialArticles(
  params: EditorialListParams = {},
): Promise<EditorialListResponse> {
  const qs = new URLSearchParams();
  if (params.kind) qs.set("kind", params.kind);
  if (params.pillar) qs.set("pillar", params.pillar);
  if (params.competitor) qs.set("competitor", params.competitor);
  if (params.category) qs.set("category", params.category);
  if (params.tag) qs.set("tag", params.tag);
  if (params.q?.trim()) qs.set("q", params.q.trim());
  if (params.sort) qs.set("sort", params.sort);
  if (typeof params.limit === "number") qs.set("limit", String(params.limit));
  if (typeof params.offset === "number") qs.set("offset", String(params.offset));

  const queryStr = qs.toString();
  const path = queryStr ? `/v1/cms/blog?${queryStr}` : "/v1/cms/blog";

  try {
    const res = await apiFetch<{
      items?: EditorialSummary[];
      total?: number;
      facets?: RawApiFacets;
    }>(path, { method: "GET" });
    if (res && Array.isArray(res.items) && res.items.length > 0) {
      return {
        items: res.items,
        total: typeof res.total === "number" ? res.total : res.items.length,
        facets: normalizeFacets(res.facets),
        source: "api",
      };
    }
  } catch {
    // Fall back to static editorial catalog when backend API is unavailable
  }

  const fallback = listFallbackEditorialArticles(params);
  return {
    items: fallback.items,
    total: fallback.total,
    facets: buildFallbackFacets(),
    source: "fallback",
  };
}

export async function getEditorialArticle(
  slug: string,
): Promise<EditorialDetailResponse | null> {
  const cleanSlug = slug
    .trim()
    .toLowerCase()
    .replace(/^galxai-vs-/, "")
    .replace(/^galx-vs-/, "");
  const fallback =
    getFallbackEditorialArticle(slug) ?? getFallbackEditorialArticle(cleanSlug);

  try {
    const res = await apiFetch<{ item?: EditorialArticle }>(
      `/v1/cms/blog/${encodeURIComponent(slug)}`,
      { method: "GET" },
    );
    if (res?.item) {
      return {
        item: {
          ...res.item,
          comparison_rows: res.item.comparison_rows?.length
            ? res.item.comparison_rows
            : fallback?.comparison_rows,
          when_to_choose_competitor: res.item.when_to_choose_competitor?.length
            ? res.item.when_to_choose_competitor
            : fallback?.when_to_choose_competitor,
          when_to_choose_galx: res.item.when_to_choose_galx?.length
            ? res.item.when_to_choose_galx
            : fallback?.when_to_choose_galx,
          migration_steps: res.item.migration_steps?.length
            ? res.item.migration_steps
            : fallback?.migration_steps,
        },
        source: "api",
      };
    }
  } catch {
    // Fall back to local typed catalog
  }

  if (!fallback) return null;
  return { item: fallback, source: "fallback" };
}

function buildFallbackFacets(): EditorialFacets {
  const categories = Array.from(
    new Set(FALLBACK_EDITORIAL_ARTICLES.map((a) => a.category)),
  ).sort();
  const compMap = new Map<string, string>();
  for (const a of FALLBACK_EDITORIAL_ARTICLES) {
    if (a.competitor && a.competitor_name) {
      compMap.set(a.competitor, a.competitor_name);
    }
  }
  const competitors = Array.from(compMap.entries()).map(([slug, name]) => ({
    slug,
    name,
  }));
  const tags = Array.from(
    new Set(FALLBACK_EDITORIAL_ARTICLES.flatMap((a) => a.tags)),
  ).sort();
  return {
    categories,
    competitors,
    pillars: ["inference", "commerce", "publishing"],
    tags,
  };
}
