// [LAYER: UI]
import { onCacheInvalidation } from "./cache-bus.ts";
import { type DigitalEntitlementRecord, viewerHeaders } from "./digital.ts";
import { parseSseFrame } from "./digital-stream.ts";
import {
  ApiError,
  apiFetch,
  fetchCachedDigitalManifest,
  parseRetryAfterHeader,
  resolveBackendPath,
  resolveCredentialsMode,
  siteApiMutate,
} from "./http.ts";
import { generateIdempotencyKey } from "./work-coordination.ts";
import { loadSettings } from "../lib/storage.ts";
import type {
  AlbumReleaseType,
  MediaAlbumRecord,
  MediaPlaybackProgress,
  MediaPlaylistRecord,
  MediaPublishStatus,
  MediaRecord,
  MediaStoreSettings,
  VideoQualityPreset,
} from "../types/media.ts";

export type {
  AlbumReleaseType,
  MediaAlbumRecord,
  MediaKind,
  MediaPlaybackProgress,
  MediaPlaylistRecord,
  MediaProcessingStats,
  MediaPublishStatus,
  MediaRecord,
  MediaStoreSettings,
  VideoQualityPreset,
} from "../types/media.ts";

export interface MediaCapabilities {
  hasFfmpeg: boolean;
  hasFfprobe: boolean;
  videoCompressionAvailable: boolean;
  autoPreviewAvailable: boolean;
  maxRawUploadBytes: number;
  maxConcurrentTranscodes: number;
  supportedAudioFormats: string[];
  supportedVideoFormats: string[];
}

export interface MediaOverviewResponse {
  slug: string;
  settings: MediaStoreSettings;
  media: MediaRecord[];
  albums?: MediaAlbumRecord[];
  playlists?: MediaPlaylistRecord[];
  capabilities: MediaCapabilities;
}

