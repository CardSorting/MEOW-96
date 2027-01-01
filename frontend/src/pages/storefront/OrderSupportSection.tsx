// [LAYER: UI]
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { MessageSquare, Send } from "lucide-react";
import { Link } from "react-router-dom";
import {
  createStoreTicket,
  listCustomerTickets,
  replyStoreTicket,
} from "@/api/storefront";
import { loadStorefrontToken } from "@/lib/storage";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { ROUTES } from "@/lib/routes";
import type { CmsTicketRecord, CustomerTicketSummaryRecord } from "@/types/galx";

interface OrderSupportSectionProps {
  slug: string;
  orderId: string;
  orderSummaries: CustomerTicketSummaryRecord[];
  onTicketMutated: () => Promise<void>;
}

export function OrderSupportSection({
  slug,
  orderId,
  orderSummaries,
  onTicketMutated,
}: OrderSupportSectionProps) {
  const { toast } = useToast();
  const { t, formatDate } = useI18n();
  const hasToken = Boolean(loadStorefrontToken(slug));

  const [tickets, setTickets] = useState<CmsTicketRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [showAskForm, setShowAskForm] = useState(false);
  const [subject, setSubject] = useState("");
  const [priority, setPriority] = useState<"low" | "normal" | "high">("normal");
  const [body, setBody] = useState("");
  const [replyByTicket, setReplyByTicket] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const loadOrderTickets = useCallback(async () => {
    if (!slug || !loadStorefrontToken(slug)) {
      setTickets([]);
      return;
    }
    setLoading(true);
    try {
      const list = await listCustomerTickets(slug);
      setTickets(list.filter((t) => t.order_id === orderId));
    } catch {
      setTickets([]);
    } finally {
      setLoading(false);
    }
  }, [slug, orderId]);

  useEffect(() => {
    void loadOrderTickets();
  }, [loadOrderTickets]);

  async function handleCreateTicket(e: FormEvent) {
    e.preventDefault();
    if (!subject.trim() || !body.trim()) return;
    setBusy(true);
    try {
      const created = await createStoreTicket(slug, {
        order_id: orderId,
        subject: subject.trim(),
        body: body.trim(),
        priority,
      });
      setTickets((prev) => [created, ...prev]);
      setSubject("");
      setBody("");
      setPriority("normal");
      setShowAskForm(false);
      toast({ kind: "success", title: t("store.ext.support.ticketCreated") });
      await onTicketMutated();
    } catch (err) {
      toast({
        kind: "error",
        title: err instanceof Error ? err.message : t("common.errorTitle"),
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleReply(ticketId: string, e: FormEvent) {
    e.preventDefault();
    const text = (replyByTicket[ticketId] ?? "").trim();
    if (!text) return;
    setBusy(true);
    try {
      const updated = await replyStoreTicket(slug, ticketId, text);
      setTickets((prev) =>
        prev.map((t) => (t.ticket_id === updated.ticket_id ? updated : t)),
      );
      setReplyByTicket((prev) => ({ ...prev, [ticketId]: "" }));
      toast({ kind: "success", title: t("store.ext.support.replySent") });
      await onTicketMutated();
    } catch (err) {
      toast({
        kind: "error",
        title: err instanceof Error ? err.message : t("common.errorTitle"),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 border-t border-border pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {t("store.info.yourThreads")} ({hasToken ? tickets.length : orderSummaries.length})
        </div>
        {hasToken ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setShowAskForm((prev) => !prev)}
          >
            <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
            {showAskForm ? t("common.close") : t("store.info.openTicketTitle")}
          </Button>
        ) : (
          <Link
            to={ROUTES.storeAccount(slug)}
            className="text-xs font-medium text-primary hover:underline"
          >
            {t("store.info.signInCta")} →
          </Link>
        )}
      </div>

      {hasToken && showAskForm && (
        <form
          onSubmit={(e) => void handleCreateTicket(e)}
          className="space-y-3 rounded-lg border border-border bg-background p-3.5"
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Field label={t("store.info.subject")} htmlFor="order-support-subject" required>
                <Input
                  id="order-support-subject"
                  required
                  placeholder={t("store.info.subject")}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                />
              </Field>
            </div>
            <Field label={t("store.info.priority")} htmlFor="order-support-priority">
              <Select
                id="order-support-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as "low" | "normal" | "high")}
              >
                <option value="low">{t("store.info.prioLow")}</option>
                <option value="normal">{t("store.info.prioNormal")}</option>
                <option value="high">{t("store.info.prioHigh")}</option>
              </Select>
            </Field>
          </div>
          <Field label={t("store.info.message")} htmlFor="order-support-body" required>
            <Textarea
              id="order-support-body"
              required
              placeholder={t("store.messages.placeholder")}
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          </Field>
          <Button type="submit" size="sm" loading={busy}>
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            {t("store.info.submitTicket")}
          </Button>
        </form>
      )}

      {hasToken ? (
        loading && tickets.length === 0 ? (
          <div className="text-xs text-muted-foreground">{t("common.loading")}</div>
        ) : tickets.length === 0 ? (
          <div className="text-xs text-muted-foreground">
            {t("store.info.noTickets")}
          </div>
        ) : (
          <div className="space-y-3">
            {tickets.map((tkt) => (
              <div
                key={tkt.ticket_id}
                className="space-y-3 rounded-lg border border-border bg-background p-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-semibold text-foreground">{tkt.subject}</div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                      <span className="font-mono">{tkt.ticket_id}</span>
                      <span>· {formatDate(tkt.updated_at)}</span>
                      {tkt.chat_thread_id && (
                        <Badge tone="neutral">{t("store.ext.support.fromChat")}</Badge>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Badge tone="neutral">{formatStatusLabel(tkt.priority)}</Badge>
                    <Badge tone={statusTone(tkt.status)}>{formatStatusLabel(tkt.status)}</Badge>
                  </div>
                </div>

                {tkt.messages.length > 0 && (
                  <div className="space-y-2 border-t border-border pt-2.5">
                    {tkt.messages
                      .filter((m) => !m.is_internal)
                      .map((m) => (
                        <div key={m.message_id} className="rounded-md bg-muted/40 p-2.5">
                          <div className="mb-0.5 flex items-center justify-between text-[11px] text-muted-foreground">
                            <span className="font-medium text-foreground">
                              {m.author_name || m.sender_name || m.author_role || m.sender_role || t("console.nav.support")}
                            </span>
                            <span>{formatDate(m.created_at)}</span>
                          </div>
                          <p className="whitespace-pre-line text-foreground">{m.body}</p>
                        </div>
                      ))}
                  </div>
                )}

                {tkt.status !== "closed" && (
                  <form onSubmit={(e) => void handleReply(tkt.ticket_id, e)} className="flex gap-2">
                    <label htmlFor={`order-reply-${tkt.ticket_id}`} className="sr-only">
                      {t("store.ext.support.writeReply")}
                    </label>
                    <Input
                      id={`order-reply-${tkt.ticket_id}`}
                      placeholder={t("store.ext.support.writeReply")}
                      value={replyByTicket[tkt.ticket_id] ?? ""}
                      onChange={(e) =>
                        setReplyByTicket((prev) => ({
                          ...prev,
                          [tkt.ticket_id]: e.target.value,
                        }))
                      }
                    />
                    <Button type="submit" size="sm" variant="outline" loading={busy}>
                      {t("common.send")}
                    </Button>
                  </form>
                )}
              </div>
            ))}
          </div>
        )
      ) : (
        orderSummaries.length > 0 && (
          <ul className="space-y-2">
            {orderSummaries.map((tkt) => (
              <li
                key={tkt.ticket_id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background p-2.5 text-xs"
              >
                <span>
                  <strong>{tkt.subject}</strong> · {tkt.message_count}
                </span>
                <Badge tone={statusTone(tkt.status)}>{formatStatusLabel(tkt.status)}</Badge>
              </li>
            ))}
          </ul>
        )
      )}
    </div>
  );
}
