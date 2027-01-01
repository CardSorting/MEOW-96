// [LAYER: UI]
import { useEffect, useId, useRef, useState } from "react";
import { CheckCircle2, Loader2, Sparkles, XCircle } from "lucide-react";
import { checkSlugAvailability } from "@/api/slugs";
import { useI18n } from "@/i18n/context";
import { normalizeHandleInput } from "@/lib/onboarding";
import type { SlugAvailabilityResponse } from "@/types/galx";

export interface SlugStatusSnapshot {
  normalized: string;
  available: boolean;
  checking: boolean;
  reason?: string;
}

function liveSanitizeInput(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .slice(0, 63);
}

export function SlugAvailabilityInput({
  value,
  onChange,
  excludeAppId,
  currentOwnedSlug,
  label,
  hint,
  required,
  id: providedId,
  onStatusChange,
  onValidityChange,
}: {
  value: string;
  onChange: (next: string) => void;
  excludeAppId?: string;
  currentOwnedSlug?: string;
  label?: string;
  hint?: string;
  required?: boolean;
  id?: string;
  onStatusChange?: (status: SlugStatusSnapshot) => void;
  onValidityChange?: (status: SlugStatusSnapshot) => void;
}) {
  const { t } = useI18n();
  const autoId = useId();
  const inputId = providedId ?? autoId;
  const resolvedLabel = label ?? t("ui.slug.label");
  const statusCallback = onStatusChange ?? onValidityChange;
  const statusCallbackRef = useRef(statusCallback);
  statusCallbackRef.current = statusCallback;

  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<SlugAvailabilityResponse | null>(null);
  const [offlineFallback, setOfflineFallback] = useState(false);
  const seqRef = useRef(0);

  const normalized = normalizeHandleInput(value);

  useEffect(() => {
    const seq = ++seqRef.current;
    if (!normalized) {
      setChecking(false);
      setResult(null);
      setOfflineFallback(false);
      statusCallbackRef.current?.({ normalized: "", available: false, checking: false });
      return;
    }
    if (normalized.length < 2) {
      const msg = t("ui.slug.tooShort");
      setChecking(false);
      setResult({
        requested: value,
        normalized,
        available: false,
        reason: msg,
        suggestions: [],
      });
      setOfflineFallback(false);
      statusCallbackRef.current?.({
        normalized,
        available: false,
        checking: false,
        reason: msg,
      });
      return;
    }

    const ownedNorm = currentOwnedSlug ? normalizeHandleInput(currentOwnedSlug) : "";
    if (ownedNorm && normalized === ownedNorm) {
      setChecking(false);
      setOfflineFallback(false);
      setResult({ requested: value, normalized, available: true, suggestions: [] });
      statusCallbackRef.current?.({ normalized, available: true, checking: false });
      return;
    }

    setChecking(true);
    setOfflineFallback(false);
    statusCallbackRef.current?.({ normalized, available: false, checking: true });

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const res = await checkSlugAvailability(normalized, excludeAppId, controller.signal);
        if (seq !== seqRef.current || controller.signal.aborted) return;
        setResult(res);
        setChecking(false);
        statusCallbackRef.current?.({
          normalized: res.normalized || normalized,
          available: res.available,
          checking: false,
          reason: res.reason,
        });
      } catch (err) {
        if (
          seq !== seqRef.current ||
          controller.signal.aborted ||
          (err instanceof Error && err.name === "AbortError")
        ) {
          return;
        }
        setChecking(false);
        setResult(null);
        setOfflineFallback(true);
        statusCallbackRef.current?.({
          normalized,
          available: true,
          checking: false,
        });
      }
    }, 260);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [normalized, excludeAppId, value]);

  const showError = Boolean(!checking && result && !result.available);
  const showAvailable = Boolean(!checking && result && result.available);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={inputId} className="block text-xs font-medium text-foreground">
          {resolvedLabel}
          {required && (
            <span className="ms-0.5 text-destructive" aria-hidden="true">
              *
            </span>
          )}
        </label>
        <div
          aria-live="polite"
          className="inline-flex items-center gap-1 text-[11px] font-medium"
        >
          {checking && (
            <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
              {t("ui.slug.checking")}
            </span>
          )}
          {showAvailable && (
            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              {t("ui.slug.available")}
            </span>
          )}
          {showError && (
            <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-400">
              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
              {t("ui.slug.unavailable")}
            </span>
          )}
          {!checking && offlineFallback && normalized.length >= 2 && (
            <span className="text-muted-foreground">{t("ui.slug.verifyOnLaunch")}</span>
          )}
        </div>
      </div>

      <div className="flex items-center overflow-hidden rounded-lg border border-input bg-background-lightest focus-within:ring-2 focus-within:ring-ring">
        <span
          aria-hidden="true"
          className="shrink-0 select-none border-e border-border bg-muted/60 px-2.5 py-2 font-mono text-xs text-muted-foreground"
        >
          galx.ai/
        </span>
        <input
          id={inputId}
          type="text"
          value={value}
          onChange={(e) => onChange(liveSanitizeInput(e.target.value))}
          onBlur={() => {
            const norm = normalizeHandleInput(value);
            if (norm !== value) onChange(norm);
          }}
          placeholder="nova-studio"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-describedby={hint && !showError ? `${inputId}-hint` : showError && result?.reason ? `${inputId}-error` : undefined}
          aria-invalid={showError || undefined}
          className="h-9 min-w-0 flex-1 bg-transparent px-2.5 font-mono text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none"
        />
      </div>

      {hint && !showError && (
        <p id={`${inputId}-hint`} className="text-[11px] text-muted-foreground">
          {hint}
        </p>
      )}

      {showError && result?.reason && (
        <div
          id={`${inputId}-error`}
          className="space-y-1.5 rounded-md border border-red-200 bg-red-50/70 px-2.5 py-2 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300"
        >
          <p>{result.reason}</p>
          {result.suggestions.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] font-medium">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                {t("ui.slug.try")}
              </span>
              {result.suggestions.map((sug) => (
                <button
                  key={sug}
                  type="button"
                  onClick={() => onChange(sug)}
                  className="rounded border border-red-300 bg-white px-2 py-0.5 font-mono text-[11px] font-medium text-red-900 hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:border-red-800 dark:bg-zinc-900 dark:text-red-200 dark:hover:bg-red-900/40 cursor-pointer"
                >
                  {sug}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
