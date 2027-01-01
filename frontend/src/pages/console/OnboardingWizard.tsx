// [LAYER: UI]
import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, Eye, EyeOff, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import { signupPlatformAccount } from "@/api/auth";
import { AuthErrorAlert } from "@/components/auth/AuthErrorAlert";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Input";
import { PasswordStrengthMeter } from "@/components/ui/PasswordStrengthMeter";
import type { SlugStatusSnapshot } from "@/components/ui/SlugAvailabilityInput";
import { useToast } from "@/components/ui/Toast";
import { TurnstileWidget } from "@/components/ui/TurnstileWidget";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import {
  deriveStoreNameFromHandle,
  evaluatePasswordStrength,
  formatRetryCountdown,
  humanizeAuthError,
  resolveSignupIntent,
  type FriendlyAuthError,
  type SignupAttribution,
} from "@/lib/onboarding";
import { useRetryCountdown } from "@/lib/use-retry-countdown";
import { ROUTES } from "@/lib/routes";
import { saveOnboardingDraft } from "@/lib/storage";
import type { SignupStoreDraft } from "./SignupStoreSetupSection";

function focusInputById(id: string): void {
  if (typeof document === "undefined") return;
  window.requestAnimationFrame(() => {
    const el = document.getElementById(id);
    if (el && typeof el.focus === "function") {
      el.focus();
    }
  });
}

interface OnboardingWizardProps {
  step: 1 | 2 | 3;
  onStepChange: (step: 1 | 2 | 3) => void;
  email: string;
  onEmailChange: (value: string) => void;
  password: string;
  onPasswordChange: (value: string) => void;
  displayName: string;
  onDisplayNameChange: (value: string) => void;
  storeDraft: SignupStoreDraft;
  onStoreDraftChange: (patch: Partial<SignupStoreDraft>) => void;
  slugStatus: SlugStatusSnapshot;
  onSlugStatusChange: (status: SlugStatusSnapshot) => void;
  selectedPlan: string;
  selectedBilling: string;
  marketingReturnTo: string;
  attribution?: SignupAttribution;
  onSwitchToLogin: (prefillEmail?: string) => void;
  onCompleteNavigate: (target: string, state?: Record<string, unknown>) => void;
}

