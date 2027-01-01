// [LAYER: UI]
import { Check, Copy, ExternalLink, Pencil, QrCode, Trash2 } from "lucide-react";
import { resolveBackendPath } from "@/api/http";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/StateViews";
import { useI18n } from "@/i18n/context";
import { buildBrandedShortUrl, buildTrackedRedirectPath } from "@/lib/short-links";
import type { CmsSiteAnalyticsRecord, ShortLinkRecord } from "@/types/galx";

interface ShortLinksListCardProps {
  links: ShortLinkRecord[];
  filteredLinks: ShortLinkRecord[];
  analytics: CmsSiteAnalyticsRecord | null;
  liveSlug: string;
  activeSlug: string | null;
  publishedSlug?: string;
  customDomain: string;
  copiedId: string | null;
  onResetFilters: () => void;
  onCopy: (id: string, shortUrl: string) => void;
  onEdit: (link: ShortLinkRecord) => void;
  onOpenQr: (link: ShortLinkRecord) => void;
  onDelete: (link: ShortLinkRecord) => void;
}

export function ShortLinksListCard({
  links,
  filteredLinks,
  analytics,
  liveSlug,
  activeSlug,
  publishedSlug,
  customDomain,
  copiedId,
  onResetFilters,
  onCopy,
  onEdit,
  onOpenQr,
  onDelete,
}: ShortLinksListCardProps) {
  const { t, formatDate } = useI18n();
  return (
    <Card>
      <CardHeader
        title={t("console.nav.links")}
        description={t("console.ext.creator.linksSubtitle")}
      />
      <CardBody className="p-0">
        {links.length === 0 ? (
          <div className="p-6">
            <EmptyState
              headingLevel="h3"
              title="No short links created yet"
              description="Use the form above to shorten your first URL with automatic tracking."
            />
          </div>
        ) : filteredLinks.length === 0 ? (
          <div className="p-6">
            <EmptyState
              headingLevel="h3"
              title="No short links match your filters"
              description="Clear your search query or switch back to All channels."
              action={
                <Button
                  variant="outline"
                  size="sm"
                  onClick={onResetFilters}
                  className="min-h-11 sm:min-h-0"
                >
                  {t("console.ext.common.clearFilters")}
                </Button>
              }
            />
          </div>
        ) : (
          <>
            {/* Mobile touch-friendly cards */}
            <div className="divide-y divide-border md:hidden">
              {filteredLinks.map((lnk) => {
                const brandedUrl = buildBrandedShortUrl(lnk.code, liveSlug, customDomain);
                const clicks = analytics?.link_clicks?.[lnk.id] ?? 0;
                const redirectHref = resolveBackendPath(
                  buildTrackedRedirectPath(activeSlug || liveSlug, lnk.id, lnk.channel),
                );
                return (
                  <div key={lnk.id} className="space-y-3 p-4">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-semibold text-foreground">
                          {lnk.title}
                        </span>
                        <Badge>{lnk.channel}</Badge>
                        <Badge tone="primary">
                          {clicks} {clicks === 1 ? "click" : "clicks"}
                        </Badge>
                      </div>
                      <div className="truncate font-mono text-xs font-medium text-primary">
                        {brandedUrl}
                      </div>
                      <div className="truncate text-xs text-muted-foreground">
                        → {lnk.destinationUrl}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {t("console.ext.common.created")} {formatDate(lnk.createdAt)}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => onCopy(lnk.id, brandedUrl)}
                        className="min-h-11 flex-1"
                      >
                        {copiedId === lnk.id ? (
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {copiedId === lnk.id ? t("common.copied") : t("common.copy")}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        aria-label={`Edit ${lnk.title}`}
                        onClick={() => onEdit(lnk)}
                        className="min-h-11 min-w-11 px-3"
                      >
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        aria-label={`QR and tracking for ${lnk.title}`}
                        onClick={() => onOpenQr(lnk)}
                        className="min-h-11 min-w-11 px-3"
                      >
                        <QrCode className="h-4 w-4" aria-hidden="true" />
                      </Button>
                      {publishedSlug && (
                        <a
                          href={redirectHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Test tracked redirect for ${lnk.title}`}
                          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-border px-3 text-xs font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <ExternalLink className="h-4 w-4" aria-hidden="true" />
                        </a>
                      )}
                      <button
                        type="button"
                        aria-label={`Delete ${lnk.title}`}
                        onClick={() => onDelete(lnk)}
                        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-border text-muted-foreground hover:bg-muted hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop table/list view */}
            <div className="hidden divide-y divide-border md:block">
              {filteredLinks.map((lnk) => {
                const brandedUrl = buildBrandedShortUrl(lnk.code, liveSlug, customDomain);
                const clicks = analytics?.link_clicks?.[lnk.id] ?? 0;
                const redirectHref = resolveBackendPath(
                  buildTrackedRedirectPath(activeSlug || liveSlug, lnk.id, lnk.channel),
                );
                return (
                  <div
                    key={lnk.id}
                    className="flex items-center justify-between gap-4 px-5 py-4"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-foreground">{lnk.title}</span>
                        <Badge>{lnk.channel}</Badge>
                        <Badge tone="primary">
                          {clicks} {clicks === 1 ? "click" : "clicks"}
                        </Badge>
                      </div>
                      <div className="truncate font-mono text-xs font-medium text-primary">
                        {brandedUrl}
                      </div>
                      <div className="truncate text-xs text-muted-foreground">
                        → {lnk.destinationUrl} · {formatDate(lnk.createdAt)}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => onCopy(lnk.id, brandedUrl)}
                      >
                        {copiedId === lnk.id ? (
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {copiedId === lnk.id ? t("common.copied") : t("common.copy")}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={`Edit ${lnk.title}`}
                        onClick={() => onEdit(lnk)}
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        aria-label={`QR and tracking for ${lnk.title}`}
                        onClick={() => onOpenQr(lnk)}
                      >
                        <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                      {publishedSlug && (
                        <a
                          href={redirectHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Test tracked redirect for ${lnk.title}`}
                          className="inline-flex h-8 items-center rounded-md border border-border px-2.5 text-xs font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      )}
                      <button
                        type="button"
                        aria-label={`Delete ${lnk.title}`}
                        onClick={() => onDelete(lnk)}
                        className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </CardBody>
    </Card>
  );
}
