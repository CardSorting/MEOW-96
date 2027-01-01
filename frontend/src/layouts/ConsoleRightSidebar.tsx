// [LAYER: UI]
import {
  BarChart3,
  Boxes,
  CreditCard,
  ExternalLink,
  Layers,
  Link2,
  Plus,
  Settings,
  Store,
  X,
} from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useI18n } from "@/i18n/context";
import { cn } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import type { CmsAppRecord } from "@/types/galx";
import { DEFAULT_BREAKDOWN, SECTION_BREAKDOWNS } from "./consoleSidebarBreakdowns";

interface ConsoleRightSidebarProps {
  activeStore: CmsAppRecord | null;
  onCreateStore: () => void;
  onCloseDrawer?: () => void;
}

function normalizeSectionKey(pathname: string): string {
  if (
    pathname.startsWith(`${ROUTES.consoleProducts}/`) &&
    pathname.endsWith("/edit")
  ) {
    return ROUTES.consoleProductNew;
  }
  const prefixes = [
    ROUTES.consoleOrders,
    ROUTES.consoleCustomers,
    ROUTES.consoleCollections,
    ROUTES.consoleSuppliers,
    ROUTES.consoleSupport,
    ROUTES.consoleMessages,
    ROUTES.consoleStorefront,
    ROUTES.consoleSettings,
    ROUTES.consoleMedia,
    ROUTES.consoleDigital,
    ROUTES.consoleMicroapps,
    ROUTES.consoleEbooks,
    ROUTES.consoleCompliance,
  ];
  for (const prefix of prefixes) {
    if (pathname.startsWith(`${prefix}/`)) return prefix;
  }
  return pathname;
}

