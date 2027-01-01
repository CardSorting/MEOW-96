// [LAYER: UI]
import { resolveBackendPath } from "../api/http.ts";
import type { AlbumReleaseType, MediaAlbumRecord, MediaRecord } from "../types/media.ts";
import { writeStorageJson } from "./ops-storage-helpers.ts";

export type RepeatMode = "off" | "all" | "one";

export interface QueueTrackItem {
  slug: string;
  mediaId: string;
  title: string;
  artist: string;
  album?: string;
  albumId?: string | null;
  coverUrl?: string | null;
  previewUrl?: string | null;
  streamUrl?: string | null;
  durationSecs: number;
  previewDurationSecs: number;
  waveformPeaks: number[];
  unlocked: boolean;
  allowDownload: boolean;
  downloadToken?: string;
  useMerchantAuth?: boolean;
  productId?: string | null;
  priceLabel?: string;
  contentType?: string;
  bitrateKbps?: number;
  sampleRateHz?: number | null;
}

export interface PersonalPlaylist {
  id: string;
  slug: string;
  title: string;
  description: string;
  trackIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ResolvedAlbumView {
  album: MediaAlbumRecord;
  tracks: MediaRecord[];
  totalDurationSecs: number;
  isVirtual: boolean;
  coverUrl: string | null;
}

export function formatTrackDuration(secs: number): string {
  if (!Number.isFinite(secs) || secs <= 0) return "0:00";
  const whole = Math.floor(secs);
  const hours = Math.floor(whole / 3600);
  const mins = Math.floor((whole % 3600) / 60);
  const rem = whole % 60;
  if (hours > 0) {
    return `${hours}:${mins.toString().padStart(2, "0")}:${rem.toString().padStart(2, "0")}`;
  }
  return `${mins}:${rem.toString().padStart(2, "0")}`;
}

export function formatTotalRuntime(totalSecs: number): string {
  if (!Number.isFinite(totalSecs) || totalSecs <= 0) return "0 min";
  const whole = Math.round(totalSecs);
  const hours = Math.floor(whole / 3600);
  const mins = Math.floor((whole % 3600) / 60);
  const secs = whole % 60;
  if (hours > 0) {
    return mins > 0 ? `${hours} hr ${mins} min` : `${hours} hr`;
  }
  if (mins > 0) {
    return secs > 0 ? `${mins} min ${secs} sec` : `${mins} min`;
  }
  return `${secs} sec`;
}

export function formatReleaseTypeLabel(rt: AlbumReleaseType): string {
  switch (rt) {
    case "album":
      return "Album · LP";
    case "ep":
      return "EP";
    case "single":
      return "Single";
    case "compilation":
      return "Compilation";
    case "mixtape":
      return "Mixtape";
    default:
      return "Release";
  }
}

export function formatAudioQualityBadge(track: Pick<MediaRecord, "contentType" | "bitrateKbps" | "sampleRateHz" | "filename">): string {
  const ct = (track.contentType || "").toLowerCase();
  const fn = (track.filename || "").toLowerCase();
  const sr = track.sampleRateHz ? `${(track.sampleRateHz / 1000).toFixed(track.sampleRateHz % 1000 === 0 ? 0 : 1)}kHz` : "";
  if (ct.includes("flac") || fn.endsWith(".flac")) {
    return sr ? `FLAC Lossless · ${sr}` : "FLAC Lossless";
  }
  if (ct.includes("wav") || fn.endsWith(".wav")) {
    return sr ? `WAV Lossless · ${sr}` : "WAV Lossless";
  }
  if (ct.includes("opus") || fn.endsWith(".opus")) {
    return track.bitrateKbps > 0 ? `OPUS ${track.bitrateKbps} kbps` : "OPUS";
  }
  if (ct.includes("mp4") || ct.includes("aac") || fn.endsWith(".m4a") || fn.endsWith(".aac")) {
    return track.bitrateKbps > 0 ? `AAC ${track.bitrateKbps} kbps` : "AAC";
  }
  return track.bitrateKbps > 0 ? `MP3 ${track.bitrateKbps} kbps` : "Audio";
}

/** Fisher-Yates shuffle that keeps the currently playing track pinned at index 0. */
export function shuffleQueuePreservingCurrent<T>(
  queue: T[],
  currentIndex: number,
  rng: () => number = Math.random,
): T[] {
  if (queue.length <= 1) return [...queue];
  const safeIdx = Math.max(0, Math.min(queue.length - 1, currentIndex));
  const current = queue[safeIdx];
  const rest = queue.filter((_, idx) => idx !== safeIdx);
  for (let i = rest.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = rest[i];
    rest[i] = rest[j];
    rest[j] = tmp;
  }
  return [current, ...rest];
}

export function computeNextTrackIndex(
  currentIndex: number,
  queueLength: number,
  repeat: RepeatMode,
): number | null {
  if (queueLength <= 0) return null;
  if (repeat === "one") return Math.max(0, Math.min(queueLength - 1, currentIndex));
  if (currentIndex + 1 < queueLength) return currentIndex + 1;
  if (repeat === "all") return 0;
  return null;
}

export function computePrevTrackAction(
  currentIndex: number,
  queueLength: number,
  currentTimeSecs: number,
  repeat: RepeatMode,
): { action: "restart" } | { action: "jump"; index: number } | { action: "none" } {
  if (queueLength <= 0) return { action: "none" };
  if (currentTimeSecs > 3) return { action: "restart" };
  if (currentIndex > 0) return { action: "jump", index: currentIndex - 1 };
  if (repeat === "all") return { action: "jump", index: queueLength - 1 };
  return { action: "restart" };
}

/**
 * Merges explicit merchant-created albums with virtual albums auto-grouped from
 * standalone audio tracks that share a non-empty `album` metadata tag.
 */
export function buildEffectiveAlbums(
  explicitAlbums: MediaAlbumRecord[],
  audioTracks: MediaRecord[],
): ResolvedAlbumView[] {
  const byId = new Map(audioTracks.map((t) => [t.mediaId, t]));
  const claimedTrackIds = new Set<string>();
  const resolved: ResolvedAlbumView[] = [];

  for (const album of explicitAlbums) {
    const tracks = album.trackIds
      .map((id) => byId.get(id))
      .filter((t): t is MediaRecord => Boolean(t));
    for (const tr of tracks) claimedTrackIds.add(tr.mediaId);
    const totalDurationSecs = tracks.reduce((sum, t) => sum + (t.durationSecs || 0), 0);
    const fallbackCover = tracks.find((t) => t.coverUrl || t.posterCdnPath);
    resolved.push({
      album,
      tracks,
      totalDurationSecs,
      isVirtual: false,
      coverUrl: album.coverUrl || fallbackCover?.coverUrl || fallbackCover?.posterCdnPath || null,
    });
  }

  // Group unclaimed tracks with a non-empty album tag into virtual Bandcamp-style releases
  const virtualGroups = new Map<string, MediaRecord[]>();
  for (const track of audioTracks) {
    if (claimedTrackIds.has(track.mediaId)) continue;
    const key = track.album.trim();
    if (!key) continue;
    const bucket = virtualGroups.get(key) ?? [];
    bucket.push(track);
    virtualGroups.set(key, bucket);
  }

  for (const [albumTitle, tracks] of virtualGroups.entries()) {
    const first = tracks[0];
    const totalDurationSecs = tracks.reduce((sum, t) => sum + (t.durationSecs || 0), 0);
    const coverTrack = tracks.find((t) => t.coverUrl || t.posterCdnPath);
    const releaseType: AlbumReleaseType =
      tracks.length === 1 ? "single" : tracks.length <= 5 ? "ep" : "album";
    const virtualAlbum: MediaAlbumRecord = {
      albumId: `virtual_${albumTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      tenantId: first.tenantId,
      storeId: first.storeId,
      title: albumTitle,
      artist: first.artist,
      releaseType,
      releaseDate: first.publishedAt?.slice(0, 10) || first.createdAt.slice(0, 10),
      genre: first.genre,
      description: first.description,
      linerNotes: "",
      credits: "",
      labelName: "",
      catalogNumber: "",
      coverUrl: coverTrack?.coverUrl || coverTrack?.posterCdnPath || null,
      productId: tracks.every((t) => t.productId && t.productId === first.productId)
        ? first.productId
        : null,
      trackIds: tracks.map((t) => t.mediaId),
      tags: Array.from(new Set(tracks.flatMap((t) => t.tags))).slice(0, 8),
      isFree: tracks.every((t) => t.isFree),
      explicit: false,
      featured: false,
      status: "published",
      createdAt: first.createdAt,
      updatedAt: first.updatedAt,
      publishedAt: first.publishedAt,
    };
    resolved.push({
      album: virtualAlbum,
      tracks,
      totalDurationSecs,
      isVirtual: true,
      coverUrl: virtualAlbum.coverUrl ?? null,
    });
  }

  return resolved;
}

function personalPlaylistsKey(slug: string): string {
  return `galx:music:playlists:${slug.trim().toLowerCase()}`;
}

function likedTracksKey(slug: string): string {
  return `galx:music:likes:${slug.trim().toLowerCase()}`;
}

export function loadPersonalPlaylists(slug: string): PersonalPlaylist[] {
  if (!slug || typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(personalPlaylistsKey(slug));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PersonalPlaylist[]) : [];
  } catch {
    return [];
  }
}

export function savePersonalPlaylists(slug: string, playlists: PersonalPlaylist[]): void {
  if (!slug) return;
  writeStorageJson(personalPlaylistsKey(slug), playlists, "localStorage");
}

export function loadLikedTrackIds(slug: string): string[] {
  if (!slug || typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(likedTracksKey(slug));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as string[]) : [];
  } catch {
    return [];
  }
}

export function resolveMediaAssetUrl(pathOrUrl?: string | null): string {
  const raw = (pathOrUrl ?? "").trim();
  if (!raw) return "";
  if (raw.startsWith("/")) return resolveBackendPath(raw);
  if (raw.startsWith("https://") || raw.startsWith("http://")) return raw;
  return "";
}

export function buildMediaDownloadUrl(
  slug: string,
  mediaId: string,
  downloadToken?: string,
  signedStreamUrl?: string | null,
): string {
  if (signedStreamUrl) {
    const resolved = resolveBackendPath(signedStreamUrl);
    return resolved.includes("?") ? `${resolved}&download=1` : `${resolved}?download=1`;
  }
  const base = resolveBackendPath(
    `/v1/cms/sites/${encodeURIComponent(slug)}/cdn/media/${encodeURIComponent(mediaId)}/stream?download=1`,
  );
  return downloadToken ? `${base}&token=${encodeURIComponent(downloadToken)}` : base;
}

export function saveLikedTrackIds(slug: string, ids: string[]): void {
  if (!slug || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(likedTracksKey(slug), JSON.stringify(Array.from(new Set(ids))));
  } catch {
    // ignore storage quota errors
  }
}

export function toQueueTrackItem(
  slug: string,
  track: MediaRecord,
  unlocked: boolean,
  opts?: {
    albumId?: string | null;
    downloadToken?: string;
    priceLabel?: string;
    useMerchantAuth?: boolean;
  },
): QueueTrackItem {
  return {
    slug,
    mediaId: track.mediaId,
    title: track.title,
    artist: track.artist,
    album: track.album,
    albumId: opts?.albumId ?? null,
    coverUrl: track.coverUrl || track.posterCdnPath || null,
    previewUrl: track.previewCdnPath ?? null,
    streamUrl: null,
    durationSecs: track.durationSecs,
    previewDurationSecs: track.previewDurationSecs,
    waveformPeaks: track.waveformPeaks ?? [],
    unlocked,
    allowDownload: track.allowDownload,
    downloadToken: opts?.downloadToken,
    useMerchantAuth: opts?.useMerchantAuth,
    productId: track.productId ?? null,
    priceLabel: opts?.priceLabel,
    contentType: track.contentType,
    bitrateKbps: track.bitrateKbps,
    sampleRateHz: track.sampleRateHz,
  };
}
