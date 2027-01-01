// [LAYER: UI]
import { AlertTriangle, CheckCircle2, Clock, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { useI18n } from "@/i18n/context";
import { formatReceiptSummary, type VerificationReceipt } from "@/api/zenith-intel";

interface ZenithReceiptCardProps {
  receipt: VerificationReceipt;
  compact?: boolean;
}

export function ZenithReceiptCard({ receipt, compact = false }: ZenithReceiptCardProps) {
  const { formatNumber } = useI18n();
  const summary = formatReceiptSummary(receipt);

  return (
    <div
      className="rounded-lg border border-border bg-muted/30 p-3 text-xs space-y-2"
      data-testid="zenith-verification-receipt"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <ShieldCheck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          <span className="font-mono font-semibold text-foreground">{receipt.receipt_id}</span>
          <Badge tone={summary.tone}>{summary.statusLabel}</Badge>
          {receipt.replayed && <Badge tone="primary">Idempotent Replay</Badge>}
        </div>
        <div className="flex items-center gap-3 text-muted-foreground font-mono">
          <span>{summary.epochTransition}</span>
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3 w-3" aria-hidden="true" />
            {formatNumber(receipt.duration_ms)}ms
          </span>
        </div>
      </div>

      {receipt.detail && <p className="text-muted-foreground">{receipt.detail}</p>}

      {!compact && (
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="rounded-md border border-border/70 bg-card p-2">
            <div className="mb-1 flex items-center gap-1 font-medium text-foreground">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
              <span>Claim Ceiling ({receipt.claim_ceiling.length})</span>
            </div>
            {receipt.claim_ceiling.length === 0 ? (
              <p className="text-muted-foreground">No verified claims recorded.</p>
            ) : (
              <ul className="list-disc pl-4 space-y-0.5 text-muted-foreground">
                {receipt.claim_ceiling.map((claim, idx) => (
                  <li key={`${claim}-${idx}`}>{claim}</li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-md border border-border/70 bg-card p-2">
            <div className="mb-1 flex items-center gap-1 font-medium text-foreground">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
              <span>Not Recorded ({receipt.not_recorded.length})</span>
            </div>
            {receipt.not_recorded.length === 0 ? (
              <p className="text-muted-foreground">All verification surfaces recorded.</p>
            ) : (
              <ul className="list-disc pl-4 space-y-0.5 text-amber-700 dark:text-amber-300">
                {receipt.not_recorded.map((item, idx) => (
                  <li key={`${item}-${idx}`}>{item}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-1.5 text-[11px] text-muted-foreground font-mono">
        <span>
          schema={receipt.schema} · key={receipt.idempotency_key}
        </span>
        {receipt.usage && (
          <span>
            tokens: in={receipt.usage.prompt_tokens}
            {typeof receipt.usage.cached_prompt_tokens === "number"
              ? ` (cached=${receipt.usage.cached_prompt_tokens})`
              : ""}
            {" · "}out={receipt.usage.completion_tokens}
          </span>
        )}
      </div>
    </div>
  );
}
