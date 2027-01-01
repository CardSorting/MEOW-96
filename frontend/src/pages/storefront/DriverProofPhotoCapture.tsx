// [LAYER: UI]
import { useRef, useState } from "react";
import { Camera, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { compressCameraPhotoToDataUrl } from "@/lib/delivery-route-helpers";
import { sanitizeSafeImageUrl } from "@/lib/socials";

interface DriverProofPhotoCaptureProps {
  photoUrl: string;
  onChange: (nextUrl: string) => void;
}

export function DriverProofPhotoCapture({
  photoUrl,
  onChange,
}: DriverProofPhotoCaptureProps) {
  const { toast } = useToast();
  const { t } = useI18n();
  const [compressing, setCompressing] = useState(false);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const safePreview = photoUrl ? sanitizeSafeImageUrl(photoUrl) : null;

  async function handleFileSelected(file: File | undefined) {
    if (!file) return;
    setCompressing(true);
    try {
      const dataUrl = await compressCameraPhotoToDataUrl(file);
      onChange(dataUrl);
      toast({ kind: "success", title: t("common.done") });
    } catch (err) {
      toast({
        kind: "error",
        title: t("common.errorTitle"),
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setCompressing(false);
    }
  }

  return (
    <div className="space-y-2 rounded-xl border border-border bg-muted/20 p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <Camera className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          {t("store.ext.driver.proofPhoto")}
        </span>
        {safePreview && (
          <button
            type="button"
            onClick={() => onChange("")}
            className="inline-flex min-h-11 cursor-pointer items-center gap-1 px-2 text-xs font-medium text-destructive hover:underline sm:min-h-8"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            {t("common.remove")}
          </button>
        )}
      </div>
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        aria-label={t("store.ext.driver.takePhoto")}
        className="hidden"
        onChange={(e) => {
          void handleFileSelected(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        aria-label={t("store.ext.driver.chooseFile")}
        className="hidden"
        onChange={(e) => {
          void handleFileSelected(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {safePreview && (
        <img
          src={safePreview}
          alt={t("store.ext.driver.proofPhoto")}
          className="h-40 w-full rounded-lg border border-border bg-background object-cover"
        />
      )}
      <div className="grid grid-cols-2 gap-2">
        <Button
          type="button"
          size="md"
          variant={safePreview ? "outline" : "primary"}
          className="min-h-11 min-w-0"
          loading={compressing}
          onClick={() => cameraInputRef.current?.click()}
        >
          <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate">{t("store.ext.driver.takePhoto")}</span>
        </Button>
        <Button
          type="button"
          size="md"
          variant="outline"
          className="min-h-11 min-w-0"
          loading={compressing}
          onClick={() => galleryInputRef.current?.click()}
        >
          <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate">{t("store.ext.driver.chooseFile")}</span>
        </Button>
      </div>
      {!photoUrl.startsWith("data:image/") && (
        <div className="space-y-1">
          <label htmlFor="drv-photo-url" className="text-[11px] text-muted-foreground">
            {t("store.ext.driver.proofPhoto")} ({t("common.optional")})
          </label>
          <Input
            id="drv-photo-url"
            placeholder="https://..."
            value={photoUrl}
            onChange={(e) => onChange(e.target.value)}
            className="min-h-11 text-base sm:text-sm"
          />
        </div>
      )}
    </div>
  );
}
