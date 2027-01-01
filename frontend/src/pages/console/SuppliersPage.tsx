// [LAYER: UI]
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Boxes, Clock, Plus, Truck } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { createSupplier, getOpsOverview } from "@/api/console";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { DataTable } from "@/components/ui/DataTable";
import { FilterToolbar } from "@/components/ui/FilterToolbar";
import { Field, Input } from "@/components/ui/Input";
import { MetricStrip } from "@/components/ui/MetricStrip";
import { Modal } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/PageHeader";
import { TableSkeleton } from "@/components/ui/Skeleton";
import {
  CapabilityNotice,
  EmptyState,
  ErrorState,
} from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import { getGapsForSurface } from "@/lib/backend-gaps";
import { ROUTES } from "@/lib/routes";
import type { CmsProductRecord, CmsSupplierRecord } from "@/types/galx";
import { NoStoreState } from "./NoStoreState";

export function SuppliersPage() {
  const { activeSlug } = useAuth();
  const { t, formatNumber } = useI18n();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [suppliers, setSuppliers] = useState<CmsSupplierRecord[]>([]);
  const [products, setProducts] = useState<CmsProductRecord[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [leadDays, setLeadDays] = useState("5");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!activeSlug) return;
    setLoading(true);
    setError(null);
    try {
      const overview = await getOpsOverview(activeSlug);
      setSuppliers(overview.suppliers ?? []);
      setProducts(overview.products ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load suppliers");
    } finally {
      setLoading(false);
    }
  }, [activeSlug]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return suppliers;
    return suppliers.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.contact_email.toLowerCase().includes(q) ||
        (s.status ?? "active").toLowerCase().includes(q),
    );
  }, [suppliers, search]);

  const stats = useMemo(() => {
    const avgLead =
      suppliers.length > 0
        ? Math.round(suppliers.reduce((sum, s) => sum + s.lead_time_days, 0) / suppliers.length)
        : 0;
    const linked = products.filter((p) => Boolean(p.supplier_id)).length;
    return { avgLead, linked };
  }, [suppliers, products]);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!activeSlug) return;
    setBusy(true);
    try {
      const created = await createSupplier(activeSlug, {
        name: name.trim(),
        contact_email: email.trim(),
        lead_time_days: Number.parseInt(leadDays || "5", 10) || 5,
      });
      setSuppliers((prev) => [
        created,
        ...prev.filter((s) => s.supplier_id !== created.supplier_id),
      ]);
      toast({ kind: "success", title: "Supplier registered" });
      setCreateOpen(false);
      setName("");
      setEmail("");
    } catch (err) {
      toast({
        kind: "error",
        title: "Failed to register supplier",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  const gap = getGapsForSurface("console").find((g) => g.id === "merchant-supplier-update");

  if (!activeSlug) {
    return <NoStoreState description="Select a store to manage suppliers and product sources." />;
  }

  if (loading && suppliers.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader
          title={t("console.page.suppliers")}
          description={t("console.ext.suppliers.subtitle")}
        />
        <TableSkeleton rows={4} columns={4} label={t("common.loading")} />
      </div>
    );
  }

  if (error) return <ErrorState message={error} onRetry={() => void load()} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("console.page.suppliers")}
        description={t("console.ext.suppliers.subtitle")}
        badge={<Badge tone="neutral">{formatNumber(suppliers.length)}</Badge>}
        actions={
          <Button size="sm" onClick={() => setCreateOpen(true)} className="min-h-11 sm:min-h-0">
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {t("console.ext.suppliers.newSupplier")}
          </Button>
        }
      />

      {gap && <CapabilityNotice gap={gap} />}

      {suppliers.length > 0 && (
        <MetricStrip
          items={[
            {
              label: "Registered Suppliers",
              value: String(suppliers.length),
              sub: "Active sourcing partners",
              icon: Truck,
            },
            {
              label: "Average Lead Time",
              value: `${stats.avgLead} days`,
              sub: "Across all vendors",
              icon: Clock,
            },
            {
              label: "Linked Catalog Products",
              value: String(stats.linked),
              sub: "Assigned to a supplier",
              icon: Boxes,
            },
          ]}
        />
      )}

      {suppliers.length > 0 && (
        <FilterToolbar
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Filter suppliers by name or email…"
          searchAriaLabel="Search suppliers"
          totalCount={suppliers.length}
          filteredCount={filtered.length}
          hasActiveFilters={Boolean(search.trim())}
          onResetFilters={() => setSearch("")}
        />
      )}

      {suppliers.length === 0 ? (
        <EmptyState
          title="No suppliers registered"
          description="Register suppliers to track sourcing partners and lead times for your catalog."
          action={
            <Button size="sm" onClick={() => setCreateOpen(true)} className="min-h-11 sm:min-h-0">
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {t("console.ext.suppliers.newSupplier")}
            </Button>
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
        <DataTable
          rows={filtered}
          rowKey={(s) => s.supplier_id}
          pageSize={20}
          caption="Store suppliers"
          onRowClick={(s) => navigate(ROUTES.consoleSupplierDetail(s.supplier_id))}
          mobileCardRender={(s) => {
            const linkedCount = products.filter((p) => p.supplier_id === s.supplier_id).length;
            return (
              <Card>
                <CardBody className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-foreground">{s.name}</div>
                      <div className="truncate text-xs text-muted-foreground">
                        {s.contact_email}
                      </div>
                    </div>
                    <Badge tone={statusTone(s.status)}>{formatStatusLabel(s.status)}</Badge>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>
                      {s.lead_time_days} {s.lead_time_days === 1 ? "day" : "days"} lead time
                    </span>
                    <span>
                      {linkedCount} {linkedCount === 1 ? "linked product" : "linked products"}
                    </span>
                  </div>
                  <Link
                    to={ROUTES.consoleSupplierDetail(s.supplier_id)}
                    className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Open Supplier Profile
                  </Link>
                </CardBody>
              </Card>
            );
          }}
          columns={[
            {
              key: "name",
              header: t("console.ext.common.name"),
              sortable: true,
              sortValue: (s) => s.name,
              render: (s) => (
                <div>
                  <Link
                    to={ROUTES.consoleSupplierDetail(s.supplier_id)}
                    onClick={(e) => e.stopPropagation()}
                    className="font-medium text-foreground hover:text-primary hover:underline"
                  >
                    {s.name}
                  </Link>
                  <div className="text-xs text-muted-foreground">{s.contact_email}</div>
                </div>
              ),
            },
            {
              key: "lead",
              header: "Lead Time",
              sortable: true,
              sortValue: (s) => s.lead_time_days,
              render: (s) => <span className="text-xs">{s.lead_time_days} days</span>,
            },
            {
              key: "products",
              header: t("console.nav.products"),
              align: "right",
              render: (s) => (
                <span>{formatNumber(products.filter((p) => p.supplier_id === s.supplier_id).length)}</span>
              ),
            },
            {
              key: "status",
              header: t("common.status"),
              render: (s) => (
                <Badge tone={statusTone(s.status)}>{formatStatusLabel(s.status)}</Badge>
              ),
            },
          ]}
        />
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title={t("console.ext.suppliers.newSupplier")}>
        <form onSubmit={handleCreate} className="space-y-4">
          <Field label={t("console.ext.common.name")} htmlFor="sup-name" required>
            <Input
              id="sup-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
            />
          </Field>
          <Field label={t("store.checkout.email")} htmlFor="sup-email" required>
            <Input
              id="sup-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
            />
          </Field>
          <Field label="Lead Time (days)" htmlFor="sup-lead" required>
            <Input
              id="sup-lead"
              type="number"
              min={1}
              required
              value={leadDays}
              onChange={(e) => setLeadDays(e.target.value)}
              className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCreateOpen(false)}
              className="min-h-11 sm:min-h-0"
            >
              {t("common.cancel")}
            </Button>
            <Button type="submit" loading={busy} className="min-h-11 sm:min-h-0">
              {t("common.save")}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
