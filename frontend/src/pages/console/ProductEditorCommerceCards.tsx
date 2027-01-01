// [LAYER: UI]
import type { FormEvent } from "react";
import { DollarSign, Package, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field, Input, Select } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useI18n } from "@/i18n/context";
import { generateSkuFromTitle } from "@/lib/marketplace-metadata";
import type { CmsSupplierRecord, InventoryLevelRecord } from "@/types/galx";

interface ProductEditorCommerceCardsProps {
  isEditMode: boolean;
  currency?: string;
  title: string;
  priceDollars: string;
  onPriceDollarsChange: (v: string) => void;
  compareAtDollars: string;
  onCompareAtDollarsChange: (v: string) => void;
  costDollars: string;
  onCostDollarsChange: (v: string) => void;
  discountPct: number | null;
  profitStats: { profit: number; margin: number } | null;
  sku: string;
  onSkuChange: (v: string) => void;
  initialStock: string;
  onInitialStockChange: (v: string) => void;
  currentStock: InventoryLevelRecord | null;
  supplierId: string;
  onSupplierIdChange: (v: string) => void;
  suppliers: CmsSupplierRecord[];
  formErrors: Record<string, string>;
  existingSku?: string;
  stockModalOpen: boolean;
  onOpenStockModal: () => void;
  onCloseStockModal: () => void;
  stockDelta: string;
  onStockDeltaChange: (v: string) => void;
  stockReason: string;
  onStockReasonChange: (v: string) => void;
  stockError?: string | null;
  busy: boolean;
  onSubmitStockAdjust: (e: FormEvent) => void;
}

