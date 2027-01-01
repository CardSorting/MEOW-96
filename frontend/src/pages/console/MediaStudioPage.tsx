// [LAYER: UI]
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { Disc3, DollarSign, Film, ListMusic, MessageSquare, Music, Play, RefreshCw, Search, Sparkles, Trash2 } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { getOpsOverview, parseStorefrontConfig, publishStorefront, saveStorefrontConfig } from "@/api/console";
import { resolveCdnImageUrl } from "@/lib/cdn";
import { formatBytes, formatCents } from "@/lib/format";
import { toQueueTrackItem } from "@/lib/music-helpers";
import {
  deleteMediaItem,
  getMerchantMedia,
  regenerateMediaPreview,
  updateMediaMetadata,
  updateMediaSettings,
  type MediaAlbumRecord,
  type MediaCapabilities,
  type MediaPlaylistRecord,
  type MediaPublishStatus,
  type MediaRecord,
  type MediaStoreSettings,
  type VideoQualityPreset,
} from "@/api/media";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ConsoleSectionNav } from "@/components/ui/ConsoleSectionNav";
import { Input, Select } from "@/components/ui/Input";
import { PageHeader } from "@/components/ui/PageHeader";
import { CardGridSkeleton } from "@/components/ui/Skeleton";
import { EmptyState, ErrorState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import { useMusicPlayer } from "@/lib/music-player-context";
import { ROUTES } from "@/lib/routes";
import type { CmsProductRecord } from "@/types/galx";
import { getBillingSummary } from "@/api/billing";
import { EditListingModal, type EditListingTarget } from "@/components/console/EditListingModal";
import { PlanUpgradeBanner } from "@/components/console/PlanUpgradeBanner";
import { MediaUploadCard } from "./MediaUploadCard";
import { DraftStoreBanner, NoStoreState } from "./NoStoreState";

const MediaPlayer = lazy(() =>
  import("@/components/MediaPlayer").then((m) => ({ default: m.MediaPlayer })),
);
const MusicAlbumsPanel = lazy(() =>
  import("./MusicAlbumsPanel").then((m) => ({ default: m.MusicAlbumsPanel })),
);
const MusicPlaylistsPanel = lazy(() =>
  import("./MusicPlaylistsPanel").then((m) => ({ default: m.MusicPlaylistsPanel })),
);

const DEFAULT_SETTINGS: MediaStoreSettings = {
  enabled: true,
  showInNav: true,
  allowDownloadsDefault: true,
  autoCompressVideos: true,
  defaultVideoQuality: "studio_transparent",
  defaultAudioPreviewSecs: 30,
  defaultVideoPreviewSecs: 15,
};

export function MediaStudioPage() {
  const { activeStore, activeSlug, principal, upsertStore } = useAuth();
  const [storageUsage, setStorageUsage] = useState<{
    usedBytes: number;
    quotaBytes: number;
  } | null>(null);

  useEffect(() => {
    void getBillingSummary()
      .then((s) =>
        setStorageUsage({
          usedBytes: s.storage_used_bytes,
          quotaBytes: s.storage_quota_bytes,
        }),
      )
      .catch(() => null);
  }, [activeSlug]);
  const { t } = useI18n();
  const { toast } = useToast();
  const player = useMusicPlayer();
  const { ensureEngineLoaded } = player;

  useEffect(() => {
    ensureEngineLoaded();
  }, [ensureEngineLoaded]);

  const { section } = useParams<{ section?: string }>();
  const liveSlug = activeStore?.published?.slug || activeSlug || "";
  const studioTab: "tracks" | "albums" | "playlists" =
    section === "albums" || section === "playlists" ? section : "tracks";
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [settings, setSettings] = useState<MediaStoreSettings>(DEFAULT_SETTINGS);
  const [capabilities, setCapabilities] = useState<MediaCapabilities | null>(null);
  const [media, setMedia] = useState<MediaRecord[]>([]);
  const [albums, setAlbums] = useState<MediaAlbumRecord[]>([]);
  const [playlists, setPlaylists] = useState<MediaPlaylistRecord[]>([]);
  const albumsByTrackId = useMemo(() => {
    const map = new Map<string, MediaAlbumRecord[]>();
    for (const a of albums) {
      for (const tid of a.trackIds) {
        const list = map.get(tid);
        if (list) list.push(a);
        else map.set(tid, [a]);
      }
    }
    return map;
  }, [albums]);
  const playlistsByTrackId = useMemo(() => {
    const map = new Map<string, MediaPlaylistRecord[]>();
    for (const p of playlists) {
      for (const tid of p.trackIds) {
        const list = map.get(tid);
        if (list) list.push(p);
        else map.set(tid, [p]);
      }
    }
    return map;
  }, [playlists]);
  const [products, setProducts] = useState<CmsProductRecord[]>([]);
  const [auditionId, setAuditionId] = useState<string | null>(null);
  const [editTarget, setEditTarget] = useState<EditListingTarget | null>(null);
  const [trackSearch, setTrackSearch] = useState("");
  const [kindFilter, setKindFilter] = useState<"all" | "audio" | "video">("all");
  const [confirmAction, setConfirmAction] = useState<
    | { kind: "delete"; item: MediaRecord }
    | { kind: "disable" }
    | null
  >(null);

  const audioTracks = useMemo(() => media.filter((m) => m.kind === "audio"), [media]);
  const filteredMedia = useMemo(() => {
    const q = trackSearch.trim().toLowerCase();
    return media.filter((m) => {
      if (kindFilter !== "all" && m.kind !== kindFilter) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.artist.toLowerCase().includes(q) ||
        m.album.toLowerCase().includes(q) ||
        m.genre.toLowerCase().includes(q)
      );
    });
  }, [media, trackSearch, kindFilter]);

  const load = useCallback(async () => {
    if (!liveSlug) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [medRes, opsRes] = await Promise.all([
        getMerchantMedia(liveSlug),
        getOpsOverview(liveSlug).catch(() => null),
      ]);
      setSettings(medRes.settings ?? DEFAULT_SETTINGS);
      setCapabilities(medRes.capabilities ?? null);
      setMedia(medRes.media ?? []);
      setAlbums(medRes.albums ?? []);
      setPlaylists(medRes.playlists ?? []);
      setProducts(opsRes?.products ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load Audio & Video Studio");
    } finally {
      setLoading(false);
    }
  }, [liveSlug]);

  useEffect(() => {
    void load();
  }, [load]);

  async function syncMediaEnabledFlag(nextEnabled: boolean) {
    if (!activeStore) return;
    const cfg = parseStorefrontConfig(activeStore);
    const nextCfg = { ...cfg, mediaEnabled: nextEnabled };
    const updatedApp = activeStore.published
      ? await publishStorefront(activeStore.app_id, {
          slug: activeStore.published.slug,
          visibility: activeStore.published.visibility,
          custom_domain: cfg.customDomain.trim() || undefined,
          config: nextCfg,
        })
      : await saveStorefrontConfig(activeStore.app_id, nextCfg, products);
    upsertStore(updatedApp);
  }

  async function handleSaveSettings(nextPartial: Partial<MediaStoreSettings>, toastTitle: string) {
    if (!liveSlug) return;
    setBusy(true);
    try {
      const updated = await updateMediaSettings(liveSlug, nextPartial);
      setSettings(updated);
      if (nextPartial.enabled !== undefined) {
        await syncMediaEnabledFlag(updated.enabled).catch(() => undefined);
      }
      toast({ kind: "success", title: toastTitle });
    } catch (err) {
      toast({
        kind: "error",
        title: "Failed to save settings",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleRegeneratePreview(item: MediaRecord) {
    if (!liveSlug) return;
    try {
      const updated = await regenerateMediaPreview(liveSlug, item.mediaId);
      setMedia((prev) => prev.map((m) => (m.mediaId === updated.mediaId ? updated : m)));
      toast({
        kind: "success",
        title: "Preview regenerated",
        description: `${updated.previewDurationSecs.toFixed(1)}s preview updated.`,
      });
    } catch (err) {
      toast({
        kind: "error",
        title: "Regenerate failed",
        description: err instanceof Error ? err.message : "Error",
      });
    }
  }

  async function handleToggleStatus(item: MediaRecord) {
    if (!liveSlug) return;
    const nextStatus: MediaPublishStatus = item.status === "published" ? "draft" : "published";
    try {
      const updated = await updateMediaMetadata(liveSlug, item.mediaId, { status: nextStatus });
      setMedia((prev) => prev.map((m) => (m.mediaId === updated.mediaId ? updated : m)));
      toast({ kind: "success", title: `Status updated to ${formatStatusLabel(nextStatus)}` });
    } catch (err) {
      toast({
        kind: "error",
        title: "Update failed",
        description: err instanceof Error ? err.message : "Error",
      });
    }
  }

  if (!activeStore) {
    return (
      <NoStoreState description="Select or create a store to upload and sell Audio/Music & Video Clips." />
    );
  }
  if (loading && media.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader
          title={t("console.page.media")}
          description={t("console.ext.creator.mediaSubtitle")}
        />
        <CardGridSkeleton count={3} label={t("common.loading")} />
      </div>
    );
  }
  if (error) return <ErrorState message={error} onRetry={() => void load()} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("console.page.media")}
        description={t("console.ext.creator.mediaSubtitle")}
        badge={
          <Badge tone={settings.enabled ? "success" : "neutral"}>
            {settings.enabled ? t("common.enabled") : t("common.disabled")}
          </Badge>
        }
        actions={
          <Button
            type="button"
            size="sm"
            variant={settings.enabled ? "outline" : "primary"}
            loading={busy}
            onClick={() => {
              if (settings.enabled) setConfirmAction({ kind: "disable" });
              else void handleSaveSettings({ enabled: true }, "Media showcase enabled");
            }}
          >
            {settings.enabled ? "Disable Showcase" : "Enable Showcase"}
          </Button>
        }
      />

      <DraftStoreBanner store={activeStore} />

      <Card>
        <CardBody className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={capabilities?.hasFfmpeg ? "success" : "warning"}>
              {capabilities?.hasFfmpeg ? "Transcoding Ready" : "Standard Upload Mode"}
            </Badge>
            <Badge tone={capabilities?.autoPreviewAvailable ? "success" : "neutral"}>
              {capabilities?.autoPreviewAvailable ? "Auto-Preview + Poster Active" : "Basic Preview"}
            </Badge>
            <Badge tone="neutral">Max 128 MiB Upload</Badge>
            {storageUsage && storageUsage.quotaBytes > 0 && (
              <Badge
                tone={
                  storageUsage.usedBytes / storageUsage.quotaBytes >= 0.85
                    ? "warning"
                    : "neutral"
                }
              >
                Storage: {formatBytes(storageUsage.usedBytes)} /{" "}
                {formatBytes(storageUsage.quotaBytes)}
              </Badge>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.autoCompressVideos}
                onChange={(e) =>
                  void handleSaveSettings(
                    { autoCompressVideos: e.target.checked },
                    "Optimization preference updated",
                  )
                }
              />
              <span>Auto-Optimize Media</span>
            </label>
            <Select
              aria-label="Default video quality preset"
              value={settings.defaultVideoQuality}
              onChange={(e) =>
                void handleSaveSettings(
                  { defaultVideoQuality: e.target.value as VideoQualityPreset },
                  "Default quality preset saved",
                )
              }
              className="w-52"
            >
              <option value="studio_transparent">High Quality (4K / Transparent)</option>
              <option value="balanced_web">Balanced Web (1080p)</option>
              <option value="compact">Compact (720p)</option>
            </Select>
          </div>
        </CardBody>
      </Card>

      {storageUsage &&
        storageUsage.quotaBytes > 0 &&
        storageUsage.usedBytes / storageUsage.quotaBytes >= 0.8 && (
          <PlanUpgradeBanner
            title="Storage quota nearing limit"
            description={`Using ${formatBytes(storageUsage.usedBytes)} of ${formatBytes(storageUsage.quotaBytes)}. Upgrade to Growth (50 GB) or Studio (500 GB) to continue uploading media & eBooks.`}
            currentTier={principal?.plan_tier ?? "free"}
            targetPlan={principal?.plan_tier === "standard" ? "studio" : "growth"}
          />
        )}

      <ConsoleSectionNav
        ariaLabel="Music and media studio sections"
        items={[
          {
            id: "tracks",
            label: `Tracks & Clips (${media.length})`,
            to: ROUTES.consoleMedia,
            end: true,
            icon: Music,
          },
          {
            id: "albums",
            label: `Albums & Releases (${albums.length})`,
            to: ROUTES.consoleMediaSection("albums"),
            icon: Disc3,
          },
          {
            id: "playlists",
            label: `Playlists (${playlists.length})`,
            to: ROUTES.consoleMediaSection("playlists"),
            icon: ListMusic,
          },
        ]}
      />

      {studioTab === "albums" && (
        <Suspense fallback={<CardGridSkeleton count={2} label="Loading albums panel..." />}>
          <MusicAlbumsPanel
            liveSlug={liveSlug}
            activeStore={activeStore}
            audioTracks={audioTracks}
            albums={albums}
            products={products}
            onAlbumsChange={setAlbums}
            onProductCreated={(prod) => setProducts((prev) => [prod, ...prev])}
            upsertStore={upsertStore}
          />
        </Suspense>
      )}

      {studioTab === "playlists" && (
        <Suspense fallback={<CardGridSkeleton count={2} label="Loading playlists panel..." />}>
          <MusicPlaylistsPanel
            liveSlug={liveSlug}
            activeStore={activeStore}
            audioTracks={audioTracks}
            playlists={playlists}
            onPlaylistsChange={setPlaylists}
            upsertStore={upsertStore}
          />
        </Suspense>
      )}

      {studioTab === "tracks" && (
        <>
          <MediaUploadCard
            liveSlug={liveSlug}
            activeStore={activeStore}
            settings={settings}
            products={products}
            onUploaded={(created) => setMedia((prev) => [created, ...prev])}
            onProductCreated={(prod) => setProducts((prev) => [prod, ...prev])}
            upsertStore={upsertStore}
          />

          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-foreground">
                Published &amp; Draft Audio/Video ({filteredMedia.length}
                {filteredMedia.length !== media.length ? ` of ${media.length}` : ""})
              </h2>
              {media.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute top-2.5 start-2.5 h-3.5 w-3.5 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <Input
                      aria-label="Filter uploaded tracks and clips"
                      value={trackSearch}
                      onChange={(e) => setTrackSearch(e.target.value)}
                      placeholder="Filter title, artist, album..."
                      className="h-8 w-48 ps-8 text-xs"
                    />
                  </div>
                  {(["all", "audio", "video"] as const).map((k) => (
                    <Button
                      key={k}
                      type="button"
                      size="sm"
                      variant={kindFilter === k ? "primary" : "outline"}
                      onClick={() => setKindFilter(k)}
                    >
                      {k === "all" ? "All" : k === "audio" ? "Audio" : "Video"}
                    </Button>
                  ))}
                </div>
              )}
            </div>
            {filteredMedia.length === 0 ? (
              <EmptyState
                headingLevel="h3"
                title={
                  media.length === 0
                    ? "No audio tracks or video clips uploaded yet"
                    : "No tracks match your current filter"
                }
                description={
                  media.length === 0
                    ? "Upload a track or video clip above to preview and sell it on your storefront."
                    : "Try clearing the search query or switching the media type filter."
                }
              />
            ) : (
              filteredMedia.map((item) => {
                const thumb = resolveCdnImageUrl(item.coverUrl || item.posterCdnPath);
                const isAuditioning = auditionId === item.mediaId;
                const memberAlbums = albumsByTrackId.get(item.mediaId) ?? [];
                const memberPlaylists = playlistsByTrackId.get(item.mediaId) ?? [];
                const linkedProd = item.productId
                  ? products.find((p) => p.product_id === item.productId)
                  : undefined;
            return (
              <Card key={item.mediaId}>
                <CardBody className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex gap-3">
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={item.title}
                          className="h-16 w-24 shrink-0 rounded-lg border border-border object-cover"
                        />
                      ) : (
                        <div className="flex h-16 w-24 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/40">
                          {item.kind === "video" ? (
                            <Film className="h-6 w-6 text-primary" aria-hidden="true" />
                          ) : (
                            <Music className="h-6 w-6 text-primary" aria-hidden="true" />
                          )}
                        </div>
                      )}
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge tone="primary">{item.kind.toUpperCase()}</Badge>
                          <Badge tone={statusTone(item.status)}>
                            {formatStatusLabel(item.status)}
                          </Badge>
                          <Badge tone={item.isFree ? "success" : "warning"}>
                            {item.isFree
                              ? "Free"
                              : linkedProd
                                ? formatCents(linkedProd.price_cents, linkedProd.currency)
                                : "For Sale"}
                          </Badge>
                          {item.processing.bytesSaved > 0 && (
                            <Badge tone="success">
                              <Sparkles className="me-1 h-3 w-3" aria-hidden="true" />
                              {formatBytes(item.processing.originalSizeBytes)} →{" "}
                              {formatBytes(item.processing.processedSizeBytes)} (-
                              {item.processing.savingsPercent}%)
                            </Badge>
                          )}
                        </div>
                        <div className="text-sm font-semibold text-foreground">{item.title}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {item.artist ? `${item.artist} · ` : ""}
                          {item.durationSecs.toFixed(1)}s
                          {item.width && item.height ? ` · ${item.width}×${item.height}` : ""}
                          {item.previewEnabled
                            ? ` · Preview ${item.previewDurationSecs.toFixed(1)}s`
                            : ""}
                        </div>
                        {(memberAlbums.length > 0 || memberPlaylists.length > 0) && (
                          <div className="flex flex-wrap items-center gap-1 pt-0.5">
                            {memberAlbums.map((a) => (
                              <Badge key={a.albumId} tone="neutral">
                                <Disc3 className="me-1 h-2.5 w-2.5" aria-hidden="true" />
                                {a.title}
                              </Badge>
                            ))}
                            {memberPlaylists.map((p) => (
                              <Badge key={p.playlistId} tone="neutral">
                                <ListMusic className="me-1 h-2.5 w-2.5" aria-hidden="true" />
                                {p.title}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {item.kind === "audio" && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            player.playTrack(
                              toQueueTrackItem(liveSlug, item, true, { useMerchantAuth: true }),
                              audioTracks.map((tr) =>
                                toQueueTrackItem(liveSlug, tr, true, { useMerchantAuth: true }),
                              ),
                            )
                          }
                        >
                          <Play className="h-3.5 w-3.5" aria-hidden="true" />
                          Play in Dock
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setAuditionId(isAuditioning ? null : item.mediaId)}
                      >
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        {isAuditioning ? "Hide Player" : "Audition"}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void handleRegeneratePreview(item)}
                      >
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        Regen Preview
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setEditTarget({
                            kind: "media",
                            id: item.mediaId,
                            title: item.title,
                            skuPrefix: "MED",
                            category: item.kind === "video" ? "Video Clips" : "Audio & Music",
                            currentProductId: item.productId,
                            isFree: item.isFree,
                            status: item.status === "draft" ? "draft" : "published",
                            coverUrl: item.coverUrl,
                          })
                        }
                      >
                        <DollarSign className="h-3.5 w-3.5" aria-hidden="true" />
                        Edit Price
                      </Button>
                      <Link
                        to={`${ROUTES.consoleMessages}?attach=${encodeURIComponent(`media:${item.mediaId}`)}`}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-foreground hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                        Send in Chat
                      </Link>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void handleToggleStatus(item)}
                      >
                        {item.status === "published" ? "Move to Draft" : "Publish"}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        aria-label={`Delete ${item.title}`}
                        onClick={() => setConfirmAction({ kind: "delete", item })}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-destructive" aria-hidden="true" />
                      </Button>
                    </div>
                  </div>

                  {isAuditioning && (
                    <Suspense fallback={null}>
                      <MediaPlayer
                        slug={liveSlug}
                        mediaId={item.mediaId}
                        kind={item.kind}
                        title={item.title}
                        artist={item.artist}
                        coverUrl={item.coverUrl}
                        posterUrl={item.posterCdnPath}
                        previewUrl={item.previewCdnPath}
                        durationSecs={item.durationSecs}
                        previewDurationSecs={item.previewDurationSecs}
                        waveformPeaks={item.waveformPeaks}
                        unlocked
                        allowDownload={item.allowDownload}
                        useMerchantAuth
                      />
                    </Suspense>
                  )}
                </CardBody>
              </Card>
            );
          })
        )}
      </section>
        </>
      )}

      <EditListingModal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        slug={liveSlug}
        target={editTarget}
        products={products}
        onProductCreated={(prod) => setProducts((prev) => [prod, ...prev])}
        onProductUpdated={(prod) =>
          setProducts((prev) => prev.map((p) => (p.product_id === prod.product_id ? prod : p)))
        }
        onSave={async ({ productId, isFree, status }) => {
          if (!editTarget) return;
          const updated = await updateMediaMetadata(liveSlug, editTarget.id, {
            productId: isFree ? "" : productId ?? "",
            isFree,
            status,
          });
          setMedia((prev) => prev.map((m) => (m.mediaId === updated.mediaId ? updated : m)));
          toast({ kind: "success", title: "Media pricing updated" });
        }}
      />

      <ConfirmDialog
        open={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        tone={confirmAction?.kind === "delete" ? "destructive" : "warning"}
        title={
          confirmAction?.kind === "disable"
            ? "Disable Storefront Media Showcase?"
            : `Delete "${confirmAction?.item.title ?? ""}"?`
        }
        description={
          confirmAction?.kind === "disable"
            ? "Shoppers will no longer see the Audio & Video showcase tab on your public storefront until you re-enable it."
            : "This permanently removes the media file and preview clip from storage."
        }
        confirmLabel={confirmAction?.kind === "disable" ? "Disable Showcase" : "Delete Media"}
        onConfirm={async () => {
          if (!confirmAction) return;
          const act = confirmAction;
          setConfirmAction(null);
          if (act.kind === "disable") {
            await handleSaveSettings({ enabled: false }, "Media showcase disabled");
            return;
          }
          try {
            await deleteMediaItem(liveSlug, act.item.mediaId);
            setMedia((prev) => prev.filter((m) => m.mediaId !== act.item.mediaId));
            toast({ kind: "success", title: `Deleted ${act.item.title}` });
          } catch (err) {
            toast({
              kind: "error",
              title: "Delete failed",
              description: err instanceof Error ? err.message : "Error",
            });
          }
        }}
      />
    </div>
  );
}
