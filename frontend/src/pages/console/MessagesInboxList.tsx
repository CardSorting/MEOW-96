// [LAYER: UI]
import { Crown, Search } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { useI18n } from "@/i18n/context";
import type { ThreadSlaBadge } from "@/lib/messaging-outreach";
import type { DirectMessageThread, MerchantComplianceOverview } from "@/types/galx";

export type InboxQuickFilter = "all" | "waiting" | "vip";

interface MessagesInboxListProps {
  storeName: string;
  threads: DirectMessageThread[];
  selectedThreadId: string | null;
  search: string;
  inboxFilter: InboxQuickFilter;
  mobileThreadOpen: boolean;
  compliance: MerchantComplianceOverview | null;
  threadSlaMap: Map<string, ThreadSlaBadge>;
  onSearchChange: (value: string) => void;
  onInboxFilterChange: (value: InboxQuickFilter) => void;
  onSelectThread: (threadId: string) => void;
}

export function MessagesInboxList({
  storeName,
  threads,
  selectedThreadId,
  search,
  inboxFilter,
  mobileThreadOpen,
  compliance,
  threadSlaMap,
  onSearchChange,
  onInboxFilterChange,
  onSelectThread,
}: MessagesInboxListProps) {
  const { t, formatDate } = useI18n();
  return (
    <Card className={`min-w-0 lg:col-span-4 ${mobileThreadOpen ? "hidden lg:block" : ""}`}>
      <CardHeader title={t("console.ext.messages.inbox")} description={storeName} />
      <CardBody className="space-y-3">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-3.5 start-3 h-4 w-4 text-muted-foreground sm:top-2.5 sm:start-2.5 sm:h-3.5 sm:w-3.5"
            aria-hidden="true"
          />
          <Input
            type="search"
            aria-label={t("common.search")}
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={`${t("common.search")}...`}
            className="h-11 ps-9 text-base sm:h-9 sm:ps-8 sm:text-sm"
          />
        </div>

        <div className="flex flex-nowrap gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:pb-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {(
            [
              { id: "all", label: t("common.all") },
              { id: "waiting", label: "Needs Reply" },
              { id: "vip", label: "VIP" },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => onInboxFilterChange(f.id)}
              className={`min-h-10 shrink-0 cursor-pointer whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-medium sm:min-h-0 sm:px-2.5 sm:py-0.5 sm:text-[11px] ${
                inboxFilter === f.id
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border bg-card text-muted-foreground hover:text-foreground"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {threads.length === 0 ? (
          <div className="py-8 text-center text-xs text-muted-foreground">
            No matching customer threads. Customers messaging from your storefront appear here.
          </div>
        ) : (
          <div className="space-y-1.5">
            {threads.map((item) => {
              const active = item.id === selectedThreadId;
              const sla = threadSlaMap.get(item.id);
              const isBlocked = compliance?.blocks.some(
                (b) =>
                  b.targetKey === item.id &&
                  (!b.expiresAt || Date.parse(b.expiresAt) > Date.now()),
              );
              const selfBlocked = compliance?.customerSelfBlockedThreadIds.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectThread(item.id)}
                  className={`min-h-14 w-full cursor-pointer rounded-lg border p-3 text-start text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0 sm:p-2.5 ${
                    active ? "border-primary bg-accent/30" : "border-border hover:bg-muted/50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-semibold text-foreground">
                      {item.customerName}
                    </span>
                    <div className="flex shrink-0 items-center gap-1">
                      {isBlocked && <Badge tone="destructive">Blocked</Badge>}
                      {selfBlocked && <Badge tone="warning">Opted Out</Badge>}
                      {item.isSubscriber && (
                        <Badge tone="primary">
                          <Crown className="h-2.5 w-2.5" aria-hidden="true" />
                        </Badge>
                      )}
                      {item.unreadCount > 0 && <Badge tone="warning">{item.unreadCount}</Badge>}
                    </div>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                    <span>{formatDate(item.updatedAt)}</span>
                    {sla && <Badge tone={sla.tone}>{sla.label}</Badge>}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
