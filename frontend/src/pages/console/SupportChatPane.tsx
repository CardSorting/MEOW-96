// [LAYER: UI]
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CardBody, CardHeader } from "@/components/ui/Card";
import { Select } from "@/components/ui/Input";
import { useI18n } from "@/i18n/context";
import type { CmsChatMessageRecord, CmsChatThreadRecord } from "@/types/galx";

interface SupportChatPaneProps {
  thread: CmsChatThreadRecord;
  messages: CmsChatMessageRecord[];
  chatLoading: boolean;
  chatError: string | null;
  busy: boolean;
  onStatusChange: (status: "open" | "resolved") => Promise<void>;
  onSelectConversation: (id: string) => void;
  onEscalate: () => Promise<void>;
}

export function SupportChatPane({
  thread,
  messages,
  chatLoading,
  chatError,
  busy,
  onStatusChange,
  onSelectConversation,
  onEscalate,
}: SupportChatPaneProps) {
  const { t, formatDate } = useI18n();
  return (
    <>
      <CardHeader
        title={thread.visitor_name}
        description={`Live Chat · ${thread.thread_id}`}
        badge={<Badge tone="neutral">Live Chat</Badge>}
        actions={
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <Select
              aria-label="Update live chat status"
              value={thread.status}
              disabled={busy}
              onChange={(e) => void onStatusChange(e.target.value as "open" | "resolved")}
              className="h-11 flex-1 text-base sm:h-8 sm:w-28 sm:flex-initial sm:text-xs"
            >
              <option value="open">{t("console.ext.common.open")}</option>
              <option value="resolved">{t("console.ext.common.resolved")}</option>
            </Select>
            {thread.linked_ticket_id ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="min-h-11 flex-1 sm:min-h-8 sm:flex-initial"
                onClick={() => onSelectConversation(thread.linked_ticket_id!)}
              >
                Ticket {thread.linked_ticket_id}
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="min-h-11 flex-1 sm:min-h-8 sm:flex-initial"
                disabled={busy}
                onClick={() => void onEscalate()}
              >
                Escalate to Ticket
              </Button>
            )}
          </div>
        }
      />
      <CardBody className="space-y-4">
        <div className="max-h-[45dvh] space-y-2.5 overflow-y-auto pe-1 sm:max-h-96">
          {chatLoading && messages.length === 0 ? (
            <div className="text-xs text-muted-foreground">{t("common.loading")}</div>
          ) : chatError && messages.length === 0 ? (
            <div className="text-xs text-destructive">{chatError}</div>
          ) : messages.length === 0 ? (
            <div className="text-xs text-muted-foreground">No messages yet.</div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`rounded-lg border p-3 text-sm ${
                  m.is_internal
                    ? "border-amber-200 bg-amber-50/50 dark:border-amber-900 dark:bg-amber-950/30"
                    : m.sender_role === "owner"
                      ? "border-primary/20 bg-primary/5"
                      : "border-border bg-muted/30"
                }`}
              >
                <div className="mb-1 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <span className="truncate font-medium text-foreground">
                    {m.sender_name}
                    {m.is_internal ? " (Internal Note)" : ""}
                  </span>
                  <span className="shrink-0">{formatDate(m.created_at)}</span>
                </div>
                <p className="whitespace-pre-line break-words text-xs leading-relaxed text-foreground">
                  {m.body}
                </p>
              </div>
            ))
          )}
        </div>
      </CardBody>
    </>
  );
}
