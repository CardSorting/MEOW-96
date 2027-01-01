// [LAYER: UI]
import { Component, useEffect, useState, type ErrorInfo, type ReactNode } from "react";
import { AlertCircle, Info, Loader2 } from "lucide-react";
import { useI18n } from "@/i18n/context";
import { isDynamicImportError } from "@/lib/lazy-import";
import type { BackendCapabilityGap } from "@/types/galx";
import { Button } from "./Button";

function BoundaryFallback({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  const { t } = useI18n();
  return <ErrorState title={t("common.boundaryTitle")} message={message} onRetry={onRetry} />;
}

export class ErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // surfaced via fallback UI
  }

  render() {
    if (this.state.error) {
      const staleChunk = isDynamicImportError(this.state.error);
      return (
        <div className="p-6">
          <BoundaryFallback
            message={this.state.error.message}
            onRetry={() => {
              if (staleChunk && typeof window !== "undefined") {
                window.location.reload();
                return;
              }
              this.setState({ error: null });
            }}
          />
        </div>
      );
    }
    return this.props.children;
  }
}

export function LoadingState({
  label,
  detail,
  slowHint,
  onRetry,
  secondaryAction,
}: {
  label?: string;
  detail?: string;
  slowHint?: string;
  onRetry?: () => void;
  secondaryAction?: ReactNode;
}) {
  const { t } = useI18n();
  const [elapsedPhase, setElapsedPhase] = useState<0 | 1 | 2>(0);

  useEffect(() => {
    if (!slowHint && !onRetry && !secondaryAction) return;
    const t1 = globalThis.setTimeout(() => setElapsedPhase((p) => (p < 1 ? 1 : p)), 4_000);
    const t2 = globalThis.setTimeout(() => setElapsedPhase(2), 10_000);
    return () => {
      globalThis.clearTimeout(t1);
      globalThis.clearTimeout(t2);
    };
  }, [slowHint, onRetry, secondaryAction]);

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col items-center justify-center gap-2 py-12 text-center text-sm text-muted-foreground"
    >
      <Loader2 className="h-5 w-5 animate-spin text-primary" aria-hidden="true" />
      <span className="font-medium text-foreground">{label ?? t("common.loading")}</span>
      {detail && <span className="text-xs text-muted-foreground">{detail}</span>}
      {elapsedPhase >= 1 && slowHint && (
        <p className="mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">{slowHint}</p>
      )}
      {elapsedPhase >= 2 && (onRetry || secondaryAction) && (
        <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
          {onRetry && (
            <Button type="button" variant="outline" size="sm" onClick={onRetry}>
              {t("common.retry")}
            </Button>
          )}
          {secondaryAction}
        </div>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  icon,
  action,
  secondaryAction,
  headingLevel = "h2",
}: {
  title: string;
  description: string;
  icon?: ReactNode;
  action?: ReactNode;
  secondaryAction?: ReactNode;
  headingLevel?: "h2" | "h3";
}) {
  const Heading = headingLevel;
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card/50 px-6 py-12 text-center">
      {icon && (
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
          {icon}
        </div>
      )}
      <Heading className="text-sm font-semibold text-foreground">{title}</Heading>
      <p className="mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">{description}</p>
      {(action || secondaryAction) && (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          {action}
          {secondaryAction}
        </div>
      )}
    </div>
  );
}

export function ErrorState({
  title,
  message,
  onRetry,
  secondaryAction,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  secondaryAction?: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <div
      role="alert"
      className="flex flex-col items-start gap-3 rounded-xl border border-destructive/30 bg-red-50/70 p-4 text-sm dark:bg-red-950/30"
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
        <div>
          <div className="font-semibold text-foreground">{title ?? t("common.errorTitle")}</div>
          <p className="mt-0.5 text-xs text-muted-foreground">{message}</p>
        </div>
      </div>
      {(onRetry || secondaryAction) && (
        <div className="flex flex-wrap items-center gap-2">
          {onRetry && (
            <Button variant="outline" size="sm" onClick={onRetry}>
              {t("common.retry")}
            </Button>
          )}
          {secondaryAction}
        </div>
      )}
    </div>
  );
}

export function CapabilityNotice({ gap }: { gap: BackendCapabilityGap }) {
  const { t } = useI18n();
  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-border bg-muted/40 px-4 py-3 text-xs text-muted-foreground">
      <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
      <div className="space-y-1">
        <div className="font-medium text-foreground">
          {t("ui.capability.readOnly", { area: gap.area })}
        </div>
        <p className="leading-relaxed">{gap.summary}</p>
        <details className="pt-0.5">
          <summary className="cursor-pointer font-medium text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded">
            {t("ui.capability.techDetails")}
          </summary>
          <p className="mt-1 text-[11px] leading-relaxed">
            {gap.currentBehavior}{" "}
            <span className="font-mono text-[10px]">({gap.expectedEndpoint})</span>
          </p>
        </details>
      </div>
    </div>
  );
}
