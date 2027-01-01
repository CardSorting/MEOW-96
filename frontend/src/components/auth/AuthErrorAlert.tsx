// [LAYER: UI]
import { useState } from "react";
import { Check, Clock, Copy } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useI18n } from "@/i18n/context";
import { formatRetryCountdown, type FriendlyAuthError } from "@/lib/onboarding";

interface AuthErrorAlertProps {
  error: FriendlyAuthError;
  countdownSecs?: number;
  email?: string;
  showResetAction?: boolean;
  onResetPassword?: () => void;
  onSwitchToLogin?: () => void;
}

export function AuthErrorAlert({
  error,
  countdownSecs = 0,
  email,
  showResetAction = false,
  onResetPassword,
  onSwitchToLogin,
}: AuthErrorAlertProps) {
  const { t } = useI18n();
  const [copiedId, setCopiedId] = useState(false);
  const showRefId = Boolean(
    error.requestId && (error.isRateLimited || error.isOverloaded || error.canRetry),
  );
  const displayTitle = error.titleKey ? t(error.titleKey) : error.title;
  const displayMessage = error.messageKey
    ? t(error.messageKey, error.messageParams)
    : error.message;

  return (
    <div
      role="alert"
      className="space-y-2 rounded-xl border border-red-200 bg-red-50/80 p-3 text-xs text-red-900 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">{displayTitle}</p>
        {countdownSecs > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full bg-red-900/10 px-2 py-0.5 font-mono text-[11px] font-semibold dark:bg-red-200/15">
            <Clock className="h-3 w-3" aria-hidden="true" />
            {t("auth.ext.retryIn", { time: formatRetryCountdown(countdownSecs) })}
          </span>
        )}
      </div>
      <p className="text-red-800/90 dark:text-red-200/90">{displayMessage}</p>
      {error.isExistingEmail && onSwitchToLogin && (
        <Button type="button" size="sm" variant="secondary" onClick={onSwitchToLogin}>
          {email?.trim()
            ? t("auth.ext.signInWithInstead", { email: email.trim() })
            : t("store.account.signInBtn")}
        </Button>
      )}
      {showResetAction && onResetPassword && (
        <button
          type="button"
          onClick={onResetPassword}
          className="inline-flex items-center font-semibold underline hover:opacity-80 cursor-pointer"
        >
          {t("auth.ext.forgotReset")}
        </button>
      )}
      {showRefId && error.requestId && (
        <div className="flex items-center justify-between gap-2 border-t border-red-200/70 pt-1.5 text-[11px] opacity-85 dark:border-red-900/50">
          <span className="font-mono truncate">Ref: {error.requestId}</span>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(error.requestId!).catch(() => undefined);
              setCopiedId(true);
              window.setTimeout(() => setCopiedId(false), 1800);
            }}
            className="inline-flex items-center gap-1 font-medium hover:underline cursor-pointer"
          >
            {copiedId ? (
              <>
                <Check className="h-3 w-3" aria-hidden="true" />
                <span>{t("common.copied")}</span>
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" aria-hidden="true" />
                <span>{t("common.copy")}</span>
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
}
