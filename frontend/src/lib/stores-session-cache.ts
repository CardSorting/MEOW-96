// [LAYER: UI]
import type { CmsAppRecord } from "../types/galx.ts";

const CACHE_KEY_PREFIX = "galx_stores_cache_v1:";
const CACHE_TTL_MS = 5 * 60 * 1000;

interface CachedStoresEnvelope {
  tenantId: string;
  cachedAt: number;
  stores: CmsAppRecord[];
}

export function loadCachedStoresForTenant(tenantId: string): CmsAppRecord[] | null {
  const cleanTenant = tenantId.trim();
  if (!cleanTenant || typeof sessionStorage === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(`${CACHE_KEY_PREFIX}${cleanTenant}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedStoresEnvelope>;
    if (
      parsed.tenantId !== cleanTenant ||
      typeof parsed.cachedAt !== "number" ||
      Date.now() - parsed.cachedAt > CACHE_TTL_MS ||
      !Array.isArray(parsed.stores)
    ) {
      sessionStorage.removeItem(`${CACHE_KEY_PREFIX}${cleanTenant}`);
      return null;
    }
    return parsed.stores;
  } catch {
    return null;
  }
}

export function saveCachedStoresForTenant(tenantId: string, stores: CmsAppRecord[]): void {
  const cleanTenant = tenantId.trim();
  if (!cleanTenant || typeof sessionStorage === "undefined") return;
  try {
    const envelope: CachedStoresEnvelope = {
      tenantId: cleanTenant,
      cachedAt: Date.now(),
      stores,
    };
    sessionStorage.setItem(`${CACHE_KEY_PREFIX}${cleanTenant}`, JSON.stringify(envelope));
  } catch {
    // ignore storage quota or private-mode restrictions
  }
}

export function clearCachedStores(): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    const keysToDelete: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith(CACHE_KEY_PREFIX)) {
        keysToDelete.push(k);
      }
    }
    for (const k of keysToDelete) {
      sessionStorage.removeItem(k);
    }
  } catch {
    // ignore storage errors
  }
}
