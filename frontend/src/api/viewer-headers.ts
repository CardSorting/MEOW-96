// [LAYER: UI]
import { loadStorefrontCartId, loadStorefrontToken } from "../lib/storage.ts";

export function loadOrCreateUnifiedViewerKey(
  slug: string,
  storage?: Pick<Storage, "getItem" | "setItem"> | null,
): string {
  const storageKey = `galxai_viewer_${slug}`;
  const legacyKey = `galxai_digital_viewer_${slug}`;
  const store =
    storage !== undefined
      ? storage
      : typeof window !== "undefined"
        ? window.localStorage
        : null;
  if (!store) return "guest";
  try {
    const existing = store.getItem(storageKey);
    if (existing && existing.trim()) return existing;
    const legacy = store.getItem(legacyKey);
    if (legacy && legacy.trim()) {
      store.setItem(storageKey, legacy);
      return legacy;
    }
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? `vw_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`
        : `vw_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    store.setItem(storageKey, generated);
    return generated;
  } catch {
    return "guest";
  }
}

export function storefrontViewerHeaders(slug: string): Record<string, string> {
  const headers: Record<string, string> = {};
  const portalToken = loadStorefrontToken(slug);
  if (portalToken) {
    headers["x-portal-token"] = portalToken;
  } else {
    headers["x-viewer-key"] = loadOrCreateUnifiedViewerKey(slug);
  }
  const cartId = loadStorefrontCartId(slug);
  if (cartId) headers["x-cart-token"] = cartId;
  return headers;
}
