// [LAYER: UI]
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  ExternalLink,
  FolderInput,
  Plus,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  adjustInventory,
  getCatalogQuality,
  getOpsOverview,
  peekOpsOverview,
  publishProduct,
  reconcileProjections,
  retireProduct,
  unpublishProduct,
  updateProductDraft,
} from "@/api/console";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { PlanUpgradeBanner } from "@/components/console/PlanUpgradeBanner";
import { BulkActionBar } from "@/components/ui/BulkActionBar";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { DataTable } from "@/components/ui/DataTable";
import { FilterToolbar } from "@/components/ui/FilterToolbar";
import { Select } from "@/components/ui/Input";
import { PageHeader } from "@/components/ui/PageHeader";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { EmptyState, ErrorState } from "@/components/ui/StateViews";
import { StatusViewTabs } from "@/components/ui/StatusViewTabs";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import { resolveCdnImageUrl } from "@/lib/cdn";
import { useConsoleMetrics } from "@/lib/console-metrics-context";
import {
  buildInventoryStockMap,
  filterCatalogProducts,
  getEffectivePublishState,
  isProductPublished,
  isProductRetired,
  summarizeCatalogCounts,
} from "@/lib/product-editor-helpers";
import { ROUTES } from "@/lib/routes";
import type {
  CatalogQualityReport,
  CmsProductRecord,
  InventoryLevelRecord,
} from "@/types/galx";
import { ProductMobileCard } from "./ConsoleMobileCards";
import { NoStoreState } from "./NoStoreState";
import { ProductExportButtons } from "./ProductExportButtons";
import { ProductModals } from "./ProductModals";
import { ProductPolicyModal } from "./ProductPolicyModal";

