// [LAYER: UI]
export type MediaKind = "audio" | "video";
export type MediaPublishStatus = "draft" | "published" | "archived";
export type VideoQualityPreset = "studio_transparent" | "balanced_web" | "compact";
export type AlbumReleaseType = "album" | "ep" | "single" | "compilation" | "mixtape";

export interface MediaAlbumRecord {
  albumId: string;
  tenantId: string;
  storeId: string;
  title: string;
  artist: string;
  releaseType: AlbumReleaseType;
  releaseDate?: string | null;
  genre: string;
  description: string;
  linerNotes: string;
  credits: string;
  labelName: string;
  catalogNumber: string;
  coverUrl?: string | null;
  productId?: string | null;
  trackIds: string[];
  tags: string[];
  isFree: boolean;
  explicit: boolean;
  featured: boolean;
  status: MediaPublishStatus;
  createdAt: string;
  updatedAt: string;
  publishedAt?: string | null;
}

export interface MediaPlaylistRecord {
  playlistId: string;
  tenantId: string;
  storeId: string;
  title: string;
  curator: string;
  description: string;
  mood: string;
  coverUrl?: string | null;
  trackIds: string[];
  tags: string[];
  featured: boolean;
  pinned: boolean;
  status: MediaPublishStatus;
  createdAt: string;
  updatedAt: string;
  publishedAt?: string | null;
}

export interface MediaProcessingStats {
  originalSizeBytes: number;
  processedSizeBytes: number;
  bytesSaved: number;
  savingsPercent: number;
  originalCodec: string;
  processedCodec: string;
  processingMode: string;
  qualityPreset: VideoQualityPreset;
  ssimScore?: number | null;
  metadataStripped: boolean;
  faststartEnabled: boolean;
  transcodeDurationMs: number;
}

export interface MediaRecord {
  mediaId: string;
  tenantId: string;
  storeId: string;
  productId?: string | null;
  kind: MediaKind;
  title: string;
  artist: string;
  album: string;
  genre: string;
  description: string;
  tags: string[];
  status: MediaPublishStatus;
  coverUrl?: string | null;
  filename: string;
  contentType: string;
  sizeBytes: number;
  sha256Hex: string;
  r2Key: string;
  cdnPath: string;
  durationSecs: number;
  width?: number | null;
  height?: number | null;
  fps?: number | null;
  bitrateKbps: number;
  sampleRateHz?: number | null;
  channels?: number | null;
  isFree: boolean;
  allowDownload: boolean;
  previewEnabled: boolean;
  previewStartSecs: number;
  previewDurationSecs: number;
  previewR2Key?: string | null;
  previewCdnPath?: string | null;
  previewContentType?: string | null;
  previewSizeBytes: number;
  previewSha256Hex?: string | null;
  posterR2Key?: string | null;
  posterCdnPath?: string | null;
  posterSha256Hex?: string | null;
  waveformPeaks: number[];
  processing: MediaProcessingStats;
  createdAt: string;
  updatedAt: string;
  publishedAt?: string | null;
}

export interface MediaStoreSettings {
  enabled: boolean;
  showInNav: boolean;
  allowDownloadsDefault: boolean;
  autoCompressVideos: boolean;
  defaultVideoQuality: VideoQualityPreset;
  defaultAudioPreviewSecs: number;
  defaultVideoPreviewSecs: number;
}

export interface MediaPlaybackProgress {
  mediaId: string;
  viewerKey: string;
  positionSecs: number;
  percent: number;
  completed: boolean;
  updatedAt: string;
}
