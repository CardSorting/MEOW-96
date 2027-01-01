// [LAYER: UI]
import { lazy, Suspense } from "react";
import {
  CheckCircle2,
  Film,
  Flag,
  Heart,
  ListPlus,
  Lock,
  Music,
  Pause,
  Play,
  Plus,
  ShoppingBag,
} from "lucide-react";
import { resolveMediaAssetUrl, type MediaRecord } from "@/api/media";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { useI18n } from "@/i18n/context";
import type { ReportPreset } from "@/lib/storefront-policies";
import { formatAudioQualityBadge, formatTrackDuration } from "@/lib/music-helpers";

const MediaPlayer = lazy(() =>
  import("@/components/MediaPlayer").then((m) => ({ default: m.MediaPlayer })),
);

interface StoreAudioTrackRowProps {
  item: MediaRecord;
  unlocked: boolean;
  priceLabel?: string;
  isCurrent: boolean;
  isPlayingThis: boolean;
  isLiked: boolean;
  onToggleOrPlay: () => void;
  onBuyLinkedProduct?: () => void;
  onToggleLike: () => void;
  onEnqueue: () => void;
  onAddToPlaylist: () => void;
  onReport: (preset: ReportPreset) => void;
}

export function StoreAudioTrackRow({
  item,
  unlocked,
  priceLabel,
  isCurrent,
  isPlayingThis,
  isLiked,
  onToggleOrPlay,
  onBuyLinkedProduct,
  onToggleLike,
  onEnqueue,
  onAddToPlaylist,
  onReport,
}: StoreAudioTrackRowProps) {
  const { t } = useI18n();
  const cover = resolveMediaAssetUrl(item.coverUrl || item.posterCdnPath);

  return (
    <div
      className={`group flex flex-wrap items-center gap-3 px-4 py-2.5 text-xs transition-colors ${
        isCurrent ? "bg-primary/10" : "hover:bg-muted/40"
      }`}
    >
      <button
        type="button"
        aria-label={`${isPlayingThis ? t("store.media.pause") : t("store.media.play")} ${item.title}`}
        onClick={onToggleOrPlay}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-card font-mono text-xs hover:bg-primary hover:text-primary-foreground cursor-pointer"
      >
        {isPlayingThis ? (
          <Pause className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <Play className="h-3.5 w-3.5 translate-x-0.5" aria-hidden="true" />
        )}
      </button>

      {cover ? (
        <img
          src={cover}
          alt=""
          className="h-10 w-10 shrink-0 rounded-md border border-border object-cover"
        />
      ) : (
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-border bg-muted/40">
          <Music className="h-4 w-4 text-primary" aria-hidden="true" />
        </div>
      )}

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`truncate font-semibold ${
              isCurrent ? "text-primary" : "text-foreground"
            }`}
          >
            {item.title}
          </span>
          {unlocked ? (
            <Badge tone="success">
              <CheckCircle2 className="mr-0.5 h-2.5 w-2.5" aria-hidden="true" />
              {item.isFree ? t("store.checkout.free") : t("store.ext.feed.unlocked")}
            </Badge>
          ) : (
            <Badge tone="warning">
              <Lock className="mr-0.5 h-2.5 w-2.5" aria-hidden="true" />
              {t("store.media.previewBtn")} {Math.round(item.previewDurationSecs || 30)}s
            </Badge>
          )}
        </div>
        <div className="truncate text-[11px] text-muted-foreground">
          {[item.artist, item.album, formatAudioQualityBadge(item)]
            .filter(Boolean)
            .join(" · ")}
        </div>
      </div>

      <div className="flex items-center gap-1">
        {!unlocked && onBuyLinkedProduct && priceLabel && (
          <Button type="button" size="sm" onClick={onBuyLinkedProduct}>
            <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
            {priceLabel}
          </Button>
        )}
        <button
          type="button"
          aria-label={`${isLiked ? t("common.remove") : t("store.ext.feed.like")} ${item.title}`}
          onClick={onToggleLike}
          className={`rounded-md p-1.5 cursor-pointer ${
            isLiked ? "text-rose-500" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <Heart className={`h-3.5 w-3.5 ${isLiked ? "fill-current" : ""}`} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label={`${t("store.ext.media.addToQueue")} · ${item.title}`}
          onClick={onEnqueue}
          className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
        >
          <ListPlus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label={`${t("store.ext.media.addToPlaylist")} · ${item.title}`}
          onClick={onAddToPlaylist}
          className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label={`${t("store.footer.reportAbuse")} · ${item.title}`}
          onClick={() =>
            onReport({
              targetKind: "media",
              targetId: item.mediaId,
              targetLabel: item.title,
              defaultCategory: "copyright_ip",
            })
          }
          className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
        >
          <Flag className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <span className="w-11 text-right font-mono text-[11px] text-muted-foreground">
          {formatTrackDuration(item.durationSecs)}
        </span>
      </div>
    </div>
  );
}

interface StoreVideoClipCardProps {
  slug: string;
  item: MediaRecord;
  unlocked: boolean;
  downloadToken?: string;
  priceLabel?: string;
  onRequestUnlock?: () => void;
  onReport: (preset: ReportPreset) => void;
}

export function StoreVideoClipCard({
  slug,
  item,
  unlocked,
  downloadToken,
  priceLabel,
  onRequestUnlock,
  onReport,
}: StoreVideoClipCardProps) {
  const { t } = useI18n();
  return (
    <Card>
      <CardBody className="space-y-3.5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone="primary">
                <Film className="mr-1 h-3 w-3" aria-hidden="true" />
                {t("store.ext.media.videos")}
              </Badge>
              {item.width && item.height && (
                <Badge tone="neutral">
                  {item.width}×{item.height}
                </Badge>
              )}
              {item.genre && <Badge tone="neutral">{item.genre}</Badge>}
            </div>
            <h2 className="text-base font-semibold text-foreground">{item.title}</h2>
            {item.artist && (
              <div className="text-xs text-muted-foreground">{item.artist}</div>
            )}
          </div>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() =>
              onReport({
                targetKind: "media",
                targetId: item.mediaId,
                targetLabel: item.title,
                defaultCategory: "copyright_ip",
              })
            }
          >
            <Flag className="h-3.5 w-3.5" aria-hidden="true" />
            {t("store.footer.reportAbuse")}
          </Button>
        </div>
        <Suspense fallback={<div className="h-14 animate-pulse rounded-xl bg-muted/50" />}>
          <MediaPlayer
            slug={slug}
            mediaId={item.mediaId}
            kind="video"
            title={item.title}
            artist={item.artist}
            coverUrl={item.coverUrl}
            posterUrl={item.posterCdnPath}
            previewUrl={item.previewCdnPath}
            durationSecs={item.durationSecs}
            previewDurationSecs={item.previewDurationSecs}
            unlocked={unlocked}
            allowDownload={item.allowDownload}
            downloadToken={downloadToken}
            priceLabel={priceLabel}
            onRequestUnlock={onRequestUnlock}
          />
        </Suspense>
      </CardBody>
    </Card>
  );
}
