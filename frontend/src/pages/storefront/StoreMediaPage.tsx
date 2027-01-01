// [LAYER: UI]
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  Disc3,
  Film,
  ListMusic,
  Music,
  Play,
  Search,
  Shuffle,
} from "lucide-react";
import type { DigitalEntitlementRecord } from "@/api/digital";
import {
  getPublicMediaCatalog,
  type MediaAlbumRecord,
  type MediaPlaylistRecord,
  type MediaRecord,
} from "@/api/media";
import { addToStoreCart } from "@/api/storefront";
import { AlbumDetailView, AlbumGridCard } from "@/components/music/AlbumCardAndView";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input, Select } from "@/components/ui/Input";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useStorefront } from "@/layouts/StorefrontLayout";
import {
  buildEffectiveAlbums,
  toQueueTrackItem,
} from "@/lib/music-helpers";
import { useMusicPlayer } from "@/lib/music-player-context";
import { StoreAudioTrackRow, StoreVideoClipCard } from "./StoreMediaItemCard";

const PlaylistsBrowserView = lazy(() =>
  import("@/components/music/PlaylistView").then((m) => ({
    default: m.PlaylistsBrowserView,
  })),
);
const AddToPlaylistModal = lazy(() =>
  import("@/components/music/AddToPlaylistModal").then((m) => ({
    default: m.AddToPlaylistModal,
  })),
);

type MediaHubTab = "albums" | "playlists" | "tracks" | "videos";

