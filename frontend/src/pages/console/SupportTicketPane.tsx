// [LAYER: UI]
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CardBody, CardHeader } from "@/components/ui/Card";
import { Select } from "@/components/ui/Input";
import { useI18n } from "@/i18n/context";
import { ROUTES } from "@/lib/routes";
import type { CmsChatMessageRecord, CmsTicketRecord, PortalUserView } from "@/types/galx";

interface SupportTicketPaneProps {
  ticket: CmsTicketRecord;
  staffUsers: PortalUserView[];
  linkedChatMessages: CmsChatMessageRecord[];
  chatLoading: boolean;
  chatError: string | null;
  busy: boolean;
  onPatchTicket: (patch: {
    status?: string;
    priority?: string;
    assignee_user_id?: string;
  }) => Promise<void>;
  onSelectConversation: (id: string) => void;
}

export function SupportTicketPane({
  ticket,
  staffUsers,
  linkedChatMessages,
  chatLoading,
  chatError,
  busy,
  onPatchTicket,
  onSelectConversation,
}: SupportTicketPaneProps) {
  const { t, formatDate } = useI18n();
  return (
    <>
      <CardHeader
        title={ticket.subject}
        description={`Support Ticket · ${ticket.ticket_id}`}
        badge={
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone="neutral">Ticket</Badge>
            {ticket.order_id && (
              <Link
                to={ROUTES.consoleOrderDetail(ticket.order_id)}
                className="inline-flex items-center rounded-md border border-border bg-muted/40 px-2 py-0.5 font-mono text-[11px] font-medium text-foreground hover:bg-muted hover:text-primary"
              >
                {ticket.order_id}
              </Link>
            )}
          </div>
        }
        actions={
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
            <Select
              aria-label="Update ticket status"
              value={ticket.status}
              disabled={busy}
              onChange={(e) => void onPatchTicket({ status: e.target.value })}
              className="h-11 w-full text-base sm:h-8 sm:w-28 sm:text-xs"
            >
              <option value="open">{t("console.ext.common.open")}</option>
              <option value="in_progress">In Progress</option>
              <option value="waiting_customer">Waiting Customer</option>
              <option value="resolved">{t("console.ext.common.resolved")}</option>
              <option value="closed">Closed</option>
            </Select>
            <Select
              aria-label={t("store.info.priority")}
              value={ticket.priority}
              disabled={busy}
              onChange={(e) => void onPatchTicket({ priority: e.target.value })}
              className="h-11 w-full text-base sm:h-8 sm:w-24 sm:text-xs"
            >
              <option value="low">{t("store.info.prioLow")}</option>
              <option value="normal">{t("store.info.prioNormal")}</option>
              <option value="high">{t("store.info.prioHigh")}</option>
              <option value="urgent">Urgent</option>
            </Select>
            {staffUsers.length > 0 && (
              <Select
                aria-label="Assign ticket"
                value={ticket.assignee_user_id ?? ""}
                disabled={busy}
                onChange={(e) => void onPatchTicket({ assignee_user_id: e.target.value })}
                className="col-span-2 h-11 w-full text-base sm:col-span-1 sm:h-8 sm:w-32 sm:text-xs"
              >
                <option value="">Unassigned</option>
                {staffUsers.map((u) => (
                  <option key={u.user_id} value={u.user_id}>
                    {u.display_name || u.name || u.email}
                  </option>
                ))}
              </Select>
            )}
          </div>
        }
      />
      <CardBody className="space-y-4">
        {ticket.chat_thread_id && (
          <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="truncate font-medium text-foreground">
                Linked Live Chat History ({ticket.chat_thread_id})
              </span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="min-h-11 sm:min-h-8"
                onClick={() => onSelectConversation(ticket.chat_thread_id!)}
              >
                Open Live Chat
              </Button>
            </div>
            {chatLoading && linkedChatMessages.length === 0 ? (
              <div className="text-[11px] text-muted-foreground">
                Loading linked chat history…
              </div>
            ) : chatError && linkedChatMessages.length === 0 ? (
              <div className="text-[11px] text-destructive">{chatError}</div>
            ) : linkedChatMessages.length === 0 ? (
              <div className="text-[11px] text-muted-foreground">
                No chat messages loaded.
              </div>
            ) : (
              <div className="max-h-40 space-y-1.5 overflow-y-auto pe-1">
                {linkedChatMessages.map((cm) => (
                  <div
                    key={cm.id}
                    className={`text-[11px] ${
                      cm.is_internal
                        ? "rounded bg-amber-50/70 px-1.5 py-0.5 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
                        : "text-muted-foreground"
                    }`}
                  >
                    <span className="font-medium text-foreground">
                      {cm.sender_name}
                      {cm.is_internal ? " (Internal Note)" : ""}:
                    </span>{" "}
                    {cm.body}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="max-h-[45dvh] space-y-2.5 overflow-y-auto pe-1 sm:max-h-80">
          {ticket.messages.length === 0 ? (
            <div className="text-xs text-muted-foreground">No ticket replies yet.</div>
          ) : (
            ticket.messages.map((m) => (
              <div
                key={m.message_id}
                className={`rounded-lg border p-3 text-sm ${
                  m.is_internal
                    ? "border-amber-200 bg-amber-50/50 dark:border-amber-900 dark:bg-amber-950/30"
                    : "border-border bg-muted/30"
                }`}
              >
                <div className="mb-1 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <span className="truncate font-medium text-foreground">
                    {m.author_name || m.sender_name || m.author_role || m.sender_role || "User"}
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
