// [LAYER: UI]
import { Fragment, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import { useI18n } from "@/i18n/context";
import { cn } from "@/lib/format";

interface PageBreadcrumbItem {
  label: string;
  to?: string;
}

export function PageHeader({
  title,
  description,
  badge,
  actions,
  breadcrumbs,
  divider = true,
  className,
}: {
  title: string;
  description?: ReactNode;
  badge?: ReactNode;
  actions?: ReactNode;
  breadcrumbs?: PageBreadcrumbItem[];
  divider?: boolean;
  className?: string;
}) {
  const { t } = useI18n();
  return (
    <header
      className={cn(
        "space-y-2",
        divider && "border-b border-border pb-4",
        className,
      )}
    >
      {breadcrumbs && breadcrumbs.length > 0 && (
        <nav aria-label={t("store.nav.breadcrumbAria")}>
          <ol className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            {breadcrumbs.map((crumb, idx) => {
              const isLast = idx === breadcrumbs.length - 1;
              return (
                <Fragment key={`${crumb.label}-${idx}`}>
                  {idx > 0 && (
                    <ChevronRight
                      className="h-3 w-3 shrink-0 text-muted-foreground/70 rtl:rotate-180"
                      aria-hidden="true"
                    />
                  )}
                  <li>
                    {crumb.to && !isLast ? (
                      <Link
                        to={crumb.to}
                        className="rounded hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {crumb.label}
                      </Link>
                    ) : (
                      <span
                        aria-current={isLast ? "page" : undefined}
                        className={isLast ? "font-medium text-foreground" : undefined}
                      >
                        {crumb.label}
                      </span>
                    )}
                  </li>
                </Fragment>
              );
            })}
          </ol>
        </nav>
      )}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <h1 className="min-w-0 max-w-full break-words text-xl font-semibold tracking-tight text-foreground [overflow-wrap:anywhere] sm:text-2xl">
              {title}
            </h1>
            {badge}
          </div>
          {description && (
            <div className="text-xs leading-relaxed text-muted-foreground">
              {description}
            </div>
          )}
        </div>
        {actions && (
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        )}
      </div>
    </header>
  );
}
