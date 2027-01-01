// [LAYER: UI]
import { lazy, Suspense, useState } from "react";
import { Accessibility, Globe } from "lucide-react";
import { useI18n } from "@/i18n/context";
import { useAccessibility } from "@/lib/a11y-context";

const LazyFloatingPreferencesModal = lazy(() =>
  import("./FloatingPreferencesModal").then((m) => ({
    default: m.FloatingPreferencesModal,
  })),
);

export function FloatingPreferencesBubble() {
  const { meta, t } = useI18n();
  const { prefs } = useAccessibility();
  const [open, setOpen] = useState(false);

  const activeA11yCount =
    Number(prefs.highContrast) +
    Number(prefs.reducedMotion) +
    Number(prefs.textSpacing) +
    Number(prefs.underlineLinks) +
    Number(prefs.textScale !== "default");

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t("lang.modal.bubbleAria")}
        className="galx-card-glow fixed bottom-4 start-4 z-40 inline-flex h-10 items-center gap-2 rounded-full border border-border bg-card/95 px-3.5 text-xs font-semibold text-foreground shadow-lg backdrop-blur-md cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Globe className="h-4 w-4 text-primary" aria-hidden="true" />
        <span className="font-mono uppercase">{meta.code}</span>
        <span className="h-3.5 w-px bg-border" aria-hidden="true" />
        <Accessibility className="h-4 w-4 text-primary" aria-hidden="true" />
        {activeA11yCount > 0 && (
          <span className="rounded-full bg-primary px-1.5 py-0.5 font-mono text-[10px] font-bold text-primary-foreground">
            {activeA11yCount}
          </span>
        )}
      </button>

      {open && (
        <Suspense fallback={null}>
          <LazyFloatingPreferencesModal open={open} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  );
}