export interface ListenerPlaylistRecord {
  id: string;
  title: string;
  description: string;
  trackIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ListenerLibraryResponse {
  slug?: string;
  synced: boolean;
  likedTrackIds: string[];
  playlists: ListenerPlaylistRecord[];
  updatedAt?: string;
}

export interface MediaCatalogResponse {
  slug: string;
  enabled: boolean;
  settings: MediaStoreSettings;
  media: MediaRecord[];
  albums?: MediaAlbumRecord[];
  playlists?: MediaPlaylistRecord[];
  entitlements: DigitalEntitlementRecord[];
  unlockedMediaIds: string[];
  progress: MediaPlaybackProgress[];
  listenerLibrary?: ListenerLibraryResponse;
}

export interface MediaManifestResponse {
  media: MediaRecord;
  unlocked: boolean;
  allowDownload: boolean;
  streamUrl?: string | null;
  previewUrl?: string | null;
  posterUrl?: string | null;
  savedProgress?: MediaPlaybackProgress | null;
}

export interface MediaUploadStage {
  stage: string;
  detail?: string;
  elapsedMs?: number;
}

export interface MediaUploadOptions {
  title?: string;
  artist?: string;
  album?: string;
  genre?: string;
  description?: string;
  tags?: string[];
  productId?: string;
  coverUrl?: string;
  isFree?: boolean;
  allowDownload?: boolean;
  generatePreview?: boolean;
  autoCompress?: boolean;
  qualityPreset?: VideoQualityPreset;
  previewStartSecs?: number;
  previewDurationSecs?: number;
  verifyQuality?: boolean;
  status?: MediaPublishStatus;
  idempotencyKey?: string;
  signal?: AbortSignal;
  onStage?: (stage: MediaUploadStage) => void;
}

export const MAX_RAW_MEDIA_BYTES = 128 * 1024 * 1024;

export function getMerchantMedia(slug: string): Promise<MediaOverviewResponse> {
  return apiFetch<MediaOverviewResponse>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/media`,
    { method: "GET" },
  );
}

const MEDIA_CACHE_TTL_MS = 15_000;
let mediaInvalidationEpoch = 0;
const mediaCatalogCache = new Map<string, { expiresAt: number; data: MediaCatalogResponse }>();
const mediaManifestCache = new Map<string, { expiresAt: number; data: MediaManifestResponse }>();
const inFlightMediaCatalog = new Map<string, Promise<MediaCatalogResponse>>();

export function invalidateMediaCache(slug?: string): void {
  mediaInvalidationEpoch += 1;
  if (!slug) {
    mediaCatalogCache.clear();
    mediaManifestCache.clear();
    inFlightMediaCatalog.clear();
    return;
  }
  const prefix = `${slug}::`;
  for (const key of mediaCatalogCache.keys()) {
    if (key.startsWith(prefix)) mediaCatalogCache.delete(key);
  }
  for (const key of mediaManifestCache.keys()) {
    if (key.startsWith(prefix)) mediaManifestCache.delete(key);
  }
  for (const key of inFlightMediaCatalog.keys()) {
    if (key.startsWith(prefix)) inFlightMediaCatalog.delete(key);
  }
}

onCacheInvalidation("media", (slug) => invalidateMediaCache(slug));
onCacheInvalidation("session", () => invalidateMediaCache());

function patchMediaProgressInCache(
  slug: string,
  mediaId: string,
  progressEntry: MediaPlaybackProgress,
): void {
  const catalogPrefix = `${slug}::`;
  for (const [key, entry] of mediaCatalogCache.entries()) {
    if (!key.startsWith(catalogPrefix)) continue;
    const prev = entry.data.progress ?? [];
    const idx = prev.findIndex((p) => p.mediaId === mediaId);
    const nextProgress =
      idx >= 0
        ? prev.map((p, i) => (i === idx ? progressEntry : p))
        : [...prev, progressEntry];
    entry.data = { ...entry.data, progress: nextProgress };
  }
  const manifestPrefix = `${slug}::${mediaId}::`;
  for (const [key, entry] of mediaManifestCache.entries()) {
    if (!key.startsWith(manifestPrefix)) continue;
    entry.data = { ...entry.data, savedProgress: progressEntry };
  }
}

export function updateMediaSettings(
  slug: string,
  payload: Partial<MediaStoreSettings>,
): Promise<MediaStoreSettings> {
  return siteApiMutate(slug, "/digital/media/settings", "PUT", invalidateMediaCache, payload);
}

/** Streams a raw Audio or Video File directly without base64 bloat, triggering backend compression & preview generation. */
export async function uploadMediaRaw(
  slug: string,
  file: File,
  options: MediaUploadOptions = {},
): Promise<MediaRecord> {
  if (file.size === 0 || file.size > MAX_RAW_MEDIA_BYTES) {
    throw new Error("Media file must be between 1 byte and 128 MiB.");
  }
  const params = new URLSearchParams();
  params.set("filename", file.name || "upload.bin");
  if (file.type) params.set("contentType", file.type);
  if (options.title?.trim()) params.set("title", options.title.trim());
  if (options.artist?.trim()) params.set("artist", options.artist.trim());
  if (options.album?.trim()) params.set("album", options.album.trim());
  if (options.genre?.trim()) params.set("genre", options.genre.trim());
  if (options.description?.trim()) params.set("description", options.description.trim());
  if (options.tags?.length) params.set("tags", options.tags.join(","));
  if (options.productId?.trim()) params.set("productId", options.productId.trim());
  if (options.coverUrl?.trim()) params.set("coverUrl", options.coverUrl.trim());
  if (options.isFree !== undefined) params.set("isFree", String(options.isFree));
  if (options.allowDownload !== undefined) params.set("allowDownload", String(options.allowDownload));
  if (options.generatePreview !== undefined) params.set("generatePreview", String(options.generatePreview));
  if (options.autoCompress !== undefined) params.set("autoCompress", String(options.autoCompress));
  if (options.qualityPreset) params.set("qualityPreset", options.qualityPreset);
  if (options.previewStartSecs !== undefined) params.set("previewStartSecs", String(options.previewStartSecs));
  if (options.previewDurationSecs !== undefined) {
    params.set("previewDurationSecs", String(options.previewDurationSecs));
  }
  if (options.verifyQuality !== undefined) params.set("verifyQuality", String(options.verifyQuality));
  if (options.status) params.set("status", options.status);
  if (options.onStage) params.set("stream", "1");

  const settings = loadSettings();
  const idem =
    options.idempotencyKey?.trim() ||
    generateIdempotencyKey("media-up", `${file.name || "bin"}-${file.size}`);
  const headers: Record<string, string> = {
    "Content-Type": file.type || "application/octet-stream",
    "X-Media-Filename": encodeURIComponent(file.name || "upload.bin"),
    "Idempotency-Key": idem,
  };
  if (options.onStage) {
    headers.Accept = "text/event-stream, application/json";
  }
  if (settings.bearerToken) {
    headers.Authorization = `Bearer ${settings.bearerToken}`;
  }

  const uploadUrl = resolveBackendPath(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/media/upload-raw?${params.toString()}`,
  );
  const timeoutSignal = AbortSignal.timeout(120_000);
  const signal =
    options.signal && typeof AbortSignal.any === "function"
      ? AbortSignal.any([options.signal, timeoutSignal])
      : (options.signal ?? timeoutSignal);
  const res = await fetch(
    uploadUrl,
    {
      method: "POST",
      headers,
      body: file,
      credentials: resolveCredentialsMode(uploadUrl),
      signal,
    },
  );
  if (!res.ok) {
    const text = await res.text();
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = text;
    }
    const rawErr = (parsed as { error?: unknown } | null)?.error;
    const errObj =
      typeof rawErr === "object" && rawErr !== null
        ? (rawErr as { message?: string; code?: string; retry_jitter_ms?: number })
        : undefined;
    const errStr = typeof rawErr === "string" && rawErr.trim() ? rawErr.trim() : undefined;
    throw new ApiError(
      errStr ??
        errObj?.message ??
        (typeof parsed === "string" && parsed ? parsed : `Upload failed (${res.status})`),
      res.status,
      errObj?.code,
      parsed,
      parseRetryAfterHeader(res.headers.get("retry-after")),
      res.headers.get("x-request-id")?.trim() || undefined,
      undefined,
      res.status === 429 || res.status === 503,
      errObj?.retry_jitter_ms,
    );
  }

  const ct = (res.headers.get("content-type") ?? "").toLowerCase();
  if (ct.includes("text/event-stream") && res.body) {
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let finalRecord: MediaRecord | null = null;
    const consumeFrame = (frame: string) => {
      const ev = parseSseFrame(frame);
      if (!ev) return;
      let payload: unknown;
      try {
        payload = JSON.parse(ev.data);
      } catch {
        payload = ev.data;
      }
      if (ev.event === "stage" && payload && typeof payload === "object") {
        options.onStage?.(payload as MediaUploadStage);
        return;
      }
      if (ev.event === "error") {
        const msg =
          payload && typeof payload === "object" && "error" in payload
            ? String((payload as { error?: unknown }).error ?? "Media upload failed")
            : "Media upload failed";
        throw new ApiError(msg, 500);
      }
      if (ev.event === "done" && payload && typeof payload === "object") {
        const rec =
          "record" in payload
            ? (payload as { record: MediaRecord }).record
            : (payload as MediaRecord);
        finalRecord = rec;
      }
    };
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
      let idx = buffer.indexOf("\n\n");
      while (idx !== -1) {
        consumeFrame(buffer.slice(0, idx));
        buffer = buffer.slice(idx + 2);
        idx = buffer.indexOf("\n\n");
      }
    }
    if (buffer.trim()) consumeFrame(buffer.trim());
    if (!finalRecord) {
      throw new ApiError("Media upload stream ended before returning record", 502);
    }
    invalidateMediaCache(slug);
    return finalRecord;
  }

  const parsed = (await res.json()) as MediaRecord;
  invalidateMediaCache(slug);
  return parsed;
}

