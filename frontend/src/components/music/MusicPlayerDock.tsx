// [LAYER: UI]
import { useState, type KeyboardEvent } from "react";
import {
  ArrowDown,
  ArrowUp,
  Download,
  ExternalLink,
  Heart,
  ListMusic,
  Lock,
  Music,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Trash2,
  Unlock,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { resolveActiveLocale } from "@/lib/format";
import { buildMediaDownloadUrl, formatTrackDuration, resolveMediaAssetUrl } from "@/lib/music-helpers";
import { useMusicPlayer, useMusicPlayerProgress } from "@/lib/music-player-context";
import { ROUTES } from "@/lib/routes";

const FALLBACK_WAVEFORM_BARS = Array.from({ length: 48 }, (_, i) => 24 + ((i * 23) % 58));

function DockProgressScrubber({
  bars,
  duration,
  onSeek,
  seekAria,
}: {
  bars: number[];
  duration: number;
  onSeek: (secs: number) => void;
  seekAria: string;
}) {
  const currentTime = useMusicPlayerProgress();
  const progressRatio = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;

  function handleScrubKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (duration <= 0) return;
    let target: number | null = null;
    if (e.key === "ArrowLeft" || e.key === "ArrowDown") target = currentTime - 5;
    else if (e.key === "ArrowRight" || e.key === "ArrowUp") target = currentTime + 5;
    else if (e.key === "Home") target = 0;
    else if (e.key === "End") target = duration;
    if (target !== null) {
      e.preventDefault();
      onSeek(target);
    }
  }

  return (
    <div className="flex w-full items-center gap-2">
      <span className="w-9 text-right font-mono text-[10px] text-muted-foreground">
        {formatTrackDuration(currentTime)}
      </span>
      <div
        role="slider"
        tabIndex={0}
        aria-label={seekAria}
        aria-valuemin={0}
        aria-valuemax={Math.max(1, Math.round(duration))}
        aria-valuenow={Math.round(currentTime)}
        aria-valuetext={`${formatTrackDuration(currentTime)} / ${formatTrackDuration(duration)}`}
        onKeyDown={handleScrubKeyDown}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          if (rect.width <= 0 || duration <= 0) return;
          const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
          onSeek(ratio * duration);
        }}
        className="flex h-6 flex-1 items-end gap-[2px] rounded-md bg-muted/40 px-1.5 py-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {bars.map((peak, i) => {
          const ratio = (i + 0.5) / bars.length;
          const played = ratio <= progressRatio;
          return (
            <span
              key={i}
              aria-hidden="true"
              style={{ height: `${Math.max(18, Math.min(100, peak))}%` }}
              className={`flex-1 rounded-full transition-colors ${
                played ? "bg-primary" : "bg-primary/25 hover:bg-primary/45"
              }`}
            />
          );
        })}
      </div>
      <span className="w-9 font-mono text-[10px] text-muted-foreground">
        {formatTrackDuration(duration)}
      </span>
    </div>
  );
}

