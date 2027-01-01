// [LAYER: UI]
import { useEffect, useState, type FormEvent } from "react";
import {
  ArrowDown,
  ArrowUp,
  ListMusic,
  Pencil,
  Play,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  createMediaPlaylist,
  deleteMediaPlaylist,
  resolveMediaAssetUrl,
  updateMediaPlaylist,
  type MediaPlaylistRecord,
  type MediaPublishStatus,
  type MediaRecord,
} from "@/api/media";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Field, Input, Select, Textarea } from "@/components/ui/Input";
import { R2MediaPicker } from "@/components/ui/R2MediaPicker";
import { EmptyState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { formatTotalRuntime, formatTrackDuration, toQueueTrackItem } from "@/lib/music-helpers";
import { useMusicPlayer } from "@/lib/music-player-context";
import type { CmsAppRecord } from "@/types/galx";

export function MusicPlaylistsPanel({
  liveSlug,
  activeStore,
  audioTracks,
  playlists,
  onPlaylistsChange,
}: {
  liveSlug: string;
  activeStore: CmsAppRecord;
  audioTracks: MediaRecord[];
  playlists: MediaPlaylistRecord[];
  onPlaylistsChange: (next: MediaPlaylistRecord[]) => void;
  upsertStore?: (updated: CmsAppRecord) => void;
}) {
  const { toast } = useToast();
  const { t } = useI18n();
  const player = useMusicPlayer();
  const { ensureEngineLoaded } = player;

  useEffect(() => {
    ensureEngineLoaded();
  }, [ensureEngineLoaded]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<MediaPlaylistRecord | null>(null);

  const [title, setTitle] = useState("");
  const [curator, setCurator] = useState("");
  const [mood, setMood] = useState("");
  const [description, setDescription] = useState("");
  const [coverUrl, setCoverUrl] = useState("");
  const [trackIds, setTrackIds] = useState<string[]>([]);
  const [featured, setFeatured] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [status, setStatus] = useState<MediaPublishStatus>("published");

  const tracksById = new Map(audioTracks.map((t) => [t.mediaId, t]));

  function resetForm() {
    setEditingId(null);
    setTitle("");
    setCurator("");
    setMood("");
    setDescription("");
    setCoverUrl("");
    setTrackIds([]);
    setFeatured(false);
    setPinned(false);
    setStatus("published");
  }

  function startEdit(pls: MediaPlaylistRecord) {
    setEditingId(pls.playlistId);
    setTitle(pls.title);
    setCurator(pls.curator);
    setMood(pls.mood);
    setDescription(pls.description);
    setCoverUrl(pls.coverUrl || "");
    setTrackIds([...pls.trackIds]);
    setFeatured(pls.featured);
    setPinned(pls.pinned);
    setStatus(pls.status);
  }

  function toggleTrack(mediaId: string) {
    setTrackIds((prev) =>
      prev.includes(mediaId) ? prev.filter((id) => id !== mediaId) : [...prev, mediaId],
    );
  }

  function moveTrack(idx: number, delta: -1 | 1) {
    setTrackIds((prev) => {
      const target = idx + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    try {
      const payload = {
        title: title.trim(),
        curator: curator.trim(),
        mood: mood.trim(),
        description: description.trim(),
        coverUrl: coverUrl.trim() || undefined,
        trackIds,
        featured,
        pinned,
        status,
      };
      if (editingId) {
        const updated = await updateMediaPlaylist(liveSlug, editingId, payload);
        onPlaylistsChange(playlists.map((p) => (p.playlistId === updated.playlistId ? updated : p)));
        toast({ kind: "success", title: `Updated playlist "${updated.title}"` });
      } else {
        const created = await createMediaPlaylist(liveSlug, payload);
        onPlaylistsChange([created, ...playlists]);
        toast({ kind: "success", title: `Created playlist "${created.title}"` });
      }
      resetForm();
    } catch (err) {
      toast({
        kind: "error",
        title: "Failed to save playlist",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title={editingId ? "Edit Curated Playlist" : "Create Curated Store Playlist"}
          description="Sequence Spotify-style mood mixes, best-of collections, and live-set playlists across your catalog."
          actions={
            editingId ? (
              <Button type="button" size="sm" variant="ghost" onClick={resetForm}>
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                {t("common.cancel")}
              </Button>
            ) : undefined
          }
        />
        <CardBody>
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 text-xs">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label={t("console.ext.common.title")} htmlFor="pls-title" required>
                <Input
                  id="pls-title"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Studio Essentials / Late Night Radio"
                />
              </Field>
              <Field label="Curator Name" htmlFor="pls-curator">
                <Input
                  id="pls-curator"
                  value={curator}
                  onChange={(e) => setCurator(e.target.value)}
                  placeholder={activeStore.name}
                />
              </Field>
              <Field label="Mood / Vibe" htmlFor="pls-mood">
                <Input
                  id="pls-mood"
                  value={mood}
                  onChange={(e) => setMood(e.target.value)}
                  placeholder="Chill, Focus, High Energy, Live"
                />
              </Field>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("console.ext.common.description")} htmlFor="pls-desc">
                <Textarea
                  id="pls-desc"
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Tell listeners what makes this playlist special..."
                />
              </Field>
              <R2MediaPicker
                slug={liveSlug}
                scope="media-covers"
                label="Playlist Cover Art (optional)"
                value={coverUrl}
                onChange={setCoverUrl}
              />
            </div>

            <div className="grid gap-4 rounded-xl border border-border bg-card p-3.5 lg:grid-cols-2">
              <div className="space-y-2">
                <div className="font-semibold text-foreground">
                  Available Audio Tracks ({audioTracks.length})
                </div>
                {audioTracks.length === 0 ? (
                  <p className="text-muted-foreground">
                    Upload audio tracks first to add them to playlists.
                  </p>
                ) : (
                  <div className="max-h-52 space-y-1 overflow-y-auto pr-1">
                    {audioTracks.map((tr) => {
                      const selected = trackIds.includes(tr.mediaId);
                      return (
                        <button
                          key={tr.mediaId}
                          type="button"
                          onClick={() => toggleTrack(tr.mediaId)}
                          className={`flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-left cursor-pointer ${
                            selected
                              ? "border-primary bg-primary/10 text-foreground"
                              : "border-border bg-background hover:bg-muted/50"
                          }`}
                        >
                          <div className="min-w-0 flex-1 pr-2">
                            <div className="truncate font-semibold">{tr.title}</div>
                            <div className="truncate text-[10px] text-muted-foreground">
                              {tr.artist || "Unknown artist"} · {formatTrackDuration(tr.durationSecs)}
                            </div>
                          </div>
                          <Badge tone={selected ? "primary" : "neutral"}>
                            {selected ? "Selected" : "+ Add"}
                          </Badge>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <div className="font-semibold text-foreground">
                  Playlist Sequence ({trackIds.length})
                </div>
                {trackIds.length === 0 ? (
                  <p className="text-muted-foreground">
                    Select tracks on the left to sequence this playlist.
                  </p>
                ) : (
                  <div className="max-h-52 space-y-1 overflow-y-auto pr-1">
                    {trackIds.map((id, idx) => {
                      const tr = tracksById.get(id);
                      if (!tr) return null;
                      return (
                        <div
                          key={id}
                          className="flex items-center gap-2 rounded-lg border border-border bg-muted/25 px-2.5 py-1.5"
                        >
                          <span className="w-5 font-mono text-[11px] font-bold text-muted-foreground">
                            {String(idx + 1).padStart(2, "0")}
                          </span>
                          <span className="min-w-0 flex-1 truncate font-medium text-foreground">
                            {tr.title}
                          </span>
                          <button
                            type="button"
                            aria-label={`Move ${tr.title} up`}
                            disabled={idx === 0}
                            onClick={() => moveTrack(idx, -1)}
                            className="rounded p-1 text-muted-foreground hover:bg-muted disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Move ${tr.title} down`}
                            disabled={idx === trackIds.length - 1}
                            onClick={() => moveTrack(idx, 1)}
                            className="rounded p-1 text-muted-foreground hover:bg-muted disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Remove ${tr.title}`}
                            onClick={() => toggleTrack(id)}
                            className="rounded p-1 text-muted-foreground hover:text-destructive cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-4">
                <Select
                  aria-label="Playlist publish status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as MediaPublishStatus)}
                  className="w-40"
                >
                  <option value="published">{t("common.published")}</option>
                  <option value="draft">{t("common.draft")}</option>
                </Select>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={featured}
                    onChange={(e) => setFeatured(e.target.checked)}
                  />
                  <span>Featured</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pinned}
                    onChange={(e) => setPinned(e.target.checked)}
                  />
                  <span>Pinned</span>
                </label>
              </div>
              <Button type="submit" loading={busy} disabled={!title.trim()}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                {editingId ? t("console.ext.common.saveChanges") : t("console.ext.common.publish")}
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-foreground">
          Curated Playlists ({playlists.length})
        </h2>
        {playlists.length === 0 ? (
          <EmptyState
            headingLevel="h3"
            title="No curated playlists yet"
            description="Create a playlist above to showcase curated mixes on your storefront."
          />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {playlists.map((pls) => {
              const tracks = pls.trackIds
                .map((id) => tracksById.get(id))
                .filter((t): t is MediaRecord => Boolean(t));
              const totalSecs = tracks.reduce((s, t) => s + (t.durationSecs || 0), 0);
              const cover = resolveMediaAssetUrl(
                pls.coverUrl || tracks[0]?.coverUrl || tracks[0]?.posterCdnPath,
              );
              return (
                <Card key={pls.playlistId}>
                  <CardBody className="flex gap-3.5 p-3.5">
                    <div className="h-20 w-20 shrink-0 overflow-hidden rounded-lg border border-border bg-muted/40">
                      {cover ? (
                        <img src={cover} alt={pls.title} className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center">
                          <ListMusic className="h-8 w-8 text-primary/70" aria-hidden="true" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1">
                        <Badge tone={statusTone(pls.status)}>{formatStatusLabel(pls.status)}</Badge>
                        {pls.mood && <Badge tone="neutral">{pls.mood}</Badge>}
                        {pls.featured && (
                          <Badge tone="success">
                            <Sparkles className="mr-0.5 h-3 w-3" aria-hidden="true" />
                            Featured
                          </Badge>
                        )}
                      </div>
                      <div className="truncate text-sm font-bold text-foreground">{pls.title}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {pls.curator || activeStore.name} · {tracks.length} tracks ·{" "}
                        {formatTotalRuntime(totalSecs)}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={tracks.length === 0}
                          onClick={() =>
                            player.playQueue(
                              tracks.map((tr) =>
                                toQueueTrackItem(liveSlug, tr, true, { useMerchantAuth: true }),
                              ),
                              0,
                              false,
                            )
                          }
                        >
                          <Play className="h-3 w-3" aria-hidden="true" />
                          Audition
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => startEdit(pls)}
                        >
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                          Edit
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          aria-label={`Delete ${pls.title}`}
                          onClick={() => setDeleteTarget(pls)}
                        >
                          <Trash2 className="h-3 w-3 text-destructive" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  </CardBody>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        tone="destructive"
        title={`Delete playlist "${deleteTarget?.title ?? ""}"?`}
        description="This deletes the playlist only — your audio tracks remain intact."
        confirmLabel="Delete Playlist"
        onConfirm={async () => {
          if (!deleteTarget) return;
          const target = deleteTarget;
          setDeleteTarget(null);
          try {
            await deleteMediaPlaylist(liveSlug, target.playlistId);
            onPlaylistsChange(playlists.filter((p) => p.playlistId !== target.playlistId));
            toast({ kind: "success", title: `Deleted "${target.title}"` });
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
