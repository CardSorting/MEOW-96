// [LAYER: UI]
import { DollarSign, Gift, Link2, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Field, Input, Select } from "@/components/ui/Input";
import { useI18n } from "@/i18n/context";
import {
  QUICK_PRICE_PRESETS_CENTS,
  resolveListingPreview,
  type DigitalPricingMode,
  type DigitalPricingState,
  type ListingPublishStatus,
} from "@/lib/digital-listing";
import { cn } from "@/lib/format";
import type { CmsProductRecord } from "@/types/galx";

export function DigitalPricingCard({
  idPrefix,
  value,
  onChange,
  products,
  currency = "USD",
  itemLabel = "item",
  showStatus = true,
  allowFree = true,
}: {
  idPrefix: string;
  value: DigitalPricingState;
  onChange: (next: DigitalPricingState) => void;
  products: CmsProductRecord[];
  currency?: string;
  itemLabel?: string;
  showStatus?: boolean;
  allowFree?: boolean;
}) {
  const { t, formatMoney } = useI18n();
  const preview = resolveListingPreview(value, products, currency);

  const modes: Array<{
    id: DigitalPricingMode;
    title: string;
    subtitle: string;
    icon: typeof DollarSign;
  }> = [
    {
      id: "create_new",
      title: t("console.ext.products.forSaleNew"),
      subtitle: "Set a price & auto-list in your store",
      icon: DollarSign,
    },
    {
      id: "existing",
      title: t("console.ext.products.linkExisting"),
      subtitle: "Attach to a catalog listing",
      icon: Link2,
    },
    ...(allowFree
      ? [
          {
            id: "free" as const,
            title: t("console.ext.products.postFree"),
            subtitle: "Open-access at $0.00",
            icon: Gift,
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-foreground">
            {t("console.ext.products.pricingListingTitle")}
          </div>
          <p className="text-[11px] text-muted-foreground">
            {t("console.ext.products.pricingListingDesc", { item: itemLabel })}
          </p>
        </div>
        <Badge tone={preview.tone}>{preview.badgeText}</Badge>
      </div>

      <div
        role="radiogroup"
        aria-label={t("console.ext.products.pricingListingTitle")}
        className={cn("grid gap-2", allowFree ? "sm:grid-cols-3" : "sm:grid-cols-2")}
      >
        {modes.map((m) => {
          const Icon = m.icon;
          const selected = value.mode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange({ ...value, mode: m.id })}
              className={cn(
                "flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                selected
                  ? "border-primary bg-primary/8 shadow-xs"
                  : "border-border bg-card hover:bg-muted/50",
              )}
            >
              <div
                className={cn(
                  "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg",
                  selected ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
                )}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-foreground">{m.title}</div>
                <div className="text-[11px] text-muted-foreground">{m.subtitle}</div>
              </div>
            </button>
          );
        })}
      </div>

      {value.mode === "create_new" && (
        <div className="space-y-3 pt-1">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label={t("console.ext.products.salePrice", { currency })} htmlFor={`${idPrefix}-price`} required>
              <Input
                id={`${idPrefix}-price`}
                type="text"
                inputMode="decimal"
                value={value.priceDollars}
                onChange={(e) => onChange({ ...value, priceDollars: e.target.value })}
                placeholder="9.99"
                required
              />
            </Field>
            <Field
              label={t("console.ext.products.compareAtPrice")}
              htmlFor={`${idPrefix}-compare`}
              hint={preview.discountPct ? `${preview.discountPct}% OFF badge` : t("common.optional")}
            >
              <Input
                id={`${idPrefix}-compare`}
                type="text"
                inputMode="decimal"
                value={value.compareAtDollars}
                onChange={(e) => onChange({ ...value, compareAtDollars: e.target.value })}
                placeholder="19.99"
              />
            </Field>
            {showStatus && (
              <Field label={t("console.ext.products.storefrontVisibility")} htmlFor={`${idPrefix}-status`}>
                <Select
                  id={`${idPrefix}-status`}
                  value={value.status}
                  onChange={(e) =>
                    onChange({ ...value, status: e.target.value as ListingPublishStatus })
                  }
                >
                  <option value="published">{t("console.ext.products.publishedLive")}</option>
                  <option value="draft">{t("console.ext.products.draftHidden")}</option>
                </Select>
              </Field>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-muted-foreground">{t("console.ext.products.quickPrice")}</span>
            {QUICK_PRICE_PRESETS_CENTS.map((cents) => {
              const active = preview.effectivePriceCents === cents;
              return (
                <button
                  key={cents}
                  type="button"
                  onClick={() => onChange({ ...value, priceDollars: (cents / 100).toFixed(2) })}
                  className={cn(
                    "cursor-pointer rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-card text-foreground hover:bg-muted",
                  )}
                >
                  {formatMoney(cents, currency)}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {value.mode === "existing" && (
        <div className="grid gap-3 pt-1 sm:grid-cols-2">
          <Field label={t("console.ext.products.linkedStoreProduct")} htmlFor={`${idPrefix}-existing-prod`} required>
            <Select
              id={`${idPrefix}-existing-prod`}
              value={value.productId}
              onChange={(e) => onChange({ ...value, productId: e.target.value })}
              required
            >
              <option value="">{t("console.ext.products.selectStoreProduct")}</option>
              {products.map((p) => (
                <option key={p.product_id} value={p.product_id}>
                  {p.title} · {p.price_cents === 0 ? t("store.checkout.free") : formatMoney(p.price_cents, p.currency)} ({p.sku})
                </option>
              ))}
            </Select>
          </Field>
          {showStatus && (
            <Field label={t("console.ext.common.visibility")} htmlFor={`${idPrefix}-status-ex`}>
              <Select
                id={`${idPrefix}-status-ex`}
                value={value.status}
                onChange={(e) =>
                  onChange({ ...value, status: e.target.value as ListingPublishStatus })
                }
              >
                <option value="published">{t("console.ext.products.publishedLive")}</option>
                <option value="draft">{t("console.ext.products.draftHidden")}</option>
              </Select>
            </Field>
          )}
        </div>
      )}

      {value.mode === "free" && showStatus && (
        <div className="grid gap-3 pt-1 sm:grid-cols-2">
          <Field label={t("console.ext.common.visibility")} htmlFor={`${idPrefix}-status-free`}>
            <Select
              id={`${idPrefix}-status-free`}
              value={value.status}
              onChange={(e) =>
                onChange({ ...value, status: e.target.value as ListingPublishStatus })
              }
            >
              <option value="published">{t("console.ext.products.publishedFree")}</option>
              <option value="draft">{t("console.ext.products.draftHidden")}</option>
            </Select>
          </Field>
        </div>
      )}

      <div className="flex items-center gap-2 rounded-lg border border-border/70 bg-card px-3 py-2 text-[11px] text-muted-foreground">
        <Sparkles className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
        <span>{preview.detailText}</span>
      </div>
    </div>
  );
}
