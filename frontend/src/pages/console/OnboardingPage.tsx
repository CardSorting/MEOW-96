// [LAYER: UI]
import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, Check, LogOut, Moon, Rocket, Sun } from "lucide-react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { syncBillingCheckoutSession } from "@/api/billing";
import { PlanUpgradeBanner } from "@/components/console/PlanUpgradeBanner";
import { TierSelectionPanel } from "@/components/console/TierSelectionPanel";
import { AccessibilityMenu } from "@/components/ui/AccessibilityMenu";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { LanguageSwitcher } from "@/components/ui/LanguageSwitcher";
import type { SlugStatusSnapshot } from "@/components/ui/SlugAvailabilityInput";
import { ErrorState, LoadingState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import { sanitizeEnabledAppIds } from "@/lib/console-apps";
import {
  archetypePresetFor,
  deriveStoreNameFromHandle,
  detectDefaultCurrency,
  normalizeHandleInput,
} from "@/lib/onboarding";
import { ROUTES } from "@/lib/routes";
import { usePageSeo } from "@/lib/seo";
import {
  clearOnboardingDraft,
  loadOnboardingDraft,
  saveOnboardingDraft,
} from "@/lib/storage";
import {
  canCreateStore,
  formatPlanTierLabel,
  hasActiveTierSubscription,
  humanizeStoreSetupError,
  isSubscriptionRequiredError,
} from "@/lib/tenant-access";
import { OnboardingLivePreview } from "./OnboardingLivePreview";
import { SignupStoreSetupSection, type SignupStoreDraft } from "./SignupStoreSetupSection";

export function OnboardingPage() {
  const {
    settings,
    principal,
    authChecked,
    stores,
    storesLoading,
    storesLoaded,
    storesError,
    ensureStoresLoaded,
    refreshStores,
    refreshSession,
    setupNewStore,
    updateSettings,
    signOut,
  } = useAuth();
  const { t } = useI18n();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    if (authChecked && principal && !storesLoaded && !storesLoading && !storesError) {
      void ensureStoresLoaded();
    }
  }, [authChecked, principal, storesLoaded, storesLoading, storesError, ensureStoresLoaded]);

  const steps: { id: 1 | 2 | 3; label: string }[] = [
    { id: 1, label: t("store.nav.account") },
    { id: 2, label: t("onboarding.step.plan") },
    { id: 3, label: t("console.createStoreBtn") },
  ];

  const savedDraft = loadOnboardingDraft();
  const queryPlan = searchParams.get("plan")?.trim() ?? savedDraft?.marketingPlan ?? "";
  const queryBilling = searchParams.get("billing")?.trim() ?? savedDraft?.billingCycle ?? "annual";
  const queryHandle = normalizeHandleInput(searchParams.get("handle")?.trim() ?? "");
  const queryArchetype = searchParams.get("archetype")?.trim() ?? "";
  const queryAppsRaw = searchParams.get("apps")?.trim() ?? "";
  const queryPromo = (searchParams.get("promo") ?? searchParams.get("coupon") ?? "").trim().toUpperCase();
  const checkoutParam = searchParams.get("checkout")?.trim() ?? "";
  const sessionIdParam = searchParams.get("session_id")?.trim() ?? "";

  const [syncingCheckout, setSyncingCheckout] = useState(checkoutParam === "success");
  const [checkoutCanceled, setCheckoutCanceled] = useState(checkoutParam === "canceled");
  const [forceTierStep, setForceTierStep] = useState(false);

  const isStep3Seo = Boolean(principal && hasActiveTierSubscription(principal) && !forceTierStep);
  usePageSeo({
    title: `${isStep3Seo ? t("onboarding.step3Title") : t("onboarding.step2Title")} | GALX`,
    description: t("onboarding.step2Desc", {
      user: principal?.email || principal?.display_name || "GALX",
    }),
    robots: "noindex, nofollow",
  });

  const [storeDraft, setStoreDraft] = useState<SignupStoreDraft>(() => {
    const preset = archetypePresetFor(queryArchetype || savedDraft?.archetype);
    const initialHandle = queryHandle || savedDraft?.handle || "";
    const initialName =
      savedDraft?.businessName ||
      (initialHandle ? deriveStoreNameFromHandle(initialHandle, principal?.display_name ?? undefined) : "");
    const initialApps = queryAppsRaw
      ? sanitizeEnabledAppIds(queryAppsRaw.split(","))
      : savedDraft?.enabledApps
        ? sanitizeEnabledAppIds(savedDraft.enabledApps)
        : [...preset.defaultApps];
    return {
      enabled: true,
      archetype: preset.id,
      storeName: initialName,
      slug: initialHandle,
      themeId: savedDraft?.themeId || preset.defaultThemeId,
      currency: savedDraft?.currency || detectDefaultCurrency(),
      publish: true,
      ebooksEnabled: initialApps.includes("ebooks"),
      mediaEnabled: initialApps.includes("media"),
      enabledApps: initialApps,
      nameTouched: Boolean(initialName),
      slugTouched: Boolean(initialHandle),
    };
  });

  const [slugStatus, setSlugStatus] = useState<SlugStatusSnapshot>({
    normalized: storeDraft.slug,
    available: true,
    checking: false,
  });
  const [storeSubmitting, setStoreSubmitting] = useState(false);
  const [storeError, setStoreError] = useState<string | null>(null);
  const [storeQuotaHit, setStoreQuotaHit] = useState(false);

  useEffect(() => {
    if (!checkoutParam) return;
    const next = new URLSearchParams(searchParams);
    next.delete("checkout");
    next.delete("session_id");
    setSearchParams(next, { replace: true });

    if (checkoutParam === "canceled") {
      setCheckoutCanceled(true);
      setSyncingCheckout(false);
      toast({
        kind: "info",
        title: t("onboarding.toast.checkoutCanceled"),
        description: t("onboarding.toast.checkoutCanceledDesc"),
      });
      return;
    }

    if (checkoutParam === "success") {
      setSyncingCheckout(true);
      void (async () => {
        if (sessionIdParam && sessionIdParam !== "{CHECKOUT_SESSION_ID}") {
          try {
            await syncBillingCheckoutSession(sessionIdParam);
          } catch {
            // Webhook may already have reconciled the subscription.
          }
        }
        await refreshSession().catch(() => undefined);
        setSyncingCheckout(false);
        setForceTierStep(false);
        toast({
          kind: "success",
          title: t("onboarding.toast.planActivated"),
          description: t("onboarding.step3Title"),
        });
      })();
    }
  }, [checkoutParam, sessionIdParam, searchParams, setSearchParams, refreshSession, t, toast]);

  useEffect(() => {
    if (!principal) return;
    saveOnboardingDraft({
      step: hasActiveTierSubscription(principal) ? 3 : 2,
      email: principal.email ?? savedDraft?.email ?? "",
      displayName: principal.display_name ?? savedDraft?.displayName ?? "",
      businessName: storeDraft.storeName,
      handle: storeDraft.slug,
      archetype: storeDraft.archetype,
      themeId: storeDraft.themeId,
      currency: storeDraft.currency,
      marketingPlan: queryPlan || undefined,
      billingCycle: queryBilling === "monthly" ? "monthly" : "annual",
      enabledApps: storeDraft.enabledApps,
      attribution: savedDraft?.attribution,
    });
  }, [principal, storeDraft, queryPlan, queryBilling, savedDraft?.attribution, savedDraft?.displayName, savedDraft?.email]);

  if (!authChecked || syncingCheckout || (principal && !storesLoaded && (storesLoading || !storesError))) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <LoadingState
          label={principal ? "Checking your storefronts…" : t("common.loading")}
          detail={principal?.email || principal?.display_name || undefined}
          slowHint="Waking up your workspace server — this can take a few seconds on first load."
          onRetry={principal ? () => void refreshStores() : undefined}
          secondaryAction={
            principal ? (
              <Button type="button" size="sm" variant="ghost" onClick={() => void signOut()}>
                {t("store.account.signOutBtn")}
              </Button>
            ) : undefined
          }
        />
      </div>
    );
  }

  if (!principal) {
    const authParams = new URLSearchParams({ tab: "signup" });
    if (queryPlan) authParams.set("plan", queryPlan);
    if (queryBilling) authParams.set("billing", queryBilling);
    if (queryHandle) authParams.set("handle", queryHandle);
    if (queryArchetype) authParams.set("archetype", queryArchetype);
    if (queryPromo) authParams.set("promo", queryPromo);
    return <Navigate to={`${ROUTES.consoleAuth}?${authParams.toString()}`} replace />;
  }

  if (principal && !storesLoaded && storesError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <div className="w-full max-w-md space-y-4">
          <ErrorState
            message={storesError}
            onRetry={() => void refreshStores()}
            secondaryAction={
              <Button type="button" size="sm" variant="ghost" onClick={() => void signOut()}>
                {t("store.account.signOutBtn")}
              </Button>
            }
          />
        </div>
      </div>
    );
  }

  const subscribed = hasActiveTierSubscription(principal) && !forceTierStep;
  const allowCreate = canCreateStore(principal);

  if (subscribed && storesLoaded && !storesLoading && stores.length > 0) {
    return <Navigate to={ROUTES.consoleOverview} replace />;
  }

  const activeStep: 2 | 3 = subscribed ? 3 : 2;
  const isDark = settings.themeMode === "dark";

  function updateStoreDraft(patch: Partial<SignupStoreDraft>) {
    setStoreDraft((prev) => {
      const next = { ...prev, ...patch };
      if (patch.storeName !== undefined && !next.slugTouched && patch.slug === undefined) {
        next.slug = normalizeHandleInput(next.storeName);
      }
      if (patch.slug !== undefined && !next.nameTouched && patch.storeName === undefined) {
        next.storeName = deriveStoreNameFromHandle(
          next.slug,
          principal?.display_name ?? undefined,
        );
      }
      return next;
    });
  }

  async function handleStoreSubmit(e: FormEvent) {
    e.preventDefault();
    setStoreError(null);
    const cleanName =
      storeDraft.storeName.trim() ||
      deriveStoreNameFromHandle(storeDraft.slug, principal?.display_name ?? undefined);
    if (!cleanName) {
      setStoreError(t("onboarding.err.enterStoreName"));
      return;
    }
    if (storeDraft.publish && storeDraft.slug.trim() && slugStatus.checking) {
      setStoreError("Checking handle availability — please wait a moment and try again.");
      return;
    }
    if (
      storeDraft.publish &&
      storeDraft.slug.trim() &&
      !slugStatus.checking &&
      !slugStatus.available
    ) {
      setStoreError(slugStatus.reason || t("onboarding.err.handleClaimed"));
      return;
    }

    setStoreSubmitting(true);
    setStoreQuotaHit(false);
    try {
      const result = await setupNewStore({
        name: cleanName,
        slug: storeDraft.slug.trim() || undefined,
        publish: storeDraft.publish,
        visibility: storeDraft.publish ? "public" : "private",
        currency: storeDraft.currency,
        support_email: principal?.email ?? undefined,
        theme_id: storeDraft.themeId,
        archetype: storeDraft.archetype,
        ebooks_enabled: storeDraft.ebooksEnabled,
        media_enabled: storeDraft.mediaEnabled,
        enabled_apps: storeDraft.enabledApps,
        auto_disambiguate_slug: !storeDraft.slug.trim(),
      });
      clearOnboardingDraft();
      const createdSlug = result.app.published?.slug || result.app.app_id;
      toast({
        kind: "success",
        title: t("onboarding.toast.storeReady"),
        description: result.published
          ? t("onboarding.toast.liveAt", { slug: createdSlug })
          : t("onboarding.setup.savePrivateDraft"),
      });
      navigate(ROUTES.consoleOverview, { replace: true });
    } catch (err) {
      if (isSubscriptionRequiredError(err)) {
        setForceTierStep(true);
        toast({
          kind: "info",
          title: t("onboarding.step.plan"),
          description: t("onboarding.toast.activatePlanDesc"),
        });
        return;
      }
      const { message: msg, isQuotaLimit } = humanizeStoreSetupError(
        err,
        t("auth.ext.err.genericMsg"),
      );
      if (isQuotaLimit) {
        const latestStores = await refreshStores().catch(() => stores);
        if (latestStores.length > 0) {
          clearOnboardingDraft();
          toast({
            kind: "info",
            title: t("discover.console"),
            description: msg,
          });
          navigate(ROUTES.consoleOverview, { replace: true });
          return;
        }
      }
      setStoreQuotaHit(isQuotaLimit);
      setStoreError(msg);
      toast({
        kind: "error",
        title: t("auth.ext.err.requestFailedTitle"),
        description: msg,
      });
    } finally {
      setStoreSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-background-lighter">
      <header className="flex items-center justify-between gap-3 px-6 py-4">
        <div className="flex items-center gap-2">
          <Link
            to={subscribed && stores.length > 0 ? ROUTES.consoleOverview : ROUTES.home}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            {subscribed && stores.length > 0 ? t("discover.console") : "GALX"}
          </Link>
        </div>
        <div className="flex items-center gap-2">
          <LanguageSwitcher compact align="end" />
          <AccessibilityMenu compact />
          <button
            type="button"
            aria-label={t("console.toggleThemeAria")}
            onClick={() => updateSettings({ themeMode: isDark ? "light" : "dark" })}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {isDark ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
          </button>
          <Button type="button" size="sm" variant="ghost" onClick={() => void signOut()}>
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            {t("store.account.signOutBtn")}
          </Button>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 items-start justify-center px-4 py-6">
        <div className="grid w-full grid-cols-1 items-start gap-8 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-7">
            <Card>
              <CardHeader
                title={
                  activeStep === 2
                    ? t("onboarding.step2Title")
                    : t("onboarding.step3Title")
                }
                description={
                  activeStep === 2
                    ? t("onboarding.step2Desc", {
                        user: principal.email || principal.display_name || "GALX",
                      })
                    : t("onboarding.step3Desc", {
                        plan: formatPlanTierLabel(principal.plan_tier),
                      })
                }
              />
              <CardBody className="space-y-5">
                <nav aria-label={t("onboarding.progressAria")} className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    {steps.map((item) => {
                      const isActive = item.id === activeStep;
                      const isCompleted = item.id < activeStep;
                      return (
                        <div
                          key={item.id}
                          aria-current={isActive ? "step" : undefined}
                          className={`flex flex-1 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-start text-xs font-medium ${
                            isActive
                              ? "border-primary bg-primary/10 text-foreground"
                              : isCompleted
                                ? "border-emerald-500/30 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300"
                                : "border-border bg-muted/40 text-muted-foreground opacity-75"
                          }`}
                        >
                          <span
                            className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                              isCompleted
                                ? "bg-emerald-600 text-white"
                                : isActive
                                  ? "bg-primary text-primary-foreground"
                                  : "bg-muted-foreground/20 text-muted-foreground"
                            }`}
                          >
                            {isCompleted ? <Check className="h-3 w-3" aria-hidden="true" /> : item.id}
                          </span>
                          <span className="truncate">{item.label}</span>
                        </div>
                      );
                    })}
                  </div>
                </nav>

                {activeStep === 2 ? (
                  <TierSelectionPanel
                    initialPlan={queryPlan}
                    initialBilling={queryBilling === "monthly" ? "monthly" : "annual"}
                    initialPromoCode={queryPromo}
                    checkoutReturnPath={ROUTES.onboardingPlan}
                    checkoutCanceled={checkoutCanceled}
                    onSubscribed={() => {
                      setCheckoutCanceled(false);
                      setForceTierStep(false);
                      navigate(ROUTES.onboardingStore, { replace: true });
                    }}
                  />
                ) : !allowCreate ? (
                  <div
                    role="alert"
                    className="rounded-xl border border-amber-300/60 bg-amber-50/70 p-4 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200"
                  >
                    {t("onboarding.err.roleNoCreate", { role: principal.role_id })}
                  </div>
                ) : (
                  <form onSubmit={handleStoreSubmit} className="space-y-5" noValidate>
                    <SignupStoreSetupSection
                      mode="identity"
                      draft={storeDraft}
                      onChange={updateStoreDraft}
                      onSlugStatusChange={setSlugStatus}
                    />
                    <SignupStoreSetupSection
                      mode="style"
                      draft={storeDraft}
                      onChange={updateStoreDraft}
                      onSlugStatusChange={setSlugStatus}
                    />

                    {storeError && (
                      <div className="space-y-2.5">
                        <p role="alert" className="text-xs font-medium text-destructive">
                          {storeError}
                        </p>
                        {storeQuotaHit && (
                          <div className="space-y-2">
                            <PlanUpgradeBanner
                              compact
                              title={t("onboarding.modal.limitTitle")}
                              description={t("onboarding.modal.limitDesc")}
                              currentTier={principal.plan_tier ?? "free"}
                              targetPlan={principal.plan_tier === "standard" ? "studio" : "growth"}
                            />
                            <div className="flex justify-end">
                              <Link
                                to={ROUTES.consoleOverview}
                                className="text-xs font-medium text-primary hover:underline"
                              >
                                {t("discover.console")} →
                              </Link>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
                      <Link
                        to={ROUTES.consoleBilling}
                        className="text-xs font-medium text-muted-foreground hover:text-foreground hover:underline"
                      >
                        {t("onboarding.changePlanBilling")}
                      </Link>
                      <Button
                        type="submit"
                        loading={storeSubmitting}
                        disabled={
                          storeDraft.publish &&
                          Boolean(storeDraft.slug.trim()) &&
                          (slugStatus.checking || !slugStatus.available)
                        }
                      >
                        <Rocket className="h-3.5 w-3.5" aria-hidden="true" />
                        {storeDraft.publish
                          ? t("onboarding.launchLiveStore")
                          : t("onboarding.saveDraftStore")}
                      </Button>
                    </div>
                  </form>
                )}
              </CardBody>
            </Card>
          </div>

          <div className="hidden lg:block lg:col-span-5 lg:sticky lg:top-8">
            <OnboardingLivePreview
              storeName={
                storeDraft.storeName ||
                deriveStoreNameFromHandle(storeDraft.slug, principal.display_name ?? undefined)
              }
              handle={storeDraft.slug}
              archetype={storeDraft.archetype}
              themeId={storeDraft.themeId}
              currency={storeDraft.currency}
              inspiredBy={null}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
