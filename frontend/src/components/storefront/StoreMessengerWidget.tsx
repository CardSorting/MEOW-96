// [LAYER: UI]
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { HelpCircle, Home, MessageCircle, MessageSquare, X } from "lucide-react";
import { getCreatorMessages, sendCreatorCustomerDm } from "@/api/compliance";
import { useI18n } from "@/i18n/context";
import { resolveCdnImageUrl } from "@/lib/cdn";
import { loadStorefrontToken } from "@/lib/storage";
import { useFocusTrap } from "@/lib/use-focus-trap";
import {
  createOutreachDedupeKey,
  loadPresenceSettings,
  OutreachSendGuard,
  sanitizePlainText,
  type MessengerPresenceStatus,
} from "@/lib/messaging-outreach";
import {
  buildMessageWithOrderContext,
  countUnreadMerchantMessages,
  deduplicateWidgetMessages,
  getPresenceMeta,
  isGreetingDismissed,
  loadWidgetLastReadAt,
  loadWidgetMessages,
  markGreetingDismissed,
  saveOfflineLead,
  saveWidgetLastReadAt,
  saveWidgetMessages,
  type MessengerOrderContext,
  type MessengerTabId,
  type OfflineLeadSubmission,
  type WidgetMessageItem,
} from "@/lib/messenger-widget";
import { StoreMessengerChatTab } from "./StoreMessengerChatTab";
import { StoreMessengerHelpTab } from "./StoreMessengerHelpTab";
import { StoreMessengerHomeTab } from "./StoreMessengerHomeTab";
import { getMessengerMobileOffsetClass } from "./storefrontMobileHelpers";

export type { MessengerOrderContext };

export interface StoreMessengerWidgetProps {
  /** Tenant storefront slug (required for storage, FAQ links, and DM API). */
  slug: string;
  /** Display name of the store shown in the widget header & greetings. */
  storeName: string;
  /** Optional store logo URL for the agent avatar. */
  logoUrl?: string;
  /** Optional custom welcome greeting configured by the merchant. */
  welcomeMessage?: string;
  /** Optional support email for offline fallback and FAQ links. */
  supportEmail?: string;
  /** Optional merchant presence override; defaults to saved merchant presence settings. */
  presence?: MessengerPresenceStatus;
  /** Optional contextual metadata (e.g. active order ID, viewed product, cart count). */
  context?: MessengerOrderContext;
  /** Optional store currency code (default 'USD') for FAQ copy. */
  currency?: string;
  /** Hide widget completely (e.g. when already on the full-page /messages view). */
  hidden?: boolean;
  /** Optional initial open state (default false). */
  defaultOpen?: boolean;
  /** Optional initial tab when opened (default 'home'). */
  defaultTab?: MessengerTabId;
}

const PROACTIVE_DELAY_MS = 3500;

