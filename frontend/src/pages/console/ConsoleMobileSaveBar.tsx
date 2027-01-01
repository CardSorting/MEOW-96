// [LAYER: UI]
import type { ReactNode } from "react";
import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useI18n } from "@/i18n/context";

interface ConsoleMobileSaveBarProps {
  visible: boolean;
  message: string;
  saving?: boolean;
  saveLabel: string;
  onSave: () => void;
  discardLabel?: string;
  onDiscard?: () => void;
  secondaryAction?: ReactNode;
  bottomNavHidden?: boolean;
}

/**
 * Mobile-first floating dispatch save/action bar anchored cleanly above
 * ConsoleMobileBottomNav (or flush near the viewport bottom when the bottom
 * nav is hidden on focused editor routes).
 */
export function ConsoleMobileSaveBar({
  visible,
  message,
  saving = false,
  saveLabel,
  onSave,
  discardLabel,
  onDiscard,
  secondaryAction,
  bottomNavHidden = false,
}: ConsoleMobileSaveBarProps) {
  const { t } = useI18n();
  if (!visible) return null;

  return (
    <div
      role="region"
      aria-label={t("console.ext.common.saveChanges")}
      className={`fixed inset-x-3 z-30 rounded-2xl border border-border bg-card/95 px-3.5 py-2.5 shadow-xl backdrop-blur-md md:inset-x-auto md:left-1/2 md:w-full md:max-w-[600px] md:-translate-x-1/2 md:rounded-full md:px-4 md:py-2 ${
        bottomNavHidden
          ? "bottom-[calc(0.75rem+env(safe-area-inset-bottom))] md:bottom-4"
          : "bottom-[calc(4.5rem+env(safe-area-inset-bottom))] md:bottom-[5.25rem]"
      }`}
    >
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex min-w-0 items-center gap-2 text-xs font-semibold text-foreground">
          <AlertCircle className="hidden h-4 w-4 shrink-0 text-primary sm:block" aria-hidden="true" />
          <span className="truncate">{message}</span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {secondaryAction}
          {onDiscard && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={saving}
              onClick={onDiscard}
              className="min-h-[40px] rounded-full px-3.5"
            >
              {discardLabel ?? t("common.cancel")}
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            loading={saving}
            onClick={onSave}
            className="min-h-[40px] rounded-full px-4"
          >
            {saveLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
