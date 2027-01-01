// [LAYER: UI]
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { KeyRound, Mail, RefreshCw, ShieldAlert, ShieldCheck, Smartphone } from "lucide-react";
import {
  confirmTotp2FA,
  disable2FA,
  get2FAStatus,
  regenerateRecoveryCodes,
  setupTotp2FA,
  toggleEmail2FA,
  type TotpSetupResponse,
  type TwoFactorStatusResponse,
} from "@/api/auth";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field, Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";

export function TwoFactorSettingsCard() {
  const { toast } = useToast();
  const [status, setStatus] = useState<TwoFactorStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [totpSetup, setTotpSetup] = useState<TotpSetupResponse | null>(null);
  const [totpConfirmCode, setTotpConfirmCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);

  const [stepUpPassword, setStepUpPassword] = useState("");
  const [disableCode, setDisableCode] = useState("");
  const [showDisableForm, setShowDisableForm] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const s = await get2FAStatus();
      setStatus(s);
    } catch {
      setStatus(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function handleStartTotpSetup() {
    setBusy(true);
    try {
      const res = await setupTotp2FA();
      setTotpSetup(res);
      setTotpConfirmCode("");
    } catch (err) {
      toast({ kind: "error", title: err instanceof Error ? err.message : "Failed to start 2FA setup" });
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmTotp(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await confirmTotp2FA(totpConfirmCode.trim());
      setRecoveryCodes(res.recovery_codes);
      setTotpSetup(null);
      setTotpConfirmCode("");
      await refresh();
      toast({ kind: "success", title: "Authenticator 2FA enabled" });
    } catch (err) {
      toast({ kind: "error", title: err instanceof Error ? err.message : "Invalid authenticator code" });
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleEmail2FA(enable: boolean) {
    if (!stepUpPassword.trim()) {
      toast({ kind: "error", title: "Enter your current password to update Email 2FA" });
      return;
    }
    setBusy(true);
    try {
      const res = await toggleEmail2FA(enable, stepUpPassword);
      if (res.recovery_codes) {
        setRecoveryCodes(res.recovery_codes);
      }
      setStepUpPassword("");
      await refresh();
      toast({
        kind: "success",
        title: enable ? "Email 2FA enabled" : "Email 2FA disabled",
      });
    } catch (err) {
      toast({ kind: "error", title: err instanceof Error ? err.message : "Failed to update Email 2FA" });
    } finally {
      setBusy(false);
    }
  }

  async function handleRegenerateCodes() {
    if (!stepUpPassword.trim()) {
      toast({ kind: "error", title: "Enter your current password to regenerate recovery codes" });
      return;
    }
    setBusy(true);
    try {
      const res = await regenerateRecoveryCodes(stepUpPassword);
      setRecoveryCodes(res.recovery_codes);
      setStepUpPassword("");
      await refresh();
      toast({ kind: "success", title: "Recovery codes regenerated" });
    } catch (err) {
      toast({ kind: "error", title: err instanceof Error ? err.message : "Failed to regenerate codes" });
    } finally {
      setBusy(false);
    }
  }

  async function handleDisableAll(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await disable2FA(stepUpPassword, disableCode.trim() || undefined);
      setStepUpPassword("");
      setDisableCode("");
      setShowDisableForm(false);
      setRecoveryCodes(null);
      await refresh();
      toast({ kind: "success", title: "Two-factor authentication disabled" });
    } catch (err) {
      toast({ kind: "error", title: err instanceof Error ? err.message : "Failed to disable 2FA" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title="Two-Factor Authentication & Takeover Protection"
        description="Protect sign-in and password resets with an authenticator app, Cloudflare-delivered email verification codes, and single-use recovery codes."
        badge={
          status ? (
            <Badge tone={status.mfa_enabled ? "success" : "neutral"}>
              {status.mfa_enabled ? "2FA Active" : "Not Enabled"}
            </Badge>
          ) : null
        }
      />
      <CardBody className="space-y-4 text-xs">
        {loading ? (
          <p className="text-muted-foreground">Loading security status…</p>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-border bg-background-lighter p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-foreground flex items-center gap-1.5">
                    <Smartphone className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    Authenticator App (TOTP)
                  </span>
                  <Badge tone={status?.totp_enabled ? "success" : "neutral"}>
                    {status?.totp_enabled ? "Enabled" : "Off"}
                  </Badge>
                </div>
                <p className="text-muted-foreground">
                  Uses RFC 6238 6-digit codes from 1Password, Authy, Google Authenticator, or Apple Passwords.
                </p>
                {!status?.totp_enabled && !totpSetup && (
                  <Button type="button" size="sm" disabled={busy} onClick={handleStartTotpSetup}>
                    Set up authenticator
                  </Button>
                )}
              </div>

              <div className="rounded-xl border border-border bg-background-lighter p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-foreground flex items-center gap-1.5">
                    <Mail className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    Email 2FA Verification
                  </span>
                  <Badge tone={status?.email_2fa_enabled ? "success" : "neutral"}>
                    {status?.email_2fa_enabled ? "Enabled" : "Off"}
                  </Badge>
                </div>
                <p className="text-muted-foreground">
                  Sends a single-use 6-digit security code to your account email on sign-in and password reset.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={status?.email_2fa_enabled ? "outline" : "primary"}
                    disabled={busy}
                    onClick={() => handleToggleEmail2FA(!status?.email_2fa_enabled)}
                  >
                    {status?.email_2fa_enabled ? "Disable Email 2FA" : "Enable Email 2FA"}
                  </Button>
                </div>
              </div>
            </div>

            {totpSetup && (
              <form
                onSubmit={handleConfirmTotp}
                className="rounded-xl border border-primary/30 bg-primary/5 p-4 space-y-3"
              >
                <p className="font-semibold text-foreground flex items-center gap-1.5">
                  <KeyRound className="h-4 w-4 text-primary" aria-hidden="true" />
                  Finish Authenticator Setup
                </p>
                <p className="text-muted-foreground">
                  Add this setup key to your authenticator app, then enter the 6-digit code it generates.
                </p>
                <div className="rounded-lg border border-border bg-background p-2.5 space-y-1.5">
                  <p className="text-[11px] font-medium text-muted-foreground">Manual setup key</p>
                  <code className="block break-all font-mono text-xs text-foreground select-all">
                    {totpSetup.secret}
                  </code>
                </div>
                <Field label="6-digit authenticator code" htmlFor="totp-confirm-code">
                  <Input
                    id="totp-confirm-code"
                    required
                    autoComplete="one-time-code"
                    value={totpConfirmCode}
                    onChange={(e) => setTotpConfirmCode(e.target.value)}
                    placeholder="123456"
                  />
                </Field>
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" size="sm" disabled={busy}>
                    Verify &amp; enable TOTP
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setTotpSetup(null)}
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            )}

            {recoveryCodes && (
              <div
                role="status"
                className="rounded-xl border border-emerald-300/70 bg-emerald-50/70 dark:border-emerald-900/50 dark:bg-emerald-950/30 p-4 space-y-2.5"
              >
                <p className="font-semibold text-emerald-950 dark:text-emerald-200 flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  Save Your Single-Use Recovery Codes
                </p>
                <p className="text-emerald-900/80 dark:text-emerald-200/80">
                  Each code works once if you lose access to your authenticator or email. Store them in a password manager — they will not be shown again.
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {recoveryCodes.map((c) => (
                    <code
                      key={c}
                      className="rounded border border-emerald-300/60 bg-background px-2 py-1 text-center font-mono text-[11px] text-foreground select-all"
                    >
                      {c}
                    </code>
                  ))}
                </div>
              </div>
            )}

            <div className="rounded-xl border border-border bg-background-lighter p-3.5 space-y-3">
              <Field
                label="Current password (required for Email 2FA toggle, recovery codes, or disabling 2FA)"
                htmlFor="mfa-stepup-password"
              >
                <Input
                  id="mfa-stepup-password"
                  type="password"
                  autoComplete="current-password"
                  value={stepUpPassword}
                  onChange={(e) => setStepUpPassword(e.target.value)}
                  placeholder="Enter current password"
                />
              </Field>

              {status?.mfa_enabled && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-muted-foreground">
                    Recovery codes remaining: <strong className="text-foreground">{status.recovery_codes_remaining}</strong>
                  </span>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={handleRegenerateCodes}
                    >
                      <RefreshCw className="h-3.5 w-3.5 me-1.5" aria-hidden="true" />
                      Regenerate recovery codes
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => setShowDisableForm((v) => !v)}
                    >
                      <ShieldAlert className="h-3.5 w-3.5 me-1.5" aria-hidden="true" />
                      Disable 2FA
                    </Button>
                  </div>
                </div>
              )}

              {showDisableForm && status?.mfa_enabled && (
                <form onSubmit={handleDisableAll} className="pt-2 border-t border-border space-y-3">
                  {status.totp_enabled && (
                    <Field label="Authenticator or recovery code" htmlFor="mfa-disable-code">
                      <Input
                        id="mfa-disable-code"
                        required
                        autoComplete="one-time-code"
                        value={disableCode}
                        onChange={(e) => setDisableCode(e.target.value)}
                        placeholder="6-digit code or XXXX-XXXX"
                      />
                    </Field>
                  )}
                  <Button type="submit" size="sm" variant="destructive" disabled={busy}>
                    Confirm disable all 2FA
                  </Button>
                </form>
              )}
            </div>
          </>
        )}
      </CardBody>
    </Card>
  );
}
