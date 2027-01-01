// [LAYER: UI]
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Calendar,
  Copy,
  DollarSign,
  Mail,
  MessageSquare,
  Phone,
  Send,
  ShoppingBag,
} from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  getCustomerDetail,
  getCustomerStoreCredit,
  issueStoreCredit,
  parseStorefrontConfig,
  reverseStoreCredit,
} from "@/api/console";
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
import type {
  CmsCustomerRecord,
  CmsOrderRecord,
  StoreCreditBalanceRecord,
} from "@/types/galx";
import { NoStoreState } from "./NoStoreState";

export function CustomerDetailPage() {
  const { customerId: rawId } = useParams<{ customerId: string }>();
  const customerId = rawId ?? "";
  const navigate = useNavigate();
  const { activeStore, activeSlug } = useAuth();
  const { t, formatMoney, formatDate, formatNumber } = useI18n();
  const { toast } = useToast();

  const [customer, setCustomer] = useState<CmsCustomerRecord | null>(null);
  const [orders, setOrders] = useState<CmsOrderRecord[]>([]);
  const [storeCredit, setStoreCredit] = useState<StoreCreditBalanceRecord | null>(null);
  const [creditDollars, setCreditDollars] = useState("");
  const [creditReason, setCreditReason] = useState("Customer goodwill");
  const [creditBusy, setCreditBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!activeSlug || !customerId) return;
    setLoading(true);
    setError(null);
    try {
      const [res, sc] = await Promise.all([
        getCustomerDetail(activeSlug, customerId),
        getCustomerStoreCredit(activeSlug, customerId).catch(() => null),
      ]);
      setCustomer(res.customer);
      setOrders(res.orders ?? []);
      setStoreCredit(sc);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load customer profile");
    } finally {
      setLoading(false);
    }
  }, [activeSlug, customerId]);

  useEffect(() => {
    void load();
  }, [load]);

  const storeCurrency = useMemo(
    () => orders[0]?.currency || parseStorefrontConfig(activeStore ?? null).currency || "USD",
    [orders, activeStore],
  );

  if (!activeSlug) {
    return <NoStoreState description="Select a store to view customer profiles." />;
  }

  if (loading && !customer) {
    return (
      <div className="space-y-6">
        <PageHeader title="Customer Profile" description="Loading customer details and order history..." />
        <KpiGridSkeleton count={4} />
        <TableSkeleton rows={4} columns={4} />
      </div>
    );
  }

  if (error) return <ErrorState message={error} onRetry={() => void load()} />;

  if (!customer) {
    return (
      <EmptyState
        title="Customer not found"
        description={`No customer record matching "${customerId}" was found in this store.`}
        action={
          <Button variant="outline" size="sm" onClick={() => navigate(ROUTES.consoleCustomers)}>
            Back to Customers
          </Button>
        }
      />
    );
  }

  const rawOrdersCount = Number.isFinite(customer.orders_count) ? customer.orders_count : 0;
  const rawLtvCents = Number.isFinite(customer.lifetime_value_cents) ? customer.lifetime_value_cents : 0;
  const orderCount = Math.max(rawOrdersCount, orders.length);
  const aovCents = orderCount > 0 ? Math.round(rawLtvCents / orderCount) : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title={customer.name}
        description={customer.email}
        badge={<Badge tone="primary">{formatStatusLabel(customer.segment || "standard")}</Badge>}
        actions={
          <>
            <Link
              to={ROUTES.consoleCustomers}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
              {t("console.nav.customers")}
            </Link>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                void copyTextToClipboard(customer.email);
                toast({ kind: "success", title: "Customer email copied" });
              }}
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              {t("common.copy")}
            </Button>
          </>
        }
      />

      <MetricStrip
        items={[
          {
            label: t("console.ext.customers.lifetimeSpend"),
            value: formatMoney(customer.lifetime_value_cents, storeCurrency),
            sub: "Total gross spend",
            icon: DollarSign,
            tone: "success",
          },
          {
            label: t("console.ext.overview.totalOrders"),
            value: formatNumber(orderCount),
            sub: orderCount > 1 ? "Repeat buyer" : "Single or zero orders",
            icon: ShoppingBag,
          },
          {
            label: t("console.ext.overview.avgOrderValue"),
            value: formatMoney(aovCents, storeCurrency),
            sub: "Per recorded order",
            icon: DollarSign,
          },
          {
            label: t("console.ext.common.created"),
            value: formatDate(customer.created_at),
            sub: customer.customer_id,
            icon: Calendar,
          },
        ]}
      />

      <div className="grid gap-6 xl:grid-cols-12">
        <div className="space-y-6 xl:col-span-8">
          <Card>
            <CardHeader
              title={t("console.ext.customers.orderHistory")}
              description={`${formatNumber(orders.length)} recorded order(s) — click any row to inspect fulfillment & refunds`}
            />
            <CardBody className={orders.length === 0 ? "py-10" : "p-4"}>
              {orders.length === 0 ? (
                <EmptyState
                  headingLevel="h3"
                  title="No orders placed yet"
                  description="Completed storefront purchases by this customer will appear here."
                />
              ) : (
                <DataTable
                  rows={orders}
                  rowKey={(o) => o.order_id}
                  pageSize={15}
                  caption="Customer orders"
                  onRowClick={(o) => navigate(ROUTES.consoleOrderDetail(o.order_id))}
                  columns={[
                    {
                      key: "order",
                      header: t("store.account.orderId"),
                      sortable: true,
                      sortValue: (o) => o.created_at,
                      render: (o) => (
                        <div>
                          <Link
                            to={ROUTES.consoleOrderDetail(o.order_id)}
                            onClick={(e) => e.stopPropagation()}
                            className="font-mono text-xs font-semibold text-primary hover:underline"
                          >
                            {o.order_id}
                          </Link>
                          <div className="text-[11px] text-muted-foreground">
                            {formatDate(o.created_at)}
                          </div>
                        </div>
                      ),
                    },
                    {
                      key: "status",
                      header: t("common.status"),
                      render: (o) => (
                        <Badge tone={statusTone(o.status)}>{formatStatusLabel(o.status)}</Badge>
                      ),
                    },
                    {
                      key: "fulfillment",
                      header: t("console.ext.orders.fulfillment"),
                      render: (o) => (
                        <Badge tone={statusTone(o.fulfillment_status)}>
                          {formatStatusLabel(o.fulfillment_status)}
                        </Badge>
                      ),
                    },
                    {
                      key: "total",
                      header: t("store.order.total"),
                      align: "right",
                      sortable: true,
                      sortValue: (o) => o.total_cents,
                      render: (o) => (
                        <span className="font-semibold">
                          {formatMoney(o.total_cents, o.currency)}
                        </span>
                      ),
                    },
                  ]}
                />
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Store Credit Ledger"
              description={`Derived balance: ${formatMoney(storeCredit?.balance_cents ?? 0, storeCurrency)}`}
            />
            <CardBody className="space-y-4">
              <form
                className="flex flex-wrap items-end gap-3"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const cents = Math.round(Number.parseFloat(creditDollars || "0") * 100);
                  if (!Number.isFinite(cents) || cents <= 0 || !activeSlug) return;
                  setCreditBusy(true);
                  try {
                    await issueStoreCredit(activeSlug, customerId, {
                      amount_cents: cents,
                      reason: creditReason.trim() || "Customer goodwill",
                    });
                    setCreditDollars("");
                    toast({ kind: "success", title: "Store credit issued" });
                    await load();
                  } catch (err) {
                    toast({
                      kind: "error",
                      title: err instanceof Error ? err.message : "Could not issue credit",
                    });
                  } finally {
                    setCreditBusy(false);
                  }
                }}
              >
                <div className="w-32">
                  <label
                    htmlFor="store-credit-amount"
                    className="mb-1 block text-xs font-medium text-muted-foreground"
                  >
                    Amount ({storeCurrency})
                  </label>
                  <input
                    id="store-credit-amount"
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={creditDollars}
                    onChange={(e) => setCreditDollars(e.target.value)}
                    className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div className="min-w-44 flex-1">
                  <label
                    htmlFor="store-credit-reason"
                    className="mb-1 block text-xs font-medium text-muted-foreground"
                  >
                    {t("console.ext.common.reason")}
                  </label>
                  <input
                    id="store-credit-reason"
                    type="text"
                    required
                    value={creditReason}
                    onChange={(e) => setCreditReason(e.target.value)}
                    className="w-full rounded-md border border-border bg-background px-2.5 py-1.5 text-xs"
                  />
                </div>
                <Button type="submit" size="sm" loading={creditBusy}>
                  Issue Credit
                </Button>
              </form>

              {storeCredit && storeCredit.entries.length > 0 ? (
                <div className="space-y-2 border-t border-border pt-3">
                  {storeCredit.entries.map((entry) => (
                    <div
                      key={entry.entry_id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background-lighter px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-mono font-semibold">{entry.entry_id}</span> ·{" "}
                        <Badge tone="neutral">{formatStatusLabel(entry.kind)}</Badge> ·{" "}
                        <span>{entry.reason}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold">
                          {entry.amount_cents >= 0 ? "+" : ""}
                          {formatMoney(entry.amount_cents, storeCurrency)}
                        </span>
                        {entry.kind !== "reversal" && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={creditBusy}
                            onClick={async () => {
                              if (!activeSlug) return;
                              setCreditBusy(true);
                              try {
                                await reverseStoreCredit(activeSlug, entry.entry_id, {
                                  reason: "Merchant reversal",
                                });
                                toast({ kind: "success", title: "Entry reversed" });
                                await load();
                              } catch (err) {
                                toast({
                                  kind: "error",
                                  title: err instanceof Error ? err.message : "Reversal failed",
                                });
                              } finally {
                                setCreditBusy(false);
                              }
                            }}
                          >
                            Reverse
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-muted-foreground">
                  No store credit ledger entries recorded yet.
                </div>
              )}
            </CardBody>
          </Card>
        </div>

        <div className="space-y-6 xl:col-span-4">
          <Card>
            <CardHeader title="Contact &amp; Identity" />
            <CardBody className="space-y-3 text-xs">
              <div className="flex items-center gap-2 text-foreground">
                <Mail className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                <span className="truncate">{customer.email}</span>
              </div>
              {customer.phone && (
                <div className="flex items-center gap-2 text-foreground">
                  <Phone className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                  <span>{customer.phone}</span>
                </div>
              )}
              <div className="rounded-lg border border-border bg-background-lighter p-2.5 font-mono text-[11px] text-muted-foreground">
                ID: {customer.customer_id}
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Quick Communication" />
            <CardBody className="space-y-2">
              <Link
                to={ROUTES.consoleMessages}
                className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-foreground hover:bg-muted/60"
              >
                <Send className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                {t("console.nav.messages")}
              </Link>
              <Link
                to={ROUTES.consoleSupport}
                className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-foreground hover:bg-muted/60"
              >
                <MessageSquare className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                {t("console.nav.support")}
              </Link>
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}
