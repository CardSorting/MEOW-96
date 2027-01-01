// [LAYER: UI]
import { useRef, type KeyboardEvent } from "react";
import { cn } from "@/lib/format";

interface StatusViewTabItem {
  id: string;
  label: string;
  count?: number;
  tone?: "default" | "warning" | "success" | "destructive";
}

export function StatusViewTabs({
  items,
  value,
  onChange,
  ariaLabel = "Filter views",
  className,
}: {
  items: StatusViewTabItem[];
  value: string;
  onChange: (nextId: string) => void;
  ariaLabel?: string;
  className?: string;
}) {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  function handleTabKeyDown(e: KeyboardEvent<HTMLButtonElement>, idx: number) {
    if (items.length === 0) return;
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % items.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + items.length) % items.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = items.length - 1;
    if (nextIdx === null) return;
    e.preventDefault();
    const target = items[nextIdx];
    if (target) {
      onChange(target.id);
      tabRefs.current[nextIdx]?.focus();
    }
  }

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        "flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-card p-1.5",
        className,
      )}
    >
      {items.map((item, idx) => {
        const selected = value === item.id;
        return (
          <button
            key={item.id}
            ref={(el) => {
              tabRefs.current[idx] = el;
            }}
            type="button"
            role="tab"
            tabIndex={selected ? 0 : -1}
            aria-selected={selected}
            onClick={() => onChange(item.id)}
            onKeyDown={(e) => handleTabKeyDown(e, idx)}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              selected
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <span>{item.label}</span>
            {item.count !== undefined && (
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold",
                  selected
                    ? "bg-primary-foreground/20 text-primary-foreground"
                    : item.tone === "warning" && item.count > 0
                      ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                      : item.tone === "destructive" && item.count > 0
                        ? "bg-red-500/15 text-red-700 dark:text-red-300"
                        : item.tone === "success" && item.count > 0
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                          : "bg-muted text-muted-foreground",
                )}
              >
                {item.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
