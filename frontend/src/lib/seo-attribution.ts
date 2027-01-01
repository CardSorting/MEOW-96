// [LAYER: UI]
// First-touch organic SEO, pSEO, and GEO (AI Search) attribution persistence + attributed signup URL builder.
import { trackGaEvent } from "./analytics.ts";
import { normalizeHandleInput, type SignupAttribution } from "./onboarding.ts";
import { ROUTES } from "./routes.ts";

const ATTRIBUTION_STORAGE_KEY = "galx_first_touch_seo_attribution_v1";

interface StoredSeoAttribution extends SignupAttribution {
  landing_path?: string;
  referrer_host?: string;
  channel?: "ai_search" | "organic_search" | "social" | "referral" | "direct";
  captured_at?: string;
}

const AI_SEARCH_HOSTS = [
  "chatgpt.com",
  "chat.openai.com",
  "perplexity.ai",
  "claude.ai",
  "gemini.google.com",
  "copilot.microsoft.com",
  "you.com",
  "phind.com",
  "kagi.com",
  "meta.ai",
];

const ORGANIC_SEARCH_HOSTS = [
  "google.",
  "bing.com",
  "duckduckgo.com",
  "search.yahoo.com",
  "search.brave.com",
  "ecosia.org",
  "yandex.",
  "baidu.com",
  "naver.com",
];

const SOCIAL_HOSTS = [
  "x.com",
  "twitter.com",
  "t.co",
  "reddit.com",
  "news.ycombinator.com",
  "youtube.com",
  "youtu.be",
  "tiktok.com",
  "instagram.com",
  "linkedin.com",
  "threads.net",
  "bsky.app",
  "discord.com",
];

export function classifyReferrerHost(rawHost: string): {
  channel: NonNullable<StoredSeoAttribution["channel"]>;
  sourceLabel: string;
} {
  const host = rawHost.trim().toLowerCase().replace(/^www\./, "");
  if (!host || host === "galx.ai" || host.endsWith(".galx.ai") || host === "localhost") {
    return { channel: "direct", sourceLabel: "direct" };
  }
  for (const aiHost of AI_SEARCH_HOSTS) {
    if (host === aiHost || host.endsWith(`.${aiHost}`)) {
      const label = aiHost.split(".")[0];
      return { channel: "ai_search", sourceLabel: label === "chat" ? "chatgpt" : label };
    }
  }
  for (const searchHost of ORGANIC_SEARCH_HOSTS) {
    if (host === searchHost || host.includes(searchHost)) {
      const label = searchHost.replace(/\.$/, "").split(".")[0];
      return { channel: "organic_search", sourceLabel: label };
    }
  }
  for (const socialHost of SOCIAL_HOSTS) {
    if (host === socialHost || host.endsWith(`.${socialHost}`)) {
      const label = socialHost === "t.co" ? "twitter" : socialHost.split(".")[0];
      return { channel: "social", sourceLabel: label };
    }
  }
  return { channel: "referral", sourceLabel: host.slice(0, 64) };
}

export function loadStoredSeoAttribution(): StoredSeoAttribution | undefined {
  if (typeof window === "undefined" || !window.sessionStorage) return undefined;
  try {
    const raw = window.sessionStorage.getItem(ATTRIBUTION_STORAGE_KEY);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as StoredSeoAttribution;
    return parsed && typeof parsed === "object" ? parsed : undefined;
  } catch {
    return undefined;
  }
}

