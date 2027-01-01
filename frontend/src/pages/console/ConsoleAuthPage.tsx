// [LAYER: UI]
import { useEffect, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  LockKeyhole,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
} from "lucide-react";
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  confirmPlatformPasswordReset,
  isLoginMfaChallenge,
  loginPlatformAccount,
  requestPlatformPasswordReset,
  resendLogin2FAEmail,
  sendResetPassword2FAEmail,
  verifyLogin2FA,
} from "@/api/auth";
import { AuthErrorAlert } from "@/components/auth/AuthErrorAlert";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { PasswordResetPanel } from "@/components/auth/PasswordResetPanel";
import { AccessibilityMenu } from "@/components/ui/AccessibilityMenu";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { Field, Input } from "@/components/ui/Input";
import { LanguageSwitcher } from "@/components/ui/LanguageSwitcher";
import type { SlugStatusSnapshot } from "@/components/ui/SlugAvailabilityInput";
import { useToast } from "@/components/ui/Toast";
import { TurnstileWidget } from "@/components/ui/TurnstileWidget";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import { sanitizeEnabledAppIds } from "@/lib/console-apps";
import {
  archetypePresetFor,
  deriveStoreNameFromHandle,
  detectDefaultCurrency,
  extractSignupAttribution,
  formatRetryCountdown,
  humanizeAuthError,
  humanizeGoogleOAuthError,
  mergeSignupAttribution,
  normalizeHandleInput,
  sanitizeReturnTo,
  type FriendlyAuthError,
} from "@/lib/onboarding";
import { useRetryCountdown } from "@/lib/use-retry-countdown";
import { ROUTES } from "@/lib/routes";
import { loadOnboardingDraft } from "@/lib/storage";
import { loadStoredSeoAttribution } from "@/lib/seo-attribution";
import { hasActiveTierSubscription } from "@/lib/tenant-access";
import { OnboardingLivePreview } from "./OnboardingLivePreview";
import { OnboardingWizard } from "./OnboardingWizard";
import type { SignupStoreDraft } from "./SignupStoreSetupSection";

type AuthTab = "login" | "signup";

