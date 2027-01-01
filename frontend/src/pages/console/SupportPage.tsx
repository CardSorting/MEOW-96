// [LAYER: UI]
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, MessageSquare } from "lucide-react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  getOpsOverview,
  replyConsoleTicket,
  updateConsoleTicket,
} from "@/api/console";
import {
  getOwnerChatThread,
  linkOwnerChatCommerce,
  linkOwnerChatTicket,
  listOwnerChatThreads,
  markOwnerChatSeen,
  replyOwnerChatThread,
  subscribeOwnerChatEvents,
  suggestConsoleTicketReply,
  suggestOwnerChatReply,
  updateOwnerChatStatus,
  type SupportSuggestionRecord,
} from "@/api/support";
import { Badge, formatStatusLabel } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { FilterToolbar } from "@/components/ui/FilterToolbar";
import { PageHeader } from "@/components/ui/PageHeader";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { EmptyState, ErrorState } from "@/components/ui/StateViews";
import { StatusViewTabs } from "@/components/ui/StatusViewTabs";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import { useConsoleMetrics } from "@/lib/console-metrics-context";
import { ROUTES } from "@/lib/routes";
import type {
  CmsChatMessageRecord,
  CmsChatThreadRecord,
  CmsTicketRecord,
  OpsOverviewSnapshot,
} from "@/types/galx";
import { NoStoreState } from "./NoStoreState";
import { SupportChatPane } from "./SupportChatPane";
import { SupportContextPanel } from "./SupportContextPanel";
import { SupportInboxRail, type UnifiedSupportInboxItem } from "./SupportInboxRail";
import { SupportReplyComposer } from "./SupportReplyComposer";
import { SupportTicketPane } from "./SupportTicketPane";

type ChannelFilter = "all" | "chat" | "ticket";
type UnifiedInboxItem = UnifiedSupportInboxItem;

