// [LAYER: UI]
import { getDeviceProfile } from "../lib/device-profile.ts";
import { EN_MESSAGES } from "./packs/en.ts";
import type {
  LocaleCatalogLoadResult,
  LocaleDirection,
  LocaleMetadata,
  LocalePackLoader,
  LocalePackModule,
  PartialTranslationCatalog,
  TranslationCatalog,
  TranslationKey,
} from "./types.ts";

export type {
  LocaleDirection,
  LocaleMetadata,
  TranslationCatalog,
  TranslationKey,
};

interface CustomLocalePackPayload {
  meta: {
    code: string;
    nativeName: string;
    englishName: string;
    dir?: LocaleDirection;
    bcp47?: string;
    aliases?: string[];
  };
  messages: Record<string, string>;
}

export const DEFAULT_LOCALE = "en";
export const CUSTOM_LOCALE_STORAGE_KEY = "galx_custom_locale_packs_v1";
export const ACTIVE_LOCALE_STORAGE_KEY = "galx_display_locale_v1";

export const CANONICAL_LOCALES: readonly LocaleMetadata[] = [
  { code: "en", nativeName: "English", englishName: "English", dir: "ltr", bcp47: "en-US" },
  { code: "zh-CN", nativeName: "简体中文", englishName: "Chinese (Simplified)", dir: "ltr", bcp47: "zh-CN", aliases: ["zh", "zh-sg", "zh-hans"] },
  { code: "ja-JP", nativeName: "日本語", englishName: "Japanese", dir: "ltr", bcp47: "ja-JP", aliases: ["ja"] },
  { code: "vi", nativeName: "Tiếng Việt", englishName: "Vietnamese", dir: "ltr", bcp47: "vi-VN" },
  { code: "id", nativeName: "Bahasa Indonesia", englishName: "Indonesian", dir: "ltr", bcp47: "id-ID" },
  { code: "ko-KR", nativeName: "한국어", englishName: "Korean", dir: "ltr", bcp47: "ko-KR", aliases: ["ko"] },
  { code: "es-419", nativeName: "Español", englishName: "Spanish (Latin America)", dir: "ltr", bcp47: "es-419", aliases: ["es"] },
  { code: "pt-BR", nativeName: "Português", englishName: "Portuguese (Brazil)", dir: "ltr", bcp47: "pt-BR", aliases: ["pt"] },
  { code: "ru", nativeName: "Русский", englishName: "Russian", dir: "ltr", bcp47: "ru-RU" },
  { code: "uk", nativeName: "Українська", englishName: "Ukrainian", dir: "ltr", bcp47: "uk-UA" },
  { code: "fr", nativeName: "Français", englishName: "French", dir: "ltr", bcp47: "fr-FR" },
  { code: "de", nativeName: "Deutsch", englishName: "German", dir: "ltr", bcp47: "de-DE" },
  { code: "zh-TW", nativeName: "繁體中文", englishName: "Chinese (Traditional)", dir: "ltr", bcp47: "zh-TW", aliases: ["zh-hk", "zh-mo", "zh-hant"] },
  { code: "hi", nativeName: "हिन्दी", englishName: "Hindi", dir: "ltr", bcp47: "hi-IN" },
  { code: "tr", nativeName: "Türkçe", englishName: "Turkish", dir: "ltr", bcp47: "tr-TR" },
  { code: "it", nativeName: "Italiano", englishName: "Italian", dir: "ltr", bcp47: "it-IT" },
  { code: "pl", nativeName: "Polski", englishName: "Polish", dir: "ltr", bcp47: "pl-PL" },
  { code: "ar", nativeName: "العربية", englishName: "Arabic", dir: "rtl", bcp47: "ar" },
  { code: "ca", nativeName: "Català", englishName: "Catalan", dir: "ltr", bcp47: "ca-ES" },
] as const;

