// [LAYER: UI]
import { useEffect } from "react";
import { AlertCircle } from "lucide-react";
import { useI18n } from "@/i18n/context";
import { Button } from "./Button";

export function ContextualSaveBar({
  dirty,
  saving = false,
  onSave,
  onDiscard,
  message,
  saveLabel,
  discardLabel,
}: {
  dirty: boolean;
  saving?: boolean;
  onSave: () => void;
  onDiscard: () => void;
  message?: string;
  saveLabel?: string;
  discardLabel?: string;
}) {
  const { t } = useI18n();
  useEffect(() => {
    if (!dirty) return;
    function handleBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [dirty]);

  if (!dirty) return null;

  return (
    <div
      role="region"
      aria-label={t("ui.saveBar.aria")}
      className="sticky top-16 z-15 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/40 bg-card/95 px-4 py-3 shadow-md backdrop-blur"
    >
      <div className="flex items-center gap-2 text-xs font-medium text-foreground">
        <AlertCircle className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <span>{message ?? t("ui.saveBar.unsaved")}</span>
      </div>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={saving}
          onClick={onDiscard}
        >
          {discardLabel ?? t("ui.saveBar.discard")}
        </Button>
        <Button
          type="button"
          size="sm"
          loading={saving}
          onClick={onSave}
        >
          {saveLabel ?? t("common.save")}
        </Button>
      </div>
    </div>
  );
}
