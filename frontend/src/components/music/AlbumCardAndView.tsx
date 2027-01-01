// [LAYER: UI]
import { useEffect, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Disc3,
  Download,
  Heart,
  ListPlus,
  Lock,
  Music,
  Pause,
  Play,
  Plus,
  Share2,
  ShoppingBag,
  Shuffle,
  Sparkles,
} from "lucide-react";
import type { MediaRecord } from "@/api/media";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { copyTextToClipboard } from "@/lib/format";
import {
  buildMediaDownloadUrl,
  formatAudioQualityBadge,
  formatReleaseTypeLabel,
  formatTotalRuntime,
  formatTrackDuration,
  resolveMediaAssetUrl,
  toQueueTrackItem,
  type ResolvedAlbumView,
} from "@/lib/music-helpers";
import { useMusicPlayer } from "@/lib/music-player-context";
import { ROUTES } from "@/lib/routes";
import type { CmsProductRecord } from "@/types/galx";

export function AlbumGridCard({
  slug,
  view,
  linkedProduct,
  isTrackUnlocked,
  onOpen,
  onPlayAlbum,
}: {
  slug: string;
  view: ResolvedAlbumView;
  linkedProduct?: CmsProductRecord;
  isTrackUnlocked: (t: MediaRecord) => boolean;
  onOpen: () => void;
  onPlayAlbum: () => void;
}) {
  const player = useMusicPlayer();
  const { t, formatMoney, formatNumber } = useI18n();
  const { ensureEngineLoaded } = player;
  useEffect(() => {
    ensureEngineLoaded();
  }, [ensureEngineLoaded]);
  const cover = resolveMediaAssetUrl(view.coverUrl);
  const activeInThisAlbum =
    player.playing &&
    view.tracks.some((tr) => tr.mediaId === player.currentTrack?.mediaId && player.currentTrack?.slug === slug);
  const allUnlocked = view.tracks.length > 0 && view.tracks.every(isTrackUnlocked);

  return (
    <Card className="group overflow-hidden transition-all hover:border-primary/50 hover:shadow-md">
      <div className="relative aspect-square w-full overflow-hidden bg-muted/40">
        {cover ? (
          <img
            src={cover}
            alt={view.album.title}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-primary/15 via-muted/40 to-card">
            <Disc3 className="h-14 w-14 text-primary/70" aria-hidden="true" />
            <span className="text-[11px] font-medium text-muted-foreground">
              {formatReleaseTypeLabel(view.album.releaseType)}
            </span>
          </div>
        )}

        <div className="absolute top-2.5 left-2.5 flex flex-wrap gap-1">
          <Badge tone="primary">{formatReleaseTypeLabel(view.album.releaseType)}</Badge>
          {view.album.featured && (
            <Badge tone="success">
              <Sparkles className="mr-0.5 h-3 w-3" aria-hidden="true" />
              {t("store.ext.apps.featured")}
            </Badge>
          )}
        </div>

        <button
          type="button"
          aria-label={`${activeInThisAlbum ? t("store.media.pause") : t("store.media.play")} ${view.album.title}`}
          onClick={(e) => {
            e.stopPropagation();
            if (activeInThisAlbum) player.togglePlayPause();
            else onPlayAlbum();
          }}
          className="absolute right-3 bottom-3 flex h-11 w-11 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform hover:scale-105 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {activeInThisAlbum ? (
            <Pause className="h-5 w-5" aria-hidden="true" />
          ) : (
            <Play className="h-5 w-5 translate-x-0.5" aria-hidden="true" />
          )}
        </button>
      </div>

      <CardBody className="space-y-2 p-3.5">
        <button
          type="button"
          onClick={onOpen}
          className="block w-full text-left focus-visible:outline-none focus-visible:underline cursor-pointer"
        >
          <div className="truncate text-sm font-bold text-foreground group-hover:text-primary">
            {view.album.title}
          </div>
          <div className="truncate text-xs text-muted-foreground">
            {view.album.artist || slug}
            {view.album.releaseDate ? ` · ${view.album.releaseDate.slice(0, 4)}` : ""}
          </div>
        </button>

        <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-muted-foreground">
          <span>
            {t("store.ext.media.trackCount", { count: formatNumber(view.tracks.length) })} ·{" "}
            {formatTotalRuntime(view.totalDurationSecs)}
          </span>
          {allUnlocked || view.album.isFree ? (
            <Badge tone="success">{view.album.isFree ? t("store.checkout.free") : t("store.ext.apps.owned")}</Badge>
          ) : linkedProduct ? (
            <Badge tone="warning">
              {formatMoney(linkedProduct.price_cents, linkedProduct.currency)}
            </Badge>
          ) : (
            <Badge tone="neutral">{t("store.media.previewBtn")}</Badge>
          )}
        </div>
      </CardBody>
    </Card>
  );
}

