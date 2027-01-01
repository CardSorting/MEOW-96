// [LAYER: UI]
import { EN_DISCOVER_AUTH } from "../../i18n/packs/en/discover_auth.ts";
import type { TranslationKey } from "../../i18n/types.ts";

export type DiscoverCategory =
  | "all"
  | "illustration"
  | "audio"
  | "comics"
  | "crafts"
  | "vip"
  | "microapps";

export type DiscoverTranslator = (
  key: TranslationKey,
  params?: Record<string, string | number>,
) => string;

const EN_DISCOVER_FALLBACK = EN_DISCOVER_AUTH as Record<string, string>;

export const DISCOVER_CATEGORIES: Array<{
  id: DiscoverCategory;
  label: string;
  sublabel: string;
}> = [
  { id: "all", label: "All Discover", sublabel: "Everything trending" },
  { id: "illustration", label: "Illustration & Art", sublabel: "PSDs, brushes & prints" },
  { id: "audio", label: "Audio & Synth", sublabel: "24-bit stems & packs" },
  { id: "comics", label: "Comics & Zines", sublabel: "Ebooks & serialized" },
  { id: "crafts", label: "Crafts & Goods", sublabel: "Ceramics, hardware & merch" },
  { id: "vip", label: "VIP & Editorial", sublabel: "Subscriptions & clubs" },
  { id: "microapps", label: "Micro-Apps & Tools", sublabel: "Sandboxed web apps" },
];

const CATEGORY_KEY_MAP: Record<DiscoverCategory, TranslationKey> = {
  all: "discover.cat.all",
  illustration: "discover.cat.illustration",
  audio: "discover.cat.audio",
  comics: "discover.cat.comics",
  crafts: "discover.cat.crafts",
  vip: "discover.cat.vip",
  microapps: "discover.cat.microapps",
};

export function getCategoryLabel(
  category: DiscoverCategory,
  t?: DiscoverTranslator,
): string {
  const key = CATEGORY_KEY_MAP[category] ?? "discover.cat.illustration";
  if (t) return t(key);
  return EN_DISCOVER_FALLBACK[key] ?? "Illustration & Art";
}

export function inferStoreCategoryFromText(text: string): Exclude<DiscoverCategory, "all"> {
  const lower = text.toLowerCase();
  if (/\b(audio|synth|stem|wav|music|beat|modular)\b/.test(lower)) return "audio";
  if (/\b(comic|manga|zine|ebook|book|novel|press)\b/.test(lower)) return "comics";
  if (/\b(craft|hardware|nfc|ceramic|coffee|merch|apparel|physical|titanium)\b/.test(lower)) {
    return "crafts";
  }
  if (/\b(vip|subscription|membership|club|editorial|tier|patron)\b/.test(lower)) return "vip";
  if (/\b(microapp|micro-app|shader|webgl|wasm|game|tool|sandbox)\b/.test(lower)) {
    return "microapps";
  }
  return "illustration";
}