export function updateMediaMetadata(
  slug: string,
  mediaId: string,
  payload: Partial<{
    title: string;
    artist: string;
    album: string;
    genre: string;
    description: string;
    tags: string[];
    productId: string;
    coverUrl: string;
    isFree: boolean;
    allowDownload: boolean;
    previewEnabled: boolean;
    previewStartSecs: number;
    previewDurationSecs: number;
    status: MediaPublishStatus;
  }>,
): Promise<MediaRecord> {
  return siteApiMutate(slug, `/digital/media/${encodeURIComponent(mediaId)}`, "PATCH", invalidateMediaCache, payload, { timeoutMs: 60_000 });
}

export function regenerateMediaPreview(
  slug: string,
  mediaId: string,
  payload?: { previewStartSecs?: number; previewDurationSecs?: number },
): Promise<MediaRecord> {
  return siteApiMutate(slug, `/digital/media/${encodeURIComponent(mediaId)}/regenerate-preview`, "POST", invalidateMediaCache, payload ?? {}, { timeoutMs: 60_000 });
}

export function deleteMediaItem(slug: string, mediaId: string): Promise<void> {
  return siteApiMutate(slug, `/digital/media/${encodeURIComponent(mediaId)}`, "DELETE", invalidateMediaCache);
}

export interface UpsertAlbumPayload {
  title: string;
  artist?: string;
  releaseType?: AlbumReleaseType;
  releaseDate?: string;
  genre?: string;
  description?: string;
  linerNotes?: string;
  credits?: string;
  labelName?: string;
  catalogNumber?: string;
  coverUrl?: string;
  productId?: string;
  trackIds?: string[];
  tags?: string[];
  isFree?: boolean;
  explicit?: boolean;
  featured?: boolean;
  status?: MediaPublishStatus;
}