const BUILTIN_LOADERS: Record<string, LocalePackLoader> = {
  en: () => EN_MESSAGES,
  "zh-CN": () => import("./packs/zh-CN.ts"),
  "ja-JP": () => import("./packs/ja-JP.ts"),
  vi: () => import("./packs/vi.ts"),
  id: () => import("./packs/id.ts"),
  "ko-KR": () => import("./packs/ko-KR.ts"),
  "es-419": () => import("./packs/es-419.ts"),
  "pt-BR": () => import("./packs/pt-BR.ts"),
  ru: () => import("./packs/ru.ts"),
  uk: () => import("./packs/uk.ts"),
  fr: () => import("./packs/fr.ts"),
  de: () => import("./packs/de.ts"),
  "zh-TW": () => import("./packs/zh-TW.ts"),
  hi: () => import("./packs/hi.ts"),
  tr: () => import("./packs/tr.ts"),
  it: () => import("./packs/it.ts"),
  pl: () => import("./packs/pl.ts"),
  ar: () => import("./packs/ar.ts"),
  ca: () => import("./packs/ca.ts"),
};

const customLocales = new Map<string, LocaleMetadata>();
const customLoaders = new Map<string, LocalePackLoader>();
const catalogOverrides = new Map<string, PartialTranslationCatalog>();
const loadedCache = new Map<string, TranslationCatalog>();
const MAX_INFLIGHT_LOCALE_LOADS = 32;
const LOCALE_LOAD_DEADLINE_MS = 15_000;
const inFlightLoads = new Map<string, Promise<LocaleCatalogLoadResult>>();
const listeners = new Set<() => void>();
let memoizedLocaleEntries: LocaleMetadata[] | null = null;

function setBoundedLoadedLocale(code: string, catalog: TranslationCatalog): void {
  const cap = Math.max(2, getDeviceProfile().limits.maxLoadedLocales);
  if (loadedCache.has(code)) {
    loadedCache.delete(code);
  }
  loadedCache.set(code, catalog);
  while (loadedCache.size > cap) {
    let evictKey: string | undefined;
    for (const k of loadedCache.keys()) {
      if (k !== DEFAULT_LOCALE && k !== code) {
        evictKey = k;
        break;
      }
    }
    if (!evictKey) break;
    loadedCache.delete(evictKey);
  }
}

function notifyListeners(): void {
  for (const fn of listeners) fn();
}

