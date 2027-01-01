// [LAYER: UI]
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { BookOpen, DollarSign, Eye, EyeOff, MessageSquare, Plus, Trash2, Upload } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  getOpsOverview,
  parseStorefrontConfig,
  publishStorefront,
  saveStorefrontConfig,
} from "@/api/console";
import { resolveCdnImageUrl } from "@/lib/cdn";
import {
  deleteEbook,
  getMerchantEbooks,
  publishManuscriptEbook,
  updateEbookMetadata,
  updateEbookSettings,
  uploadEbookToGalx,
  type EbookFormat,
  type EbookPublishStatus,
  type EbookRecord,
  type EbookStoreSettings,
} from "@/api/ebooks";
import { DigitalPricingCard } from "@/components/console/DigitalPricingCard";
import { EditListingModal, type EditListingTarget } from "@/components/console/EditListingModal";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";

const EbookReader = lazy(() =>
  import("@/components/EbookReader").then((m) => ({ default: m.EbookReader })),
);
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ConsoleSectionNav } from "@/components/ui/ConsoleSectionNav";
import { Field, Input, Select, Textarea } from "@/components/ui/Input";
import { PageHeader } from "@/components/ui/PageHeader";
import { R2MediaPicker } from "@/components/ui/R2MediaPicker";
import { CardGridSkeleton } from "@/components/ui/Skeleton";
import { EmptyState, ErrorState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import {
  resolveOrCreateListingProduct,
  type DigitalPricingState,
} from "@/lib/digital-listing";
import { formatCents } from "@/lib/format";
import { useAuth } from "@/lib/auth-context";
import { ROUTES } from "@/lib/routes";
import type { CmsProductRecord } from "@/types/galx";
import { DraftStoreBanner, NoStoreState } from "./NoStoreState";

const DEFAULT_SETTINGS: EbookStoreSettings = {
  enabled: false,
  showInNav: true,
  allowDownloadsDefault: true,
  defaultReaderTheme: "light",
  defaultPreviewChapters: 1,
};

export function EbooksPage() {
  const { activeStore, activeSlug, upsertStore } = useAuth();
  const { t } = useI18n();
  const { toast } = useToast();
  const { section } = useParams<{ section?: string }>();
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);

  const activeSection: "library" | "upload" | "compose" =
    section === "upload" || section === "compose" ? section : "library";

  const liveSlug = activeStore?.published?.slug || activeSlug || "";
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [settings, setSettings] = useState<EbookStoreSettings>(DEFAULT_SETTINGS);
  const [ebooks, setEbooks] = useState<EbookRecord[]>([]);
  const [products, setProducts] = useState<CmsProductRecord[]>([]);
  const [readerBook, setReaderBook] = useState<EbookRecord | null>(null);
  const [editTarget, setEditTarget] = useState<EditListingTarget | null>(null);
  const [confirmAction, setConfirmAction] = useState<
    | { kind: "delete"; book: EbookRecord }
    | { kind: "disable" }
    | null
  >(null);

  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [description, setDescription] = useState("");
  const [coverUrl, setCoverUrl] = useState("");
  const [pricing, setPricing] = useState<DigitalPricingState>({
    mode: "create_new",
    priceDollars: "12.99",
    compareAtDollars: "",
    productId: "",
    status: "published",
  });
  const [previewChapters, setPreviewChapters] = useState("1");
  const [allowDownload, setAllowDownload] = useState(true);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [composeFmt, setComposeFmt] = useState<EbookFormat>("epub");
  const [chapters, setChapters] = useState<{ title: string; body: string }[]>([
    { title: "Chapter 1: Introduction", body: "Write your opening chapter here." },
  ]);

  const load = useCallback(async () => {
    if (!liveSlug) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [ebRes, opsRes] = await Promise.all([
        getMerchantEbooks(liveSlug),
        getOpsOverview(liveSlug).catch(() => null),
      ]);
      setSettings(ebRes.settings ?? DEFAULT_SETTINGS);
      setEbooks(ebRes.ebooks ?? []);
      setProducts(opsRes?.products ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load eBooks");
    } finally {
      setLoading(false);
    }
  }, [liveSlug]);

  useEffect(() => {
    void load();
  }, [load]);

  function resetAuthoringForm() {
    setTitle("");
    setAuthor("");
    setDescription("");
    setCoverUrl("");
    setSelectedFile(null);
    if (fileRef.current) fileRef.current.value = "";
    setChapters([{ title: "Chapter 1: Introduction", body: "Write your opening chapter here." }]);
  }

  async function handleToggleEnabled(nextEnabled: boolean, nextShowInNav = settings.showInNav) {
    if (!liveSlug) return;
    setBusy(true);
    try {
      const updated = await updateEbookSettings(liveSlug, {
        enabled: nextEnabled,
        showInNav: nextShowInNav,
      });
      setSettings(updated);
      if (activeStore) {
        const cfg = parseStorefrontConfig(activeStore);
        const nextCfg = { ...cfg, ebooksEnabled: nextEnabled };
        const updatedApp = activeStore.published
          ? await publishStorefront(activeStore.app_id, {
              slug: activeStore.published.slug,
              visibility: activeStore.published.visibility,
              custom_domain: cfg.customDomain?.trim() || undefined,
              config: nextCfg,
              products,
            })
          : await saveStorefrontConfig(activeStore.app_id, nextCfg, products);
        upsertStore(updatedApp);
      }
      toast({
        kind: "success",
        title: nextEnabled ? "Storefront eBook Reader Enabled" : "eBook Module Disabled",
      });
    } catch (err) {
      toast({
        kind: "error",
        title: "Update failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleUpload(e: FormEvent) {
    e.preventDefault();
    if (!liveSlug || !selectedFile) return;
    setBusy(true);
    try {
      const cleanTitle =
        title.trim() || selectedFile.name.replace(/\.[^.]+$/, "") || "eBook Release";
      const { productId: linkedProductId, isFree } = await resolveOrCreateListingProduct({
        slug: liveSlug,
        state: pricing,
        skuPrefix: "EBK",
        title: cleanTitle,
        summary: description.trim() || `Digital eBook by ${author.trim() || "Store Author"}`,
        category: "eBooks",
        coverUrl,
        createFreeProduct: false,
        onProductCreated: (prod) => setProducts((prev) => [prod, ...prev]),
      });
      const created = await uploadEbookToGalx(liveSlug, selectedFile, {
        title: cleanTitle,
        author: author.trim() || undefined,
        description: description.trim() || undefined,
        productId: linkedProductId,
        coverUrl: coverUrl.trim() || undefined,
        isFree,
        previewChapters: Number.parseInt(previewChapters || "1", 10) || 1,
        allowDownload,
        status: pricing.status,
      });
      setEbooks((prev) => [created, ...prev]);
      resetAuthoringForm();
      navigate(ROUTES.consoleEbooks);
      toast({ kind: "success", title: "eBook Uploaded to GALX", description: created.title });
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

  async function handlePublishManuscript(e: FormEvent) {
    e.preventDefault();
    if (!liveSlug || !title.trim()) return;
    setBusy(true);
    try {
      const { productId: linkedProductId, isFree } = await resolveOrCreateListingProduct({
        slug: liveSlug,
        state: pricing,
        skuPrefix: "EBK",
        title: title.trim(),
        summary: description.trim() || `Digital ${composeFmt.toUpperCase()} eBook by ${author.trim() || "Store Author"}`,
        category: "eBooks",
        coverUrl,
        createFreeProduct: false,
        onProductCreated: (prod) => setProducts((prev) => [prod, ...prev]),
      });
      const created = await publishManuscriptEbook(liveSlug, {
        title: title.trim(),
        author: author.trim() || "Store Author",
        description: description.trim() || undefined,
        format: composeFmt,
        chapters,
        productId: linkedProductId,
        coverUrl: coverUrl.trim() || undefined,
        isFree,
        previewChapters: Number.parseInt(previewChapters || "1", 10) || 1,
        allowDownload,
        status: pricing.status,
      });
      setEbooks((prev) => [created, ...prev]);
      resetAuthoringForm();
      navigate(ROUTES.consoleEbooks);
      toast({ kind: "success", title: `Published ${composeFmt.toUpperCase()} eBook`, description: created.title });
    } catch (err) {
      toast({
        kind: "error",
        title: "Publish failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleTogglePublish(book: EbookRecord) {
    if (!liveSlug) return;
    const nextStatus: EbookPublishStatus =
      book.status === "published" ? "draft" : "published";
    try {
      const updated = await updateEbookMetadata(liveSlug, book.ebookId, { status: nextStatus });
      setEbooks((prev) => prev.map((b) => (b.ebookId === updated.ebookId ? updated : b)));
      toast({ kind: "success", title: `Status updated to ${formatStatusLabel(nextStatus)}` });
    } catch (err) {
      toast({
        kind: "error",
        title: "Failed",
        description: err instanceof Error ? err.message : "Error",
      });
    }
  }

  if (!liveSlug || !activeStore) {
    return (
      <NoStoreState description="Select or create a store to publish PDF & EPUB eBooks." />
    );
  }
  if (loading && ebooks.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader
          title={t("console.page.ebooks")}
          description={t("console.ext.creator.ebooksSubtitle")}
        />
        <CardGridSkeleton count={3} label={t("common.loading")} />
      </div>
    );
  }
  if (error) return <ErrorState message={error} onRetry={() => void load()} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("console.page.ebooks")}
        description={t("console.ext.creator.ebooksSubtitle")}
        badge={
          <Badge tone={settings.enabled ? "success" : "neutral"}>
            {settings.enabled ? t("common.enabled") : t("common.disabled")}
          </Badge>
        }
        actions={
          <Button
            type="button"
            size="sm"
            variant={settings.enabled ? "outline" : "primary"}
            loading={busy}
            onClick={() => {
              if (settings.enabled) setConfirmAction({ kind: "disable" });
              else void handleToggleEnabled(true);
            }}
          >
            {settings.enabled ? "Disable on Storefront" : "Enable on Storefront"}
          </Button>
        }
      />

      <DraftStoreBanner store={activeStore} />

      <ConsoleSectionNav
        ariaLabel="eBook studio sections"
        items={[
          {
            id: "library",
            label: `Library (${ebooks.length})`,
            to: ROUTES.consoleEbooks,
            end: true,
            icon: BookOpen,
          },
          {
            id: "upload",
            label: "Upload PDF / EPUB",
            to: ROUTES.consoleEbooksSection("upload"),
            icon: Upload,
          },
          {
            id: "compose",
            label: "Write Manuscript",
            to: ROUTES.consoleEbooksSection("compose"),
            icon: Plus,
          },
        ]}
      />

      {!settings.enabled && ebooks.length > 0 && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/40 px-4 py-3 text-xs"
        >
          <span className="text-muted-foreground">
            You have {ebooks.length} eBook(s), but the eBook Library is currently hidden from shoppers.
          </span>
          <Button size="sm" onClick={() => void handleToggleEnabled(true)}>
            Enable eBook Shelf on Storefront
          </Button>
        </div>
      )}

      {activeSection !== "library" && (
        <Card>
          <CardHeader
            title={activeSection === "upload" ? "Upload PDF or EPUB" : "Write & Publish Manuscript"}
            description={
              activeSection === "upload"
                ? "Upload an existing PDF/EPUB release to serve via GALX CDN with optional storefront gating."
                : "Author structured chapters directly in your browser and publish EPUB 3 or printable PDF."
            }
          />
          <CardBody className="space-y-4">
            <form
              onSubmit={activeSection === "upload" ? handleUpload : handlePublishManuscript}
              className="space-y-4 text-xs"
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t("console.ext.common.title")} htmlFor="ebk-title" required={activeSection === "compose"}>
                  <Input
                    id="ebk-title"
                    required={activeSection === "compose"}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Design Systems Handbook"
                  />
                </Field>
                <Field label="Author" htmlFor="ebk-author">
                  <Input
                    id="ebk-author"
                    value={author}
                    onChange={(e) => setAuthor(e.target.value)}
                    placeholder="Jane Author"
                  />
                </Field>
              </div>

            <DigitalPricingCard
              idPrefix="ebk"
              value={pricing}
              onChange={setPricing}
              products={products}
              itemLabel="eBook"
            />

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Free Sample Chapters (EPUB)" htmlFor="ebk-prev">
                <Input
                  id="ebk-prev"
                  type="number"
                  min={0}
                  max={25}
                  value={previewChapters}
                  onChange={(e) => setPreviewChapters(e.target.value)}
                />
              </Field>
              <div className="flex items-end pb-2">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowDownload}
                    onChange={(e) => setAllowDownload(e.target.checked)}
                  />
                  <span>Allow entitled readers to download original file</span>
                </label>
              </div>
            </div>

            <Field label={t("console.ext.common.description")} htmlFor="ebk-desc">
              <Textarea
                id="ebk-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Synopsis displayed in the storefront eBook shelf..."
              />
            </Field>

            <R2MediaPicker
              slug={liveSlug}
              scope="media"
              label="Cover Image (GALX)"
              value={coverUrl}
              onChange={setCoverUrl}
            />

              {activeSection === "upload" ? (
              <div className="rounded-lg border border-dashed border-border p-4 space-y-2">
                <label className="block font-medium" htmlFor="ebk-file">
                  Select PDF or EPUB file (up to 24 MiB)
                </label>
                <input
                  ref={fileRef}
                  id="ebk-file"
                  type="file"
                  accept=".pdf,.epub,application/pdf,application/epub+zip"
                  required
                  onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                  className="block w-full text-xs"
                />
              </div>
              ) : (
              <div className="space-y-3 rounded-lg border border-border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Field label="Output Format" htmlFor="ebk-fmt">
                    <Select
                      id="ebk-fmt"
                      value={composeFmt}
                      onChange={(e) => setComposeFmt(e.target.value as EbookFormat)}
                    >
                      <option value="epub">EPUB 3 (Interactive Reader Chapters)</option>
                      <option value="pdf">PDF 1.4 (Paginated Printable Edition)</option>
                    </Select>
                  </Field>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setChapters((prev) => [
                        ...prev,
                        { title: `Chapter ${prev.length + 1}`, body: "" },
                      ])
                    }
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add Chapter
                  </Button>
                </div>

                {chapters.map((ch, idx) => (
                  <div key={idx} className="space-y-2 rounded-lg bg-muted/30 p-3">
                    <div className="flex items-center gap-2">
                      <Input
                        aria-label={`Chapter ${idx + 1} title`}
                        value={ch.title}
                        required
                        onChange={(e) =>
                          setChapters((prev) =>
                            prev.map((c, i) => (i === idx ? { ...c, title: e.target.value } : c)),
                          )
                        }
                        placeholder={`Chapter ${idx + 1} title`}
                      />
                      {chapters.length > 1 && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label={`Remove chapter ${idx + 1}`}
                          onClick={() =>
                            setChapters((prev) => prev.filter((_, i) => i !== idx))
                          }
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </Button>
                      )}
                    </div>
                    <Textarea
                      aria-label={`Chapter ${idx + 1} content`}
                      rows={4}
                      required
                      value={ch.body}
                      onChange={(e) =>
                        setChapters((prev) =>
                          prev.map((c, i) => (i === idx ? { ...c, body: e.target.value } : c)),
                        )
                      }
                      placeholder="Write chapter paragraphs..."
                    />
                  </div>
                ))}
              </div>
            )}

              <Button type="submit" size="sm" loading={busy}>
                {activeSection === "upload"
                  ? "Upload eBook to GALX"
                  : `Publish ${composeFmt.toUpperCase()} to GALX`}
              </Button>
            </form>
          </CardBody>
        </Card>
      )}

      {activeSection === "library" && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Published &amp; Draft eBooks ({ebooks.length})</h2>
            <div className="flex items-center gap-2">
              <Link
                to={ROUTES.consoleEbooksSection("upload")}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                Upload PDF / EPUB
              </Link>
              <Link
                to={ROUTES.consoleEbooksSection("compose")}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Write Manuscript
              </Link>
            </div>
          </div>
          {ebooks.length === 0 ? (
            <EmptyState
              headingLevel="h3"
              title="No eBooks yet"
              description="Upload a PDF/EPUB release or write a structured chapter manuscript to get started."
              action={
                <Link
                  to={ROUTES.consoleEbooksSection("upload")}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary/90"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  Upload First eBook
                </Link>
              }
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {ebooks.map((book) => {
                const linkedProd = book.productId
                  ? products.find((p) => p.product_id === book.productId)
                  : undefined;
                return (
                <Card key={book.ebookId}>
                <CardBody className="flex gap-3.5 text-xs">
                  {book.coverUrl ? (
                    <img
                      src={resolveCdnImageUrl(book.coverUrl)}
                      alt={book.title}
                      className="h-24 w-16 shrink-0 rounded-md border border-border object-cover"
                    />
                  ) : (
                    <div className="flex h-24 w-16 shrink-0 items-center justify-center rounded-md border border-border bg-muted/40">
                      <BookOpen className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-sm text-foreground">{book.title}</span>
                      <Badge tone="primary">{book.format.toUpperCase()}</Badge>
                      <Badge tone={statusTone(book.status)}>
                        {formatStatusLabel(book.status)}
                      </Badge>
                      <Badge tone={book.isFree ? "success" : "warning"}>
                        {book.isFree
                          ? "Free"
                          : linkedProd
                            ? formatCents(linkedProd.price_cents, linkedProd.currency)
                            : "Paid"}
                      </Badge>
                    </div>
                    <div className="text-muted-foreground">
                      By {book.author} · {book.pageCount}p
                      {book.chapters.length > 0 ? ` · ${book.chapters.length} ch` : ""}
                      {linkedProd ? ` · ${linkedProd.title}` : ""}
                    </div>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setReaderBook(book)}
                      >
                        <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                        Read Preview
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setEditTarget({
                            kind: "ebook",
                            id: book.ebookId,
                            title: book.title,
                            skuPrefix: "EBK",
                            category: "eBooks",
                            currentProductId: book.productId,
                            isFree: book.isFree,
                            status: book.status === "draft" ? "draft" : "published",
                            coverUrl: book.coverUrl,
                          })
                        }
                      >
                        <DollarSign className="h-3.5 w-3.5" aria-hidden="true" />
                        Edit Price
                      </Button>
                      <Link
                        to={`${ROUTES.consoleMessages}?attach=${encodeURIComponent(`ebook:${book.ebookId}`)}`}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-foreground hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                        Send in Chat
                      </Link>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => void handleTogglePublish(book)}
                      >
                        {book.status === "published" ? (
                          <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {book.status === "published" ? "Unpublish" : "Publish"}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={`Delete eBook ${book.title}`}
                        onClick={() => setConfirmAction({ kind: "delete", book })}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-destructive" aria-hidden="true" />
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
      )}

      {readerBook && (
        <Suspense fallback={null}>
          <EbookReader
            open
            isMerchant
            onClose={() => setReaderBook(null)}
            slug={liveSlug}
            ebook={readerBook}
          />
        </Suspense>
      )}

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
        onSave={async ({ productId, isFree, status }) => {
          if (!editTarget) return;
          const updated = await updateEbookMetadata(liveSlug, editTarget.id, {
            productId: isFree ? "" : productId ?? "",
            isFree,
            status,
          });
          setEbooks((prev) => prev.map((b) => (b.ebookId === updated.ebookId ? updated : b)));
          toast({ kind: "success", title: "eBook pricing updated" });
        }}
      />

      <ConfirmDialog
        open={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        tone={confirmAction?.kind === "delete" ? "destructive" : "warning"}
        title={
          confirmAction?.kind === "disable"
            ? "Disable Storefront eBook Library?"
            : `Delete eBook "${confirmAction?.book.title ?? ""}"?`
        }
        description={
          confirmAction?.kind === "disable"
            ? "Hides the eBooks link and library shelf from shoppers until re-enabled."
            : "This permanently removes the eBook file and reader chapters."
        }
        confirmLabel={confirmAction?.kind === "disable" ? "Disable" : "Delete eBook"}
        onConfirm={async () => {
          if (!confirmAction) return;
          const act = confirmAction;
          setConfirmAction(null);
          if (act.kind === "disable") {
            await handleToggleEnabled(false);
            return;
          }
          try {
            await deleteEbook(liveSlug, act.book.ebookId);
            setEbooks((prev) => prev.filter((b) => b.ebookId !== act.book.ebookId));
            toast({ kind: "success", title: `Removed "${act.book.title}"` });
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
