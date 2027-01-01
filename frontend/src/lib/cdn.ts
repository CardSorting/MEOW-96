// [LAYER: UI]
import { resolveBackendPath } from "../api/http.ts";

const SAFE_RASTER_DATA_URI_RE =
  /^data:image\/(?:png|jpeg|jpg|webp|gif|avif)(?:;[^,]*)?,/i;

/** Resolves relative R2 CDN paths (`/v1/cms/sites/.../cdn/digital/...`) against the configured API origin. */
export function resolveCdnImageUrl(urlOrPath?: string | null): string {
  const raw = (urlOrPath ?? "").trim();
  if (!raw || raw.startsWith("//") || raw.startsWith("/\\")) return "";
  if (raw.startsWith("/")) return resolveBackendPath(raw);
  if (
    raw.startsWith("https://") ||
    raw.startsWith("http://") ||
    SAFE_RASTER_DATA_URI_RE.test(raw)
  ) {
    return raw;
  }
  return "";
}

export function isR2CdnUrl(urlOrPath?: string | null): boolean {
  return Boolean(urlOrPath && urlOrPath.includes("/cdn/digital/"));
}
