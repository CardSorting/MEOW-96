// [LAYER: UI]
import { useState } from "react";
import { ChevronDown, ChevronUp, ExternalLink, Flag, Lock, Megaphone, Unlock } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { useI18n } from "@/i18n/context";
import { resolveCdnImageUrl } from "@/lib/cdn";
import { canViewDirectMessage, type TenantViewerEntitlement } from "@/lib/creator-commerce";
import { classifyAttachmentUrl } from "@/lib/digital-listing";
import { sanitizeExternalUrl } from "@/lib/socials";
import type { ReportPreset } from "@/lib/storefront-policies";
import type { DirectMessageRecord } from "@/types/galx";

export type DmViewRecord = DirectMessageRecord & { unlocked?: boolean };

export function isRasterImageAttachment(url: string): boolean {
  return /\.(png|jpe?g|gif|webp|avif)(\?|$)/i.test(url);
}

export function StoreMessagesBroadcasts({
  storeName,
  currency,
  welcomeBanner,
  broadcasts,
  entitlement,
  hasThreadMessages,
  onUnlockBroadcast,
  onReport,
}: {
  storeName: string;
  currency: string;
  welcomeBanner?: string | null;
  broadcasts: DmViewRecord[];
  entitlement: TenantViewerEntitlement;
  hasThreadMessages: boolean;
  onUnlockBroadcast: (b: DmViewRecord) => void;
  onReport: (preset: ReportPreset) => void;
}) {
  const { t, formatMoney, formatDate, formatNumber } = useI18n();
  const [expanded, setExpanded] = useState(!hasThreadMessages);

  if (!welcomeBanner && broadcasts.length === 0) return null;

  return (
    <Card>
      <CardHeader
        title={t("store.ext.msg.fromShop")}
        description={
          broadcasts.length > 0
            ? `${formatNumber(broadcasts.length)} · ${t("store.ext.msg.fromShop")}`
            : storeName
        }
        actions={
          <div className="flex items-center gap-2">
            <Megaphone className="h-4 w-4 text-primary" aria-hidden="true" />
            {broadcasts.length > 0 && (
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setExpanded((v) => !v)}
                className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-border bg-background px-3 text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {expanded ? (
                  <>
                    {t("store.product.showLess")}
                    <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                  </>
                ) : (
                  <>
                    {t("store.home.viewAll")} ({formatNumber(broadcasts.length)})
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  </>
                )}
              </button>
            )}
          </div>
        }
      />
      <CardBody className="space-y-3">
        {welcomeBanner && (
          <div className="rounded-xl border border-primary/20 bg-muted/30 p-3 text-xs leading-relaxed text-foreground">
            {welcomeBanner}
          </div>
        )}

        {expanded &&
          broadcasts.map((b) => {
            const unlocked =
              b.unlocked !== undefined ? b.unlocked : canViewDirectMessage(b, entitlement);
            const rawAtt = (b.unlockableUrl ?? "").trim();
            const safeAtt = rawAtt
              ? rawAtt.startsWith("/v1/cms/") && !rawAtt.startsWith("//")
                ? resolveCdnImageUrl(rawAtt)
                : rawAtt.startsWith("/store/") && !rawAtt.startsWith("//")
                  ? rawAtt
                  : sanitizeExternalUrl(rawAtt)
              : null;
            const resolvedUrl = safeAtt || null;
            const showInlineImg = Boolean(resolvedUrl && isRasterImageAttachment(resolvedUrl));

            return (
              <div
                key={b.id}
                className="rounded-xl border border-border bg-card p-3.5 text-xs space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <Badge tone={unlocked ? "success" : "warning"}>
                      {unlocked
                        ? b.priceCents > 0
                          ? t("store.ext.feed.unlocked")
                          : t("store.ext.msg.fromShop")
                        : t("store.ext.msg.lockedPpv", { price: formatMoney(b.priceCents, currency) })}
                    </Badge>
                    <span className="truncate font-medium text-muted-foreground">{b.senderName}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <span className="text-[10px] text-muted-foreground">
                      {formatDate(b.createdAt)}
                    </span>
                    <button
                      type="button"
                      aria-label={t("store.messages.reportDm")}
                      onClick={() =>
                        onReport({
                          targetKind: "direct_message",
                          targetId: b.id,
                          targetLabel: b.body ? b.body.slice(0, 70) : t("store.ext.msg.fromShop"),
                          defaultCategory: "direct_message_abuse",
                        })
                      }
                      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-destructive cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Flag className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {unlocked ? (
                  <div className="space-y-2">
                    <p className="break-words whitespace-pre-line leading-relaxed text-foreground">{b.body}</p>
                    {b.unlockableNote && (
                      <div className="break-words rounded-lg border border-border bg-muted/40 px-2.5 py-1.5 text-[11px] text-foreground">
                        {b.unlockableNote}
                      </div>
                    )}
                    {showInlineImg && resolvedUrl && (
                      <a
                        href={resolvedUrl}
                        target="_blank"
                        rel="ugc nofollow noopener noreferrer"
                        className="block overflow-hidden rounded-lg border border-border bg-muted/20"
                      >
                        <img
                          src={resolvedUrl}
                          alt={b.unlockableNote || t("store.ext.msg.fromShop")}
                          className="max-h-56 w-full object-cover"
                        />
                      </a>
                    )}
                    {resolvedUrl && (
                      <a
                        href={resolvedUrl}
                        target="_blank"
                        rel="ugc nofollow noopener noreferrer"
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-3 font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {classifyAttachmentUrl(resolvedUrl).actionLabel}
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-border bg-muted/25 p-2.5">
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <Lock className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                      {t("store.ext.feed.lockedDesc")}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      className="min-h-11 w-full sm:w-auto"
                      onClick={() => onUnlockBroadcast(b)}
                    >
                      <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                      {t("store.ext.feed.unlockTarget", { name: formatMoney(b.priceCents, currency) })}
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
      </CardBody>
    </Card>
  );
}
