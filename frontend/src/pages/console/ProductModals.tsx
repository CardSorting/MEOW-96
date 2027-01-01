// [LAYER: UI]
import type { FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Field, Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useI18n } from "@/i18n/context";
import type { CmsProductRecord } from "@/types/galx";

interface ProductModalsProps {
  busy: boolean;
  stockTarget: CmsProductRecord | null;
  onCloseStock: () => void;
  stockDelta: string;
  setStockDelta: (value: string) => void;
  stockReason: string;
  setStockReason: (value: string) => void;
  stockError?: string | null;
  onAdjustStock: (e: FormEvent) => Promise<void> | void;
  pendingConfirm: {
    product: CmsProductRecord;
    action: "unpublish" | "retire";
  } | null;
  onCloseConfirm: () => void;
  onConfirmLifecycle: (product: CmsProductRecord, action: "unpublish" | "retire") => Promise<void>;
  bulkMoveOpen: boolean;
  selectedCount: number;
  bulkCategory: string;
  setBulkCategory: (value: string) => void;
  categories: string[];
  onCloseBulkMove: () => void;
  onBulkMoveSubmit: (e: FormEvent) => Promise<void> | void;
}

export function ProductModals({
  busy,
  stockTarget,
  onCloseStock,
  stockDelta,
  setStockDelta,
  stockReason,
  setStockReason,
  stockError,
  onAdjustStock,
  pendingConfirm,
  onCloseConfirm,
  onConfirmLifecycle,
  bulkMoveOpen,
  selectedCount,
  bulkCategory,
  setBulkCategory,
  categories,
  onCloseBulkMove,
  onBulkMoveSubmit,
}: ProductModalsProps) {
  const { t } = useI18n();
  return (
    <>
      <Modal
        open={Boolean(stockTarget)}
        onClose={onCloseStock}
        title={`${t("console.ext.products.inventory")} · ${stockTarget?.sku ?? ""}`}
      >
        <form onSubmit={onAdjustStock} className="space-y-4">
          <Field
            label="Quantity Delta (positive or negative)"
            htmlFor="stock-delta"
            hint="Use positive numbers to add stock (e.g. 5) or negative numbers to deduct (e.g. -2)."
            required
          >
            <Input
              id="stock-delta"
              type="number"
              required
              value={stockDelta}
              onChange={(e) => setStockDelta(e.target.value)}
            />
          </Field>
          <Field label={t("console.ext.common.reason")} htmlFor="stock-reason" required>
            <Input
              id="stock-reason"
              required
              value={stockReason}
              onChange={(e) => setStockReason(e.target.value)}
            />
          </Field>
          {stockError && (
            <p role="alert" className="text-xs font-medium text-destructive">
              {stockError}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onCloseStock}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" loading={busy}>
              {t("console.ext.common.apply")}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={bulkMoveOpen}
        onClose={onCloseBulkMove}
        title={`${t("console.ext.common.category")} (${selectedCount})`}
      >
        <form onSubmit={onBulkMoveSubmit} className="space-y-4">
          <Field
            label={t("console.ext.common.category")}
            htmlFor="bulk-move-cat"
            hint="Enter a collection name or pick an existing one below."
            required
          >
            <Input
              id="bulk-move-cat"
              required
              value={bulkCategory}
              onChange={(e) => setBulkCategory(e.target.value)}
            />
          </Field>
          {categories.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setBulkCategory(cat)}
                  className="rounded-full border border-border bg-muted/50 px-2.5 py-1 text-[11px] font-medium text-foreground hover:border-primary/40 hover:bg-muted cursor-pointer"
                >
                  {cat}
                </button>
              ))}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onCloseBulkMove}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" loading={busy}>
              {t("console.ext.common.apply")}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(pendingConfirm)}
        onClose={onCloseConfirm}
        onConfirm={async () => {
          if (pendingConfirm) {
            await onConfirmLifecycle(pendingConfirm.product, pendingConfirm.action);
          }
        }}
        tone={pendingConfirm?.action === "retire" ? "destructive" : "warning"}
        title={
          pendingConfirm?.action === "retire"
            ? `${t("console.ext.common.archive")} "${pendingConfirm?.product.title}"?`
            : `${t("console.ext.common.unpublish")} "${pendingConfirm?.product.title}"?`
        }
        description={
          pendingConfirm?.action === "retire"
            ? "Retiring removes this product from active storefront listings while keeping historical order records intact."
            : "Unpublishing hides this product from customers until you publish it again."
        }
        confirmLabel={pendingConfirm?.action === "retire" ? t("console.ext.common.archive") : t("console.ext.common.unpublish")}
        loading={busy}
      />
    </>
  );
}
