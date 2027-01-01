// [LAYER: UI]
import { AlertTriangle, Ban, ShieldAlert, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { useI18n } from "@/i18n/context";
import { ROUTES } from "@/lib/routes";
import type { DmSafetyPolicy, ViewerSafetySnapshot } from "@/types/galx";

export function StoreDmSafetyBanners({
  slug,
  storeName,
  policy,
  viewerSafety,
  blockedByCustomer,
  blockedByMerchantOrOperator,
  operatorDmLocked,
  dmDisabled,
  busy,
  onUnblock,
}: {
  slug: string;
  storeName: string;
  policy: DmSafetyPolicy | null;
  viewerSafety: ViewerSafetySnapshot | null;
  blockedByCustomer: boolean;
  blockedByMerchantOrOperator: boolean;
  operatorDmLocked: boolean;
  dmDisabled: boolean;
  busy: boolean;
  onUnblock: () => void;
}) {
  const { t, formatDate } = useI18n();
  return (
    <div className="space-y-3" role="region" aria-label={t("store.messages.safetyTitle")}>
      {/* Persistent Staff Verification & Anti-Scam Notice */}
      <div
        role="note"
        className="flex items-start gap-3 rounded-xl border border-primary/25 bg-accent/15 p-3.5 text-xs"
      >
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <div className="space-y-1">
          <div className="font-semibold text-foreground">
            {t("store.messages.safetyTitle")}
          </div>
          <p className="leading-relaxed text-muted-foreground">
            {t("store.messages.safetyBody", { storeName })}
          </p>
        </div>
      </div>

      {operatorDmLocked && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-xs"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
          <div className="space-y-1">
            <div className="font-semibold text-foreground">
              {t("ui.dm.lockedTitle")}
            </div>
            <p className="text-muted-foreground">
              {viewerSafety?.operatorLockReason ||
                policy?.operatorLockReason ||
                t("ui.dm.lockedFallback")}
            </p>
          </div>
        </div>
      )}

      {blockedByCustomer && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50/70 p-4 text-xs dark:border-amber-800 dark:bg-amber-950/30"
        >
          <div className="flex items-start gap-2.5">
            <Ban className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
            <div className="space-y-0.5">
              <div className="font-semibold text-foreground">
                {t("ui.dm.blockedByYouTitle", { storeName })}
              </div>
              <p className="text-muted-foreground">
                {t("ui.dm.blockedByYouDesc")}
              </p>
            </div>
          </div>
          <Button type="button" size="sm" variant="outline" loading={busy} onClick={onUnblock}>
            {t("store.messages.unblockStore")}
          </Button>
        </div>
      )}

      {blockedByMerchantOrOperator && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-xs"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
          <div className="space-y-1">
            <div className="font-semibold text-foreground">{t("ui.dm.restrictedTitle")}</div>
            <p className="text-muted-foreground">
              {viewerSafety?.blockReason || t("ui.dm.restrictedFallback")}
              {viewerSafety?.mutedUntil && (
                <span className="ms-1 font-medium">
                  {t("ui.dm.expires", { date: formatDate(viewerSafety.mutedUntil) })}
                </span>
              )}
            </p>
          </div>
        </div>
      )}

      {dmDisabled && !operatorDmLocked && (
        <div className="rounded-xl border border-border bg-muted/40 p-4 text-xs text-muted-foreground">
          {t("ui.dm.disabledNotice", { storeName })}{" "}
          <Link to={ROUTES.storePage(slug, "contact")} className="underline hover:text-foreground">
            {t("store.footer.contactSupport")}
          </Link>
        </div>
      )}
    </div>
  );
}
