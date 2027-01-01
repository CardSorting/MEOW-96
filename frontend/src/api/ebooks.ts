// [LAYER: UI]
import { onCacheInvalidation } from "./cache-bus.ts";
import { bytesToBase64, type DigitalEntitlementRecord, viewerHeaders } from "./digital.ts";
import {
  apiFetch,
  apiPostJson,
  fetchCachedDigitalManifest,
  resolveBackendPath,
  resolveCredentialsMode,
  siteApiMutate,
} from "./http.ts";
import { loadSettings } from "../lib/storage.ts";

export type EbookFormat = "pdf" | "epub";
export type EbookPublishStatus = "draft" | "published" | "archived";

interface EbookChapterSummary {
  index: number;
  id: string;
  title: string;
  href: string;
  wordCount: number;
}

export interface EbookRecord {
  ebookId: string;
  tenantId: string;
  storeId: string;
  productId?: string | null;
  title: string;
  subtitle: string;
  author: string;
  description: string;
  language: string;
  isbn: string;
  format: EbookFormat;
  status: EbookPublishStatus;
  coverUrl?: string | null;
  filename: string;
  contentType: string;
  sizeBytes: number;
  sha256Hex: string;
  r2Key: string;
  cdnPath: string;
  pageCount: number;
  chapters: EbookChapterSummary[];
  isFree: boolean;
  previewChapters: number;
  allowDownload: boolean;
  createdAt: string;
  updatedAt: string;
  publishedAt?: string | null;
}

export interface EbookStoreSettings {
  enabled: boolean;
  showInNav: boolean;
  allowDownloadsDefault: boolean;
  defaultReaderTheme: string;
  defaultPreviewChapters: number;
}

export interface EbookReadingProgress {
  ebookId: string;
  viewerKey: string;
  chapterIndex: number;
  pdfPage: number;
  percent: number;
  bookmarks: string[];
  readerTheme: string;
  fontSizePx: number;
  updatedAt: string;
}

interface EbookOverviewResponse {
  slug: string;
  settings: EbookStoreSettings;
  ebooks: EbookRecord[];
}

export interface EbookCatalogResponse {
  slug: string;
  enabled: boolean;
  settings: EbookStoreSettings;
  ebooks: EbookRecord[];
  entitlements: DigitalEntitlementRecord[];
  progress: EbookReadingProgress[];
}

interface EbookManifestResponse {
  ebook: EbookRecord;
  unlocked: boolean;
  allowDownload: boolean;
  savedProgress?: EbookReadingProgress | null;
}

export interface EbookChapterResponse {
  title: string;
  html: string;
  css: string;
}

export function getMerchantEbooks(slug: string): Promise<EbookOverviewResponse> {
  return apiFetch<EbookOverviewResponse>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/ebooks`,
    { method: "GET" },
  );
}

const EBOOK_CACHE_TTL_MS = 15_000;
const ebookCatalogCache = new Map<string, { expiresAt: number; data: EbookCatalogResponse }>();
const ebookManifestCache = new Map<string, { expiresAt: number; data: EbookManifestResponse }>();

function invalidateEbooksCache(slug?: string): void {
  if (!slug) {
    ebookCatalogCache.clear();
    ebookManifestCache.clear();
    return;
  }
  const prefix = `${slug}::`;
  for (const key of ebookCatalogCache.keys()) {
    if (key.startsWith(prefix)) ebookCatalogCache.delete(key);
  }
  for (const key of ebookManifestCache.keys()) {
    if (key.startsWith(prefix)) ebookManifestCache.delete(key);
  }
}

onCacheInvalidation("ebooks", (slug) => invalidateEbooksCache(slug));
onCacheInvalidation("session", () => invalidateEbooksCache());

export function updateEbookSettings(
  slug: string,
  payload: Partial<EbookStoreSettings>,
): Promise<EbookStoreSettings> {
  return siteApiMutate(slug, "/digital/ebooks/settings", "PUT", invalidateEbooksCache, payload);
}

export async function uploadEbookToGalx(
  slug: string,
  file: File,
  meta: {
    title?: string;
    subtitle?: string;
    author?: string;
    description?: string;
    language?: string;
    isbn?: string;
    productId?: string;
    coverUrl?: string;
    isFree?: boolean;
    previewChapters?: number;
    allowDownload?: boolean;
    status?: EbookPublishStatus;
  },
): Promise<EbookRecord> {
  const lower = file.name.toLowerCase();
  if (!lower.endsWith(".pdf") && !lower.endsWith(".epub")) {
    throw new Error("Supported eBook formats: PDF (.pdf) or EPUB (.epub).");
  }
  if (file.size === 0 || file.size > 24 * 1024 * 1024) {
    throw new Error("eBook file must be between 1 byte and 24 MiB.");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const res = await apiFetch<EbookRecord>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/ebooks/upload`,
    {
      method: "POST",
      timeoutMs: 20_000,
      body: JSON.stringify({
        filename: file.name,
        contentType: file.type || undefined,
        contentBase64: bytesToBase64(bytes),
        ...meta,
      }),
    },
  );
  invalidateEbooksCache(slug);
  return res;
}

