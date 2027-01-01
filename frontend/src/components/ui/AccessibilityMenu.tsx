// [LAYER: UI]
import { useState } from "react";
import { Accessibility, RotateCcw } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useI18n } from "@/i18n/context";
import { type A11yTextScale } from "@/lib/a11y";
import { useAccessibility } from "@/lib/a11y-context";
import { cn } from "@/lib/format";

interface AccessibilityMenuProps {
  compact?: boolean;
  statementHref?: string;
  className?: string;
}

export function A11ySwitchRow({
  label,
  description,
  checked,
  onToggle,
  cardClassName = "bg-card",
}: {
  label: string;
  description: string;
  checked: boolean;
  onToggle: () => void;
  cardClassName?: string;
}) {
  return (
    <div className={cn("flex items-start justify-between gap-4 rounded-xl border border-border p-3", cardClassName)}>
      <div className="min-w-0">
        <div className="text-xs font-semibold text-foreground">{label}</div>
        <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={onToggle}
        className={cn(
          "relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          checked
            ? "border-primary bg-primary text-primary-foreground"
            : "border-input bg-muted text-foreground",
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "inline-block h-4 w-4 rounded-full bg-background transition-transform",
            checked
              ? "translate-x-5 rtl:-translate-x-5"
              : "translate-x-0.5 rtl:-translate-x-0.5",
          )}
        />
      </button>
    </div>
  );
}

export function AccessibilityMenu({
  compact = false,
  statementHref,
  className,
}: AccessibilityMenuProps) {
  const [open, setOpen] = useState(false);
  const { prefs, updatePref, resetPrefs, announce } = useAccessibility();
  const { t } = useI18n();

  function toggleBool(
    key: "highContrast" | "reducedMotion" | "textSpacing" | "underlineLinks",
    label: string,
  ) {
    const next = !prefs[key];
    updatePref(key, next);
    announce(
      t("a11y.settingUpdated", {
        setting: label,
        state: next ? t("a11y.on") : t("a11y.off"),
      }),
    );
  }

  function changeScale(scale: A11yTextScale, label: string) {
    updatePref("textScale", scale);
    announce(
      t("a11y.settingUpdated", {
        setting: t("a11y.textSize"),
        state: label,
      }),
    );
  }

  const scaleOptions: Array<{ value: A11yTextScale; label: string }> = [
    { value: "default", label: t("a11y.textSizeDefault") },
    { value: "lg", label: t("a11y.textSizeLarge") },
    { value: "xl", label: t("a11y.textSizeXLarge") },
  ];

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t("a11y.accessibilityButtonAria")}
        className={cn(
          "inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          className,
        )}
      >
        <Accessibility className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
        {!compact && <span>{t("a11y.accessibilityButton")}</span>}
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={t("a11y.menuTitle")}
        description={t("a11y.menuDesc")}
        size="md"
      >
        <div className="space-y-3">
          <div className="inline-flex items-center rounded-md border border-border bg-accent px-2.5 py-1 text-[11px] font-semibold text-accent-foreground">
            {t("a11y.wcagBadge")}
          </div>

          <A11ySwitchRow
            label={t("a11y.highContrast")}
            description={t("a11y.highContrastDesc")}
            checked={prefs.highContrast}
            onToggle={() => toggleBool("highContrast", t("a11y.highContrast"))}
          />

          <A11ySwitchRow
            label={t("a11y.reducedMotion")}
            description={t("a11y.reducedMotionDesc")}
            checked={prefs.reducedMotion}
            onToggle={() => toggleBool("reducedMotion", t("a11y.reducedMotion"))}
          />

          <div className="rounded-xl border border-border bg-card p-3">
            <div id="a11y-text-size-label" className="mb-2 text-xs font-semibold text-foreground">
              {t("a11y.textSize")}
            </div>
            <div
              role="radiogroup"
              aria-labelledby="a11y-text-size-label"
              className="grid grid-cols-3 gap-2"
            >
              {scaleOptions.map((opt) => {
                const selected = prefs.textScale === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => changeScale(opt.value, opt.label)}
                    className={cn(
                      "rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      selected
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background text-foreground hover:bg-muted",
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <A11ySwitchRow
            label={t("a11y.textSpacing")}
            description={t("a11y.textSpacingDesc")}
            checked={prefs.textSpacing}
            onToggle={() => toggleBool("textSpacing", t("a11y.textSpacing"))}
          />

          <A11ySwitchRow
            label={t("a11y.underlineLinks")}
            description={t("a11y.underlineLinksDesc")}
            checked={prefs.underlineLinks}
            onToggle={() => toggleBool("underlineLinks", t("a11y.underlineLinks"))}
          />

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                resetPrefs();
                announce(t("a11y.resetDefaults"));
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              {t("a11y.resetDefaults")}
            </Button>

            <div className="flex items-center gap-2">
              {statementHref && (
                <Link
                  to={statementHref}
                  onClick={() => setOpen(false)}
                  className="text-xs font-medium text-primary underline underline-offset-2 hover:opacity-80"
                >
                  {t("a11y.readStatement")}
                </Link>
              )}
              <Button type="button" size="sm" onClick={() => setOpen(false)}>
                {t("common.done")}
              </Button>
            </div>
          </div>
        </div>
      </Modal>
    </>
  );
}
