// [LAYER: UI]
import type { ClientSandboxBundleResponse, MicroAppRuntimeEnv } from "@/api/digital";
import { EN_DISCOVER_AUTH } from "../../i18n/packs/en/discover_auth.ts";
import type { TranslationKey } from "../../i18n/types.ts";
import type { DiscoverTranslator } from "./discoverCategories.ts";

export type MicroAppGenre =
  | "all"
  | "creative_tool"
  | "mini_game"
  | "audio_synth"
  | "shaders_3d"
  | "utility";

export type MicroAppSort =
  | "popular"
  | "new_and_popular"
  | "top_sellers"
  | "top_rated"
  | "most_recent";

export type MicroAppPriceFilter = "all" | "free" | "under_5" | "under_15" | "paid";

export interface DiscoverMicroApp {
  id: string;
  title: string;
  tagline: string;
  authorHandle: string;
  authorName: string;
  storeSlug?: string;
  requiresEntitlement?: boolean;
  genre: Exclude<MicroAppGenre, "all">;
  genreLabel: string;
  runtimeEnv: MicroAppRuntimeEnv;
  runtimeLabel: string;
  playInBrowser: boolean;
  mobileFriendly: boolean;
  priceCents: number;
  salePercent?: number;
  rating: number;
  ratingCount: number;
  runsCount: string;
  isNew?: boolean;
  coverImage: string;
  coverAlt: string;
  tags: string[];
  inputs: string[];
  sandboxBundle: ClientSandboxBundleResponse;
}

export const MICROAPP_GENRES: Array<{ id: MicroAppGenre; label: string }> = [
  { id: "all", label: "All Micro-Apps" },
  { id: "creative_tool", label: "Creative Tools" },
  { id: "mini_game", label: "Mini-Games" },
  { id: "audio_synth", label: "Audio & Synth" },
  { id: "shaders_3d", label: "3D & Shaders" },
  { id: "utility", label: "Calculators & Utils" },
];

export const MICROAPP_RUNTIMES: Array<{ id: MicroAppRuntimeEnv; label: string }> = [
  { id: "static_html", label: "HTML5 / Canvas" },
  { id: "webgpu_webgl", label: "WebGL / Shaders" },
  { id: "wasm_app", label: "WebAssembly" },
  { id: "react_spa", label: "Interactive SPA" },
];

const GENRE_KEY_MAP: Record<MicroAppGenre, TranslationKey> = {
  all: "common.all",
  creative_tool: "discover.genre.creative_tool",
  mini_game: "discover.genre.mini_game",
  audio_synth: "discover.cat.audio",
  shaders_3d: "discover.genre.shaders_3d",
  utility: "discover.genre.utility",
};

const EN_MICROAPP_FALLBACK = EN_DISCOVER_AUTH as Record<string, string>;

export function getMicroAppGenreLabel(genre: MicroAppGenre, t?: DiscoverTranslator): string {
  const key = GENRE_KEY_MAP[genre] ?? "discover.genre.creative_tool";
  if (t) return t(key);
  return EN_MICROAPP_FALLBACK[key] ?? MICROAPP_GENRES.find((g) => g.id === genre)?.label ?? genre;
}
