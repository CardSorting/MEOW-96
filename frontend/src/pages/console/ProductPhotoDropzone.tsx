// [LAYER: UI]
import { useRef, useState, type ClipboardEvent, type DragEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ImagePlus,
  Library,
  Link as LinkIcon,
  Loader2,
  Star,
  Trash2,
  UploadCloud,
} from "lucide-react";
import {
  getDigitalOverview,
  uploadPublicImageToR2,
  type DigitalAssetRecord,
} from "@/api/digital";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { resolveCdnImageUrl } from "@/lib/cdn";
import { cn } from "@/lib/format";
import type { ProductMediaRecord } from "@/types/galx";

const MAX_GALLERY_PHOTOS = 8;

interface ProductPhotoDropzoneProps {
  slug: string | null;
  productTitle: string;
  media: ProductMediaRecord[];
  onChange: (next: ProductMediaRecord[]) => void;
}

export function ProductPhotoDropzone({
  slug,
  productTitle,
  media,
  onChange,
}: ProductPhotoDropzoneProps) {
  const { toast } = useToast();
  const { t } = useI18n();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [uploadingCount, setUploadingCount] = useState(0);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [urlDraft, setUrlDraft] = useState("");
  const [urlError, setUrlError] = useState<string | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [libraryAssets, setLibraryAssets] = useState<DigitalAssetRecord[]>([]);

  async function handleFiles(fileList: FileList | File[]) {
    if (!slug) return;
    const remainingSlots = Math.max(0, MAX_GALLERY_PHOTOS - media.length);
    if (remainingSlots === 0) {
      toast({
        kind: "error",
        title: `Maximum ${MAX_GALLERY_PHOTOS} photos reached`,
        description: "Remove an existing photo before adding more.",
      });
      return;
    }

    const files = Array.from(fileList)
      .filter((f) => f.type.startsWith("image/"))
      .slice(0, remainingSlots);

    if (files.length === 0) {
      toast({
        kind: "error",
        title: "Unsupported file type",
        description: "Please drop, paste, or select image files (JPG, PNG, WebP, GIF).",
      });
      return;
    }

    setUploadingCount(files.length);
    const uploaded: ProductMediaRecord[] = [];
    for (const file of files) {
      try {
        const asset = await uploadPublicImageToR2(slug, file, "media", true);
        uploaded.push({
          media_id: `media-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          url: asset.cdnPath,
          alt_text: productTitle.trim() || file.name.replace(/\.[^.]+$/, ""),
          role: media.length + uploaded.length === 0 ? "hero" : "gallery",
          sort_order: media.length + uploaded.length,
        });
      } catch (err) {
        toast({
          kind: "error",
          title: `Failed to upload ${file.name}`,
          description: err instanceof Error ? err.message : undefined,
        });
      } finally {
        setUploadingCount((c) => Math.max(0, c - 1));
      }
    }

    if (uploaded.length > 0) {
      onChange([...media, ...uploaded]);
      toast({
        kind: "success",
        title: uploaded.length === 1 ? "Photo added" : `${uploaded.length} photos added`,
      });
    }
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function handleDragOver(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setDragging(true);
  }

  function handleDragLeave(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void handleFiles(e.dataTransfer.files);
    }
  }

  function handlePaste(e: ClipboardEvent<HTMLDivElement>) {
    const items = Array.from(e.clipboardData?.items ?? []);
    const imageFiles = items
      .filter((item) => item.type.startsWith("image/"))
      .map((item) => item.getAsFile())
      .filter((f): f is File => Boolean(f));
    if (imageFiles.length > 0) {
      e.preventDefault();
      void handleFiles(imageFiles);
    }
  }

  function normalizeOrder(list: ProductMediaRecord[]): ProductMediaRecord[] {
    return list.map((m, idx) => ({
      ...m,
      role: idx === 0 ? "hero" : "gallery",
      sort_order: idx,
    }));
  }

  function makePrimary(index: number) {
    if (index <= 0 || index >= media.length) return;
    const next = [...media];
    const [picked] = next.splice(index, 1);
    next.unshift(picked);
    onChange(normalizeOrder(next));
  }

  function movePhoto(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= media.length) return;
    const next = [...media];
    const [picked] = next.splice(index, 1);
    next.splice(target, 0, picked);
    onChange(normalizeOrder(next));
  }

  function removePhoto(index: number) {
    onChange(normalizeOrder(media.filter((_, idx) => idx !== index)));
  }

  function addFromUrl() {
    const trimmed = urlDraft.trim();
    if (!trimmed) {
      setUrlError("Enter an image URL starting with https:// or /.");
      return;
    }
    const isValidRelative = trimmed.startsWith("/") && !trimmed.startsWith("//");
    let isValidHttps = false;
    if (/^https:\/\//i.test(trimmed)) {
      try {
        const parsed = new URL(trimmed);
        isValidHttps = parsed.protocol === "https:" && Boolean(parsed.hostname);
      } catch {
        isValidHttps = false;
      }
    }
    if (!isValidRelative && !isValidHttps) {
      setUrlError("Image URL must be a valid https:// URL or relative storefront path (/).");
      return;
    }
    setUrlError(null);
    onChange(
      normalizeOrder([
        ...media,
        {
          media_id: `media-${Date.now()}-${media.length + 1}`,
          url: trimmed,
          alt_text: productTitle.trim() || "Product photo",
          role: media.length === 0 ? "hero" : "gallery",
          sort_order: media.length,
        },
      ]),
    );
    setUrlDraft("");
    setShowUrlInput(false);
  }

  async function toggleLibrary() {
    const next = !libraryOpen;
    setLibraryOpen(next);
    if (next && slug) {
      setLibraryLoading(true);
      try {
        const res = await getDigitalOverview(slug);
        const mediaList =
          res.mediaAssets && res.mediaAssets.length > 0
            ? res.mediaAssets
            : (res.assets ?? []).filter((a) => a.isPublic);
        setLibraryAssets(mediaList);
      } catch {
        setLibraryAssets([]);
      } finally {
        setLibraryLoading(false);
      }
    }
  }

  return (
    <Card>
      <CardHeader
        title={t("console.ext.products.photos")}
        description="Drag & drop, paste (⌘V), or browse photos. The first image is your storefront cover."
        actions={
          <div className="flex items-center gap-1.5">
            <Badge tone="neutral">
              {media.length} / {MAX_GALLERY_PHOTOS}
            </Badge>
            <Button type="button" variant="ghost" size="sm" onClick={() => void toggleLibrary()}>
              <Library className="h-3.5 w-3.5" aria-hidden="true" />
              Library
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setShowUrlInput((v) => !v)}>
              <LinkIcon className="h-3.5 w-3.5" aria-hidden="true" />
              URL
            </Button>
          </div>
        }
      />
      <CardBody className="space-y-4">
        <input
          ref={fileInputRef}
          id="editor-photo-upload"
          name="product_photos"
          type="file"
          accept="image/*"
          multiple
          aria-label="Upload product gallery photos"
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              void handleFiles(e.target.files);
            }
          }}
        />

        {/* Drag, Drop & Paste Zone */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => fileInputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onPaste={handlePaste}
          className={cn(
            "flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-8 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            dragging
              ? "border-primary bg-primary/5"
              : "border-border bg-muted/20 hover:border-primary/50 hover:bg-muted/40",
          )}
        >
          {uploadingCount > 0 ? (
            <>
              <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden="true" />
              <div className="mt-3 text-sm font-semibold text-foreground">
                {t("console.ext.bulk.uploading", { count: uploadingCount })}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                Optimizing and storing in your store media library
              </div>
            </>
          ) : (
            <>
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <UploadCloud className="h-6 w-6" aria-hidden="true" />
              </div>
              <div className="mt-3 text-sm font-semibold text-foreground">
                {dragging ? t("console.ext.common.upload") : "Drag & drop or paste product photos here"}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                or <span className="font-medium text-primary underline">{t("console.ext.bulk.dropBrowse")}</span> · Square or 4:5, 1000px+ recommended
              </div>
            </>
          )}
        </div>

        {/* Gallery Thumbnails */}
        {media.length > 0 && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {media.map((item, idx) => (
              <div
                key={item.media_id || `${item.url}-${idx}`}
                className="group relative overflow-hidden rounded-xl border border-border bg-muted/40"
              >
                <img
                  src={resolveCdnImageUrl(item.url)}
                  alt={item.alt_text || productTitle || "Product photo"}
                  className="aspect-square w-full object-cover"
                />
                <div className="flex items-center justify-between gap-1 border-t border-border bg-card/95 px-2 py-1.5 text-[11px]">
                  {idx === 0 ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-primary">
                      <Star className="h-3 w-3 fill-current" aria-hidden="true" />
                      Cover
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => makePrimary(idx)}
                      className="font-medium text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      Set cover
                    </button>
                  )}
                  <div className="flex items-center gap-0.5">
                    {idx > 0 && (
                      <button
                        type="button"
                        onClick={() => movePhoto(idx, -1)}
                        aria-label="Move photo left"
                        className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                      >
                        <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                      </button>
                    )}
                    {idx < media.length - 1 && (
                      <button
                        type="button"
                        onClick={() => movePhoto(idx, 1)}
                        aria-label="Move photo right"
                        className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                      >
                        <ArrowRight className="h-3 w-3" aria-hidden="true" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => removePhoto(idx)}
                      aria-label={t("common.remove")}
                      className="rounded p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            ))}

            {media.length < MAX_GALLERY_PHOTOS && (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex aspect-square flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border bg-muted/15 text-xs font-medium text-muted-foreground hover:border-primary/40 hover:bg-muted/30 hover:text-foreground cursor-pointer"
              >
                <ImagePlus className="h-5 w-5" aria-hidden="true" />
                <span>Add more</span>
              </button>
            )}
          </div>
        )}

        {/* Optional GALX Library Picker */}
        {libraryOpen && (
          <div className="space-y-2 rounded-xl border border-border bg-muted/20 p-3">
            <div className="text-xs font-medium text-foreground">Choose from your store library</div>
            {libraryLoading ? (
              <div className="text-xs text-muted-foreground">Loading library…</div>
            ) : libraryAssets.length === 0 ? (
              <div className="text-xs text-muted-foreground">No existing images in your store library yet.</div>
            ) : (
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                {libraryAssets.slice(0, 12).map((asset) => (
                  <button
                    key={asset.assetId}
                    type="button"
                    onClick={() => {
                      onChange(
                        normalizeOrder([
                          ...media,
                          {
                            media_id: `media-${Date.now()}-${media.length + 1}`,
                            url: asset.cdnPath,
                            alt_text: productTitle.trim() || asset.filename,
                            role: media.length === 0 ? "hero" : "gallery",
                            sort_order: media.length,
                          },
                        ]),
                      );
                      setLibraryOpen(false);
                    }}
                    className="overflow-hidden rounded-lg border border-border hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                  >
                    <img
                      src={resolveCdnImageUrl(asset.cdnPath)}
                      alt={asset.filename}
                      className="aspect-square w-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Optional URL Input */}
        {showUrlInput && (
          <div className="space-y-1.5 rounded-xl border border-border bg-muted/20 p-2.5">
            <div className="flex items-center gap-2">
              <Input
                aria-label="Product photo image URL"
                placeholder="https://example.com/product-photo.jpg"
                value={urlDraft}
                onChange={(e) => {
                  setUrlDraft(e.target.value);
                  if (urlError) setUrlError(null);
                }}
              />
              <Button type="button" size="sm" variant="outline" onClick={addFromUrl}>
                Add
              </Button>
            </div>
            {urlError && (
              <p role="alert" className="text-xs font-medium text-destructive">
                {urlError}
              </p>
            )}
          </div>
        )}

      </CardBody>
    </Card>
  );
}
