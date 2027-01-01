// [LAYER: UI]
import { Radio, Ticket } from "lucide-react";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { useI18n } from "@/i18n/context";
import type { CmsChatThreadRecord, CmsTicketRecord } from "@/types/galx";

export type UnifiedSupportInboxItem =
  | { kind: "chat"; id: string; updatedAt: string; thread: CmsChatThreadRecord }
  | { kind: "ticket"; id: string; updatedAt: string; ticket: CmsTicketRecord };

interface SupportInboxRailProps {
  items: UnifiedSupportInboxItem[];
  selectedId: string | null;
  mobileDetailOpen: boolean;
  onSelect: (id: string) => void;
}

export function SupportInboxRail({
  items,
  selectedId,
  mobileDetailOpen,
  onSelect,
}: SupportInboxRailProps) {
  const { t, formatDate } = useI18n();
  return (
    <Card className={`min-w-0 lg:col-span-3 ${mobileDetailOpen ? "hidden lg:block" : ""}`}>
      <CardHeader title={`${t("console.ext.messages.inbox")} (${items.length})`} />
      <CardBody className="divide-y divide-border p-0">
        {items.map((item) => {
          const isSelected = selectedId === item.id;
          const title =
            item.kind === "chat"
              ? item.thread.topic || item.thread.visitor_name
              : item.ticket.subject;
          const status = item.kind === "chat" ? item.thread.status : item.ticket.status;
          const ordId = item.kind === "chat" ? item.thread.order_id : item.ticket.order_id;
          const unread = item.kind === "chat" ? item.thread.unread_owner_count : 0;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              className={`min-h-14 w-full cursor-pointer px-3.5 py-3 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring ${
                isSelected ? "bg-accent/50" : "hover:bg-muted/40"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                  {item.kind === "chat" ? (
                    <Radio className="h-3 w-3 text-emerald-500" aria-hidden="true" />
                  ) : (
                    <Ticket className="h-3 w-3 text-primary" aria-hidden="true" />
                  )}
                  {item.kind === "chat" ? "Live Chat" : "Ticket"}
                  {unread > 0 && (
                    <span className="rounded-full bg-primary px-1.5 py-0.2 text-[10px] font-semibold text-primary-foreground">
                      {unread}
                    </span>
                  )}
                </span>
                <Badge tone={statusTone(status)}>{formatStatusLabel(status)}</Badge>
              </div>
              <div className="mt-1 truncate text-sm font-medium text-foreground">{title}</div>
              <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                <span className="truncate font-mono">{ordId || item.id}</span>
                <span>{formatDate(item.updatedAt)}</span>
              </div>
            </button>
          );
        })}
      </CardBody>
    </Card>
  );
}
