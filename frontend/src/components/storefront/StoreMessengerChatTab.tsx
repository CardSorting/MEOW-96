// [LAYER: UI]
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  AlertCircle,
  Check,
  CheckCheck,
  Clock,
  ExternalLink,
  Package,
  RefreshCw,
  Send,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useI18n } from "@/i18n/context";
import { ROUTES } from "@/lib/routes";
import {
  QUICK_REPLY_SUGGESTIONS,
  validateOfflineLead,
  type MessengerOrderContext,
  type WidgetMessageItem,
} from "@/lib/messenger-widget";
import type { MessengerPresenceStatus } from "@/lib/messaging-outreach";

interface StoreMessengerChatTabProps {
  slug: string;
  storeName: string;
  presence: MessengerPresenceStatus;
  messages: WidgetMessageItem[];
  draft: string;
  onDraftChange: (next: string) => void;
  attachOrderId: string;
  onAttachOrderIdChange: (next: string) => void;
  context?: MessengerOrderContext;
  sending: boolean;
  typingIndicator: boolean;
  errorBanner: string | null;
  onDismissError: () => void;
  onSendMessage: (body: string, orderId?: string) => Promise<void>;
  onSubmitOfflineLead: (lead: {
    name: string;
    email: string;
    orderId?: string;
    message: string;
  }) => Promise<void>;
  leadSubmitted: boolean;
}

