// [LAYER: UI]
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Boxes, Clock, Copy, Mail, Plus, Truck } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { getOpsOverview } from "@/api/console";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { DataTable } from "@/components/ui/DataTable";
import { MetricStrip } from "@/components/ui/MetricStrip";
import { PageHeader } from "@/components/ui/PageHeader";
import { KpiGridSkeleton, TableSkeleton } from "@/components/ui/Skeleton";
import { EmptyState, ErrorState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import { copyTextToClipboard } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import type { CmsProductRecord, CmsSupplierRecord, InventoryLevelRecord } from "@/types/galx";
import { NoStoreState } from "./NoStoreState";

export function SupplierDetailPage() {
  const { supplierId: rawId } = useParams<{ supplierId: string }>();
  const supplierId = rawId ? decodeURIComponent(rawId) : "";
  const navigate = useNavigate();
  const { activeSlug } = useAuth();
  const { t, formatMoney, formatNumber } = useI18n();
  const { toast } = useToast();

  const [suppliers, setSuppliers] = useState<CmsSupplierRecord[]>([]);
  const [products, setProducts] = useState<CmsProductRecord[]>([]);
  const [inventory, setInventory] = useState<InventoryLevelRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!activeSlug) return;
    setLoading(true);
    setError(null);
    try {
      const ov = await getOpsOverview(activeSlug);
      setSuppliers(ov.suppliers ?? []);
      setProducts(ov.products ?? []);
      setInventory(ov.inventory ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load supplier profile");
    } finally {
      setLoading(false);
    }
  }, [activeSlug]);

  useEffect(() => {
    void load();
  }, [load]);

  const supplier = useMemo(
    () => suppliers.find((s) => s.supplier_id === supplierId) ?? null,
    [suppliers, supplierId],
  );
  const linkedProducts = useMemo(
    () => products.filter((p) => p.supplier_id === supplierId),
    [products, supplierId],
  );
  const stockMap = useMemo(() => {
    const map = new Map<string, InventoryLevelRecord>();
    for (const inv of inventory) map.set(inv.product_id, inv);
    return map;
  }, [inventory]);

  if (!activeSlug) {
    return <NoStoreState description="Select a store to view supplier details." />;
  }

  if (loading && suppliers.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader title="Supplier Profile" description="Loading supplier and linked SKUs..." />
        <KpiGridSkeleton count={3} />
        <TableSkeleton rows={4} columns={4} />
      </div>
    );
  }

  if (error) return <ErrorState message={error} onRetry={() => void load()} />;

  if (!supplier) {
    return (
      <EmptyState
        title="Supplier not found"
        description={`No supplier matching "${supplierId}" was found in this store.`}
        action={
          <Button variant="outline" size="sm" onClick={() => navigate(ROUTES.consoleSuppliers)}>
            Back to Suppliers
          </Button>
        }
      />
    );
  }

  const publishedCount = linkedProducts.filter((p) => p.active).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title={supplier.name}
        description={supplier.contact_email}
        badge={
          <Badge tone={statusTone(supplier.status || "active")}>
            {formatStatusLabel(supplier.status || "active")}
          </Badge>
        }
        actions={
          <>
            <Link
              to={ROUTES.consoleSuppliers}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
              {t("console.nav.suppliers")}
            </Link>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                void copyTextToClipboard(supplier.contact_email);
                toast({ kind: "success", title: "Supplier email copied" });
              }}
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              {t("common.copy")}
            </Button>
            <Link
              to={`${ROUTES.consoleProductNew}?supplier=${encodeURIComponent(supplier.supplier_id)}`}
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {t("console.ext.products.addProduct")}
            </Link>
          </>
        }
      />

      <MetricStrip
        items={[
          {
            label: "Linked Products",
            value: String(linkedProducts.length),
            sub: `${publishedCount} live on storefront`,
            icon: Boxes,
          },
          {
            label: "Standard Lead Time",
            value: `${supplier.lead_time_days} days`,
            sub: "Fulfillment turnaround",
            icon: Clock,
          },
          {
            label: "Supplier Status",
            value: formatStatusLabel(supplier.status || "active"),
            sub: `ID: ${supplier.supplier_id}`,
            icon: Truck,
            tone: (supplier.status || "active") === "active" ? "success" : "default",
          },
        ]}
      />

      <Card>
        <CardHeader
          title="Linked Catalog Products"
          description="Products sourced from or fulfilled by this supplier."
          actions={
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <Mail className="h-3.5 w-3.5" aria-hidden="true" />
              {supplier.contact_email}
            </span>
          }
        />
        <CardBody className={linkedProducts.length === 0 ? "py-10" : "p-4"}>
          {linkedProducts.length === 0 ? (
            <EmptyState
              headingLevel="h3"
              title="No products linked to this supplier yet"
              description="Create a product and assign this supplier in the Inventory & Fulfillment section."
              action={
                <Link
                  to={`${ROUTES.consoleProductNew}?supplier=${encodeURIComponent(supplier.supplier_id)}`}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add Linked Product
                </Link>
              }
            />
          ) : (
            <DataTable
              rows={linkedProducts}
              rowKey={(p) => p.product_id}
              pageSize={15}
              caption="Supplier linked products"
              onRowClick={(p) => navigate(ROUTES.consoleProductEdit(p.product_id))}
              columns={[
                {
                  key: "title",
                  header: t("console.ext.common.title"),
                  sortable: true,
                  sortValue: (p) => p.title,
                  render: (p) => (
                    <div>
                      <div className="font-medium text-foreground">{p.title}</div>
                      <div className="font-mono text-[11px] text-muted-foreground">{p.sku}</div>
                    </div>
                  ),
                },
                {
                  key: "category",
                  header: t("console.ext.common.category"),
                  render: (p) => <span className="text-xs">{p.category}</span>,
                },
                {
                  key: "stock",
                  header: t("console.ext.products.inventory"),
                  align: "right",
                  render: (p) => {
                    const inv = stockMap.get(p.product_id);
                    return <span className="font-mono text-xs">{inv ? formatNumber(inv.available) : "—"}</span>;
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
                  key: "status",
                  header: t("common.status"),
                  render: (p) => {
                    const state = p.publish_state || (p.active ? "published" : "draft");
                    return <Badge tone={statusTone(state)}>{formatStatusLabel(state)}</Badge>;
                  },
                },
              ]}
            />
          )}
        </CardBody>
      </Card>
    </div>
  );
}
