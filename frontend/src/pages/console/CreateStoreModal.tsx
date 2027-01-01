// [LAYER: UI]
import { useEffect, useId, useState, type FormEvent } from "react";
import { Rocket } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import {
  SlugAvailabilityInput,
  type SlugStatusSnapshot,
} from "@/components/ui/SlugAvailabilityInput";
import { OnboardingAppPicker } from "@/components/console/OnboardingAppPicker";
import { PlanUpgradeBanner } from "@/components/console/PlanUpgradeBanner";
import { TierSelectionPanel } from "@/components/console/TierSelectionPanel";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import type { ConsoleAppId } from "@/lib/console-apps";
import { ROUTES } from "@/lib/routes";
import { clearOnboardingDraft } from "@/lib/storage";
import {
  canCreateStore,
  getPlanStoreLimit,
  hasActiveTierSubscription,
  humanizeStoreSetupError,
  isSubscriptionRequiredError,
} from "@/lib/tenant-access";
import {
  CURRENCY_DISPLAY_LABELS,
  STARTER_ARCHETYPES,
  SUPPORTED_STORE_CURRENCIES,
  archetypePresetFor,
  deriveStoreNameFromHandle,
  detectDefaultCurrency,
  getArchetypeLabel,
  getArchetypeTagline,
  normalizeHandleInput,
} from "@/lib/onboarding";
import type { CreateStoreModalPreset } from "@/lib/navigation";
import type { StoreArchetype } from "@/types/galx";