export async function createMediaAlbum(
  slug: string,
  payload: UpsertAlbumPayload,
): Promise<MediaAlbumRecord> {
  const res = await apiFetch<MediaAlbumRecord>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/media/albums`,
    { method: "POST", body: JSON.stringify(payload) },
  );
  invalidateMediaCache(slug);
  return res;
}

export async function updateMediaAlbum(
  slug: string,
  albumId: string,
  payload: Partial<UpsertAlbumPayload>,
): Promise<MediaAlbumRecord> {
  const res = await apiFetch<MediaAlbumRecord>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/media/albums/${encodeURIComponent(albumId)}`,
    { method: "PATCH", body: JSON.stringify(payload) },
  );
  invalidateMediaCache(slug);
  return res;
}

export async function deleteMediaAlbum(slug: string, albumId: string): Promise<void> {
  await apiFetch<void>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/media/albums/${encodeURIComponent(albumId)}`,
    { method: "DELETE" },
  );
  invalidateMediaCache(slug);
}

export interface UpsertPlaylistPayload {
  title: string;
  curator?: string;
  description?: string;
  mood?: string;
  coverUrl?: string;
  trackIds?: string[];
  tags?: string[];
  featured?: boolean;
  pinned?: boolean;
  status?: MediaPublishStatus;
}

export async function createMediaPlaylist(
  slug: string,
  payload: UpsertPlaylistPayload,
): Promise<MediaPlaylistRecord> {
  const res = await apiFetch<MediaPlaylistRecord>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/media/playlists`,
    { method: "POST", body: JSON.stringify(payload) },
  );
  invalidateMediaCache(slug);
  return res;
}

export async function updateMediaPlaylist(
  slug: string,
  playlistId: string,
  payload: Partial<UpsertPlaylistPayload>,
): Promise<MediaPlaylistRecord> {
  const res = await apiFetch<MediaPlaylistRecord>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/media/playlists/${encodeURIComponent(playlistId)}`,
    { method: "PATCH", body: JSON.stringify(payload) },
  );
  invalidateMediaCache(slug);
  return res;
}

export async function deleteMediaPlaylist(slug: string, playlistId: string): Promise<void> {
  await apiFetch<void>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/media/playlists/${encodeURIComponent(playlistId)}`,
    { method: "DELETE" },
  );
  invalidateMediaCache(slug);
}

export function getListenerMusicLibrary(slug: string): Promise<ListenerLibraryResponse> {
  return apiFetch<ListenerLibraryResponse>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/media/library`,
    { method: "GET", requireAuth: false, headers: viewerHeaders(slug) },
  );
}

export async function syncListenerMusicLibrary(
  slug: string,
  payload: { likedTrackIds: string[]; playlists: ListenerPlaylistRecord[] },
): Promise<ListenerLibraryResponse> {
  const res = await apiFetch<ListenerLibraryResponse>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/media/library/sync`,
    {
      method: "POST",
      requireAuth: false,
      headers: viewerHeaders(slug),
      body: JSON.stringify(payload),
    },
  );
  invalidateMediaCache(slug);
  return res;
}