export async function publishManuscriptEbook(
  slug: string,
  payload: {
    title: string;
    subtitle?: string;
    author: string;
    description?: string;
    language?: string;
    isbn?: string;
    format: EbookFormat;
    chapters: { title: string; body: string }[];
    productId?: string;
    coverUrl?: string;
    isFree?: boolean;
    previewChapters?: number;
    allowDownload?: boolean;
    status?: EbookPublishStatus;
  },
): Promise<EbookRecord> {
  const res = await apiPostJson<EbookRecord>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/ebooks/publish`,
    payload,
    { timeoutMs: 20_000 },
  );
  invalidateEbooksCache(slug);
  return res;
}

export function updateEbookMetadata(
  slug: string,
  ebookId: string,
  payload: Partial<{
    title: string;
    subtitle: string;
    author: string;
    description: string;
    language: string;
    isbn: string;
    productId: string;
    coverUrl: string;
    isFree: boolean;
    previewChapters: number;
    allowDownload: boolean;
    status: EbookPublishStatus;
  }>,
): Promise<EbookRecord> {
  return siteApiMutate(slug, `/digital/ebooks/${encodeURIComponent(ebookId)}`, "PATCH", invalidateEbooksCache, payload);
}

export function deleteEbook(slug: string, ebookId: string): Promise<void> {
  return siteApiMutate(slug, `/digital/ebooks/${encodeURIComponent(ebookId)}`, "DELETE", invalidateEbooksCache);
}

export async function getPublicEbookCatalog(slug: string): Promise<EbookCatalogResponse> {
  const hdrs = viewerHeaders(slug);
  const vk =
    hdrs["x-portal-token"] || hdrs["x-cart-token"] || hdrs["x-viewer-key"] || "anon";
  const cacheKey = `${slug}::${vk}`;
  if (typeof window !== "undefined") {
    const cached = ebookCatalogCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.data;
    }
  }
  const data = await apiFetch<EbookCatalogResponse>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/ebooks/catalog`,
    { method: "GET", requireAuth: false, headers: hdrs },
  );
  if (typeof window !== "undefined") {
    ebookCatalogCache.set(cacheKey, { data, expiresAt: Date.now() + EBOOK_CACHE_TTL_MS });
  }
  return data;
}

export async function getEbookManifest(
  slug: string,
  ebookId: string,
  useMerchantAuth = false,
): Promise<EbookManifestResponse> {
  return fetchCachedDigitalManifest(
    slug,
    ebookId,
    "ebooks",
    useMerchantAuth,
    ebookManifestCache,
    EBOOK_CACHE_TTL_MS,
    viewerHeaders,
  );
}

export function getEbookChapter(
  slug: string,
  ebookId: string,
  chapterIdx: number,
  useMerchantAuth = false,
): Promise<EbookChapterResponse> {
  return apiFetch<EbookChapterResponse>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/ebooks/${encodeURIComponent(ebookId)}/chapters/${chapterIdx}`,
    {
      method: "GET",
      requireAuth: useMerchantAuth,
      headers: useMerchantAuth ? {} : viewerHeaders(slug),
    },
  );
}

export async function saveEbookProgress(
  slug: string,
  ebookId: string,
  payload: Partial<Omit<EbookReadingProgress, "ebookId" | "viewerKey" | "updatedAt">>,
): Promise<EbookReadingProgress> {
  const res = await apiPostJson<EbookReadingProgress>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/ebooks/${encodeURIComponent(ebookId)}/progress`,
    payload,
    { requireAuth: false, headers: viewerHeaders(slug) },
  );
  invalidateEbooksCache(slug);
  return res;
}

/** Streams PDF/EPUB binary via header-based auth/viewer tokens into an isolated Blob URL. */
export async function fetchEbookFileBlobUrl(
  slug: string,
  ebookId: string,
  options?: { downloadToken?: string; useMerchantAuth?: boolean; download?: boolean },
): Promise<string> {
  const settings = loadSettings();
  const headers: Record<string, string> = options?.useMerchantAuth
    ? settings.bearerToken
      ? { Authorization: `Bearer ${settings.bearerToken}` }
      : {}
    : viewerHeaders(slug);
  if (options?.downloadToken) {
    headers["x-download-token"] = options.downloadToken;
  }
  const suffix = options?.download ? "?download=1" : "";
  const url = resolveBackendPath(
    `/v1/cms/sites/${encodeURIComponent(slug)}/cdn/ebooks/${encodeURIComponent(ebookId)}/file${suffix}`,
  );
  const res = await fetch(url, { method: "GET", headers, credentials: resolveCredentialsMode(url) });
  if (!res.ok) {
    throw new Error(`Unable to load eBook stream (HTTP ${res.status})`);
  }
  const buf = await res.arrayBuffer();
  const hdr = new Uint8Array(buf.slice(0, 5));
  const isPdf =
    hdr.length >= 5 &&
    hdr[0] === 0x25 &&
    hdr[1] === 0x50 &&
    hdr[2] === 0x44 &&
    hdr[3] === 0x46 &&
    hdr[4] === 0x2d;
  const isEpub =
    hdr.length >= 4 &&
    hdr[0] === 0x50 &&
    hdr[1] === 0x4b &&
    hdr[2] === 0x03 &&
    hdr[3] === 0x04;
  if (!isPdf && !isEpub) {
    throw new Error("Invalid eBook payload (expected PDF or EPUB)");
  }
  const mime = isEpub ? "application/epub+zip" : "application/pdf";
  const blob = new Blob([buf], { type: mime });
  return URL.createObjectURL(blob);
}
