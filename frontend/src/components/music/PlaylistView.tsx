// [LAYER: UI]
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Cloud,
  Heart,
  ListMusic,
  ListPlus,
  Lock,
  Music,
  Pause,
  Pencil,
  Play,
  Plus,
  Share2,
  Shuffle,
  Sparkles,
  Trash2,
} from "lucide-react";
import type { MediaPlaylistRecord, MediaRecord } from "@/api/media";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { Field, Input, Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { EmptyState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { copyTextToClipboard } from "@/lib/format";
import {
  formatTotalRuntime,
  formatTrackDuration,
  resolveMediaAssetUrl,
  toQueueTrackItem,
  type PersonalPlaylist,
} from "@/lib/music-helpers";
import { useMusicPlayer } from "@/lib/music-player-context";
import { ROUTES } from "@/lib/routes";

export { AddToPlaylistModal } from "./AddToPlaylistModal";

export function PlaylistsBrowserView({
  slug,
  curatedPlaylists,
  tracksById,
  isTrackUnlocked,
  getDownloadToken,
  selectedPlaylistId,
  onSelectPlaylistId,
}: {
  slug: string;
  curatedPlaylists: MediaPlaylistRecord[];
  tracksById: Map<string, MediaRecord>;
  isTrackUnlocked: (t: MediaRecord) => boolean;
  getDownloadToken?: (t: MediaRecord) => string | undefined;
  selectedPlaylistId?: string | null;
  onSelectPlaylistId?: (playlistId: string | null) => void;
}) {
  const player = useMusicPlayer();
  const { ensureEngineLoaded } = player;
  useEffect(() => {
    ensureEngineLoaded();
  }, [ensureEngineLoaded]);
  const { toast } = useToast();
  const { t, formatNumber } = useI18n();
  const [selected, setSelected] = useState<
    | { kind: "curated"; playlist: MediaPlaylistRecord }
    | { kind: "personal"; playlist: PersonalPlaylist }
    | null
  >(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");

  const personalPlaylists = player.getPersonalPlaylists(slug);
  const likedIds = player.getLikedTrackIds(slug);
  const synced = player.isLibrarySynced(slug);

  const curatedById = useMemo(
    () => new Map(curatedPlaylists.map((p) => [p.playlistId, p])),
    [curatedPlaylists],
  );
  const personalById = useMemo(
    () => new Map(personalPlaylists.map((p) => [p.id, p])),
    [personalPlaylists],
  );

  useEffect(() => {
    if (!selectedPlaylistId) return;
    const curatedMatch = curatedById.get(selectedPlaylistId);
    if (curatedMatch) {
      setSelected((prev) =>
        prev?.kind === "curated" && prev.playlist === curatedMatch
          ? prev
          : { kind: "curated", playlist: curatedMatch },
      );
      return;
    }
    const personalMatch = personalById.get(selectedPlaylistId);
    if (personalMatch) {
      setSelected((prev) =>
        prev?.kind === "personal" && prev.playlist === personalMatch
          ? prev
          : { kind: "personal", playlist: personalMatch },
      );
    }
  }, [selectedPlaylistId, curatedById, personalById]);

  function resolveTracks(trackIds: string[]): MediaRecord[] {
    return trackIds
      .map((id) => tracksById.get(id))
      .filter((t): t is MediaRecord => Boolean(t));
  }

  const likedTracks = useMemo(
    () =>
      likedIds
        .map((id) => tracksById.get(id))
        .filter((t): t is MediaRecord => Boolean(t)),
    [likedIds, tracksById],
  );

  function playTrackList(tracks: MediaRecord[], startIndex = 0, shuffled = false) {
    const items = tracks.map((tr) =>
      toQueueTrackItem(slug, tr, isTrackUnlocked(tr), {
        downloadToken: getDownloadToken?.(tr),
      }),
    );
    player.playQueue(items, startIndex, shuffled);
  }

  function handleCreatePersonal(e: FormEvent) {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const created = player.createPersonalPlaylist(slug, newTitle.trim(), newDesc.trim(), []);
    setNewTitle("");
    setNewDesc("");
    setCreateOpen(false);
    setSelected({ kind: "personal", playlist: created });
    toast({ kind: "success", title: `${t("store.ext.media.createPlaylist")} · ${created.title}` });
  }

  if (selected) {
    const isPersonal = selected.kind === "personal";
    const freshPersonal = isPersonal
      ? personalById.get(selected.playlist.id) ?? selected.playlist
      : null;
    const title = isPersonal ? freshPersonal!.title : selected.playlist.title;
    const description = isPersonal ? freshPersonal!.description : selected.playlist.description;
    const curator = isPersonal ? t("store.ext.apps.myLibrary") : selected.playlist.curator || slug;
    const trackIds = isPersonal ? freshPersonal!.trackIds : selected.playlist.trackIds;
    const tracks = resolveTracks(trackIds);
    const totalSecs = tracks.reduce((sum, tr) => sum + (tr.durationSecs || 0), 0);
    const cover = !isPersonal
      ? resolveMediaAssetUrl(selected.playlist.coverUrl || tracks[0]?.coverUrl || tracks[0]?.posterCdnPath)
      : resolveMediaAssetUrl(tracks[0]?.coverUrl || tracks[0]?.posterCdnPath);

    return (
      <div className="space-y-5">
        <button
          type="button"
          onClick={() => {
            setSelected(null);
            onSelectPlaylistId?.(null);
          }}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          {t("common.back")}
        </button>

        <Card>
          <CardBody className="grid gap-5 p-5 sm:grid-cols-[180px_minmax(0,1fr)]">
            <div className="aspect-square w-full max-w-[180px] overflow-hidden rounded-xl border border-border bg-muted/40">
              {cover ? (
                <img src={cover} alt={title} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-primary/20 via-muted/40 to-card">
                  <ListMusic className="h-14 w-14 text-primary/70" aria-hidden="true" />
                </div>
              )}
            </div>
            <div className="flex flex-col justify-between gap-3">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone={isPersonal ? "neutral" : "primary"}>
                    {isPersonal ? t("store.ext.apps.myLibrary") : t("store.ext.media.playlists")}
                  </Badge>
                  {!isPersonal && selected.playlist.mood && (
                    <Badge tone="neutral">{selected.playlist.mood}</Badge>
                  )}
                </div>
                {isPersonal && renamingId === freshPersonal!.id ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (renameDraft.trim()) {
                        player.renamePersonalPlaylist(slug, freshPersonal!.id, renameDraft.trim());
                        toast({ kind: "success", title: t("common.done") });
                      }
                      setRenamingId(null);
                    }}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <Input
                      aria-label={t("store.ext.media.playlists")}
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      className="h-8 w-56 text-sm"
                    />
                    <Button type="submit" size="sm">
                      {t("common.save")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setRenamingId(null)}
                    >
                      {t("common.cancel")}
                    </Button>
                  </form>
                ) : (
                  <h2 className="text-2xl font-bold tracking-tight text-foreground">{title}</h2>
                )}
                <div className="text-xs text-muted-foreground">
                  {curator} · {t("store.ext.media.trackCount", { count: formatNumber(tracks.length) })} ·{" "}
                  {formatTotalRuntime(totalSecs)}
                </div>
                {description && (
                  <p className="text-xs leading-relaxed text-muted-foreground">{description}</p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  onClick={() => playTrackList(tracks, 0, false)}
                  disabled={tracks.length === 0}
                >
                  <Play className="h-4 w-4" aria-hidden="true" />
                  {t("store.media.play")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => playTrackList(tracks, 0, true)}
                  disabled={tracks.length === 0}
                >
                  <Shuffle className="h-4 w-4" aria-hidden="true" />
                  {t("store.ext.media.shuffle")}
                </Button>
                {!isPersonal && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      const url = `${window.location.origin}${ROUTES.storeMediaPlaylist(slug, selected.playlist.playlistId)}`;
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
                )}
                {isPersonal && (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setRenamingId(freshPersonal!.id);
                        setRenameDraft(freshPersonal!.title);
                      }}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      {t("common.edit")}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        player.deletePersonalPlaylist(slug, freshPersonal!.id);
                        setSelected(null);
                        onSelectPlaylistId?.(null);
                        toast({ kind: "info", title: `${t("common.delete")} · ${title}` });
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-destructive" aria-hidden="true" />
                      {t("common.delete")}
                    </Button>
                  </>
                )}
              </div>
            </div>
          </CardBody>
        </Card>

        <Card className="overflow-hidden">
          <div className="divide-y divide-border">
            {tracks.map((tr, idx) => {
              const unlocked = isTrackUnlocked(tr);
              const isCurrent =
                player.currentTrack?.mediaId === tr.mediaId && player.currentTrack?.slug === slug;
              const isPlayingThis = isCurrent && player.playing;
              const thumb = resolveMediaAssetUrl(tr.coverUrl || tr.posterCdnPath);

              return (
                <div
                  key={`${tr.mediaId}-${idx}`}
                  className={`flex items-center gap-3 px-4 py-2.5 text-xs ${
                    isCurrent ? "bg-primary/10" : "hover:bg-muted/40"
                  }`}
                >
                  <button
                    type="button"
                    aria-label={`${isPlayingThis ? t("store.media.pause") : t("store.media.play")} ${tr.title}`}
                    onClick={() => {
                      if (isCurrent) player.togglePlayPause();
                      else playTrackList(tracks, idx, false);
                    }}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-card hover:bg-primary hover:text-primary-foreground cursor-pointer"
                  >
                    {isPlayingThis ? (
                      <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Play className="h-3.5 w-3.5 translate-x-0.5" aria-hidden="true" />
                    )}
                  </button>
                  {thumb ? (
                    <img
                      src={thumb}
                      alt=""
                      className="h-9 w-9 shrink-0 rounded-md border border-border object-cover"
                    />
                  ) : (
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-muted/50">
                      <Music className="h-4 w-4 text-primary" aria-hidden="true" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-semibold text-foreground">{tr.title}</span>
                      {!unlocked && (
                        <Badge tone="warning">
                          <Lock className="mr-0.5 h-2.5 w-2.5" aria-hidden="true" />
                          {t("store.media.previewBtn")}
                        </Badge>
                      )}
                    </div>
                    <div className="truncate text-[11px] text-muted-foreground">
                      {[tr.artist, tr.album].filter(Boolean).join(" · ") || slug}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label={`${t("store.ext.media.addToQueue")} · ${tr.title}`}
                      onClick={() => {
                        player.enqueueEnd(toQueueTrackItem(slug, tr, unlocked));
                        toast({ kind: "success", title: `${t("store.ext.media.addToQueue")} · ${tr.title}` });
                      }}
                      className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                    >
                      <ListPlus className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    {isPersonal && (
                      <>
                        <button
                          type="button"
                          aria-label={`${t("common.previous")} · ${tr.title}`}
                          disabled={idx === 0}
                          onClick={() =>
                            player.movePersonalPlaylistTrack(slug, freshPersonal!.id, idx, idx - 1)
                          }
                          className="rounded p-1.5 text-muted-foreground hover:bg-muted disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`${t("common.next")} · ${tr.title}`}
                          disabled={idx === tracks.length - 1}
                          onClick={() =>
                            player.movePersonalPlaylistTrack(slug, freshPersonal!.id, idx, idx + 1)
                          }
                          className="rounded p-1.5 text-muted-foreground hover:bg-muted disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`${t("common.remove")} · ${tr.title}`}
                          onClick={() =>
                            player.removeTrackFromPersonalPlaylist(slug, freshPersonal!.id, tr.mediaId)
                          }
                          className="rounded p-1.5 text-muted-foreground hover:text-destructive cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </>
                    )}
                    <span className="w-11 text-right font-mono text-[11px] text-muted-foreground">
                      {formatTrackDuration(tr.durationSecs)}
                    </span>
                  </div>
                </div>
              );
            })}
            {tracks.length === 0 && (
              <div className="p-8 text-center text-xs text-muted-foreground">
                {t("store.ext.media.emptySection")}
              </div>
            )}
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Curated Store Playlists */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-foreground">{t("store.ext.media.playlists")}</h2>
            <p className="text-xs text-muted-foreground">
              {t("store.media.subtitle")}
            </p>
          </div>
        </div>

        {curatedPlaylists.length === 0 ? (
          <EmptyState
            headingLevel="h3"
            title={t("store.ext.media.emptySection")}
            description={t("store.media.subtitle")}
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {curatedPlaylists.map((pls) => {
              const tracks = resolveTracks(pls.trackIds);
              const totalSecs = tracks.reduce((s, tr) => s + (tr.durationSecs || 0), 0);
              const cover = resolveMediaAssetUrl(
                pls.coverUrl || tracks[0]?.coverUrl || tracks[0]?.posterCdnPath,
              );
              return (
                <Card
                  key={pls.playlistId}
                  className="group overflow-hidden transition-all hover:border-primary/50 hover:shadow-md"
                >
                  <div className="relative h-40 w-full overflow-hidden bg-muted/40">
                    {cover ? (
                      <img
                        src={cover}
                        alt={pls.title}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-primary/15 via-muted/40 to-card">
                        <ListMusic className="h-12 w-12 text-primary/70" aria-hidden="true" />
                      </div>
                    )}
                    <div className="absolute top-2.5 left-2.5 flex gap-1">
                      {pls.featured && (
                        <Badge tone="success">
                          <Sparkles className="mr-0.5 h-3 w-3" aria-hidden="true" />
                          {t("store.ext.apps.featured")}
                        </Badge>
                      )}
                      {pls.mood && <Badge tone="neutral">{pls.mood}</Badge>}
                    </div>
                    <button
                      type="button"
                      aria-label={`${t("store.media.play")} ${pls.title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        playTrackList(tracks, 0, false);
                      }}
                      disabled={tracks.length === 0}
                      className="absolute right-3 bottom-3 flex h-10 w-10 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg hover:scale-105 disabled:opacity-40 cursor-pointer"
                    >
                      <Play className="h-4 w-4 translate-x-0.5" aria-hidden="true" />
                    </button>
                  </div>
                  <CardBody className="space-y-1.5 p-3.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSelected({ kind: "curated", playlist: pls });
                        onSelectPlaylistId?.(pls.playlistId);
                      }}
                      className="block w-full text-left cursor-pointer"
                    >
                      <div className="truncate text-sm font-bold text-foreground group-hover:text-primary">
                        {pls.title}
                      </div>
                      <div className="line-clamp-2 text-[11px] text-muted-foreground">
                        {pls.description || t("store.ext.apps.byAuthor", { author: pls.curator || slug })}
                      </div>
                    </button>
                    <div className="text-[11px] text-muted-foreground pt-1">
                      {t("store.ext.media.trackCount", { count: formatNumber(tracks.length) })} ·{" "}
                      {formatTotalRuntime(totalSecs)}
                    </div>
                  </CardBody>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* Your Library: Liked Tracks + Personal Playlists */}
      <section className="space-y-3 border-t border-border pt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-foreground">{t("store.ext.apps.myLibrary")} · {slug}</h2>
              <Badge tone={synced ? "success" : "neutral"}>
                <Cloud className="mr-1 h-3 w-3" aria-hidden="true" />
                {synced ? t("common.active") : t("store.ebooks.bookmarked")}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              {t("store.ext.media.playlists")} · {t("store.ext.media.likedTracks")}
            </p>
          </div>
          <Button type="button" size="sm" variant="outline" onClick={() => setCreateOpen(true)}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {t("store.ext.media.createPlaylist")}
          </Button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {/* Liked Tracks smart playlist */}
          <Card className="border-rose-500/30 bg-gradient-to-br from-rose-500/10 via-card to-card">
            <CardBody className="flex flex-col justify-between gap-3 p-4">
              <div className="flex items-start justify-between">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-rose-500/15 text-rose-500">
                  <Heart className="h-5 w-5 fill-current" aria-hidden="true" />
                </div>
                <Button
                  type="button"
                  size="sm"
                  disabled={likedTracks.length === 0}
                  onClick={() => playTrackList(likedTracks, 0, false)}
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("store.media.play")}
                </Button>
              </div>
              <div>
                <div className="text-sm font-bold text-foreground">{t("store.ext.media.likedTracks")}</div>
                <div className="text-xs text-muted-foreground">
                  {t("store.ext.media.trackCount", { count: formatNumber(likedTracks.length) })}
                </div>
              </div>
            </CardBody>
          </Card>

          {personalPlaylists.map((pls) => {
            const tracks = resolveTracks(pls.trackIds);
            return (
              <Card key={pls.id} className="hover:border-primary/40">
                <CardBody className="flex flex-col justify-between gap-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setSelected({ kind: "personal", playlist: pls })}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="truncate text-sm font-bold text-foreground hover:text-primary">
                        {pls.title}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {t("store.ext.media.trackCount", { count: formatNumber(tracks.length) })}
                      </div>
                    </button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={tracks.length === 0}
                      onClick={() => playTrackList(tracks, 0, false)}
                    >
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                  {pls.description && (
                    <p className="line-clamp-2 text-[11px] text-muted-foreground">
                      {pls.description}
                    </p>
                  )}
                </CardBody>
              </Card>
            );
          })}
        </div>
      </section>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title={t("store.ext.media.createPlaylist")}>
        <form onSubmit={handleCreatePersonal} className="space-y-3 text-xs">
          <Field label={t("store.ext.media.playlists")} htmlFor="new-personal-pls-name" required>
            <Input
              id="new-personal-pls-name"
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder={t("store.ext.media.playlists")}
            />
          </Field>
          <Field label={`${t("store.ext.apps.details")} (${t("common.optional")})`} htmlFor="new-personal-pls-desc">
            <Textarea
              id="new-personal-pls-desc"
              rows={2}
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder={t("store.ext.apps.details")}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setCreateOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" size="sm">
              {t("store.ext.media.createPlaylist")}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