export function subscribeLocaleRegistry(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function allLocaleEntries(): LocaleMetadata[] {
  if (memoizedLocaleEntries) return memoizedLocaleEntries;
  const byCode = new Map<string, LocaleMetadata>();
  for (const item of CANONICAL_LOCALES) byCode.set(item.code, item);
  for (const [code, meta] of customLocales) byCode.set(code, meta);
  memoizedLocaleEntries = Array.from(byCode.values());
  return memoizedLocaleEntries;
}

export function isRegisteredLocale(code?: string | null): boolean {
  const trimmed = (code ?? "").trim();
  if (!trimmed) return false;
  if (customLocales.has(trimmed)) return true;
  const lower = trimmed.toLowerCase();
  return CANONICAL_LOCALES.some((item) => item.code.toLowerCase() === lower);
}

export function getSupportedLocales(enabledFilter?: string[]): LocaleMetadata[] {
  const all = allLocaleEntries();
  if (!enabledFilter || enabledFilter.length === 0) return all;
  const normalizedSet = new Set<string>();
  for (const raw of enabledFilter) {
    const resolved = resolveLocaleOrNull(raw);
    if (resolved) normalizedSet.add(resolved);
  }
  if (normalizedSet.size === 0) return all;
  const filtered = all.filter((loc) => normalizedSet.has(loc.code));
  return filtered.length > 0 ? filtered : all;
}

export function resolveLocaleOrNull(raw?: string | null): string | null {
  const cleaned = (raw ?? "")
    .trim()
    .replace(/_/g, "-")
    .toLowerCase();
  const tag = (cleaned.split(";")[0] ?? "").trim();
  if (!tag) return null;

  if (tag.startsWith("zh-tw") || tag.startsWith("zh-hk") || tag.startsWith("zh-mo") || tag.startsWith("zh-hant")) {
    return "zh-TW";
  }
  if (tag === "zh" || tag.startsWith("zh-cn") || tag.startsWith("zh-sg") || tag.startsWith("zh-hans")) {
    return "zh-CN";
  }
  if (tag === "ja" || tag.startsWith("ja-")) return "ja-JP";
  if (tag === "ko" || tag.startsWith("ko-")) return "ko-KR";
  if (tag === "es" || tag.startsWith("es-")) return "es-419";
  if (tag === "pt" || tag.startsWith("pt-")) return "pt-BR";

  const entries = allLocaleEntries();
  for (const spec of entries) {
    if (spec.code.toLowerCase() === tag) return spec.code;
    if (spec.aliases?.some((a) => a.toLowerCase() === tag)) return spec.code;
  }
  const primary = tag.split("-")[0] ?? "";
  if (!primary) return null;
  for (const spec of entries) {
    if (spec.code.toLowerCase() === primary) return spec.code;
    if (spec.aliases?.some((a) => a.toLowerCase() === primary)) return spec.code;
  }
  return null;
}

export function normalizeLocale(raw?: string | null): string {
  return resolveLocaleOrNull(raw) ?? DEFAULT_LOCALE;
}

export function findLocaleMeta(code?: string | null): LocaleMetadata {
  const norm = normalizeLocale(code);
  return (
    allLocaleEntries().find((item) => item.code === norm) ??
    CANONICAL_LOCALES[0]
  );
}

export function negotiateLocale(opts: {
  queryLang?: string | null;
  storedLang?: string | null;
  storeDefaultLang?: string | null;
  browserLanguages?: readonly string[];
  enabledLocales?: string[];
}): string {
  let allowed: Set<string> | null = null;
  if (opts.enabledLocales && opts.enabledLocales.length > 0) {
    const resolvedAllowed = new Set<string>();
    for (const c of opts.enabledLocales) {
      const resolved = resolveLocaleOrNull(c);
      if (resolved) resolvedAllowed.add(resolved);
    }
    if (resolvedAllowed.size > 0) {
      allowed = resolvedAllowed;
    }
  }

  const tryPick = (raw?: string | null): string | null => {
    if (!raw || !raw.trim()) return null;
    const resolved = resolveLocaleOrNull(raw);
    if (!resolved) return null;
    if (allowed && !allowed.has(resolved)) return null;
    return resolved;
  };

  const fromQuery = tryPick(opts.queryLang);
  if (fromQuery) return fromQuery;

  const fromStored = tryPick(opts.storedLang);
  if (fromStored) return fromStored;

  if (opts.browserLanguages) {
    for (const lang of opts.browserLanguages) {
      const match = tryPick(lang);
      if (match) return match;
    }
  }

  const fromDefault = tryPick(opts.storeDefaultLang);
  if (fromDefault) return fromDefault;

  if (allowed && allowed.size > 0) {
    return Array.from(allowed)[0];
  }
  return DEFAULT_LOCALE;
}

function unwrapModule(mod: LocalePackModule): PartialTranslationCatalog {
  if (mod && typeof mod === "object") {
    if ("MESSAGES" in mod && mod.MESSAGES) return mod.MESSAGES;
    if ("default" in mod && mod.default) return mod.default;
  }
  return mod as PartialTranslationCatalog;
}

export function getCachedLocaleCatalog(code: string): TranslationCatalog | null {
  const norm = normalizeLocale(code);
  const cached = loadedCache.get(norm);
  if (cached) return cached;
  const overrides = catalogOverrides.get(norm);
  if (
    norm === DEFAULT_LOCALE &&
    !customLoaders.has(norm) &&
    (!overrides || Object.keys(overrides).length === 0)
  ) {
    return EN_MESSAGES;
  }
  return null;
}

export function invalidateLocaleCache(code?: string): void {
  if (code) {
    const norm = customLocales.has(code.trim()) ? code.trim() : normalizeLocale(code);
    loadedCache.delete(norm);
    inFlightLoads.delete(norm);
  } else {
    loadedCache.clear();
    inFlightLoads.clear();
  }
}

export async function loadLocaleCatalogWithStatus(
  code: string,
): Promise<LocaleCatalogLoadResult> {
  const norm = normalizeLocale(code);
  const cached = loadedCache.get(norm);
  if (cached) {
    return { code: norm, catalog: cached, failed: false };
  }

  const inflight = inFlightLoads.get(norm);
  if (inflight) {
    return inflight;
  }

  const runLoad = async (): Promise<LocaleCatalogLoadResult> => {
    const loader = customLoaders.get(norm) ?? BUILTIN_LOADERS[norm];
    let partial: PartialTranslationCatalog = {};
    let failed = false;
    let errorMsg: string | undefined;

    if (loader) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const timeoutPromise = new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`Locale catalog "${norm}" load timed out after ${LOCALE_LOAD_DEADLINE_MS}ms`)),
            LOCALE_LOAD_DEADLINE_MS,
          );
        });
        const mod = await Promise.race([loader(), timeoutPromise]);
        partial = unwrapModule(mod);
      } catch (err) {
        failed = true;
        errorMsg = err instanceof Error ? err.message : String(err);
        console.error(`[i18n] Failed to load locale catalog "${norm}":`, err);
        partial = {};
      } finally {
        if (timer !== undefined) clearTimeout(timer);
      }
    }

    const overrides = catalogOverrides.get(norm);
    if (
      !failed &&
      norm === DEFAULT_LOCALE &&
      !customLoaders.has(norm) &&
      (!overrides || Object.keys(overrides).length === 0)
    ) {
      setBoundedLoadedLocale(norm, EN_MESSAGES);
      return { code: norm, catalog: EN_MESSAGES, failed: false };
    }

    const merged: TranslationCatalog = {
      ...EN_MESSAGES,
      ...partial,
      ...(overrides ?? {}),
    };

    if (!failed) {
      setBoundedLoadedLocale(norm, merged);
    }

    return {
      code: norm,
      catalog: merged,
      failed,
      ...(errorMsg ? { error: errorMsg } : {}),
    };
  };

  if (inFlightLoads.size >= MAX_INFLIGHT_LOCALE_LOADS) {
    return runLoad();
  }

  const loadPromise: Promise<LocaleCatalogLoadResult> = runLoad().finally(() => {
    if (inFlightLoads.get(norm) === loadPromise) {
      inFlightLoads.delete(norm);
    }
  });

  inFlightLoads.set(norm, loadPromise);
  return loadPromise;
}

