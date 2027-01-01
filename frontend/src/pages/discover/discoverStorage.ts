// [LAYER: UI]
import { StateCell } from "../../lib/bounded-cache.ts";

const SAVED_KEY = "galx:discover:saved";
const RECENT_KEY = "galx:discover:recent";
const FOLLOW_KEY = "galx:discover:following";
const PINNED_INTERESTS_KEY = "galx:discover:pinned-interests";
const TAG_AFFINITY_KEY = "galx:discover:tag-affinity";

const tagAffinityMemo = new StateCell<{
  readonly raw: string;
  readonly parsed: Record<string, number>;
}>();

export function resetTagAffinityCache(): void {
  tagAffinityMemo.clear();
}

function readBoolMap(key: string): Record<string, boolean> {
  if (typeof window === "undefined" || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    if (!parsed || typeof parsed !== "object") return {};
    return parsed as Record<string, boolean>;
  } catch {
    return {};
  }
}

export function loadFollowedStores(): Record<string, boolean> {
  return readBoolMap(FOLLOW_KEY);
}

export function loadPinnedInterests(): string[] {
  const map = readBoolMap(PINNED_INTERESTS_KEY);
  return Object.keys(map).filter((k) => map[k]);
}

export function loadTagAffinity(): Record<string, number> {
  if (typeof window === "undefined" || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(TAG_AFFINITY_KEY);
    if (!raw) {
      tagAffinityMemo.clear();
      return {};
    }
    const memo = tagAffinityMemo.get();
    if (memo && memo.raw === raw) return { ...memo.parsed };
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    const record = parsed as Record<string, number>;
    tagAffinityMemo.set({ raw, parsed: record });
    return { ...record };
  } catch {
    return {};
  }
}

export function recordTagAffinity(tags: string[], weight = 1): void {
  if (typeof window === "undefined" || !window.localStorage || tags.length === 0) return;
  try {
    const current = loadTagAffinity();
    for (const raw of tags) {
      const clean = raw.trim().replace(/^#+/, "").toLowerCase();
      if (!clean || clean.length < 2) continue;
      current[clean] = Math.min(50, (current[clean] ?? 0) + weight);
    }
    const entries = Object.entries(current)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 30);
    const pruned = Object.fromEntries(entries);
    const serialized = JSON.stringify(pruned);
    tagAffinityMemo.set({ raw: serialized, parsed: pruned });
    window.localStorage.setItem(TAG_AFFINITY_KEY, serialized);
  } catch {
    // Ignore storage quota errors.
  }
}

export function getCombinedViewerInterestTags(
  pinnedInterests: string[],
  extraTags: string[] = [],
  limit = 16,
): string[] {
  const affinity = Object.entries(loadTagAffinity())
    .sort((a, b) => b[1] - a[1])
    .map(([t]) => t);
  const out: string[] = [];
  for (const tag of [...pinnedInterests, ...extraTags, ...affinity]) {
    const clean = tag.trim().replace(/^#+/, "").toLowerCase();
    if (clean && !out.includes(clean)) {
      out.push(clean);
      if (out.length >= limit) break;
    }
  }
  return out;
}

export interface RecentDiscoverItem {
  kind: "product" | "store" | "app";
  id: string;
  title: string;
  subtitle: string;
  coverImage: string;
  to: string;
}

export function loadSavedIds(): Record<string, boolean> {
  if (typeof window === "undefined" || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(SAVED_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    if (!parsed || typeof parsed !== "object") return {};
    return parsed as Record<string, boolean>;
  } catch {
    return {};
  }
}

export function toggleSavedId(id: string): Record<string, boolean> {
  const current = loadSavedIds();
  const next = { ...current };
  if (next[id]) {
    delete next[id];
  } else {
    next[id] = true;
  }
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.setItem(SAVED_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }
  return next;
}

export function loadRecentlyViewed(): RecentDiscoverItem[] {
  if (typeof window === "undefined" || !window.sessionStorage) return [];
  try {
    const raw = window.sessionStorage.getItem(RECENT_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    return Array.isArray(parsed) ? (parsed as RecentDiscoverItem[]).slice(0, 6) : [];
  } catch {
    return [];
  }
}

export function recordRecentlyViewed(item: RecentDiscoverItem): RecentDiscoverItem[] {
  const existing = loadRecentlyViewed().filter(
    (entry) => !(entry.kind === item.kind && entry.id === item.id),
  );
  const next = [item, ...existing].slice(0, 6);
  if (typeof window !== "undefined" && window.sessionStorage) {
    try {
      window.sessionStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }
  return next;
}

export function computeRatingHistogram(rating: number): Array<{ stars: number; pct: number }> {
  const five = rating >= 4.9 ? 86 : rating >= 4.8 ? 78 : 70;
  const four = rating >= 4.9 ? 10 : rating >= 4.8 ? 15 : 19;
  const three = 3;
  const two = 1;
  const one = Math.max(0, 100 - five - four - three - two);
  return [
    { stars: 5, pct: five },
    { stars: 4, pct: four },
    { stars: 3, pct: three },
    { stars: 2, pct: two },
    { stars: 1, pct: one },
  ];
}
