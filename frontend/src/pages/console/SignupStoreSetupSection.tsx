// [LAYER: UI]
import { useId } from "react";
import { BookOpen, Briefcase, Palette, Sparkles, Store } from "lucide-react";
import { OnboardingAppPicker } from "@/components/console/OnboardingAppPicker";
import { Field, Input, Select } from "@/components/ui/Input";
import {
  SlugAvailabilityInput,
  type SlugStatusSnapshot,
} from "@/components/ui/SlugAvailabilityInput";
import { useI18n } from "@/i18n/context";
import {
  CURRENCY_DISPLAY_LABELS,
  STARTER_ARCHETYPES,
  SUPPORTED_STORE_CURRENCIES,
  archetypePresetFor,
  getArchetypeLabel,
  getArchetypeTagline,
} from "@/lib/onboarding";
import type { ConsoleAppId } from "@/lib/console-apps";
import type { StoreArchetype } from "@/types/galx";

export interface SignupStoreDraft {
  enabled: boolean;
  archetype: StoreArchetype;
  storeName: string;
  slug: string;
  themeId: string;
  currency: string;
  publish: boolean;
  ebooksEnabled: boolean;
  mediaEnabled: boolean;
  enabledApps: ConsoleAppId[];
  nameTouched: boolean;
  slugTouched?: boolean;
}

const ARCHETYPE_ICONS: Record<StoreArchetype, typeof Briefcase> = {
  business: Briefcase,
  artist: Palette,
  creator: Sparkles,
  publisher: BookOpen,
};

export function SignupStoreSetupSection({
  draft,
  onChange,
  onSlugStatusChange,
  mode = "full",
}: {
  draft: SignupStoreDraft;
  onChange: (patch: Partial<SignupStoreDraft>) => void;
  onSlugStatusChange: (status: SlugStatusSnapshot) => void;
  mode?: "full" | "identity" | "style";
}) {
  const { t } = useI18n();
  const enableId = useId();
  const storeNameId = useId();
  const currencyId = useId();

  if (mode === "style") {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:items-start">
          <Field
            label={t("onboarding.setup.storeCurrency")}
            htmlFor={currencyId}
            hint={t("onboarding.setup.storeCurrencyHint")}
          >
            <Select
              id={currencyId}
              value={draft.currency}
              onChange={(e) => onChange({ currency: e.target.value })}
            >
              {SUPPORTED_STORE_CURRENCIES.map((code) => (
                <option key={code} value={code}>
                  {CURRENCY_DISPLAY_LABELS[code] ?? code}
                </option>
              ))}
            </Select>
          </Field>

          <div className="space-y-2.5 rounded-xl border border-border bg-muted/25 p-3">
            <span className="block text-xs font-semibold text-foreground">
              {t("onboarding.setup.launchVisibility")}
            </span>
            <div
              role="group"
              aria-label={t("onboarding.setup.launchVisibility")}
              className="grid grid-cols-2 gap-2"
            >
              <button
                type="button"
                aria-pressed={draft.publish}
                onClick={() => onChange({ publish: true })}
                className={`rounded-lg border px-3 py-2 text-start text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer ${
                  draft.publish
                    ? "border-primary bg-primary/10 font-semibold text-foreground ring-1 ring-primary"
                    : "border-border bg-background text-muted-foreground hover:bg-muted/60"
                }`}
              >
                <span className="block">{t("onboarding.setup.publishLive")}</span>
                <span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">
                  {t("onboarding.setup.liveUrlHint", { slug: draft.slug || "your-store" })}
                </span>
              </button>
              <button
                type="button"
                aria-pressed={!draft.publish}
                onClick={() => onChange({ publish: false })}
                className={`rounded-lg border px-3 py-2 text-start text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer ${
                  !draft.publish
                    ? "border-primary bg-primary/10 font-semibold text-foreground ring-1 ring-primary"
                    : "border-border bg-background text-muted-foreground hover:bg-muted/60"
                }`}
              >
                <span className="block">{t("onboarding.setup.savePrivateDraft")}</span>
                <span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">
                  {t("onboarding.setup.reservedHint")}
                </span>
              </button>
            </div>
          </div>
        </div>

        <details className="rounded-xl border border-border bg-muted/20 p-3">
          <summary className="cursor-pointer select-none text-xs font-semibold text-foreground">
            {t("console.ext.storefront.modules")} ({draft.enabledApps.length})
          </summary>
          <div className="mt-3">
            <OnboardingAppPicker
              compact
              archetype={draft.archetype}
              selectedApps={draft.enabledApps}
              onChange={(enabledApps) =>
                onChange({
                  enabledApps,
                  ebooksEnabled: enabledApps.includes("ebooks"),
                  mediaEnabled: enabledApps.includes("media"),
                })
              }
            />
          </div>
        </details>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {mode === "full" && (
        <div className="flex items-start justify-between gap-3 rounded-lg border border-border bg-muted/25 p-3">
          <label
            htmlFor={enableId}
            className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-foreground"
          >
            <input
              id={enableId}
              type="checkbox"
              checked={draft.enabled}
              onChange={(e) => onChange({ enabled: e.target.checked })}
              className="h-4 w-4 rounded border-border accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <Store className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            {t("onboarding.launchLiveStore")}
          </label>
          <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-medium text-accent-foreground">
            {draft.enabled
              ? t("onboarding.setup.publishLive")
              : t("onboarding.setup.savePrivateDraft")}
          </span>
        </div>
      )}

      {(mode === "identity" || draft.enabled) && (
        <div className="space-y-4">
          <div className="space-y-2">
            <span className="block text-xs font-medium text-foreground">
              {t("onboarding.setup.whatSelling")}
            </span>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {STARTER_ARCHETYPES.map((arch) => {
                const active = draft.archetype === arch.id;
                const Icon = ARCHETYPE_ICONS[arch.id];
                return (
                  <button
                    key={arch.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      const preset = archetypePresetFor(arch.id);
                      onChange({
                        archetype: arch.id,
                        themeId: preset.defaultThemeId,
                        ebooksEnabled: preset.ebooksEnabled,
                        mediaEnabled: preset.mediaEnabled,
                        enabledApps: [...preset.defaultApps],
                      });
                    }}
                    className={`flex items-start gap-2.5 rounded-xl border p-2.5 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer ${
                      active
                        ? "border-primary bg-primary/8 ring-1 ring-primary"
                        : "border-border bg-background hover:bg-muted/60"
                    }`}
                  >
                    <span
                      className={`mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                        active
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-muted-foreground"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-xs font-semibold text-foreground">
                        {getArchetypeLabel(arch.id, t)}
                      </span>
                      <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">
                        {getArchetypeTagline(arch.id, t)}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <Field
            label={t("console.storeName")}
            htmlFor={storeNameId}
            required
            hint={t("onboarding.setup.brandNameHint")}
          >
            <Input
              id={storeNameId}
              data-onboarding-store-name="true"
              value={draft.storeName}
              onChange={(e) =>
                onChange({ storeName: e.target.value, nameTouched: true })
              }
              placeholder="Nova Ceramic Studio"
              required
            />
          </Field>

          <SlugAvailabilityInput
            value={draft.slug}
            onChange={(nextSlug) =>
              onChange({ slug: nextSlug, slugTouched: Boolean(nextSlug.trim()) })
            }
            onStatusChange={onSlugStatusChange}
            label={t("onboarding.setup.webAddressLabel")}
            hint={
              draft.publish
                ? t("onboarding.setup.liveUrlHint", { slug: draft.slug || "your-store" })
                : t("onboarding.setup.reservedHint")
            }
          />
        </div>
      )}
    </div>
  );
}
