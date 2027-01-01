// [LAYER: UI]
export const MAX_PRODUCT_TAGS = 15;
export const MAX_STORE_TAGS = 12;
const MIN_TAG_LEN = 2;
const MAX_TAG_LEN = 32;

const RESERVED_NOISE_TAGS = new Set([
  "all",
  "general",
  "uncategorized",
  "default",
  "none",
  "null",
  "undefined",
]);

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "from",
  "this",
  "that",
  "your",
  "our",
  "new",
  "pack",
  "item",
  "product",
  "post",
  "update",
  "store",
  "shop",
  "sale",
  "into",
  "about",
  "just",
  "more",
  "very",
  "here",
  "have",
  "will",
  "been",
  "they",
  "them",
  "their",
  "what",
  "when",
  "where",
]);

/** Curated non-technical starter tag groups modeled after Shopify & Amazon merchandising. */
const CURATED_TAG_GROUPS: Array<{ label: string; tags: string[] }> = [
  {
    label: "Merchandising & Deals",
    tags: [
      "new-arrival",
      "bestseller",
      "limited-edition",
      "gift-idea",
      "bundle",
      "freebie",
      "instant-download",
      "exclusive",
    ],
  },
  {
    label: "Art & Design",
    tags: [
      "illustration",
      "procreate",
      "brushes",
      "cyberpunk",
      "minimalist",
      "wall-art",
      "stickers",
      "presets",
    ],
  },
  {
    label: "Music & Audio",
    tags: [
      "lo-fi",
      "synthwave",
      "ambient",
      "sample-pack",
      "stems",
      "vinyl",
      "soundtrack",
      "beats",
    ],
  },
  {
    label: "Comics, Zines & Books",
    tags: ["zine", "indie-comic", "manga", "artbook", "sci-fi", "fantasy", "ebook"],
  },
  {
    label: "Physical & Crafts",
    tags: ["handmade", "apparel", "ceramics", "hardware", "nfc", "signed-print", "merch"],
  },
  {
    label: "Apps & VIP",
    tags: ["micro-app", "tool", "wasm", "behind-the-scenes", "early-access", "tutorial"],
  },
];

export const ALL_CURATED_TAGS: string[] = Array.from(
  new Set(CURATED_TAG_GROUPS.flatMap((g) => g.tags)),
);

/** Normalizes a single tag into canonical lowercase kebab-case matching backend `normalize_tag`. */
export function normalizeTag(raw: string): string | null {
  const trimmed = raw.trim().replace(/^#+/, "").trim();
  if (!trimmed || /[\u0000-\u001F\u007F]/.test(trimmed)) return null;

  let out = "";
  let prevDash = false;
  for (const ch of trimmed) {
    if (/[a-zA-Z0-9]/.test(ch)) {
      out += ch.toLowerCase();
      prevDash = false;
    } else if (/[-_ /+.]/u.test(ch)) {
      if (out.length > 0 && !prevDash) {
        out += "-";
        prevDash = true;
      }
    }
  }

  const cleaned = out.replace(/^-+|-+$/g, "");
  if (cleaned.length < MIN_TAG_LEN || cleaned.length > MAX_TAG_LEN) return null;
  if (RESERVED_NOISE_TAGS.has(cleaned)) return null;
  return cleaned;
}

/** Normalizes, deduplicates (preserving order), and caps an array of raw tags. */
export function normalizeTags(raw: string[], maxCount = MAX_PRODUCT_TAGS): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (out.length >= maxCount) break;
    const clean = normalizeTag(item);
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

/** Splits comma/newline-separated pasted input into normalized tags. */
export function parseTagInputString(raw: string, maxCount = MAX_PRODUCT_TAGS): string[] {
  return normalizeTags(raw.split(/[,;\n]+/), maxCount);
}

/**
 * Extracts practical, non-technical tag suggestions from a title, summary/body, and category.
 * Prioritizes explicit #hashtags, then curated vocabulary matches, then strong keywords.
 */
export function suggestTagsFromText(
  text: string,
  category?: string,
  existingTags: string[] = [],
  limit = 6,
): string[] {
  const existingSet = new Set(existingTags.map((t) => t.toLowerCase()));
  const suggestions: string[] = [];
  const push = (candidate: string) => {
    if (suggestions.length >= limit) return;
    const norm = normalizeTag(candidate);
    if (norm && !existingSet.has(norm) && !suggestions.includes(norm)) {
      suggestions.push(norm);
    }
  };

  // 1. Explicit #hashtags in text
  const hashMatches = text.match(/#([a-zA-Z0-9_-]{2,32})/g) ?? [];
  for (const h of hashMatches) push(h);

  // 2. Category hint
  if (category) push(category);

  // 3. Curated tag matches appearing in text
  const lower = text.toLowerCase();
  for (const curated of ALL_CURATED_TAGS) {
    const spaced = curated.replaceAll("-", " ");
    if (lower.includes(curated) || lower.includes(spaced)) {
      push(curated);
    }
  }

  // 4. Meaningful single-word keywords (4+ chars)
  const words = lower.match(/[a-z][a-z0-9-]{3,20}/g) ?? [];
  for (const w of words) {
    if (!STOP_WORDS.has(w)) push(w);
  }

  return suggestions;
}

/** Computes shared-tag similarity score between two tag arrays for "Similar Items" shelves. */
export function computeTagOverlapScore(a: string[], b: string[]): { score: number; shared: string[] } {
  const setA = new Set(a.map((t) => t.toLowerCase()));
  const shared: string[] = [];
  for (const t of b) {
    const lower = t.toLowerCase();
    if (setA.has(lower) && !shared.includes(lower)) {
      shared.push(lower);
    }
  }
  const union = new Set([...setA, ...b.map((t) => t.toLowerCase())]).size || 1;
  return {
    score: (shared.length / union) * 55 + shared.length * 12,
    shared,
  };
}