export function captureFirstTouchSeoAttribution(pathname: string, search = ""): StoredSeoAttribution | undefined {
  if (typeof window === "undefined" || !window.sessionStorage) return undefined;
  const existing = loadStoredSeoAttribution();
  const params = new URLSearchParams(search || "");
  const cleanPath = (pathname || "/").split("?")[0].split("#")[0] || "/";

  let refHost = "";
  try {
    if (typeof document !== "undefined" && document.referrer) {
      refHost = new URL(document.referrer).hostname.toLowerCase();
    }
  } catch {
    refHost = "";
  }

  const classified = classifyReferrerHost(refHost);
  const utmSource = params.get("utm_source")?.trim() || undefined;
  const utmMedium = params.get("utm_medium")?.trim() || undefined;
  const utmCampaign = params.get("utm_campaign")?.trim() || undefined;
  const utmContent = params.get("utm_content")?.trim() || undefined;
  const utmTerm = params.get("utm_term")?.trim() || undefined;
  const refCode = params.get("ref")?.trim() || undefined;

  if (existing && !utmSource && !utmCampaign && !refCode) {
    return existing;
  }

  const next: StoredSeoAttribution = {
    ...(existing ?? {}),
    landing_path: existing?.landing_path ?? cleanPath,
    referrer_host: existing?.referrer_host ?? (refHost || undefined),
    channel: existing?.channel ?? classified.channel,
    utm_source: utmSource ?? existing?.utm_source ?? (classified.channel !== "direct" ? classified.sourceLabel : undefined),
    utm_medium:
      utmMedium ??
      existing?.utm_medium ??
      (classified.channel === "ai_search"
        ? "geo"
        : classified.channel === "organic_search"
          ? "organic"
          : classified.channel !== "direct"
            ? classified.channel
            : undefined),
    utm_campaign: utmCampaign ?? existing?.utm_campaign,
    utm_content: utmContent ?? existing?.utm_content,
    utm_term: utmTerm ?? existing?.utm_term,
    ref_code: refCode ?? existing?.ref_code,
    captured_at: existing?.captured_at ?? new Date().toISOString(),
  };

  try {
    window.sessionStorage.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota / private mode errors
  }

  if (!existing && (classified.channel === "ai_search" || classified.channel === "organic_search")) {
    trackGaEvent("seo_first_touch_landing", {
      channel: classified.channel,
      source: classified.sourceLabel,
      landing_path: cleanPath,
    });
  }

  return next;
}

interface SignupIntentLinkOptions {
  handle?: string;
  plan?: "starter" | "global" | "growth" | "studio" | "enterprise" | string;
  archetype?: "business" | "artist" | "creator" | "publisher" | string;
  theme?: string;
  intent?: "player" | "creator" | "merchant";
  returnTo?: string;
  source: string;
  medium?: string;
  campaign?: string;
  content?: string;
}

export function buildAttributedSignupUrl(opts: SignupIntentLinkOptions): string {
  const qs = new URLSearchParams();
  qs.set("tab", "signup");

  const normalizedHandle = opts.handle ? normalizeHandleInput(opts.handle) : "";
  if (normalizedHandle) qs.set("handle", normalizedHandle);
  if (opts.plan) qs.set("plan", opts.plan);
  if (opts.archetype) qs.set("archetype", opts.archetype);
  if (opts.theme) qs.set("theme", opts.theme);
  if (opts.intent) qs.set("intent", opts.intent);
  if (opts.returnTo && opts.returnTo.startsWith("/") && !opts.returnTo.startsWith("//")) {
    qs.set("returnTo", opts.returnTo);
  }

  const stored = loadStoredSeoAttribution();
  qs.set("utm_source", stored?.utm_source || opts.source);
  qs.set("utm_medium", stored?.utm_medium || opts.medium || "pseo");
  if (opts.campaign || stored?.utm_campaign) {
    qs.set("utm_campaign", opts.campaign || stored?.utm_campaign || "");
  }
  if (opts.content || stored?.landing_path) {
    qs.set("utm_content", opts.content || stored?.landing_path || "");
  }
  if (stored?.ref_code) {
    qs.set("ref", stored.ref_code);
  }
  return `${ROUTES.consoleAuth}?${qs.toString()}`;
}

export function trackSeoConversionClick(params: {
  surface: string;
  campaign: string;
  ctaLabel: string;
  plan?: string;
  archetype?: string;
  handleProvided?: boolean;
}): void {
  const stored = loadStoredSeoAttribution();
  trackGaEvent("seo_signup_cta_click", {
    surface: params.surface,
    campaign: params.campaign,
    cta_label: params.ctaLabel,
    plan: params.plan,
    archetype: params.archetype,
    handle_provided: Boolean(params.handleProvided),
    first_touch_channel: stored?.channel || "direct",
    first_touch_source: stored?.utm_source || "direct",
  });
}