export function ProductsPage() {
  const { activeStore, activeSlug, principal } = useAuth();
  const isStarterTier = (principal?.plan_tier ?? "free") === "free";
  const { t, formatMoney, formatNumber } = useI18n();
  const { toast } = useToast();
  const { refreshMetrics } = useConsoleMetrics();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [products, setProducts] = useState<CmsProductRecord[]>(
    () => (activeSlug ? peekOpsOverview(activeSlug)?.products : undefined) ?? [],
  );
  const [inventory, setInventory] = useState<InventoryLevelRecord[]>(
    () => (activeSlug ? peekOpsOverview(activeSlug)?.inventory : undefined) ?? [],
  );
  const [quality, setQuality] = useState<CatalogQualityReport | null>(null);
  const [loading, setLoading] = useState(() =>
    Boolean(activeSlug) && !peekOpsOverview(activeSlug),
  );
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const statusFilter = (searchParams.get("filter") || "all").toLowerCase();
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [tagFilter, setTagFilter] = useState("all");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [stockTarget, setStockTarget] = useState<CmsProductRecord | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<{
    product: CmsProductRecord;
    action: "unpublish" | "retire";
  } | null>(null);
  const [bulkMoveOpen, setBulkMoveOpen] = useState(false);
  const [bulkCategory, setBulkCategory] = useState("");
  const [policyModalOpen, setPolicyModalOpen] = useState(false);

  const [stockDelta, setStockDelta] = useState("5");
  const [stockReason, setStockReason] = useState("Manual restock");
  const [stockError, setStockError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function openStockModal(product: CmsProductRecord) {
    setStockDelta("5");
    setStockReason("Manual restock");
    setStockError(null);
    setStockTarget(product);
  }

  function setStatusView(next: string) {
    const updated = new URLSearchParams(searchParams);
    if (next === "all") updated.delete("filter");
    else updated.set("filter", next);
    setSearchParams(updated, { replace: true });
  }

  const load = useCallback(async (force = false) => {
    if (!activeSlug) return;
    const cached = force ? null : peekOpsOverview(activeSlug);
    if (cached) {
      setProducts(cached.products ?? []);
      setInventory(cached.inventory ?? []);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    void getCatalogQuality(activeSlug)
      .then((qual) => setQuality(qual))
      .catch(() => undefined);
    try {
      const overview = await getOpsOverview(activeSlug, force);
      setProducts(overview.products ?? []);
      setInventory(overview.inventory ?? []);
    } catch (err) {
      if (!cached) {
        setError(err instanceof Error ? err.message : "Failed to load products");
      }
    } finally {
      setLoading(false);
    }
  }, [activeSlug]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setSelectedIds([]);
  }, [statusFilter, categoryFilter, tagFilter, search]);

  const stockMap = useMemo(() => buildInventoryStockMap(inventory), [inventory]);

  const categories = useMemo(
    () => Array.from(new Set(products.map((p) => p.category || "General"))).sort(),
    [products],
  );

  const allStoreTags = useMemo(
    () =>
      Array.from(
        new Set(products.flatMap((p) => p.tags ?? []).map((tg) => tg.toLowerCase())),
      ).sort(),
    [products],
  );

  const counts = useMemo(() => summarizeCatalogCounts(products, stockMap), [products, stockMap]);

  const filtered = useMemo(
    () =>
      filterCatalogProducts(products, stockMap, {
        search,
        categoryFilter,
        tagFilter,
        statusFilter,
      }),
    [products, search, categoryFilter, tagFilter, statusFilter, stockMap],
  );

  async function handleAdjustStock(e: FormEvent) {
    e.preventDefault();
    if (!activeSlug || !stockTarget) return;
    const delta = Number.parseInt(stockDelta || "0", 10);
    if (!Number.isFinite(delta) || delta === 0) {
      setStockError("Enter a non-zero quantity change (e.g. 5 or -2).");
      return;
    }
    setStockError(null);
    setBusy(true);
    try {
      await adjustInventory(activeSlug, {
        product_id: stockTarget.product_id,
        delta,
        reason: stockReason.trim() || "Adjustment",
      });
      toast({ kind: "success", title: "Inventory adjusted", description: stockTarget.sku });
      setStockTarget(null);
      await load();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Error";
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

  async function handleLifecycle(
    product: CmsProductRecord,
    action: "publish" | "unpublish" | "retire",
  ) {
    if (!activeSlug) return;
    setBusy(true);
    try {
      const updated =
        action === "publish"
          ? await publishProduct(activeSlug, product.product_id)
          : action === "unpublish"
            ? await unpublishProduct(activeSlug, product.product_id)
            : await retireProduct(activeSlug, product.product_id);
      setProducts((prev) =>
        prev.map((p) => (p.product_id === updated.product_id ? updated : p)),
      );
      toast({
        kind: "success",
        title: `Product ${action === "retire" ? "retired" : `${action}ed`}`,
        description: product.title,
      });
      setPendingConfirm(null);
      void refreshMetrics();
    } catch (err) {
      toast({
        kind: "error",
        title: `Failed to ${action} product`,
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function runBoundedSettled<T>(
    items: readonly T[],
    concurrency: number,
    worker: (item: T) => Promise<unknown>,
  ): Promise<{ ok: number; total: number }> {
    let cursor = 0;
    let ok = 0;
    const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      while (cursor < items.length) {
        const idx = cursor++;
        try {
          await worker(items[idx]);
          ok += 1;
        } catch {
          // continue processing remaining items
        }
      }
    });
    await Promise.all(runners);
    return { ok, total: items.length };
  }

  async function handleBulkLifecycle(action: "publish" | "unpublish") {
    if (!activeSlug || selectedIds.length === 0) return;
    const targetSlug = activeSlug;
    setBusy(true);
    try {
      const { ok, total } = await runBoundedSettled(selectedIds, 4, (id) =>
        action === "publish" ? publishProduct(targetSlug, id) : unpublishProduct(targetSlug, id),
      );
      const failed = total - ok;
      toast({
        kind: failed > 0 ? "info" : "success",
        title: `${action === "publish" ? "Published" : "Unpublished"} ${ok} of ${total} product(s)`,
        description: failed > 0 ? `${failed} item(s) could not be updated.` : undefined,
      });
      setSelectedIds([]);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function handleBulkMoveSubmit(e: FormEvent) {
    e.preventDefault();
    const targetCat = bulkCategory.trim();
    if (!activeSlug || !targetCat || selectedIds.length === 0) return;
    const targetSlug = activeSlug;
    const selectedSet = new Set(selectedIds);
    setBusy(true);
    try {
      const targets = products.filter((p) => selectedSet.has(p.product_id));
      const { ok } = await runBoundedSettled(targets, 4, (p) =>
        updateProductDraft(targetSlug, {
          product_id: p.product_id,
          expected_version: p.version ?? 1,
          category: targetCat,
        }),
      );
      toast({
        kind: ok === targets.length ? "success" : "info",
        title: `Moved ${ok} product(s) to ${targetCat}`,
      });
      setBulkMoveOpen(false);
      setBulkCategory("");
      setSelectedIds([]);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function handleReconcile() {
    if (!activeSlug) return;
    setBusy(true);
    try {
      await reconcileProjections(activeSlug);
      toast({ kind: "success", title: "Catalog synced with storefront search index" });
      await load();
    } catch (err) {
      toast({
        kind: "error",
        title: "Sync failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  function resetFilters() {
    setSearch("");
    setStatusView("all");
    setCategoryFilter("all");
    setTagFilter("all");
  }

  if (!activeSlug) {
    return <NoStoreState description="Create or select a store to manage its product catalog." />;
  }

  if (loading && products.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader
          title={t("console.page.products")}
          description={t("console.ext.products.subtitle")}
        />
        <TableSkeleton rows={5} columns={5} label={t("common.loading")} />
      </div>
    );
  }

  if (error) return <ErrorState message={error} onRetry={() => void load()} />;

  const hasActiveFilters =
    Boolean(search.trim()) ||
    statusFilter !== "all" ||
    categoryFilter !== "all" ||
    tagFilter !== "all";
  const liveSlug = activeStore?.published?.slug;
  const allVisibleSelected =
    filtered.length > 0 && filtered.every((p) => selectedIds.includes(p.product_id));

  return (
    <div className="space-y-4">
      <PageHeader
        title={t("console.page.products")}
        badge={
          <Badge tone={isStarterTier && products.length >= 15 ? "warning" : "neutral"}>
            {isStarterTier ? `${formatNumber(products.length)} / 15` : `${formatNumber(products.length)}`}
          </Badge>
        }
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              className="h-8 w-8 px-0"
              loading={busy}
              aria-label={t("console.ext.common.refresh")}
              title={t("console.ext.common.refresh")}
              onClick={() => void handleReconcile()}
            >
              {!busy && <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
            </Button>
            <ProductExportButtons
              activeSlug={activeSlug}
              products={filtered}
              stockMap={stockMap}
              onOpenPolicy={() => setPolicyModalOpen(true)}
            />
            <Button
              size="sm"
              onClick={() => navigate(ROUTES.consoleProductNew)}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {t("console.ext.products.addProduct")}
            </Button>
          </>
        }
      />

      {isStarterTier && products.length >= 12 && (
        <PlanUpgradeBanner
          title={
            products.length >= 15
              ? "Starter product limit reached (15 / 15)"
              : `Approaching Starter product limit (${products.length} / 15)`
          }
          description="Upgrade to Global ($9/mo) or higher for unlimited products, multi-currency pricing, and custom domains."
          currentTier={principal?.plan_tier ?? "free"}
          targetPlan="global"
        />
      )}

      {quality && (quality.findings ?? []).length > 0 && (
        <Card>
          <CardHeader
            title="Catalog Health Check"
            description={`${(quality.findings ?? []).length} catalog suggestion(s)`}
            actions={<ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />}
          />
          <CardBody className="space-y-1 text-xs text-muted-foreground">
            {(quality.findings ?? []).slice(0, 3).map((f) => (
              <div key={f.finding_id}>
                <span className="font-mono font-medium text-foreground">
                  [{formatStatusLabel(f.severity)}]
                </span>{" "}
                {f.message}
              </div>
            ))}
          </CardBody>
        </Card>
      )}

      {products.length > 0 && (
        <div className="space-y-3">
          <StatusViewTabs
            ariaLabel="Product status views"
            value={statusFilter}
            onChange={setStatusView}
            className="flex-nowrap overflow-x-auto [scrollbar-width:none] sm:flex-wrap [&>button]:shrink-0 [&>button]:min-h-[40px] sm:[&>button]:min-h-0"
            items={[
              { id: "all", label: t("common.all"), count: counts.all },
              { id: "published", label: t("common.published"), count: counts.published, tone: "success" },
              { id: "draft", label: t("common.draft"), count: counts.draft },
              { id: "unpublished", label: "Unpublished", count: counts.unpublished, tone: "warning" },
              { id: "low_stock", label: "Low Stock", count: counts.lowStock, tone: "warning" },
              { id: "retired", label: "Retired", count: counts.retired },
            ]}
          />

          <FilterToolbar
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder="Filter by title, SKU, collection, or #tag…"
            searchAriaLabel="Search products"
            totalCount={products.length}
            filteredCount={filtered.length}
            hasActiveFilters={hasActiveFilters}
            onResetFilters={resetFilters}
            className="[&_input]:text-base sm:[&_input]:text-sm [&_input]:h-11 sm:[&_input]:h-9 [&_select]:text-base sm:[&_select]:text-sm [&_select]:h-11 sm:[&_select]:h-9"
          >
            <Select
              aria-label="Filter products by collection"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full sm:w-44"
            >
              <option value="all">All collections</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </Select>
            {allStoreTags.length > 0 && (
              <Select
                aria-label="Filter products by tag"
                value={tagFilter}
                onChange={(e) => setTagFilter(e.target.value)}
                className="w-full sm:w-40"
              >
                <option value="all">All tags</option>
                {allStoreTags.map((tg) => (
                  <option key={tg} value={tg}>
                    #{tg}
                  </option>
                ))}
              </Select>
            )}
          </FilterToolbar>
        </div>
      )}

      <BulkActionBar
        selectedCount={selectedIds.length}
        itemLabel="product"
        onClear={() => setSelectedIds([])}
      >
        <Button type="button" size="sm" variant="outline" loading={busy} onClick={() => void handleBulkLifecycle("publish")}>
          {t("console.ext.common.publish")}
        </Button>
        <Button type="button" size="sm" variant="outline" loading={busy} onClick={() => void handleBulkLifecycle("unpublish")}>
          {t("console.ext.common.unpublish")}
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={() => {
            setBulkCategory("");
            setBulkMoveOpen(true);
          }}
        >
          <FolderInput className="h-3.5 w-3.5" aria-hidden="true" />
          Move to Collection
        </Button>
      </BulkActionBar>

      {products.length === 0 ? (
        <EmptyState
          title="No products in your catalog yet"
          description="Add your first physical or digital product to populate your storefront catalog."
          action={
            <Button size="sm" onClick={() => navigate(ROUTES.consoleProductNew)}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {t("console.ext.products.addProduct")}
            </Button>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={t("console.ext.common.noResults")}
          description="Adjust your search query, collection, or status filter to view products."
          action={
            <Button variant="outline" size="sm" onClick={resetFilters}>
              {t("console.ext.common.clearFilters")}
            </Button>
          }
        />
      ) : (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                aria-label={t("console.ext.common.selectAll")}
                checked={allVisibleSelected}
                onChange={(e) =>
                  setSelectedIds(
                    e.target.checked ? filtered.map((p) => p.product_id) : [],
                  )
                }
              />
              <span>{t("console.ext.common.selectAll")} ({formatNumber(filtered.length)})</span>
            </label>
          </div>

          <DataTable
            rows={filtered}
            rowKey={(p) => p.product_id}
            pageSize={20}
            caption="Merchant product catalog"
            mobileCardRender={(p) => (
              <ProductMobileCard
                product={p}
                inventory={stockMap.get(p.product_id)}
                selected={selectedIds.includes(p.product_id)}
                liveSlug={liveSlug}
                onToggleSelect={(checked) =>
                  setSelectedIds((prev) =>
                    checked
                      ? [...prev, p.product_id]
                      : prev.filter((id) => id !== p.product_id),
                  )
                }
                onOpenStock={() => openStockModal(p)}
                onEdit={() => navigate(ROUTES.consoleProductEdit(p.product_id))}
                onPublish={() => void handleLifecycle(p, "publish")}
                onRequestUnpublish={() =>
                  setPendingConfirm({ product: p, action: "unpublish" })
                }
                onRequestRetire={() =>
                  setPendingConfirm({ product: p, action: "retire" })
                }
              />
            )}
            columns={[
              {
                key: "select",
                header: "",
                render: (p) => (
                  <input
                    type="checkbox"
                    // meow-trust-ignore: SEC-102 reason="JSX aria-label string, not SQL" owner="@platform-sec"
                    aria-label={`Select ${p.title}`}
                    checked={selectedIds.includes(p.product_id)}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setSelectedIds((prev) =>
                        checked
                          ? [...prev, p.product_id]
                          : prev.filter((id) => id !== p.product_id),
                      );
                    }}
                  />
                ),
              },
              {
                key: "title",
                header: t("console.ext.common.title"),
                sortable: true,
                sortValue: (p) => p.title,
                render: (p) => {
                  const thumb = resolveCdnImageUrl(p.media?.[0]?.url);
                  return (
                    <div className="flex items-center gap-3">
                      {thumb && (
                        <img
                          src={thumb}
                          alt={p.title}
                          className="h-9 w-9 shrink-0 rounded-md border border-border object-cover"
                        />
                      )}
                      <div>
                        <Link
                          to={ROUTES.consoleProductEdit(p.product_id)}
                          className="font-medium text-foreground hover:text-primary hover:underline"
                        >
                          {p.title}
                        </Link>
                        <div className="font-mono text-[11px] text-muted-foreground">{p.sku}</div>
                        {p.tags && p.tags.length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {p.tags.slice(0, 4).map((tag) => (
                              <button
                                key={tag}
                                type="button"
                                onClick={() => setTagFilter(tagFilter === tag ? "all" : tag)}
                                className="rounded-full border border-border bg-muted/50 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground hover:border-primary/40 hover:text-foreground cursor-pointer"
                              >
                                #{tag}
                              </button>
                            ))}
                            {p.tags.length > 4 && (
                              <span className="font-mono text-[10px] text-muted-foreground">
                                +{p.tags.length - 4}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                },
              },
              {
                key: "category",
                header: t("console.ext.common.category"),
                sortable: true,
                sortValue: (p) => p.category || "General",
                render: (p) => <span className="text-xs">{p.category}</span>,
              },
              {
                key: "price",
                header: t("console.ext.common.price"),
                align: "right",
                sortable: true,
                sortValue: (p) => p.price_cents,
                render: (p) => (
                  <span className="font-medium">{formatMoney(p.price_cents, p.currency)}</span>
                ),
              },
              {
                key: "stock",
                header: t("console.ext.products.inventory"),
                align: "right",
                sortable: true,
                sortValue: (p) => stockMap.get(p.product_id)?.available ?? -1,
                render: (p) => {
                  const inv = stockMap.get(p.product_id);
                  return (
                    <button
                      type="button"
                      onClick={() => openStockModal(p)}
                      className="rounded px-1.5 py-0.5 font-mono text-xs text-primary hover:bg-muted/60 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                    >
                      {inv ? formatNumber(inv.available) : "—"}
                    </button>
                  );
                },
              },
              {
                key: "status",
                header: t("common.status"),
                render: (p) => {
                  const state = getEffectivePublishState(p);
                  return <Badge tone={statusTone(state)}>{formatStatusLabel(state)}</Badge>;
                },
              },
              {
                key: "actions",
                header: t("console.ext.common.actions"),
                align: "right",
                render: (p) => {
                  const isPublished = isProductPublished(p);
                  const isRetired = isProductRetired(p);
                  return (
                    <div className="flex justify-end gap-1.5">
                      {liveSlug && isPublished && (
                        <Link
                          to={ROUTES.storeProductDetail(liveSlug, p.slug || p.product_id)}
                          aria-label={t("console.ext.common.viewOnStorefront")}
                          className="inline-flex h-8 items-center rounded-md border border-border bg-card px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
                        >
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      )}
                      <Button variant="outline" size="sm" onClick={() => navigate(ROUTES.consoleProductEdit(p.product_id))}>
                        {t("common.edit")}
                      </Button>
                      {!isRetired &&
                        (!isPublished ? (
                          <Button size="sm" onClick={() => void handleLifecycle(p, "publish")}>
                            {t("console.ext.common.publish")}
                          </Button>
                        ) : (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => setPendingConfirm({ product: p, action: "unpublish" })}
                          >
                            {t("console.ext.common.unpublish")}
                          </Button>
                        ))}
                      {!isRetired && (
                        <Button variant="ghost" size="sm" onClick={() => setPendingConfirm({ product: p, action: "retire" })}>
                          {t("console.ext.common.archive")}
                        </Button>
                      )}
                    </div>
                  );
                },
              },
            ]}
          />
        </div>
      )}

      <ProductModals
        busy={busy}
        stockTarget={stockTarget}
        onCloseStock={() => {
          setStockError(null);
          setStockTarget(null);
        }}
        stockDelta={stockDelta}
        setStockDelta={(val) => {
          setStockDelta(val);
          if (stockError) setStockError(null);
        }}
        stockReason={stockReason}
        setStockReason={setStockReason}
        stockError={stockError}
        onAdjustStock={handleAdjustStock}
        pendingConfirm={pendingConfirm}
        onCloseConfirm={() => setPendingConfirm(null)}
        onConfirmLifecycle={handleLifecycle}
        bulkMoveOpen={bulkMoveOpen}
        selectedCount={selectedIds.length}
        bulkCategory={bulkCategory}
        setBulkCategory={setBulkCategory}
        categories={categories}
        onCloseBulkMove={() => setBulkMoveOpen(false)}
        onBulkMoveSubmit={handleBulkMoveSubmit}
      />

      <ProductPolicyModal
        open={policyModalOpen}
        onClose={() => setPolicyModalOpen(false)}
      />
    </div>
  );
}
