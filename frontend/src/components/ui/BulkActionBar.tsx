// [LAYER: UI]
import type { ReactNode } from "react";
import { X } from "lucide-react";
import { useI18n } from "@/i18n/context";
import { Button } from "./Button";

export function BulkActionBar({
  selectedCount,
  itemLabel,
  onClear,
  children,
}: {
  selectedCount: number;
  itemLabel?: string;
  onClear: () => void;
  children: ReactNode;
}) {
  const { t } = useI18n();
  if (selectedCount <= 0) return null;

  return (
    <div
      role="region"
      aria-label={t("ui.bulk.aria")}
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/35 bg-primary/5 px-4 py-2.5 text-xs shadow-2xs"
    >
      <div className="flex items-center gap-2.5">
        <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-primary px-2 font-mono text-[11px] font-semibold text-primary-foreground">
          {selectedCount}
        </span>
        <span className="font-medium text-foreground">
          {itemLabel
            ? `${selectedCount} ${selectedCount === 1 ? itemLabel : `${itemLabel}s`} selected`
            : t("ui.bulk.selected", { count: selectedCount })}
        </span>
        <Button type="button" size="sm" variant="ghost" onClick={onClear}>
          <X className="h-3.5 w-3.5" aria-hidden="true" />
          {t("ui.bulk.clear")}
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}