export function StoreMessengerChatTab({
  slug,
  storeName,
  presence,
  messages,
  draft,
  onDraftChange,
  attachOrderId,
  onAttachOrderIdChange,
  context,
  sending,
  typingIndicator,
  errorBanner,
  onDismissError,
  onSendMessage,
  onSubmitOfflineLead,
  leadSubmitted,
}: StoreMessengerChatTabProps) {
  const { t, formatDate } = useI18n();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [showOrderInput, setShowOrderInput] = useState(Boolean(context?.orderId));
  const [leadName, setLeadName] = useState("");
  const [leadEmail, setLeadEmail] = useState("");
  const [leadMessage, setLeadMessage] = useState(draft);
  const [leadErrors, setLeadErrors] = useState<{
    name?: string;
    email?: string;
    message?: string;
  }>({});

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages.length, typingIndicator]);

  async function handleChatSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || sending) return;
    await onSendMessage(trimmed, showOrderInput ? attachOrderId.trim() : undefined);
  }

  async function handleLeadSubmit(e: FormEvent) {
    e.preventDefault();
    const res = validateOfflineLead({
      name: leadName,
      email: leadEmail,
      message: leadMessage,
    });
    if (!res.valid) {
      setLeadErrors(res.errors);
      return;
    }
    setLeadErrors({});
    await onSubmitOfflineLead({
      name: leadName.trim(),
      email: leadEmail.trim(),
      orderId: attachOrderId.trim() || undefined,
      message: leadMessage.trim(),
    });
    setLeadMessage("");
  }

  const showLeadCapture = presence === "offline" && messages.length === 0 && !leadSubmitted;

  return (
    <div className="flex min-h-[320px] flex-1 flex-col sm:h-[390px] sm:flex-none">
      {errorBanner && (
        <div
          role="alert"
          className="mx-3 mt-2.5 flex items-start justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-[11px] text-foreground"
        >
          <span className="flex items-start gap-1.5">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-destructive" aria-hidden="true" />
            <span>{errorBanner}</span>
          </span>
          <button
            type="button"
            onClick={onDismissError}
            className="shrink-0 cursor-pointer font-semibold text-primary hover:underline"
          >
            {t("common.close")}
          </button>
        </div>
      )}

      {showLeadCapture ? (
        <form onSubmit={(e) => void handleLeadSubmit(e)} className="flex-1 space-y-3 overflow-y-auto p-4">
          <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs">
            <div className="font-semibold text-foreground">{t("store.ext.messenger.offlineTitle", { storeName })}</div>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              {t("store.ext.messenger.offlineDesc")}
            </p>
          </div>

          <div className="space-y-1">
            <label htmlFor="messenger-lead-name" className="text-[11px] font-medium text-foreground">
              {t("store.messages.yourName")}
            </label>
            <input
              id="messenger-lead-name"
              type="text"
              value={leadName}
              onChange={(e) => setLeadName(e.target.value)}
              placeholder={t("store.messages.yourName")}
              className="h-10 w-full rounded-md border border-border bg-background px-2.5 text-base text-foreground sm:h-8 sm:text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            {leadErrors.name && (
              <p className="text-[11px] text-destructive">{leadErrors.name}</p>
            )}
          </div>

          <div className="space-y-1">
            <label htmlFor="messenger-lead-email" className="text-[11px] font-medium text-foreground">
              {t("store.checkout.email")}
            </label>
            <input
              id="messenger-lead-email"
              type="email"
              value={leadEmail}
              onChange={(e) => setLeadEmail(e.target.value)}
              placeholder={t("store.checkout.email")}
              className="h-10 w-full rounded-md border border-border bg-background px-2.5 text-base text-foreground sm:h-8 sm:text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            {leadErrors.email && (
              <p className="text-[11px] text-destructive">{leadErrors.email}</p>
            )}
          </div>

          <div className="space-y-1">
            <label htmlFor="messenger-lead-order" className="text-[11px] font-medium text-foreground">
              {t("store.info.orderIdOpt")}
            </label>
            <input
              id="messenger-lead-order"
              type="text"
              value={attachOrderId}
              onChange={(e) => onAttachOrderIdChange(e.target.value)}
              placeholder="ord_..."
              className="h-10 w-full rounded-md border border-border bg-background px-2.5 text-base text-foreground sm:h-8 sm:text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="messenger-lead-msg" className="text-[11px] font-medium text-foreground">
              {t("store.info.message")}
            </label>
            <textarea
              id="messenger-lead-msg"
              rows={3}
              value={leadMessage}
              onChange={(e) => setLeadMessage(e.target.value)}
              placeholder={t("store.messages.placeholder")}
              className="w-full rounded-md border border-border bg-background p-2.5 text-base text-foreground sm:text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            {leadErrors.message && (
              <p className="text-[11px] text-destructive">{leadErrors.message}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={sending}
            className="inline-flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-95 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            {sending ? t("common.loading") : t("store.messages.sendBtn")}
          </button>
        </form>
      ) : (
        <>
          <div
            ref={scrollRef}
            role="log"
            aria-live="polite"
            aria-label={t("store.nav.messages")}
            className="flex-1 space-y-2.5 overflow-y-auto p-3.5"
          >
            {messages.length === 0 ? (
              <div className="space-y-3 py-4 text-center">
                <p className="text-xs text-muted-foreground">
                  {t("store.ext.messenger.startConversation", { storeName })}
                </p>
                <div className="flex flex-wrap justify-center gap-1.5">
                  {QUICK_REPLY_SUGGESTIONS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => onDraftChange(chip)}
                      className="cursor-pointer rounded-full border border-border bg-card px-2.5 py-1 text-[11px] text-foreground transition-colors hover:border-primary hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => {
                const isCustomer = msg.senderRole === "customer";
                const isSystem = msg.senderRole === "system";
                if (isSystem) {
                  return (
                    <div
                      key={msg.id}
                      className="rounded-lg border border-border bg-muted/40 px-3 py-1.5 text-center text-[11px] text-muted-foreground"
                    >
                      {msg.body}
                    </div>
                  );
                }
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isCustomer ? "items-end" : "items-start"}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-3 py-2 text-xs leading-relaxed ${
                        isCustomer
                          ? "rounded-be-sm bg-primary text-primary-foreground"
                          : "rounded-bs-sm border border-border bg-card text-foreground"
                      }`}
                    >
                      {msg.attachedOrderId && (
                        <div className="mb-1 inline-flex items-center gap-1 rounded bg-black/15 px-1.5 py-0.5 text-[10px] font-medium">
                          <Package className="h-2.5 w-2.5" aria-hidden="true" />
                          {t("store.order.title", { orderId: msg.attachedOrderId })}
                        </div>
                      )}
                      <p className="whitespace-pre-line break-words">{msg.body}</p>
                    </div>
                    <div className="mt-0.5 flex items-center gap-1 text-[10px] text-muted-foreground">
                      <span>{formatDate(msg.createdAt)}</span>
                      {isCustomer && msg.deliveryStatus === "sent" && (
                        <CheckCheck className="h-3 w-3 text-emerald-600" aria-label={t("common.send")} />
                      )}
                      {isCustomer && msg.deliveryStatus === "queued" && (
                        <span className="inline-flex items-center gap-0.5 text-amber-600">
                          <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                          {t("store.ebooks.bookmarked")}
                        </span>
                      )}
                      {isCustomer && msg.deliveryStatus === "sending" && (
                        <RefreshCw className="h-2.5 w-2.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                      )}
                      {isCustomer && !msg.deliveryStatus && (
                        <Check className="h-3 w-3" aria-hidden="true" />
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {typingIndicator && (
              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <span className="inline-flex gap-1 rounded-full border border-border bg-card px-2.5 py-1">
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-primary motion-reduce:animate-none" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-primary [animation-delay:120ms] motion-reduce:animate-none" />
                  <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-primary [animation-delay:240ms] motion-reduce:animate-none" />
                </span>
                <span>{t("store.ext.messenger.received", { storeName })}</span>
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => void handleChatSubmit(e)}
            className="space-y-2 border-t border-border bg-card p-3"
          >
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <button
                type="button"
                onClick={() => setShowOrderInput((prev) => !prev)}
                className="inline-flex cursor-pointer items-center gap-1 font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
              >
                <Package className="h-3 w-3 text-primary" aria-hidden="true" />
                {t("store.info.orderIdOpt")}
              </button>
              <Link
                to={ROUTES.storeMessages(slug)}
                className="inline-flex items-center gap-1 text-primary hover:underline"
              >
                {t("store.nav.messages")}
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </Link>
            </div>

            {showOrderInput && (
              <input
                type="text"
                aria-label={t("store.account.orderId")}
                value={attachOrderId}
                onChange={(e) => onAttachOrderIdChange(e.target.value)}
                placeholder={t("store.account.orderId")}
                className="h-9 w-full rounded-md border border-border bg-background px-2.5 text-base text-foreground sm:h-7 sm:text-[11px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            )}

            <div className="flex items-end gap-2">
              <label htmlFor="store-messenger-input" className="sr-only">
                {t("store.messages.placeholder")}
              </label>
              <textarea
                id="store-messenger-input"
                rows={1}
                value={draft}
                onChange={(e) => onDraftChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void handleChatSubmit(e);
                  }
                }}
                placeholder={t("store.messages.placeholder")}
                disabled={sending}
                className="max-h-24 min-h-[40px] flex-1 resize-none rounded-lg border border-border bg-background px-3 py-2 text-base text-foreground placeholder:text-muted-foreground sm:min-h-[36px] sm:text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
              <button
                type="submit"
                disabled={sending || !draft.trim()}
                aria-label={t("store.messages.sendBtn")}
                className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-primary text-primary-foreground transition-opacity hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50 sm:h-9 sm:w-9 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </form>
        </>
      )}
    </div>
  );
}
