// [LAYER: UI]
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useI18n } from "@/i18n/context";
import { getDeviceProfile } from "@/lib/device-profile";
import { Button } from "./Button";

function useIsDesktopMd(): boolean {
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(min-width: 768px)").matches
      : true,
  );
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(min-width: 768px)");
    const onChange = () => setIsDesktop(mq.matches);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return isDesktop;
}

interface DataColumn<T> {
  key: string;
  header: string;
  align?: "left" | "right";
  sortable?: boolean;
  sortValue?: (row: T) => string | number;
  render: (row: T) => ReactNode;
}

type SortDir = "asc" | "desc" | null;

export function DataTable<T>({
  rows,
  columns,
  rowKey,
  onRowClick,
  caption,
  pageSize,
  emptyState,
  mobileCardRender,
}: {
  rows: T[];
  columns: DataColumn<T>[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  caption?: string;
  pageSize?: number;
  emptyState?: ReactNode;
  mobileCardRender?: (row: T) => ReactNode;
}) {
  const { t, meta } = useI18n();
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>(null);
  const [page, setPage] = useState(0);
  const columnsRef = useRef(columns);
  columnsRef.current = columns;
  const isDesktopMd = useIsDesktopMd();

  const collator = useMemo(
    () => new Intl.Collator(meta.bcp47, { numeric: true, sensitivity: "base" }),
    [meta.bcp47],
  );

  const sortedRows = useMemo(() => {
    if (!sortKey || !sortDir) return rows;
    const col = columnsRef.current.find((c) => c.key === sortKey);
    if (!col?.sortValue) return rows;
    const extract = col.sortValue;
    return [...rows].sort((a, b) => {
      const va = extract(a);
      const vb = extract(b);
      let cmp = 0;
      if (typeof va === "number" && typeof vb === "number") {
        cmp = va - vb;
      } else {
        cmp = collator.compare(String(va), String(vb));
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
  }, [rows, sortKey, sortDir, collator]);

  const resolvedDefaultPageSize = getDeviceProfile().limits.defaultTablePageSize;
  const effectivePageSize =
    pageSize === undefined
      ? resolvedDefaultPageSize
      : pageSize > 0
        ? pageSize
        : 0;
  const totalPages =
    effectivePageSize > 0 ? Math.max(1, Math.ceil(sortedRows.length / effectivePageSize)) : 1;

  useEffect(() => {
    setPage(0);
  }, [rows.length, sortKey, sortDir]);

  const clampedPage = Math.min(page, totalPages - 1);
  const pagedRows = useMemo(() => {
    if (effectivePageSize <= 0) return sortedRows;
    const start = clampedPage * effectivePageSize;
    return sortedRows.slice(start, start + effectivePageSize);
  }, [sortedRows, effectivePageSize, clampedPage]);

  function toggleSort(col: DataColumn<T>) {
    if (!col.sortable || !col.sortValue) return;
    if (sortKey !== col.key) {
      setSortKey(col.key);
      setSortDir("asc");
    } else if (sortDir === "asc") {
      setSortDir("desc");
    } else {
      setSortKey(null);
      setSortDir(null);
    }
  }

  if (rows.length === 0 && emptyState) {
    return <>{emptyState}</>;
  }

  const startIdx = effectivePageSize > 0 ? clampedPage * effectivePageSize + 1 : 1;
  const endIdx =
    effectivePageSize > 0
      ? Math.min(sortedRows.length, (clampedPage + 1) * effectivePageSize)
      : sortedRows.length;

  const showMobileCards = Boolean(mobileCardRender) && !isDesktopMd;

  return (
    <div className="space-y-3">
      {showMobileCards && mobileCardRender ? (
        <div className="space-y-2.5">
          {pagedRows.map((row) => (
            <div key={rowKey(row)}>{mobileCardRender(row)}</div>
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full border-collapse text-start text-sm">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead>
            <tr className="border-b border-border bg-muted/40 text-xs font-medium text-muted-foreground">
              {columns.map((col) => {
                const isSorted = sortKey === col.key && sortDir !== null;
                const ariaSort = col.sortable && col.sortValue
                  ? isSorted
                    ? sortDir === "asc"
                      ? "ascending"
                      : "descending"
                    : "none"
                  : undefined;

                return (
                  <th
                    key={col.key}
                    scope="col"
                    aria-sort={ariaSort}
                    className={`px-4 py-3 ${col.align === "right" ? "text-end" : "text-start"}`}
                  >
                    {col.sortable && col.sortValue ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(col)}
                        className={`inline-flex items-center gap-1 rounded px-1 py-0.5 font-medium transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer ${
                          col.align === "right" ? "flex-row-reverse" : ""
                        }`}
                      >
                        <span>{col.header}</span>
                        {isSorted && sortDir === "asc" ? (
                          <ArrowUp className="h-3 w-3 text-primary" aria-hidden="true" />
                        ) : isSorted && sortDir === "desc" ? (
                          <ArrowDown className="h-3 w-3 text-primary" aria-hidden="true" />
                        ) : (
                          <ArrowUpDown className="h-3 w-3 opacity-50" aria-hidden="true" />
                        )}
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {pagedRows.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length}
                  className="px-4 py-8 text-center text-xs text-muted-foreground"
                >
                  {t("ui.table.empty")}
                </td>
              </tr>
            ) : (
              pagedRows.map((row) => (
                <tr
                  key={rowKey(row)}
                  tabIndex={onRowClick ? 0 : undefined}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  onKeyDown={
                    onRowClick
                      ? (e) => {
                          if (e.target instanceof HTMLElement) {
                            const interactive = e.target.closest(
                              "a, button, input, select, textarea, [role='button'], [role='checkbox']",
                            );
                            if (interactive && interactive !== e.currentTarget) {
                              return;
                            }
                          }
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            onRowClick(row);
                          }
                        }
                      : undefined
                  }
                  className={
                    onRowClick
                      ? "cursor-pointer transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                      : undefined
                  }
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`px-4 py-3 align-middle ${
                        col.align === "right" ? "text-end" : "text-start"
                      }`}
                    >
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      )}

      {effectivePageSize > 0 && sortedRows.length > effectivePageSize && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>
            {t("ui.table.showing", { start: startIdx, end: endIdx, total: sortedRows.length })}
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={clampedPage === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
            >
              <ChevronLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
              {t("common.previous")}
            </Button>
            <span className="px-2 font-mono text-[11px]">
              {clampedPage + 1} / {totalPages}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={clampedPage >= totalPages - 1}
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
            >
              {t("common.next")}
              <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
