// [LAYER: UI]
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Download, Lock, Music, Pause, Play, Sparkles, Unlock, Volume2 } from "lucide-react";
import {
  buildMediaDownloadUrl,
  getMediaManifest,
  resolveMediaAssetUrl,
  saveMediaProgress,
  type MediaKind,
} from "@/api/media";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useI18n } from "@/i18n/context";
import { useAccessibility } from "@/lib/a11y-context";

export interface MediaPlayerProps {
  slug: string;
  mediaId?: string | null;
  kind: MediaKind;
  title?: string;
  artist?: string;
  coverUrl?: string | null;
  posterUrl?: string | null;
  streamUrl?: string | null;
  previewUrl?: string | null;
  durationSecs?: number;
  previewDurationSecs?: number;
  waveformPeaks?: number[];
  unlocked: boolean;
  allowDownload?: boolean;
  downloadToken?: string;
  useMerchantAuth?: boolean;
  priceLabel?: string;
  onRequestUnlock?: () => void;
}

const FALLBACK_WAVEFORM_BARS = Array.from({ length: 48 }, (_, i) => 22 + ((i * 19) % 58));

function formatSeconds(secs: number): string {
  if (!Number.isFinite(secs) || secs < 0) return "0:00";
  const whole = Math.floor(secs);
  const mins = Math.floor(whole / 60);
  const rem = whole % 60;
  return `${mins}:${rem.toString().padStart(2, "0")}`;
}

