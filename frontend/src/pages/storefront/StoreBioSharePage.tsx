// [LAYER: UI]
import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Download,
  Nfc,
  QrCode,
  Share2,
  UserPlus,
} from "lucide-react";
import { resolveBackendPath } from "@/api/http";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useStorefront } from "@/layouts/StorefrontLayout";
import { buildBioDropShareUrl } from "@/lib/bio-commerce";
import { buildBioShareJsonLd } from "@/lib/bio-schema";
import { resolveCdnImageUrl } from "@/lib/cdn";
import { copyTextToClipboard } from "@/lib/format";
import {
  buildNfcShareUrl,
  detectShareCapabilities,
  loadTenantNfcTag,
  measureNdefUriBytes,
  saveTenantNfcTag,
  triggerNativeShare,
  writeNfcTagUrl,
} from "@/lib/nfc-share";
import { ROUTES } from "@/lib/routes";
import { usePageSeo } from "@/lib/seo";
import { useStoreBioShell } from "./StoreBioShell";

const TAG_PRESETS = ["booth", "counter", "card", "packaging", "flyer"] as const;

export function StoreBioSharePage() {
  const { branding } = useStorefront();
  const { slug, bio, headline, handle, avatarSrc, featuredProducts } = useStoreBioShell();
  const { t } = useI18n();
  const { toast } = useToast();

  const [trackedQr, setTrackedQr] = useState(true);
  const [placementTag, setPlacementTag] = useState(() => loadTenantNfcTag(slug));
  const [copiedKey, setCopiedKey] = useState<"bio" | "drop" | "nfc" | null>(null);
  const [nfcWriting, setNfcWriting] = useState(false);
  const [nfcStatus, setNfcStatus] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  const qrImgRef = useRef<HTMLImageElement | null>(null);
  const tagInputId = useId();

  usePageSeo({
    title: `${t("store.bio.tapShare")} — ${headline} | GALX`,
    description: `Scan QR, tap NFC, or save contact info for ${headline}.`,
    jsonLd: buildBioShareJsonLd({ slug, storeName: headline, handle }),
  });

  useEffect(() => {
    setPlacementTag(loadTenantNfcTag(slug));
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [slug]);

  const capabilities = useMemo(() => detectShareCapabilities(), []);
  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://galx.ai";

  const canonicalBioUrl = `${origin}${ROUTES.storeBio(slug)}`;
  const nfcUrl = useMemo(
    () => buildNfcShareUrl(slug, origin, branding.customDomain, placementTag),
    [slug, origin, branding.customDomain, placementTag],
  );
  const ndefSize = useMemo(() => measureNdefUriBytes(nfcUrl), [nfcUrl]);
  const qrSrc = resolveBackendPath(
    `/v1/cms/sites/${encodeURIComponent(slug)}/qr.svg${trackedQr ? "?mode=tracked" : ""}`,
  );
  const dropUrl = useMemo(
    () =>
      featuredProducts.length > 0
        ? buildBioDropShareUrl({
            origin,
            slug,
            items: featuredProducts.slice(0, 6).map((p) => ({
              product_id: p.product_id,
              quantity: 1,
            })),
            promoCode: bio.promoCode,
            title: bio.bundleLabel || bio.shopTitle,
          })
        : "",
    [origin, slug, featuredProducts, bio.promoCode, bio.bundleLabel, bio.shopTitle],
  );

  async function handleCopy(kind: "bio" | "drop" | "nfc", value: string) {
    if (!value) return;
    const ok = await copyTextToClipboard(value);
    if (!ok) {
      toast({ kind: "error", title: t("common.errorTitle"), description: value });
      return;
    }
    setCopiedKey(kind);
    setTimeout(() => setCopiedKey((cur) => (cur === kind ? null : cur)), 2000);
    toast({ kind: "success", title: t("common.copied") });
  }

  async function handleNativeShare() {
    try {
      await triggerNativeShare(headline, bio.bio || headline, canonicalBioUrl);
    } catch {
      await handleCopy("bio", canonicalBioUrl);
    }
  }

  async function handleWriteNfc() {
    if (!nfcUrl) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setNfcWriting(true);
    setNfcStatus(t("store.ext.bio.nfcHoldPrompt"));
    try {
      await writeNfcTagUrl(nfcUrl, controller.signal);
      setNfcStatus(t("store.ext.bio.nfcWriteSuccess"));
      toast({ kind: "success", title: t("store.ext.bio.nfcWriteSuccess") });
    } catch (err) {
      const msg = err instanceof Error ? err.message : t("common.errorTitle");
      setNfcStatus(msg);
      toast({ kind: "error", title: t("common.errorTitle"), description: msg });
    } finally {
      setNfcWriting(false);
    }
  }

  function handleDownloadQrPng() {
    const img = qrImgRef.current;
    if (!img || !img.complete || img.naturalWidth === 0) {
      toast({ kind: "error", title: t("common.errorTitle") });
      return;
    }
    try {
      const size = 512;
      const pad = 32;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, size, size);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, pad, pad, size - pad * 2, size - pad * 2);
      const a = document.createElement("a");
      a.href = canvas.toDataURL("image/png");
      a.download = `${slug}-bio-qr.png`;
      a.click();
    } catch {
      toast({ kind: "error", title: t("common.errorTitle") });
    }
  }

  function handleUpdateTag(next: string) {
    setPlacementTag(next);
    saveTenantNfcTag(slug, next);
  }

  return (
    <div className="space-y-4">
      {/* Digital Nametag / Wallet Pass QR Card */}
      <section className="space-y-4 rounded-2xl border border-border bg-card p-5 text-center sm:p-6">
        <div className="space-y-2">
          {avatarSrc ? (
            <img
              src={resolveCdnImageUrl(avatarSrc)}
              alt={headline}
              className="mx-auto h-14 w-14 rounded-full border-2 border-primary/25 object-cover"
            />
          ) : (
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-primary text-base font-bold text-primary-foreground">
              {headline.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div>
            <h1 className="text-lg font-bold tracking-tight text-foreground">{headline}</h1>
            {handle && (
              <div className="font-mono text-xs text-muted-foreground">{handle}</div>
            )}
          </div>
        </div>

        <div className="mx-auto inline-flex flex-col items-center gap-3 rounded-2xl border border-border bg-white p-4">
          <img
            ref={qrImgRef}
            src={qrSrc}
            alt={`${headline} QR`}
            width={220}
            height={220}
            crossOrigin="anonymous"
            className="block h-52 w-52 sm:h-56 sm:w-56"
          />
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-border bg-background px-3 py-1.5">
            <input
              type="checkbox"
              checked={trackedQr}
              onChange={(e) => setTrackedQr(e.target.checked)}
              className="rounded border-input"
            />
            <span>{t("store.ext.bio.trackQrScans")}</span>
          </label>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {capabilities.webShareSupported ? (
            <Button
              type="button"
              className="min-h-11 w-full"
              onClick={() => void handleNativeShare()}
            >
              <Share2 className="h-4 w-4" aria-hidden="true" />
              {t("store.bio.tapShare")}
            </Button>
          ) : (
            <Button
              type="button"
              className="min-h-11 w-full"
              onClick={() => void handleCopy("bio", canonicalBioUrl)}
            >
              {copiedKey === "bio" ? (
                <Check className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Copy className="h-4 w-4" aria-hidden="true" />
              )}
              {copiedKey === "bio" ? t("common.copied") : t("common.copy")}
            </Button>
          )}
          <a
            href={resolveBackendPath(
              `/v1/cms/sites/${encodeURIComponent(slug)}/contact.vcf`,
            )}
            download={`${slug}.vcf`}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-border bg-background px-4 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <UserPlus className="h-4 w-4 text-primary" aria-hidden="true" />
            {t("store.bio.saveContact")}
          </a>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2 pt-1 text-xs">
          <a
            href={qrSrc}
            download={`${slug}-bio-qr.svg`}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-border bg-background px-3.5 font-medium text-foreground hover:bg-muted"
          >
            <Download className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            QR SVG
          </a>
          <button
            type="button"
            onClick={handleDownloadQrPng}
            className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-background px-3.5 font-medium text-foreground hover:bg-muted"
          >
            <Download className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            QR PNG
          </button>
          {dropUrl && (
            <button
              type="button"
              onClick={() => void handleCopy("drop", dropUrl)}
              className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border border-primary/40 bg-accent/25 px-3.5 font-semibold text-foreground hover:bg-accent/45"
            >
              {copiedKey === "drop" ? (
                <Check className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              ) : (
                <QrCode className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              )}
              {copiedKey === "drop"
                ? t("common.copied")
                : t("store.ext.bio.copyDropLink")}
            </button>
          )}
        </div>
      </section>

      {/* Inline Web NFC Programmer Card */}
      <section className="space-y-3 rounded-2xl border border-border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-bold text-foreground">
            <Nfc className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>{t("store.ext.bio.nfcPassTitle")}</span>
          </h2>
          <Badge tone={ndefSize.fitsNtag213 ? "success" : "warning"}>
            {ndefSize.bytes} B · {ndefSize.fitsNtag213 ? "NTAG213" : "NTAG215"}
          </Badge>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {TAG_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => handleUpdateTag(placementTag === preset ? "" : preset)}
              className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                placementTag === preset
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background text-muted-foreground hover:text-foreground"
              }`}
            >
              {preset}
            </button>
          ))}
        </div>

        <div>
          <label htmlFor={tagInputId} className="sr-only">
            {t("store.ext.bio.nfcPlacementPlaceholder")}
          </label>
          <Input
            id={tagInputId}
            value={placementTag}
            onChange={(e) => handleUpdateTag(e.target.value)}
            placeholder={t("store.ext.bio.nfcPlacementPlaceholder")}
            className="h-10 text-base sm:text-xs"
          />
        </div>

        <div className="rounded-xl border border-border bg-muted/30 px-3 py-2 font-mono text-[11px] break-all text-muted-foreground">
          {nfcUrl}
        </div>

        <div className="flex flex-wrap gap-2">
          {capabilities.webNfcSupported ? (
            <Button
              type="button"
              loading={nfcWriting}
              className="min-h-11 flex-1"
              onClick={() => void handleWriteNfc()}
            >
              <Nfc className="h-4 w-4" aria-hidden="true" />
              {t("store.ext.bio.nfcWriteBtn")}
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 flex-1"
              onClick={() => void handleCopy("nfc", nfcUrl)}
            >
              {copiedKey === "nfc" ? (
                <Check className="h-4 w-4 text-primary" aria-hidden="true" />
              ) : (
                <Copy className="h-4 w-4" aria-hidden="true" />
              )}
              {copiedKey === "nfc" ? t("common.copied") : t("store.ext.bio.copyNfcUrl")}
            </Button>
          )}
        </div>

        {nfcStatus && (
          <p aria-live="polite" className="text-xs text-muted-foreground">
            {nfcStatus}
          </p>
        )}
      </section>
    </div>
  );
}
