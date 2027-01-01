// [LAYER: UI]
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  adjustInventory,
  configureProductVariants,
  createProduct,
  getOpsOverview,
  peekOpsOverview,
  parseStorefrontConfig,
  publishProduct,
  unpublishProduct,
  updateProductDraft,
} from "@/api/console";
import {
  screenAndOptimizeListing,
  type ListingModerationScreenResult,
} from "@/api/listing-moderation";
import { Button } from "@/components/ui/Button";
import { ContextualSaveBar } from "@/components/ui/ContextualSaveBar";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { ErrorState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import { useConsoleMetrics } from "@/lib/console-metrics-context";
import { findEbayCategory } from "@/lib/ebay-taxonomy";
import {
  generateSkuFromTitle,
  loadStoreMarketplaceMeta,
  saveProductMarketplaceMeta,
} from "@/lib/marketplace-metadata";
import {
  computeEditorReadiness,
  computeProfitAndDiscount,
  deriveEffectiveSummary,
  isProductPublished,
} from "@/lib/product-editor-helpers";
import {
  validateAndBuildVariantPayloads,
  variantsToDraftRows,
  type VariantDraftRow,
} from "@/lib/product-variants";
import { ROUTES } from "@/lib/routes";
import type {
  CmsProductRecord,
  CmsSupplierRecord,
  InventoryLevelRecord,
  ProductAttributeRecord,
  ProductMediaRecord,
} from "@/types/galx";
import { ConsoleMobileSaveBar } from "./ConsoleMobileSaveBar";
import { NoStoreState } from "./NoStoreState";
import { ProductEditorCommerceCards } from "./ProductEditorCommerceCards";
import { ProductEditorHeaderBar } from "./ProductEditorHeaderBar";
import { ProductEditorSeoCard } from "./ProductEditorSeoCard";
import { ProductEditorSidebar } from "./ProductEditorSidebar";
import { ProductEditorTitleCard } from "./ProductEditorTitleCard";
import { ProductEditorVariantsCard } from "./ProductEditorVariantsCard";
import { ProductItemSpecificsCard } from "./ProductItemSpecificsCard";
import { ProductPhotoDropzone } from "./ProductPhotoDropzone";

export function ProductEditorPage() {
  const { productId } = useParams<{ productId?: string }>();
  const [searchParams] = useSearchParams();
  const isEditMode = Boolean(productId);
  const navigate = useNavigate();
  const { activeStore, activeSlug } = useAuth();
  const { t } = useI18n();
  const { refreshMetrics } = useConsoleMetrics();
  const { toast } = useToast();

  const prefillCategory = searchParams.get("category")?.trim() || "";
  const prefillSupplier = searchParams.get("supplier")?.trim() || "";

  const [loading, setLoading] = useState(() => Boolean(productId));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [existingProduct, setExistingProduct] = useState<CmsProductRecord | null>(null);
  const [suppliers, setSuppliers] = useState<CmsSupplierRecord[]>(
    () => (activeSlug ? peekOpsOverview(activeSlug)?.suppliers : undefined) ?? [],
  );
  const [allStoreTags, setAllStoreTags] = useState<string[]>(() => {
    const prods = activeSlug ? peekOpsOverview(activeSlug)?.products : undefined;
    if (!prods) return [];
    return Array.from(
      new Set(prods.flatMap((p) => p.tags ?? []).map((t) => t.toLowerCase())),
    ).sort();
  });
  const [currentStock, setCurrentStock] = useState<InventoryLevelRecord | null>(null);

  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [description, setDescription] = useState("");
  const [showCustomSummary, setShowCustomSummary] = useState(false);
  const [sku, setSku] = useState("");
  const [category, setCategory] = useState(() => prefillCategory || "General");
  const [tags, setTags] = useState<string[]>([]);
  const [priceDollars, setPriceDollars] = useState("29.00");
  const [compareAtDollars, setCompareAtDollars] = useState("");
  const [costDollars, setCostDollars] = useState("");
  const [initialStock, setInitialStock] = useState("10");
  const [supplierId, setSupplierId] = useState(() => prefillSupplier || "");

  const [condition, setCondition] = useState("New");
  const [tcgProductLine, setTcgProductLine] = useState("");
  const [setName, setSetName] = useState("");
  const [cardNumber, setCardNumber] = useState("");
  const [rarity, setRarity] = useState("");
  const [media, setMedia] = useState<ProductMediaRecord[]>([]);
  const [variants, setVariants] = useState<VariantDraftRow[]>([]);
  const [loadedVariantsKey, setLoadedVariantsKey] = useState("[]");
  const [publishOnCreate, setPublishOnCreate] = useState(true);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [loadedSnapshot, setLoadedSnapshot] = useState("");

  const [stockModalOpen, setStockModalOpen] = useState(false);
  const [stockDelta, setStockDelta] = useState("5");
  const [stockReason, setStockReason] = useState("Manual restock");
  const [stockError, setStockError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [versionConflict, setVersionConflict] = useState(false);
  const [seoTitle, setSeoTitle] = useState("");
  const [r18Disclosed, setR18Disclosed] = useState(false);
  const [screenBusy, setScreenBusy] = useState(false);
  const [screenResult, setScreenResult] = useState<ListingModerationScreenResult | null>(null);

  const load = useCallback(async () => {
    if (!activeSlug) return;
    if (productId) {
      setLoading(true);
    }
    setError(null);
    try {
      const overview = await getOpsOverview(activeSlug);
      const products = overview.products ?? [];
      setSuppliers(overview.suppliers ?? []);
      setAllStoreTags(
        Array.from(
          new Set(products.flatMap((p) => p.tags ?? []).map((t) => t.toLowerCase())),
        ).sort(),
      );

      if (productId) {
        const found = products.find((p) => p.product_id === productId);
        if (!found) {
          setError("Product not found in this store.");
          setLoading(false);
          return;
        }
        const nextTitle = found.title;
        const nextSummary = found.summary;
        const nextDesc = found.description || found.summary || "";
        const nextCat = found.category || "General";
        const nextTags = found.tags ?? [];
        const nextPrice = (found.price_cents / 100).toFixed(2);
        const nextCompare = found.compare_at_price_cents
          ? (found.compare_at_price_cents / 100).toFixed(2)
          : "";
        const nextMedia = found.media ?? [];
        const nextVariants = variantsToDraftRows(found.variants);
        const nextVariantsJson = JSON.stringify(nextVariants);
        const nextSeoTitle = (found as CmsProductRecord & { seo_title?: string }).seo_title ?? "";
        const attrMap = new Map(
          (found.attributes ?? []).map((a) => [a.code.toLowerCase(), a.value]),
        );
        const savedMeta = loadStoreMarketplaceMeta(activeSlug)[found.product_id];
        const attrCostCentsRaw = attrMap.get("cost_cents");
        const attrCostCents = attrCostCentsRaw ? Number.parseInt(attrCostCentsRaw, 10) : NaN;
        const nextCostDollars =
          Number.isFinite(attrCostCents) && attrCostCents >= 0
            ? (attrCostCents / 100).toFixed(2)
            : savedMeta?.costDollars ?? "";
        const nextCondition = attrMap.get("condition") || savedMeta?.condition || "New";
        const nextTcgLine =
          attrMap.get("tcgplayer_product_line") || savedMeta?.tcgplayerProductLine || "";
        const nextSetName = attrMap.get("set_name") || savedMeta?.setName || "";
        const nextCardNumber = attrMap.get("card_number") || savedMeta?.cardNumber || "";
        const nextRarity = attrMap.get("rarity") || savedMeta?.rarity || "";

        setExistingProduct(found);
        setTitle(nextTitle);
        setSummary(nextSummary);
        setDescription(nextDesc);
        setSku(found.sku);
        setCategory(nextCat);
        setTags(nextTags);
        setPriceDollars(nextPrice);
        setCompareAtDollars(nextCompare);
        setCostDollars(nextCostDollars);
        setCondition(nextCondition);
        setTcgProductLine(nextTcgLine);
        setSetName(nextSetName);
        setCardNumber(nextCardNumber);
        setRarity(nextRarity);
        setSupplierId(found.supplier_id ?? "");
        setMedia(nextMedia);
        setVariants(nextVariants);
        setLoadedVariantsKey(nextVariantsJson);
        setSeoTitle(nextSeoTitle);
        setLoadedSnapshot(
          JSON.stringify({
            title: nextTitle,
            summary: nextSummary,
            description: nextDesc,
            category: nextCat,
            tags: nextTags,
            priceDollars: nextPrice,
            compareAtDollars: nextCompare,
            costDollars: nextCostDollars,
            condition: nextCondition,
            seoTitle: nextSeoTitle,
            media: nextMedia,
            variants: nextVariants,
          }),
        );

        const inv =
          (overview.inventory ?? []).find((i) => i.product_id === found.product_id) ?? null;
        setCurrentStock(inv);
      }
    } catch (err) {
      if (productId) {
        setError(err instanceof Error ? err.message : "Failed to load product editor");
      }
    } finally {
      setLoading(false);
    }
  }, [activeSlug, productId]);

  useEffect(() => {
    void load();
  }, [load]);

  const editDirty = useMemo(() => {
    if (!isEditMode || !loadedSnapshot) return false;
    return (
      JSON.stringify({
        title,
        summary,
        description,
        category,
        tags,
        priceDollars,
        compareAtDollars,
        costDollars,
        condition,
        seoTitle,
        media,
        variants,
      }) !== loadedSnapshot
    );
  }, [
    isEditMode,
    loadedSnapshot,
    title,
    summary,
    description,
    category,
    tags,
    priceDollars,
    compareAtDollars,
    costDollars,
    condition,
    seoTitle,
    media,
    variants,
  ]);

  const hasUnsavedChanges = useMemo(
    () =>
      isEditMode
        ? editDirty
        : Boolean(title.trim()) || Boolean(description.trim()) || media.length > 0,
    [isEditMode, editDirty, title, description, media.length],
  );

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    function onBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [hasUnsavedChanges]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        const form = document.getElementById("product-editor-form") as HTMLFormElement | null;
        form?.requestSubmit();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const storeCurrency = useMemo(
    () => existingProduct?.currency || parseStorefrontConfig(activeStore ?? null).currency || "USD",
    [existingProduct, activeStore],
  );

  const { priceCents, compareAtCents, costCents, profitStats, discountPct } = useMemo(
    () => computeProfitAndDiscount(priceDollars, compareAtDollars, costDollars),
    [priceDollars, compareAtDollars, costDollars],
  );

  const effectiveSummary = useMemo(
    () => deriveEffectiveSummary(summary, description, title),
    [summary, description, title],
  );

  const { checks: readinessChecks, score: readinessScore } = useMemo(
    () =>
      computeEditorReadiness({
        title,
        description,
        effectiveSummary,
        mediaCount: media.length,
        priceCents,
        category,
        tagsCount: tags.length,
        sku,
      }),
    [title, description, effectiveSummary, media.length, priceCents, category, tags.length, sku],
  );

  function discardEditChanges() {
    if (!loadedSnapshot) return;
    try {
      const snap = JSON.parse(loadedSnapshot) as {
        title: string;
        summary: string;
        description: string;
        category: string;
        tags: string[];
        priceDollars: string;
        compareAtDollars: string;
        costDollars?: string;
        condition?: string;
        seoTitle?: string;
        media: ProductMediaRecord[];
        variants?: VariantDraftRow[];
      };
      setTitle(snap.title);
      setSummary(snap.summary);
      setDescription(snap.description);
      setCategory(snap.category);
      setTags(snap.tags);
      setPriceDollars(snap.priceDollars);
      setCompareAtDollars(snap.compareAtDollars);
      if (snap.costDollars !== undefined) setCostDollars(snap.costDollars);
      if (snap.condition !== undefined) setCondition(snap.condition);
      if (snap.seoTitle !== undefined) setSeoTitle(snap.seoTitle);
      setMedia(snap.media);
      if (Array.isArray(snap.variants)) setVariants(snap.variants);
    } catch {
      // ignore parse fallback
    }
  }

  async function handleJevScreenAndOptimize() {
    if (!activeSlug || !title.trim()) {
      toast({ kind: "info", title: "Enter a product title first" });
      return;
    }
    setScreenBusy(true);
    try {
      const imageDataUrls = media
        .map((m) => m.url.trim())
        .filter((u) => u.startsWith("data:image/"))
        .slice(0, 2);
      const imageHashes = media
        .map((m) => m.url.trim())
        .filter((u) => Boolean(u) && !u.startsWith("data:image/"))
        .slice(0, 8);
      const res = await screenAndOptimizeListing(activeSlug, {
        title: title.trim(),
        description: description.trim() || summary.trim(),
        category: category.trim() || undefined,
        tags,
        priceCents: priceCents > 0 ? priceCents : undefined,
        imageDataUrls,
        imageHashes,
        includeEnrichment: true,
        r18Disclosed,
      });
      setScreenResult(res);
      toast({
        kind: res.decision === "reject" ? "error" : res.decision === "review" ? "info" : "success",
        title:
          res.decision === "reject"
            ? `Policy Block: ${res.policyTitle ?? "Prohibited Item"}`
            : res.decision === "review"
              ? "Flagged for Compliance Review"
              : "Pre-Screen Passed · SEO & Pricing Ready",
        description: res.enrichment
          ? `Quality ${res.enrichment.listingQualityScore}/100 via ${res.enrichment.source}`
          : res.reasons[0],
      });
    } catch (err) {
      toast({
        kind: "error",
        title: "Pre-Screen failed",
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setScreenBusy(false);
    }
  }

  function applyJevEnrichment() {
    const enr = screenResult?.enrichment;
    if (!enr) return;
    if (enr.seoTitle) setSeoTitle(enr.seoTitle);
    if (!summary.trim() && enr.seoDescription) {
      setSummary(enr.seoDescription);
      setShowCustomSummary(true);
    }
    if ((category === "General" || !category.trim()) && enr.suggestedCategory) {
      setCategory(enr.suggestedCategory);
    }
    if (enr.suggestedTags.length > 0) {
      setTags((prev) => Array.from(new Set([...prev, ...enr.suggestedTags])).slice(0, 8));
    }
    if ((!priceDollars || Number(priceDollars) <= 0) && enr.suggestedPriceCents) {
      setPriceDollars((enr.suggestedPriceCents / 100).toFixed(2));
    }
    if (!compareAtDollars.trim() && enr.suggestedCompareAtPriceCents) {
      setCompareAtDollars((enr.suggestedCompareAtPriceCents / 100).toFixed(2));
    }
    toast({ kind: "success", title: "Applied Clairic SEO, tags & pricing" });
  }

  function validateForm(): boolean {
    const errors: Record<string, string> = {};
    if (!title.trim()) errors.title = "Product title is required.";
    if (!description.trim() && !summary.trim()) {
      errors.description = "Product description is required.";
    }
    if (priceCents <= 0) errors.price = "Enter a valid price greater than $0.00.";
    const effectiveBaseSku = sku.trim() || generateSkuFromTitle(title);
    const { error: variantErr } = validateAndBuildVariantPayloads(variants, effectiveBaseSku);
    if (variantErr) errors.variants = variantErr;
    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function saveEditor(overridePublish?: boolean) {
    if (!activeSlug || !validateForm()) return;

    const finalSku = sku.trim() || generateSkuFromTitle(title);
    const { payloads: variantPayloads, error: variantValidationErr } =
      validateAndBuildVariantPayloads(variants, finalSku);
    if (variantValidationErr) {
      setFormErrors((prev) => ({ ...prev, variants: variantValidationErr }));
      return;
    }
    const matchedEbay = findEbayCategory(category);
    const metaPayload = {
      condition,
      costDollars: costDollars.trim() || undefined,
      ebayCategoryId: matchedEbay?.id,
      tcgplayerProductLine: tcgProductLine.trim() || undefined,
      setName: setName.trim() || undefined,
      cardNumber: cardNumber.trim() || undefined,
      rarity: rarity.trim() || undefined,
    };

    const managedCodes = new Set([
      "condition",
      "cost_cents",
      "tcgplayer_product_line",
      "set_name",
      "card_number",
      "rarity",
    ]);
    const preservedAttributes: ProductAttributeRecord[] = (
      existingProduct?.attributes ?? []
    ).filter((a) => !managedCodes.has(a.code.toLowerCase()));
    const nextAttributes: ProductAttributeRecord[] = [...preservedAttributes];
    if (condition.trim()) {
      nextAttributes.push({ code: "condition", value: condition.trim() });
    }
    if (costCents !== null && costCents >= 0) {
      nextAttributes.push({ code: "cost_cents", value: String(costCents) });
    }
    if (tcgProductLine.trim()) {
      nextAttributes.push({ code: "tcgplayer_product_line", value: tcgProductLine.trim() });
    }
    if (setName.trim()) {
      nextAttributes.push({ code: "set_name", value: setName.trim() });
    }
    if (cardNumber.trim()) {
      nextAttributes.push({ code: "card_number", value: cardNumber.trim() });
    }
    if (rarity.trim()) {
      nextAttributes.push({ code: "rarity", value: rarity.trim() });
    }

    setBusy(true);
    setSubmitError(null);
    setVersionConflict(false);
    try {
      if (isEditMode && existingProduct) {
        const wasPublished = isProductPublished(existingProduct);
        const shouldPublishEdited = overridePublish !== undefined ? overridePublish : wasPublished;
        const updated = await updateProductDraft(activeSlug, {
          product_id: existingProduct.product_id,
          expected_version: existingProduct.version ?? 1,
          title: title.trim(),
          summary: effectiveSummary,
          description: description.trim() || effectiveSummary,
          category: category.trim() || "General",
          tags,
          price_cents: priceCents,
          compare_at_price_cents: compareAtCents,
          media,
          attributes: nextAttributes,
          ...(seoTitle.trim() ? { seo_title: seoTitle.trim() } : {}),
        });
        if (JSON.stringify(variants) !== loadedVariantsKey) {
          await configureProductVariants(activeSlug, existingProduct.product_id, {
            expected_version: updated.version ?? (existingProduct.version ?? 1) + 1,
            variants: variantPayloads,
          });
        }
        if (shouldPublishEdited) {
          await publishProduct(activeSlug, existingProduct.product_id);
        }
        saveProductMarketplaceMeta(activeSlug, existingProduct.product_id, metaPayload);
        toast({
          title: shouldPublishEdited
            ? "Product changes saved & published"
            : "Product changes saved",
          kind: "success",
        });
        void refreshMetrics(true);
        navigate(ROUTES.consoleProducts);
      } else {
        const shouldPublish = overridePublish ?? publishOnCreate;
        const created = await createProduct(activeSlug, {
          sku: finalSku,
          title: title.trim(),
          summary: effectiveSummary,
          description: description.trim() || undefined,
          seo_title: seoTitle.trim() || undefined,
          category: category.trim() || "General",
          tags,
          price_cents: priceCents,
          compare_at_price_cents: compareAtCents ?? undefined,
          currency: storeCurrency,
          supplier_id: supplierId || null,
          initial_stock: Number(initialStock) || 0,
          status: shouldPublish ? "active" : "draft",
          publish_state: shouldPublish ? "published" : "draft",
          media,
          attributes: nextAttributes,
          ...(variantPayloads.length > 0 ? { variants: variantPayloads } : {}),
        });
        saveProductMarketplaceMeta(activeSlug, created.product_id, metaPayload);
        if (shouldPublish && !isProductPublished(created)) {
          await publishProduct(activeSlug, created.product_id);
        }
        toast({
          title: shouldPublish ? "Product created & published" : "Product saved as draft",
          kind: "success",
        });
        void refreshMetrics(true);
        navigate(ROUTES.consoleProducts);
      }
    } catch (err) {
      const rawMsg =
        err instanceof Error
          ? err.message
          : isEditMode
            ? "Failed to update product."
            : "Failed to create product.";
      const isVersionConflict = /stale product version|version conflict/i.test(rawMsg);
      const msg = isVersionConflict
        ? "This product was updated in another tab or session. Reload the latest version before saving to avoid overwriting recent changes."
        : rawMsg.replace(/^(?:bad request|conflict|forbidden):\s*/i, "").trim();
      setVersionConflict(isVersionConflict);
      setSubmitError(msg);
      if (/sku/i.test(rawMsg)) {
        setFormErrors((prev) => ({ ...prev, sku: msg }));
      }
      toast({
        title: isVersionConflict
          ? "Newer product version available"
          : isEditMode
            ? "Failed to update product"
            : "Failed to create product",
        description: msg,
        kind: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleTogglePublish() {
    if (!activeSlug || !existingProduct) return;
    const isPub = isProductPublished(existingProduct);
    setBusy(true);
    try {
      if (isPub) {
        await unpublishProduct(activeSlug, existingProduct.product_id);
        toast({ title: "Product unpublished", kind: "success" });
      } else {
        await publishProduct(activeSlug, existingProduct.product_id);
        toast({ title: "Product published to storefront", kind: "success" });
      }
      await load();
      void refreshMetrics(true);
    } catch (err) {
      toast({
        title: "Status update failed",
        description: err instanceof Error ? err.message : undefined,
        kind: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleInlineStockAdjust() {
    if (!activeSlug || !existingProduct) return;
    const delta = Number.parseInt(stockDelta || "0", 10);
    if (!Number.isFinite(delta) || delta === 0) {
      setStockError("Enter a non-zero quantity change (e.g. 5 or -2).");
      return;
    }
    setStockError(null);
    setBusy(true);
    try {
      await adjustInventory(activeSlug, {
        product_id: existingProduct.product_id,
        delta,
        reason: stockReason.trim() || "Manual adjustment",
      });
      toast({ kind: "success", title: "Inventory adjusted" });
      setStockModalOpen(false);
      await load();
      void refreshMetrics(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to adjust inventory.";
      setStockError(msg);
      toast({
        kind: "error",
        title: "Adjustment failed",
        description: msg,
      });
    } finally {
      setBusy(false);
    }
  }

  if (!activeStore) return <NoStoreState />;
  if (loading) return <TableSkeleton rows={6} columns={2} />;
  if (error) return <ErrorState message={error} onRetry={() => void load()} />;

  const isPublished = existingProduct ? isProductPublished(existingProduct) : false;
  const liveSlug = activeStore.published?.slug;
  const coverImage = media[0]?.url || "";

  return (
    <>
      <form
        id="product-editor-form"
        onSubmit={(e) => {
          e.preventDefault();
          void saveEditor();
        }}
        noValidate
        className="space-y-6 pb-24 lg:pb-0"
      >
        <ProductEditorHeaderBar
          isEditMode={isEditMode}
          isPublished={isPublished}
          title={title}
          existingProduct={existingProduct}
          liveSlug={liveSlug}
          readinessScore={readinessScore}
          busy={busy}
          onDiscard={() => navigate(ROUTES.consoleProducts)}
          onTogglePublish={() => void handleTogglePublish()}
          onSaveDraft={() => void saveEditor(false)}
          onCreateAndPublish={() => void saveEditor(true)}
        />

        {submitError && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs font-medium text-destructive"
          >
            <span className="min-w-0 flex-1">{submitError}</span>
            <div className="flex shrink-0 items-center gap-2">
              {versionConflict && isEditMode && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setSubmitError(null);
                    setVersionConflict(false);
                    void load();
                  }}
                >
                  Reload latest
                </Button>
              )}
              <button
                type="button"
                onClick={() => {
                  setSubmitError(null);
                  setVersionConflict(false);
                }}
                className="shrink-0 underline cursor-pointer"
              >
                {t("common.close")}
              </button>
            </div>
          </div>
        )}

        {isEditMode && (
          <div className="hidden lg:block">
            <ContextualSaveBar
              dirty={editDirty}
              saving={busy}
              onSave={() => void saveEditor()}
              onDiscard={discardEditChanges}
              message="You have unsaved product edits."
              saveLabel={t("console.ext.common.saveChanges")}
            />
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
          <div className="space-y-6 xl:col-span-2">
            <ProductPhotoDropzone
              slug={activeSlug}
              productTitle={title}
              media={media}
              onChange={setMedia}
            />

            <ProductEditorTitleCard
              title={title}
              onTitleChange={(val) => {
                setTitle(val);
                if (formErrors.title && val.trim()) {
                  setFormErrors((prev) => {
                    const { title: _ignored, ...rest } = prev;
                    return rest;
                  });
                }
              }}
              description={description}
              onDescriptionChange={(val) => {
                setDescription(val);
                if (formErrors.description && (val.trim() || summary.trim())) {
                  setFormErrors((prev) => {
                    const { description: _ignored, ...rest } = prev;
                    return rest;
                  });
                }
              }}
              summary={summary}
              onSummaryChange={(val) => {
                setSummary(val);
                if (formErrors.description && (val.trim() || description.trim())) {
                  setFormErrors((prev) => {
                    const { description: _ignored, ...rest } = prev;
                    return rest;
                  });
                }
              }}
              showCustomSummary={showCustomSummary}
              onToggleCustomSummary={() => setShowCustomSummary((v) => !v)}
              titleError={formErrors.title}
              descriptionError={formErrors.description}
            />

            <ProductEditorCommerceCards
              isEditMode={isEditMode}
              currency={storeCurrency}
              title={title}
              priceDollars={priceDollars}
              onPriceDollarsChange={(val) => {
                setPriceDollars(val);
                const parsed = Number(val);
                if (formErrors.price && Number.isFinite(parsed) && parsed > 0) {
                  setFormErrors((prev) => {
                    const { price: _ignored, ...rest } = prev;
                    return rest;
                  });
                }
              }}
              compareAtDollars={compareAtDollars}
              onCompareAtDollarsChange={setCompareAtDollars}
              costDollars={costDollars}
              onCostDollarsChange={setCostDollars}
              discountPct={discountPct}
              profitStats={profitStats}
              sku={sku}
              onSkuChange={(val) => {
                setSku(val);
                if (formErrors.sku) {
                  setFormErrors((prev) => {
                    const { sku: _ignored, ...rest } = prev;
                    return rest;
                  });
                }
                if (submitError) setSubmitError(null);
              }}
              initialStock={initialStock}
              onInitialStockChange={setInitialStock}
              currentStock={currentStock}
              supplierId={supplierId}
              onSupplierIdChange={setSupplierId}
              suppliers={suppliers}
              formErrors={formErrors}
              existingSku={existingProduct?.sku}
              stockModalOpen={stockModalOpen}
              onOpenStockModal={() => {
                setStockDelta("5");
                setStockReason("Manual restock");
                setStockError(null);
                setStockModalOpen(true);
              }}
              onCloseStockModal={() => {
                setStockError(null);
                setStockModalOpen(false);
              }}
              stockDelta={stockDelta}
              onStockDeltaChange={(val) => {
                setStockDelta(val);
                if (stockError) setStockError(null);
              }}
              stockReason={stockReason}
              onStockReasonChange={setStockReason}
              stockError={stockError}
              busy={busy}
              onSubmitStockAdjust={(e) => {
                e.preventDefault();
                void handleInlineStockAdjust();
              }}
            />

            <ProductEditorVariantsCard
              currency={storeCurrency}
              baseSku={sku.trim() || generateSkuFromTitle(title)}
              basePriceDollars={priceDollars}
              variants={variants}
              onChange={(next) => {
                setVariants(next);
                if (formErrors.variants) {
                  setFormErrors((prev) => {
                    const { variants: _ignored, ...rest } = prev;
                    return rest;
                  });
                }
              }}
              error={formErrors.variants}
            />

            <ProductEditorSeoCard
              title={title}
              seoTitle={seoTitle}
              onSeoTitleChange={setSeoTitle}
              r18Disclosed={r18Disclosed}
              onR18DisclosedChange={setR18Disclosed}
              screenBusy={screenBusy}
              screenResult={screenResult}
              onRunScreen={() => void handleJevScreenAndOptimize()}
              onApplyEnrichment={applyJevEnrichment}
            />

            <ProductItemSpecificsCard
              category={category}
              condition={condition}
              setCondition={setCondition}
              tcgProductLine={tcgProductLine}
              setTcgProductLine={setTcgProductLine}
              setName={setName}
              setSetName={setSetName}
              cardNumber={cardNumber}
              setCardNumber={setCardNumber}
              rarity={rarity}
              setRarity={setRarity}
            />
          </div>

          <ProductEditorSidebar
            isEditMode={isEditMode}
            currency={storeCurrency}
            publishOnCreate={publishOnCreate}
            setPublishOnCreate={setPublishOnCreate}
            category={category}
            setCategory={setCategory}
            tags={tags}
            setTags={setTags}
            allStoreTags={allStoreTags}
            title={title}
            summary={effectiveSummary}
            busy={busy}
            coverImage={coverImage}
            priceCents={priceCents}
            compareAtCents={compareAtCents}
            discountPct={discountPct}
            readinessChecks={readinessChecks}
            readinessScore={readinessScore}
          />
        </div>
      </form>

      <ConsoleMobileSaveBar
        visible
        bottomNavHidden
        saving={busy}
        message={
          isEditMode
            ? editDirty
              ? "Unsaved edits"
              : isPublished
                ? t("common.published")
                : t("common.draft")
            : `${readinessScore}%`
        }
        saveLabel={
          isEditMode
            ? t("console.ext.common.saveChanges")
            : t("console.ext.common.publish")
        }
        onSave={() => void (isEditMode ? saveEditor() : saveEditor(true))}
        discardLabel={t("common.cancel")}
        onDiscard={
          isEditMode
            ? editDirty
              ? discardEditChanges
              : undefined
            : () => navigate(ROUTES.consoleProducts)
        }
        secondaryAction={
          !isEditMode ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => void saveEditor(false)}
              className="min-h-11 px-3"
            >
              {t("common.draft")}
            </Button>
          ) : undefined
        }
      />
    </>
  );
}