export function MediaPlayer({
  slug,
  mediaId,
  kind,
  title,
  artist,
  coverUrl,
  posterUrl,
  streamUrl: initialStreamUrl,
  previewUrl,
  durationSecs = 0,
  previewDurationSecs = 0,
  waveformPeaks = [],
  unlocked,
  allowDownload = false,
  downloadToken,
  useMerchantAuth = false,
  priceLabel,
  onRequestUnlock,
}: MediaPlayerProps) {
  const { t } = useI18n();
  const { announce } = useAccessibility();
  const audioRef = useRef<HTMLAudioElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const needsSignedManifest = Boolean(
    unlocked &&
      mediaId &&
      (!initialStreamUrl ||
        (initialStreamUrl.includes("/cdn/media/") &&
          !initialStreamUrl.includes("st=") &&
          !initialStreamUrl.includes("token="))),
  );

  const [signedStreamUrl, setSignedStreamUrl] = useState<string | null>(() =>
    needsSignedManifest ? null : (initialStreamUrl ?? null),
  );
  const [manifestLoading, setManifestLoading] = useState(false);
  const pendingAutoPlayRef = useRef(false);
  const mountedRef = useRef(true);
  const manifestReqRef = useRef(0);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [mediaDur, setMediaDur] = useState(0);
  const [previewEnded, setPreviewEnded] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const lastSavedRef = useRef<number>(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    pendingAutoPlayRef.current = false;
    manifestReqRef.current += 1;
    setManifestLoading(false);
    setSignedStreamUrl(needsSignedManifest ? null : (initialStreamUrl ?? null));
  }, [initialStreamUrl, mediaId, unlocked, needsSignedManifest]);

  useEffect(() => {
    function handleDockPlay() {
      if (audioRef.current && !audioRef.current.paused) audioRef.current.pause();
      if (videoRef.current && !videoRef.current.paused) videoRef.current.pause();
    }
    window.addEventListener("galx:dock-audio-play", handleDockPlay);
    return () => window.removeEventListener("galx:dock-audio-play", handleDockPlay);
  }, []);

  const ensureSignedStream = useCallback(async () => {
    if (!needsSignedManifest || !mediaId) return;
    if (signedStreamUrl) return;
    const reqId = ++manifestReqRef.current;
    setManifestLoading(true);
    try {
      const res = await getMediaManifest(slug, mediaId, useMerchantAuth);
      if (mountedRef.current && reqId === manifestReqRef.current && res.streamUrl) {
        setSignedStreamUrl(res.streamUrl);
      }
    } catch {
      // ignore manifest load failures cleanly
    } finally {
      if (mountedRef.current && reqId === manifestReqRef.current) {
        setManifestLoading(false);
      }
    }
  }, [needsSignedManifest, mediaId, signedStreamUrl, slug, useMerchantAuth]);

  const activeSrc = useMemo(() => {
    if (unlocked) {
      if (needsSignedManifest) {
        return resolveMediaAssetUrl(signedStreamUrl);
      }
      return resolveMediaAssetUrl(signedStreamUrl || initialStreamUrl || previewUrl);
    }
    return resolveMediaAssetUrl(previewUrl);
  }, [unlocked, needsSignedManifest, signedStreamUrl, initialStreamUrl, previewUrl]);

  useEffect(() => {
    if (!pendingAutoPlayRef.current || !activeSrc) return;
    pendingAutoPlayRef.current = false;
    const el = kind === "video" ? videoRef.current : audioRef.current;
    if (el) {
      void el.play().catch(() => undefined);
    }
  }, [activeSrc, kind]);

  const resolvedPoster = resolveMediaAssetUrl(posterUrl || coverUrl);
  const effectiveDuration =
    unlocked && durationSecs > 0
      ? durationSecs
      : !unlocked && previewDurationSecs > 0
        ? previewDurationSecs
        : mediaDur > 0
          ? mediaDur
          : durationSecs;

  function persistProgress(pos: number, dur: number, completed = false) {
    if (!mediaId || !unlocked || dur <= 0) return;
    const now = Date.now();
    if (!completed && now - lastSavedRef.current < 5000) return;
    lastSavedRef.current = now;
    const pct = Math.min(100, Math.max(0, Math.round((pos / dur) * 100)));
    void saveMediaProgress(slug, mediaId, { positionSecs: pos, percent: pct, completed }).catch(
      () => undefined,
    );
  }

  function handleToggleAudio() {
    if (unlocked && needsSignedManifest && !signedStreamUrl) {
      setPreviewEnded(false);
      pendingAutoPlayRef.current = true;
      announce(`${t("store.media.play")}: ${title || ""}`.trim());
      void ensureSignedStream();
      return;
    }
    const el = audioRef.current;
    if (!el || !activeSrc) return;
    setPreviewEnded(false);
    if (el.paused) {
      void el.play().catch(() => undefined);
      announce(`${t("store.media.play")}: ${title || ""}`.trim());
    } else {
      el.pause();
      announce(`${t("store.media.pause")}: ${title || ""}`.trim());
    }
  }

  function seekToSeconds(secs: number) {
    const el = audioRef.current;
    if (!el || effectiveDuration <= 0) return;
    const nextTime = Math.max(0, Math.min(effectiveDuration, secs));
    el.currentTime = nextTime;
    setCurrentTime(nextTime);
    setPreviewEnded(false);
  }

  function handleSliderKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (effectiveDuration <= 0) return;
    let target: number | null = null;
    if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      target = currentTime - 5;
    } else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      target = currentTime + 5;
    } else if (e.key === "PageDown") {
      target = currentTime - 15;
    } else if (e.key === "PageUp") {
      target = currentTime + 15;
    } else if (e.key === "Home") {
      target = 0;
    } else if (e.key === "End") {
      target = effectiveDuration;
    }
    if (target !== null) {
      e.preventDefault();
      seekToSeconds(target);
    }
  }

  function handleCycleSpeed() {
    const next = playbackRate === 1 ? 1.25 : playbackRate === 1.25 ? 1.5 : 1;
    setPlaybackRate(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
    if (videoRef.current) videoRef.current.playbackRate = next;
    announce(`${t("store.media.speedAria")}: ${next}x`);
  }

  const bars = waveformPeaks.length > 0 ? waveformPeaks : FALLBACK_WAVEFORM_BARS;
  const playRatio =
    effectiveDuration > 0 ? Math.min(1, Math.max(0, currentTime / effectiveDuration)) : 0;

  if (!activeSrc && !(unlocked && needsSignedManifest)) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-border bg-muted/40 p-4 text-xs">
        <div className="flex items-center gap-2 text-muted-foreground">
          <Lock className="h-4 w-4 text-primary" aria-hidden="true" />
          <span>{unlocked ? "Stream initializing..." : "Unlock to stream full media"}</span>
        </div>
        {!unlocked && onRequestUnlock && (
          <Button type="button" size="sm" onClick={onRequestUnlock}>
            <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
            {priceLabel ? `Unlock · ${priceLabel}` : "Unlock"}
          </Button>
        )}
      </div>
    );
  }

  if (kind === "video") {
    return (
      <div className="space-y-2.5">
        <div className="relative overflow-hidden rounded-xl border border-border bg-black">
          {unlocked && needsSignedManifest && !signedStreamUrl ? (
            <div className="relative flex aspect-video w-full items-center justify-center bg-black">
              {resolvedPoster && (
                <img
                  src={resolvedPoster}
                  alt={title || "Video preview"}
                  className="h-full w-full object-contain opacity-80"
                />
              )}
              <Button
                type="button"
                size="sm"
                disabled={manifestLoading}
                onClick={() => {
                  setPreviewEnded(false);
                  pendingAutoPlayRef.current = true;
                  void ensureSignedStream();
                }}
                className="absolute"
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                {manifestLoading ? "Loading stream..." : t("store.media.play")}
              </Button>
            </div>
          ) : (
            <video
              ref={videoRef}
              src={activeSrc}
              poster={resolvedPoster || undefined}
              controls
              playsInline
              preload="metadata"
              controlsList={allowDownload && unlocked ? undefined : "nodownload"}
              onPlay={() => {
                setPreviewEnded(false);
                window.dispatchEvent(new CustomEvent("galx:inline-media-play"));
              }}
              onLoadedMetadata={(e) => setMediaDur(e.currentTarget.duration || 0)}
              onTimeUpdate={(e) => {
                persistProgress(e.currentTarget.currentTime, e.currentTarget.duration || durationSecs);
              }}
              onEnded={(e) => {
                if (!unlocked) {
                  setPreviewEnded(true);
                } else {
                  persistProgress(
                    e.currentTarget.duration || durationSecs,
                    e.currentTarget.duration || durationSecs,
                    true,
                  );
                }
              }}
              className="aspect-video w-full object-contain"
            />
          )}

          {!unlocked && (
            <div className="pointer-events-none absolute top-2.5 left-2.5 flex items-center gap-1.5 rounded-full bg-black/75 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur">
              <Sparkles className="h-3 w-3 text-amber-400" aria-hidden="true" />
              <span>
                Free Preview ({formatSeconds(previewDurationSecs || mediaDur || 15)} of{" "}
                {formatSeconds(durationSecs)})
              </span>
            </div>
          )}

          {!unlocked && previewEnded && onRequestUnlock && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/75 p-4 text-center text-white backdrop-blur-xs">
              <Lock className="h-7 w-7 text-amber-400" aria-hidden="true" />
              <div className="space-y-1">
                <div className="text-sm font-semibold">Preview Ended</div>
                <p className="text-xs text-white/80">
                  Unlock {title || "this video clip"} to watch the full{" "}
                  {formatSeconds(durationSecs)} HD stream.
                </p>
              </div>
              <Button type="button" size="sm" onClick={onRequestUnlock}>
                <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                {priceLabel ? `${t("store.media.unlockVideo")} · ${priceLabel}` : t("store.media.unlockVideo")}
              </Button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-muted-foreground">
            {unlocked ? (
              <Badge tone="success">Full Stream Unlocked</Badge>
            ) : (
              <Badge tone="warning">
                {t("store.media.previewBtn")} · {formatSeconds(previewDurationSecs || mediaDur)}
              </Badge>
            )}
            {durationSecs > 0 && <span>{formatSeconds(durationSecs)}</span>}
          </div>
          <div className="flex items-center gap-2">
            {!unlocked && onRequestUnlock && (
              <Button type="button" size="sm" onClick={onRequestUnlock}>
                <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                {priceLabel ? `${t("store.media.unlockVideo")} · ${priceLabel}` : t("store.media.unlockVideo")}
              </Button>
            )}
            {unlocked && allowDownload && mediaId && (
              <a
                href={buildMediaDownloadUrl(slug, mediaId, downloadToken, signedStreamUrl)}
                className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-2.5 text-xs font-medium text-foreground hover:bg-muted"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {t("store.media.downloadMaster")}
              </a>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Audio player with interactive waveform scrubber
  return (
    <div className="rounded-xl border border-border bg-card p-3.5 space-y-3">
      <audio
        ref={audioRef}
        src={activeSrc || undefined}
        preload={durationSecs > 0 ? "none" : "metadata"}
        onPlay={() => {
          setPlaying(true);
          setPreviewEnded(false);
          window.dispatchEvent(new CustomEvent("galx:inline-media-play"));
        }}
        onPause={() => setPlaying(false)}
        onLoadedMetadata={(e) => setMediaDur(e.currentTarget.duration || 0)}
        onTimeUpdate={(e) => {
          const t = e.currentTarget.currentTime;
          setCurrentTime(t);
          persistProgress(t, e.currentTarget.duration || durationSecs);
        }}
        onEnded={(e) => {
          setPlaying(false);
          if (!unlocked) {
            setPreviewEnded(true);
          } else {
            persistProgress(
              e.currentTarget.duration || durationSecs,
              e.currentTarget.duration || durationSecs,
              true,
            );
          }
        }}
      />

      <div className="flex items-center gap-3">
        {resolvedPoster ? (
          <img
            src={resolvedPoster}
            alt={title || "Audio cover"}
            className="h-12 w-12 shrink-0 rounded-lg border border-border object-cover"
          />
        ) : (
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/50">
            <Music className="h-5 w-5 text-primary" aria-hidden="true" />
          </div>
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-sm font-semibold text-foreground">
              {title || "Audio Track"}
            </span>
            {!unlocked && (
              <Badge tone="warning">
                Preview ({formatSeconds(previewDurationSecs || mediaDur || 30)})
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
            {artist && <span className="truncate">{artist}</span>}
            <span>
              {formatSeconds(currentTime)} / {formatSeconds(effectiveDuration)}
              {!unlocked && durationSecs > 0 ? ` (Full ${formatSeconds(durationSecs)})` : ""}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleCycleSpeed}
            aria-label={t("store.media.speedAria")}
            className="rounded-md border border-border bg-muted/40 px-2 py-1 text-[11px] font-mono text-foreground hover:bg-muted cursor-pointer"
          >
            {playbackRate}x
          </button>
          <Button
            type="button"
            size="sm"
            disabled={manifestLoading}
            onClick={handleToggleAudio}
            aria-label={playing ? t("store.media.pause") : t("store.media.play")}
          >
            {playing ? (
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {playing ? t("store.media.pause") : unlocked ? t("store.media.play") : t("store.media.previewBtn")}
          </Button>
        </div>
      </div>

      {/* Single keyboard-accessible slider over visual waveform bars */}
      <div
        role="slider"
        tabIndex={0}
        aria-label={t("store.media.seekAria")}
        aria-valuemin={0}
        aria-valuemax={Math.max(1, Math.round(effectiveDuration))}
        aria-valuenow={Math.round(currentTime)}
        aria-valuetext={`${formatSeconds(currentTime)} / ${formatSeconds(effectiveDuration)}`}
        onKeyDown={handleSliderKeyDown}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          if (rect.width <= 0 || effectiveDuration <= 0) return;
          const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
          seekToSeconds(ratio * effectiveDuration);
        }}
        className="flex h-10 items-end gap-0.5 rounded-lg bg-muted/30 px-2 py-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {bars.map((peak, idx) => {
          const barRatio = (idx + 0.5) / bars.length;
          const isPlayed = barRatio <= playRatio;
          const heightPct = Math.max(12, Math.min(100, peak));
          return (
            <span
              key={idx}
              aria-hidden="true"
              style={{ height: `${heightPct}%` }}
              className={`flex-1 rounded-full transition-colors ${
                isPlayed ? "bg-primary" : "bg-primary/25 hover:bg-primary/45"
              }`}
            />
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>
            {previewEnded && !unlocked
              ? "Preview finished — unlock full track to continue listening"
              : unlocked
                ? "Full studio stream active"
                : "Automatic preview sample"}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {!unlocked && onRequestUnlock && (
            <Button type="button" size="sm" onClick={onRequestUnlock}>
              <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
              {priceLabel ? `${t("store.media.unlockAudio")} · ${priceLabel}` : t("store.media.unlockAudio")}
            </Button>
          )}
          {unlocked && allowDownload && mediaId && (
            <a
              href={buildMediaDownloadUrl(slug, mediaId, downloadToken, signedStreamUrl)}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-2.5 text-xs font-medium text-foreground hover:bg-muted"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {t("store.media.downloadMaster")}
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
