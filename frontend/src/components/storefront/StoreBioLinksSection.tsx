// [LAYER: UI]
import {
  ArrowRight,
  ExternalLink,
  Flag,
  HelpCircle,
  MessageSquare,
  PackageSearch,
  Sparkles,
  Store,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/Badge";
import { useI18n } from "@/i18n/context";
import { ROUTES } from "@/lib/routes";
import { sanitizeExternalUrl } from "@/lib/socials";
import type { BioPageConfig, StorefrontBrandingConfig } from "@/types/galx";

export function StoreBioLinksSection({
  slug,
  headline,
  bio,
  branding,
  activeCatalogCount,
  categoryCounts,
  onReport,
}: {
  slug: string;
  headline: string;
  bio: BioPageConfig;
  branding: StorefrontBrandingConfig;
  activeCatalogCount: number;
  categoryCounts: { name: string; count: number }[];
  onReport: () => void;
}) {
  const { t } = useI18n();

  return (
    <>
      {categoryCounts.length > 0 && (
        <section className="space-y-2.5" aria-label={t("store.footer.collections")}>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("store.ext.home.shopByCategory")}
          </h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {categoryCounts.map((cat) => (
              <Link
                key={cat.name}
                to={ROUTES.storeCollections(slug, cat.name)}
                className="flex min-h-11 items-center justify-between gap-2 rounded-xl border border-border bg-card px-3.5 py-2.5 text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-accent/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="truncate font-semibold">{cat.name}</span>
                <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] tabular-nums text-muted-foreground">
                  {cat.count}
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <div className="space-y-2.5">
        {(bio.customLinks ?? [])
          .filter((l) => l.active)
          .map((lnk) => {
            const href = sanitizeExternalUrl(lnk.url);
            if (!href) return null;
            return (
              <a
                key={lnk.id}
                href={href}
                target="_blank"
                rel="ugc nofollow noopener noreferrer"
                className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-sm font-semibold text-foreground transition-colors hover:border-primary/40 hover:bg-accent/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="min-w-0">
                  <div className="truncate">{lnk.title}</div>
                  {lnk.subtitle && (
                    <div className="truncate text-xs font-normal text-muted-foreground">
                      {lnk.subtitle}
                    </div>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {lnk.badge && <Badge tone="primary">{lnk.badge}</Badge>}
                  <ExternalLink
                    className="h-3.5 w-3.5 text-muted-foreground"
                    aria-hidden="true"
                  />
                </div>
              </a>
            );
          })}

        {(bio.showStoreCatalogLink ?? true) && (
          <Link
            to={ROUTES.storeProducts(slug)}
            className="flex min-h-12 items-center justify-between gap-3 rounded-xl bg-primary px-4 py-3 text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="flex min-w-0 items-center gap-3">
              <Store className="h-4 w-4 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold">
                  {t("store.ext.home.shopAll")}
                </div>
                <div className="truncate text-xs opacity-90 tabular-nums">
                  {t("store.catalog.count", { count: activeCatalogCount })}
                </div>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 shrink-0 rtl:rotate-180" aria-hidden="true" />
          </Link>
        )}

        {(branding.subscriptionTiers?.length ?? 0) > 0 && (
          <Link
            to={ROUTES.storeMessages(slug)}
            className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-primary/40 bg-accent/25 px-4 py-3 text-foreground transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="flex min-w-0 items-center gap-3">
              <Sparkles className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold">
                  {t("store.ext.feed.tiersHeading")} · {headline}
                </div>
                <div className="truncate text-[11px] text-muted-foreground">
                  {t("store.messages.subtitle")}
                </div>
              </div>
            </div>
            <ArrowRight
              className="h-3.5 w-3.5 shrink-0 text-muted-foreground rtl:rotate-180"
              aria-hidden="true"
            />
          </Link>
        )}

        <Link
          to={ROUTES.storeMessages(slug)}
          className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-foreground transition-colors hover:border-primary/40 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <div className="flex min-w-0 items-center gap-3">
            <MessageSquare className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold">
                {t("store.messages.title", { storeName: headline })}
              </div>
              <div className="truncate text-[11px] text-muted-foreground">
                {t("store.messages.subtitle")}
              </div>
            </div>
          </div>
          <ArrowRight
            className="h-3.5 w-3.5 shrink-0 text-muted-foreground rtl:rotate-180"
            aria-hidden="true"
          />
        </Link>

        {(bio.showSupportLink ?? true) && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Link
              to={ROUTES.storeTrack(slug)}
              className="flex min-h-11 items-center justify-between gap-2 rounded-xl border border-border bg-card px-3.5 py-2.5 text-foreground transition-colors hover:border-primary/40 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <PackageSearch className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold">
                    {t("store.kb.orderLookupBtn")}
                  </div>
                  <div className="truncate text-[11px] text-muted-foreground">
                    {t("store.ext.home.trustTrackedSub")}
                  </div>
                </div>
              </div>
              <ArrowRight
                className="h-3.5 w-3.5 shrink-0 text-muted-foreground rtl:rotate-180"
                aria-hidden="true"
              />
            </Link>
            <Link
              to={ROUTES.storePage(slug, "faq")}
              className="flex min-h-11 items-center justify-between gap-2 rounded-xl border border-border bg-card px-3.5 py-2.5 text-foreground transition-colors hover:border-primary/40 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <HelpCircle className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="truncate text-xs font-semibold">
                    {t("store.ext.helpPolicies")}
                  </div>
                  <div className="truncate text-[11px] text-muted-foreground">
                    {t("store.footer.supportKb")}
                  </div>
                </div>
              </div>
              <ArrowRight
                className="h-3.5 w-3.5 shrink-0 text-muted-foreground rtl:rotate-180"
                aria-hidden="true"
              />
            </Link>
          </div>
        )}

        <div className="pt-1 text-center">
          <button
            type="button"
            onClick={onReport}
            className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-muted-foreground hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Flag className="h-3.5 w-3.5" aria-hidden="true" />
            {t("store.bio.reportLink")}
          </button>
        </div>
      </div>
    </>
  );
}