export async function setListenerTrackLike(
  slug: string,
  mediaId: string,
  liked: boolean,
): Promise<{ mediaId: string; liked: boolean; likedTrackIds: string[] }> {
  const res = await apiFetch<{ mediaId: string; liked: boolean; likedTrackIds: string[] }>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/media/library/likes/${encodeURIComponent(mediaId)}`,
    {
      method: "PUT",
      requireAuth: false,
      headers: viewerHeaders(slug),
      body: JSON.stringify({ liked }),
    },
  );
  invalidateMediaCache(slug);
  return res;
}

export async function createListenerPlaylistApi(
  slug: string,
  payload: { title: string; description?: string; trackIds?: string[] },
): Promise<ListenerPlaylistRecord> {
  const res = await apiFetch<ListenerPlaylistRecord>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/media/library/playlists`,
    {
      method: "POST",
      requireAuth: false,
      headers: viewerHeaders(slug),
      body: JSON.stringify(payload),
    },
  );
  invalidateMediaCache(slug);
  return res;
}

export async function updateListenerPlaylistApi(
  slug: string,
  playlistId: string,
  payload: Partial<{ title: string; description: string; trackIds: string[] }>,
): Promise<ListenerPlaylistRecord> {
  const res = await apiFetch<ListenerPlaylistRecord>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/media/library/playlists/${encodeURIComponent(playlistId)}`,
    {
      method: "PATCH",
      requireAuth: false,
      headers: viewerHeaders(slug),
      body: JSON.stringify(payload),
    },
  );
  invalidateMediaCache(slug);
  return res;
}

export async function deleteListenerPlaylistApi(slug: string, playlistId: string): Promise<void> {
  await apiFetch<void>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/media/library/playlists/${encodeURIComponent(playlistId)}`,
    {
      method: "DELETE",
      requireAuth: false,
      headers: viewerHeaders(slug),
    },
  );
  invalidateMediaCache(slug);
}

export async function getPublicMediaCatalog(slug: string): Promise<MediaCatalogResponse> {
  const hdrs = viewerHeaders(slug);
  const vk =
    hdrs["x-portal-token"] || hdrs["x-cart-token"] || hdrs["x-viewer-key"] || "anon";
  const cacheKey = `${slug}::${vk}`;
  if (typeof window !== "undefined") {
    const cached = mediaCatalogCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.data;
    }
    const inflight = inFlightMediaCatalog.get(cacheKey);
    if (inflight) {
      return inflight;
    }
  }
  const capturedEpoch = mediaInvalidationEpoch;
  const reqPromise = apiFetch<MediaCatalogResponse>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/media/catalog`,
    { method: "GET", requireAuth: false, headers: hdrs },
  )
    .then((data) => {
      if (typeof window !== "undefined" && capturedEpoch === mediaInvalidationEpoch) {
        mediaCatalogCache.set(cacheKey, { data, expiresAt: Date.now() + MEDIA_CACHE_TTL_MS });
      }
      return data;
    })
    .finally(() => {
      if (inFlightMediaCatalog.get(cacheKey) === reqPromise) {
        inFlightMediaCatalog.delete(cacheKey);
      }
    });
  if (typeof window !== "undefined") {
    inFlightMediaCatalog.set(cacheKey, reqPromise);
  }
  return reqPromise;
}

export async function getMediaManifest(
  slug: string,
  mediaId: string,
  useMerchantAuth = false,
): Promise<MediaManifestResponse> {
  return fetchCachedDigitalManifest(
    slug,
    mediaId,
    "media",
    useMerchantAuth,
    mediaManifestCache,
    MEDIA_CACHE_TTL_MS,
    viewerHeaders,
  );
}

export async function saveMediaProgress(
  slug: string,
  mediaId: string,
  payload: { positionSecs: number; percent: number; completed?: boolean },
): Promise<MediaPlaybackProgress> {
  const res = await apiFetch<MediaPlaybackProgress>(
    `/v1/cms/sites/${encodeURIComponent(slug)}/digital/media/${encodeURIComponent(mediaId)}/progress`,
    {
      method: "POST",
      requireAuth: false,
      headers: viewerHeaders(slug),
      body: JSON.stringify(payload),
    },
  );
  patchMediaProgressInCache(slug, mediaId, res);
  return res;
}

export { buildMediaDownloadUrl, resolveMediaAssetUrl } from "../lib/music-helpers.ts";
