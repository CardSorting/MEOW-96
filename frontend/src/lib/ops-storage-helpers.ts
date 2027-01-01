// [LAYER: UI]
// Shared zero-DOM sanitization, validation, and resilient Storage helpers.

const UNSAFE_URI_RE = /(?:javascript|data|vbscript|file):/gi;
const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]+/g;

export function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(max, Math.max(min, Math.round(value)))
    : fallback;
}

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function stripUnsafeUriSchemes(value: string): string {
  let out = value;
  let prev = "";
  while (out !== prev) {
    prev = out;
    out = out.replace(UNSAFE_URI_RE, "");
  }
  return out;
}

export function sanitizeOpsText(value: unknown, maxLen = 160): string {
  if (typeof value !== "string") return "";
  return stripUnsafeUriSchemes(value.replace(CONTROL_CHARS_RE, " "))
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

export function sanitizeKeySegment(value: string): string {
  return sanitizeOpsText(value, 80).replace(/[^a-zA-Z0-9._-]/g, "_") || "default";
}

export function normalizeAlphaKey(raw: string, maxLen: number, sanitizeFn: (s: string, n: number) => string): string {
  const cleaned = sanitizeFn(raw, maxLen).toLowerCase().replace(/[^a-z0-9_-]/g, "_");
  return cleaned || "default";
}

export function getSafeBrowserStorage(
  kind: "localStorage" | "sessionStorage" = "localStorage",
  customStorage?: Storage | null,
): Storage | null {
  if (customStorage !== undefined) return customStorage;
  try {
    if (typeof globalThis === "undefined" || !(kind in globalThis)) return null;
    const store = globalThis[kind];
    return store && typeof store.getItem === "function" && typeof store.setItem === "function"
      ? store
      : null;
  } catch {
    return null;
  }
}

export function writeStorageJson(
  key: string,
  value: unknown,
  kind: "localStorage" | "sessionStorage" = "localStorage",
): boolean {
  const storage = getSafeBrowserStorage(kind);
  if (!storage) return false;
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function writeStorageString(
  key: string,
  value: string,
  kind: "localStorage" | "sessionStorage" = "localStorage",
): void {
  const storage = getSafeBrowserStorage(kind);
  if (!storage) return;
  try {
    storage.setItem(key, value);
  } catch {
    // ignore storage quota / privacy errors
  }
}

export function loadStoredRecord<T>(
  key: string,
  isValid: (value: unknown) => value is T,
): T | null {
  const storage = getSafeBrowserStorage("localStorage");
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isValid(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function listStoredRecords<T extends { updatedAtIso: string }>(
  prefix: string,
  isValid: (value: unknown) => value is T,
): T[] {
  const storage = getSafeBrowserStorage("localStorage");
  if (!storage) return [];
  const results: T[] = [];
  try {
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (!key || !key.startsWith(prefix)) continue;
      const raw = storage.getItem(key);
      if (!raw) continue;
      try {
        const parsed: unknown = JSON.parse(raw);
        if (isValid(parsed)) results.push(parsed);
      } catch {
        // Skip corrupted entries safely.
      }
    }
  } catch {
    return results;
  }
  return results.sort((a, b) => b.updatedAtIso.localeCompare(a.updatedAtIso));
}

export function deleteStoredRecord(key: string): boolean {
  const storage = getSafeBrowserStorage("localStorage");
  if (!storage) return false;
  try {
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function createCollectionHydrator<T, K extends string>(
  field: K,
  listLocal: (slug: string) => T[],
  fetchRemote: (slug: string) => Promise<unknown[] | undefined>,
  isValid: (value: unknown) => value is T,
  saveOne: (item: T) => void,
): (storeSlug: string) => Promise<Record<K, T[]> & { fromServer: boolean }> {
  const build = (items: T[], fromServer: boolean) =>
    ({ [field]: items, fromServer }) as Record<K, T[]> & { fromServer: boolean };
  return async (storeSlug: string) => {
    const local = listLocal(storeSlug);
    if (typeof fetch === "undefined") return build(local, false);
    try {
      const rawItems = await fetchRemote(storeSlug);
      if (!Array.isArray(rawItems)) return build(local, false);
      const valid = rawItems.filter(isValid);
      for (const item of valid) saveOne(item);
      return build(valid, true);
    } catch {
      return build(local, false);
    }
  };
}

export function utcDailySeed(): number {
  const now = new Date();
  return now.getUTCFullYear() * 10000 + (now.getUTCMonth() + 1) * 100 + now.getUTCDate();
}