export function AlbumDetailView({
  slug,
  view,
  linkedProduct,
  isTrackUnlocked,
  getDownloadToken,
  onBack,
  onBuyProduct,
  onAddTrackToPlaylist,
  useMerchantAuth = false,
}: {
  slug: string;
  view: ResolvedAlbumView;
  linkedProduct?: CmsProductRecord;
  isTrackUnlocked: (t: MediaRecord) => boolean;
  getDownloadToken?: (t: MediaRecord) => string | undefined;
  onBack: () => void;
  onBuyProduct?: (productId: string) => void;
  onAddTrackToPlaylist?: (track: MediaRecord) => void;
  useMerchantAuth?: boolean;
}) {
  const player = useMusicPlayer();
  const { t, formatMoney, formatNumber } = useI18n();
  const { ensureEngineLoaded } = player;
  useEffect(() => {
    ensureEngineLoaded();
  }, [ensureEngineLoaded]);
  const { toast } = useToast();
  const [notesOpen, setNotesOpen] = useState(false);

  const cover = resolveMediaAssetUrl(view.coverUrl);
  const albumQueue = view.tracks.map((tr) =>
    toQueueTrackItem(slug, tr, isTrackUnlocked(tr), {
      albumId: view.album.albumId,
      downloadToken: getDownloadToken?.(tr),
      useMerchantAuth,
    }),
  );
  const allUnlocked = view.tracks.length > 0 && view.tracks.every(isTrackUnlocked);
  const hasLossless = view.tracks.some(
    (t) =>
      t.contentType.toLowerCase().includes("flac") ||
      t.contentType.toLowerCase().includes("wav") ||
      /\.(flac|wav)$/i.test(t.filename),
  );
  const likedIds = new Set(player.getLikedTrackIds(slug));

  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        {t("common.back")}
      </button>

      {/* Bandcamp + Spotify Hero Header */}
      <Card className="overflow-hidden">
        <CardBody className="grid gap-6 p-5 md:grid-cols-[220px_minmax(0,1fr)]">
          <div className="aspect-square w-full max-w-[220px] overflow-hidden rounded-xl border border-border bg-muted/40 shadow-md">
            {cover ? (
              <img
                src={cover}
                alt={view.album.title}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-primary/20 via-muted/40 to-card">
                <Disc3 className="h-20 w-20 text-primary/70" aria-hidden="true" />
              </div>
            )}
          </div>

          <div className="flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone="primary">{formatReleaseTypeLabel(view.album.releaseType)}</Badge>
                {view.album.genre && <Badge tone="neutral">{view.album.genre}</Badge>}
                {hasLossless && <Badge tone="success">FLAC / WAV</Badge>}
                {view.album.explicit && <Badge tone="warning">E</Badge>}
                {allUnlocked ? (
                  <Badge tone="success">
                    <CheckCircle2 className="mr-1 h-3 w-3" aria-hidden="true" />
                    {view.album.isFree ? t("store.checkout.free") : t("store.ext.feed.unlocked")}
                  </Badge>
                ) : null}
              </div>

              <h2 className="text-2xl font-bold tracking-tight text-foreground">
                {view.album.title}
              </h2>
              <div className="text-sm text-muted-foreground">
                <span className="font-semibold text-foreground">
                  {t("store.ext.apps.byAuthor", { author: view.album.artist || slug })}
                </span>
                {view.album.releaseDate ? ` · ${view.album.releaseDate}` : ""}
                {view.album.labelName ? ` · ${view.album.labelName}` : ""}
                {view.album.catalogNumber ? ` (${view.album.catalogNumber})` : ""}
              </div>
              <div className="text-xs text-muted-foreground">
                {t("store.ext.media.trackCount", { count: formatNumber(view.tracks.length) })} ·{" "}
                {formatTotalRuntime(view.totalDurationSecs)}
              </div>
              {view.album.description && (
                <p className="max-w-2xl text-xs leading-relaxed text-muted-foreground">
                  {view.album.description}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                onClick={() => player.playQueue(albumQueue, 0, false)}
                disabled={albumQueue.length === 0}
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                {t("store.media.play")}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => player.playQueue(albumQueue, 0, true)}
                disabled={albumQueue.length === 0}
              >
                <Shuffle className="h-4 w-4" aria-hidden="true" />
                {t("store.ext.media.shuffle")}
              </Button>
              {!allUnlocked && linkedProduct && onBuyProduct && (
                <Button
                  type="button"
                  variant="primary"
                  onClick={() => onBuyProduct(linkedProduct.product_id)}
                >
                  <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                  {t("store.ext.apps.buyNow")} ·{" "}
                  {formatMoney(linkedProduct.price_cents, linkedProduct.currency)}
                </Button>
              )}
              {(view.album.linerNotes || view.album.credits) && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setNotesOpen((v) => !v)}
                >
                  {notesOpen ? t("store.product.showLess") : t("store.ext.media.linerNotes")}
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  const url = `${window.location.origin}${ROUTES.storeMediaAlbum(slug, view.album.albumId)}`;
                  void copyTextToClipboard(url).then((ok) => {
                    toast({
                      kind: ok ? "success" : "error",
                      title: ok ? t("common.copied") : t("common.errorTitle"),
                      description: ok ? url : undefined,
                    });
                  });
                }}
              >
                <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                {t("common.share")}
              </Button>
            </div>
          </div>
        </CardBody>
      </Card>

      {notesOpen && (view.album.linerNotes || view.album.credits) && (
        <Card>
          <CardBody className="grid gap-4 text-xs sm:grid-cols-2">
            {view.album.linerNotes && (
              <div className="space-y-1">
                <div className="font-semibold text-foreground">{t("store.ext.media.linerNotes")}</div>
                <p className="whitespace-pre-line text-muted-foreground">{view.album.linerNotes}</p>
              </div>
            )}
            {view.album.credits && (
              <div className="space-y-1">
                <div className="font-semibold text-foreground">{t("store.ext.apps.details")}</div>
                <p className="whitespace-pre-line text-muted-foreground">{view.album.credits}</p>
              </div>
            )}
          </CardBody>
        </Card>
      )}

      {/* Numbered Spotify + Bandcamp Tracklist */}
      <Card className="overflow-hidden">
        <div className="divide-y divide-border">
          {view.tracks.map((tr, idx) => {
            const unlocked = isTrackUnlocked(tr);
            const isCurrent =
              player.currentTrack?.mediaId === tr.mediaId && player.currentTrack?.slug === slug;
            const isPlayingThis = isCurrent && player.playing;
            const isLiked = likedIds.has(tr.mediaId);

            return (
              <div
                key={tr.mediaId}
                className={`group flex items-center gap-3 px-4 py-2.5 text-xs transition-colors ${
                  isCurrent ? "bg-primary/10" : "hover:bg-muted/40"
                }`}
              >
                <button
                  type="button"
                  aria-label={`${isPlayingThis ? t("store.media.pause") : t("store.media.play")} ${tr.title}`}
                  onClick={() => {
                    if (isCurrent) player.togglePlayPause();
                    else player.playQueue(albumQueue, idx, false);
                  }}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-mono text-xs font-semibold text-muted-foreground hover:bg-primary hover:text-primary-foreground cursor-pointer"
                >
                  {isPlayingThis ? (
                    <Pause className="h-3.5 w-3.5 text-primary group-hover:text-primary-foreground" aria-hidden="true" />
                  ) : isCurrent ? (
                    <Play className="h-3.5 w-3.5 text-primary group-hover:text-primary-foreground" aria-hidden="true" />
                  ) : (
                    <>
                      <span className="group-hover:hidden">
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <Play className="hidden h-3.5 w-3.5 group-hover:block" aria-hidden="true" />
                    </>
                  )}
                </button>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    {isPlayingThis && (
                      <span
                        aria-hidden="true"
                        className="inline-flex h-3 items-end gap-[2px] shrink-0"
                      >
                        <span className="h-full w-0.5 animate-pulse motion-reduce:animate-none rounded-full bg-primary" />
                        <span className="h-2/3 w-0.5 animate-pulse motion-reduce:animate-none rounded-full bg-primary [animation-delay:150ms]" />
                        <span className="h-4/5 w-0.5 animate-pulse motion-reduce:animate-none rounded-full bg-primary [animation-delay:300ms]" />
                      </span>
                    )}
                    <span
                      className={`truncate font-semibold ${
                        isCurrent ? "text-primary" : "text-foreground"
                      }`}
                    >
                      {tr.title}
                    </span>
                    {!unlocked && (
                      <Badge tone="warning">
                        <Lock className="mr-0.5 h-2.5 w-2.5" aria-hidden="true" />
                        {t("store.media.previewBtn")} {Math.round(tr.previewDurationSecs || 30)}s
                      </Badge>
                    )}
                  </div>
                  <div className="truncate text-[11px] text-muted-foreground">
                    {tr.artist || view.album.artist || slug} · {formatAudioQualityBadge(tr)}
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={`${isLiked ? t("common.remove") : t("store.ext.feed.like")} ${tr.title}`}
                    onClick={() => {
                      const next = player.toggleLikeTrack(slug, tr.mediaId);
                      toast({
                        kind: "info",
                        title: `${next ? t("store.ext.feed.liked") : t("common.remove")} · ${tr.title}`,
                      });
                    }}
                    className={`rounded-md p-1.5 cursor-pointer ${
                      isLiked ? "text-rose-500" : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Heart className={`h-3.5 w-3.5 ${isLiked ? "fill-current" : ""}`} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={`${t("store.ext.media.addToQueue")} · ${tr.title}`}
                    onClick={() => {
                      player.enqueueEnd(albumQueue[idx]);
                      toast({ kind: "success", title: `${t("store.ext.media.addToQueue")} · ${tr.title}` });
                    }}
                    className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                  >
                    <ListPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  {onAddTrackToPlaylist && (
                    <button
                      type="button"
                      aria-label={`${t("store.ext.media.addToPlaylist")} · ${tr.title}`}
                      onClick={() => onAddTrackToPlaylist(tr)}
                      className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                  {unlocked && tr.allowDownload && (
                    <a
                      href={buildMediaDownloadUrl(slug, tr.mediaId, getDownloadToken?.(tr))}
                      aria-label={`${t("common.download")} ${tr.title}`}
                      className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  )}
                  <span className="w-11 text-right font-mono text-[11px] text-muted-foreground">
                    {formatTrackDuration(tr.durationSecs)}
                  </span>
                </div>
              </div>
            );
          })}
          {view.tracks.length === 0 && (
            <div className="flex items-center justify-center gap-2 p-8 text-xs text-muted-foreground">
              <Music className="h-4 w-4" aria-hidden="true" />
              {t("store.ext.media.emptySection")}
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