export function MusicPlayerDock() {
  const player = useMusicPlayer();
  const { toast } = useToast();
  const { t, formatNumber, meta } = useI18n();
  const [drawerTab, setDrawerTab] = useState<"queue" | "history">("queue");

  const track = player.currentTrack;
  if (!track) return null;

  const cover = resolveMediaAssetUrl(track.coverUrl);
  const liked = player.getLikedTrackIds(track.slug).includes(track.mediaId);
  const upNextCount = Math.max(0, player.queue.length - player.currentIndex - 1);
  const bars = track.waveformPeaks.length > 0 ? track.waveformPeaks : FALLBACK_WAVEFORM_BARS;

  return (
    <>
      {/* Slide-over Queue & Listening History Drawer */}
      {player.queueOpen && (
        <aside
          aria-label={t("store.ext.media.queue")}
          className="fixed right-3 bottom-24 z-50 flex max-h-[68vh] w-[min(24rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
        >
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <div className="flex items-center gap-1.5" role="tablist" aria-label={t("store.ext.media.queue")}>
              <button
                type="button"
                role="tab"
                aria-selected={drawerTab === "queue"}
                onClick={() => setDrawerTab("queue")}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                  drawerTab === "queue"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted"
                }`}
              >
                {t("store.ext.media.queue")} ({formatNumber(player.queue.length)})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={drawerTab === "history"}
                onClick={() => setDrawerTab("history")}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                  drawerTab === "history"
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-muted"
                }`}
              >
                {t("store.ext.media.history")} ({formatNumber(player.history.length)})
              </button>
            </div>
            <div className="flex items-center gap-1">
              {drawerTab === "queue" && player.queue.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const created = player.createPersonalPlaylist(
                      track.slug,
                      `${t("store.ext.media.queue")} · ${new Date().toLocaleDateString(resolveActiveLocale(meta.bcp47))}`,
                      t("store.ext.media.savePlaylist"),
                      player.queue.map((q) => q.mediaId),
                    );
                    toast({
                      kind: "success",
                      title: t("store.ext.media.savePlaylist"),
                      description: `${created.title} (${t("store.ext.media.trackCount", { count: formatNumber(created.trackIds.length) })})`,
                    });
                  }}
                  className="rounded-md border border-border px-2 py-1 text-[11px] font-medium text-foreground hover:bg-muted cursor-pointer"
                >
                  {t("store.ext.media.savePlaylist")}
                </button>
              )}
              <button
                type="button"
                aria-label={t("common.close")}
                onClick={() => player.setQueueOpen(false)}
                className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {drawerTab === "queue" ? (
              player.queue.length === 0 ? (
                <p className="p-4 text-center text-xs text-muted-foreground">{t("store.ext.media.emptySection")}</p>
              ) : (
                player.queue.map((item, idx) => {
                  const isCurrent = idx === player.currentIndex;
                  const itemCover = resolveMediaAssetUrl(item.coverUrl);
                  return (
                    <div
                      key={`${item.mediaId}-${idx}`}
                      className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs transition-colors ${
                        isCurrent ? "bg-primary/10 ring-1 ring-primary/30" : "hover:bg-muted/60"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => player.jumpToIndex(idx)}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
                      >
                        {itemCover ? (
                          <img
                            src={itemCover}
                            alt=""
                            className="h-9 w-9 shrink-0 rounded-md border border-border object-cover"
                          />
                        ) : (
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-muted/50">
                            <Music className="h-4 w-4 text-primary" aria-hidden="true" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-semibold text-foreground">
                            {isCurrent && (
                              <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-primary align-middle" />
                            )}
                            {item.title}
                          </div>
                          <div className="truncate text-[11px] text-muted-foreground">
                            {item.artist || item.slug} · {formatTrackDuration(item.durationSecs)}
                            {!item.unlocked ? ` · ${t("store.media.previewBtn")}` : ""}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          aria-label={`${t("common.previous")} · ${item.title}`}
                          disabled={idx === 0}
                          onClick={() => player.moveQueueItem(idx, idx - 1)}
                          className="rounded p-1 text-muted-foreground hover:bg-muted disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`${t("common.next")} · ${item.title}`}
                          disabled={idx === player.queue.length - 1}
                          onClick={() => player.moveQueueItem(idx, idx + 1)}
                          className="rounded p-1 text-muted-foreground hover:bg-muted disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`${t("common.remove")} · ${item.title}`}
                          onClick={() => player.removeFromQueue(idx)}
                          className="rounded p-1 text-muted-foreground hover:text-destructive cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )
            ) : player.history.length === 0 ? (
              <p className="p-4 text-center text-xs text-muted-foreground">
                {t("store.ext.media.emptySection")}
              </p>
            ) : (
              player.history.map((item, idx) => (
                <button
                  key={`${item.mediaId}-hist-${idx}`}
                  type="button"
                  onClick={() => player.playTrack(item)}
                  className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs hover:bg-muted/60 cursor-pointer"
                >
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-muted/40">
                    <Play className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold text-foreground">{item.title}</div>
                    <div className="truncate text-[11px] text-muted-foreground">
                      {item.artist || item.slug} · {formatTrackDuration(item.durationSecs)}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </aside>
      )}

      {/* Persistent Spotify + Bandcamp Bottom Now-Playing Dock */}
      <section
        aria-label={t("store.media.title")}
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 backdrop-blur-md shadow-2xl"
      >
        {!track.unlocked && player.previewEnded && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-500/10 px-4 py-1.5 text-xs">
            <span className="font-medium text-foreground">
              {t("store.ext.media.previewEnded", { title: track.title })}
            </span>
            <Link
              to={
                track.productId
                  ? ROUTES.storeProductDetail(track.slug, track.productId)
                  : track.albumId
                    ? ROUTES.storeMediaAlbum(track.slug, track.albumId)
                    : ROUTES.storeMedia(track.slug)
              }
              className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-[11px] font-semibold text-primary-foreground hover:opacity-90"
            >
              <Unlock className="h-3 w-3" aria-hidden="true" />
              {track.priceLabel
                ? t("store.ext.feed.unlockTarget", { name: track.priceLabel })
                : t("store.media.unlockAudio")}
            </Link>
          </div>
        )}
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-2 px-3 py-2.5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1fr)] md:gap-4 md:px-5">
          {/* Left: Track artwork + title + artist + like */}
          <div className="flex min-w-0 items-center gap-3">
            {cover ? (
              <img
                src={cover}
                alt={track.title}
                className="h-12 w-12 shrink-0 rounded-lg border border-border object-cover shadow-xs"
              />
            ) : (
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/50">
                <Music className="h-5 w-5 text-primary" aria-hidden="true" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-sm font-semibold text-foreground">
                  {track.title}
                </span>
                {!track.unlocked && (
                  <Badge tone="warning">
                    <Lock className="mr-0.5 h-2.5 w-2.5" aria-hidden="true" />
                    {t("store.media.previewBtn")}
                  </Badge>
                )}
              </div>
              <Link
                to={
                  track.albumId
                    ? ROUTES.storeMediaAlbum(track.slug, track.albumId)
                    : ROUTES.storeMedia(track.slug)
                }
                className="inline-flex max-w-full items-center gap-1 truncate text-[11px] text-muted-foreground hover:text-primary hover:underline"
              >
                <span className="truncate">
                  {[track.artist, track.album].filter(Boolean).join(" · ") || track.slug}
                </span>
                <ExternalLink className="h-2.5 w-2.5 shrink-0 opacity-60" aria-hidden="true" />
              </Link>
            </div>
            <button
              type="button"
              aria-label={liked ? t("common.remove") : t("store.ext.feed.like")}
              aria-pressed={liked}
              onClick={() => {
                const nowLiked = player.toggleLikeTrack(track.slug, track.mediaId);
                toast({
                  kind: "info",
                  title: `${nowLiked ? t("store.ext.feed.liked") : t("common.remove")} · ${track.title}`,
                });
              }}
              className={`rounded-full p-2 transition-colors cursor-pointer ${
                liked ? "text-rose-500" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Heart className={`h-4 w-4 ${liked ? "fill-current" : ""}`} aria-hidden="true" />
            </button>
          </div>

          {/* Center: Transport controls + interactive waveform progress bar */}
          <div className="flex flex-col items-center gap-1.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label={t("store.ext.media.shuffle")}
                aria-pressed={player.shuffle}
                onClick={player.toggleShuffle}
                className={`rounded-full p-1.5 transition-colors cursor-pointer ${
                  player.shuffle
                    ? "bg-primary/15 text-primary"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label={t("common.previous")}
                onClick={player.prevTrack}
                className="rounded-full p-1.5 text-foreground hover:bg-muted cursor-pointer"
              >
                <SkipBack className="h-4 w-4" aria-hidden="true" />
              </button>
              <Button
                type="button"
                size="sm"
                onClick={player.togglePlayPause}
                aria-label={player.playing ? t("store.media.pause") : t("store.media.play")}
                className="h-9 w-9 rounded-full p-0"
              >
                {player.playing ? (
                  <Pause className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Play className="h-4 w-4 translate-x-0.5" aria-hidden="true" />
                )}
              </Button>
              <button
                type="button"
                aria-label={t("common.next")}
                onClick={player.nextTrack}
                className="rounded-full p-1.5 text-foreground hover:bg-muted cursor-pointer"
              >
                <SkipForward className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label={player.repeat}
                onClick={player.cycleRepeat}
                className={`rounded-full p-1.5 transition-colors cursor-pointer ${
                  player.repeat !== "off"
                    ? "bg-primary/15 text-primary"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {player.repeat === "one" ? (
                  <Repeat1 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            </div>

            <DockProgressScrubber
              bars={bars}
              duration={player.duration}
              onSeek={player.seekTo}
              seekAria={t("store.media.seekAria")}
            />
          </div>

          {/* Right: Queue, Speed, Volume, Download, Dismiss */}
          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={player.cyclePlaybackRate}
              aria-label={t("store.media.speedAria")}
              className="rounded-md border border-border bg-muted/40 px-1.5 py-1 font-mono text-[10px] font-semibold text-foreground hover:bg-muted cursor-pointer"
            >
              {player.playbackRate}x
            </button>

            <button
              type="button"
              onClick={player.toggleQueueOpen}
              aria-label={t("store.ext.media.queue")}
              aria-expanded={player.queueOpen}
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium cursor-pointer ${
                player.queueOpen
                  ? "border-primary bg-primary/15 text-primary"
                  : "border-border bg-card text-foreground hover:bg-muted"
              }`}
            >
              <ListMusic className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{t("store.ext.media.queue")}</span>
              {upNextCount > 0 && (
                <span className="rounded-full bg-primary px-1.5 text-[10px] font-bold text-primary-foreground">
                  {formatNumber(upNextCount)}
                </span>
              )}
            </button>

            <div className="hidden items-center gap-1 sm:flex">
              <button
                type="button"
                aria-label={t("store.ext.media.volume")}
                onClick={player.toggleMute}
                className="rounded p-1 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                {player.muted || player.volume === 0 ? (
                  <VolumeX className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                aria-label={t("store.ext.media.volume")}
                value={player.muted ? 0 : player.volume}
                onChange={(e) => player.setVolume(Number(e.target.value))}
                className="h-1.5 w-16 accent-primary cursor-pointer"
              />
            </div>

            {track.unlocked && track.allowDownload && (
              <a
                href={buildMediaDownloadUrl(
                  track.slug,
                  track.mediaId,
                  track.downloadToken,
                  player.activeSignedUrl,
                )}
                aria-label={`${t("common.download")} ${track.title}`}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            )}

            <button
              type="button"
              aria-label={t("common.close")}
              onClick={player.dismissPlayer}
              className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>
    </>
  );
}