export function OnboardingWizard({
  step,
  email,
  onEmailChange,
  password,
  onPasswordChange,
  displayName,
  onDisplayNameChange,
  storeDraft,
  onStoreDraftChange,
  selectedPlan,
  selectedBilling,
  attribution,
  onSwitchToLogin,
  onCompleteNavigate,
}: OnboardingWizardProps) {
  const { establishSession } = useAuth();
  const { t } = useI18n();
  const { toast } = useToast();

  const steps: { id: 1 | 2; label: string }[] = [
    { id: 1, label: t("store.nav.account") },
    { id: 2, label: t("onboarding.step.plan") },
  ];

  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [authError, setAuthError] = useState<FriendlyAuthError | null>(null);
  const {
    remainingSecs: cooldownSecs,
    isCoolingDown,
    startCooldown,
    resetCooldown,
  } = useRetryCountdown();
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileRequired, setTurnstileRequired] = useState(false);
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);

  const signupIntent = resolveSignupIntent(selectedPlan, selectedBilling);

  const onboardingParams = new URLSearchParams();
  if (selectedPlan) onboardingParams.set("plan", selectedPlan);
  if (selectedBilling) onboardingParams.set("billing", selectedBilling);
  if (storeDraft.slug.trim()) onboardingParams.set("handle", storeDraft.slug.trim());
  if (storeDraft.archetype) onboardingParams.set("archetype", storeDraft.archetype);
  if (storeDraft.enabledApps.length > 0) {
    onboardingParams.set("apps", storeDraft.enabledApps.join(","));
  }
  const onboardingNextUrl = onboardingParams.toString()
    ? `${ROUTES.onboarding}?${onboardingParams.toString()}`
    : ROUTES.onboarding;

  useEffect(() => {
    saveOnboardingDraft({
      step: 1,
      email,
      displayName,
      businessName: storeDraft.storeName,
      handle: storeDraft.slug,
      archetype: storeDraft.archetype,
      themeId: storeDraft.themeId,
      currency: storeDraft.currency,
      marketingPlan: selectedPlan || undefined,
      billingCycle:
        selectedBilling === "annual"
          ? "annual"
          : selectedBilling === "monthly"
            ? "monthly"
            : undefined,
      enabledApps: storeDraft.enabledApps,
      attribution,
    });
  }, [step, email, displayName, storeDraft, selectedPlan, selectedBilling, attribution]);

  function validateAccountForm(): boolean {
    setAuthError(null);
    if (!displayName.trim()) {
      setAuthError({
        title: t("onboarding.val.nameTitle"),
        message: t("onboarding.val.nameMsg"),
        titleKey: "onboarding.val.nameTitle",
        messageKey: "onboarding.val.nameMsg",
      });
      focusInputById("auth-name");
      return false;
    }
    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setAuthError({
        title: t("auth.ext.err.badCredsTitle"),
        message: t("onboarding.val.emailMsg"),
        titleKey: "auth.ext.err.badCredsTitle",
        messageKey: "onboarding.val.emailMsg",
      });
      focusInputById("auth-email");
      return false;
    }
    const strength = evaluatePasswordStrength(password);
    if (!strength.meetsMinimum) {
      setAuthError({
        title: t("auth.ext.err.passTooShort"),
        message: t("auth.ext.err.passTooShort"),
        titleKey: "auth.ext.err.passTooShort",
        messageKey: "auth.ext.err.passTooShort",
      });
      focusInputById("auth-pass");
      return false;
    }
    return true;
  }

  async function handleAccountSubmit(e: FormEvent) {
    e.preventDefault();
    if (!validateAccountForm()) {
      return;
    }
    if (turnstileRequired && !turnstileToken) {
      setAuthError({
        title: t("auth.ext.err.verifyTitle"),
        message: t("auth.ext.err.verifyMsg"),
        titleKey: "auth.ext.err.verifyTitle",
        messageKey: "auth.ext.err.verifyMsg",
        canRetry: true,
      });
      return;
    }

    setSubmitting(true);
    setAuthError(null);
    try {
      const workspaceName =
        storeDraft.storeName.trim() ||
        deriveStoreNameFromHandle(storeDraft.slug, displayName) ||
        `${displayName.trim()} Workspace`;

      // Stage 1 creates the account ONLY; user then explicitly chooses & activates
      // a tier (including 1-click Free Starter) in Stage 2 before creating a store in Stage 3.
      const session = await signupPlatformAccount({
        email: email.trim(),
        display_name: displayName.trim(),
        password,
        workspace_name: workspaceName,
        ...(turnstileToken ? { turnstile_token: turnstileToken } : {}),
        ...(attribution ? { attribution } : {}),
      });

      saveOnboardingDraft({
        step: 2,
        email: email.trim(),
        displayName: displayName.trim(),
        businessName: storeDraft.storeName,
        handle: storeDraft.slug,
        archetype: storeDraft.archetype,
        themeId: storeDraft.themeId,
        currency: storeDraft.currency,
        marketingPlan: selectedPlan || undefined,
        billingCycle:
          selectedBilling === "annual"
            ? "annual"
            : selectedBilling === "monthly"
              ? "monthly"
              : undefined,
        attribution,
      });

      await establishSession(session, {
        intendedPlan: signupIntent.intendedPlan,
      });

      toast({
        kind: "success",
        title: t("onboarding.toast.accountCreated"),
        description: t("onboarding.toast.activatePlanDesc"),
      });
      resetCooldown();
      onCompleteNavigate(
        onboardingNextUrl,
        session.initial_store_warning
          ? { onboardingWarning: session.initial_store_warning }
          : undefined,
      );
    } catch (err) {
      setTurnstileResetKey((k) => k + 1);
      const friendly = humanizeAuthError(err, "signup", t);
      setAuthError(friendly);
      if (friendly.retryAfterSecs) {
        startCooldown(friendly.retryAfterSecs);
      }
      toast({
        kind: "error",
        title: friendly.title,
        description: friendly.message,
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleAccountSubmit} className="space-y-5" noValidate>
      {/* Streamlined 2-step progress indicator */}
      <nav aria-label={t("onboarding.progressAria")} className="flex items-center justify-between gap-2 rounded-2xl border border-border bg-background px-3.5 py-2.5 text-xs">
        <div className="flex items-center gap-2 font-semibold text-foreground">
          <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">
            1
          </span>
          <span>{steps[0].label}</span>
        </div>
        <span className="text-[11px] text-muted-foreground">
          Next: {steps[1].label}
        </span>
      </nav>

      <div className="space-y-4">
        <GoogleSignInButton returnTo={onboardingNextUrl} mode="signup" />

        <Field label={t("store.account.fullName")} htmlFor="auth-name" required>
          <Input
            id="auth-name"
            required
            autoComplete="name"
            value={displayName}
            onChange={(e) => {
              const nextDisplay = e.target.value;
              onDisplayNameChange(nextDisplay);
              if (!storeDraft.nameTouched && !storeDraft.slug.trim()) {
                onStoreDraftChange({
                  storeName: deriveStoreNameFromHandle("", nextDisplay),
                });
              }
            }}
            placeholder="Jane Merchant"
            className="min-h-[46px] text-base sm:text-sm"
          />
        </Field>

        <Field label={t("store.checkout.email")} htmlFor="auth-email" required>
          <Input
            id="auth-email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => {
              setAuthError(null);
              onEmailChange(e.target.value);
            }}
            placeholder="you@yourbrand.com"
            className="min-h-[46px] text-base sm:text-sm"
          />
        </Field>

        <div className="space-y-1.5">
          <label
            htmlFor="auth-pass"
            className="block text-xs font-medium text-foreground"
          >
            {t("console.auth.password")} <span className="text-destructive" aria-hidden="true">*</span>
          </label>
          <div className="relative">
            <Input
              id="auth-pass"
              type={showPassword ? "text" : "password"}
              required
              minLength={8}
              aria-describedby="auth-pass-strength"
              autoComplete="new-password"
              value={password}
              onChange={(e) => {
                setAuthError(null);
                onPasswordChange(e.target.value);
              }}
              placeholder={t("auth.ext.minCharsPlaceholder")}
              className="min-h-[46px] pe-10 text-base sm:text-sm"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              aria-label={showPassword ? t("auth.ext.hidePassword") : t("auth.ext.showPassword")}
              className="absolute end-1 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
            >
              {showPassword ? (
                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
          <PasswordStrengthMeter id="auth-pass-strength" password={password} />
        </div>

        <TurnstileWidget
          action="platform_signup"
          resetKey={turnstileResetKey}
          onTokenChange={setTurnstileToken}
          onRequiredChange={setTurnstileRequired}
        />
      </div>

      {authError && (
        <AuthErrorAlert
          error={authError}
          countdownSecs={cooldownSecs}
          email={email}
          onSwitchToLogin={() => onSwitchToLogin(email.trim())}
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
          <Sparkles className="h-3 w-3 text-primary" aria-hidden="true" />
          {t("onboarding.starterNextStep")}
        </span>

        <Button
          key="wizard-submit"
          type="submit"
          className="min-h-[46px] w-full sm:w-auto"
          loading={submitting}
          disabled={isCoolingDown || (turnstileRequired && !turnstileToken)}
        >
          {isCoolingDown
            ? t("auth.ext.retryIn", { time: formatRetryCountdown(cooldownSecs) })
            : t("onboarding.createAccountCta")}
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      </div>

      <button
        type="button"
        onClick={() => onSwitchToLogin(email.trim())}
        className="dispatch-tap flex min-h-[44px] w-full items-center justify-between rounded-2xl border border-border bg-background px-4 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span>{t("store.account.alreadyRegistered")}</span>
        <span className="font-bold text-primary">
          {t("console.auth.tabLogin")} →
        </span>
      </button>

      <p className="text-center text-[11px] text-muted-foreground">
        {t("auth.ext.termsPrefix")}{" "}
        <Link to={ROUTES.terms} className="underline hover:text-foreground">
          {t("store.footer.termsOfService")}
        </Link>{" "}
        (GALX LLC).
      </p>
    </form>
  );
}
