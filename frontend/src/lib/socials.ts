// [LAYER: UI]
import type { SocialLinkItem, SocialPlatform } from "@/types/galx";

interface SocialPlatformMeta {
  id: SocialPlatform;
  label: string;
  placeholder: string;
}

export const SOCIAL_PLATFORMS: SocialPlatformMeta[] = [
  { id: "instagram", label: "Instagram", placeholder: "https://instagram.com/yourstore" },
  { id: "tiktok", label: "TikTok", placeholder: "https://tiktok.com/@yourstore" },
  { id: "youtube", label: "YouTube", placeholder: "https://youtube.com/@yourstore" },
  { id: "x", label: "X / Twitter", placeholder: "https://x.com/yourstore" },
  { id: "linkedin", label: "LinkedIn", placeholder: "https://linkedin.com/company/yourstore" },
  { id: "github", label: "GitHub", placeholder: "https://github.com/yourstore" },
  { id: "discord", label: "Discord", placeholder: "https://discord.gg/yourinvite" },
  { id: "website", label: "Website", placeholder: "https://yourbrand.com" },
  { id: "email", label: "Email", placeholder: "mailto:hello@yourbrand.com" },
];

export function sanitizeExternalUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith("//") || trimmed.startsWith("/\\")) return null;
  if (trimmed.startsWith("mailto:")) {
    return /^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) ? trimmed : null;
  }
  if (/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(trimmed)) {
    return `mailto:${trimmed}`;
  }
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
    return null;
  }
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (!parsed.hostname || parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function sanitizeSafeImageUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 200_000) return null;
  if (/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return trimmed;
  }
  return sanitizeExternalUrl(trimmed);
}

export function formatBioHandle(rawHandle: string | undefined, slug: string): string {
  const trimmed = rawHandle?.trim() || slug.trim();
  if (!trimmed) return "";
  return trimmed.startsWith("@") ? trimmed : `@${trimmed}`;
}

export function pickDiverseShowcase<T extends { category?: string; available_qty?: number }>(
  items: T[],
  limit: number,
): T[] {
  if (items.length <= limit) return items.slice(0, limit);
  const prioritized = [
    ...items.filter((x) => x.available_qty !== 0),
    ...items.filter((x) => x.available_qty === 0),
  ];
  const buckets = new Map<string, T[]>();
  for (const item of prioritized) {
    const key = item.category?.trim() || "__other";
    const list = buckets.get(key) ?? [];
    list.push(item);
    buckets.set(key, list);
  }
  const result: T[] = [];
  const queues = Array.from(buckets.values());
  let round = 0;
  while (result.length < limit) {
    let added = false;
    for (const q of queues) {
      if (round < q.length && result.length < limit) {
        result.push(q[round]);
        added = true;
      }
    }
    if (!added) break;
    round += 1;
  }
  return result;
}

export function getPlatformLabel(platform: SocialPlatform): string {
  return SOCIAL_PLATFORMS.find((p) => p.id === platform)?.label ?? platform;
}

export function getFooterSocials(socials: SocialLinkItem[] = []): {
  platform: SocialPlatform;
  label: string;
  href: string;
}[] {
  const out: { platform: SocialPlatform; label: string; href: string }[] = [];
  for (const s of socials) {
    if (!s.showInFooter) continue;
    const href = sanitizeExternalUrl(s.url);
    if (!href) continue;
    out.push({
      platform: s.platform,
      label: s.label?.trim() || getPlatformLabel(s.platform),
      href,
    });
  }
  return out;
}
