// [LAYER: UI]
import { useRef, type KeyboardEvent } from "react";
import type { LucideIcon } from "lucide-react";
import { NavLink } from "react-router-dom";
import { cn } from "@/lib/format";

interface ConsoleSectionNavItem {
  id: string;
  label: string;
  description?: string;
  to?: string;
  end?: boolean;
  icon?: LucideIcon;
  badge?: string | number;
  controlsId?: string;
}

export function ConsoleSectionNav({
  items,
  activeId,
  onSelect,
  ariaLabel,
  className,
}: {
  items: ConsoleSectionNavItem[];
  activeId?: string;
  onSelect?: (id: string) => void;
  ariaLabel: string;
  className?: string;
}) {
  const isTabMode = typeof onSelect === "function" && items.every((i) => !i.to);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  function handleTabKeyDown(e: KeyboardEvent<HTMLButtonElement>, idx: number) {
    if (!isTabMode || items.length === 0) return;
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % items.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + items.length) % items.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = items.length - 1;
    if (nextIdx === null) return;
    e.preventDefault();
    const target = items[nextIdx];
    if (target) {
      onSelect?.(target.id);
      tabRefs.current[nextIdx]?.focus();
    }
  }

  return (
    <nav
      aria-label={ariaLabel}
      className={cn(
        "flex items-center gap-1 overflow-x-auto rounded-xl border border-border bg-card p-1.5 shadow-2xs",
        className,
      )}
    >
      <div
        role={isTabMode ? "tablist" : undefined}
        aria-label={isTabMode ? ariaLabel : undefined}
        className="flex min-w-0 flex-wrap items-center gap-1"
      >
        {items.map((item, idx) => {
          const Icon = item.icon;
          const badgeNode =
            item.badge !== undefined && item.badge !== "" ? (
              <span className="rounded-full bg-muted px-1.5 py-0.5 font-mono text-[10px] font-semibold text-muted-foreground">
                {item.badge}
              </span>
            ) : null;

          if (item.to) {
            return (
              <NavLink
                key={item.id}
                to={item.to}
                end={item.end}
                onClick={onSelect ? () => onSelect(item.id) : undefined}
                className={({ isActive }) => {
                  const active = activeId ? activeId === item.id : isActive;
                  return cn(
                    "inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
                  );
                }}
              >
                {Icon && <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                <span>{item.label}</span>
                {badgeNode}
              </NavLink>
            );
          }

          const selected = activeId ? activeId === item.id : idx === 0;
          return (
            <button
              key={item.id}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              id={`section-tab-${item.id}`}
              type="button"
              role="tab"
              tabIndex={selected ? 0 : -1}
              aria-selected={selected}
              aria-controls={item.controlsId}
              onClick={() => onSelect?.(item.id)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                selected
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
              )}
            >
              {Icon && <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
              <span>{item.label}</span>
              {badgeNode}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
