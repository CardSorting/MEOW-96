// [LAYER: UI]
import { Boxes, ChevronRight, Copy, ExternalLink } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { useI18n } from "@/i18n/context";
import { resolveCdnImageUrl } from "@/lib/cdn";
import { cn } from "@/lib/format";
import {
  getEffectivePublishState,
  isProductPublished,
  isProductRetired,
} from "@/lib/product-editor-helpers";
import { ROUTES } from "@/lib/routes";
import type {
  CmsCustomerRecord,
  CmsOrderRecord,
  CmsProductRecord,
  InventoryLevelRecord,
} from "@/types/galx";

export function OrderMobileCard({
  order,
  customer,
}: {
  order: CmsOrderRecord;
  customer?: CmsCustomerRecord;
}) {
  const { formatMoney, formatDate } = useI18n();
  const itemCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const buyerLabel = customer?.name || order.customer_id;

  return (
    <Link
      to={ROUTES.consoleOrderDetail(order.order_id)}
      className="block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Card className="transition-colors hover:border-primary/40 active:bg-muted/30">
        <CardBody className="space-y-2.5 p-4">
          <div className="flex items-start justify-between gap-2.5">
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold text-foreground">{buyerLabel}</div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-muted-foreground">
                <span className="truncate font-mono font-medium text-primary">
                  #{order.order_id}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {itemCount} {itemCount === 1 ? "item" : "items"}
                </span>
                <span aria-hidden="true">·</span>
                <span>{formatDate(order.created_at)}</span>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <span className="text-sm font-semibold tabular-nums text-foreground">
                {formatMoney(order.total_cents, order.currency)}
              </span>
              <ChevronRight
                className="h-4 w-4 text-muted-foreground rtl:rotate-180"
                aria-hidden="true"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={statusTone(order.payment_status)}>
              {formatStatusLabel(order.payment_status)}
            </Badge>
            <Badge tone={statusTone(order.fulfillment_status)}>
              {formatStatusLabel(order.fulfillment_status)}
            </Badge>
            {order.delivery_method === "local_courier_uber" && (
              <Badge tone="primary">Local Courier</Badge>
            )}
            {order.delivery_method === "local_delivery_self" && (
              <Badge tone="success">Own-Fleet Local</Badge>
            )}
            {order.delivery_method === "local_pickup" && (
              <Badge tone="warning">Store Pickup</Badge>
            )}
          </div>
        </CardBody>
      </Card>
    </Link>
  );
}