export async function loadLocaleCatalog(code: string): Promise<TranslationCatalog> {
  const result = await loadLocaleCatalogWithStatus(code);
  return result.catalog;
}

export function registerLocalePack(
  meta: LocaleMetadata,
  loader: LocalePackLoader,
): LocaleMetadata {
  const cleanCode = meta.code.trim();
  if (!cleanCode) {
    throw new Error("Locale code cannot be empty");
  }
  const normalizedMeta: LocaleMetadata = {
    code: cleanCode,
    nativeName: meta.nativeName.trim() || cleanCode,
    englishName: meta.englishName.trim() || cleanCode,
    dir: meta.dir === "rtl" ? "rtl" : "ltr",
    bcp47: meta.bcp47?.trim() || cleanCode,
    aliases: meta.aliases,
  };
  customLocales.set(cleanCode, normalizedMeta);
  customLoaders.set(cleanCode, loader);
  memoizedLocaleEntries = null;
  loadedCache.delete(cleanCode);
  inFlightLoads.delete(cleanCode);
  notifyListeners();
  return normalizedMeta;
}

export function swapLocaleCatalog(
  code: string,
  overrides: PartialTranslationCatalog,
): void {
  const norm = customLocales.has(code.trim()) ? code.trim() : normalizeLocale(code);
  const prev = catalogOverrides.get(norm) ?? {};
  catalogOverrides.set(norm, { ...prev, ...overrides });
  loadedCache.delete(norm);
  inFlightLoads.delete(norm);
  notifyListeners();
}

