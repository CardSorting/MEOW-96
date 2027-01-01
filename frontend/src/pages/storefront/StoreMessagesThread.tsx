// [LAYER: UI]
import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import {
  ArrowDown,
  CheckCircle2,
  ExternalLink,
  Flag,
  Heart,
  Lock,
  MessageCircle,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Store,
  Unlock,
  X,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { useI18n } from "@/i18n/context";
import { resolveCdnImageUrl } from "@/lib/cdn";
import { canViewDirectMessage, type TenantViewerEntitlement } from "@/lib/creator-commerce";
import { classifyAttachmentUrl } from "@/lib/digital-listing";
import { resolveActiveLocale } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import { sanitizeExternalUrl } from "@/lib/socials";
import type { ReportPreset } from "@/lib/storefront-policies";
import type { DmSafetyPolicy } from "@/types/galx";
import { isRasterImageAttachment, type DmViewRecord } from "./StoreMessagesBroadcasts";

const MAX_DM_CHARS = 2000;

function dayBucketLabel(
  iso: string,
  bcp47: string,
  labels: { fallback: string; today: string; yesterday: string },
): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return labels.fallback;
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfMsg = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfMsg) / 86_400_000);
  if (diffDays === 0) return labels.today;
  if (diffDays === 1) return labels.yesterday;
  return date.toLocaleDateString(resolveActiveLocale(bcp47), { month: "short", day: "numeric", year: "numeric" });
}

function formatMessageTime(iso: string, bcp47: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString(resolveActiveLocale(bcp47), { hour: "numeric", minute: "2-digit" });
}

