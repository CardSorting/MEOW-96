// [LAYER: UI]
import { useRef, useState, type FormEvent } from "react";
import { ChevronDown, Upload } from "lucide-react";
import {
  uploadMediaRaw,
  type MediaRecord,
  type MediaStoreSettings,
  type VideoQualityPreset,
} from "@/api/media";
import { DigitalPricingCard } from "@/components/console/DigitalPricingCard";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field, Input, Select, Textarea } from "@/components/ui/Input";
import { R2MediaPicker } from "@/components/ui/R2MediaPicker";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import {
  resolveOrCreateListingProduct,
  type DigitalPricingState,
} from "@/lib/digital-listing";
import { formatBytes } from "@/lib/format";
import type { CmsAppRecord, CmsProductRecord } from "@/types/galx";

export function MediaUploadCard({
  liveSlug,
  settings,
  products,
  onUploaded,
  onProductCreated,
}: {
  liveSlug: string;
  activeStore?: CmsAppRecord;
  settings: MediaStoreSettings;
  products: CmsProductRecord[];
  onUploaded: (created: MediaRecord) => void;
  onProductCreated: (prod: CmsProductRecord) => void;
  upsertStore?: (updated: CmsAppRecord) => void;
}) {
  const { toast } = useToast();
  const { t } = useI18n();
  const fileRef = useRef<HTMLInputElement>(null);

  const [busy, setBusy] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [album, setAlbum] = useState("");
  const [genre, setGenre] = useState("");
  const [description, setDescription] = useState("");
  const [tagsRaw, setTagsRaw] = useState("");
  const [coverUrl, setCoverUrl] = useState("");
  const [pricing, setPricing] = useState<DigitalPricingState>({
    mode: "create_new",
    priceDollars: "14.99",
    compareAtDollars: "",
    productId: "",
    status: "published",
  });
  const [qualityPreset, setQualityPreset] = useState<VideoQualityPreset>(
    settings.defaultVideoQuality,
  );
  const [autoCompress, setAutoCompress] = useState(settings.autoCompressVideos);
  const [previewStart, setPreviewStart] = useState("0");
  const [previewSecs, setPreviewSecs] = useState("15");
  const [verifyQuality, setVerifyQuality] = useState(true);
  const [allowDownload, setAllowDownload] = useState(settings.allowDownloadsDefault);
  const [advancedOpen, setAdvancedOpen] = useState(false);

  async function handleUpload(e: FormEvent) {
    e.preventDefault();
    if (!selectedFile) return;
    setBusy(true);
    try {
      const cleanTitle = title.trim() || selectedFile.name.replace(/\.[^.]+$/, "") || "Media Drop";
      const isVideo =
        selectedFile.type.startsWith("video/") ||
        /\.(mp4|mov|webm|mkv|avi)$/i.test(selectedFile.name);
      const { productId: linkedProductId, isFree } =
        await resolveOrCreateListingProduct({
          slug: liveSlug,
          state: pricing,
          skuPrefix: "MED",
          title: cleanTitle,
          summary:
            description.trim() ||
            `${isVideo ? "HD Video Clip" : "Audio Release"}${artist.trim() ? ` by ${artist.trim()}` : ""}`,
          category: isVideo ? "Video Clips" : "Audio & Music",
          coverUrl,
          onProductCreated,
        });

      const created = await uploadMediaRaw(liveSlug, selectedFile, {
        title: cleanTitle,
        artist: artist.trim() || undefined,
        album: album.trim() || undefined,
        genre: genre.trim() || undefined,
        description: description.trim() || undefined,
        tags: tagsRaw
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean),
        productId: linkedProductId,
        coverUrl: coverUrl.trim() || undefined,
        isFree,
        allowDownload,
        generatePreview: true,
        autoCompress,
        qualityPreset,
        previewStartSecs: Number.parseFloat(previewStart || "0") || 0,
        previewDurationSecs: Number.parseFloat(previewSecs || "15") || 15,
        verifyQuality,
        status: pricing.status,
      });

      onUploaded(created);

      setSelectedFile(null);
      setTitle("");
      setDescription("");
      setTagsRaw("");
      if (fileRef.current) fileRef.current.value = "";
      toast({
        kind: "success",
        title: `${created.kind === "video" ? "Video processed" : "Audio uploaded"} & published`,
        description:
          created.processing.bytesSaved > 0
            ? `Compressed ${formatBytes(created.processing.originalSizeBytes)} → ${formatBytes(created.processing.processedSizeBytes)} (-${created.processing.savingsPercent}%).`
            : "Automatic preview and CDN delivery ready.",
      });
    } catch (err) {
      toast({
        kind: "error",
        title: "Media upload failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title={t("console.ext.quickCreate.media")}
        description="Paid items automatically generate a preview clip and strip sensitive EXIF/GPS metadata."
      />
      <CardBody>
        <form onSubmit={(e) => void handleUpload(e)} className="space-y-4 text-xs">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Audio or Video File (up to 128 MiB)" htmlFor="media-file" required>
              <input
                id="media-file"
                ref={fileRef}
                type="file"
                accept="audio/*,video/*,.mp3,.wav,.flac,.m4a,.aac,.ogg,.opus,.mp4,.mov,.webm,.mkv,.avi"
                required
                onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                className="block w-full rounded-lg border border-input bg-background px-3 py-2 text-xs"
              />
            </Field>
            <Field label={t("console.ext.common.title")} htmlFor="media-title">
              <Input
                id="media-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Midnight Synth Master or Studio Reel"
              />
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Artist / Creator" htmlFor="media-artist">
              <Input
                id="media-artist"
                value={artist}
                onChange={(e) => setArtist(e.target.value)}
                placeholder="Artist or Producer"
              />
            </Field>
            <Field label="Album / Series" htmlFor="media-album">
              <Input
                id="media-album"
                value={album}
                onChange={(e) => setAlbum(e.target.value)}
                placeholder="Album or Pack Name"
              />
            </Field>
            <Field label="Genre / Category" htmlFor="media-genre">
              <Input
                id="media-genre"
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                placeholder="Electronic, Stem Pack, Cinema"
              />
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("console.ext.common.description")} htmlFor="media-desc">
              <Textarea
                id="media-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe licensing, stems, or clip contents..."
              />
            </Field>
            <div className="space-y-2">
              <Field label={t("console.ext.common.tags")} htmlFor="media-tags">
                <Input
                  id="media-tags"
                  value={tagsRaw}
                  onChange={(e) => setTagsRaw(e.target.value)}
                  placeholder="synthwave, lossless, 4k"
                />
              </Field>
              <R2MediaPicker
                slug={liveSlug}
                scope="media-covers"
                label="Cover Art (optional)"
                value={coverUrl}
                onChange={setCoverUrl}
              />
            </div>
          </div>

          <DigitalPricingCard
            idPrefix="media"
            value={pricing}
            onChange={setPricing}
            products={products}
            itemLabel="release"
          />

          <div className="rounded-lg border border-border bg-muted/20">
            <button
              type="button"
              aria-expanded={advancedOpen}
              onClick={() => setAdvancedOpen((v) => !v)}
              className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-medium text-foreground hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-lg cursor-pointer"
            >
              <span>Advanced: Encoding Quality, Preview Clip Timing &amp; Permissions</span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${advancedOpen ? "rotate-180" : ""}`}
                aria-hidden="true"
              />
            </button>
            {advancedOpen && (
              <div className="space-y-3 border-t border-border p-3.5">
                <div className="grid gap-3 sm:grid-cols-3">
                  <Field label="Compression Profile" htmlFor="media-quality">
                    <Select
                      id="media-quality"
                      value={qualityPreset}
                      onChange={(e) => setQualityPreset(e.target.value as VideoQualityPreset)}
                    >
                      <option value="studio_transparent">Studio Transparent (High Quality)</option>
                      <option value="balanced_web">Balanced Web (1080p)</option>
                      <option value="compact">Compact (720p)</option>
                    </Select>
                  </Field>
                  <Field label="Preview Start (secs)" htmlFor="media-prev-start">
                    <Input
                      id="media-prev-start"
                      type="number"
                      min={0}
                      step="0.5"
                      value={previewStart}
                      onChange={(e) => setPreviewStart(e.target.value)}
                    />
                  </Field>
                  <Field label="Preview Length (secs)" htmlFor="media-prev-secs">
                    <Input
                      id="media-prev-secs"
                      type="number"
                      min={2}
                      max={60}
                      step="1"
                      value={previewSecs}
                      onChange={(e) => setPreviewSecs(e.target.value)}
                    />
                  </Field>
                </div>

                <div className="flex flex-wrap gap-4">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoCompress}
                      onChange={(e) => setAutoCompress(e.target.checked)}
                    />
                    <span>Optimize media file size automatically</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={verifyQuality}
                      onChange={(e) => setVerifyQuality(e.target.checked)}
                    />
                    <span>Verify perceptual fidelity after encoding</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowDownload}
                      onChange={(e) => setAllowDownload(e.target.checked)}
                    />
                    <span>Allow buyer master download</span>
                  </label>
                </div>
              </div>
            )}
          </div>

          <div>
            <Button type="submit" size="sm" loading={busy} disabled={!selectedFile}>
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Process &amp; Publish Media
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}
