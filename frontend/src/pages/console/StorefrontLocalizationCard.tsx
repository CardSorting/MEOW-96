// [LAYER: UI]
import { useState } from "react";
import { ChevronDown, Globe } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field, Select } from "@/components/ui/Input";
import { useI18n } from "@/i18n/context";
import { CANONICAL_LOCALES } from "@/i18n/registry";
import type { StorefrontBrandingConfig } from "@/types/galx";

export function StorefrontLocalizationCard({
  config,
  onChange,
}: {
  config: StorefrontBrandingConfig;
  onChange: (updater: (prev: StorefrontBrandingConfig) => StorefrontBrandingConfig) => void;
}) {
  const { t } = useI18n();
  const [localesExpanded, setLocalesExpanded] = useState(true);

  const enabledLocaleCount = (
    config.enabledLocales?.length
      ? config.enabledLocales
      : CANONICAL_LOCALES.map((loc) => loc.code)
  ).length;

  return (
    <Card>
      <CardHeader
        title="Localization & WCAG 2.1 AA Accessibility"
        description="Configure default storefront language, supported shopper locales, and strict WCAG 2.1 AA enforcement."
        actions={<Globe className="h-4 w-4 text-primary" aria-hidden="true" />}
      />
      <CardBody className="space-y-4">
        <Field
          label={t("lang.defaultStoreLocale")}
          htmlFor="cfg-default-locale"
          hint="Fallback locale used when no browser preference or URL ?lang= override is set."
        >
          <Select
            id="cfg-default-locale"
            value={config.defaultLocale || "en"}
            onChange={(e) => {
              const nextDefault = e.target.value;
              onChange((prev) => {
                const currentEnabled = prev.enabledLocales?.length
                  ? prev.enabledLocales
                  : CANONICAL_LOCALES.map((loc) => loc.code);
                const nextEnabled = currentEnabled.includes(nextDefault)
                  ? currentEnabled
                  : [nextDefault, ...currentEnabled];
                return {
                  ...prev,
                  defaultLocale: nextDefault,
                  enabledLocales: nextEnabled,
                };
              });
            }}
          >
            {CANONICAL_LOCALES.map((loc) => (
              <option key={loc.code} value={loc.code}>
                {loc.nativeName} — {loc.englishName} ({loc.code})
                {loc.dir === "rtl" ? " [RTL]" : ""}
              </option>
            ))}
          </Select>
        </Field>

        <div className="rounded-lg border border-border bg-muted/20 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-medium text-foreground">
              {t("lang.enabledStoreLocales")} ({enabledLocaleCount} / {CANONICAL_LOCALES.length})
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  onChange((prev) => ({
                    ...prev,
                    enabledLocales: CANONICAL_LOCALES.map((loc) => loc.code),
                  }))
                }
              >
                {t("lang.enableAllLocales")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                aria-expanded={localesExpanded}
                onClick={() => setLocalesExpanded((v) => !v)}
              >
                <span>{localesExpanded ? "Hide locales" : "Customize locales"}</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${localesExpanded ? "rotate-180" : ""}`}
                  aria-hidden="true"
                />
              </Button>
            </div>
          </div>

          {localesExpanded && (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {CANONICAL_LOCALES.map((loc) => {
                const activeList = config.enabledLocales?.length
                  ? config.enabledLocales
                  : CANONICAL_LOCALES.map((l) => l.code);
                const isDefault = (config.defaultLocale || "en") === loc.code;
                const checked = isDefault || activeList.includes(loc.code);
                return (
                  <label
                    key={loc.code}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs cursor-pointer ${
                      checked ? "border-primary/60 bg-accent/20" : "border-border"
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        aria-label={`Enable ${loc.englishName} (${loc.code})`}
                        checked={checked}
                        disabled={isDefault}
                        onChange={(e) => {
                          const nextChecked = e.target.checked;
                          onChange((prev) => {
                            const base = prev.enabledLocales?.length
                              ? prev.enabledLocales
                              : CANONICAL_LOCALES.map((l) => l.code);
                            const set = new Set(base);
                            if (nextChecked) {
                              set.add(loc.code);
                            } else if (!isDefault) {
                              set.delete(loc.code);
                            }
                            return { ...prev, enabledLocales: Array.from(set) };
                          });
                        }}
                      />
                      <span className="truncate font-medium">{loc.nativeName}</span>
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                      {loc.code}
                      {loc.dir === "rtl" ? " · RTL" : ""}
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-lg border border-border bg-muted/20 p-3.5">
          <label className="flex items-start gap-2.5 text-xs cursor-pointer">
            <input
              type="checkbox"
              aria-label={t("lang.strictWcagMode")}
              checked={config.strictWcagMode !== false}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  strictWcagMode: e.target.checked,
                }))
              }
              className="mt-0.5"
            />
            <span className="space-y-0.5">
              <span className="block font-semibold text-foreground">
                {t("lang.strictWcagMode")}
              </span>
              <span className="block text-muted-foreground">
                {t("lang.strictWcagDesc")}
              </span>
            </span>
          </label>
        </div>
      </CardBody>
    </Card>
  );
}
