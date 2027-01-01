// [LAYER: UI]
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, FolderKanban, Plus } from "lucide-react";
import { Link } from "react-router-dom";
import { getOpsOverview } from "@/api/console";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { FilterToolbar } from "@/components/ui/FilterToolbar";
import { PageHeader } from "@/components/ui/PageHeader";
import { CardGridSkeleton } from "@/components/ui/Skeleton";
import {
  CapabilityNotice,
  EmptyState,
  ErrorState,
} from "@/components/ui/StateViews";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import { getGapsForSurface } from "@/lib/backend-gaps";
import { resolveCdnImageUrl } from "@/lib/cdn";
import { slugify } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import type { CmsProductRecord } from "@/types/galx";
import { NoStoreState } from "./NoStoreState";

export function CollectionsPage() {
  const { activeSlug } = useAuth();
  const { t, formatMoney, formatNumber } = useI18n();
  const [products, setProducts] = useState<CmsProductRecord[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!activeSlug) return;
    setLoading(true);
    setError(null);
    try {
      const overview = await getOpsOverview(activeSlug);
      setProducts(overview.products ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load collections");
    } finally {
      setLoading(false);
    }
  }, [activeSlug]);

  useEffect(() => {
    void load();
  }, [load]);

  const collections = useMemo(() => {
    const groups = new Map<string, CmsProductRecord[]>();
    for (const p of products) {
      const key = p.category?.trim() || "Uncategorized";
      const list = groups.get(key) ?? [];
      list.push(p);
      groups.set(key, list);
    }
    return Array.from(groups.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return collections;
    return collections.filter(
      ([name, items]) =>
        name.toLowerCase().includes(q) ||
        items.some((p) => p.title.toLowerCase().includes(q)),
    );
  }, [collections, search]);

  const gap = getGapsForSurface("console").find((g) => g.id === "collections-crud");

  if (!activeSlug) {
    return <NoStoreState description="Select a store to view and organize product collections." />;
  }

  if (loading && products.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader
          title={t("console.page.collections")}
          description={t("console.ext.collections.subtitle")}
        />
        <CardGridSkeleton count={4} label={t("common.loading")} />
      </div>
    );
  }

  if (error) return <ErrorState message={error} onRetry={() => void load()} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("console.page.collections")}
        description={t("console.ext.collections.subtitle")}
        badge={<Badge tone="neutral">{formatNumber(collections.length)}</Badge>}
        actions={
          <>
            <Link
              to={ROUTES.consoleProductNew}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0 sm:h-8"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {t("console.ext.products.addProduct")}
            </Link>
            <Link
              to={ROUTES.consoleProducts}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0 sm:h-8"
            >
              {t("store.catalog.allProducts")}
              <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
            </Link>
          </>
        }
      />

      {gap && <CapabilityNotice gap={gap} />}

      {collections.length > 0 && (
        <FilterToolbar
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Filter collections or product titles…"
          searchAriaLabel="Search collections"
          totalCount={collections.length}
          filteredCount={filtered.length}
          hasActiveFilters={Boolean(search.trim())}
          onResetFilters={() => setSearch("")}
        />
      )}

      {collections.length === 0 ? (
        <EmptyState
          title="No collections yet"
          description="Products with assigned categories appear grouped into storefront collections automatically."
          action={
            <Link
              to={ROUTES.consoleProductNew}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90 sm:min-h-0 sm:h-8"
            >
              {t("console.ext.products.addProduct")}
              <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
            </Link>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={t("console.ext.common.noResults")}
          description="Try clearing your search query."
          action={
            <Button variant="outline" size="sm" onClick={() => setSearch("")}>
              {t("console.ext.common.clearFilters")}
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {filtered.map(([name, items]) => {
            const activeCount = items.filter((i) => i.active).length;
            const avgPrice =
              items.length > 0
                ? Math.round(items.reduce((s, i) => s + i.price_cents, 0) / items.length)
                : 0;
            const thumbs = items
              .map((i) => resolveCdnImageUrl(i.media?.[0]?.url))
              .filter(Boolean)
              .slice(0, 4) as string[];
            const colSlug = slugify(name) || name.toLowerCase();

            return (
              <Link
                key={name}
                to={ROUTES.consoleCollectionDetail(colSlug)}
                className="group block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Card className="h-full transition-colors group-hover:border-primary/40">
                  <CardHeader
                    title={name}
                    description={`${formatNumber(items.length)} · ${formatMoney(avgPrice, items[0]?.currency)}`}
                    actions={
                      <Badge tone={activeCount > 0 ? "success" : "neutral"}>
                        {formatNumber(activeCount)} {t("common.active")}
                      </Badge>
                    }
                  />
                  <CardBody className="space-y-3">
                    {thumbs.length > 0 ? (
                      <div className="grid grid-cols-4 gap-1.5">
                        {thumbs.map((src, idx) => (
                          <img
                            key={`${name}-thumb-${idx}`}
                            src={src}
                            alt=""
                            className="aspect-square w-full rounded-md border border-border object-cover"
                          />
                        ))}
                      </div>
                    ) : (
                      <div className="flex h-16 items-center justify-center rounded-lg border border-dashed border-border bg-muted/20 text-xs text-muted-foreground">
                        <FolderKanban className="me-1.5 h-4 w-4 opacity-60" aria-hidden="true" />
                        No product photos yet
                      </div>
                    )}
                    <div className="flex items-center justify-between border-t border-border pt-2.5 text-xs">
                      <span className="truncate text-muted-foreground">
                        {items.slice(0, 2).map((i) => i.title).join(", ")}
                        {items.length > 2 ? ` +${items.length - 2} more` : ""}
                      </span>
                      <span className="shrink-0 font-semibold text-primary group-hover:underline">
                        {t("console.ext.common.open")} &rarr;
                      </span>
                    </div>
                  </CardBody>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
