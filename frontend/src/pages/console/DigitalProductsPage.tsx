// [LAYER: UI]
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from "react";
import {
  Box,
  CheckCircle2,
  CloudUpload,
  DollarSign,
  ExternalLink,
  FileText,
  KeyRound,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { Link } from "react-router-dom";
import { getOpsOverview, unpublishProduct } from "@/api/console";
import {
  buildCdnAssetUrl,
  deleteDigitalAsset,
  getDigitalOverview,
  updateDigitalAsset,
  uploadDigitalAsset,
  type DigitalAssetRecord,
} from "@/api/digital";
import { DigitalPricingCard } from "@/components/console/DigitalPricingCard";
import { EditListingModal, type EditListingTarget } from "@/components/console/EditListingModal";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Field, Input, Textarea } from "@/components/ui/Input";
import { PageHeader } from "@/components/ui/PageHeader";
import { R2MediaPicker } from "@/components/ui/R2MediaPicker";
import { CardGridSkeleton } from "@/components/ui/Skeleton";
import { EmptyState, ErrorState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import { resolveCdnImageUrl } from "@/lib/cdn";
import {
  computeDiscountPercent,
  resolveOrCreateListingProduct,
  type DigitalPricingState,
} from "@/lib/digital-listing";
import { cn } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import type { CmsProductRecord } from "@/types/galx";
import { DraftStoreBanner, NoStoreState } from "./NoStoreState";

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

const DIGITAL_PRESETS = [
  {
    label: "Preset / Asset Pack",
    price: "14.99",
    compareAt: "24.99",
    mode: "create_new" as const,
    summary: "Instant ZIP download with studio presets and quick-start guide.",
  },
  {
    label: "Template / UI Kit",
    price: "29.00",
    compareAt: "49.00",
    mode: "create_new" as const,
    summary: "Production-ready templates with commercial license included.",
  },
  {
    label: "PDF Guide / Workbook",
    price: "9.99",
    compareAt: "",
    mode: "create_new" as const,
    summary: "Actionable step-by-step PDF guide delivered immediately after checkout.",
  },
  {
    label: "Free Lead Magnet",
    price: "0.00",
    compareAt: "",
    mode: "free" as const,
    summary: "Free starter download — instant access with $0.00 checkout.",
  },
] as const;

export function DigitalProductsPage() {
  const { activeStore, activeSlug } = useAuth();
  const { toast } = useToast();
  const { t, formatMoney } = useI18n();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const liveSlug = activeStore?.published?.slug || activeSlug || "";

  const [assets, setAssets] = useState<DigitalAssetRecord[]>([]);
  const [products, setProducts] = useState<CmsProductRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [composerOpen, setComposerOpen] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<DigitalAssetRecord | null>(null);
  const [editTarget, setEditTarget] = useState<EditListingTarget | null>(null);

  const [deliveryMode, setDeliveryMode] = useState<"file" | "text">("file");
  const [dragActive, setDragActive] = useState(false);
  const [pickedFileSize, setPickedFileSize] = useState<number | null>(null);
  const [listingTitle, setListingTitle] = useState("");
  const [listingSummary, setListingSummary] = useState("");
  const [coverUrl, setCoverUrl] = useState("");
  const [filename, setFilename] = useState("");
  const [contentType, setContentType] = useState("application/octet-stream");
  const [contentText, setContentText] = useState("");
  const [contentBase64, setContentBase64] = useState<string | undefined>(undefined);
  const [pricing, setPricing] = useState<DigitalPricingState>({
    mode: "create_new",
    priceDollars: "14.99",
    compareAtDollars: "",
    productId: "",
    status: "published",
  });

  const [search, setSearch] = useState("");
  const [priceFilter, setPriceFilter] = useState<"all" | "paid" | "free">("all");

  const productById = useMemo(
    () => new Map(products.map((p) => [p.product_id, p])),
    [products],
  );

  const loadAssets = useCallback(async () => {
    if (!liveSlug) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [ov, opsOv] = await Promise.all([
        getDigitalOverview(liveSlug),
        getOpsOverview(liveSlug).catch(() => null),
      ]);
      const loaded = (ov.assets ?? []).filter(
        (a) =>
          !a.isPublic &&
          a.productId !== "media" &&
          a.productId !== "site-media" &&
          !a.productId.startsWith("creator-") &&
          !a.productId.startsWith("album-") &&
          !a.productId.startsWith("music-") &&
          !a.productId.startsWith("feed-") &&
          !a.productId.startsWith("ebook-"),
      );
      setAssets(loaded);
      setProducts(opsOv?.products ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load digital assets");
    } finally {
      setLoading(false);
    }
  }, [liveSlug]);

  useEffect(() => {
    void loadAssets();
  }, [loadAssets]);

  function ingestFile(file: File) {
    setDeliveryMode("file");
    setFilename(file.name);
    setPickedFileSize(file.size);
    setContentType(file.type || "application/octet-stream");
    if (!listingTitle.trim()) {
      const cleanName = file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim();
      setListingTitle(cleanName);
    }
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === "string" ? reader.result : "";
      const idx = res.indexOf(",");
      if (idx >= 0) setContentBase64(res.slice(idx + 1));
    };
    reader.readAsDataURL(file);
  }

  function handleFilePick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) ingestFile(file);
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) ingestFile(file);
  }

  function applyPreset(preset: (typeof DIGITAL_PRESETS)[number]) {
    setPricing((prev) => ({
      ...prev,
      mode: preset.mode,
      priceDollars: preset.price,
      compareAtDollars: preset.compareAt,
      status: "published",
    }));
    if (!listingSummary.trim()) setListingSummary(preset.summary);
    toast({ kind: "info", title: `Applied "${preset.label}" template` });
  }

  async function handleUploadAsset(e: FormEvent) {
    e.preventDefault();
    if (!liveSlug) return;

    const effectiveFilename =
      filename.trim() ||
      (deliveryMode === "text"
        ? `${(listingTitle.trim() || "license-key").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.txt`
        : "");

    if (deliveryMode === "file" && !contentBase64) {
      toast({ kind: "error", title: "Choose or drop a file to upload" });
      return;
    }
    if (deliveryMode === "text" && !contentText.trim()) {
      toast({ kind: "error", title: "Enter the license key or text instructions to deliver" });
      return;
    }

    setBusy(true);
    try {
      const cleanTitle =
        listingTitle.trim() || effectiveFilename.replace(/\.[^.]+$/, "") || "Digital Download";
      const { productId: linkedProductId, isFree } = await resolveOrCreateListingProduct({
        slug: liveSlug,
        state: pricing,
        skuPrefix: "DIG",
        title: cleanTitle,
        summary: listingSummary.trim() || `Instant digital download (${effectiveFilename})`,
        category: "Digital Downloads",
        coverUrl: coverUrl.trim() || undefined,
        createFreeProduct: true,
        onProductCreated: (prod) => setProducts((prev) => [prod, ...prev]),
      });

      if (!linkedProductId) {
        toast({ kind: "error", title: "Select a product or choose For Sale / Free" });
        return;
      }

      const created = await uploadDigitalAsset(liveSlug, {
        productId: linkedProductId,
        title: cleanTitle,
        filename: effectiveFilename,
        contentType: deliveryMode === "text" ? "text/plain" : contentType,
        contentBase64: deliveryMode === "file" ? contentBase64 : undefined,
        contentText: deliveryMode === "text" ? contentText : undefined,
        isFree,
      });
      setAssets((prev) => [created, ...prev]);
      setContentBase64(undefined);
      setPickedFileSize(null);
      setListingTitle("");
      setListingSummary("");
      setCoverUrl("");
      setFilename("");
      setContentText("");
      setPricing({
        mode: "create_new",
        priceDollars: "14.99",
        compareAtDollars: "",
        productId: "",
        status: "published",
      });
      if (fileInputRef.current) fileInputRef.current.value = "";
      toast({
        kind: "success",
        title: isFree ? "Free digital download published" : "Digital download listed for sale",
        description: cleanTitle,
      });
    } catch (err) {
      toast({
        kind: "error",
        title: "Upload failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || !liveSlug) return;
    setBusy(true);
    try {
      await deleteDigitalAsset(liveSlug, deleteTarget.assetId);
      const remaining = assets.filter((a) => a.assetId !== deleteTarget.assetId);
      setAssets(remaining);
      const linkedProductId = deleteTarget.productId;
      const linkedProd = products.find((p) => p.product_id === linkedProductId);
      const stillReferenced = remaining.some((a) => a.productId === linkedProductId);
      if (
        linkedProd &&
        !stillReferenced &&
        (linkedProd.sku.toUpperCase().startsWith("DIG-") ||
          linkedProd.category === "Digital Downloads")
      ) {
        const unpublished = await unpublishProduct(liveSlug, linkedProductId).catch(() => null);
        if (unpublished) {
          setProducts((prev) =>
            prev.map((p) => (p.product_id === unpublished.product_id ? unpublished : p)),
          );
        }
      }
      setDeleteTarget(null);
      toast({ kind: "success", title: "Digital asset deleted" });
    } catch (err) {
      toast({
        kind: "error",
        title: "Delete failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  const filteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assets.filter((a) => {
      const prod = productById.get(a.productId);
      const isFree = Boolean(a.isFree) || (prod ? prod.price_cents <= 0 : false);
      if (priceFilter === "free" && !isFree) return false;
      if (priceFilter === "paid" && isFree) return false;
      if (!q) return true;
      return (
        a.filename.toLowerCase().includes(q) ||
        (a.title?.toLowerCase().includes(q) ?? false) ||
        (prod?.title.toLowerCase().includes(q) ?? false)
      );
    });
  }, [assets, productById, search, priceFilter]);

  if (!activeStore) {
    return (
      <NoStoreState description="Select or create a store to upload and sell downloadable digital files." />
    );
  }

  if (loading && assets.length === 0) {
    return (
      <div className="w-full space-y-6">
        <PageHeader
          title={t("console.ext.creator.digitalDownloads")}
          description="List downloadable files, presets, templates, or license keys for sale or for free."
        />
        <CardGridSkeleton count={4} label={t("common.loading")} />
      </div>
    );
  }

  if (error) return <ErrorState message={error} onRetry={() => void loadAssets()} />;

  return (
    <div className="w-full space-y-6">
      <PageHeader
        title={t("console.ext.creator.digitalDownloads")}
        description="Drop a file, set your price or post for free, and deliver instantly on your storefront or in chat."
        badge={<Badge tone="neutral">{assets.length} listed</Badge>}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={composerOpen ? "outline" : "primary"}
              onClick={() => setComposerOpen((v) => !v)}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {composerOpen ? "Hide New Listing" : "New Digital Item"}
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => void loadAssets()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {t("console.ext.common.refresh")}
            </Button>
            {activeStore.published?.slug && (
              <Link
                to={ROUTES.storeApps(activeStore.published.slug)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t("console.ext.common.viewOnStorefront")}
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
          </div>
        }
      />

      <DraftStoreBanner store={activeStore} />

      {composerOpen && (
        <div id="panel-digital-assets">
        <Card>
          <CardHeader
            title="Create Digital Listing"
            description="Follow the 3 quick steps below — we automatically create your storefront product, checkout, and secure download link."
            actions={
              <div className="flex flex-wrap items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                {DIGITAL_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => applyPreset(p)}
                    className="cursor-pointer rounded-full border border-border bg-card px-2.5 py-0.5 text-[11px] font-medium text-foreground hover:bg-muted"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            }
          />
          <CardBody>
            <form onSubmit={(e) => void handleUploadAsset(e)} className="space-y-6 text-xs">
              {/* Step 1: File or License Payload */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-semibold text-foreground">
                    1. Choose What Buyers Receive
                  </div>
                  <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5">
                    <button
                      type="button"
                      onClick={() => setDeliveryMode("file")}
                      className={cn(
                        "inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors",
                        deliveryMode === "file"
                          ? "bg-card text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <Upload className="h-3 w-3" aria-hidden="true" />
                      Downloadable File
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeliveryMode("text")}
                      className={cn(
                        "inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors",
                        deliveryMode === "text"
                          ? "bg-card text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <KeyRound className="h-3 w-3" aria-hidden="true" />
                      License Key / Text Note
                    </button>
                  </div>
                </div>

                {deliveryMode === "file" ? (
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragActive(true);
                    }}
                    onDragLeave={() => setDragActive(false)}
                    onDrop={handleDrop}
                    onClick={() => fileInputRef.current?.click()}
                    className={cn(
                      "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-6 text-center transition-colors",
                      dragActive
                        ? "border-primary bg-primary/10"
                        : contentBase64
                          ? "border-emerald-500/50 bg-emerald-500/5"
                          : "border-border bg-muted/20 hover:border-primary/50 hover:bg-muted/40",
                    )}
                  >
                    <input
                      ref={fileInputRef}
                      id="dig-file"
                      type="file"
                      onChange={handleFilePick}
                      className="hidden"
                    />
                    {contentBase64 ? (
                      <>
                        <CheckCircle2 className="h-6 w-6 text-emerald-600" aria-hidden="true" />
                        <div className="font-semibold text-foreground">{filename}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {pickedFileSize ? formatBytes(pickedFileSize) : "Ready"} · Click or drop
                          another file to replace
                        </div>
                      </>
                    ) : (
                      <>
                        <CloudUpload className="h-7 w-7 text-primary" aria-hidden="true" />
                        <div className="font-semibold text-foreground">
                          Drop your ZIP, PDF, preset, font, or asset file here
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          Or click to browse from your computer (up to 12 MB)
                        </div>
                      </>
                    )}
                  </div>
                ) : (
                  <Field
                    label="License Key, Download Instructions, or Private Note"
                    htmlFor="dig-text"
                    required
                  >
                    <Textarea
                      id="dig-text"
                      rows={3}
                      value={contentText}
                      onChange={(e) => setContentText(e.target.value)}
                      placeholder="Paste license key, redemption instructions, or private buyer note..."
                      required
                    />
                  </Field>
                )}
              </div>

              {/* Step 2: Storefront Details */}
              <div className="space-y-3 border-t border-border pt-4">
                <div className="font-semibold text-foreground">2. Storefront Listing Details</div>
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-3">
                    <Field
                      label={t("console.ext.common.title")}
                      htmlFor="dig-title"
                      hint="Shown on your storefront, cart, and buyer receipt"
                      required
                    >
                      <Input
                        id="dig-title"
                        value={listingTitle}
                        onChange={(e) => setListingTitle(e.target.value)}
                        placeholder="e.g. Studio Preset Pack Vol. 1"
                        required
                      />
                    </Field>
                    <Field label={t("console.ext.common.description")} htmlFor="dig-summary">
                      <Textarea
                        id="dig-summary"
                        rows={2}
                        value={listingSummary}
                        onChange={(e) => setListingSummary(e.target.value)}
                        placeholder="Tell shoppers what's included in this download..."
                      />
                    </Field>
                  </div>
                  <R2MediaPicker
                    slug={liveSlug}
                    scope="site-media"
                    isPublic
                    label="Cover Image / Product Thumbnail (optional)"
                    value={coverUrl}
                    onChange={setCoverUrl}
                    placeholder="Upload a thumbnail so your listing stands out"
                  />
                </div>

                <details className="rounded-lg border border-border/70 bg-muted/20 px-3 py-2 text-[11px]">
                  <summary className="cursor-pointer font-medium text-muted-foreground hover:text-foreground">
                    Advanced file settings (custom filename &amp; MIME type)
                  </summary>
                  <div className="mt-2.5 grid gap-3 sm:grid-cols-2">
                    <Field label="Download Filename" htmlFor="dig-filename">
                      <Input
                        id="dig-filename"
                        value={filename}
                        onChange={(e) => setFilename(e.target.value)}
                        placeholder="Auto-filled from file or title"
                      />
                    </Field>
                    <Field label="Content-Type" htmlFor="dig-ctype">
                      <Input
                        id="dig-ctype"
                        value={contentType}
                        onChange={(e) => setContentType(e.target.value)}
                      />
                    </Field>
                  </div>
                </details>
              </div>

              {/* Step 3: Pricing & Listing */}
              <div className="space-y-2 border-t border-border pt-4">
                <div className="font-semibold text-foreground">3. Pricing &amp; Visibility</div>
                <DigitalPricingCard
                  idPrefix="dig"
                  value={pricing}
                  onChange={setPricing}
                  products={products}
                  itemLabel="digital item"
                />
              </div>

              <div className="flex justify-end">
                <Button type="submit" size="sm" loading={busy}>
                  <CloudUpload className="h-3.5 w-3.5" aria-hidden="true" />
                  {pricing.mode === "free" ? "Publish Free Download" : "Publish Digital Listing"}
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>
        </div>
      )}

      {/* Listed Digital Items Catalog */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-foreground">
            Your Digital Downloads ({filteredAssets.length})
          </h2>
          {assets.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-2 start-2.5 h-3.5 w-3.5 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search downloads..."
                  className="h-8 w-48 ps-8 text-xs"
                  aria-label="Search digital downloads"
                />
              </div>
              {(["all", "paid", "free"] as const).map((f) => (
                <Button
                  key={f}
                  type="button"
                  size="sm"
                  variant={priceFilter === f ? "primary" : "outline"}
                  onClick={() => setPriceFilter(f)}
                >
                  {f === "all" ? t("common.all") : f === "paid" ? "For Sale" : t("store.checkout.free")}
                </Button>
              ))}
            </div>
          )}
        </div>

        {filteredAssets.length === 0 ? (
          <EmptyState
            headingLevel="h3"
            title={
              assets.length === 0
                ? "No digital downloads listed yet"
                : "No digital downloads match your filter"
            }
            description={
              assets.length === 0
                ? "Drop a file above, set a price or choose Free, and publish it to your storefront."
                : "Try clearing your search or switching the price filter."
            }
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredAssets.map((a) => {
              const linkedProd = productById.get(a.productId);
              const prodState = linkedProd
                ? linkedProd.publish_state || (linkedProd.active ? "published" : "draft")
                : null;
              const isFree = Boolean(a.isFree) || (linkedProd ? linkedProd.price_cents <= 0 : false);
              const discountPct = linkedProd
                ? computeDiscountPercent(linkedProd.price_cents, linkedProd.compare_at_price_cents)
                : null;
              const thumb = resolveCdnImageUrl(linkedProd?.media?.[0]?.url);
              const displayTitle = a.title || linkedProd?.title || a.filename;
              return (
                <Card key={a.assetId}>
                  <CardBody className="space-y-3 text-xs">
                    <div className="flex items-start gap-3">
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={displayTitle}
                          className="h-14 w-14 shrink-0 rounded-lg border border-border object-cover"
                        />
                      ) : (
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/40 text-primary">
                          {a.contentType.startsWith("text/") ? (
                            <FileText className="h-5 w-5" aria-hidden="true" />
                          ) : (
                            <Box className="h-5 w-5" aria-hidden="true" />
                          )}
                        </div>
                      )}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="truncate text-sm font-semibold text-foreground">
                          {displayTitle}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge tone={isFree ? "success" : "primary"}>
                            {isFree
                              ? t("store.checkout.free")
                              : linkedProd
                                ? formatMoney(linkedProd.price_cents, linkedProd.currency)
                                : "For Sale"}
                          </Badge>
                          {discountPct && <Badge tone="warning">{discountPct}% OFF</Badge>}
                          {prodState && (
                            <Badge tone={statusTone(prodState)}>
                              {formatStatusLabel(prodState)}
                            </Badge>
                          )}
                          <Badge tone="neutral">{formatBytes(a.sizeBytes)}</Badge>
                        </div>
                        <div className="truncate text-[11px] text-muted-foreground">
                          File: {a.filename}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-2.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setEditTarget({
                            kind: "digital",
                            id: a.assetId,
                            title: displayTitle,
                            skuPrefix: "DIG",
                            category: "Digital Downloads",
                            currentProductId: a.productId,
                            isFree,
                            status: prodState === "draft" ? "draft" : "published",
                            coverUrl: linkedProd?.media?.[0]?.url,
                          })
                        }
                      >
                        <DollarSign className="h-3 w-3" aria-hidden="true" />
                        Edit Price
                      </Button>
                      <Link
                        to={`${ROUTES.consoleMessages}?attach=${encodeURIComponent(`asset:${a.assetId}`)}`}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-card px-2.5 font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <MessageSquare className="h-3 w-3" aria-hidden="true" />
                        Send in Chat
                      </Link>
                      <a
                        href={buildCdnAssetUrl(liveSlug, a.productId, a.assetId)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-card px-2.5 font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {t("common.download")}
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={`Delete ${displayTitle}`}
                        onClick={() => setDeleteTarget(a)}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-destructive" aria-hidden="true" />
                      </Button>
                    </div>
                  </CardBody>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      <EditListingModal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        slug={liveSlug}
        target={editTarget}
        products={products}
        onProductCreated={(prod) => setProducts((prev) => [prod, ...prev])}
        onProductUpdated={(prod) =>
          setProducts((prev) => prev.map((p) => (p.product_id === prod.product_id ? prod : p)))
        }
        onSave={async ({ productId, isFree }) => {
          if (!editTarget) return;
          const updated = await updateDigitalAsset(liveSlug, editTarget.id, {
            productId,
            isFree,
          });
          setAssets((prev) => prev.map((x) => (x.assetId === updated.assetId ? updated : x)));
          toast({ kind: "success", title: "Digital item pricing updated" });
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.title || deleteTarget?.filename || "item"}?`}
        description="This removes the digital download from your store and unpublishes its standalone listing. Existing buyers will no longer be able to download this file."
        confirmLabel="Delete Download"
        tone="destructive"
        loading={busy}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
