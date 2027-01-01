// [LAYER: UI]
// Shared zero-DOM SEO URL & filter-parameter helpers used by both browser `seo.ts`
// and Cloudflare Pages edge middleware (`frontend/functions/_seo_redirects.ts`).

export function canonicalizeSeoPath(pathname: string): string {
  const raw = (pathname || "/").split("?")[0].split("#")[0];
  return raw.replace(/\/+$/, "") || "/";
}

export function safeDecodeUriSegment(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function formatSegmentLabelWithOverrides(
  raw: string,
  overrides: Record<string, string>,
): string {
  const decoded = safeDecodeUriSegment(raw).trim();
  const key = decoded.toLowerCase();
  if (overrides[key]) return overrides[key];
  return decoded
    .split(/[-_]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function hasEditorialFilterQuery(search: string): boolean {
  if (!search) return false;
  const params = new URLSearchParams(search);
  return Boolean(
    params.get("q")?.trim() ||
      params.get("pillar")?.trim() ||
      params.get("category")?.trim() ||
      params.get("tag")?.trim() ||
      params.get("sort")?.trim(),
  );
}

export function hasDiscoverFilterQuery(search: string): boolean {
  if (!search) return false;
  const params = new URLSearchParams(search);
  return Boolean(
    params.get("q")?.trim() ||
      params.get("price")?.trim() ||
      params.get("category")?.trim() ||
      params.get("pillar")?.trim() ||
      params.get("sort")?.trim() ||
      params.get("type")?.trim() ||
      params.get("kind")?.trim() ||
      params.get("filter")?.trim() ||
      params.get("page")?.trim(),
  );
}
