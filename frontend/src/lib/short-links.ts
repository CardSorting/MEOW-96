// [LAYER: UI]
import { slugify } from "./format.ts";
import { sanitizeExternalUrl } from "./socials.ts";

export const PARENT_SHORT_DOMAIN = "galx.ai";

export function normalizeShortCode(raw: string): string {
  return slugify(raw).slice(0, 40);
}

export function generateShortCode(): string {
  return Math.random().toString(36).slice(2, 8);
}

export function buildBrandedShortUrl(
  code: string,
  slug: string,
  customDomain?: string,
): string {
  const cleanCode = normalizeShortCode(code) || "link";
  const domain = customDomain?.trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  if (domain) {
    return `https://${domain}/${cleanCode}`;
  }
  const cleanSlug = slugify(slug || "");
  if (!cleanSlug) return "";
  return `https://${PARENT_SHORT_DOMAIN}/${cleanSlug}/${cleanCode}`;
}

export function buildTrackedRedirectPath(
  slug: string,
  linkId: string,
  channel?: string,
): string {
  const trimmedSlug = slug.trim();
  const trimmedLinkId = linkId.trim();
  if (!trimmedSlug || !trimmedLinkId) return "";
  const base = `/v1/cms/sites/${encodeURIComponent(trimmedSlug)}/go/${encodeURIComponent(trimmedLinkId)}`;
  if (channel?.trim()) {
    return `${base}?via=${encodeURIComponent(channel.trim())}`;
  }
  return base;
}

export function buildDestinationWithUtm(
  rawUrl: string,
  channel: string,
  campaign?: string,
): string | null {
  const clean = sanitizeExternalUrl(rawUrl);
  if (!clean) return null;
  if (clean.startsWith("mailto:") || !campaign?.trim()) return clean;
  try {
    const u = new URL(clean);
    if (!u.searchParams.has("utm_source")) u.searchParams.set("utm_source", PARENT_SHORT_DOMAIN);
    if (!u.searchParams.has("utm_medium")) u.searchParams.set("utm_medium", channel || "link");
    if (!u.searchParams.has("utm_campaign")) u.searchParams.set("utm_campaign", campaign.trim());
    return u.toString();
  } catch {
    return clean;
  }
}
