// [LAYER: UI]
import { useState } from "react";
import { ArrowDown, ArrowUp, Link2, Pencil, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { sanitizeExternalUrl } from "@/lib/socials";
import type { BioCustomLink } from "@/types/galx";

export function BioCustomLinksCard({
  links,
  onChange,
}: {
  links: BioCustomLink[];
  onChange: (next: BioCustomLink[]) => void;
}) {
  const { toast } = useToast();
  const { t } = useI18n();
  const [newTitle, setNewTitle] = useState("");
  const [newSubtitle, setNewSubtitle] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const [newBadge, setNewBadge] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState({
    title: "",
    subtitle: "",
    url: "",
    badge: "",
  });

  function handleAdd() {
    const clean = sanitizeExternalUrl(newUrl);
    if (!newTitle.trim() || !clean) {
      toast({
        kind: "error",
        title: "Invalid link",
        description: "Provide a link title and valid https:// URL.",
      });
      return;
    }
    const item: BioCustomLink = {
      id: `lnk_${Date.now().toString(36)}`,
      title: newTitle.trim(),
      subtitle: newSubtitle.trim() || undefined,
      url: clean,
      badge: newBadge.trim() || undefined,
      active: true,
    };
    onChange([...links, item]);
    setNewTitle("");
    setNewSubtitle("");
    setNewUrl("");
    setNewBadge("");
  }

  function handleMove(idx: number, dir: -1 | 1) {
    const target = idx + dir;
    if (target < 0 || target >= links.length) return;
    const next = [...links];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    onChange(next);
  }

  function handleStartEdit(lnk: BioCustomLink) {
    setEditingId(lnk.id);
    setEditDraft({
      title: lnk.title,
      subtitle: lnk.subtitle ?? "",
      url: lnk.url,
      badge: lnk.badge ?? "",
    });
  }

  function handleSaveEdit(id: string) {
    const clean = sanitizeExternalUrl(editDraft.url);
    if (!editDraft.title.trim() || !clean) {
      toast({
        kind: "error",
        title: "Invalid link",
        description: "Provide a link title and valid https:// URL.",
      });
      return;
    }
    onChange(
      links.map((lnk) =>
        lnk.id === id
          ? {
              ...lnk,
              title: editDraft.title.trim(),
              subtitle: editDraft.subtitle.trim() || undefined,
              url: clean,
              badge: editDraft.badge.trim() || undefined,
            }
          : lnk,
      ),
    );
    setEditingId(null);
  }

  return (
    <Card>
      <CardHeader
        title={t("console.ext.creator.customLinks")}
        description="Highlight campaigns, lookbooks, or external destinations."
        actions={<Link2 className="h-4 w-4 text-primary" aria-hidden="true" />}
      />
      <CardBody className="space-y-4">
        <div
          className="grid gap-2 sm:grid-cols-12"
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              handleAdd();
            }
          }}
        >
          <Input
            className="sm:col-span-4"
            aria-label="Custom link title"
            placeholder="Link title"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
          />
          <Input
            className="sm:col-span-4"
            aria-label="Custom link URL"
            placeholder="https://..."
            value={newUrl}
            onChange={(e) => setNewUrl(e.target.value)}
          />
          <Input
            className="sm:col-span-3"
            aria-label="Custom link subtitle"
            placeholder="Subtitle (optional)"
            value={newSubtitle}
            onChange={(e) => setNewSubtitle(e.target.value)}
          />
          <Input
            className="sm:col-span-2"
            aria-label="Custom link badge"
            placeholder="Badge"
            value={newBadge}
            onChange={(e) => setNewBadge(e.target.value)}
          />
          <Button
            type="button"
            variant="outline"
            className="sm:col-span-1"
            aria-label="Add custom link"
            onClick={handleAdd}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>

        {links.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
            No custom links added yet.
          </div>
        ) : (
          <div className="divide-y divide-border rounded-lg border border-border">
            {links.map((lnk, idx) => (
              <div key={lnk.id} className="px-3.5 py-2.5 text-xs">
                {editingId === lnk.id ? (
                  <div
                    className="grid gap-2 sm:grid-cols-12"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleSaveEdit(lnk.id);
                      }
                    }}
                  >
                    <Input
                      className="sm:col-span-4"
                      aria-label="Edit custom link title"
                      value={editDraft.title}
                      onChange={(e) =>
                        setEditDraft((d) => ({ ...d, title: e.target.value }))
                      }
                    />
                    <Input
                      className="sm:col-span-4"
                      aria-label="Edit custom link URL"
                      value={editDraft.url}
                      onChange={(e) =>
                        setEditDraft((d) => ({ ...d, url: e.target.value }))
                      }
                    />
                    <Input
                      className="sm:col-span-2"
                      aria-label="Edit custom link subtitle"
                      placeholder="Subtitle"
                      value={editDraft.subtitle}
                      onChange={(e) =>
                        setEditDraft((d) => ({ ...d, subtitle: e.target.value }))
                      }
                    />
                    <Input
                      className="sm:col-span-2"
                      aria-label="Edit custom link badge"
                      placeholder="Badge"
                      value={editDraft.badge}
                      onChange={(e) =>
                        setEditDraft((d) => ({ ...d, badge: e.target.value }))
                      }
                    />
                    <div className="flex items-center justify-end gap-2 sm:col-span-12">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setEditingId(null)}
                      >
                        {t("common.cancel")}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => handleSaveEdit(lnk.id)}
                      >
                        {t("common.save")}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <div className={`min-w-0 flex-1 ${lnk.active ? "" : "opacity-55"}`}>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-foreground">{lnk.title}</span>
                        {lnk.badge && <Badge tone="primary">{lnk.badge}</Badge>}
                        {!lnk.active && <Badge tone="neutral">Paused</Badge>}
                      </div>
                      {lnk.subtitle && (
                        <div className="truncate text-[11px] text-muted-foreground">
                          {lnk.subtitle}
                        </div>
                      )}
                      <div className="truncate font-mono text-[11px] text-muted-foreground">
                        {lnk.url}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <label className="inline-flex items-center gap-1 text-[11px] text-muted-foreground cursor-pointer pe-1">
                        <input
                          type="checkbox"
                          aria-label={`Enable ${lnk.title}`}
                          checked={lnk.active}
                          onChange={() =>
                            onChange(
                              links.map((x) =>
                                x.id === lnk.id ? { ...x, active: !x.active } : x,
                              ),
                            )
                          }
                          className="rounded border-input"
                        />
                        <span>Live</span>
                      </label>
                      <button
                        type="button"
                        aria-label={`Edit ${lnk.title}`}
                        onClick={() => handleStartEdit(lnk)}
                        className="rounded p-1.5 text-muted-foreground hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Move ${lnk.title} up`}
                        disabled={idx === 0}
                        onClick={() => handleMove(idx, -1)}
                        className="rounded p-1.5 text-muted-foreground hover:text-foreground disabled:opacity-30 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Move ${lnk.title} down`}
                        disabled={idx === links.length - 1}
                        onClick={() => handleMove(idx, 1)}
                        className="rounded p-1.5 text-muted-foreground hover:text-foreground disabled:opacity-30 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove ${lnk.title}`}
                        onClick={() => onChange(links.filter((x) => x.id !== lnk.id))}
                        className="rounded p-1.5 text-muted-foreground hover:text-destructive cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
