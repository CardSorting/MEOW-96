// [LAYER: UI]
import type { LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/format";
import { Card, CardBody } from "./Card";

interface MetricStripItem {
  label: string;
  value: string;
  sub?: string;
  icon: LucideIcon;
  to?: string;
  tone?: "default" | "warning" | "success" | "destructive";
}

export function MetricStrip({
  items,
  className,
}: {
  items: MetricStripItem[];
  className?: string;
}) {
  const colsClass =
    items.length === 3
      ? "sm:grid-cols-3"
      : items.length === 2
        ? "sm:grid-cols-2"
        : "sm:grid-cols-2 xl:grid-cols-4";

  return (
    <div className={cn("grid gap-4", colsClass, className)}>
      {items.map((item) => {
        const Icon = item.icon;
        const iconStyle =
          item.tone === "warning"
            ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
            : item.tone === "success"
              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
              : item.tone === "destructive"
                ? "bg-red-500/15 text-red-700 dark:text-red-300"
                : "bg-accent text-accent-foreground";

        const body = (
          <Card className={cn("h-full transition-colors", item.to && "group-hover:border-primary/40")}>
            <CardBody className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-medium text-muted-foreground">{item.label}</div>
                <div className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                  {item.value}
                </div>
                {item.sub && (
                  <div className="mt-1 text-[11px] text-muted-foreground">{item.sub}</div>
                )}
              </div>
              <div className={cn("shrink-0 rounded-lg p-2", iconStyle)}>
                <Icon className="h-4 w-4" aria-hidden="true" />
              </div>
            </CardBody>
          </Card>
        );

        if (item.to) {
          return (
            <Link
              key={item.label}
              to={item.to}
              className="group block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {body}
            </Link>
          );
        }

        return <div key={item.label}>{body}</div>;
      })}
    </div>
  );
}