export function ConsoleAuthPage() {
  const {
    settings,
    principal,
    sessionExpired,
    clearSessionExpired,
    establishSession,
    updateSettings,
  } = useAuth();
  const { t } = useI18n();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawStateFrom = (location.state as { from?: string } | null)?.from;
  const queryReturn = searchParams.get("returnTo")?.trim() ?? "";
  const from = sanitizeReturnTo(rawStateFrom || queryReturn, ROUTES.consoleOverview);

  const initialHandleRaw = searchParams.get("handle")?.trim() ?? "";
  const initialHandle = normalizeHandleInput(initialHandleRaw);
  const queryTab = searchParams.get("tab");
  const selectedPlan = searchParams.get("plan")?.trim() ?? "";
  const selectedBilling = searchParams.get("billing")?.trim() ?? "";
  const selectedTheme = searchParams.get("theme")?.trim() ?? "";
  const signupIntent = searchParams.get("intent")?.trim().toLowerCase() ?? "";
  const isPlayerIntent = signupIntent === "player";
  const inspiredBy = searchParams.get("inspiredBy")?.trim() ?? "";
  const reasonExpired = searchParams.get("reason") === "session_expired" || sessionExpired;
  const reasonAdminRequired = searchParams.get("reason") === "admin_auth_required";
  const archetypeParam = searchParams.get("archetype")?.trim() ?? "";
  const initialPreset = archetypePresetFor(archetypeParam);

  const savedDraft = loadOnboardingDraft();
  const urlAttribution = extractSignupAttribution(searchParams);
  const storedSeoAttribution = loadStoredSeoAttribution();
  const effectiveAttribution = mergeSignupAttribution(
    urlAttribution,
    mergeSignupAttribution(savedDraft?.attribution, storedSeoAttribution),
  );
  const hasCampaignAttribution = Boolean(
    urlAttribution?.ref_code || urlAttribution?.utm_campaign || urlAttribution?.utm_source,
  );

  const resolvedDefaultTab: AuthTab =
    queryTab === "signup" || queryTab === "login"
      ? queryTab
      : initialHandle || selectedPlan || selectedTheme || isPlayerIntent || archetypeParam || inspiredBy || hasCampaignAttribution
        ? "signup"
        : "login";

  const [tab, setTab] = useState<AuthTab>(resolvedDefaultTab);
  const queryMode = searchParams.get("mode");
  const [initialResetToken] = useState<string>(
    () => searchParams.get("token")?.trim() ?? "",
  );
  const [forgotMode, setForgotMode] = useState<boolean>(
    () => queryMode === "reset" || Boolean(initialResetToken),
  );
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(() =>
    initialHandle || selectedPlan || archetypeParam || inspiredBy
      ? 1
      : (savedDraft?.step ?? 1),
  );
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [mfaChallenge, setMfaChallenge] = useState<{
    challengeToken: string;
    methods: string[];
    emailSent: boolean;
  } | null>(null);
  const [mfaLoginCode, setMfaLoginCode] = useState("");
  const [mfaLoginBusy, setMfaLoginBusy] = useState(false);
  const [mfaResendBusy, setMfaResendBusy] = useState(false);

  useEffect(() => {
    if (searchParams.has("token") && typeof window !== "undefined") {
      const cleaned = new URL(window.location.href);
      cleaned.searchParams.delete("token");
      window.history.replaceState(null, "", cleaned.pathname + cleaned.search + cleaned.hash);
    }
  }, [searchParams]);

  useEffect(() => {
    if (queryMode === "reset" || initialResetToken) {
      setForgotMode(true);
      return;
    }
    if (queryTab === "signup" || queryTab === "login") {
      setTab(queryTab);
      setForgotMode(false);
    } else if (initialHandle || selectedPlan || archetypeParam || inspiredBy) {
      setTab("signup");
      setForgotMode(false);
    }
  }, [queryMode, initialResetToken, queryTab, initialHandle, selectedPlan, archetypeParam, inspiredBy]);

  const [email, setEmail] = useState(() => savedDraft?.email ?? "");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState(() => savedDraft?.displayName ?? "");

  const [storeDraft, setStoreDraft] = useState<SignupStoreDraft>(() => {
    const queryAppsRaw = searchParams.get("apps")?.trim() ?? "";
    const queryApps = queryAppsRaw ? sanitizeEnabledAppIds(queryAppsRaw.split(",")) : null;
    const hasExplicitRoutePreset = Boolean(initialHandle || archetypeParam || selectedTheme || queryApps);
    const defaultCurrency = detectDefaultCurrency();
    if (!hasExplicitRoutePreset && savedDraft) {
      const preset = archetypePresetFor(savedDraft.archetype);
      const savedApps = savedDraft.enabledApps
        ? sanitizeEnabledAppIds(savedDraft.enabledApps)
        : [...preset.defaultApps];
      return {
        enabled: true,
        archetype: preset.id,
        storeName: savedDraft.businessName || "",
        slug: savedDraft.handle || "",
        themeId: savedDraft.themeId || preset.defaultThemeId,
        currency: savedDraft.currency || defaultCurrency,
        publish: true,
        ebooksEnabled: savedApps.includes("ebooks"),
        mediaEnabled: savedApps.includes("media"),
        enabledApps: savedApps,
        nameTouched: Boolean(savedDraft.businessName),
        slugTouched: Boolean(savedDraft.handle),
      };
    }
    const initialApps = queryApps ?? [...initialPreset.defaultApps];
    return {
      enabled: true,
      archetype: initialPreset.id,
      storeName: initialHandle ? deriveStoreNameFromHandle(initialHandle) : "",
      slug: initialHandle,
      themeId: selectedTheme || initialPreset.defaultThemeId,
      currency: defaultCurrency,
      publish: true,
      ebooksEnabled: initialApps.includes("ebooks"),
      mediaEnabled: initialApps.includes("media"),
      enabledApps: initialApps,
      nameTouched: Boolean(initialHandle),
      slugTouched: Boolean(initialHandle),
    };
  });

  const [slugStatus, setSlugStatus] = useState<SlugStatusSnapshot>({
    normalized: storeDraft.slug,
    available: true,
    checking: false,
  });
  const [loginSubmitting, setLoginSubmitting] = useState(false);
  const [loginError, setLoginError] = useState<FriendlyAuthError | null>(null);
  const [googleOAuthError, setGoogleOAuthError] = useState<FriendlyAuthError | null>(null);
  const { remainingSecs: loginCooldownSecs, isCoolingDown: loginCoolingDown, startCooldown: startLoginCooldown, resetCooldown: resetLoginCooldown } = useRetryCountdown();
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileRequired, setTurnstileRequired] = useState(false);
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);

  const googleErrorParam = searchParams.get("google_error")?.trim() ?? "";

  useEffect(() => {
    if (!googleErrorParam) return;
    const friendly = humanizeGoogleOAuthError(googleErrorParam, t);
    setGoogleOAuthError(friendly);
    toast({
      kind: "error",
      title: friendly.title,
      description: friendly.message,
    });
    if (typeof window !== "undefined") {
      const cleaned = new URL(window.location.href);
      cleaned.searchParams.delete("google_error");
      window.history.replaceState(null, "", cleaned.pathname + cleaned.search + cleaned.hash);
    }
  }, [googleErrorParam, t, toast]);

  const isDark = settings.themeMode === "dark";

  if (principal) {
    if (!hasActiveTierSubscription(principal)) {
      const nextParams = new URLSearchParams();
      if (selectedPlan) nextParams.set("plan", selectedPlan);
      if (selectedBilling) nextParams.set("billing", selectedBilling);
      if (initialHandle) nextParams.set("handle", initialHandle);
      if (archetypeParam) nextParams.set("archetype", archetypeParam);
      if (storeDraft.enabledApps.length > 0) {
        nextParams.set("apps", storeDraft.enabledApps.join(","));
      }
      const qs = nextParams.toString();
      return (
        <Navigate
          to={qs ? `${ROUTES.onboarding}?${qs}` : ROUTES.onboarding}
          replace
        />
      );
    }
    return <Navigate to={from} replace />;
  }

  function updateStoreDraft(patch: Partial<SignupStoreDraft>) {
    setStoreDraft((prev) => {
      const next = { ...prev, ...patch };
      if (
        patch.storeName !== undefined &&
        !next.slugTouched &&
        patch.slug === undefined
      ) {
        next.slug = normalizeHandleInput(next.storeName);
      }
      if (
        patch.slug !== undefined &&
        !next.nameTouched &&
        patch.storeName === undefined
      ) {
        next.storeName = deriveStoreNameFromHandle(next.slug, displayName);
      }
      return next;
    });
  }

  async function handleLoginSubmit(e: FormEvent) {
    e.preventDefault();
    if (turnstileRequired && !turnstileToken) {
      setLoginError({
        title: t("auth.ext.err.verifyTitle"),
        message: t("auth.ext.err.verifyMsg"),
        titleKey: "auth.ext.err.verifyTitle",
        messageKey: "auth.ext.err.verifyMsg",
        canRetry: true,
      });
      return;
    }
    setLoginSubmitting(true);
    setLoginError(null);
    try {
      const loginResult = await loginPlatformAccount({
        email: email.trim(),
        password,
        ...(turnstileToken ? { turnstile_token: turnstileToken } : {}),
      });
      if (isLoginMfaChallenge(loginResult)) {
        setMfaChallenge({
          challengeToken: loginResult.challenge_token,
          methods: loginResult.methods,
          emailSent: loginResult.email_sent,
        });
        setMfaLoginCode("");
        return;
      }
      const nextPrincipal = await establishSession(loginResult);
      resetLoginCooldown();
      toast({ kind: "success", title: t("auth.ext.welcomeBack") });
      const nextTarget =
        from === ROUTES.consoleOverview && !hasActiveTierSubscription(nextPrincipal)
          ? ROUTES.onboardingPlan
          : from;
      navigate(nextTarget, { replace: true });
    } catch (err) {
      setTurnstileResetKey((k) => k + 1);
      const friendly = humanizeAuthError(err, "login", t);
      setLoginError(friendly);
      if (friendly.retryAfterSecs) {
        startLoginCooldown(friendly.retryAfterSecs);
      }
      toast({
        kind: "error",
        title: friendly.title,
        description: friendly.message,
      });
    } finally {
      setLoginSubmitting(false);
    }
  }

  function switchAuthTab(nextTab: "login" | "signup") {
    setLoginError(null);
    setGoogleOAuthError(null);
    setForgotMode(false);
    setTab(nextTab);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set("tab", nextTab);
    setSearchParams(nextParams, { replace: true });
  }

  return (
    <div className="console-dispatch-shell min-h-screen flex flex-col bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-primary-foreground focus:shadow-lg"
      >
        {t("a11y.skipToMain")}
      </a>

      <header className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
        <div className="flex items-center gap-2">
          <Link
            to={ROUTES.home}
            className="dispatch-tap inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            {t("store.nav.home")}
          </Link>
        </div>
        <div className="flex items-center gap-1.5">
          <LanguageSwitcher compact align="end" />
          <AccessibilityMenu compact />
          <button
            type="button"
            aria-label={t("console.toggleThemeAria")}
            onClick={() => updateSettings({ themeMode: isDark ? "light" : "dark" })}
            className="dispatch-tap inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full border border-border bg-card text-foreground transition-colors hover:bg-muted cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {isDark ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-5xl flex-1 items-center justify-center px-4 py-4 sm:py-8"
      >
        <div className="grid w-full grid-cols-1 items-start gap-8 lg:grid-cols-12">
          <div className="mx-auto w-full max-w-md space-y-4 lg:col-span-7 lg:max-w-none">
            <div className="flex items-center gap-3 px-1">
              <div
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--dispatch-dock)] text-sm font-extrabold text-[var(--dispatch-dock-foreground)] shadow-xs"
                aria-hidden="true"
              >
                GX
              </div>
              <div>
                <h1 className="text-xl font-extrabold tracking-tight text-foreground">
                  {tab === "signup" ? t("console.auth.tabSignup") : t("console.auth.cardTitle")}
                </h1>
                <p className="text-xs text-muted-foreground">
                  {tab === "signup" ? t("onboarding.step1Summary") : t("console.auth.subtitle")}
                </p>
              </div>
            </div>

            {reasonExpired && (
              <div
                role="status"
                className="flex items-center justify-between gap-3 rounded-xl border border-amber-300/60 bg-amber-50/80 px-4 py-2.5 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200"
              >
                <span>{t("auth.ext.sessionExpiredBanner")}</span>
                <button
                  type="button"
                  onClick={clearSessionExpired}
                  className="shrink-0 font-semibold underline cursor-pointer"
                >
                  {t("common.close")}
                </button>
              </div>
            )}

            {reasonAdminRequired && (
              <div
                role="status"
                className="flex items-center justify-between gap-3 rounded-xl border border-sky-300/60 bg-sky-50/80 px-4 py-2.5 text-xs text-sky-900 dark:border-sky-800/60 dark:bg-sky-950/30 dark:text-sky-200"
              >
                <span>{t("auth.ext.adminRequiredBanner")}</span>
              </div>
            )}

            {(initialHandle || selectedPlan || selectedTheme || isPlayerIntent || inspiredBy) && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/25 bg-accent/60 px-4 py-2.5 text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-accent-foreground">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  {isPlayerIntent
                    ? "Free GALX player & studio account — unlock browser games now or publish your own HTML5/WASM builds"
                    : initialHandle
                      ? t("auth.ext.claimingHandle")
                      : inspiredBy
                        ? t("auth.ext.inspiredBy", { name: inspiredBy })
                        : selectedTheme
                          ? `Pre-selected template theme: ${selectedTheme}`
                          : t("auth.ext.starterSetupPlan", {
                              plan: selectedBilling ? `${selectedPlan} · ${selectedBilling}` : selectedPlan,
                            })}
                </span>
                {initialHandle && (
                  <span className="font-mono font-semibold text-foreground">
                    galx.ai/store/{initialHandle}
                  </span>
                )}
                {!initialHandle && selectedTheme && !isPlayerIntent && (
                  <span className="font-mono text-[11px] font-semibold text-foreground">
                    {selectedTheme} · $0
                  </span>
                )}
              </div>
            )}

            <Card className="rounded-3xl">
              <div className="border-b border-border p-4 sm:p-5">
                <div
                  role="tablist"
                  aria-label={t("console.auth.cardTitle")}
                  className="grid grid-cols-2 rounded-2xl border border-border bg-muted p-1 text-xs"
                >
                  {(["login", "signup"] as const).map((tabKey) => (
                    <button
                      key={tabKey}
                      id={`auth-tab-${tabKey}`}
                      type="button"
                      role="tab"
                      aria-selected={tab === tabKey}
                      aria-controls="auth-tabpanel"
                      onClick={() => switchAuthTab(tabKey)}
                      className={`dispatch-tap min-h-[42px] rounded-xl px-3 py-1.5 font-bold transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        tab === tabKey
                          ? "bg-card text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {tabKey === "signup" ? t("console.auth.tabSignup") : t("console.auth.tabLogin")}
                    </button>
                  ))}
                </div>
              </div>
              <CardBody>
                <div id="auth-tabpanel" role="tabpanel" aria-labelledby={`auth-tab-${tab}`}>
                  {googleOAuthError && !forgotMode && (
                    <div className="mb-4">
                      <AuthErrorAlert error={googleOAuthError} />
                    </div>
                  )}
                  {forgotMode ? (
                    <PasswordResetPanel
                      initialEmail={email}
                      initialToken={initialResetToken}
                      turnstileAction="platform_forgot_password"
                      isDark={isDark}
                      contextLabel={t("console.auth.brand")}
                      onRequestReset={(targetEmail, token) =>
                        requestPlatformPasswordReset({
                          email: targetEmail,
                          ...(token ? { turnstile_token: token } : {}),
                        })
                      }
                      onConfirmReset={(resetToken, nextPassword, mfaCode) =>
                        confirmPlatformPasswordReset({
                          token: resetToken,
                          new_password: nextPassword,
                          ...(mfaCode ? { mfa_code: mfaCode } : {}),
                        })
                      }
                      onSendReset2faEmail={(resetToken) => sendResetPassword2FAEmail(resetToken)}
                      onCompleted={(recovered) => {
                        if (recovered) setEmail(recovered);
                        setPassword("");
                        setForgotMode(false);
                        setTab("login");
                        toast({
                          kind: "success",
                          title: t("auth.ext.passwordUpdated"),
                          description: t("auth.ext.passwordUpdatedDesc"),
                        });
                      }}
                      onBackToSignIn={() => setForgotMode(false)}
                    />
                  ) : tab === "login" && mfaChallenge ? (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        setLoginError(null);
                        setMfaLoginBusy(true);
                        try {
                          const session = await verifyLogin2FA({
                            challenge_token: mfaChallenge.challengeToken,
                            code: mfaLoginCode.trim(),
                          });
                          const nextPrincipal = await establishSession(session);
                          resetLoginCooldown();
                          setMfaChallenge(null);
                          toast({ kind: "success", title: t("auth.ext.welcomeBack") });
                          const nextTarget =
                            from === ROUTES.consoleOverview && !hasActiveTierSubscription(nextPrincipal)
                              ? ROUTES.onboardingPlan
                              : from;
                          navigate(nextTarget, { replace: true });
                        } catch (err) {
                          setLoginError({
                            title: t("auth.ext.mfaTitle"),
                            message:
                              err instanceof Error ? err.message : t("auth.ext.err.connectionMsg"),
                            titleKey: "auth.ext.mfaTitle",
                            messageKey: "auth.ext.err.connectionMsg",
                            canRetry: true,
                          });
                        } finally {
                          setMfaLoginBusy(false);
                        }
                      }}
                      className="space-y-4"
                    >
                      <div className="rounded-xl border border-primary/30 bg-primary/5 p-3.5 text-xs space-y-1">
                        <p className="font-semibold text-foreground flex items-center gap-1.5">
                          <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                          {t("auth.ext.mfaTitle")}
                        </p>
                        <p className="text-muted-foreground">{t("auth.ext.mfaLoginDesc")}</p>
                        {mfaChallenge.emailSent && (
                          <p className="text-emerald-700 dark:text-emerald-300 font-medium">
                            {t("auth.ext.mfaEmailSent")}
                          </p>
                        )}
                      </div>
                      <Field label={t("auth.ext.mfaCodeLabel")} htmlFor="auth-login-mfa-code">
                        <Input
                          id="auth-login-mfa-code"
                          required
                          autoFocus
                          autoComplete="one-time-code"
                          value={mfaLoginCode}
                          onChange={(e) => {
                            setLoginError(null);
                            setMfaLoginCode(e.target.value);
                          }}
                          placeholder={t("auth.ext.mfaCodePlaceholder")}
                        />
                      </Field>
                      {loginError && <AuthErrorAlert error={loginError} />}
                      <div className="flex flex-col gap-2">
                        <Button type="submit" disabled={mfaLoginBusy} className="w-full">
                          {mfaLoginBusy ? t("common.loading") : t("auth.ext.mfaVerifySignIn")}
                        </Button>
                        {mfaChallenge.methods.includes("email_otp") && (
                          <Button
                            type="button"
                            variant="outline"
                            disabled={mfaResendBusy}
                            onClick={async () => {
                              setMfaResendBusy(true);
                              setLoginError(null);
                              try {
                                const res = await resendLogin2FAEmail(mfaChallenge.challengeToken);
                                toast({ kind: "success", title: res.message });
                              } catch (err) {
                                toast({
                                  kind: "error",
                                  title:
                                    err instanceof Error
                                      ? err.message
                                      : t("auth.ext.err.connectionMsg"),
                                });
                              } finally {
                                setMfaResendBusy(false);
                              }
                            }}
                          >
                            {mfaResendBusy ? t("common.loading") : t("auth.ext.mfaResendEmailCode")}
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => {
                            setMfaChallenge(null);
                            setMfaLoginCode("");
                            setLoginError(null);
                          }}
                        >
                          {t("auth.ext.backToSignIn")}
                        </Button>
                      </div>
                    </form>
                  ) : tab === "login" ? (
                    <div className="space-y-4">
                      <GoogleSignInButton returnTo={from} mode="login" />
                      <form onSubmit={handleLoginSubmit} className="space-y-4">
                      <Field label={t("console.auth.email")} htmlFor="auth-email">
                        <Input
                          id="auth-email"
                          type="email"
                          required
                          autoComplete="email"
                          value={email}
                          onChange={(e) => {
                            setLoginError(null);
                            setEmail(e.target.value);
                          }}
                          placeholder="you@yourbrand.com"
                          className="min-h-[46px] text-base sm:text-sm"
                        />
                      </Field>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <label
                            htmlFor="auth-pass"
                            className="block text-xs font-medium text-foreground"
                          >
                            {t("console.auth.password")}
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              setLoginError(null);
                              setForgotMode(true);
                            }}
                            className="text-xs font-medium text-primary hover:underline cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
                          >
                            {t("auth.ext.forgotPassword")}
                          </button>
                        </div>
                        <div className="relative">
                          <Input
                            id="auth-pass"
                            type={showLoginPassword ? "text" : "password"}
                            required
                            autoComplete="current-password"
                            value={password}
                            onChange={(e) => {
                              setLoginError(null);
                              setPassword(e.target.value);
                            }}
                            placeholder="••••••••"
                            className="min-h-[46px] pe-10 text-base sm:text-sm"
                          />
                          <button
                            type="button"
                            onClick={() => setShowLoginPassword((v) => !v)}
                            aria-label={showLoginPassword ? t("auth.ext.hidePassword") : t("auth.ext.showPassword")}
                            className="absolute end-1 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                          >
                            {showLoginPassword ? (
                              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      </div>

                      {loginError && (
                        <AuthErrorAlert
                          error={loginError}
                          countdownSecs={loginCooldownSecs}
                          showResetAction={!loginError.isRateLimited && !loginError.isOverloaded}
                          onResetPassword={() => {
                            setLoginError(null);
                            setForgotMode(true);
                          }}
                        />
                      )}

                      <TurnstileWidget
                        action="platform_login"
                        theme={isDark ? "dark" : "light"}
                        resetKey={turnstileResetKey}
                        onTokenChange={setTurnstileToken}
                        onRequiredChange={setTurnstileRequired}
                      />

                      <Button
                        type="submit"
                        className="min-h-[46px] w-full"
                        loading={loginSubmitting}
                        disabled={loginCoolingDown || (turnstileRequired && !turnstileToken)}
                      >
                        {loginCoolingDown
                          ? t("auth.ext.retryIn", { time: formatRetryCountdown(loginCooldownSecs) })
                          : t("console.auth.submitLogin")}
                      </Button>

                      <button
                        type="button"
                        onClick={() => switchAuthTab("signup")}
                        className="dispatch-tap flex min-h-[44px] w-full items-center justify-between rounded-2xl border border-border bg-background px-4 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span>{t("store.account.needAccount")}</span>
                        <span className="font-bold text-primary">
                          {t("console.auth.submitSignup")} →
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
                    </div>
                  ) : (
                    <OnboardingWizard
                      step={wizardStep}
                      onStepChange={setWizardStep}
                      email={email}
                      onEmailChange={setEmail}
                      password={password}
                      onPasswordChange={setPassword}
                      displayName={displayName}
                      onDisplayNameChange={setDisplayName}
                      storeDraft={storeDraft}
                      onStoreDraftChange={updateStoreDraft}
                      slugStatus={slugStatus}
                      onSlugStatusChange={setSlugStatus}
                      selectedPlan={selectedPlan}
                      selectedBilling={selectedBilling}
                      marketingReturnTo={from}
                      attribution={effectiveAttribution}
                      onSwitchToLogin={(prefillEmail) => {
                        if (prefillEmail) setEmail(prefillEmail);
                        setPassword("");
                        switchAuthTab("login");
                      }}
                      onCompleteNavigate={(target, navState) =>
                        navigate(target, { replace: true, ...(navState ? { state: navState } : {}) })
                      }
                    />
                  )}
                </div>
              </CardBody>
            </Card>
          </div>

          {/* Right column: Shopify-inspired contextual preview or security reassurance */}
          <div className="hidden lg:block lg:col-span-5 lg:sticky lg:top-8">
            {tab === "signup" ? (
              <OnboardingLivePreview
                storeName={storeDraft.storeName || deriveStoreNameFromHandle(storeDraft.slug, displayName)}
                handle={storeDraft.slug}
                archetype={storeDraft.archetype}
                themeId={storeDraft.themeId}
                currency={storeDraft.currency}
                inspiredBy={inspiredBy || null}
              />
            ) : (
              <aside
                aria-label={t("auth.ext.benefitsTitle")}
                className="space-y-4 rounded-2xl border border-border bg-card p-6 shadow-sm"
              >
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <LockKeyhole className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-base font-semibold text-foreground">
                    {t("auth.ext.benefitsTitle")}
                  </h2>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {t("auth.ext.benefitsDesc")}
                  </p>
                </div>
                <ul className="space-y-2.5 border-t border-border pt-4 text-xs text-muted-foreground">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    {t("auth.ext.benefit1")}
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    {t("auth.ext.benefit2")}
                  </li>
                  <li className="flex items-start gap-2">
                    <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    {t("auth.ext.benefit3")}
                  </li>
                </ul>
              </aside>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