export function CreateStoreModal({
  open,
  onClose,
  initialArchetype,
  initialPreset,
}: {
  open: boolean;
  onClose: () => void;
  initialArchetype?: StoreArchetype;
  initialPreset?: CreateStoreModalPreset;
}) {
  const { principal, stores, setupNewStore } = useAuth();
  const { t } = useI18n();
  const preset = archetypePresetFor(initialPreset?.archetype ?? initialArchetype);
  const allowCreate = canCreateStore(principal);
  const planStoreLimit = getPlanStoreLimit(principal?.plan_tier);
  const atPlanStoreLimit = planStoreLimit !== null && stores.length >= planStoreLimit;
  const [needsSubscription, setNeedsSubscription] = useState(
    () => !hasActiveTierSubscription(principal),
  );
  const subscribed = hasActiveTierSubscription(principal) && !needsSubscription;

  const [archetype, setArchetype] = useState<StoreArchetype>(preset.id);
  const [name, setName] = useState(initialPreset?.name ?? "");
  const [tagline, setTagline] = useState("");
  const [slug, setSlug] = useState(initialPreset?.handle ?? "");
  const [slugTouched, setSlugTouched] = useState(Boolean(initialPreset?.handle));
  const [slugStatus, setSlugStatus] = useState<SlugStatusSnapshot>({
    normalized: initialPreset?.handle ?? "",
    available: true,
    checking: false,
  });
  const [themeId, setThemeId] = useState(initialPreset?.themeId || preset.defaultThemeId);
  const [currency, setCurrency] = useState(() => initialPreset?.currency || detectDefaultCurrency());
  const [publish, setPublish] = useState(true);
  const [ebooksEnabled, setEbooksEnabled] = useState(preset.ebooksEnabled);
  const [mediaEnabled, setMediaEnabled] = useState(preset.mediaEnabled);
  const [enabledApps, setEnabledApps] = useState<ConsoleAppId[]>(() => [...preset.defaultApps]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const taglineId = useId();
  const currencyId = useId();

  useEffect(() => {
    if (!open) return;
    const nextPreset = archetypePresetFor(initialPreset?.archetype ?? initialArchetype);
    const nextHandle = initialPreset?.handle ?? "";
    const nextName = initialPreset?.name ?? (nextHandle ? deriveStoreNameFromHandle(nextHandle) : "");
    setArchetype(nextPreset.id);
    setThemeId(initialPreset?.themeId || nextPreset.defaultThemeId);
    setEbooksEnabled(nextPreset.ebooksEnabled);
    setMediaEnabled(nextPreset.mediaEnabled);
    setEnabledApps([...nextPreset.defaultApps]);
    setName(nextName);
    setTagline("");
    setSlug(nextHandle);
    setSlugTouched(Boolean(nextHandle));
    setCurrency(initialPreset?.currency || detectDefaultCurrency());
    setPublish(true);
    setError(null);
    setNeedsSubscription(!hasActiveTierSubscription(principal));
  }, [open, initialArchetype, initialPreset, principal]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const cleanName = name.trim() || deriveStoreNameFromHandle(slug);
    if (!cleanName) {
      setError(t("onboarding.err.enterStoreName"));
      return;
    }
    if (publish && slug.trim() && !slugStatus.checking && !slugStatus.available) {
      setError(slugStatus.reason || t("onboarding.err.handleClaimed"));
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await setupNewStore({
        name: cleanName,
        tagline: tagline.trim() || undefined,
        slug: slug.trim() || undefined,
        publish,
        visibility: publish ? "public" : "private",
        currency,
        support_email: principal?.email ?? undefined,
        theme_id: themeId,
        archetype,
        ebooks_enabled: ebooksEnabled,
        media_enabled: mediaEnabled,
        enabled_apps: enabledApps,
        auto_disambiguate_slug: !slug.trim(),
      });
      clearOnboardingDraft();
      onClose();
    } catch (err) {
      if (isSubscriptionRequiredError(err)) {
        setNeedsSubscription(true);
        setError(null);
        return;
      }
      const { message } = humanizeStoreSetupError(err, t("auth.ext.err.genericMsg"));
      setError(message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={submitting ? () => {} : onClose}
      title={
        !allowCreate
          ? t("auth.ext.err.accessRestrictedTitle")
          : !subscribed
            ? t("onboarding.step.plan")
            : t("console.createStoreTitle")
      }
      description={
        !allowCreate
          ? t("onboarding.modal.restrictedBody")
          : !subscribed
            ? t("onboarding.toast.activatePlanDesc")
            : t("onboarding.setup.whatSelling")
      }
      size="lg"
      closeOnBackdrop={!submitting}
    >
      {!allowCreate ? (
        <div className="space-y-4">
          <p className="text-xs text-muted-foreground">
            {t("onboarding.modal.restrictedBody")}
          </p>
          <div className="flex justify-end">
            <Button type="button" variant="secondary" onClick={onClose}>
              {t("common.close")}
            </Button>
          </div>
        </div>
      ) : !subscribed ? (
        <div className="space-y-4">
          <TierSelectionPanel
            compact
            checkoutReturnPath={`${ROUTES.consoleBilling}?next=create-store`}
            onSubscribed={() => {
              setNeedsSubscription(false);
              setError(null);
            }}
          />
          <div className="flex justify-end border-t border-border pt-3">
            <Button type="button" variant="secondary" onClick={onClose}>
              {t("common.cancel")}
            </Button>
          </div>
        </div>
      ) : (
      <form onSubmit={handleSubmit} className="space-y-4">
        {atPlanStoreLimit && (
          <PlanUpgradeBanner
            compact
            title={t("onboarding.modal.limitTitle")}
            description={t("onboarding.modal.limitDesc")}
            currentTier={principal?.plan_tier ?? "free"}
            targetPlan={principal?.plan_tier === "standard" ? "studio" : "growth"}
          />
        )}
        <div className="space-y-1.5">
          <span className="block text-xs font-medium text-foreground">
            {t("onboarding.setup.whatSelling")}
          </span>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {STARTER_ARCHETYPES.map((arch) => {
              const active = archetype === arch.id;
              return (
                <button
                  key={arch.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setArchetype(arch.id);
                    setThemeId(arch.defaultThemeId);
                    setEbooksEnabled(arch.ebooksEnabled);
                    setMediaEnabled(arch.mediaEnabled);
                    setEnabledApps([...arch.defaultApps]);
                  }}
                  className={`rounded-lg border p-2.5 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer ${
                    active
                      ? "border-primary bg-primary/5 ring-1 ring-primary"
                      : "border-border bg-background hover:bg-muted/60"
                  }`}
                >
                  <p className="text-xs font-semibold text-foreground">
                    {getArchetypeLabel(arch.id, t)}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground">
                    {getArchetypeTagline(arch.id, t)}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={t("console.storeName")} htmlFor="new-store-name" required>
            <Input
              id="new-store-name"
              value={name}
              onChange={(e) => {
                const nextVal = e.target.value;
                setError(null);
                setName(nextVal);
                if (!slugTouched) {
                  setSlug(normalizeHandleInput(nextVal));
                }
              }}
              placeholder="Atelier Nova"
              required
            />
          </Field>
          <Field label={`${t("console.storeTagline")} (${t("common.optional")})`} htmlFor={taglineId}>
            <Input
              id={taglineId}
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              placeholder={t("console.storeTagline")}
            />
          </Field>
        </div>

        <SlugAvailabilityInput
          value={slug}
          onChange={(nextSlug) => {
            setSlug(nextSlug);
            setSlugTouched(Boolean(nextSlug.trim()));
          }}
          onStatusChange={setSlugStatus}
          label={t("onboarding.setup.webAddressLabel")}
          hint={
            publish
              ? t("onboarding.setup.liveUrlHint", {
                  slug: slug || normalizeHandleInput(name) || "your-store",
                })
              : t("onboarding.setup.reservedHint")
          }
        />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:items-start">
          <Field label={t("onboarding.setup.storeCurrency")} htmlFor={currencyId}>
            <Select
              id={currencyId}
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
            >
              {SUPPORTED_STORE_CURRENCIES.map((code) => (
                <option key={code} value={code}>
                  {CURRENCY_DISPLAY_LABELS[code] ?? code}
                </option>
              ))}
            </Select>
          </Field>

          <div className="space-y-2 rounded-xl border border-border bg-muted/25 p-3">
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
                aria-pressed={publish}
                onClick={() => setPublish(true)}
                className={`min-h-[40px] rounded-lg border px-3 py-2 text-start text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer ${
                  publish
                    ? "border-primary bg-primary/10 font-semibold text-foreground ring-1 ring-primary"
                    : "border-border bg-background text-muted-foreground hover:bg-muted/60"
                }`}
              >
                {t("onboarding.setup.publishLive")}
              </button>
              <button
                type="button"
                aria-pressed={!publish}
                onClick={() => setPublish(false)}
                className={`min-h-[40px] rounded-lg border px-3 py-2 text-start text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer ${
                  !publish
                    ? "border-primary bg-primary/10 font-semibold text-foreground ring-1 ring-primary"
                    : "border-border bg-background text-muted-foreground hover:bg-muted/60"
                }`}
              >
                {t("onboarding.setup.savePrivateDraft")}
              </button>
            </div>
          </div>
        </div>

        <details className="rounded-xl border border-border bg-muted/20 p-3">
          <summary className="cursor-pointer select-none text-xs font-semibold text-foreground">
            {t("console.ext.storefront.modules")} ({enabledApps.length})
          </summary>
          <div className="mt-3">
            <OnboardingAppPicker
              compact
              archetype={archetype}
              selectedApps={enabledApps}
              onChange={(next) => {
                setEnabledApps(next);
                setEbooksEnabled(next.includes("ebooks"));
                setMediaEnabled(next.includes("media"));
              }}
            />
          </div>
        </details>

        {error && (
          <div className="space-y-2">
            <p role="alert" className="text-xs font-medium text-destructive">
              {error}
            </p>
            {/limit|quota|upgrade|maximum|tier|storefront/i.test(error) && (
              <PlanUpgradeBanner
                compact
                title={t("onboarding.modal.limitTitle")}
                description={t("onboarding.modal.limitDesc")}
                currentTier={principal?.plan_tier ?? "free"}
                targetPlan={principal?.plan_tier === "standard" ? "studio" : "growth"}
              />
            )}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
          <Button type="button" variant="secondary" onClick={onClose} disabled={submitting}>
            {t("common.cancel")}
          </Button>
          <Button
            key="create-store-submit"
            type="submit"
            loading={submitting}
            disabled={
              atPlanStoreLimit ||
              (publish && Boolean(slug.trim()) && (slugStatus.checking || !slugStatus.available))
            }
          >
            <Rocket className="h-3.5 w-3.5" aria-hidden="true" />
            {publish ? t("onboarding.launchLiveStore") : t("onboarding.saveDraftStore")}
          </Button>
        </div>
      </form>
      )}
    </Modal>
  );
}