export function StoreMediaPage() {
  const { slug, catalog, mediaCatalog, setCartDirect, openCartDrawer, openReportModal } = useStorefront();
  const { toast } = useToast();
  const { t, formatMoney, formatNumber } = useI18n();
  const player = useMusicPlayer();
  const { ensureEngineLoaded, syncStoreLibrary } = player;

  useEffect(() => {
    ensureEngineLoaded();
  }, [ensureEngineLoaded]);

  const [searchParams, setSearchParams] = useSearchParams();
  const searchParamsRef = useRef(searchParams);
  searchParamsRef.current = searchParams;
  const [enabled, setEnabled] = useState(true);
  const [media, setMedia] = useState<MediaRecord[]>([]);
  const [albums, setAlbums] = useState<MediaAlbumRecord[]>([]);
  const [playlists, setPlaylists] = useState<MediaPlaylistRecord[]>([]);
  const [entitlements, setEntitlements] = useState<DigitalEntitlementRecord[]>([]);
  const [unlockedIds, setUnlockedIds] = useState<Set<string>>(new Set());
  const urlTab = searchParams.get("tab");
  const initialTab: MediaHubTab =
    urlTab === "albums" || urlTab === "playlists" || urlTab === "tracks" || urlTab === "videos"
      ? urlTab
      : "albums";
  const [tab, setTabState] = useState<MediaHubTab>(initialTab);
  const [selectedAlbumId, setSelectedAlbumIdState] = useState<string | null>(
    searchParams.get("album"),
  );
  const [selectedPlaylistId, setSelectedPlaylistIdState] = useState<string | null>(
    searchParams.get("playlist"),
  );
  const [activeGenre, setActiveGenre] = useState<string>("");
  const [sortBy, setSortBy] = useState<"newest" | "title" | "longest" | "free_first">("newest");
  const [playlistModalTrack, setPlaylistModalTrack] = useState<MediaRecord | null>(null);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const setTab = useCallback(
    (next: MediaHubTab) => {
      setTabState(next);
      setSelectedAlbumIdState(null);
      setSelectedPlaylistIdState(null);
      const nextParams = new URLSearchParams(searchParams);
      nextParams.set("tab", next);
      nextParams.delete("album");
      nextParams.delete("playlist");
      setSearchParams(nextParams, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  const setSelectedAlbumId = useCallback(
    (albumId: string | null) => {
      setSelectedAlbumIdState(albumId);
      const nextParams = new URLSearchParams(searchParams);
      nextParams.set("tab", "albums");
      if (albumId) nextParams.set("album", albumId);
      else nextParams.delete("album");
      nextParams.delete("playlist");
      setSearchParams(nextParams, { replace: false });
    },
    [searchParams, setSearchParams],
  );

  const setSelectedPlaylistId = useCallback(
    (playlistId: string | null) => {
      setSelectedPlaylistIdState(playlistId);
      const nextParams = new URLSearchParams(searchParams);
      nextParams.set("tab", "playlists");
      if (playlistId) nextParams.set("playlist", playlistId);
      else nextParams.delete("playlist");
      nextParams.delete("album");
      setSearchParams(nextParams, { replace: false });
    },
    [searchParams, setSearchParams],
  );

  useEffect(() => {
    const tParam = searchParams.get("tab");
    const aParam = searchParams.get("album");
    const pParam = searchParams.get("playlist");
    if (tParam === "albums" || tParam === "playlists" || tParam === "tracks" || tParam === "videos") {
      setTabState(tParam);
    }
    setSelectedAlbumIdState(aParam);
    setSelectedPlaylistIdState(pParam);
  }, [searchParams]);

  const applyCatalog = useCallback(
    (res: NonNullable<typeof mediaCatalog>) => {
      setEnabled(Boolean(res.enabled));
      const items = res.media ?? [];
      const albs = res.albums ?? [];
      const plss = res.playlists ?? [];
      setMedia(items);
      setAlbums(albs);
      setPlaylists(plss);
      setEntitlements(res.entitlements ?? []);
      setUnlockedIds(new Set(res.unlockedMediaIds ?? []));

      const hasAudio = items.some((m) => m.kind === "audio");
      const hasVideo = items.some((m) => m.kind === "video");
      if (!searchParamsRef.current.get("tab")) {
        if (!hasAudio && hasVideo) setTabState("videos");
        else if (
          albs.length === 0 &&
          !items.some((m) => m.kind === "audio" && m.album.trim()) &&
          hasAudio
        ) {
          setTabState("tracks");
        }
      }
    },
    [],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getPublicMediaCatalog(slug);
      applyCatalog(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("common.errorTitle"));
    } finally {
      setLoading(false);
    }
  }, [slug, applyCatalog, t]);

  useEffect(() => {
    if (mediaCatalog) {
      applyCatalog(mediaCatalog);
      setError(null);
      setLoading(false);
    } else {
      void load();
    }
  }, [mediaCatalog, applyCatalog, load]);

  useEffect(() => {
    void syncStoreLibrary(slug);
  }, [slug, syncStoreLibrary]);

  const entByProd = useMemo(() => {
    const map = new Map<string, DigitalEntitlementRecord>();
    for (const e of entitlements) map.set(e.productId, e);
    return map;
  }, [entitlements]);

  const productById = useMemo(() => new Map(catalog.map((p) => [p.product_id, p])), [catalog]);

  const audioTracks = useMemo(() => media.filter((m) => m.kind === "audio"), [media]);
  const videoClips = useMemo(() => media.filter((m) => m.kind === "video"), [media]);
  const audioById = useMemo(() => new Map(audioTracks.map((m) => [m.mediaId, m])), [audioTracks]);
  const effectiveAlbums = useMemo(
    () => buildEffectiveAlbums(albums, audioTracks),
    [albums, audioTracks],
  );

  const { unlockedAlbumTrackIds, albumDownloadTokenByTrackId } = useMemo(() => {
    const unlocked = new Set<string>();
    const tokens = new Map<string, string>();
    for (const a of albums) {
      const ent = a.productId ? entByProd.get(a.productId) : undefined;
      const albumUnlocked = a.isFree || Boolean(ent);
      const token = ent?.downloadToken;
      for (const tid of a.trackIds) {
        if (albumUnlocked) unlocked.add(tid);
        if (token && !tokens.has(tid)) tokens.set(tid, token);
      }
    }
    return { unlockedAlbumTrackIds: unlocked, albumDownloadTokenByTrackId: tokens };
  }, [albums, entByProd]);

  const isTrackUnlocked = useCallback(
    (item: MediaRecord) => {
      if (item.isFree || unlockedIds.has(item.mediaId)) return true;
      if (item.productId && entByProd.has(item.productId)) return true;
      return unlockedAlbumTrackIds.has(item.mediaId);
    },
    [unlockedIds, entByProd, unlockedAlbumTrackIds],
  );

  const getDownloadToken = useCallback(
    (item: MediaRecord) => {
      if (item.productId && entByProd.has(item.productId)) {
        return entByProd.get(item.productId)?.downloadToken;
      }
      return albumDownloadTokenByTrackId.get(item.mediaId);
    },
    [entByProd, albumDownloadTokenByTrackId],
  );

  async function handleAddLinkedProduct(prodId: string) {
    try {
      const cart = await addToStoreCart(slug, { product_id: prodId, quantity: 1 });
      setCartDirect(cart);
      openCartDrawer();
      toast({ kind: "success", title: t("store.cart.updatedAnnouncement") });
    } catch (err) {
      toast({
        kind: "error",
        title: t("store.home.addError"),
        description: err instanceof Error ? err.message : undefined,
      });
    }
  }

  const genres = useMemo(() => {
    const set = new Set<string>();
    for (const a of effectiveAlbums) {
      if (a.album.genre.trim()) set.add(a.album.genre.trim());
    }
    for (const m of audioTracks) {
      if (m.genre.trim()) set.add(m.genre.trim());
    }
    return Array.from(set).sort();
  }, [effectiveAlbums, audioTracks]);

  const filteredAlbums = useMemo(() => {
    const q = search.trim().toLowerCase();
    const genreLower = activeGenre.toLowerCase();
    return effectiveAlbums
      .filter((v) => {
        if (genreLower && v.album.genre.trim().toLowerCase() !== genreLower) {
          return false;
        }
        if (!q) return true;
        return (
          v.album.title.toLowerCase().includes(q) ||
          v.album.artist.toLowerCase().includes(q) ||
          v.album.genre.toLowerCase().includes(q) ||
          v.tracks.some((tr) => tr.title.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        if (sortBy === "title") return a.album.title.localeCompare(b.album.title);
        if (sortBy === "longest") return b.totalDurationSecs - a.totalDurationSecs;
        if (sortBy === "free_first") return Number(b.album.isFree) - Number(a.album.isFree);
        return (b.album.createdAt || "").localeCompare(a.album.createdAt || "");
      });
  }, [effectiveAlbums, activeGenre, search, sortBy]);

  const filteredTracks = useMemo(() => {
    const q = search.trim().toLowerCase();
    const genreLower = activeGenre.toLowerCase();
    return audioTracks
      .filter((m) => {
        if (genreLower && m.genre.trim().toLowerCase() !== genreLower) {
          return false;
        }
        if (!q) return true;
        return (
          m.title.toLowerCase().includes(q) ||
          m.artist.toLowerCase().includes(q) ||
          m.album.toLowerCase().includes(q) ||
          m.genre.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === "title") return a.title.localeCompare(b.title);
        if (sortBy === "longest") return b.durationSecs - a.durationSecs;
        if (sortBy === "free_first") return Number(b.isFree) - Number(a.isFree);
        return (b.createdAt || "").localeCompare(a.createdAt || "");
      });
  }, [audioTracks, activeGenre, search, sortBy]);

  const filteredVideos = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return videoClips;
    return videoClips.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        m.artist.toLowerCase().includes(q) ||
        m.genre.toLowerCase().includes(q),
    );
  }, [videoClips, search]);

  const filteredPlaylists = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return playlists;
    return playlists.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.curator.toLowerCase().includes(q) ||
        p.mood.toLowerCase().includes(q),
    );
  }, [playlists, search]);

  const selectedAlbumView = useMemo(
    () =>
      selectedAlbumId
        ? effectiveAlbums.find((v) => v.album.albumId === selectedAlbumId) ?? null
        : null,
    [selectedAlbumId, effectiveAlbums],
  );

  const likedIds = useMemo(
    () => new Set(player.getLikedTrackIds(slug)),
    [player.getLikedTrackIds, slug],
  );

  const allAudioQueue = useMemo(
    () =>
      filteredTracks.map((tr) =>
        toQueueTrackItem(slug, tr, isTrackUnlocked(tr), {
          downloadToken: getDownloadToken(tr),
        }),
      ),
    [slug, filteredTracks, isTrackUnlocked, getDownloadToken],
  );

  if (loading) return <LoadingState label={t("common.loading")} />;
  if (error) return <ErrorState message={error} onRetry={() => void load()} />;
  if (!enabled) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-bold tracking-tight">{t("store.media.title")}</h1>
        <EmptyState
          title={t("store.media.disabledTitle")}
          description={t("store.media.disabledDesc")}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-24">
      {/* Header + Quick Play + Search */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight">{t("store.media.title")}</h1>
          <p className="text-xs text-muted-foreground">
            {formatNumber(effectiveAlbums.length)} {t("store.ext.media.albums")} ·{" "}
            {formatNumber(audioTracks.length)} {t("store.ext.media.tracks")} ·{" "}
            {formatNumber(playlists.length)} {t("store.ext.media.playlists")}
            {videoClips.length > 0
              ? ` · ${formatNumber(videoClips.length)} ${t("store.ext.media.videos")}`
              : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {audioTracks.length > 0 && (
            <>
              <Button
                type="button"
                size="sm"
                onClick={() => player.playQueue(allAudioQueue, 0, false)}
                disabled={allAudioQueue.length === 0}
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                {t("store.ext.media.playAll")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => player.playQueue(allAudioQueue, 0, true)}
                disabled={allAudioQueue.length === 0}
              >
                <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
                {t("store.ext.media.shuffle")}
              </Button>
            </>
          )}
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-2.5 start-2.5 h-3.5 w-3.5 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              aria-label={t("store.media.searchAria")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("store.media.searchPlaceholder")}
              className="h-8 w-48 ps-8 text-xs"
            />
          </div>
        </div>
      </div>

      {/* Familiar Spotify / Bandcamp Section Tabs + Sort & Genre Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="flex flex-wrap items-center gap-2"
          role="tablist"
          aria-label={t("store.media.title")}
        >
          {(
            [
              { id: "albums", label: t("store.ext.media.albums"), count: effectiveAlbums.length, Icon: Disc3 },
              { id: "playlists", label: t("store.ext.media.playlists"), count: playlists.length, Icon: ListMusic },
              { id: "tracks", label: t("store.ext.media.tracks"), count: audioTracks.length, Icon: Music },
              { id: "videos", label: t("store.ext.media.videos"), count: videoClips.length, Icon: Film },
            ] as const
          ).map(({ id, label, count, Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                tab === id
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-foreground hover:bg-muted/60"
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {label} ({formatNumber(count)})
            </button>
          ))}
        </div>

        {(tab === "albums" || tab === "tracks") && !selectedAlbumView && (
          <Select
            aria-label={t("store.ext.media.sortNewest")}
            value={sortBy}
            onChange={(e) =>
              setSortBy(e.target.value as "newest" | "title" | "longest" | "free_first")
            }
            className="h-8 w-40 text-xs"
          >
            <option value="newest">{t("store.ext.media.sortNewest")}</option>
            <option value="title">{t("store.ext.media.sortTitle")}</option>
            <option value="longest">{t("store.ext.media.sortLongest")}</option>
            <option value="free_first">{t("store.ext.media.sortFree")}</option>
          </Select>
        )}
      </div>

      {genres.length > 0 && (tab === "albums" || tab === "tracks") && !selectedAlbumView && (
        <div className="flex flex-wrap items-center gap-1.5" aria-label={t("common.all")}>
          <button
            type="button"
            onClick={() => setActiveGenre("")}
            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium cursor-pointer ${
              activeGenre === ""
                ? "border-primary bg-primary/15 text-primary"
                : "border-border bg-card text-muted-foreground hover:text-foreground"
            }`}
          >
            {t("common.all")}
          </button>
          {genres.map((g) => (
            <button
              key={g}
              type="button"
              onClick={() => setActiveGenre(activeGenre === g ? "" : g)}
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium cursor-pointer ${
                activeGenre === g
                  ? "border-primary bg-primary/15 text-primary"
                  : "border-border bg-card text-muted-foreground hover:text-foreground"
              }`}
            >
              {g}
            </button>
          ))}
        </div>
      )}

      {/* Tab 1: Bandcamp-style Albums & Discography */}
      {tab === "albums" && (
        selectedAlbumView ? (
          <AlbumDetailView
            slug={slug}
            view={selectedAlbumView}
            linkedProduct={
              selectedAlbumView.album.productId
                ? productById.get(selectedAlbumView.album.productId)
                : undefined
            }
            isTrackUnlocked={isTrackUnlocked}
            getDownloadToken={getDownloadToken}
            onBack={() => setSelectedAlbumId(null)}
            onBuyProduct={(pid) => void handleAddLinkedProduct(pid)}
            onAddTrackToPlaylist={(tr) => setPlaylistModalTrack(tr)}
          />
        ) : filteredAlbums.length === 0 ? (
          <EmptyState
            title={t("store.ext.media.emptySection")}
            description={t("store.media.subtitle")}
          />
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filteredAlbums.map((view) => (
              <AlbumGridCard
                key={view.album.albumId}
                slug={slug}
                view={view}
                linkedProduct={
                  view.album.productId ? productById.get(view.album.productId) : undefined
                }
                isTrackUnlocked={isTrackUnlocked}
                onOpen={() => setSelectedAlbumId(view.album.albumId)}
                onPlayAlbum={() =>
                  player.playQueue(
                    view.tracks.map((tr) =>
                      toQueueTrackItem(slug, tr, isTrackUnlocked(tr), {
                        albumId: view.album.albumId,
                        downloadToken: getDownloadToken(tr),
                      }),
                    ),
                    0,
                    false,
                  )
                }
              />
            ))}
          </div>
        )
      )}

      {/* Tab 2: Spotify-style Curated + Personal Playlists */}
      {tab === "playlists" && (
        <Suspense fallback={<LoadingState label={t("common.loading")} />}>
          <PlaylistsBrowserView
            slug={slug}
            curatedPlaylists={filteredPlaylists}
            tracksById={audioById}
            isTrackUnlocked={isTrackUnlocked}
            getDownloadToken={getDownloadToken}
            selectedPlaylistId={selectedPlaylistId}
            onSelectPlaylistId={setSelectedPlaylistId}
          />
        </Suspense>
      )}

      {/* Tab 3: Spotify-style Dense Scannable Track Table */}
      {tab === "tracks" && (
        filteredTracks.length === 0 ? (
          <EmptyState
            title={t("store.ext.media.emptySection")}
            description={t("store.media.subtitle")}
          />
        ) : (
          <Card className="overflow-hidden">
            <div className="divide-y divide-border">
              {filteredTracks.map((item, idx) => {
                const linkedProd = item.productId ? productById.get(item.productId) : undefined;
                const unlocked = isTrackUnlocked(item);
                const priceLabel = linkedProd
                  ? formatMoney(linkedProd.price_cents, linkedProd.currency)
                  : undefined;
                const isCurrent =
                  player.currentTrack?.mediaId === item.mediaId &&
                  player.currentTrack?.slug === slug;
                const isPlayingThis = isCurrent && player.playing;
                const isLiked = likedIds.has(item.mediaId);

                return (
                  <StoreAudioTrackRow
                    key={item.mediaId}
                    item={item}
                    unlocked={unlocked}
                    priceLabel={priceLabel}
                    isCurrent={isCurrent}
                    isPlayingThis={isPlayingThis}
                    isLiked={isLiked}
                    onToggleOrPlay={() => {
                      if (isCurrent) player.togglePlayPause();
                      else player.playQueue(allAudioQueue, idx, false);
                    }}
                    onBuyLinkedProduct={
                      linkedProd ? () => void handleAddLinkedProduct(linkedProd.product_id) : undefined
                    }
                    onToggleLike={() => {
                      const next = player.toggleLikeTrack(slug, item.mediaId);
                      toast({
                        kind: "info",
                        title: `${next ? t("store.ext.feed.liked") : t("common.remove")} · ${item.title}`,
                      });
                    }}
                    onEnqueue={() => {
                      player.enqueueEnd(allAudioQueue[idx]);
                      toast({ kind: "success", title: `${t("store.ext.media.addToQueue")} · ${item.title}` });
                    }}
                    onAddToPlaylist={() => setPlaylistModalTrack(item)}
                    onReport={openReportModal}
                  />
                );
              })}
            </div>
          </Card>
        )
      )}

      {/* Tab 4: Video Clips Showcase */}
      {tab === "videos" && (
        filteredVideos.length === 0 ? (
          <EmptyState
            title={t("store.ext.media.emptySection")}
            description={t("store.media.subtitle")}
          />
        ) : (
          <div className="grid gap-5 lg:grid-cols-2">
            {filteredVideos.map((item) => {
              const linkedProd = item.productId ? productById.get(item.productId) : undefined;
              const unlocked = isTrackUnlocked(item);
              const priceLabel = linkedProd
                ? formatMoney(linkedProd.price_cents, linkedProd.currency)
                : undefined;

              return (
                <StoreVideoClipCard
                  key={item.mediaId}
                  slug={slug}
                  item={item}
                  unlocked={unlocked}
                  downloadToken={getDownloadToken(item)}
                  priceLabel={priceLabel}
                  onRequestUnlock={
                    linkedProd ? () => void handleAddLinkedProduct(linkedProd.product_id) : undefined
                  }
                  onReport={openReportModal}
                />
              );
            })}
          </div>
        )
      )}

      {playlistModalTrack && (
        <Suspense fallback={null}>
          <AddToPlaylistModal
            open={true}
            onClose={() => setPlaylistModalTrack(null)}
            slug={slug}
            track={playlistModalTrack}
          />
        </Suspense>
      )}
    </div>
  );
}
