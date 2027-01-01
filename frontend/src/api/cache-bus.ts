// [LAYER: UI]
type CacheInvalidationTopic =
  | "session"
  | "storefront"
  | "discover"
  | "ebooks"
  | "media"
  | "digital"
  | "creator";

type CacheInvalidationListener = (slug?: string) => void;

const listeners: Record<CacheInvalidationTopic, Set<CacheInvalidationListener>> = {
  session: new Set(),
  storefront: new Set(),
  discover: new Set(),
  ebooks: new Set(),
  media: new Set(),
  digital: new Set(),
  creator: new Set(),
};

export function onCacheInvalidation(
  topic: CacheInvalidationTopic,
  listener: CacheInvalidationListener,
): () => void {
  const bucket = listeners[topic];
  bucket.add(listener);
  return () => {
    bucket.delete(listener);
  };
}

export function emitCacheInvalidation(topic: CacheInvalidationTopic, slug?: string): void {
  for (const listener of listeners[topic]) {
    listener(slug);
  }
}

const SESSION_CACHE_PREFIXES = ["galx_swr_v1:", "galx_stores_cache_v1:"];

function sweepSessionStorageCaches(): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const k = sessionStorage.key(i);
      if (k && SESSION_CACHE_PREFIXES.some((p) => k.startsWith(p))) {
        toRemove.push(k);
      }
    }
    for (const k of toRemove) {
      sessionStorage.removeItem(k);
    }
  } catch {
    // ignore private-browsing storage errors
  }
}

export function clearAllClientSessionCaches(): void {
  sweepSessionStorageCaches();
  emitCacheInvalidation("session");
}

export function invalidateScopedCacheMap<V>(cache: Map<string, V>, slug?: string): void {
  if (!slug) {
    cache.clear();
    return;
  }
  const prefix = `${slug}::`;
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) {
      cache.delete(key);
    }
  }
}
