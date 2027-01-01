// [LAYER: UI]
import { useId, useMemo, useRef, useState } from "react";
import { Accessibility, Check, Globe, Moon, RotateCcw, Search, Sun } from "lucide-react";
import { A11ySwitchRow } from "@/components/ui/AccessibilityMenu";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useI18n } from "@/i18n/context";
import type { A11yTextScale } from "@/lib/a11y";
import { useAccessibility } from "@/lib/a11y-context";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/format";

type PrefTab = "language" | "accessibility";

function SwitchRow(props: { label: string; description: string; checked: boolean; onToggle: () => void }) {
  return <A11ySwitchRow {...props} cardClassName="bg-background-lighter" />;
}

export function FloatingPreferencesModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { locale, meta, locales, setLocale, t } = useI18n();
  const { prefs, updatePref, resetPrefs, announce } = useAccessibility();
  const { settings, updateSettings } = useAuth();

  const [activeTab, setActiveTab] = useState<PrefTab>("language");
  const [query, setQuery] = useState("");
  const langTabRef = useRef<HTMLButtonElement>(null);
  const a11yTabRef = useRef<HTMLButtonElement>(null);
  const baseId = useId();
  const langTabId = `${baseId}-tab-lang`;
  const a11yTabId = `${baseId}-tab-a11y`;
  const langPanelId = `${baseId}-panel-lang`;
  const a11yPanelId = `${baseId}-panel-a11y`;

  const filteredLocales = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return locales;
    return locales.filter(
      (item) =>
        item.nativeName.toLowerCase().includes(q) ||
        item.englishName.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q),
    );
  }, [locales, query]);

  const activeA11yCount =
    Number(prefs.highContrast) +
    Number(prefs.reducedMotion) +
    Number(prefs.textSpacing) +
    Number(prefs.underlineLinks) +
    Number(prefs.textScale !== "default");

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

  function handleTabKeyDown(e: React.KeyboardEvent, tab: PrefTab) {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft" || e.key === "Home" || e.key === "End") {
      e.preventDefault();
      const next: PrefTab =
        e.key === "Home"
          ? "language"
          : e.key === "End"
            ? "accessibility"
            : tab === "language"
              ? "accessibility"
              : "language";
      setActiveTab(next);
      (next === "language" ? langTabRef.current : a11yTabRef.current)?.focus();
    }
  }

  const scaleOptions: Array<{ value: A11yTextScale; label: string }> = [
    { value: "default", label: t("a11y.textSizeDefault") },
    { value: "lg", label: t("a11y.textSizeLarge") },
    { value: "xl", label: t("a11y.textSizeXLarge") },
  ];

  const isDark = settings.themeMode === "dark";

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={t("lang.modal.title")}
      description={t("lang.modal.desc")}
    >
      <div className="space-y-4">
        <div
          role="tablist"
          aria-label={t("lang.modal.tabsAria")}
          className="inline-flex rounded-xl border border-border bg-muted p-1"
        >
          <button
            ref={langTabRef}
            id={langTabId}
            type="button"
            role="tab"
            aria-selected={activeTab === "language"}
            aria-controls={langPanelId}
            tabIndex={activeTab === "language" ? 0 : -1}
            onClick={() => setActiveTab("language")}
            onKeyDown={(e) => handleTabKeyDown(e, "language")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              activeTab === "language"
                ? "bg-card text-foreground shadow-2xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Globe className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            {t("lang.modal.tabLanguage", { language: meta.nativeName })}
          </button>
          <button
            ref={a11yTabRef}
            id={a11yTabId}
            type="button"
            role="tab"
            aria-selected={activeTab === "accessibility"}
            aria-controls={a11yPanelId}
            tabIndex={activeTab === "accessibility" ? 0 : -1}
            onClick={() => setActiveTab("accessibility")}
            onKeyDown={(e) => handleTabKeyDown(e, "accessibility")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              activeTab === "accessibility"
                ? "bg-card text-foreground shadow-2xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Accessibility className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            {t("lang.modal.tabAppearance")}
            {activeA11yCount > 0 && (
              <span className="rounded-full bg-primary/15 px-1.5 py-0.5 font-mono text-[10px] text-primary">
                {activeA11yCount}
              </span>
            )}
          </button>
        </div>

        {activeTab === "language" ? (
          <div
            id={langPanelId}
            role="tabpanel"
            aria-labelledby={langTabId}
            className="space-y-3"
          >
            <div className="flex items-center gap-2 rounded-xl border border-input bg-background px-3 focus-within:ring-2 focus-within:ring-ring">
              <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <input
                id="floating-lang-search"
                type="search"
                aria-label={t("lang.modal.searchAria")}
                placeholder={t("lang.modal.searchPlaceholder")}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="h-9 w-full bg-transparent text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-0"
              />
            </div>

            <div className="grid max-h-72 gap-1.5 overflow-y-auto pe-1 sm:grid-cols-2">
              {filteredLocales.map((item) => {
                const selected = item.code === locale;
                return (
                  <button
                    key={item.code}
                    type="button"
                    onClick={() => setLocale(item.code)}
                    className={cn(
                      "flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-start transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      selected
                        ? "border-primary bg-accent text-accent-foreground"
                        : "border-border bg-background-lighter text-foreground hover:bg-muted/60",
                    )}
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold">{item.nativeName}</div>
                      <div className="truncate text-[10px] text-muted-foreground">
                        {item.englishName} · {item.code}
                        {item.dir === "rtl" ? ` · ${t("lang.rtlBadge")}` : ""}
                      </div>
                    </div>
                    {selected && <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div
            id={a11yPanelId}
            role="tabpanel"
            aria-labelledby={a11yTabId}
            className="space-y-3"
          >
            <div className="flex items-center justify-between rounded-xl border border-border bg-background-lighter p-3">
              <div>
                <div className="text-xs font-semibold text-foreground">{t("lang.modal.appearanceMode")}</div>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {t("lang.modal.appearanceDesc")}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  updateSettings({ themeMode: isDark ? "light" : "dark" })
                }
              >
                {isDark ? (
                  <Sun className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
                ) : (
                  <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {isDark ? t("lang.modal.lightMode") : t("lang.modal.darkMode")}
              </Button>
            </div>

            <div className="rounded-xl border border-border bg-background-lighter p-3">
              <div className="mb-2 text-xs font-semibold text-foreground">
                {t("a11y.textSize")}
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {scaleOptions.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={prefs.textScale === opt.value}
                    onClick={() => changeScale(opt.value, opt.label)}
                    className={cn(
                      "rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      prefs.textScale === opt.value
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-foreground hover:bg-muted/70",
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              <SwitchRow
                label={t("a11y.highContrast")}
                description={t("a11y.highContrastDesc")}
                checked={prefs.highContrast}
                onToggle={() => toggleBool("highContrast", t("a11y.highContrast"))}
              />
              <SwitchRow
                label={t("a11y.reducedMotion")}
                description={t("a11y.reducedMotionDesc")}
                checked={prefs.reducedMotion}
                onToggle={() => toggleBool("reducedMotion", t("a11y.reducedMotion"))}
              />
              <SwitchRow
                label={t("a11y.textSpacing")}
                description={t("a11y.textSpacingDesc")}
                checked={prefs.textSpacing}
                onToggle={() => toggleBool("textSpacing", t("a11y.textSpacing"))}
              />
              <SwitchRow
                label={t("a11y.underlineLinks")}
                description={t("a11y.underlineLinksDesc")}
                checked={prefs.underlineLinks}
                onToggle={() => toggleBool("underlineLinks", t("a11y.underlineLinks"))}
              />
            </div>

            <div className="flex justify-end border-t border-border pt-3">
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
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