export function SupportPage() {
  const { activeSlug, activeStore } = useAuth();
  const { refreshMetrics } = useConsoleMetrics();
  const { toast } = useToast();
  const { t } = useI18n();
  const { ticketId: rawConversationId } = useParams<{ ticketId?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const appId = activeStore?.app_id ?? "";
  const decodedId = rawConversationId ?? "";
  const rawStatus = (searchParams.get("status") ?? "all").toLowerCase();
  const statusFilter = [
    "all",
    "open",
    "in_progress",
    "waiting_customer",
    "resolved",
    "closed",
  ].includes(rawStatus)
    ? rawStatus
    : "all";
  const rawChannel = (searchParams.get("channel") ?? "all").toLowerCase();
  const channelFilter: ChannelFilter =
    rawChannel === "chat" || rawChannel === "ticket" ? rawChannel : "all";

  const [overview, setOverview] = useState<OpsOverviewSnapshot | null>(null);
  const [tickets, setTickets] = useState<CmsTicketRecord[]>([]);
  const [chatThreads, setChatThreads] = useState<CmsChatThreadRecord[]>([]);
  const [chatMessagesByThread, setChatMessagesByThread] = useState<
    Record<string, CmsChatMessageRecord[]>
  >({});
  const [search, setSearch] = useState("");
  const [replyText, setReplyText] = useState("");
  const [isInternal, setIsInternal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [sseStatus, setSseStatus] = useState<"connecting" | "live" | "reconnecting">("connecting");
  const [suggestion, setSuggestion] = useState<SupportSuggestionRecord | null>(null);
  const [suggestBusy, setSuggestBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const loadSeqRef = useRef(0);

  const load = useCallback(async () => {
    if (!activeSlug) return;
    const reqSeq = ++loadSeqRef.current;
    setLoading(true);
    setError(null);
    try {
      const [ov, chats] = await Promise.all([
        getOpsOverview(activeSlug),
        appId ? listOwnerChatThreads(appId).catch(() => []) : Promise.resolve([]),
      ]);
      if (reqSeq !== loadSeqRef.current) return;
      setOverview(ov);
      setTickets(ov.tickets ?? []);
      setChatThreads(chats);
    } catch (err) {
      if (reqSeq !== loadSeqRef.current) return;
      setError(err instanceof Error ? err.message : "Failed to load support inbox");
    } finally {
      if (reqSeq === loadSeqRef.current) {
        setLoading(false);
      }
    }
  }, [activeSlug, appId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!appId) return;
    const ac = new AbortController();
    subscribeOwnerChatEvents(
      appId,
      {
        onMessage: (msg) => {
          setChatMessagesByThread((prev) => {
            const existing = prev[msg.thread_id];
            if (!existing) return prev;
            if (existing.some((m) => m.id === msg.id)) return prev;
            return { ...prev, [msg.thread_id]: [...existing, msg] };
          });
          void listOwnerChatThreads(appId)
            .then((nextThreads) => {
              if (!ac.signal.aborted) setChatThreads(nextThreads);
            })
            .catch(() => {});
        },
        onSignal: () => {
          void listOwnerChatThreads(appId)
            .then((nextThreads) => {
              if (!ac.signal.aborted) setChatThreads(nextThreads);
            })
            .catch(() => {});
        },
        onStatusChange: setSseStatus,
      },
      ac.signal,
    );
    return () => ac.abort();
  }, [appId]);

  const unifiedItems = useMemo<UnifiedInboxItem[]>(() => {
    const items: UnifiedInboxItem[] = [
      ...chatThreads.map((thread) => ({
        kind: "chat" as const,
        id: thread.thread_id,
        updatedAt: thread.updated_at,
        thread,
      })),
      ...tickets.map((ticket) => ({
        kind: "ticket" as const,
        id: ticket.ticket_id,
        updatedAt: ticket.updated_at,
        ticket,
      })),
    ];
    return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [chatThreads, tickets]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return unifiedItems.filter((item) => {
      if (channelFilter !== "all" && item.kind !== channelFilter) return false;
      const st =
        item.kind === "chat"
          ? item.thread.status.toLowerCase()
          : item.ticket.status.toLowerCase();
      if (statusFilter !== "all" && st !== statusFilter) return false;
      if (!q) return true;
      if (item.kind === "chat") {
        const thr = item.thread;
        return (
          thr.visitor_name.toLowerCase().includes(q) ||
          (thr.visitor_email ?? "").toLowerCase().includes(q) ||
          (thr.topic ?? "").toLowerCase().includes(q) ||
          thr.thread_id.toLowerCase().includes(q) ||
          (thr.order_id ?? "").toLowerCase().includes(q)
        );
      }
      const tkt = item.ticket;
      return (
        tkt.subject.toLowerCase().includes(q) ||
        tkt.ticket_id.toLowerCase().includes(q) ||
        (tkt.order_id ?? "").toLowerCase().includes(q)
      );
    });
  }, [unifiedItems, channelFilter, statusFilter, search]);

  const selected = useMemo<UnifiedInboxItem | null>(() => {
    if (decodedId) {
      const hit = unifiedItems.find((item) => item.id === decodedId);
      if (hit) return hit;
    }
    return filtered[0] ?? null;
  }, [unifiedItems, filtered, decodedId]);

  const activeChatThreadId =
    selected?.kind === "chat"
      ? selected.thread.thread_id
      : selected?.kind === "ticket"
        ? selected.ticket.chat_thread_id ?? null
        : null;

  const selectedId = selected?.id ?? "";
  const selectedKind = selected?.kind ?? null;
  const selectedUnreadOwner =
    selected?.kind === "chat" ? selected.thread.unread_owner_count : 0;
  const selectedUnreadOwnerRef = useRef(selectedUnreadOwner);
  selectedUnreadOwnerRef.current = selectedUnreadOwner;

  useEffect(() => {
    setIsInternal(false);
    setSuggestion(null);
  }, [selectedId]);

  useEffect(() => {
    if (!appId || !activeChatThreadId) {
      setChatLoading(false);
      setChatError(null);
      return;
    }
    let active = true;
    setChatLoading(true);
    setChatError(null);
    void getOwnerChatThread(appId, activeChatThreadId)
      .then((detail) => {
        if (!active) return;
        setChatMessagesByThread((prev) => ({
          ...prev,
          [activeChatThreadId]: detail.messages,
        }));
        setChatLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setChatError(err instanceof Error ? err.message : "Failed to load chat history");
        setChatLoading(false);
      });

    if (selectedKind === "chat" && selectedUnreadOwnerRef.current > 0) {
      void markOwnerChatSeen(appId, activeChatThreadId)
        .then((updated) => {
          if (!active) return;
          setChatThreads((prev) =>
            prev.map((c) => (c.thread_id === updated.thread_id ? updated : c)),
          );
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [appId, activeChatThreadId, selectedKind]);

  const statusCounts = useMemo(() => {
    const counts = {
      all: 0,
      open: 0,
      in_progress: 0,
      waiting_customer: 0,
      resolved: 0,
      closed: 0,
    };
    for (const item of unifiedItems) {
      if (channelFilter !== "all" && item.kind !== channelFilter) continue;
      counts.all += 1;
      const st =
        item.kind === "chat"
          ? item.thread.status.toLowerCase()
          : item.ticket.status.toLowerCase();
      if (st === "open") counts.open += 1;
      else if (st === "in_progress") counts.in_progress += 1;
      else if (st === "waiting_customer") counts.waiting_customer += 1;
      else if (st === "resolved") counts.resolved += 1;
      else if (st === "closed") counts.closed += 1;
    }
    return counts;
  }, [unifiedItems, channelFilter]);

  function setStatusFilterParam(next: string) {
    const nextParams = new URLSearchParams(searchParams);
    if (next === "all") nextParams.delete("status");
    else nextParams.set("status", next);
    setSearchParams(nextParams, { replace: true });
  }

  function setChannelFilterParam(next: ChannelFilter) {
    const nextParams = new URLSearchParams(searchParams);
    if (next === "all") nextParams.delete("channel");
    else nextParams.set("channel", next);
    setSearchParams(nextParams, { replace: true });
  }

  function resetFilterParams() {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete("status");
    nextParams.delete("channel");
    setSearchParams(nextParams, { replace: true });
  }

  function selectConversation(id: string) {
    const query = searchParams.toString();
    navigate(`${ROUTES.consoleSupportTicket(id)}${query ? `?${query}` : ""}`);
  }

  async function handleReply(e: FormEvent) {
    e.preventDefault();
    if (!activeSlug || !selected || !replyText.trim()) return;
    setBusy(true);
    try {
      if (selected.kind === "chat") {
        if (!appId) return;
        const res = await replyOwnerChatThread(appId, selected.thread.thread_id, {
          body: replyText.trim(),
          is_internal: isInternal,
        });
        setChatThreads((prev) =>
          prev.map((c) => (c.thread_id === res.thread.thread_id ? res.thread : c)),
        );
        setChatMessagesByThread((prev) => {
          const cur = prev[res.thread.thread_id] ?? [];
          if (cur.some((m) => m.id === res.message.id)) return prev;
          return { ...prev, [res.thread.thread_id]: [...cur, res.message] };
        });
      } else {
        const updated = await replyConsoleTicket(activeSlug, selected.ticket.ticket_id, {
          body: replyText.trim(),
          is_internal: isInternal,
        });
        setTickets((prev) =>
          prev.map((item) => (item.ticket_id === updated.ticket_id ? updated : item)),
        );
      }
      setReplyText("");
      toast({
        kind: "success",
        title: isInternal ? "Internal note added" : "Reply sent to customer",
      });
    } catch (err) {
      toast({
        kind: "error",
        title: "Failed to send message",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleTicketPatch(patch: {
    status?: string;
    priority?: string;
    assignee_user_id?: string;
  }) {
    if (!activeSlug || selected?.kind !== "ticket") return;
    setBusy(true);
    try {
      const updated = await updateConsoleTicket(activeSlug, selected.ticket.ticket_id, patch);
      setTickets((prev) =>
        prev.map((item) => (item.ticket_id === updated.ticket_id ? updated : item)),
      );
      void refreshMetrics(true);
      toast({ kind: "success", title: "Ticket updated" });
    } catch (err) {
      toast({
        kind: "error",
        title: "Ticket update failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleChatStatus(status: "open" | "resolved") {
    if (!appId || selected?.kind !== "chat") return;
    setBusy(true);
    try {
      const updated = await updateOwnerChatStatus(appId, selected.thread.thread_id, status);
      setChatThreads((prev) =>
        prev.map((c) => (c.thread_id === updated.thread_id ? updated : c)),
      );
      toast({ kind: "success", title: `Chat marked ${formatStatusLabel(status)}` });
    } catch (err) {
      toast({
        kind: "error",
        title: "Chat status update failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleLinkChatCommerce(req: { customer_id?: string; order_id?: string }) {
    if (!appId || selected?.kind !== "chat") return;
    setBusy(true);
    try {
      const res = await linkOwnerChatCommerce(appId, selected.thread.thread_id, req);
      setChatThreads((prev) =>
        prev.map((c) => (c.thread_id === res.thread.thread_id ? res.thread : c)),
      );
      toast({ kind: "success", title: "Conversation linked to order" });
    } catch (err) {
      toast({
        kind: "error",
        title: "Failed to link order",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleEscalateChat() {
    if (!appId || selected?.kind !== "chat") return;
    const thr = selected.thread;
    if (!thr.customer_id && !thr.order_id) {
      toast({
        kind: "error",
        title: "Link an order first",
        description: "Link this live chat to a customer or order in the Context panel before escalating.",
      });
      return;
    }
    setBusy(true);
    try {
      const res = await linkOwnerChatTicket(appId, thr.thread_id, {
        subject: thr.topic || `Live chat with ${thr.visitor_name}`,
        priority: "normal",
      });
      setChatThreads((prev) =>
        prev.map((c) => (c.thread_id === res.thread.thread_id ? res.thread : c)),
      );
      setTickets((prev) => {
        if (prev.some((tkt) => tkt.ticket_id === res.ticket.ticket_id)) {
          return prev.map((tkt) =>
            tkt.ticket_id === res.ticket.ticket_id ? res.ticket : tkt,
          );
        }
        return [res.ticket, ...prev];
      });
      void refreshMetrics(true);
      toast({ kind: "success", title: `Escalated to ticket ${res.ticket.ticket_id}` });
      selectConversation(res.ticket.ticket_id);
    } catch (err) {
      toast({
        kind: "error",
        title: "Escalation failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleSuggestReply() {
    if (!activeSlug || !selected) return;
    setSuggestBusy(true);
    try {
      const res =
        selected.kind === "chat"
          ? await suggestOwnerChatReply(appId, selected.thread.thread_id)
          : await suggestConsoleTicketReply(activeSlug, selected.ticket.ticket_id);
      setSuggestion(res);
      setReplyText(res.suggested_reply);
      setIsInternal(false);
    } catch (err) {
      toast({
        kind: "error",
        title: "Could not generate suggestion",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setSuggestBusy(false);
    }
  }

  if (!activeSlug) {
    return <NoStoreState description="Select a store to view customer support conversations." />;
  }

  if (loading && unifiedItems.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader
          title={t("console.page.support")}
          description={t("console.ext.support.subtitle")}
        />
        <TableSkeleton rows={5} columns={3} label={t("common.loading")} />
      </div>
    );
  }

  if (error) return <ErrorState message={error} onRetry={() => void load()} />;

  const hasFilters =
    Boolean(search.trim()) || statusFilter !== "all" || channelFilter !== "all";
  const mobileDetailOpen = Boolean(decodedId);
  const staffUsers = (overview?.users ?? []).filter(
    (u) => u.account_kind === "staff",
  );
  const activeChatMessages = activeChatThreadId
    ? chatMessagesByThread[activeChatThreadId] ?? []
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("console.page.support")}
        description={t("console.ext.support.subtitle")}
        badge={
          <div className="flex items-center gap-1.5">
            {appId && (
              <Badge tone={sseStatus === "live" ? "success" : "neutral"}>
                {sseStatus === "live"
                  ? "Live SSE"
                  : sseStatus === "reconnecting"
                    ? "Reconnecting"
                    : "Connecting"}
              </Badge>
            )}
            <Badge tone="neutral">{chatThreads.length} chats</Badge>
            <Badge tone="neutral">{tickets.length} tickets</Badge>
          </div>
        }
      />

      {unifiedItems.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <StatusViewTabs
              ariaLabel="Support status queues"
              value={statusFilter}
              onChange={setStatusFilterParam}
              className="w-full flex-nowrap overflow-x-auto sm:w-auto sm:flex-wrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>button]:min-h-11 [&>button]:shrink-0 [&>button]:whitespace-nowrap sm:[&>button]:min-h-0"
              items={[
                { id: "all", label: t("common.all"), count: statusCounts.all },
                { id: "open", label: t("console.ext.common.open"), count: statusCounts.open },
                { id: "in_progress", label: "In Progress", count: statusCounts.in_progress },
                {
                  id: "waiting_customer",
                  label: "Waiting Customer",
                  count: statusCounts.waiting_customer,
                },
                { id: "resolved", label: t("console.ext.common.resolved"), count: statusCounts.resolved },
                { id: "closed", label: "Closed", count: statusCounts.closed },
              ]}
            />
            <div className="flex w-full overflow-x-auto rounded-lg border border-border bg-muted/30 p-0.5 text-xs sm:inline-flex sm:w-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {(["all", "chat", "ticket"] as const).map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setChannelFilterParam(ch)}
                  className={`min-h-11 flex-1 cursor-pointer whitespace-nowrap rounded-md px-3 py-1.5 font-medium transition-colors sm:min-h-8 sm:flex-initial sm:px-2.5 sm:py-1 ${
                    channelFilter === ch
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {ch === "all" ? "All Channels" : ch === "chat" ? "Live Chat" : "Tickets"}
                </button>
              ))}
            </div>
          </div>

          <FilterToolbar
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder="Filter by customer, subject, ticket/chat ID, or order ID…"
            searchAriaLabel="Search support conversations"
            totalCount={unifiedItems.length}
            filteredCount={filtered.length}
            hasActiveFilters={hasFilters}
            onResetFilters={() => {
              setSearch("");
              resetFilterParams();
            }}
          />
        </div>
      )}

      {unifiedItems.length === 0 ? (
        <EmptyState
          title="No support conversations yet"
          description="Live chats and support tickets from your storefront will appear here."
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No conversations match your filters"
          description="Clear search or reset filters to view remaining conversations."
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSearch("");
                resetFilterParams();
              }}
            >
              {t("console.ext.common.clearFilters")}
            </Button>
          }
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-12">
          <SupportInboxRail
            items={filtered}
            selectedId={selected?.id ?? null}
            mobileDetailOpen={mobileDetailOpen}
            onSelect={selectConversation}
          />

          <Card className={`min-w-0 lg:col-span-5 ${!mobileDetailOpen ? "hidden lg:block" : ""}`}>
            {selected ? (
              <>
                <div className="sticky top-14 z-10 flex items-center justify-between gap-2 border-b border-border bg-card/95 px-3 py-2 backdrop-blur lg:hidden">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="min-h-11 shrink-0 px-2.5"
                    onClick={() => {
                      const query = searchParams.toString();
                      navigate(`${ROUTES.consoleSupport}${query ? `?${query}` : ""}`);
                    }}
                  >
                    <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
                    {t("console.ext.messages.inbox")}
                  </Button>
                  <div className="flex min-w-0 items-center gap-1.5 rounded-full border border-border bg-muted/50 px-2.5 py-1 text-xs">
                    <span className="truncate font-medium text-foreground">
                      {selected.kind === "chat"
                        ? selected.thread.visitor_name
                        : selected.ticket.subject}
                    </span>
                    <Badge tone="neutral">
                      {selected.kind === "chat" ? "Chat" : "Ticket"}
                    </Badge>
                  </div>
                </div>

                {selected.kind === "chat" ? (
                  <SupportChatPane
                    thread={selected.thread}
                    messages={activeChatMessages}
                    chatLoading={chatLoading}
                    chatError={chatError}
                    busy={busy}
                    onStatusChange={handleChatStatus}
                    onSelectConversation={selectConversation}
                    onEscalate={handleEscalateChat}
                  />
                ) : (
                  <SupportTicketPane
                    ticket={selected.ticket}
                    staffUsers={staffUsers}
                    linkedChatMessages={activeChatMessages}
                    chatLoading={chatLoading}
                    chatError={chatError}
                    busy={busy}
                    onPatchTicket={handleTicketPatch}
                    onSelectConversation={selectConversation}
                  />
                )}

                <SupportReplyComposer
                  selectedKind={selected.kind}
                  replyText={replyText}
                  setReplyText={setReplyText}
                  isInternal={isInternal}
                  setIsInternal={setIsInternal}
                  suggestion={suggestion}
                  onDismissSuggestion={() => setSuggestion(null)}
                  suggestBusy={suggestBusy}
                  busy={busy}
                  onSuggestReply={handleSuggestReply}
                  onSubmit={handleReply}
                />
              </>
            ) : (
              <CardBody className="flex flex-col items-center justify-center py-12 text-xs text-muted-foreground">
                <MessageSquare className="mb-2 h-6 w-6 opacity-40" aria-hidden="true" />
                Select a conversation to inspect and reply.
              </CardBody>
            )}
          </Card>

          <div className={`min-w-0 lg:col-span-4 ${!mobileDetailOpen ? "hidden lg:block" : ""}`}>
            {selected ? (
              <SupportContextPanel
                slug={activeSlug}
                customerId={
                  selected.kind === "chat"
                    ? selected.thread.customer_id
                    : selected.ticket.customer_id
                }
                orderId={
                  selected.kind === "chat"
                    ? selected.thread.order_id
                    : selected.ticket.order_id
                }
                customers={overview?.customers ?? []}
                orders={overview?.orders ?? []}
                shipments={overview?.shipments ?? []}
                returns={overview?.returns ?? []}
                refunds={overview?.refunds ?? []}
                canLinkChat={selected.kind === "chat"}
                linkBusy={busy}
                onLinkCommerce={handleLinkChatCommerce}
              />
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
