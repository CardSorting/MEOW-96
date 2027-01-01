// [LAYER: UI]
import { useEffect, useId, useState, type FormEvent } from "react";
import { AlertTriangle } from "lucide-react";
import { useI18n } from "@/i18n/context";
import { Button } from "./Button";
import { Field, Input } from "./Input";
import { Modal } from "./Modal";

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  consequences,
  confirmLabel,
  cancelLabel,
  tone = "destructive",
  confirmTextMatch,
  loading = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  description: string;
  consequences?: string[];
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "destructive" | "warning" | "primary";
  confirmTextMatch?: string;
  loading?: boolean;
}) {
  const { t } = useI18n();
  const [typedText, setTypedText] = useState("");
  const inputId = useId();
  const resolvedConfirmLabel = confirmLabel ?? t("ui.confirm.confirm");
  const resolvedCancelLabel = cancelLabel ?? t("common.cancel");

  useEffect(() => {
    if (!open) setTypedText("");
  }, [open]);

  const trimmedTarget = confirmTextMatch?.trim();
  const canConfirm = !trimmedTarget || typedText.trim() === trimmedTarget;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!canConfirm || loading) return;
    await onConfirm();
  }

  return (
    <Modal
      open={open}
      onClose={loading ? () => {} : onClose}
      title={title}
      size="sm"
      role="alertdialog"
      closeOnBackdrop={!loading}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-start gap-3">
          <div
            className={
              tone === "destructive"
                ? "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300"
                : tone === "warning"
                  ? "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                  : "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground"
            }
          >
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-2 text-xs">
            <p className="leading-relaxed text-muted-foreground">{description}</p>
            {consequences && consequences.length > 0 && (
              <ul className="list-disc space-y-1 ps-4 text-muted-foreground">
                {consequences.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {trimmedTarget && (
          <Field
            label={t("ui.confirm.typeToConfirm", { target: trimmedTarget })}
            htmlFor={inputId}
            required
          >
            <Input
              id={inputId}
              autoComplete="off"
              placeholder={trimmedTarget}
              value={typedText}
              onChange={(e) => setTypedText(e.target.value)}
            />
          </Field>
        )}

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loading}
            onClick={onClose}
          >
            {resolvedCancelLabel}
          </Button>
          <Button
            type="submit"
            variant={tone === "destructive" ? "destructive" : "primary"}
            size="sm"
            disabled={!canConfirm}
            loading={loading}
          >
            {resolvedConfirmLabel}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
