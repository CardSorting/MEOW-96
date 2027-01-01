// [LAYER: UI]
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ExternalLink,
  FolderInput,
  Pencil,
  Plus,
} from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  getOpsOverview,
  publishProduct,
  unpublishProduct,
  updateProductDraft,
} from "@/api/console";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { BulkActionBar } from "@/components/ui/BulkActionBar";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { DataTable } from "@/components/ui/DataTable";
import { Field, Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/PageHeader";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { EmptyState, ErrorState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import { resolveCdnImageUrl } from "@/lib/cdn";
import { slugify } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import type { CmsProductRecord, InventoryLevelRecord } from "@/types/galx";
import { NoStoreState } from "./NoStoreState";

export function CollectionDetailPage() {
  const { collectionSlug: rawSlug } = useParams<{ collectionSlug: string }>();
  const collectionSlug = rawSlug ? decodeURIComponent(rawSlug) : "";
  const navigate = useNavigate();
  const { activeStore, activeSlug } = useAuth();
  const { t, formatMoney, formatNumber } = useI18n();
  const { toast } = useToast();

  const [products, setProducts] = useState<CmsProductRecord[]>([]);
  const [inventory, setInventory] = useState<InventoryLevelRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const [renaming, setRenaming] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const [moveOpen, setMoveOpen] = useState(false);
  const [moveTargetIds, setMoveTargetIds] = useState<string[]>([]);
  const [nextCategory, setNextCategory] = useState("");

  const load = useCallback(async () => {
    if (!activeSlug) return;
    setLoading(true);
    setError(null);
    try {
      const ov = await getOpsOverview(activeSlug);
      setProducts(ov.products ?? []);
      setInventory(ov.inventory ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load collection");
    } finally {
      setLoading(false);
    }
  }, [activeSlug]);

  useEffect(() => {
    void load();
  }, [load]);

  const stockMap = useMemo(() => {
    const map = new Map<string, InventoryLevelRecord>();
    for (const inv of inventory) map.set(inv.product_id, inv);
    return map;
  }, [inventory]);

  const collectionItems = useMemo(() => {
    const normParam = collectionSlug.toLowerCase();
    return products.filter((p) => {
      const cat = p.category?.trim() || "Uncategorized";
      return (
        slugify(cat) === normParam ||
        cat.toLowerCase() === normParam
      );
    });
  }, [products, collectionSlug]);

  const collectionName = useMemo(() => {
    if (collectionItems.length > 0) {
      return collectionItems[0].category?.trim() || "Uncategorized";
    }
    return collectionSlug.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  }, [collectionItems, collectionSlug]);

  const otherCollections = useMemo(
    () =>
      Array.from(
        new Set(products.map((p) => p.category?.trim() || "Uncategorized")),
      )
        .filter((name) => name !== collectionName && name !== "Uncategorized")
        .sort(),
    [products, collectionName],
  );

  async function handleRenameSubmit(e: FormEvent) {
    e.preventDefault();
    const target = renameValue.trim();
    if (!activeSlug || !target || target === collectionName) {
      setRenaming(false);
      return;
    }
    setBusy(true);
    try {
      const results = await Promise.allSettled(
        collectionItems.map((item) =>
          updateProductDraft(activeSlug, {
            product_id: item.product_id,
            expected_version: item.version ?? 1,
            category: target,
          }),
        ),
      );
      const succeeded = results.filter((r) => r.status === "fulfilled").length;
      const failed = results.length - succeeded;
      if (failed > 0) {
        toast({
          kind: "info",
          title: `Moved ${succeeded} of ${results.length} product(s)`,
          description: `${failed} update(s) failed — refresh to retry.`,
        });
      } else {
        toast({ kind: "success", title: `Renamed collection to "${target}"` });
      }
      setRenaming(false);
      await load();
      navigate(ROUTES.consoleCollectionDetail(slugify(target) || target), { replace: true });
    } finally {
      setBusy(false);
    }
  }

  async function handleBulkMove(e: FormEvent) {
    e.preventDefault();
    const target = nextCategory.trim();
    if (!activeSlug || !target || moveTargetIds.length === 0) return;
    setBusy(true);
    try {
      const targets = collectionItems.filter((p) => moveTargetIds.includes(p.product_id));
      const results = await Promise.allSettled(
        targets.map((item) =>
          updateProductDraft(activeSlug, {
            product_id: item.product_id,
            expected_version: item.version ?? 1,
            category: target,
          }),
        ),
      );
      const okCount = results.filter((r) => r.status === "fulfilled").length;
      toast({
        kind: okCount === targets.length ? "success" : "info",
        title: `Moved ${okCount} product(s) to ${target}`,
      });
      setMoveOpen(false);
      setSelectedIds([]);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function handleBulkPublish(publish: boolean) {
    if (!activeSlug || selectedIds.length === 0) return;
    setBusy(true);
    try {
      const results = await Promise.allSettled(
        selectedIds.map((id) =>
          publish ? publishProduct(activeSlug, id) : unpublishProduct(activeSlug, id),
        ),
      );
      const okCount = results.filter((r) => r.status === "fulfilled").length;
      toast({
        kind: okCount === selectedIds.length ? "success" : "info",
        title: `${publish ? "Published" : "Unpublished"} ${okCount} of ${selectedIds.length} product(s)`,
      });
      setSelectedIds([]);
      await load();
    } finally {
      setBusy(false);
    }
  }

  if (!activeSlug) {
    return <NoStoreState description="Select a store to view collection details." />;
  }

  if (loading && products.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader title={t("console.page.collections")} description={t("common.loading")} />
        <TableSkeleton rows={5} columns={5} />
      </div>
    );
  }

  if (error) return <ErrorState message={error} onRetry={() => void load()} />;

  const liveSlug = activeStore?.published?.slug;
  const activeCount = collectionItems.filter((p) => p.active).length;
  const allSelected =
    collectionItems.length > 0 && collectionItems.every((p) => selectedIds.includes(p.product_id));

  return (
    <div className="space-y-6">
      <PageHeader
        title={collectionName}
        description={`${formatNumber(collectionItems.length)} · ${formatNumber(activeCount)} ${t("common.published")}`}
        badge={
          <Badge tone="primary">
            {formatNumber(collectionItems.length)}
          </Badge>
        }
        actions={
          <>
            <Link
              to={ROUTES.consoleCollections}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0 sm:h-8"
            >
              <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
              {t("console.nav.collections")}
            </Link>
            {collectionItems.length > 0 && !renaming && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-11 sm:min-h-0"
                onClick={() => {
                  setRenameValue(collectionName);
                  setRenaming(true);
                }}
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                {t("common.edit")}
              </Button>
            )}
            {liveSlug && collectionItems.length > 0 && (
              <Link
                to={ROUTES.storeCollections(liveSlug, collectionName)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0 sm:h-8"
              >
                <span>{t("console.ext.common.viewOnStorefront")}</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
            <Link
              to={`${ROUTES.consoleProductNew}?category=${encodeURIComponent(collectionName)}`}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0 sm:h-8"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {t("console.ext.products.addProduct")}
            </Link>
          </>
        }
      />

      {renaming && (
        <form
          onSubmit={handleRenameSubmit}
          className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4"
        >
          <div className="min-w-0 flex-1 basis-full sm:basis-auto">
            <Field label={t("console.ext.common.name")} htmlFor="rename-collection-input" required>
              <Input
                id="rename-collection-input"
                required
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
              />
            </Field>
          </div>
          <Button type="submit" size="sm" loading={busy} className="min-h-11 sm:min-h-0">
            {t("common.save")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setRenaming(false)}
            className="min-h-11 sm:min-h-0"
          >
            {t("common.cancel")}
          </Button>
        </form>
      )}

      <BulkActionBar
        selectedCount={selectedIds.length}
        itemLabel="product"
        onClear={() => setSelectedIds([])}
      >
        <Button
          type="button"
          size="sm"
          variant="outline"
          loading={busy}
          onClick={() => void handleBulkPublish(true)}
          className="min-h-11 sm:min-h-0"
        >
          {t("console.ext.common.publish")}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          loading={busy}
          onClick={() => void handleBulkPublish(false)}
          className="min-h-11 sm:min-h-0"
        >
          {t("console.ext.common.unpublish")}
        </Button>
        <Button
          type="button"
          size="sm"
          className="min-h-11 sm:min-h-0"
          onClick={() => {
            setMoveTargetIds(selectedIds);
            setNextCategory("");
            setMoveOpen(true);
          }}
        >
          <FolderInput className="h-3.5 w-3.5" aria-hidden="true" />
          Move to Collection
        </Button>
      </BulkActionBar>

      {collectionItems.length === 0 ? (
        <EmptyState
          title={`No products in "${collectionName}" yet`}
          description="Add a new product to this collection or move products here from your catalog."
          action={
            <Link
              to={`${ROUTES.consoleProductNew}?category=${encodeURIComponent(collectionName)}`}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90 sm:min-h-0 sm:h-8"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {t("console.ext.products.addProduct")}
            </Link>
          }
        />
      ) : (
        <>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 sm:min-h-0">
              <input
                type="checkbox"
                aria-label={t("console.ext.common.selectAll")}
                checked={allSelected}
                className="h-4 w-4 rounded border-border"
                onChange={(e) =>
                  setSelectedIds(
                    e.target.checked ? collectionItems.map((p) => p.product_id) : [],
                  )
                }
              />
              <span>{t("console.ext.common.selectAll")} ({formatNumber(collectionItems.length)})</span>
            </label>
          </div>

          <DataTable
            rows={collectionItems}
            rowKey={(p) => p.product_id}
            pageSize={20}
            caption={`Products in ${collectionName}`}
            mobileCardRender={(p) => {
              const thumb = resolveCdnImageUrl(p.media?.[0]?.url);
              const inv = stockMap.get(p.product_id);
              const state = p.publish_state || (p.active ? "published" : "draft");
              const checked = selectedIds.includes(p.product_id);
              return (
                <Card>
                  <CardBody className="space-y-3 p-4">
                    <div className="flex items-start gap-3">
                      <label className="inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center -ms-2 -mt-1">
                        <input
                          type="checkbox"
                          // meow-trust-ignore: SEC-102 reason="JSX aria-label string, not SQL" owner="@platform-sec"
                          aria-label={`Select ${p.title}`}
                          checked={checked}
                          className="h-4 w-4 rounded border-border"
                          onChange={(e) => {
                            const nextChecked = e.target.checked;
                            setSelectedIds((prev) =>
                              nextChecked
                                ? [...prev, p.product_id]
                                : prev.filter((id) => id !== p.product_id),
                            );
                          }}
                        />
                      </label>
                      {thumb && (
                        <img
                          src={thumb}
                          alt={p.title}
                          className="h-12 w-12 shrink-0 rounded-lg border border-border object-cover"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <Link
                            to={ROUTES.consoleProductEdit(p.product_id)}
                            className="truncate text-sm font-semibold text-foreground hover:text-primary hover:underline"
                          >
                            {p.title}
                          </Link>
                          <Badge tone={statusTone(state)}>{formatStatusLabel(state)}</Badge>
                        </div>
                        <div className="mt-0.5 truncate font-mono text-xs text-muted-foreground">
                          {p.sku}
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                          <span className="font-semibold text-foreground">
                            {formatMoney(p.price_cents, p.currency)}
                          </span>
                          <span className="text-muted-foreground">
                            {t("console.ext.products.inventory")}: <span className="font-mono text-foreground">{inv ? formatNumber(inv.available) : "—"}</span>
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 border-t border-border pt-3">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="min-h-11 w-full"
                        onClick={() => navigate(ROUTES.consoleProductEdit(p.product_id))}
                      >
                        {t("console.ext.products.editProduct")}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="min-h-11 w-full border border-border"
                        onClick={() => {
                          setMoveTargetIds([p.product_id]);
                          setNextCategory("");
                          setMoveOpen(true);
                        }}
                      >
                        <FolderInput className="h-3.5 w-3.5" aria-hidden="true" />
                        Move
                      </Button>
                    </div>
                  </CardBody>
                </Card>
              );
            }}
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
                      </div>
                    </div>
                  );
                },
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
                  return <span className="font-mono text-xs">{inv ? formatNumber(inv.available) : "—"}</span>;
                },
              },
              {
                key: "status",
                header: t("common.status"),
                render: (p) => {
                  const state = p.publish_state || (p.active ? "published" : "draft");
                  return <Badge tone={statusTone(state)}>{formatStatusLabel(state)}</Badge>;
                },
              },
              {
                key: "actions",
                header: t("console.ext.common.actions"),
                align: "right",
                render: (p) => (
                  <div className="flex justify-end gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => navigate(ROUTES.consoleProductEdit(p.product_id))}
                    >
                      {t("common.edit")}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setMoveTargetIds([p.product_id]);
                        setNextCategory("");
                        setMoveOpen(true);
                      }}
                    >
                      Move
                    </Button>
                  </div>
                ),
              },
            ]}
          />
        </>
      )}

      <Modal
        open={moveOpen}
        onClose={() => setMoveOpen(false)}
        title={`${t("console.ext.common.category")} (${moveTargetIds.length})`}
      >
        <form onSubmit={handleBulkMove} className="space-y-4">
          <Field
            label={t("console.ext.common.category")}
            htmlFor="col-move-target"
            hint="Enter a new collection name or pick an existing collection below."
            required
          >
            <Input
              id="col-move-target"
              required
              value={nextCategory}
              onChange={(e) => setNextCategory(e.target.value)}
              className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
            />
          </Field>
          {otherCollections.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {otherCollections.map((col) => (
                <button
                  key={col}
                  type="button"
                  onClick={() => setNextCategory(col)}
                  className="min-h-10 rounded-full border border-border bg-muted/50 px-3 py-1 text-xs font-medium text-foreground hover:border-primary/40 hover:bg-muted cursor-pointer sm:min-h-0 sm:px-2.5 sm:text-[11px]"
                >
                  {col}
                </button>
              ))}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setMoveOpen(false)} className="min-h-11 sm:min-h-0">
              {t("common.cancel")}
            </Button>
            <Button type="submit" loading={busy} className="min-h-11 sm:min-h-0">
              {t("console.ext.common.apply")}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