export function StoreMessagesThread({
  slug,
  storeName,
  logoUrl,
  currency,
  customerName,
  onCustomerNameChange,
  messageBody,
  onMessageBodyChange,
  threadMessages,
  entitlement,
  policy,
  allowTips,
  blockedByCustomer,
  composerBlocked,
  requiresConductGate,
  conductChecked,
  onConductCheckedChange,
  onAcceptConduct,
  inlineError,
  busy,
  refreshing,
  lastSyncedAt,
  onRefresh,
  onSend,
  onUnlockMessage,
  onOpenTipModal,
  onReport,
  yourNamePlaceholder,
  composerPlaceholder,
  sendLabel,
}: {
  slug: string;
  storeName: string;
  logoUrl?: string;
  currency: string;
  customerName: string;
  onCustomerNameChange: (v: string) => void;
  messageBody: string;
  onMessageBodyChange: (v: string) => void;
  threadMessages: DmViewRecord[];
  entitlement: TenantViewerEntitlement;
  policy: DmSafetyPolicy | null;
  allowTips: boolean;
  blockedByCustomer: boolean;
  composerBlocked: boolean;
  requiresConductGate: boolean;
  conductChecked: boolean;
  onConductCheckedChange: (checked: boolean) => void;
  onAcceptConduct: () => void;
  inlineError: string | null;
  busy: boolean;
  refreshing: boolean;
  lastSyncedAt: Date | null;
  onRefresh: () => void;
  onSend: (e: FormEvent) => void;
  onUnlockMessage: (msg: DmViewRecord) => void;
  onOpenTipModal: (presetCents?: number) => void;
  onReport: (preset: ReportPreset) => void;
  yourNamePlaceholder: string;
  composerPlaceholder: string;
  sendLabel: string;
}) {
  const { t, formatMoney, meta } = useI18n();
  const scrollRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const prevCountRef = useRef(0);
  const dayLabels = useMemo(
    () => ({
      fallback: t("store.nav.messages"),
      today: t("store.ext.msg.today"),
      yesterday: t("store.ext.msg.yesterday"),
    }),
    [t],
  );
  const starterPrompts = useMemo(
    () => [t("store.ext.msg.orderQuestion", { ref: storeName })],
    [t, storeName],
  );

  const visibleMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return threadMessages;
    return threadMessages.filter(
      (m) =>
        m.body.toLowerCase().includes(q) ||
        m.senderName.toLowerCase().includes(q) ||
        (m.unlockableNote?.toLowerCase().includes(q) ?? false),
    );
  }, [threadMessages, searchQuery]);

  const scrollToBottom = (behavior: ScrollBehavior = "smooth") => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
  };

  useEffect(() => {
    if (threadMessages.length > prevCountRef.current) {
      scrollToBottom(prevCountRef.current === 0 ? "auto" : "smooth");
    }
    prevCountRef.current = threadMessages.length;
  }, [threadMessages.length]);

  function handleTimelineScroll() {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottom(distanceFromBottom > 96);
  }

  function handleComposerKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (messageBody.trim() && !composerBlocked && !requiresConductGate && !busy) {
        onSend(e as unknown as FormEvent);
      }
    }
  }

  function applyStarterPrompt(prompt: string) {
    onMessageBodyChange(prompt);
    composerRef.current?.focus();
  }

  return (
    <Card className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Instagram / Messenger Style Conversation Header */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border bg-card px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          {logoUrl ? (
            <img
              src={resolveCdnImageUrl(logoUrl)}
              alt={storeName}
              className="h-9 w-9 shrink-0 rounded-full border border-border object-cover"
            />
          ) : (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-primary/10 text-primary">
              <Store className="h-4 w-4" aria-hidden="true" />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-sm font-semibold text-foreground">{storeName}</h1>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                {t("store.ext.msg.liveInbox")}
              </span>
            </div>
            <div className="text-[11px] text-muted-foreground">
              {lastSyncedAt
                ? t("store.ext.msg.syncedAt", {
                    time: lastSyncedAt.toLocaleTimeString(resolveActiveLocale(meta.bcp47), {
                      hour: "numeric",
                      minute: "2-digit",
                    }),
                  })
                : t("store.messages.subtitle")}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {threadMessages.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant={searchOpen ? "secondary" : "ghost"}
              aria-label={t("common.search")}
              className="min-h-11 min-w-11 px-2.5 sm:px-3"
              onClick={() => {
                setSearchOpen((v) => !v);
                if (searchOpen) setSearchQuery("");
              }}
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">{t("common.search")}</span>
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-label={t("store.ext.msg.refresh")}
            loading={refreshing}
            className="min-h-11 min-w-11 px-2.5 sm:px-3"
            onClick={onRefresh}
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">{t("store.ext.msg.refresh")}</span>
          </Button>
        </div>
      </div>

      {searchOpen && (
        <div className="flex shrink-0 items-center gap-2 border-b border-border bg-muted/25 px-3 py-2 sm:px-4">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t("common.search")}
            aria-label={t("common.search")}
            className="min-h-11 text-base sm:text-sm"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label={t("store.kb.clearSearch")}
              onClick={() => setSearchQuery("")}
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      <CardBody className="flex min-h-0 flex-1 flex-col gap-3 p-3 sm:p-4">
        <div className="relative flex min-h-0 flex-1 flex-col">
          <div
            ref={scrollRef}
            onScroll={handleTimelineScroll}
            role="log"
            aria-live="polite"
            aria-label={t("store.nav.messages")}
            className="min-h-0 flex-1 space-y-3 overflow-y-auto rounded-xl border border-border bg-muted/20 p-3.5 sm:p-4"
          >
            {blockedByCustomer ? (
              <div className="py-12 text-center text-xs text-muted-foreground">
                {t("store.ext.msg.blockedHint")}
              </div>
            ) : visibleMessages.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 py-8 text-center">
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <MessageCircle className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-foreground">
                    {searchQuery
                      ? t("store.ext.msg.noMessages")
                      : t("store.messages.title", { storeName })}
                  </div>
                  <p className="max-w-sm text-xs text-muted-foreground">
                    {searchQuery
                      ? t("store.catalog.emptyDesc")
                      : t("store.messages.subtitle")}
                  </p>
                </div>
                {!searchQuery && !composerBlocked && !requiresConductGate && (
                  <div className="flex flex-wrap justify-center gap-2 pt-1">
                    {starterPrompts.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => applyStarterPrompt(prompt)}
                        className="inline-flex min-h-11 items-center rounded-full border border-border bg-card px-3.5 text-xs font-medium text-foreground transition-colors hover:border-primary/50 hover:bg-accent/40 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              visibleMessages.map((m, idx) => {
                const isCustomer = m.senderRole === "customer";
                const unlocked =
                  m.unlocked !== undefined ? m.unlocked : canViewDirectMessage(m, entitlement);
                const rawAtt = (m.unlockableUrl ?? "").trim();
                const safeAtt = rawAtt
                  ? rawAtt.startsWith("/v1/cms/") && !rawAtt.startsWith("//")
                    ? resolveCdnImageUrl(rawAtt)
                    : rawAtt.startsWith("/store/") && !rawAtt.startsWith("//")
                      ? rawAtt
                      : sanitizeExternalUrl(rawAtt)
                  : null;
                const resolvedUrl = safeAtt || null;
                const showInlineImg = Boolean(resolvedUrl && isRasterImageAttachment(resolvedUrl));
                const dayLabel = dayBucketLabel(m.createdAt, meta.bcp47, dayLabels);
                const prevDayLabel =
                  idx > 0 ? dayBucketLabel(visibleMessages[idx - 1].createdAt, meta.bcp47, dayLabels) : null;
                const showDayDivider = dayLabel !== prevDayLabel;

                return (
                  <div key={m.id} className="space-y-2.5">
                    {showDayDivider && (
                      <div className="flex items-center gap-2 py-1">
                        <span className="h-px flex-1 bg-border/70" aria-hidden="true" />
                        <span className="rounded-full bg-muted px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          {dayLabel}
                        </span>
                        <span className="h-px flex-1 bg-border/70" aria-hidden="true" />
                      </div>
                    )}

                    <div className={`flex flex-col ${isCustomer ? "items-end" : "items-start"}`}>
                      <div
                        className={`max-w-[88%] break-words rounded-2xl px-3.5 py-2.5 text-sm shadow-xs sm:max-w-[85%] sm:text-xs ${isCustomer
                          ? "rounded-br-sm bg-primary text-primary-foreground"
                          : "rounded-bl-sm border border-border bg-card text-foreground"
                          }`}
                      >
                        {unlocked ? (
                          <div className="space-y-2">
                            <p className="break-words whitespace-pre-line leading-relaxed">{m.body}</p>
                            {m.unlockableNote && (
                              <div
                                className={`break-words rounded-lg px-2.5 py-1.5 text-[11px] ${isCustomer
                                  ? "bg-primary-foreground/15 text-primary-foreground"
                                  : "border border-border bg-muted/50 text-foreground"
                                  }`}
                              >
                                {m.unlockableNote}
                              </div>
                            )}
                            {showInlineImg && resolvedUrl && (
                              <a
                                href={resolvedUrl}
                                target="_blank"
                                rel="ugc nofollow noopener noreferrer"
                                className="block overflow-hidden rounded-lg border border-border bg-muted/20"
                              >
                                <img
                                  src={resolvedUrl}
                                  alt={m.unlockableNote || t("report.target.direct_message")}
                                  className="max-h-56 w-full object-cover"
                                />
                              </a>
                            )}
                            {resolvedUrl && (
                              <a
                                href={resolvedUrl}
                                target="_blank"
                                rel="ugc nofollow noopener noreferrer"
                                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-3 text-xs font-semibold text-foreground hover:bg-muted"
                              >
                                {classifyAttachmentUrl(resolvedUrl).actionLabel}
                                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                              </a>
                            )}
                          </div>
                        ) : (
                          <div className="space-y-2.5">
                            <div className="flex items-center gap-1.5 font-semibold">
                              <Lock className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                              {t("store.ext.msg.lockedPpv", { price: formatMoney(m.priceCents, currency) })}
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              className="min-h-11 w-full sm:w-auto"
                              onClick={() => onUnlockMessage(m)}
                            >
                              <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                              {t("store.ext.feed.unlockTarget", { name: formatMoney(m.priceCents, currency) })}
                            </Button>
                          </div>
                        )}
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                        <Badge tone={isCustomer ? "neutral" : "primary"}>
                          {isCustomer ? t("store.ext.msg.you") : storeName}
                        </Badge>
                        <span>
                          {m.senderName} · {formatMessageTime(m.createdAt, meta.bcp47)}
                        </span>
                        {!isCustomer && (
                          <button
                            type="button"
                            aria-label={t("store.messages.reportDm")}
                            onClick={() =>
                              onReport({
                                targetKind: "direct_message",
                                targetId: m.id,
                                targetLabel: m.body ? m.body.slice(0, 70) : t("report.target.direct_message"),
                                defaultCategory: "direct_message_abuse",
                              })
                            }
                            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg hover:bg-muted hover:text-destructive cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {showScrollBottom && (
            <button
              type="button"
              onClick={() => scrollToBottom("smooth")}
              className="absolute bottom-3 end-3 inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-card/95 px-3.5 text-xs font-medium text-foreground shadow-sm backdrop-blur hover:bg-muted cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ArrowDown className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              {t("store.ext.msg.today")}
            </button>
          )}
        </div>

        {inlineError && (
          <div
            role="alert"
            className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
          >
            {inlineError}
          </div>
        )}

        {/* Conduct Policy Agreement Gate */}
        {!composerBlocked && requiresConductGate ? (
          <div className="shrink-0 space-y-3 rounded-xl border border-primary/30 bg-accent/15 p-4 text-xs">
            <div className="flex items-center gap-2 font-semibold text-foreground">
              <ShieldCheck className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <span>{t("policy.conduct.title")}</span>
            </div>
            <p className="leading-relaxed text-muted-foreground">
              {t("policy.conduct.s2.b", { storeName })}
            </p>
            <label className="flex min-h-11 items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={conductChecked}
                onChange={(e) => onConductCheckedChange(e.target.checked)}
                className="h-4 w-4 shrink-0"
              />
              <span className="text-foreground">
                {t("store.messages.ackLabel")}{" "}
                <Link
                  to={ROUTES.storePage(slug, "conduct")}
                  className="font-semibold text-primary underline"
                >
                  {t("store.footer.conductSafety")}
                </Link>
              </span>
            </label>
            <Button
              type="button"
              size="sm"
              disabled={!conductChecked}
              loading={busy}
              className="min-h-11 w-full sm:w-auto"
              onClick={onAcceptConduct}
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              {t("store.ext.msg.acceptConduct")}
            </Button>
          </div>
        ) : (
          <form onSubmit={onSend} className="shrink-0 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-[11px] text-muted-foreground">{t("store.messages.yourName")}:</span>
                {editingName ? (
                  <div className="flex items-center gap-1.5">
                    <Input
                      value={customerName}
                      onChange={(e) => onCustomerNameChange(e.target.value)}
                      placeholder={yourNamePlaceholder}
                      aria-label={yourNamePlaceholder}
                      disabled={composerBlocked}
                      className="min-h-11 w-40 text-base sm:text-sm"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="min-h-11"
                      onClick={() => setEditingName(false)}
                    >
                      {t("common.done")}
                    </Button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={composerBlocked}
                    onClick={() => setEditingName(true)}
                    className="inline-flex min-h-11 items-center rounded-lg border border-border bg-muted/40 px-3 text-xs font-medium text-foreground hover:bg-muted cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {customerName.trim() || t("store.ext.msg.guest")} · {t("common.edit")}
                  </button>
                )}
              </div>

              {allowTips && !composerBlocked && (
                <div className="flex max-w-full items-center gap-1.5 overflow-x-auto pb-0.5 text-xs">
                  <span className="shrink-0 text-[11px] font-medium text-muted-foreground me-0.5">
                    {t("store.feed.sendTip")}:
                  </span>
                  {[500, 1000, 2500].map((cents) => (
                    <button
                      key={cents}
                      type="button"
                      disabled={busy}
                      onClick={() => onOpenTipModal(cents)}
                      className="inline-flex min-h-11 shrink-0 items-center rounded-full border border-border bg-muted/40 px-3 text-xs font-semibold text-foreground hover:border-primary/50 hover:bg-primary hover:text-primary-foreground cursor-pointer disabled:opacity-50"
                    >
                      + {formatMoney(cents, currency)}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onOpenTipModal(undefined)}
                    className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full border border-border bg-card px-3 text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer disabled:opacity-50"
                  >
                    <Heart className="h-3.5 w-3.5 text-rose-500" aria-hidden="true" />
                    {t("common.edit")}
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <div className="min-w-0 flex-1 space-y-1">
                <textarea
                  ref={composerRef}
                  rows={2}
                  maxLength={MAX_DM_CHARS}
                  value={messageBody}
                  onChange={(e) => onMessageBodyChange(e.target.value)}
                  onKeyDown={handleComposerKeyDown}
                  placeholder={composerBlocked ? t("store.ext.msg.blockedHint") : composerPlaceholder}
                  aria-label={composerPlaceholder}
                  disabled={composerBlocked}
                  required
                  className="flex min-h-[56px] w-full resize-none rounded-lg border border-border bg-background px-3 py-2.5 text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
                />
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <span>
                    {policy?.blockExternalLinksFromCustomers
                      ? `${policy.maxMessagesPerMinute}/min · ${t("store.footer.conductSafety")}`
                      : t("store.messages.sendBtn")}
                  </span>
                  <span className="tabular-nums">
                    {messageBody.length}/{MAX_DM_CHARS}
                  </span>
                </div>
              </div>
              <Button
                type="submit"
                size="md"
                disabled={composerBlocked || !messageBody.trim()}
                loading={busy}
                className="min-h-11 w-full shrink-0 sm:mb-5 sm:w-auto sm:min-w-11"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                {sendLabel}
              </Button>
            </div>
          </form>
        )}
      </CardBody>
    </Card>
  );
}
