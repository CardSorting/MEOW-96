// [LAYER: UI]
import { Search } from "lucide-react";
import { useI18n } from "@/i18n/context";
import { cn, dispatchWindowEvent } from "@/lib/format";

export function openCommandPalette(): void {
  dispatchWindowEvent("galx:open-command-palette");
}

export function CommandTriggerButton({
  className,
  compact = false,
}: {
  className?: string;
  compact?: boolean;
}) {
  const { t } = useI18n();
  return (
    <button
      type="button"
      onClick={openCommandPalette}
      aria-label={t("ui.cmd.openAria")}
      className={cn(
        "inline-flex h-8 items-center gap-2 rounded-lg border border-border bg-background px-2.5 text-xs text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {!compact && <span className="hidden sm:inline">{t("ui.cmd.jumpTo")}</span>}
      <kbd className="rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground">
        ⌘K
      </kbd>
    </button>
  );
}
