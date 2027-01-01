// [LAYER: UI]
import { writeStorageJson } from "./ops-storage-helpers.ts";

export type MicroAppAgeRating = "4+" | "9+" | "12+" | "17+";
export type MicroAppDataCollection = "none" | "session_only" | "account_email";
export type MicroAppNetworkAccess = "sandbox_offline" | "disclosed_api";
type MicroAppSourceMode = "github" | "inline";

export interface MicroAppDraft {
  sourceMode: MicroAppSourceMode;
  appProductId: string;
  pricingMode?: "create_new" | "existing" | "free";
  priceDollars?: string;
  compareAtDollars?: string;
  publishStatus?: "published" | "draft";
  repoFullName: string;
  gitRef: string;
  rootDir: string;
  connectionId: string;
  inlineEntryPath: string;
  inlineEntryCode: string;
  companionPath: string;
  companionCode: string;
  displayName: string;
  tagline: string;
  description: string;
  iconUrl: string;
  splashscreenUrl: string;
  supportUrl: string;
  appCategory: string;
  privacyPolicyUrl: string;
  dataCollection: MicroAppDataCollection;
  dataSharingThirdParty: boolean;
  networkAccess: MicroAppNetworkAccess;
  privacyAck: boolean;
  ageRating: MicroAppAgeRating;
  hasUgc: boolean;
  hasInAppPurchases: boolean;
  hasExternalLinks: boolean;
  exportComplianceAck: boolean;
  noMalwareAck: boolean;
  ipOwnershipAck: boolean;
  noOffPlatformPayAck: boolean;
}

interface PublishedMicroAppMeta {
  appId: string;
  productId: string;
  displayName?: string;
  tagline?: string;
  description?: string;
  iconUrl?: string;
  splashscreenUrl?: string;
  supportUrl?: string;
  category?: string;
  privacyPolicyUrl?: string;
  dataCollection?: MicroAppDataCollection;
  dataSharingThirdParty?: boolean;
  networkAccess?: MicroAppNetworkAccess;
  ageRating?: MicroAppAgeRating;
  updatedAt: string;
}

export const DEFAULT_MICROAPP_DRAFT: MicroAppDraft = {
  sourceMode: "github",
  appProductId: "prod_microapp_1",
  pricingMode: "free",
  priceDollars: "4.99",
  compareAtDollars: "",
  publishStatus: "published",
  repoFullName: "",
  gitRef: "main",
  rootDir: "",
  connectionId: "",
  inlineEntryPath: "index.html",
  inlineEntryCode: "",
  companionPath: "",
  companionCode: "",
  displayName: "",
  tagline: "",
  description: "",
  iconUrl: "",
  splashscreenUrl: "",
  supportUrl: "",
  appCategory: "utility",
  privacyPolicyUrl: "",
  dataCollection: "none",
  dataSharingThirdParty: false,
  networkAccess: "sandbox_offline",
  privacyAck: false,
  ageRating: "4+",
  hasUgc: false,
  hasInAppPurchases: false,
  hasExternalLinks: false,
  exportComplianceAck: false,
  noMalwareAck: false,
  ipOwnershipAck: false,
  noOffPlatformPayAck: false,
};

function draftStorageKey(slug: string): string {
  return `galx_microapp_release_draft_${slug}`;
}

function publishedMetaStorageKey(slug: string): string {
  return `galx_microapp_published_meta_${slug}`;
}

export function loadMicroAppDraft(slug: string): MicroAppDraft {
  if (!slug || typeof window === "undefined") return DEFAULT_MICROAPP_DRAFT;
  try {
    const raw = window.sessionStorage.getItem(draftStorageKey(slug));
    if (!raw) return DEFAULT_MICROAPP_DRAFT;
    return { ...DEFAULT_MICROAPP_DRAFT, ...(JSON.parse(raw) as Partial<MicroAppDraft>) };
  } catch {
    return DEFAULT_MICROAPP_DRAFT;
  }
}

export function saveMicroAppDraft(slug: string, draft: MicroAppDraft): void {
  if (!slug) return;
  writeStorageJson(draftStorageKey(slug), draft, "sessionStorage");
}

export function clearMicroAppDraft(slug: string): void {
  if (!slug || typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(draftStorageKey(slug));
  } catch {
    // ignore
  }
}

