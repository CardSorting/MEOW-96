// [LAYER: UI]
import { useEffect, useRef, useState } from "react";
import { Image as ImageIcon, Library, Trash2, Upload } from "lucide-react";
import {
  getDigitalOverview,
  uploadPublicImageToR2,
  type DigitalAssetRecord,
} from "@/api/digital";
import { isR2CdnUrl, resolveCdnImageUrl } from "@/lib/cdn";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";

interface R2MediaPickerProps {
  slug: string;
  value: string;
  onChange: (cdnPath: string) => void;
  scope?: string;
  isPublic?: boolean;
  label?: string;
  placeholder?: string;
}

export function R2MediaPicker({
  slug,
  value,
  onChange,
  scope = "media",
  isPublic = true,
  label,
  placeholder,
}: R2MediaPickerProps) {
  const { t } = useI18n();
  const { toast } = useToast();
  const resolvedLabel = label ?? t("ui.media.image");
  const resolvedPlaceholder = placeholder ?? t("ui.media.imagePlaceholder");
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [library, setLibrary] = useState<DigitalAssetRecord[]>([]);
  const [loadingLib, setLoadingLib] = useState(false);

  useEffect(() => {
    if (!libraryOpen || !slug) return;
    let cancelled = false;
    setLoadingLib(true);
    getDigitalOverview(slug)
      .then((res) => {
        if (cancelled) return;
        const pool = isPublic
          ? (res.mediaAssets && res.mediaAssets.length > 0 ? res.mediaAssets : res.assets ?? [])
          : res.assets ?? [];
        setLibrary(
          pool.filter(
            (a) =>
              a.contentType.toLowerCase().startsWith("image/") &&
              (isPublic ? a.isPublic : !a.isPublic),
          ),
        );
      })
      .catch(() => {
        if (!cancelled) setLibrary([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingLib(false);
      });
    return () => {
      cancelled = true;
    };
  }, [libraryOpen, slug, isPublic]);

  async function handleFileSelect(file: File | null) {
    if (!file || !slug) return;
    setUploading(true);
    try {
      const asset = await uploadPublicImageToR2(slug, file, scope, isPublic);
      onChange(asset.cdnPath);
      setLibrary((prev) => [asset, ...prev.filter((a) => a.assetId !== asset.assetId)]);
      toast({
        kind: "success",
        title: t("ui.media.uploadedTitle"),
        description: asset.filename,
      });
    } catch (err) {
      toast({
        kind: "error",
        title: t("ui.media.uploadFailed"),
        description: err instanceof Error ? err.message : t("ui.media.uploadFailed"),
      });
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  const resolvedPreview = resolveCdnImageUrl(value);

  return (
    <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-medium text-foreground flex items-center gap-1.5">
          <ImageIcon className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          {resolvedLabel}
          {isR2CdnUrl(value) && <Badge tone="success">GALX CDN</Badge>}
        </span>
        <div className="flex items-center gap-1.5">
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
            aria-label={resolvedLabel}
            className="sr-only"
            onChange={(e) => void handleFileSelect(e.target.files?.[0] ?? null)}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            loading={uploading}
            onClick={() => fileRef.current?.click()}
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            {t("ui.media.uploadGalx")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-expanded={libraryOpen}
            onClick={() => setLibraryOpen((v) => !v)}
          >
            <Library className="h-3.5 w-3.5" aria-hidden="true" />
            {libraryOpen ? t("ui.media.hideLibrary") : t("ui.media.library")}
          </Button>
          {value && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={t("common.remove")}
              onClick={() => onChange("")}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-3">
        {resolvedPreview && (
          <img
            src={resolvedPreview}
            alt="GALX CDN preview"
            className="h-12 w-12 shrink-0 rounded-md border border-border bg-card object-cover"
          />
        )}
        <Input
          aria-label={resolvedLabel}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={resolvedPlaceholder}
          className="font-mono text-xs"
        />
      </div>

      {libraryOpen && (
        <div className="border-t border-border pt-2">
          {loadingLib ? (
            <div className="text-[11px] text-muted-foreground">{t("common.loading")}</div>
          ) : library.length === 0 ? (
            <div className="text-[11px] text-muted-foreground">
              {t("ui.media.emptyLibrary")}
            </div>
          ) : (
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
              {library.map((asset) => {
                const selected = value === asset.cdnPath;
                return (
                  <button
                    key={asset.assetId}
                    type="button"
                    onClick={() => {
                      onChange(asset.cdnPath);
                      setLibraryOpen(false);
                    }}
                    title={asset.filename}
                    className={`group overflow-hidden rounded-md border p-0.5 text-left transition ${
                      selected
                        ? "border-primary ring-2 ring-primary/30"
                        : "border-border hover:border-primary/60"
                    }`}
                  >
                    <img
                      src={resolveCdnImageUrl(asset.cdnPath)}
                      alt={asset.filename}
                      className="h-12 w-full rounded object-cover"
                    />
                    <div className="truncate px-0.5 py-0.5 text-[10px] text-muted-foreground">
                      {asset.filename}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
