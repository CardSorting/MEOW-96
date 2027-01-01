// [LAYER: UI]
import { ROUTES } from "@/lib/routes";

export interface PaletteItem {
  id: string;
  routePath?: string;
  title: string;
  subtitle: string;
  section: string;
  keywords: string;
  shortcut?: string[];
  onSelect: () => void;
  kind: "route" | "storefront" | "action" | "store";
}

export type PaletteScope = "all" | "route" | "store" | "action";

export const SCOPE_OPTIONS: Array<{ id: PaletteScope; label: string }> = [
  { id: "all", label: "All" },
  { id: "route", label: "Pages" },
  { id: "store", label: "Stores" },
  { id: "action", label: "Actions" },
];

export const CONSOLE_SHORTCUT_BY_ROUTE: Record<string, string[]> = {
  [ROUTES.consoleOverview]: ["G", "O"],
  [ROUTES.consoleAnalytics]: ["G", "A"],
  [ROUTES.consoleProducts]: ["G", "P"],
  [ROUTES.consoleCollections]: ["G", "C"],
  [ROUTES.consoleOrders]: ["G", "D"],
  [ROUTES.consoleCustomers]: ["G", "U"],
  [ROUTES.consoleLinks]: ["G", "L"],
  [ROUTES.consoleMessages]: ["G", "M"],
  [ROUTES.consoleStorefront]: ["G", "S"],
  [ROUTES.consoleBilling]: ["G", "B"],
  [ROUTES.consoleSettings]: ["G", ","],
};

const RECENT_STORAGE_KEY = "galx:recent-routes";

export function readRecentPaths(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.sessionStorage.getItem(RECENT_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === "string").slice(0, 4)
      : [];
  } catch {
    return [];
  }
}

export function recordRecentPath(path: string): void {
  if (typeof window === "undefined") return;
  try {
    const existing = readRecentPaths().filter((p) => p !== path);
    window.sessionStorage.setItem(
      RECENT_STORAGE_KEY,
      JSON.stringify([path, ...existing].slice(0, 4)),
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function filterAndRankPaletteItems(
  scopedItems: PaletteItem[],
  query: string,
  filteredRecent: string[],
): PaletteItem[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    const recentRank = new Map(filteredRecent.map((p, idx) => [p, idx]));
    const recents = scopedItems
      .filter((item) => {
        if (item.kind !== "route") return false;
        const resolved = item.routePath ?? item.id.replace(/^(console|admin)-/, "");
        return recentRank.has(resolved);
      })
      .sort(
        (a, b) =>
          (recentRank.get(a.routePath ?? a.id.replace(/^(console|admin)-/, "")) ?? 999) -
          (recentRank.get(b.routePath ?? b.id.replace(/^(console|admin)-/, "")) ?? 999),
      )
      .map((item) => ({ ...item, section: "Recent" }));
    const actions = scopedItems.filter((item) => item.kind === "action");
    const storeSwitches = scopedItems.filter((item) => item.kind === "store");
    const rest = scopedItems
      .filter(
        (item) =>
          item.kind !== "action" &&
          item.kind !== "store" &&
          !recents.some((r) => r.id === item.id),
      )
      .slice(0, 12);
    return [...recents, ...storeSwitches.slice(0, 4), ...actions, ...rest];
  }
  const parts = q.split(/\s+/);
  const scored: Array<{ item: PaletteItem; score: number }> = [];
  for (const item of scopedItems) {
    const titleLower = item.title.toLowerCase();
    const subLower = item.subtitle.toLowerCase();
    const hay = `${titleLower} ${subLower} ${item.keywords.toLowerCase()}`;
    if (!parts.every((part) => hay.includes(part))) continue;
    let score = 1;
    if (titleLower === q) score += 100;
    else if (titleLower.startsWith(q)) score += 60;
    else if (titleLower.includes(q)) score += 30;
    else if (parts.every((p) => titleLower.includes(p))) score += 20;
    if (subLower.includes(q)) score += 10;
    scored.push({ item, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.map((entry) => entry.item);
}
