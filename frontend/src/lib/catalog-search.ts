// [LAYER: UI]
import { toCollectionSlug } from "@/lib/routes";
import type { CmsProductRecord } from "@/types/galx";

// Reusable module-level typed-array DP scratch rows (max word length 28 -> 32 slots):
// eliminates all per-keystroke array allocations inside Damerau-Levenshtein fuzzy search.
let edPrev2 = new Uint16Array(32);
let edPrev = new Uint16Array(32);
let edCurr = new Uint16Array(32);

function boundedEditDistance(a: string, b: string, maxDist: number): number | null {
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > maxDist || la > 28 || lb > 28) {
    return null;
  }
  for (let j = 0; j <= lb; j += 1) {
    edPrev2[j] = 0;
    edPrev[j] = j;
  }
  for (let i = 0; i < la; i += 1) {
    const ai = a.charCodeAt(i);
    edCurr[0] = i + 1;
    let rowMin = i + 1;
    for (let j = 0; j < lb; j += 1) {
      const bj = b.charCodeAt(j);
      const cost = ai === bj ? 0 : 1;
      let val = edPrev[j + 1] + 1;
      const ins = edCurr[j] + 1;
      if (ins < val) val = ins;
      const sub = edPrev[j] + cost;
      if (sub < val) val = sub;
      if (i > 0 && j > 0 && ai === b.charCodeAt(j - 1) && a.charCodeAt(i - 1) === bj) {
        const trans = edPrev2[j - 1] + 1;
        if (trans < val) val = trans;
      }
      edCurr[j + 1] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return null;
    const tmp = edPrev2;
    edPrev2 = edPrev;
    edPrev = edCurr;
    edCurr = tmp;
  }
  const dist = edPrev[lb];
  return dist <= maxDist ? dist : null;
}

interface IndexedProductFields {
  readonly categorySlug: string;
  readonly skuLower: string;
  readonly titleLower: string;
  readonly slugLower: string;
  readonly catLower: string;
  readonly descLower: string;
  readonly tagsLower: readonly string[];
  words: readonly string[] | null;
}

// WeakMap automatically releases indexed metadata whenever catalog product records are GC'd.
const indexedProductCache = new WeakMap<CmsProductRecord, IndexedProductFields>();

function getIndexedProduct(product: CmsProductRecord): IndexedProductFields {
  let cached = indexedProductCache.get(product);
  if (cached) return cached;
  const tagsLower = (product.tags ?? []).map((t) => t.toLowerCase());
  cached = {
    categorySlug: toCollectionSlug(product.category),
    skuLower: (product.sku ?? "").toLowerCase(),
    titleLower: product.title.toLowerCase(),
    slugLower: (product.slug ?? "").toLowerCase(),
    catLower: (product.category ?? "").toLowerCase(),
    descLower: `${product.summary ?? ""} ${product.description ?? ""}`.toLowerCase(),
    tagsLower,
    words: null,
  };
  indexedProductCache.set(product, cached);
  return cached;
}

export function scoreProductQuery(
  product: CmsProductRecord,
  rawQuery: string,
  categorySlugScope?: string,
): number | null {
  const idx = getIndexedProduct(product);
  if (categorySlugScope) {
    const scopeSlug = toCollectionSlug(categorySlugScope);
    if (scopeSlug && idx.categorySlug !== scopeSlug) {
      return null;
    }
  }
  const q = rawQuery.trim().toLowerCase();
  if (!q) return 0;

  const tokens = q.split(/\s+/).filter(Boolean);
  const { skuLower, titleLower, slugLower, catLower, descLower, tagsLower } = idx;

  let score = 0;
  if (skuLower === q) score += 240;
  else if (skuLower.startsWith(q)) score += 140;

  if (titleLower === q || slugLower === q) score += 180;
  else if (titleLower.startsWith(q)) score += 110;
  else if (titleLower.includes(q)) score += 70;

  for (const tok of tokens) {
    const norm = tok.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    let matched = false;
    if (skuLower.includes(tok) || (norm && skuLower.includes(norm))) {
      score += 65;
      matched = true;
    }
    if (titleLower.includes(tok)) {
      score += 50;
      matched = true;
    }
    if (slugLower.includes(tok) || (norm && slugLower.includes(norm))) {
      score += 40;
      matched = true;
    }
    if (tagsLower.some((t) => t === tok || t.includes(tok) || (norm && t.includes(norm)))) {
      score += 35;
      matched = true;
    }
    if (catLower.includes(tok)) {
      score += 20;
      matched = true;
    }
    if (descLower.includes(tok)) {
      score += 15;
      matched = true;
    }
    if (!matched && tok.length >= 4) {
      if (!idx.words) {
        idx.words = `${titleLower} ${skuLower} ${catLower} ${tagsLower.join(" ")}`
          .split(/[^a-z0-9]+/)
          .filter((w) => w.length >= 3);
      }
      const cleanTok = tok.replace(/[^a-z0-9]/g, "");
      const maxDist = cleanTok.length >= 7 ? 2 : 1;
      let best: number | null = null;
      for (const w of idx.words) {
        const d = boundedEditDistance(cleanTok, w, maxDist);
        if (d !== null && (best === null || d < best)) {
          best = d;
        }
      }
      if (best !== null) {
        score += best <= 1 ? 24 : 12;
        matched = true;
      }
    }
    if (!matched) return null;
  }
  return Math.max(score, 1);
}