export function ConsoleRightSidebar({
  activeStore,
  onCreateStore,
  onCloseDrawer,
}: ConsoleRightSidebarProps) {
  const { t } = useI18n();
  const location = useLocation();
  const normalizedPath = normalizeSectionKey(location.pathname);
  const breakdown = SECTION_BREAKDOWNS[normalizedPath] ?? DEFAULT_BREAKDOWN;
  const currentFullUrl = `${location.pathname}${location.search}`;
  const storeSlug = activeStore?.published?.slug ?? null;
  const isPublished = Boolean(activeStore?.published?.slug);

  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex items-center justify-between border-b border-sidebar-border px-4 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-primary/12 text-primary">
            <Layers className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <div className="text-sm font-bold leading-none text-foreground">
              {t("chrome.quickGuideTitle")}
            </div>
            <div className="mt-1 text-[11px] text-muted-foreground">
              {t("chrome.quickGuideSubtitle")}
            </div>
          </div>
        </div>
        {onCloseDrawer && (
          <button
            type="button"
            className="dispatch-tap inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-sidebar-border bg-background text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
            onClick={onCloseDrawer}
            aria-label={t("chrome.closeGuideAria")}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-3.5">
        <section aria-label={breakdown.title} className="space-y-2">
          <div className="px-1">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {breakdown.title}
            </h2>
            <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
              {breakdown.subtitle}
            </p>
          </div>
          <div className="space-y-1">
            {breakdown.options.map((opt) => {
              const Icon = opt.icon;
              const isCurrent = opt.to.includes("?")
                ? currentFullUrl === opt.to
                : location.pathname === opt.to && !location.search;
              return (
                <Link
                  key={`${opt.to}-${opt.label}`}
                  to={opt.to}
                  onClick={onCloseDrawer}
                  className={cn(
                    "group flex items-start gap-2.5 rounded-xl border px-2.5 py-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isCurrent
                      ? "border-primary/30 bg-sidebar-accent text-sidebar-accent-foreground"
                      : "border-transparent hover:border-border/70 hover:bg-muted/60",
                  )}
                >
                  <Icon
                    className={cn(
                      "mt-0.5 h-3.5 w-3.5 shrink-0",
                      isCurrent
                        ? "text-primary"
                        : "text-muted-foreground group-hover:text-foreground",
                    )}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium leading-tight text-foreground">
                      {opt.label}
                    </div>
                    <div className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                      {opt.description}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        <section aria-label={t("chrome.storeChannels")} className="space-y-2 border-t border-sidebar-border pt-4">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {t("chrome.storeChannels")}
            </h2>
            {activeStore && (
              <Badge tone={isPublished ? "success" : "neutral"}>
                {isPublished ? t("chrome.live") : t("common.draft")}
              </Badge>
            )}
          </div>

          {activeStore ? (
            <div className="space-y-2 rounded-xl border border-sidebar-border/80 bg-background/70 p-3">
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-foreground">
                  {activeStore.name}
                </div>
                <div className="truncate text-[11px] text-muted-foreground">
                  {storeSlug ? `/${storeSlug}` : activeStore.app_id}
                </div>
              </div>

              {storeSlug && (
                <div className="grid grid-cols-1 gap-1 pt-1">
                  <Link
                    to={ROUTES.storeRoot(storeSlug)}
                    onClick={onCloseDrawer}
                    className="flex items-center justify-between rounded-lg px-2 py-1.5 text-[11px] font-medium text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                  >
                    <span className="flex items-center gap-1.5">
                      <Store className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t("console.openStorefront")}</span>
                    </span>
                    <ExternalLink className="h-3 w-3 opacity-70" aria-hidden="true" />
                  </Link>
                  <Link
                    to={ROUTES.storeBio(storeSlug)}
                    onClick={onCloseDrawer}
                    className="flex items-center justify-between rounded-lg px-2 py-1.5 text-[11px] font-medium text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                  >
                    <span className="flex items-center gap-1.5">
                      <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t("store.nav.linkInBio")}</span>
                    </span>
                    <ExternalLink className="h-3 w-3 opacity-70" aria-hidden="true" />
                  </Link>
                  <Link
                    to={ROUTES.storeProducts(storeSlug)}
                    onClick={onCloseDrawer}
                    className="flex items-center justify-between rounded-lg px-2 py-1.5 text-[11px] font-medium text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                  >
                    <span className="flex items-center gap-1.5">
                      <Boxes className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t("chrome.browseCatalog")}</span>
                    </span>
                    <ExternalLink className="h-3 w-3 opacity-70" aria-hidden="true" />
                  </Link>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-sidebar-border bg-background/50 p-3 text-[11px] text-muted-foreground">
              {t("chrome.noStoreChannels")}
            </div>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full justify-center"
            onClick={() => {
              onCloseDrawer?.();
              onCreateStore();
            }}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {t("console.createStoreBtn")}
          </Button>
        </section>

        <section aria-label={t("chrome.quickAccess")} className="space-y-1.5 border-t border-sidebar-border pt-4">
          <h2 className="px-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {t("chrome.quickAccess")}
          </h2>
          <div className="grid grid-cols-2 gap-1.5">
            <Link
              to={ROUTES.consoleBilling}
              onClick={onCloseDrawer}
              className="flex items-center gap-1.5 rounded-lg border border-sidebar-border/70 bg-background/60 px-2.5 py-2 text-[11px] font-medium text-muted-foreground hover:bg-muted/70 hover:text-foreground"
            >
              <CreditCard className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
              <span className="truncate">{t("console.nav.billing")}</span>
            </Link>
            <Link
              to={ROUTES.consoleAnalytics}
              onClick={onCloseDrawer}
              className="flex items-center gap-1.5 rounded-lg border border-sidebar-border/70 bg-background/60 px-2.5 py-2 text-[11px] font-medium text-muted-foreground hover:bg-muted/70 hover:text-foreground"
            >
              <BarChart3 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{t("console.nav.analytics")}</span>
            </Link>
            <Link
              to={ROUTES.consoleSettings}
              onClick={onCloseDrawer}
              className="flex items-center gap-1.5 rounded-lg border border-sidebar-border/70 bg-background/60 px-2.5 py-2 text-[11px] font-medium text-muted-foreground hover:bg-muted/70 hover:text-foreground"
            >
              <Settings className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{t("console.nav.settings")}</span>
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