export function StoreMessengerWidget({
  slug,
  storeName,
  logoUrl,
  welcomeMessage,
  supportEmail,
  presence: presenceOverride,
  context,
  hidden = false,
  defaultOpen = false,
  defaultTab = "home",
}: StoreMessengerWidgetProps) {
  const { t } = useI18n();
  const savedPresence = useMemo(() => loadPresenceSettings(slug).data, [slug]);
  const effectivePresence: MessengerPresenceStatus = presenceOverride ?? savedPresence.status;
  const presenceMeta = useMemo(() => getPresenceMeta(effectivePresence), [effectivePresence]);
  const replyEstimate = savedPresence.replyTimeLabel || presenceMeta.replyEstimate;
  const effectiveWelcome = useMemo(
    () =>
      sanitizePlainText(welcomeMessage || "", 260) ||
      savedPresence.proactiveGreeting ||
      t("store.ext.messenger.defaultWelcome", { storeName }),
    [welcomeMessage, savedPresence.proactiveGreeting, storeName, t],
  );

  const [open, setOpen] = useState(defaultOpen);
  const [activeTab, setActiveTab] = useState<MessengerTabId>(defaultTab);
  const [helpQuery, setHelpQuery] = useState("");
  const [messages, setMessages] = useState<WidgetMessageItem[]>(() => loadWidgetMessages(slug));
  const [lastReadAt, setLastReadAt] = useState<string | null>(() => loadWidgetLastReadAt(slug));
  const [draft, setDraft] = useState("");
  const [attachOrderId, setAttachOrderId] = useState(context?.orderId ?? "");
  const [sending, setSending] = useState(false);
  const [typingIndicator, setTypingIndicator] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [leadSubmitted, setLeadSubmitted] = useState(false);
  const [showProactive, setShowProactive] = useState(false);

  const launcherRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const sendGuardRef = useRef<OutreachSendGuard | null>(null);
  const getSendGuard = useCallback(() => {
    if (!sendGuardRef.current) {
      sendGuardRef.current = new OutreachSendGuard();
    }
    return sendGuardRef.current;
  }, []);

  useFocusTrap(dialogRef, {
    active: open,
    onEscape: () => setOpen(false),
    lockScroll: false,
  });

  useEffect(() => {
    setMessages(loadWidgetMessages(slug));
    setLastReadAt(loadWidgetLastReadAt(slug));
    setLeadSubmitted(false);
    setErrorBanner(null);
  }, [slug]);

  useEffect(() => {
    if (context?.orderId) {
      setAttachOrderId(context.orderId);
    }
  }, [context?.orderId]);

  // Proactive greeting toast (non-intrusive, dismissible, respects reduced motion)
  useEffect(() => {
    if (hidden || open || !savedPresence.proactiveEnabled || isGreetingDismissed(slug)) {
      setShowProactive(false);
      return;
    }
    const timer = window.setTimeout(() => {
      if (!isGreetingDismissed(slug)) {
        setShowProactive(true);
      }
    }, PROACTIVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [slug, hidden, open, savedPresence.proactiveEnabled]);

  // Sync live messages when signed in and widget is opened
  useEffect(() => {
    if (!open || !slug || !loadStorefrontToken(slug)) return;
    let cancelled = false;
    void getCreatorMessages(slug)
      .then((res) => {
        if (cancelled) return;
        const incoming: WidgetMessageItem[] = (res.messages ?? []).map((m) => ({
          id: m.id,
          senderRole: m.senderRole,
          senderName: m.senderName,
          body: m.body ?? "",
          createdAt: m.createdAt,
          deliveryStatus: "sent",
        }));
        if (incoming.length > 0) {
          setMessages((prev) => {
            const merged = deduplicateWidgetMessages(prev, incoming);
            saveWidgetMessages(slug, merged);
            return merged;
          });
        }
      })
      .catch(() => {
        // Offline or guest mode — keep local widget messages cleanly
      });
    return () => {
      cancelled = true;
    };
  }, [open, slug]);

  // Mark messages read when viewing Messages tab
  useEffect(() => {
    if (!open || activeTab !== "messages") return;
    const nowIso = new Date().toISOString();
    setLastReadAt(nowIso);
    saveWidgetLastReadAt(slug, nowIso);
  }, [open, activeTab, messages.length, slug]);

  const unreadCount = useMemo(
    () => (open && activeTab === "messages" ? 0 : countUnreadMerchantMessages(messages, lastReadAt)),
    [open, activeTab, messages, lastReadAt],
  );

  const handleDismissProactive = useCallback(() => {
    setShowProactive(false);
    markGreetingDismissed(slug);
  }, [slug]);

  const handleOpenWidget = useCallback(
    (tab: MessengerTabId = "home") => {
      setShowProactive(false);
      markGreetingDismissed(slug);
      setActiveTab(tab);
      setOpen(true);
    },
    [slug],
  );

  const handleStartChat = useCallback((prefill?: string) => {
    if (prefill) setDraft(prefill);
    setActiveTab("messages");
  }, []);

  const handleSearchHelp = useCallback((q: string) => {
    setHelpQuery(q);
    setActiveTab("help");
  }, []);

  const handleSendMessage = useCallback(
    async (rawBody: string, orderId?: string) => {
      const formattedBody = buildMessageWithOrderContext(rawBody, orderId);
      if (!formattedBody) return;

      const dedupeKey = createOutreachDedupeKey([slug, formattedBody, orderId ?? ""]);
      if (!getSendGuard().tryAcquire(dedupeKey)) {
        setErrorBanner("That message was just sent. Please wait a moment before sending it again.");
        return;
      }

      setSending(true);
      setErrorBanner(null);
      const localId = `wmsg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const nowIso = new Date().toISOString();
      const optimistic: WidgetMessageItem = {
        id: localId,
        senderRole: "customer",
        senderName: "You",
        body: formattedBody,
        createdAt: nowIso,
        deliveryStatus: "sending",
        attachedOrderId: orderId || undefined,
      };

      setMessages((prev) => {
        const next = deduplicateWidgetMessages(prev, [optimistic]);
        saveWidgetMessages(slug, next);
        return next;
      });
      setDraft("");

      const hasCustomerToken = Boolean(loadStorefrontToken(slug));
      if (hasCustomerToken) {
        try {
          const saved = await sendCreatorCustomerDm(slug, {
            customerName: "Storefront Visitor",
            body: formattedBody,
          });
          setMessages((prev) => {
            const updated = prev.map((m) =>
              m.id === localId
                ? {
                    ...m,
                    id: saved.id || localId,
                    createdAt: saved.createdAt || nowIso,
                    deliveryStatus: "sent" as const,
                  }
                : m,
            );
            saveWidgetMessages(slug, updated);
            return updated;
          });
          setTypingIndicator(true);
          window.setTimeout(() => setTypingIndicator(false), 1800);
        } catch (err) {
          getSendGuard().release(dedupeKey);
          setMessages((prev) => {
            const updated = prev.map((m) =>
              m.id === localId ? { ...m, deliveryStatus: "queued" as const } : m,
            );
            saveWidgetMessages(slug, updated);
            return updated;
          });
          setErrorBanner(
            err instanceof Error
              ? `Saved locally — could not reach live inbox (${err.message}).`
              : "Saved locally — we could not reach the live inbox right now.",
          );
        } finally {
          setSending(false);
        }
        return;
      }

      // Guest visitor fallback: persist locally & show helpful acknowledgement
      setMessages((prev) => {
        const ack: WidgetMessageItem = {
          id: `sys_${Date.now().toString(36)}`,
          senderRole: "system",
          senderName: storeName,
          body: `Message saved for ${storeName}. Sign in on the Account page or open Full Inbox to sync replies across devices.`,
          createdAt: new Date(Date.now() + 1).toISOString(),
        };
        const updated = prev.map((m) =>
          m.id === localId ? { ...m, deliveryStatus: "queued" as const } : m,
        );
        const merged = deduplicateWidgetMessages(updated, [ack]);
        saveWidgetMessages(slug, merged);
        return merged;
      });
      setSending(false);
    },
    [slug, storeName],
  );

  const handleSubmitOfflineLead = useCallback(
    async (lead: { name: string; email: string; orderId?: string; message: string }) => {
      const dedupeKey = createOutreachDedupeKey([slug, lead.email, lead.message]);
      if (!getSendGuard().tryAcquire(dedupeKey)) {
        setErrorBanner("We already received this offline message.");
        return;
      }
      setSending(true);
      setErrorBanner(null);
      try {
        const record: OfflineLeadSubmission = {
          id: `lead_${Date.now().toString(36)}`,
          name: sanitizePlainText(lead.name, 80),
          email: lead.email.trim(),
          orderId: lead.orderId ? sanitizePlainText(lead.orderId, 48) : undefined,
          message: sanitizePlainText(lead.message, 1500),
          createdAt: new Date().toISOString(),
        };
        saveOfflineLead(slug, record);
        const confirmation: WidgetMessageItem = {
          id: `lead_msg_${record.id}`,
          senderRole: "customer",
          senderName: record.name,
          body: buildMessageWithOrderContext(record.message, record.orderId),
          createdAt: record.createdAt,
          deliveryStatus: "queued",
          attachedOrderId: record.orderId,
        };
        const sysReply: WidgetMessageItem = {
          id: `lead_ack_${record.id}`,
          senderRole: "system",
          senderName: storeName,
          body: `Thanks ${record.name}! We saved your note and will reply to ${record.email} when our team is back.`,
          createdAt: new Date(Date.now() + 1).toISOString(),
        };
        setMessages((prev) => {
          const next = deduplicateWidgetMessages(prev, [confirmation, sysReply]);
          saveWidgetMessages(slug, next);
          return next;
        });
        setLeadSubmitted(true);
      } finally {
        setSending(false);
      }
    },
    [slug, storeName],
  );

  if (hidden || !slug) return null;

  const resolvedLogo = logoUrl ? resolveCdnImageUrl(logoUrl) : "";
  const mobileOffsetClass = getMessengerMobileOffsetClass({
    pagePath: context?.pagePath,
    cartItemCount: context?.cartItemCount,
  });

  return (
    <>
      {open && (
        <div
          aria-hidden="true"
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[1px] sm:hidden"
        />
      )}
      <div
        className={`fixed z-50 flex flex-col items-end gap-2.5 ${
          open ? "inset-x-0 bottom-0 sm:inset-x-auto sm:bottom-5 sm:end-5" : mobileOffsetClass
        }`}
      >
      {open && (
        <div
          ref={dialogRef}
          id="store-messenger-dialog"
          role="dialog"
          aria-modal="true"
          aria-label={`${storeName} messenger`}
          className="flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-border bg-card shadow-2xl sm:max-h-none sm:w-[380px] sm:rounded-2xl"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2.5 bg-primary px-4 py-3 text-primary-foreground">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary-foreground/15 text-xs font-bold">
                {resolvedLogo ? (
                  <img
                    src={resolvedLogo}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span>{storeName.slice(0, 2).toUpperCase()}</span>
                )}
                <span
                  className={`absolute bottom-0 end-0 h-2.5 w-2.5 rounded-full ring-2 ring-primary ${presenceMeta.dotClass}`}
                  aria-hidden="true"
                />
              </div>
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold">{storeName}</div>
                <div className="truncate text-[11px] opacity-90">
                  {presenceMeta.label} · {replyEstimate}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={t("common.close")}
              className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-primary-foreground/90 hover:bg-primary-foreground/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-foreground"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div
            role="tabpanel"
            aria-label={activeTab}
            className="flex min-h-0 flex-1 flex-col overflow-y-auto sm:block sm:overflow-visible"
          >
            {activeTab === "home" && (
              <StoreMessengerHomeTab
                slug={slug}
                storeName={storeName}
                welcomeMessage={effectiveWelcome}
                presenceLabel={presenceMeta.label}
                presenceDotClass={presenceMeta.dotClass}
                replyEstimate={replyEstimate}
                context={context}
                unreadCount={unreadCount}
                onStartChat={handleStartChat}
                onSearchHelp={handleSearchHelp}
              />
            )}
            {activeTab === "messages" && (
              <StoreMessengerChatTab
                slug={slug}
                storeName={storeName}
                presence={effectivePresence}
                messages={messages}
                draft={draft}
                onDraftChange={setDraft}
                attachOrderId={attachOrderId}
                onAttachOrderIdChange={setAttachOrderId}
                context={context}
                sending={sending}
                typingIndicator={typingIndicator}
                errorBanner={errorBanner}
                onDismissError={() => setErrorBanner(null)}
                onSendMessage={handleSendMessage}
                onSubmitOfflineLead={handleSubmitOfflineLead}
                leadSubmitted={leadSubmitted}
              />
            )}
            {activeTab === "help" && (
              <StoreMessengerHelpTab
                slug={slug}
                storeName={storeName}
                supportEmail={supportEmail}
                initialQuery={helpQuery}
                onAskTeam={handleStartChat}
              />
            )}
          </div>

          <div
            role="tablist"
            aria-label={t("store.nav.messages")}
            className="grid shrink-0 grid-cols-3 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] sm:pb-0"
          >
            {(
              [
                { id: "home", label: t("store.nav.home"), Icon: Home },
                { id: "messages", label: t("store.nav.messages"), Icon: MessageSquare },
                { id: "help", label: t("console.nav.support"), Icon: HelpCircle },
              ] as const
            ).map(({ id, label, Icon }) => {
              const selected = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(id)}
                  className={`relative flex cursor-pointer flex-col items-center justify-center gap-0.5 py-2.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none ${
                    selected ? "text-primary" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{label}</span>
                  {id === "messages" && unreadCount > 0 && (
                    <span className="absolute top-1.5 end-6 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">
                      {unreadCount > 9 ? "9+" : unreadCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Dismissible Proactive Greeting Toast */}
      {!open && showProactive && (
        <div
          role="status"
          aria-live="polite"
          className="flex max-w-[280px] items-start gap-2 rounded-2xl border border-border bg-card p-3 text-xs text-foreground shadow-lg"
        >
          <button
            type="button"
            onClick={() => handleOpenWidget("messages")}
            className="flex-1 cursor-pointer text-start leading-snug hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
          >
            <div className="font-semibold text-foreground">{storeName}</div>
            <p className="mt-0.5 text-[11px] text-muted-foreground line-clamp-2">
              {effectiveWelcome}
            </p>
          </button>
          <button
            type="button"
            onClick={handleDismissProactive}
            aria-label={t("a11y.dismissNotification")}
            className="shrink-0 cursor-pointer rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      <button
        ref={launcherRef}
        type="button"
        aria-label={open ? t("common.close") : t("store.messages.title", { storeName })}
        aria-expanded={open}
        aria-controls="store-messenger-dialog"
        onClick={() => (open ? setOpen(false) : handleOpenWidget(activeTab))}
        className={`relative h-14 w-14 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 motion-reduce:transition-none motion-reduce:hover:scale-100 ${
          open ? "hidden sm:flex" : "flex"
        }`}
      >
        {open ? (
          <X className="h-6 w-6" aria-hidden="true" />
        ) : (
          <MessageCircle className="h-6 w-6" aria-hidden="true" />
        )}
        <span
          className={`absolute bottom-0.5 end-0.5 h-3.5 w-3.5 rounded-full ring-2 ring-background ${presenceMeta.dotClass}`}
          aria-hidden="true"
        />
        {!open && unreadCount > 0 && (
          <span className="absolute -top-1 -end-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 text-[11px] font-bold text-destructive-foreground shadow">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>
      </div>
    </>
  );
}
