// [LAYER: UI]
import { useEffect, useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import type { MediaRecord } from "@/api/media";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useMusicPlayer } from "@/lib/music-player-context";

export function AddToPlaylistModal({
  open,
  onClose,
  slug,
  track,
}: {
  open: boolean;
  onClose: () => void;
  slug: string;
  track: MediaRecord | null;
}) {
  const player = useMusicPlayer();
  const { ensureEngineLoaded } = player;
  useEffect(() => {
    ensureEngineLoaded();
  }, [ensureEngineLoaded]);
  const { toast } = useToast();
  const { t, formatNumber } = useI18n();
  const [newTitle, setNewTitle] = useState("");

  if (!track) return null;
  const personalPlaylists = player.getPersonalPlaylists(slug);

  function handleQuickCreate(e: FormEvent) {
    e.preventDefault();
    if (!track || !newTitle.trim()) return;
    const created = player.createPersonalPlaylist(slug, newTitle.trim(), "", [track.mediaId]);
    setNewTitle("");
    toast({
      kind: "success",
      title: `${t("common.create")} · ${created.title}`,
      description: track.title,
    });
    onClose();
  }

  return (
    <Modal open={open} onClose={onClose} title={`${t("store.ext.media.addToPlaylist")} · ${track.title}`}>
      <div className="space-y-4 text-xs">
        {personalPlaylists.length > 0 && (
          <div className="space-y-1.5">
            <div className="font-semibold text-foreground">{t("store.ext.media.playlists")}</div>
            {personalPlaylists.map((pls) => {
              const already = pls.trackIds.includes(track.mediaId);
              return (
                <button
                  key={pls.id}
                  type="button"
                  disabled={already}
                  onClick={() => {
                    player.addTrackToPersonalPlaylist(slug, pls.id, track.mediaId);
                    toast({ kind: "success", title: `${t("common.done")} · ${pls.title}` });
                    onClose();
                  }}
                  className="flex w-full items-center justify-between rounded-lg border border-border bg-card px-3 py-2 text-left hover:bg-muted/60 disabled:opacity-60 cursor-pointer"
                >
                  <div>
                    <div className="font-semibold text-foreground">{pls.title}</div>
                    <div className="text-[11px] text-muted-foreground">
                      {t("store.ext.media.trackCount", { count: formatNumber(pls.trackIds.length) })}
                    </div>
                  </div>
                  <Badge tone={already ? "success" : "neutral"}>
                    {already ? t("common.done") : t("common.create")}
                  </Badge>
                </button>
              );
            })}
          </div>
        )}

        <form onSubmit={handleQuickCreate} className="space-y-2.5 border-t border-border pt-3">
          <Field label={t("store.ext.media.createPlaylist")} htmlFor="quick-pls-title">
            <Input
              id="quick-pls-title"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder={t("store.ext.media.playlists")}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" size="sm" disabled={!newTitle.trim()}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {t("store.ext.media.createPlaylist")}
            </Button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