export function clearLocaleOverrides(code?: string): void {
  if (code) {
    const norm = customLocales.has(code.trim()) ? code.trim() : normalizeLocale(code);
    catalogOverrides.delete(norm);
    customLoaders.delete(norm);
    customLocales.delete(norm);
    loadedCache.delete(norm);
    inFlightLoads.delete(norm);
  } else {
    catalogOverrides.clear();
    customLoaders.clear();
    customLocales.clear();
    loadedCache.clear();
    inFlightLoads.clear();
  }
  memoizedLocaleEntries = null;
  persistCustomPacksStorage();
  notifyListeners();
}

function persistCustomPacksStorage(): void {
  if (typeof localStorage === "undefined") return;
  try {
    const entries: CustomLocalePackPayload[] = [];
    for (const [code, overrides] of catalogOverrides) {
      const meta = findLocaleMeta(code);
      entries.push({
        meta: {
          code,
          nativeName: meta.nativeName,
          englishName: meta.englishName,
          dir: meta.dir,
          bcp47: meta.bcp47,
          aliases: meta.aliases,
        },
        messages: overrides as Record<string, string>,
      });
    }
    if (entries.length === 0) {
      localStorage.removeItem(CUSTOM_LOCALE_STORAGE_KEY);
    } else {
      localStorage.setItem(CUSTOM_LOCALE_STORAGE_KEY, JSON.stringify(entries));
    }
  } catch {
    // ignore storage errors
  }
}

export function restoreCustomLocalePacksFromStorage(): void {
  if (typeof localStorage === "undefined") return;
  try {
    const raw = localStorage.getItem(CUSTOM_LOCALE_STORAGE_KEY);
    if (!raw) return;
    const list = JSON.parse(raw) as CustomLocalePackPayload[];
    if (!Array.isArray(list)) return;
    for (const pack of list) {
      if (!pack?.meta?.code || !pack.messages) continue;
      applyParsedLocalePack(pack, false);
    }
  } catch {
    // ignore malformed local storage
  }
}

function extractPlaceholderSignature(text: string): string {
  const matches = text.match(/\{[a-zA-Z0-9_]+\}/g);
  return matches ? [...new Set(matches)].sort().join(",") : "";
}

function applyParsedLocalePack(
  payload: CustomLocalePackPayload,
  persist: boolean,
): { code: string; keysApplied: number; totalKeys: number; skippedPlaceholders?: number } {
  const code = payload.meta.code.trim();
  if (!code) throw new Error("Locale pack missing meta.code");
  const validKeys = new Set(Object.keys(EN_MESSAGES));
  const sanitized: PartialTranslationCatalog = {};
  let keysApplied = 0;
  let skippedPlaceholders = 0;

  for (const [k, v] of Object.entries(payload.messages)) {
    if (!validKeys.has(k) || typeof v !== "string" || v.trim().length === 0) {
      continue;
    }
    const expectedSig = extractPlaceholderSignature(EN_MESSAGES[k as TranslationKey]);
    const actualSig = extractPlaceholderSignature(v);
    if (expectedSig !== actualSig) {
      skippedPlaceholders += 1;
      console.warn(
        `[i18n] Skipped custom pack key "${k}" for "${code}": placeholder mismatch (expected [${expectedSig}], got [${actualSig}]).`,
      );
      continue;
    }
    (sanitized as Record<string, string>)[k] = v;
    keysApplied += 1;
  }

  const isBuiltin = CANONICAL_LOCALES.some(
    (c) => c.code.toLowerCase() === code.toLowerCase(),
  );
  const resolvedCode = isBuiltin ? normalizeLocale(code) : code;

  if (!isBuiltin) {
    registerLocalePack(
      {
        code: resolvedCode,
        nativeName: payload.meta.nativeName || resolvedCode,
        englishName: payload.meta.englishName || resolvedCode,
        dir: payload.meta.dir === "rtl" ? "rtl" : "ltr",
        bcp47: payload.meta.bcp47 || resolvedCode,
        aliases: payload.meta.aliases,
      },
      () => sanitized,
    );
  }
  swapLocaleCatalog(resolvedCode, sanitized);
  if (persist) persistCustomPacksStorage();

  return {
    code: resolvedCode,
    keysApplied,
    totalKeys: validKeys.size,
    ...(skippedPlaceholders > 0 ? { skippedPlaceholders } : {}),
  };
}