export function savePublishedMicroAppMeta(slug: string, meta: PublishedMicroAppMeta): void {
  if (!slug || typeof window === "undefined") return;
  try {
    const existing = loadPublishedMicroAppMap(slug);
    existing[meta.appId] = meta;
    window.localStorage.setItem(publishedMetaStorageKey(slug), JSON.stringify(existing));
  } catch {
    // ignore quota errors
  }
}

function loadPublishedMicroAppMap(
  slug: string,
): Record<string, PublishedMicroAppMeta> {
  if (!slug || typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(publishedMetaStorageKey(slug));
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, PublishedMicroAppMeta>;
  } catch {
    return {};
  }
}

export function findPublishedMicroAppMeta(
  slug: string,
  appId: string,
  productId: string,
): PublishedMicroAppMeta | null {
  const map = loadPublishedMicroAppMap(slug);
  if (map[appId]) return map[appId];
  return Object.values(map).find((m) => m.productId === productId) ?? null;
}

export function formatAgeRatingLabel(rating?: MicroAppAgeRating): string {
  switch (rating) {
    case "9+":
      return "9+";
    case "12+":
      return "12+ Teen";
    case "17+":
      return "17+ Mature";
    default:
      return "4+ Everyone";
  }
}

export function formatDataCollectionLabel(mode?: MicroAppDataCollection): string {
  switch (mode) {
    case "session_only":
      return "Ephemeral session input only";
    case "account_email":
      return "Storefront account email";
    default:
      return "No data collected";
  }
}

const RE_VALID_REPO_SEGMENT = /^[A-Za-z0-9._-]+$/;

/** Validates GitHub `owner/repo` slug format cleanly on the client before preflight/sync. */
export function isValidGitHubRepoSlug(raw: string): boolean {
  const parts = raw.trim().split("/");
  if (parts.length !== 2) return false;
  return parts.every(
    (seg) =>
      seg.length > 0 &&
      seg !== "." &&
      seg !== ".." &&
      !seg.includes("..") &&
      RE_VALID_REPO_SEGMENT.test(seg),
  );
}

/** Formats bundle byte sizes with crisp tabular precision for developer sync budgets. */
export function formatBundleBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

interface ParsedGitHubRepoInput {
  repoFullName: string;
  gitRef?: string;
  rootDir?: string;
}

/**
 * Parses pasted GitHub repository inputs (`owner/repo`, `https://github.com/owner/repo`,
 * `https://github.com/owner/repo/tree/<ref>/<subdir>`, or `git@github.com:owner/repo.git`)
 * into validated repository, branch, and project directory fields.
 */
export function parseGitHubRepoUrl(raw: string): ParsedGitHubRepoInput | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (isValidGitHubRepoSlug(trimmed)) {
    return { repoFullName: trimmed };
  }

  const sshMatch = /^git@github\.com:([A-Za-z0-9._-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?$/i.exec(
    trimmed,
  );
  if (sshMatch) {
    const slug = `${sshMatch[1]}/${sshMatch[2]}`;
    return isValidGitHubRepoSlug(slug) ? { repoFullName: slug } : null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed.startsWith("github.com/") ? `https://${trimmed}` : trimmed);
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  if (host !== "github.com" && host !== "www.github.com") return null;

  const parts = parsed.pathname
    .split("/")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length < 2) return null;

  const owner = parts[0];
  const repo = parts[1].replace(/\.git$/i, "");
  const slug = `${owner}/${repo}`;
  if (!isValidGitHubRepoSlug(slug)) return null;

  if (parts.length >= 4 && (parts[2] === "tree" || parts[2] === "blob")) {
    const gitRef = decodeURIComponent(parts[3]);
    const rest = parts.slice(4).map((s) => decodeURIComponent(s));
    const dirParts = parts[2] === "blob" ? rest.slice(0, -1) : rest;
    const safeDir = dirParts.every(
      (s) => s.length > 0 && s !== "." && s !== ".." && !s.includes("\\") && !s.startsWith("-"),
    )
      ? dirParts.join("/")
      : "";
    return {
      repoFullName: slug,
      gitRef: gitRef || undefined,
      rootDir: safeDir || undefined,
    };
  }

  return { repoFullName: slug };
}
