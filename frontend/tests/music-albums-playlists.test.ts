// [LAYER: UI]
import assert from "node:assert/strict";
import test from "node:test";
import type { MediaAlbumRecord, MediaRecord } from "../src/api/media.ts";
import {
  buildEffectiveAlbums,
  computeNextTrackIndex,
  computePrevTrackAction,
  formatAudioQualityBadge,
  formatReleaseTypeLabel,
  formatTotalRuntime,
  formatTrackDuration,
  shuffleQueuePreservingCurrent,
} from "../src/lib/music-helpers.ts";
import { ROUTES } from "../src/lib/routes.ts";

function makeTrack(overrides: Partial<MediaRecord> & { mediaId: string; title: string }): MediaRecord {
  return {
    tenantId: "t1",
    storeId: "s1",
    kind: "audio",
    artist: "Neon Drift",
    album: "",
    genre: "Synthwave",
    description: "",
    tags: [],
    status: "published",
    filename: `${overrides.mediaId}.flac`,
    contentType: "audio/flac",
    sizeBytes: 1024,
    sha256Hex: "abc",
    r2Key: "k",
    cdnPath: `/v1/cms/sites/demo/cdn/media/${overrides.mediaId}/stream`,
    durationSecs: 180,
    bitrateKbps: 1411,
    sampleRateHz: 48000,
    channels: 2,
    isFree: true,
    allowDownload: true,
    previewEnabled: false,
    previewStartSecs: 0,
    previewDurationSecs: 30,
    previewSizeBytes: 0,
    waveformPeaks: [20, 40, 80],
    processing: {
      originalSizeBytes: 1024,
      processedSizeBytes: 1024,
      bytesSaved: 0,
      savingsPercent: 0,
      originalCodec: "flac",
      processedCodec: "flac",
      processingMode: "passthrough",
      qualityPreset: "studio_transparent",
      metadataStripped: true,
      faststartEnabled: false,
      transcodeDurationMs: 10,
    },
    createdAt: "2026-11-19T00:00:00Z",
    updatedAt: "2026-11-19T00:00:00Z",
    publishedAt: "2026-11-19T00:00:00Z",
    ...overrides,
  };
}

test("formatTrackDuration, formatTotalRuntime, and formatAudioQualityBadge format music metadata cleanly", () => {
  assert.equal(formatTrackDuration(0), "0:00");
  assert.equal(formatTrackDuration(65), "1:05");
  assert.equal(formatTrackDuration(3661), "1:01:01");

  assert.equal(formatTotalRuntime(45), "45 sec");
  assert.equal(formatTotalRuntime(185), "3 min 5 sec");
  assert.equal(formatTotalRuntime(3900), "1 hr 5 min");

  assert.equal(formatReleaseTypeLabel("album"), "Album · LP");
  assert.equal(formatReleaseTypeLabel("ep"), "EP");

  assert.equal(
    formatAudioQualityBadge({
      contentType: "audio/flac",
      filename: "master.flac",
      bitrateKbps: 1411,
      sampleRateHz: 48000,
    }),
    "FLAC Lossless · 48kHz",
  );
  assert.equal(
    formatAudioQualityBadge({
      contentType: "audio/mpeg",
      filename: "radio.mp3",
      bitrateKbps: 320,
      sampleRateHz: 44100,
    }),
    "MP3 320 kbps",
  );
});

test("queue shuffle, next-track, and Spotify-style prev-track behavior are deterministic and sound", () => {
  const items = ["a", "b", "c", "d", "e"];
  const shuffled = shuffleQueuePreservingCurrent(items, 2, () => 0.25);
  assert.equal(shuffled[0], "c");
  assert.deepEqual([...shuffled].sort(), [...items].sort());

  assert.equal(computeNextTrackIndex(0, 3, "off"), 1);
  assert.equal(computeNextTrackIndex(2, 3, "off"), null);
  assert.equal(computeNextTrackIndex(2, 3, "all"), 0);
  assert.equal(computeNextTrackIndex(1, 3, "one"), 1);

  assert.deepEqual(computePrevTrackAction(2, 4, 8.5, "off"), { action: "restart" });
  assert.deepEqual(computePrevTrackAction(2, 4, 1.2, "off"), { action: "jump", index: 1 });
  assert.deepEqual(computePrevTrackAction(0, 4, 1.0, "all"), { action: "jump", index: 3 });
  assert.deepEqual(computePrevTrackAction(0, 4, 1.0, "off"), { action: "restart" });
});

test("buildEffectiveAlbums combines explicit albums with virtual albums from unclaimed tagged tracks", () => {
  const t1 = makeTrack({ mediaId: "t1", title: "Track 1", album: "Explicit LP", durationSecs: 200 });
  const t2 = makeTrack({ mediaId: "t2", title: "Track 2", album: "Explicit LP", durationSecs: 150 });
  const t3 = makeTrack({ mediaId: "t3", title: "Track 3", album: "Virtual EP", durationSecs: 120 });
  const t4 = makeTrack({ mediaId: "t4", title: "Track 4", album: "Virtual EP", durationSecs: 130 });
  const t5 = makeTrack({ mediaId: "t5", title: "Loose Single", album: "", durationSecs: 90 });

  const explicit: MediaAlbumRecord = {
    albumId: "alb_1",
    tenantId: "t1",
    storeId: "s1",
    title: "Explicit LP",
    artist: "Neon Drift",
    releaseType: "album",
    releaseDate: "2026-11-19",
    genre: "Synthwave",
    description: "",
    linerNotes: "",
    credits: "",
    labelName: "",
    catalogNumber: "",
    coverUrl: null,
    productId: null,
    trackIds: ["t2", "t1"],
    tags: [],
    isFree: true,
    explicit: false,
    featured: true,
    status: "published",
    createdAt: "2026-11-19T00:00:00Z",
    updatedAt: "2026-11-19T00:00:00Z",
    publishedAt: "2026-11-19T00:00:00Z",
  };

  const views = buildEffectiveAlbums([explicit], [t1, t2, t3, t4, t5]);
  assert.equal(views.length, 2);

  assert.equal(views[0].album.albumId, "alb_1");
  assert.equal(views[0].isVirtual, false);
  assert.deepEqual(
    views[0].tracks.map((t) => t.mediaId),
    ["t2", "t1"],
  );
  assert.equal(views[0].totalDurationSecs, 350);

  assert.equal(views[1].isVirtual, true);
  assert.equal(views[1].album.title, "Virtual EP");
  assert.equal(views[1].album.releaseType, "ep");
  assert.equal(views[1].tracks.length, 2);
  assert.equal(views[1].totalDurationSecs, 250);
});

test("deep-link route builders encode store album and playlist URLs cleanly", () => {
  assert.equal(
    ROUTES.storeMediaAlbum("bandcamp lab", "alb_01"),
    "/store/bandcamp%20lab/media?tab=albums&album=alb_01",
  );
  assert.equal(
    ROUTES.storeMediaPlaylist("neon-shop", "pls_night drive"),
    "/store/neon-shop/media?tab=playlists&playlist=pls_night%20drive",
  );
});
