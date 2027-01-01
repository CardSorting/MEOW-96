// [LAYER: UI]
import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, CheckCircle2, Eye, EyeOff, KeyRound, Mail, ShieldCheck } from "lucide-react";
import { ApiError } from "@/api/http";
import { TurnstileWidget } from "@/components/ui/TurnstileWidget";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Input";
import { PasswordStrengthMeter } from "@/components/ui/PasswordStrengthMeter";
import { useI18n } from "@/i18n/context";
import { classifySecurityError, formatSecurityCountdown } from "@/lib/auth-errors";

interface PasswordResetPanelProps {
  initialEmail?: string;
  initialToken?: string;
  turnstileAction: string;
  isDark?: boolean;
  contextLabel?: string;
  onRequestReset: (
    email: string,
    turnstileToken?: string,
  ) => Promise<{ message: string; dev_reset_token?: string }>;
  onConfirmReset: (
    token: string,
    newPassword: string,
    mfaCode?: string,
  ) => Promise<{ email: string; message: string }>;
  onSendReset2faEmail?: (
    token: string,
  ) => Promise<{ status: string; email_sent: boolean; message: string }>;
  onCompleted: (email: string) => void;
  onBackToSignIn: () => void;
}

export function PasswordResetPanel({
  initialEmail = "",
  initialToken = "",
  turnstileAction,
  isDark = false,
  contextLabel,
  onRequestReset,
  onConfirmReset,
  onSendReset2faEmail,
  onCompleted,
  onBackToSignIn,
}: PasswordResetPanelProps) {
  const { t } = useI18n();
  const [step, setStep] = useState<"request" | "confirm" | "done">(
    initialToken.trim() ? "confirm" : "request",
  );
  const [email, setEmail] = useState(initialEmail);
  const [token, setToken] = useState(initialToken);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [devResetToken, setDevResetToken] = useState<string | null>(null);
  const [recoveredEmail, setRecoveredEmail] = useState<string>(initialEmail);
  const [resendCooldownSec, setResendCooldownSec] = useState(0);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaCode, setMfaCode] = useState("");
  const [mfaEmailSending, setMfaEmailSending] = useState(false);
  const [mfaEmailNotice, setMfaEmailNotice] = useState<string | null>(null);

  useEffect(() => {
    if (resendCooldownSec <= 0) return;
    const id = window.setInterval(() => {
      setResendCooldownSec((s) => (s <= 1 ? 0 : s - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [resendCooldownSec]);

  useEffect(() => {
    if (initialToken.trim()) {
      setToken(initialToken.trim());
      setStep("confirm");
    }
  }, [initialToken]);

  async function handleRequestSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    setDevResetToken(null);
    setBusy(true);
    try {
      const res = await onRequestReset(email.trim(), turnstileToken ?? undefined);
      setInfoMessage(res.message);
      setResendCooldownSec(60);
      if (res.dev_reset_token) {
        setDevResetToken(res.dev_reset_token);
        setToken(res.dev_reset_token);
      } else {
        setStep("confirm");
      }
    } catch (err) {
      const classified = classifySecurityError(err, "reset", t);
      setError(
        classified.kind !== "unknown"
          ? classified.message
          : err instanceof Error && err.message.trim()
            ? err.message
            : t("auth.ext.err.connectionMsg"),
      );
      setTurnstileToken(null);
      setTurnstileResetKey((k) => k + 1);
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!token.trim()) {
      setError(t("auth.ext.resetCodeHint"));
      return;
    }
    if (newPassword.length < 8) {
      setError(t("auth.ext.err.passTooShort"));
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(t("auth.ext.passwordsMismatch"));
      return;
    }
    setBusy(true);
    try {
      const res = await onConfirmReset(
        token.trim(),
        newPassword,
        mfaCode.trim() || undefined,
      );
      setRecoveredEmail(res.email || email.trim());
      setInfoMessage(res.message);
      setStep("done");
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.code === "mfa_required" || err.code === "invalid_mfa_code")
      ) {
        setMfaRequired(true);
        setError(
          err.code === "invalid_mfa_code"
            ? err.message
            : null,
        );
        if (err.code === "mfa_required") {
          setMfaEmailNotice(t("auth.ext.mfaResetDesc"));
        }
        return;
      }
      const classified = classifySecurityError(err, "reset", t);
      setError(
        classified.kind !== "unknown"
          ? classified.message
          : err instanceof Error && err.message.trim()
            ? err.message
            : t("auth.ext.resetErrInvalid"),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBackToSignIn}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          {t("auth.ext.backToSignIn")}
        </button>
        <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
          <ShieldCheck className="h-3 w-3 text-primary" aria-hidden="true" />
          {contextLabel ?? t("auth.ext.accountRecovery")}
        </span>
      </div>

      {step === "request" && (
        <form onSubmit={handleRequestSubmit} className="space-y-4">
          <div className="rounded-xl border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
            <p className="font-semibold text-foreground flex items-center gap-1.5">
              <Mail className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              {t("auth.ext.resetTitle")}
            </p>
            <p className="mt-1">{t("auth.ext.resetDesc")}</p>
          </div>

          <Field label={t("store.checkout.email")} htmlFor="reset-request-email">
            <Input
              id="reset-request-email"
              type="email"
              required
              autoFocus
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setError(null);
                setEmail(e.target.value);
              }}
              placeholder="you@example.com"
            />
          </Field>

          <TurnstileWidget
            action={turnstileAction}
            theme={isDark ? "dark" : "light"}
            resetKey={turnstileResetKey}
            onTokenChange={setTurnstileToken}
          />

          {infoMessage && (
            <div
              role="status"
              className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-3 text-xs text-emerald-950 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200 space-y-2"
            >
              <p className="font-medium">{infoMessage}</p>
              {devResetToken && (
                <div className="rounded-lg border border-emerald-300/70 bg-background/80 p-2.5 space-y-2">
                  <p className="text-[11px] text-muted-foreground">
                    {t("auth.ext.resetCodeHint")}
                  </p>
                  <code className="block break-all rounded bg-muted px-2 py-1 text-[11px] font-mono text-foreground">
                    {devResetToken}
                  </code>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      setToken(devResetToken);
                      setStep("confirm");
                    }}
                  >
                    {t("auth.ext.newPassword")}
                  </Button>
                </div>
              )}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50/80 p-3 text-xs text-red-900 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200"
            >
              {error}
            </div>
          )}

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button type="submit" disabled={busy || resendCooldownSec > 0} className="flex-1">
              {busy
                ? t("common.loading")
                : resendCooldownSec > 0
                  ? t("auth.ext.retryIn", { time: formatSecurityCountdown(resendCooldownSec) })
                  : t("auth.ext.sendResetLink")}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setError(null);
                setStep("confirm");
              }}
            >
              {t("auth.ext.haveCode")}
            </Button>
          </div>
          <p className="text-[11px] text-muted-foreground">{t("auth.ext.spamTip")}</p>
        </form>
      )}

      {step === "confirm" && (
        <form onSubmit={handleConfirmSubmit} className="space-y-4">
          <div className="rounded-xl border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
            <p className="font-semibold text-foreground flex items-center gap-1.5">
              <KeyRound className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              {t("auth.ext.newPassword")}
            </p>
            <p className="mt-1">{t("auth.ext.newPassDesc")}</p>
          </div>

          <Field
            label={t("auth.ext.resetCode")}
            htmlFor="reset-token-input"
            hint={t("auth.ext.resetCodeHint")}
          >
            <Input
              id="reset-token-input"
              required
              autoComplete="one-time-code"
              value={token}
              onChange={(e) => {
                setError(null);
                setToken(e.target.value);
              }}
              placeholder="rst_..."
            />
          </Field>

          <div className="space-y-1.5">
            <label
              htmlFor="reset-new-password"
              className="block text-xs font-medium text-foreground"
            >
              {t("auth.ext.newPassword")}
            </label>
            <div className="relative">
              <Input
                id="reset-new-password"
                type={showNewPassword ? "text" : "password"}
                required
                minLength={8}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => {
                  setError(null);
                  setNewPassword(e.target.value);
                }}
                placeholder={t("auth.ext.minCharsPlaceholder")}
                className="pe-10"
              />
              <button
                type="button"
                onClick={() => setShowNewPassword((v) => !v)}
                aria-label={showNewPassword ? t("auth.ext.hidePassword") : t("auth.ext.showPassword")}
                className="absolute end-1.5 top-1 inline-flex h-7 w-7 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
              >
                {showNewPassword ? (
                  <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
            <PasswordStrengthMeter id="reset-pass-strength" password={newPassword} />
          </div>

          <Field label={t("auth.ext.confirmNewPassword")} htmlFor="reset-confirm-password">
            <Input
              id="reset-confirm-password"
              type={showNewPassword ? "text" : "password"}
              required
              minLength={8}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => {
                setError(null);
                setConfirmPassword(e.target.value);
              }}
              placeholder={t("auth.ext.confirmNewPassword")}
            />
            {confirmPassword.length > 0 && (
              <p
                aria-live="polite"
                className={
                  newPassword === confirmPassword
                    ? "mt-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400"
                    : "mt-1 text-[11px] font-medium text-amber-600 dark:text-amber-400"
                }
              >
                {newPassword === confirmPassword
                  ? t("auth.ext.passwordsMatch")
                  : t("auth.ext.passwordsMismatch")}
              </p>
            )}
          </Field>

          {mfaRequired && (
            <div className="rounded-xl border border-primary/30 bg-primary/5 p-3.5 space-y-3">
              <div className="flex items-start gap-2 text-xs">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="font-semibold text-foreground">{t("auth.ext.mfaTitle")}</p>
                  <p className="text-muted-foreground">
                    {mfaEmailNotice ?? t("auth.ext.mfaResetDesc")}
                  </p>
                </div>
              </div>
              <Field label={t("auth.ext.mfaCodeLabel")} htmlFor="reset-mfa-code">
                <Input
                  id="reset-mfa-code"
                  required
                  autoComplete="one-time-code"
                  value={mfaCode}
                  onChange={(e) => {
                    setError(null);
                    setMfaCode(e.target.value);
                  }}
                  placeholder={t("auth.ext.mfaCodePlaceholder")}
                />
              </Field>
              {onSendReset2faEmail && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={mfaEmailSending}
                  onClick={async () => {
                    setError(null);
                    setMfaEmailSending(true);
                    try {
                      const sent = await onSendReset2faEmail(token.trim());
                      setMfaEmailNotice(sent.message || t("auth.ext.mfaEmailSent"));
                    } catch (sendErr) {
                      setError(
                        sendErr instanceof Error ? sendErr.message : t("auth.ext.err.connectionMsg"),
                      );
                    } finally {
                      setMfaEmailSending(false);
                    }
                  }}
                >
                  <Mail className="h-3.5 w-3.5 me-1.5" aria-hidden="true" />
                  {mfaEmailSending ? t("common.loading") : t("auth.ext.mfaSendEmailCode")}
                </Button>
              )}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50/80 p-3 text-xs text-red-900 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200"
            >
              {error}
            </div>
          )}

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button type="submit" disabled={busy} className="flex-1">
              {busy ? t("common.loading") : t("common.save")}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setError(null);
                setStep("request");
              }}
            >
              {t("auth.ext.sendResetLink")}
            </Button>
          </div>
        </form>
      )}

      {step === "done" && (
        <div className="space-y-4 rounded-xl border border-emerald-200 bg-emerald-50/80 p-4 text-xs text-emerald-950 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-semibold text-sm">{t("auth.ext.passwordUpdated")}</p>
              <p>{infoMessage || t("auth.ext.passwordUpdatedDesc")}</p>
            </div>
          </div>
          <Button
            type="button"
            className="w-full"
            onClick={() => onCompleted(recoveredEmail)}
          >
            {t("auth.ext.backToSignIn")}
          </Button>
        </div>
      )}
    </div>
  );
}
