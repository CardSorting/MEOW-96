// [LAYER: UI]
import type {
  AppThemeStateResponse,
  ThemeManifest,
  ThemeUserOverrides,
} from "../types/galx.ts";
import { BoundedTtlCache } from "../lib/bounded-cache.ts";
import { onCacheInvalidation } from "./cache-bus.ts";
import { apiFetch } from "./http.ts";

const THEMES_CACHE_TTL_MS = 60_000;
const themesCache = new BoundedTtlCache<{ themes: ThemeManifest[] }>({
  maxEntries: 2,
  ttlMs: THEMES_CACHE_TTL_MS,
  browserOnly: true,
});

export function invalidateThemesCache(): void {
  themesCache.clear();
}

onCacheInvalidation("session", invalidateThemesCache);

export async function listThemes(): Promise<{ themes: ThemeManifest[] }> {
  return themesCache.getOrLoad("themes", "listThemes", () =>
    apiFetch<{ themes: ThemeManifest[] }>("/v1/cms/themes?per_page=50", {
      method: "GET",
    }),
  );
}

export function getAppTheme(appId: string): Promise<AppThemeStateResponse> {
  return apiFetch<AppThemeStateResponse>(
    `/v1/cms/apps/${encodeURIComponent(appId)}/theme`,
    { method: "GET" },
  );
}

export async function applyAppTheme(
  appId: string,
  themeId: string,
  overrides?: ThemeUserOverrides,
): Promise<AppThemeStateResponse> {
  const res = await apiFetch<AppThemeStateResponse>(
    `/v1/cms/apps/${encodeURIComponent(appId)}/theme/apply`,
    {
      method: "POST",
      body: JSON.stringify({
        theme_id: themeId,
        overrides,
        preserve_overrides: Boolean(overrides),
        seed_missing_templates: false,
      }),
    },
  );
  invalidateThemesCache();
  return res;
}

export async function patchAppThemeOverrides(
  appId: string,
  overrides: ThemeUserOverrides,
): Promise<AppThemeStateResponse> {
  const res = await apiFetch<AppThemeStateResponse>(
    `/v1/cms/apps/${encodeURIComponent(appId)}/theme/overrides`,
    {
      method: "PATCH",
      body: JSON.stringify(overrides),
    },
  );
  invalidateThemesCache();
  return res;
}

export async function rollbackAppTheme(appId: string): Promise<AppThemeStateResponse> {
  const res = await apiFetch<AppThemeStateResponse>(
    `/v1/cms/apps/${encodeURIComponent(appId)}/theme/rollback`,
    { method: "POST", body: JSON.stringify({}) },
  );
  invalidateThemesCache();
  return res;
}
