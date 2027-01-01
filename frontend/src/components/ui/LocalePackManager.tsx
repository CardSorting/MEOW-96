// [LAYER: UI]
import { useState, type ChangeEvent } from "react";
import { Download, Languages, RotateCcw, Upload } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Field, Textarea } from "@/components/ui/Input";
import { LanguageSwitcher } from "@/components/ui/LanguageSwitcher";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useAccessibility } from "@/lib/a11y-context";

export function LocalePackManager() {
  const { meta, locales, t, importPackJson, exportTemplateJson, resetCustomPacks } =
    useI18n();
  const { toast } = useToast();
  const { announce } = useAccessibility();
  const [jsonInput, setJsonInput] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resetOpen, setResetOpen] = useState(false);

  function handleDownloadTemplate() {
    const json = exportTemplateJson(meta.code);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `galx-locale-${meta.code}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function applyText(text: string) {
    setErrorMsg(null);
    try {
      const res = importPackJson(text);
      const msg = t("lang.importSuccess", { code: res.code, count: res.keysApplied });
      toast({ kind: "success", title: msg });
      announce(msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : t("lang.importError");
      setErrorMsg(msg);
      toast({ kind: "error", title: t("lang.importError"), description: msg });
    }
  }

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    void file.text().then((content) => {
      setJsonInput(content);
      applyText(content);
    });
    e.target.value = "";
  }

  return (
    <Card>
      <CardHeader
        title={t("lang.packManagerTitle")}
        description={t("lang.packManagerDesc")}
        actions={
          <span className="inline-flex items-center gap-1 rounded-md border border-border bg-muted px-2 py-0.5 text-[11px] font-medium text-foreground">
            <Languages className="h-3 w-3 text-primary" aria-hidden="true" />
            {locales.length}
          </span>
        }
      />
      <CardBody className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/40 p-3">
          <div>
            <div className="text-xs font-semibold text-foreground">
              {t("lang.currentLanguage")}
            </div>
            <div className="text-xs text-muted-foreground" lang={meta.bcp47} dir={meta.dir}>
              {meta.nativeName} ({meta.englishName} · {meta.code} · {meta.dir.toUpperCase()})
            </div>
          </div>
          <LanguageSwitcher align="end" />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={handleDownloadTemplate}>
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            {t("lang.exportTemplateBtn")}
          </Button>

          <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted focus-within:ring-2 focus-within:ring-ring">
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t("lang.importPackBtn")}</span>
            <input
              type="file"
              accept="application/json,.json"
              aria-label={t("lang.importPackBtn")}
              onChange={handleFileChange}
              className="sr-only"
            />
          </label>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setResetOpen(true)}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            {t("lang.resetCustomBtn")}
          </Button>
        </div>

        <Field label={t("lang.importPackBtn")} htmlFor="locale-pack-json-input">
          <Textarea
            id="locale-pack-json-input"
            rows={4}
            value={jsonInput}
            onChange={(e) => setJsonInput(e.target.value)}
            placeholder={t("lang.importPlaceholder")}
            className="font-mono text-xs"
          />
        </Field>

        {errorMsg && (
          <p role="alert" className="text-xs text-destructive">
            {errorMsg}
          </p>
        )}

        <div className="flex justify-end">
          <Button
            type="button"
            size="sm"
            disabled={!jsonInput.trim()}
            onClick={() => applyText(jsonInput)}
          >
            {t("lang.applyJsonBtn")}
          </Button>
        </div>
      </CardBody>

      <ConfirmDialog
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        tone="warning"
        title={t("lang.modal.resetTitle")}
        description={t("lang.modal.resetDesc")}
        confirmLabel={t("lang.resetCustomBtn")}
        onConfirm={() => {
          resetCustomPacks();
          setJsonInput("");
          setErrorMsg(null);
          setResetOpen(false);
          announce(t("lang.resetCustomBtn"));
          toast({ kind: "info", title: t("lang.modal.resetToast") });
        }}
      />
    </Card>
  );
}
