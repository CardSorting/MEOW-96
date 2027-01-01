// [LAYER: UI]
import { useEffect, useState, type FormEvent } from "react";
import {
  ArrowDown,
  ArrowUp,
  Disc3,
  Pencil,
  Play,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  createMediaAlbum,
  deleteMediaAlbum,
  resolveMediaAssetUrl,
  updateMediaAlbum,
  type AlbumReleaseType,
  type MediaAlbumRecord,
  type MediaRecord,
} from "@/api/media";
import { DigitalPricingCard } from "@/components/console/DigitalPricingCard";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Field, Input, Select, Textarea } from "@/components/ui/Input";
import { R2MediaPicker } from "@/components/ui/R2MediaPicker";
import { EmptyState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import {
  resolveOrCreateListingProduct,
  type DigitalPricingState,
} from "@/lib/digital-listing";
import {
  buildEffectiveAlbums,
  formatReleaseTypeLabel,
  formatTotalRuntime,
  formatTrackDuration,
  toQueueTrackItem,
} from "@/lib/music-helpers";
import { useMusicPlayer } from "@/lib/music-player-context";
import type { CmsAppRecord, CmsProductRecord } from "@/types/galx";

export function MusicAlbumsPanel({
  liveSlug,
  activeStore,
  audioTracks,
  albums,
  products,
  onAlbumsChange,
  onProductCreated,
}: {
  liveSlug: string;
  activeStore: CmsAppRecord;
  audioTracks: MediaRecord[];
  albums: MediaAlbumRecord[];
  products: CmsProductRecord[];
  onAlbumsChange: (next: MediaAlbumRecord[]) => void;
  onProductCreated: (prod: CmsProductRecord) => void;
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
  const [deleteTarget, setDeleteTarget] = useState<MediaAlbumRecord | null>(null);

  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [releaseType, setReleaseType] = useState<AlbumReleaseType>("album");
  const [releaseDate, setReleaseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [genre, setGenre] = useState("");
  const [labelName, setLabelName] = useState("");
  const [catalogNumber, setCatalogNumber] = useState("");
  const [description, setDescription] = useState("");
  const [linerNotes, setLinerNotes] = useState("");
  const [credits, setCredits] = useState("");
  const [coverUrl, setCoverUrl] = useState("");
  const [pricing, setPricing] = useState<DigitalPricingState>({
    mode: "free",
    priceDollars: "12.00",
    compareAtDollars: "",
    productId: "",
    status: "published",
  });
  const [trackIds, setTrackIds] = useState<string[]>([]);
  const [explicit, setExplicit] = useState(false);
  const [featured, setFeatured] = useState(false);

  const tracksById = new Map(audioTracks.map((t) => [t.mediaId, t]));
  const suggestedReleases = buildEffectiveAlbums(albums, audioTracks).filter((v) => v.isVirtual);

  function prefillFromSuggestion(view: (typeof suggestedReleases)[number]) {
    setEditingId(null);
    setTitle(view.album.title);
    setArtist(view.album.artist);
    setReleaseType(view.album.releaseType);
    setReleaseDate(view.album.releaseDate || new Date().toISOString().slice(0, 10));
    setGenre(view.album.genre);
    setDescription(view.album.description);
    setCoverUrl(view.coverUrl || "");
    setTrackIds(view.tracks.map((t) => t.mediaId));
    setPricing((prev) => ({
      ...prev,
      mode: view.album.isFree ? "free" : "create_new",
      status: "published",
    }));
    toast({
      kind: "info",
      title: `Pre-filled "${view.album.title}"`,
      description: `${view.tracks.length} tracks loaded — review and click Publish Album.`,
    });
  }

  function resetForm() {
    setEditingId(null);
    setTitle("");
    setArtist("");
    setReleaseType("album");
    setReleaseDate(new Date().toISOString().slice(0, 10));
    setGenre("");
    setLabelName("");
    setCatalogNumber("");
    setDescription("");
    setLinerNotes("");
    setCredits("");
    setCoverUrl("");
    setPricing({
      mode: "free",
      priceDollars: "12.00",
      compareAtDollars: "",
      productId: "",
      status: "published",
    });
    setTrackIds([]);
    setExplicit(false);
    setFeatured(false);
  }

  function startEdit(alb: MediaAlbumRecord) {
    setEditingId(alb.albumId);
    setTitle(alb.title);
    setArtist(alb.artist);
    setReleaseType(alb.releaseType);
    setReleaseDate(alb.releaseDate || "");
    setGenre(alb.genre);
    setLabelName(alb.labelName);
    setCatalogNumber(alb.catalogNumber);
    setDescription(alb.description);
    setLinerNotes(alb.linerNotes);
    setCredits(alb.credits);
    setCoverUrl(alb.coverUrl || "");
    setPricing({
      mode: alb.isFree ? "free" : alb.productId ? "existing" : "free",
      priceDollars: "12.00",
      compareAtDollars: "",
      productId: alb.productId || "",
      status: alb.status === "draft" ? "draft" : "published",
    });
    setTrackIds([...alb.trackIds]);
    setExplicit(alb.explicit);
    setFeatured(alb.featured);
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
      const { productId: linkedProductId, isFree } = await resolveOrCreateListingProduct({
        slug: liveSlug,
        state: pricing,
        skuPrefix: "ALB",
        title: `${title.trim()} (${formatReleaseTypeLabel(releaseType)})`,
        summary:
          description.trim() ||
          `Digital ${releaseType.toUpperCase()} by ${artist.trim() || activeStore.name} (${trackIds.length} tracks)`,
        category: "Audio & Music",
        coverUrl,
        createFreeProduct: false,
        onProductCreated,
      });

      const payload = {
        title: title.trim(),
        artist: artist.trim(),
        releaseType,
        releaseDate: releaseDate.trim() || undefined,
        genre: genre.trim(),
        labelName: labelName.trim(),
        catalogNumber: catalogNumber.trim(),
        description: description.trim(),
        linerNotes: linerNotes.trim(),
        credits: credits.trim(),
        coverUrl: coverUrl.trim() || undefined,
        productId: isFree ? "" : linkedProductId,
        trackIds,
        isFree,
        explicit,
        featured,
        status: pricing.status,
      };

      if (editingId) {
        const updated = await updateMediaAlbum(liveSlug, editingId, payload);
        onAlbumsChange(albums.map((a) => (a.albumId === updated.albumId ? updated : a)));
        toast({ kind: "success", title: `Updated "${updated.title}"` });
      } else {
        const created = await createMediaAlbum(liveSlug, payload);
        onAlbumsChange([created, ...albums]);
        toast({ kind: "success", title: `Created release "${created.title}"` });
      }
      resetForm();
    } catch (err) {
      toast({
        kind: "error",
        title: "Failed to save album",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {suggestedReleases.length > 0 && !editingId && (
        <Card className="border-primary/30 bg-primary/5">
          <CardBody className="space-y-2.5 p-4 text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-foreground">
              <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
              Suggested Releases Detected ({suggestedReleases.length})
            </div>
            <p className="text-muted-foreground">
              These uploaded audio tracks share an album tag but aren&rsquo;t grouped into a formal
              release yet. Promote any of them in one click:
            </p>
            <div className="flex flex-wrap gap-2">
              {suggestedReleases.map((view) => (
                <Button
                  key={view.album.albumId}
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => prefillFromSuggestion(view)}
                >
                  <Disc3 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  Promote &ldquo;{view.album.title}&rdquo; ({view.tracks.length} tracks)
                </Button>
              ))}
            </div>
          </CardBody>
        </Card>
      )}
      <Card>
        <CardHeader
          title={editingId ? "Edit Album / Release" : "Create Album, EP, or Single"}
          description="Group audio tracks into Bandcamp-style releases with ordered tracklists, liner notes, cover art, and single-click bundle pricing."
          actions={
            editingId ? (
              <Button type="button" size="sm" variant="ghost" onClick={resetForm}>
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                Cancel Edit
              </Button>
            ) : undefined
          }
        />
        <CardBody>
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 text-xs">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label={t("console.ext.common.title")} htmlFor="alb-title" required>
                <Input
                  id="alb-title"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Midnight Echoes"
                />
              </Field>
              <Field label="Artist" htmlFor="alb-artist">
                <Input
                  id="alb-artist"
                  value={artist}
                  onChange={(e) => setArtist(e.target.value)}
                  placeholder="Artist or Band Name"
                />
              </Field>
              <Field label="Release Type" htmlFor="alb-type">
                <Select
                  id="alb-type"
                  value={releaseType}
                  onChange={(e) => setReleaseType(e.target.value as AlbumReleaseType)}
                >
                  <option value="album">Album (LP)</option>
                  <option value="ep">EP</option>
                  <option value="single">Single</option>
                  <option value="mixtape">Mixtape</option>
                  <option value="compilation">Compilation</option>
                </Select>
              </Field>
            </div>

            <div className="grid gap-3 sm:grid-cols-4">
              <Field label="Release Date" htmlFor="alb-date">
                <Input
                  id="alb-date"
                  type="date"
                  value={releaseDate}
                  onChange={(e) => setReleaseDate(e.target.value)}
                />
              </Field>
              <Field label="Genre" htmlFor="alb-genre">
                <Input
                  id="alb-genre"
                  value={genre}
                  onChange={(e) => setGenre(e.target.value)}
                  placeholder="Synthwave, Ambient, Indie"
                />
              </Field>
              <Field label="Label" htmlFor="alb-label">
                <Input
                  id="alb-label"
                  value={labelName}
                  onChange={(e) => setLabelName(e.target.value)}
                  placeholder="Independent / Record Label"
                />
              </Field>
              <Field label="Catalog #" htmlFor="alb-cat">
                <Input
                  id="alb-cat"
                  value={catalogNumber}
                  onChange={(e) => setCatalogNumber(e.target.value)}
                  placeholder="GX-001"
                />
              </Field>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("console.ext.common.description")} htmlFor="alb-desc">
                <Textarea
                  id="alb-desc"
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Story behind the release, recording gear, edition details..."
                />
              </Field>
              <R2MediaPicker
                slug={liveSlug}
                scope="media-covers"
                label="Album Cover Art"
                value={coverUrl}
                onChange={setCoverUrl}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Liner Notes (optional)" htmlFor="alb-liner">
                <Textarea
                  id="alb-liner"
                  rows={2}
                  value={linerNotes}
                  onChange={(e) => setLinerNotes(e.target.value)}
                  placeholder="Bandcamp-style liner notes, lyrics, or production notes..."
                />
              </Field>
              <Field label="Credits (optional)" htmlFor="alb-credits">
                <Textarea
                  id="alb-credits"
                  rows={2}
                  value={credits}
                  onChange={(e) => setCredits(e.target.value)}
                  placeholder="Written, mixed & mastered by..."
                />
              </Field>
            </div>

            <DigitalPricingCard
              idPrefix="alb"
              value={pricing}
              onChange={setPricing}
              products={products}
              itemLabel="album"
            />

            {/* Tracklist Picker & Reorder */}
            <div className="grid gap-4 rounded-xl border border-border bg-card p-3.5 lg:grid-cols-2">
              <div className="space-y-2">
                <div className="font-semibold text-foreground">
                  Available Audio Tracks ({audioTracks.length})
                </div>
                {audioTracks.length === 0 ? (
                  <p className="text-muted-foreground">
                    Upload audio tracks in the &ldquo;Tracks &amp; Clips&rdquo; tab first.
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
                            {selected ? "In Album" : "+ Add"}
                          </Badge>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <div className="font-semibold text-foreground">
                  Album Tracklist Order ({trackIds.length})
                </div>
                {trackIds.length === 0 ? (
                  <p className="text-muted-foreground">
                    Click tracks on the left to build your album sequence.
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
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={featured}
                    onChange={(e) => setFeatured(e.target.checked)}
                  />
                  <span>Featured Release</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={explicit}
                    onChange={(e) => setExplicit(e.target.checked)}
                  />
                  <span>Explicit Lyrics</span>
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

      {/* Existing Albums List */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-foreground">
          Albums &amp; Releases ({albums.length})
        </h2>
        {albums.length === 0 ? (
          <EmptyState
            headingLevel="h3"
            title="No albums created yet"
            description="Create your first Album, EP, or Single above to unlock Bandcamp-style discography and bundle sales."
          />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {albums.map((alb) => {
              const tracks = alb.trackIds
                .map((id) => tracksById.get(id))
                .filter((t): t is MediaRecord => Boolean(t));
              const totalSecs = tracks.reduce((s, t) => s + (t.durationSecs || 0), 0);
              const cover = resolveMediaAssetUrl(
                alb.coverUrl || tracks[0]?.coverUrl || tracks[0]?.posterCdnPath,
              );
              return (
                <Card key={alb.albumId}>
                  <CardBody className="flex gap-3.5 p-3.5">
                    <div className="h-20 w-20 shrink-0 overflow-hidden rounded-lg border border-border bg-muted/40">
                      {cover ? (
                        <img src={cover} alt={alb.title} className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center">
                          <Disc3 className="h-8 w-8 text-primary/70" aria-hidden="true" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1">
                        <Badge tone="primary">{formatReleaseTypeLabel(alb.releaseType)}</Badge>
                        <Badge tone={statusTone(alb.status)}>{formatStatusLabel(alb.status)}</Badge>
                        {alb.featured && (
                          <Badge tone="success">
                            <Sparkles className="mr-0.5 h-3 w-3" aria-hidden="true" />
                            Featured
                          </Badge>
                        )}
                      </div>
                      <div className="truncate text-sm font-bold text-foreground">{alb.title}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {alb.artist || activeStore.name} · {tracks.length} tracks ·{" "}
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
                                toQueueTrackItem(liveSlug, tr, true, {
                                  albumId: alb.albumId,
                                  useMerchantAuth: true,
                                }),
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
                          onClick={() => startEdit(alb)}
                        >
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                          {t("common.edit")}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          aria-label={`Delete ${alb.title}`}
                          onClick={() => setDeleteTarget(alb)}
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
        title={`Delete album "${deleteTarget?.title ?? ""}"?`}
        description="This deletes the album grouping only — your uploaded audio tracks remain intact."
        confirmLabel="Delete Album"
        onConfirm={async () => {
          if (!deleteTarget) return;
          const target = deleteTarget;
          setDeleteTarget(null);
          try {
            await deleteMediaAlbum(liveSlug, target.albumId);
            onAlbumsChange(albums.filter((a) => a.albumId !== target.albumId));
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