export function importLocalePackJson(
  jsonText: string,
  fallbackCode?: string,
): {
  code: string;
  keysApplied: number;
  totalKeys: number;
  skippedPlaceholders?: number;
} {
  const parsed = JSON.parse(jsonText) as Record<string, unknown>;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Expected JSON object with { meta, messages }");
  }
  if (
    parsed.meta &&
    typeof parsed.meta === "object" &&
    parsed.messages &&
    typeof parsed.messages === "object"
  ) {
    return applyParsedLocalePack(parsed as unknown as CustomLocalePackPayload, true);
  }
  // Support flat { key: value } message maps when a fallback target locale code is supplied
  if (fallbackCode && fallbackCode.trim()) {
    const meta = findLocaleMeta(fallbackCode);
    const hasValidEntry = Object.keys(parsed).some((k) => k in EN_MESSAGES);
    if (hasValidEntry) {
      return applyParsedLocalePack(
        {
          meta: {
            code: meta.code,
            nativeName: meta.nativeName,
            englishName: meta.englishName,
            dir: meta.dir,
            bcp47: meta.bcp47,
          },
          messages: parsed as Record<string, string>,
        },
        true,
      );
    }
  }
  throw new Error("Expected JSON object with { meta, messages }");
}

function serializeLocaleTemplate(meta: LocaleMetadata, catalog: TranslationCatalog): string {
  const payload: CustomLocalePackPayload = {
    meta: {
      code: meta.code,
      nativeName: meta.nativeName,
      englishName: meta.englishName,
      dir: meta.dir,
      bcp47: meta.bcp47,
    },
    messages: { ...catalog },
  };
  return JSON.stringify(payload, null, 2);
}

export function exportLocaleTemplateJson(baseCode?: string): string {
  const meta = findLocaleMeta(baseCode);
  const cached = getCachedLocaleCatalog(meta.code);
  if (!cached && meta.code !== DEFAULT_LOCALE) {
    console.warn(
      `[i18n] exportLocaleTemplateJson("${meta.code}") called before catalog was loaded; falling back to English template. Use exportLocaleTemplateJsonAsync() to ensure the locale catalog is loaded.`,
    );
  }
  return serializeLocaleTemplate(meta, cached ?? EN_MESSAGES);
}

export async function exportLocaleTemplateJsonAsync(baseCode?: string): Promise<string> {
  const meta = findLocaleMeta(baseCode);
  const catalog = await loadLocaleCatalog(meta.code);
  return serializeLocaleTemplate(meta, catalog);
}

export function interpolate(
  template: string,
  params?: Record<string, string | number>,
): string {
  if (!params) return template;
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key) => {
    const val = params[key];
    return val === undefined || val === null ? match : String(val);
  });
}

export function loadStoredLocalePreference(): string | null {
  if (typeof localStorage === "undefined") return null;
  try {
    return localStorage.getItem(ACTIVE_LOCALE_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function saveStoredLocalePreference(code: string): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(ACTIVE_LOCALE_STORAGE_KEY, code);
  } catch {
    // ignore storage errors
  }
}
