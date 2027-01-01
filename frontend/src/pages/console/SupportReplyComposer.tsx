// [LAYER: UI]
import type { FormEvent } from "react";
import { Send, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import type { SupportSuggestionRecord } from "@/api/support";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CardBody } from "@/components/ui/Card";
import { Textarea } from "@/components/ui/Input";
import { useI18n } from "@/i18n/context";
import { ROUTES } from "@/lib/routes";

const CANNED_REPLIES = [
  {
    label: "Order status update",
    body: "Thanks for reaching out! We've checked your order and are actively monitoring its progress. Let us know if you need any changes.",
  },
  {
    label: "Tracking shared",
    body: "Your shipment tracking details are live in your Order Center. Please allow up to 24 hours for carrier scan updates.",
  },
  {
    label: "Return instructions",
    body: "You can submit a return or exchange directly from your Order Center, and we'll process it as soon as the item arrives.",
  },
];

interface SupportReplyComposerProps {
  selectedKind: "chat" | "ticket";
  replyText: string;
  setReplyText: (val: string) => void;
  isInternal: boolean;
  setIsInternal: (val: boolean) => void;
  suggestion: SupportSuggestionRecord | null;
  onDismissSuggestion: () => void;
  suggestBusy: boolean;
  busy: boolean;
  onSuggestReply: () => Promise<void>;
  onSubmit: (e: FormEvent) => Promise<void>;
}

export function SupportReplyComposer({
  selectedKind,
  replyText,
  setReplyText,
  isInternal,
  setIsInternal,
  suggestion,
  onDismissSuggestion,
  suggestBusy,
  busy,
  onSuggestReply,
  onSubmit,
}: SupportReplyComposerProps) {
  const { t } = useI18n();
  return (
    <CardBody className="space-y-3 border-t border-border pt-4">
      {suggestion && (
        <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
              <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Suggested Draft (Review Before Sending)
            </span>
            <button
              type="button"
              onClick={onDismissSuggestion}
              className="min-h-11 shrink-0 cursor-pointer px-2 text-xs text-muted-foreground hover:text-foreground sm:min-h-0 sm:px-0 sm:text-[11px]"
            >
              {t("console.ext.common.dismiss")}
            </button>
          </div>
          {suggestion.missing_context && (
            <div className="rounded border border-amber-200 bg-amber-50/60 px-2.5 py-1.5 text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
              {suggestion.missing_context}
            </div>
          )}
          {suggestion.suggested_next_action && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-border bg-background px-2.5 py-1.5">
              <div>
                <div className="font-medium text-foreground">
                  Recommended Action: {suggestion.suggested_next_action.label}
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {suggestion.suggested_next_action.reason}
                </div>
              </div>
              {suggestion.suggested_next_action.order_id && (
                <Link
                  to={ROUTES.consoleOrderDetail(suggestion.suggested_next_action.order_id)}
                  className="text-[11px] font-medium text-primary hover:underline"
                >
                  Open Order →
                </Link>
              )}
            </div>
          )}
          {suggestion.grounded_facts.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {suggestion.grounded_facts.map((fact) => (
                <Badge key={fact} tone="neutral">
                  {fact}
                </Badge>
              ))}
            </div>
          )}
        </div>
      )}
      <form onSubmit={onSubmit} className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex w-full flex-nowrap gap-1.5 overflow-x-auto pb-1 sm:w-auto sm:flex-wrap sm:pb-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {CANNED_REPLIES.map((tpl) => (
              <button
                key={tpl.label}
                type="button"
                onClick={() => setReplyText(tpl.body)}
                className="min-h-10 shrink-0 cursor-pointer whitespace-nowrap rounded-md border border-border bg-muted/30 px-2.5 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground sm:min-h-0 sm:px-2 sm:text-[11px]"
              >
                {tpl.label}
              </button>
            ))}
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="min-h-11 w-full sm:min-h-8 sm:w-auto"
            loading={suggestBusy}
            onClick={() => void onSuggestReply()}
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Suggest Reply
          </Button>
        </div>
        <Textarea
          required
          aria-label="Reply message"
          placeholder={selectedKind === "chat" ? "Write a live chat reply..." : "Write a ticket reply..."}
          value={replyText}
          onChange={(e) => setReplyText(e.target.value)}
          className="text-base sm:text-sm"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-xs text-muted-foreground sm:min-h-0">
            <input
              type="checkbox"
              checked={isInternal}
              onChange={(e) => setIsInternal(e.target.checked)}
              className="h-4 w-4 rounded border-input"
            />
            <span>Internal staff note only</span>
          </label>
          <Button
            type="submit"
            size="sm"
            className="min-h-11 w-full sm:min-h-8 sm:w-auto"
            loading={busy}
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            {isInternal ? "Add Note" : t("console.ext.support.sendReply")}
          </Button>
        </div>
      </form>
    </CardBody>
  );
}
