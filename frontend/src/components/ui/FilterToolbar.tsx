// [LAYER: UI]
import type { ReactNode } from "react";
import { RotateCcw, Search, X } from "lucide-react";
import { useI18n } from "@/i18n/context";
import { cn } from "@/lib/format";
import { Button } from "./Button";

export function FilterToolbar({
  searchValue,
  onSearchChange,
  searchPlaceholder,
  searchAriaLabel,
  children,
  totalCount,
  filteredCount,
  hasActiveFilters,
  onResetFilters,
  className,
}: {
  searchValue?: string;
  onSearchChange?: (next: string) => void;
  searchPlaceholder?: string;
  searchAriaLabel?: string;
  children?: ReactNode;
  totalCount?: number;
  filteredCount?: number;
  hasActiveFilters?: boolean;
  onResetFilters?: () => void;
  className?: string;
}) {
  const { t } = useI18n();
  const showReset =
    Boolean(onResetFilters) &&
    (hasActiveFilters ?? Boolean(searchValue && searchValue.trim().length > 0));

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          {onSearchChange && (
            <div className="relative min-w-[220px] flex-1 max-w-sm">
              <Search
                className="pointer-events-none absolute top-2.5 start-3 h-4 w-4 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label={searchAriaLabel ?? t("ui.filter.searchAria")}
                placeholder={searchPlaceholder ?? t("common.search")}
                value={searchValue ?? ""}
                onChange={(e) => onSearchChange(e.target.value)}
                className="h-9 w-full rounded-lg border border-input bg-background-lightest ps-9 pe-8 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              {searchValue && searchValue.length > 0 && (
                <button
                  type="button"
                  aria-label={t("ui.filter.clearSearch")}
                  onClick={() => onSearchChange("")}
                  className="absolute top-1.5 end-1.5 inline-flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          )}
          {children}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {typeof totalCount === "number" && typeof filteredCount === "number" && (
            <span className="text-xs text-muted-foreground">
              {filteredCount === totalCount
                ? t("ui.filter.totalCount", { count: totalCount })
                : t("ui.filter.showingCount", { filtered: filteredCount, total: totalCount })}
            </span>
          )}
          {showReset && onResetFilters && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onResetFilters}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              {t("ui.filter.clearFilters")}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