export function ProductEditorCommerceCards({
  isEditMode,
  currency = "USD",
  title,
  priceDollars,
  onPriceDollarsChange,
  compareAtDollars,
  onCompareAtDollarsChange,
  costDollars,
  onCostDollarsChange,
  discountPct,
  profitStats,
  sku,
  onSkuChange,
  initialStock,
  onInitialStockChange,
  currentStock,
  supplierId,
  onSupplierIdChange,
  suppliers,
  formErrors,
  existingSku,
  stockModalOpen,
  onOpenStockModal,
  onCloseStockModal,
  stockDelta,
  onStockDeltaChange,
  stockReason,
  onStockReasonChange,
  stockError,
  busy,
  onSubmitStockAdjust,
}: ProductEditorCommerceCardsProps) {
  const { t, formatMoney } = useI18n();
  return (
    <>
      <Card>
        <CardHeader
          title={t("console.ext.products.pricingListingTitle")}
          description="Set your selling price, optional sale comparison price, and cost to preview margins."
          actions={<DollarSign className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
        />
        <CardBody className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label={t("console.ext.products.salePrice", { currency })} htmlFor="editor-price" required error={formErrors.price}>
              <Input
                id="editor-price"
                type="number"
                min="0"
                step="0.01"
                value={priceDollars}
                onChange={(e) => onPriceDollarsChange(e.target.value)}
                className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
              />
            </Field>
            <Field
              label={t("console.ext.products.compareAtPrice")}
              htmlFor="editor-compare-at"
              hint={discountPct ? `${discountPct}% off badge shown` : "Optional strikethrough price"}
            >
              <Input
                id="editor-compare-at"
                type="number"
                min="0"
                step="0.01"
                placeholder="39.00"
                value={compareAtDollars}
                onChange={(e) => onCompareAtDollarsChange(e.target.value)}
                className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
              />
            </Field>
            <Field label="Cost per Item" htmlFor="editor-cost" hint="For your margin preview only">
              <Input
                id="editor-cost"
                type="number"
                min="0"
                step="0.01"
                placeholder="10.00"
                value={costDollars}
                onChange={(e) => onCostDollarsChange(e.target.value)}
                className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
              />
            </Field>
          </div>

          {profitStats && (
            <div className="flex flex-wrap items-center gap-4 rounded-xl border border-border bg-muted/30 px-4 py-2.5 text-xs">
              <span>
                Estimated Profit:{" "}
                <strong className="text-foreground">{formatMoney(profitStats.profit, currency)}</strong>
              </span>
              <span>
                Margin:{" "}
                <strong
                  className={
                    profitStats.margin >= 0
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-destructive"
                  }
                >
                  {profitStats.margin}%
                </strong>
              </span>
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title={t("console.ext.products.inventory")}
          description="Track stock levels, SKU identifiers, and supplier routing."
          actions={<Package className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
        />
        <CardBody className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field
              label={t("console.ext.products.sku")}
              htmlFor="editor-sku"
              required={!isEditMode}
              error={formErrors.sku}
              hint={
                isEditMode
                  ? "SKU cannot be changed after creation."
                  : "Unique code for tracking inventory."
              }
            >
              <div className="flex gap-2">
                <Input
                  id="editor-sku"
                  disabled={isEditMode}
                  placeholder="HOODIE-BLK-001"
                  value={sku}
                  onChange={(e) => onSkuChange(e.target.value)}
                  className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
                />
                {!isEditMode && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onSkuChange(generateSkuFromTitle(title))}
                    className="min-h-11 shrink-0 sm:min-h-0"
                  >
                    <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Auto
                  </Button>
                )}
              </div>
            </Field>

            {isEditMode ? (
              <Field label="Available Inventory" htmlFor="editor-stock-readonly">
                <div className="flex gap-2">
                  <Input
                    id="editor-stock-readonly"
                    disabled
                    value={
                      currentStock
                        ? `${currentStock.available} available (${currentStock.on_hand} on hand)`
                        : "Not tracked"
                    }
                    className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={onOpenStockModal}
                    className="min-h-11 shrink-0 sm:min-h-0"
                  >
                    Adjust
                  </Button>
                </div>
              </Field>
            ) : (
              <Field label="Initial Stock Quantity" htmlFor="editor-stock">
                <Input
                  id="editor-stock"
                  type="number"
                  min="0"
                  value={initialStock}
                  onChange={(e) => onInitialStockChange(e.target.value)}
                  className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
                />
              </Field>
            )}
          </div>

          {!isEditMode && suppliers.length > 0 && (
            <Field label="Fulfillment Supplier (Optional)" htmlFor="editor-supplier">
              <Select
                id="editor-supplier"
                value={supplierId}
                onChange={(e) => onSupplierIdChange(e.target.value)}
                className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
              >
                <option value="">In-house / Self-fulfilled</option>
                {suppliers.map((sup) => (
                  <option key={sup.supplier_id} value={sup.supplier_id}>
                    {sup.name} ({sup.lead_time_days}d lead)
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </CardBody>
      </Card>

      <Modal
        open={stockModalOpen}
        onClose={onCloseStockModal}
        title={`Adjust Inventory · ${existingSku ?? ""}`}
      >
        <div
          className="space-y-4"
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              e.stopPropagation();
              onSubmitStockAdjust(e as unknown as FormEvent);
            }
          }}
        >
          <Field label="Quantity Delta (positive or negative)" htmlFor="inline-stock-delta" required>
            <Input
              id="inline-stock-delta"
              type="number"
              required
              value={stockDelta}
              onChange={(e) => onStockDeltaChange(e.target.value)}
              className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
            />
          </Field>
          <Field label={t("console.ext.common.reason")} htmlFor="inline-stock-reason" required>
            <Input
              id="inline-stock-reason"
              required
              value={stockReason}
              onChange={(e) => onStockReasonChange(e.target.value)}
              className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
            />
          </Field>
          {stockError && (
            <p role="alert" className="text-xs font-medium text-destructive">
              {stockError}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={onCloseStockModal}
              className="min-h-11 sm:min-h-0"
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="button"
              loading={busy}
              onClick={(e) => onSubmitStockAdjust(e as unknown as FormEvent)}
              className="min-h-11 sm:min-h-0"
            >
              {t("console.ext.common.apply")}
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