export function ProductMobileCard({
  product,
  inventory,
  selected,
  liveSlug,
  onToggleSelect,
  onOpenStock,
  onEdit,
  onPublish,
  onRequestUnpublish,
  onRequestRetire,
}: {
  product: CmsProductRecord;
  inventory?: InventoryLevelRecord;
  selected: boolean;
  liveSlug?: string;
  onToggleSelect: (checked: boolean) => void;
  onOpenStock: () => void;
  onEdit: () => void;
  onPublish: () => void;
  onRequestUnpublish: () => void;
  onRequestRetire: () => void;
}) {
  const { t, formatMoney, formatNumber } = useI18n();
  const thumb = resolveCdnImageUrl(product.media?.[0]?.url);
  const state = getEffectivePublishState(product);
  const isPublished = isProductPublished(product);
  const isRetired = isProductRetired(product);
  const isLowStock = inventory !== undefined && inventory.available <= inventory.reorder_point;

  return (
    <Card>
      <CardBody className="space-y-3 p-4">
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex min-w-0 flex-1 items-start gap-2.5">
            <label className="-ms-2 -mt-1 inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center cursor-pointer">
              <input
                type="checkbox"
                // meow-trust-ignore: SEC-102 reason="JSX aria-label string, not SQL" owner="@platform-sec"
                aria-label={`Select ${product.title}`}
                checked={selected}
                onChange={(e) => onToggleSelect(e.target.checked)}
                className="h-4 w-4 rounded border-input"
              />
            </label>
            {thumb ? (
              <img
                src={thumb}
                alt={product.title}
                className="h-12 w-12 shrink-0 rounded-lg border border-border object-cover"
              />
            ) : (
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/40 text-muted-foreground">
                <Boxes className="h-5 w-5" aria-hidden="true" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <Link
                to={ROUTES.consoleProductEdit(product.product_id)}
                className="block truncate text-sm font-semibold text-foreground hover:text-primary hover:underline"
              >
                {product.title}
              </Link>
              <div className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
                {product.sku} · {product.category || "General"}
              </div>
            </div>
          </div>
          <Badge tone={statusTone(state)} className="shrink-0">
            {formatStatusLabel(state)}
          </Badge>
        </div>

        <div className="flex items-center justify-between gap-2 rounded-lg bg-muted/35 px-3 py-2 text-xs">
          <span className="font-semibold tabular-nums text-foreground">
            {formatMoney(product.price_cents, product.currency)}
          </span>
          <button
            type="button"
            onClick={onOpenStock}
            className={cn(
              "inline-flex min-h-[32px] items-center rounded-md px-2 font-mono text-xs font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
              isLowStock
                ? "bg-amber-500/15 text-amber-800 dark:text-amber-300"
                : "text-primary",
            )}
          >
            {t("console.ext.products.inventory")}: {inventory ? formatNumber(inventory.available) : "—"}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-border pt-2.5">
          <Button
            variant="outline"
            size="sm"
            className="min-h-[40px] flex-1"
            onClick={onEdit}
          >
            {t("common.edit")}
          </Button>
          {!isRetired &&
            (!isPublished ? (
              <Button size="sm" className="min-h-[40px] flex-1" onClick={onPublish}>
                {t("console.ext.common.publish")}
              </Button>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                className="min-h-[40px] flex-1"
                onClick={onRequestUnpublish}
              >
                {t("console.ext.common.unpublish")}
              </Button>
            ))}
          {liveSlug && isPublished && (
            <Link
              to={ROUTES.storeProductDetail(liveSlug, product.slug || product.product_id)}
              aria-label={t("console.ext.common.viewOnStorefront")}
              className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-md border border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </Link>
          )}
          {!isRetired && (
            <Button
              variant="ghost"
              size="sm"
              className="min-h-[40px]"
              onClick={onRequestRetire}
            >
              {t("console.ext.common.archive")}
            </Button>
          )}
        </div>
      </CardBody>
    </Card>
  );
}

export function CustomerMobileCard({
  customer,
  initials,
  badgeTone,
  storeCurrency,
  onCopyEmail,
}: {
  customer: CmsCustomerRecord;
  initials: string;
  badgeTone: "primary" | "success" | "warning" | "neutral";
  storeCurrency: string;
  onCopyEmail: (email: string) => void;
}) {
  const { t, formatMoney, formatDate, formatNumber } = useI18n();
  return (
    <Card>
      <CardBody className="space-y-3 p-4">
        <div className="flex items-start justify-between gap-2.5">
          <Link
            to={ROUTES.consoleCustomerDetail(customer.customer_id)}
            className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-primary/20 bg-primary/10 text-xs font-bold text-primary">
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold text-foreground">{customer.name}</div>
              <div className="truncate text-xs text-muted-foreground">{customer.email}</div>
            </div>
          </Link>
          <Badge tone={badgeTone} className="shrink-0">
            {formatStatusLabel(customer.segment || "standard")}
          </Badge>
        </div>

        <div className="flex items-center justify-between gap-2 rounded-lg bg-muted/35 px-3 py-2 text-xs">
          <div className="min-w-0 text-muted-foreground">
            <span className="font-medium text-foreground">{formatNumber(customer.orders_count)}</span>{" "}
            {t("console.nav.orders")} · {formatDate(customer.created_at)}
          </div>
          <span className="shrink-0 font-semibold tabular-nums text-foreground">
            {formatMoney(customer.lifetime_value_cents, storeCurrency)}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <Link
            to={ROUTES.consoleCustomerDetail(customer.customer_id)}
            className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-md border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span>{t("console.ext.common.view")}</span>
            <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
          </Link>
          <button
            type="button"
            aria-label={`Copy email for ${customer.name}`}
            onClick={() => onCopyEmail(customer.email)}
            className="inline-flex min-h-[40px] min-w-[44px] items-center justify-center rounded-md border border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
          >
            <Copy className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </CardBody>
    </Card>
  );
}
