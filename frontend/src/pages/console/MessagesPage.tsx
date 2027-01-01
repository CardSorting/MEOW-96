// [LAYER: UI]
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  AlertCircle, Crown, ExternalLink, Megaphone, MessageSquare,
  RefreshCw, ShieldAlert, Sparkles, Zap,
} from "lucide-react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  createMerchantBlock, deleteMerchantBlock, getMerchantComplianceOverview,
  getMerchantCreatorOverview, sendMerchantDmReply, submitMerchantCustomerReport,
  updateMerchantCreatorConfig,
} from "@/api/compliance";
import { getOpsOverview, parseStorefrontConfig, publishStorefront, saveStorefrontConfig } from "@/api/console";
import { getDigitalOverview } from "@/api/digital";
import { getMerchantEbooks } from "@/api/ebooks";
import { getMerchantMedia } from "@/api/media";
import { buildStorefrontItemsForPicker } from "@/lib/digital-listing";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { BroadcastDmModal, ReportCustomerModal } from "@/components/ui/MerchantDmModals";
import { PageHeader } from "@/components/ui/PageHeader";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import {
  loadTenantDmMessages, loadTenantDmThreads, saveTenantDmMessages,
  saveTenantDmThreads, subscribeToTenantCreatorStorage,
} from "@/lib/creator-commerce";
import {
  computeThreadSla, createOutreachDedupeKey, DEFAULT_CANNED_MACROS, DEFAULT_PRESENCE_SETTINGS,
  loadCannedMacros, loadOutreachCampaigns, loadPresenceSettings, OutreachSendGuard,
  saveCannedMacros, saveOutreachCampaigns, savePresenceSettings,
  type CannedResponseMacro, type MessengerPresenceSettings, type OutreachCampaign,
} from "@/lib/messaging-outreach";
import { ROUTES } from "@/lib/routes";
import { sanitizeExternalUrl } from "@/lib/socials";
import { hydrateOutreachFromServer } from "@/lib/zenith-ops-sync";
import type {
  DirectMessageRecord,
  DirectMessageThread,
  MerchantComplianceOverview,
  ReportCategory,
} from "@/types/galx";
import { safeDecodeUriSegment } from "@/lib/seo";
import { MessagesInboxList, type InboxQuickFilter } from "./MessagesInboxList";
import { MessagesMacrosPanel } from "./MessagesMacrosPanel";
import { MessagesOutreachPanel } from "./MessagesOutreachPanel";
import { MessagesTiersPanel } from "./MessagesTiersPanel";
import { MessagesThreadPane } from "./MessagesThreadPane";
import { DraftStoreBanner, NoStoreState } from "./NoStoreState";

type MessagesConsoleTab = "inbox" | "memberships" | "outreach" | "macros";

export function MessagesPage() {
  const { activeStore, activeSlug, principal, upsertStore } = useAuth();
  const { t } = useI18n();
  const { toast } = useToast();
  const { threadId: rawThreadId } = useParams<{ threadId?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const decodedThreadId = rawThreadId ? safeDecodeUriSegment(rawThreadId) : null;
  const mobileThreadOpen = Boolean(decodedThreadId);

  const rawTab = (searchParams.get("tab") ?? "inbox").toLowerCase();
  const activeTab: MessagesConsoleTab =
    rawTab === "memberships" || rawTab === "outreach" || rawTab === "macros" ? rawTab : "inbox";

  const setActiveTab = useCallback(
    (nextTab: MessagesConsoleTab) => {
      const next = new URLSearchParams(searchParams);
      if (nextTab === "inbox") next.delete("tab");
      else next.set("tab", nextTab);
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams],
  );

  const cfg = useMemo(() => parseStorefrontConfig(activeStore), [activeStore]);
  const liveSlug = activeStore?.published?.slug || activeSlug || "";

  const [threads, setThreads] = useState<DirectMessageThread[]>([]);
  const [messages, setMessages] = useState<DirectMessageRecord[]>([]);
  const [compliance, setCompliance] = useState<MerchantComplianceOverview | null>(null);
  const [search, setSearch] = useState("");
  const [inboxFilter, setInboxFilter] = useState<InboxQuickFilter>("all");
  const [inboxError, setInboxError] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [ppvDollars, setPpvDollars] = useState("0");
  const [unlockNote, setUnlockNote] = useState("");
  const [unlockUrl, setUnlockUrl] = useState("");

  const [campaigns, setCampaigns] = useState<OutreachCampaign[]>([]);
  const [campaignsRecovered, setCampaignsRecovered] = useState(false);
  const [cannedMacros, setCannedMacros] = useState<CannedResponseMacro[]>([...DEFAULT_CANNED_MACROS]);
  const [presenceSettings, setPresenceSettings] = useState<MessengerPresenceSettings>({
    ...DEFAULT_PRESENCE_SETTINGS,
  });

  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const [welcomeMsg, setWelcomeMsg] = useState(cfg.dmWelcomeMessage ?? "");
  const [busy, setBusy] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [confirmBlockAction, setConfirmBlockAction] = useState<
    "mute24h" | "block" | "unblock" | null
  >(null);

  const activeAppIdRef = useRef<string | null>(activeStore?.app_id ?? null);
  activeAppIdRef.current = activeStore?.app_id ?? null;
  const replyGuardRef = useRef<OutreachSendGuard>(new OutreachSendGuard());

  const refreshInboxData = useCallback(async (slugRef: string) => {
    try {
      const [creatorOv, compOv] = await Promise.all([
        getMerchantCreatorOverview(slugRef),
        getMerchantComplianceOverview(slugRef),
      ]);
      setCompliance(compOv);
      const localThreads = loadTenantDmThreads(slugRef, "merchant");
      const localMsgs = loadTenantDmMessages(slugRef, "merchant");

      const threadMap = new Map<string, DirectMessageThread>();
      for (const item of creatorOv.threads) threadMap.set(item.id, item);
      for (const item of localThreads) {
        if (!threadMap.has(item.id)) threadMap.set(item.id, item);
      }
      const mergedThreads = Array.from(threadMap.values()).sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt),
      );

      const msgMap = new Map<string, DirectMessageRecord>();
      for (const m of creatorOv.messages) msgMap.set(m.id, m);
      for (const m of localMsgs) {
        if (!msgMap.has(m.id)) msgMap.set(m.id, m);
      }
      const mergedMsgs = Array.from(msgMap.values()).sort((a, b) =>
        a.createdAt.localeCompare(b.createdAt),
      );

      setThreads(mergedThreads);
      setMessages(mergedMsgs);
      setInboxError(null);
    } catch (err) {
      setInboxError(
        err instanceof Error
          ? `Live inbox sync unavailable (${err.message}). Showing locally cached threads.`
          : "Live inbox sync unavailable. Showing locally cached threads.",
      );
    }
  }, []);

  useEffect(() => {
    setWelcomeMsg(cfg.dmWelcomeMessage ?? "");
  }, [cfg.dmWelcomeMessage]);

  useEffect(() => {
    const attachId = searchParams.get("attach");
    if (!attachId || !liveSlug) return;
    let cancelled = false;
    void Promise.all([
      getOpsOverview(liveSlug).catch(() => null),
      getDigitalOverview(liveSlug).catch(() => null),
      getMerchantMedia(liveSlug).catch(() => null),
      getMerchantEbooks(liveSlug).catch(() => null),
    ]).then(([ops, dig, med, ebk]) => {
      if (cancelled) return;
      const items = buildStorefrontItemsForPicker({
        slug: liveSlug,
        currency: cfg.currency,
        products: ops?.products ?? [],
        assets: dig?.assets ?? [],
        media: med?.media ?? [],
        ebooks: ebk?.ebooks ?? [],
        microapps: dig?.microapps ?? [],
      });
      const match = items.find((i) => i.id === attachId);
      if (match) {
        const nextPrice = match.isFree || match.priceCents <= 0 ? "0" : (match.priceCents / 100).toFixed(2);
        setPpvDollars(nextPrice);
        setUnlockNote(`${match.title} (${match.subtitle})`);
        setUnlockUrl(match.url);
        setReplyText((prev) =>
          prev.trim()
            ? prev
            : Number(nextPrice) > 0
              ? `Check out "${match.title}" — unlock below for instant access!`
              : `Here is "${match.title}" for you — enjoy!`,
        );
        toast({ kind: "info", title: `Attached "${match.title}" to chat composer` });
      }
      const next = new URLSearchParams(searchParams);
      next.delete("attach");
      setSearchParams(next, { replace: true });
    });
    return () => {
      cancelled = true;
    };
  }, [searchParams, setSearchParams, liveSlug, cfg.currency, toast]);

  useEffect(() => {
    if (!liveSlug) {
      setThreads([]);
      setMessages([]);
      setCompliance(null);
      setCampaigns([]);
      setCampaignsRecovered(false);
      setCannedMacros([...DEFAULT_CANNED_MACROS]);
      setPresenceSettings({ ...DEFAULT_PRESENCE_SETTINGS });
      return;
    }
    const loadedThreads = loadTenantDmThreads(liveSlug, "merchant");
    const loadedMsgs = loadTenantDmMessages(liveSlug, "merchant");
    const loadedCamps = loadOutreachCampaigns(liveSlug);
    const loadedMacros = loadCannedMacros(liveSlug);
    const loadedPresence = loadPresenceSettings(liveSlug);
    setThreads(loadedThreads);
    setMessages(loadedMsgs);
    setCampaigns(loadedCamps.data);
    setCampaignsRecovered(loadedCamps.recoveredFromCorruption);
    setCannedMacros(loadedMacros.data);
    setPresenceSettings(loadedPresence.data);
    void refreshInboxData(liveSlug);

    let cancelled = false;
    void hydrateOutreachFromServer(liveSlug).then((remote) => {
      if (cancelled || !remote.fromServer) return;
      setCampaigns(remote.campaigns);
      setCannedMacros(remote.macros);
      setPresenceSettings(remote.presence);
    });

    const unsubscribe = subscribeToTenantCreatorStorage(
      liveSlug,
      () => {
        setThreads(loadTenantDmThreads(liveSlug, "merchant"));
        setMessages(loadTenantDmMessages(liveSlug, "merchant"));
      },
      "merchant",
    );
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [liveSlug, refreshInboxData]);

  const threadSlaMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeThreadSla>>();
    const byThread = new Map<string, DirectMessageRecord[]>();
    for (const m of messages) {
      const list = byThread.get(m.threadId);
      if (list) list.push(m);
      else byThread.set(m.threadId, [m]);
    }
    for (const th of threads) {
      map.set(th.id, computeThreadSla(th, byThread.get(th.id) ?? []));
    }
    return map;
  }, [threads, messages]);

  const filteredThreads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return threads.filter((item) => {
      if (inboxFilter === "vip" && !item.isSubscriber) return false;
      if (inboxFilter === "waiting") {
        const sla = threadSlaMap.get(item.id);
        if (sla?.status === "replied") return false;
      }
      if (!q) return true;
      return (
        item.customerName.toLowerCase().includes(q) ||
        (item.customerHandle?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [threads, search, inboxFilter, threadSlaMap]);

  const activeThread = useMemo(
    () =>
      (decodedThreadId ? threads.find((item) => item.id === decodedThreadId) : null) ??
      threads[0] ??
      null,
    [threads, decodedThreadId],
  );
  const selectedThreadId = activeThread?.id ?? null;

  const activeMessages = useMemo(
    () => messages.filter((m) => m.threadId === selectedThreadId),
    [messages, selectedThreadId],
  );

  const activeThreadBlock = useMemo(() => {
    if (!activeThread || !compliance) return null;
    const now = Date.now();
    return (
      compliance.blocks.find(
        (b) =>
          b.targetKey === activeThread.id &&
          (!b.expiresAt || Date.parse(b.expiresAt) > now),
      ) ?? null
    );
  }, [activeThread, compliance]);

  const activeThreadCustomerBlocked = useMemo(() => {
    if (!activeThread || !compliance) return false;
    return compliance.customerSelfBlockedThreadIds.includes(activeThread.id);
  }, [activeThread, compliance]);

  const operatorDmLocked = Boolean(compliance?.policy?.operatorDmLocked);

  function handleSelectThread(threadId: string) {
    const nextThreads = threads.map((item) =>
      item.id === threadId ? { ...item, unreadCount: 0 } : item,
    );
    setThreads(nextThreads);
    if (liveSlug) saveTenantDmThreads(liveSlug, nextThreads, "merchant");
    navigate(ROUTES.consoleMessageThread(threadId));
  }

  function sanitizeAttachmentUrl(raw: string): string | null {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if ((trimmed.startsWith("/store/") || trimmed.startsWith("/v1/cms/")) && !trimmed.startsWith("//") && !trimmed.startsWith("/\\")) {
      return trimmed;
    }
    return sanitizeExternalUrl(trimmed);
  }

  async function handleSendReply(e: FormEvent) {
    e.preventDefault();
    if (!liveSlug || !selectedThreadId || !replyText.trim()) return;
    const cleanUrl = unlockUrl.trim() ? sanitizeAttachmentUrl(unlockUrl) : null;
    if (unlockUrl.trim() && !cleanUrl) {
      toast({ kind: "error", title: "Invalid unlockable URL" });
      return;
    }
    const priceCents = Math.max(0, Math.round((Number(ppvDollars) || 0) * 100));
    const dedupeKey = createOutreachDedupeKey([
      liveSlug,
      selectedThreadId,
      replyText.trim(),
      String(priceCents),
      cleanUrl ?? "",
    ]);
    if (!replyGuardRef.current.tryAcquire(dedupeKey)) {
      toast({ kind: "info", title: "Duplicate reply prevented — already sent just now" });
      return;
    }
    setBusy(true);
    try {
      const saved = await sendMerchantDmReply(liveSlug, {
        threadId: selectedThreadId,
        body: replyText.trim(),
        priceCents,
        unlockableUrl: cleanUrl ?? undefined,
        unlockableNote: unlockNote.trim() || undefined,
      });
      const msg: DirectMessageRecord = {
        id: saved.id,
        threadId: saved.threadId,
        senderRole: "merchant",
        senderName: saved.senderName || activeStore?.name || "Shop",
        body: saved.body,
        priceCents: saved.priceCents,
        unlockableUrl: saved.unlockableUrl,
        unlockableNote: saved.unlockableNote,
        createdAt: saved.createdAt,
      };
      const nextMessages = [...messages, msg];
      const nextThreads = threads.map((item) =>
        item.id === selectedThreadId ? { ...item, updatedAt: msg.createdAt } : item,
      );
      setMessages(nextMessages);
      setThreads(nextThreads);
      saveTenantDmMessages(liveSlug, nextMessages, "merchant");
      saveTenantDmThreads(liveSlug, nextThreads, "merchant");
      setReplyText("");
      setPpvDollars("0");
      setUnlockNote("");
      setUnlockUrl("");
      toast({ kind: "success", title: "Reply sent" });
    } catch (err) {
      replyGuardRef.current.release(dedupeKey);
      toast({
        kind: "error",
        title: "Reply blocked by compliance policy",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitCustomerReport(payload: {
    category: ReportCategory;
    summary: string;
    details: string;
    alsoBlockTarget: boolean;
  }) {
    if (!liveSlug || !activeThread) return;
    setBusy(true);
    try {
      const res = await submitMerchantCustomerReport(liveSlug, {
        category: payload.category,
        targetKind: "customer",
        targetId: activeThread.id,
        targetLabel: activeThread.customerName,
        summary: payload.summary.trim(),
        details: payload.details.trim(),
        alsoBlockTarget: payload.alsoBlockTarget,
      });
      setReportModalOpen(false);
      await refreshInboxData(liveSlug);
      toast({
        kind: "success",
        title: "Customer reported to GALX Trust & Safety",
        description: `Reference ${res.report.reportId}`,
      });
    } catch (err) {
      toast({
        kind: "error",
        title: "Could not submit report",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function saveStoreMessagingConfig(
    nextWelcome: string,
    nextBroadcasts: DirectMessageRecord[],
    successTitle: string,
  ) {
    if (!activeStore) return;
    const targetAppId = activeStore.app_id;
    setBusy(true);
    try {
      const nextCfg = {
        ...cfg,
        dmWelcomeMessage: nextWelcome.trim() || undefined,
        dmBroadcasts: nextBroadcasts,
      };
      const [, updatedApp] = await Promise.all([
        liveSlug
          ? updateMerchantCreatorConfig(liveSlug, {
              dmWelcomeMessage: nextWelcome.trim(),
              broadcasts: nextBroadcasts,
            })
          : Promise.resolve(),
        activeStore.published
          ? publishStorefront(targetAppId, {
              slug: activeStore.published.slug,
              visibility: activeStore.published.visibility,
              custom_domain: cfg.customDomain.trim() || undefined,
              config: nextCfg,
            })
          : saveStorefrontConfig(targetAppId, nextCfg),
      ]);
      if (activeAppIdRef.current !== targetAppId) return;
      upsertStore(updatedApp);
      toast({ kind: "success", title: successTitle });
    } catch (err) {
      if (activeAppIdRef.current !== targetAppId) return;
      toast({
        kind: "error",
        title: "Failed to save messaging settings",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      if (activeAppIdRef.current === targetAppId) setBusy(false);
    }
  }

  async function handleSendBroadcast(payload: {
    body: string;
    priceDollars: string;
    url: string;
  }) {
    if (!payload.body.trim()) return;
    const cleanUrl = payload.url.trim() ? sanitizeAttachmentUrl(payload.url) : null;
    if (payload.url.trim() && !cleanUrl) {
      toast({ kind: "error", title: "Invalid unlockable URL" });
      return;
    }
    const priceCents = Math.max(0, Math.round((Number(payload.priceDollars) || 0) * 100));
    const item: DirectMessageRecord = {
      id: `bcast_${Date.now().toString(36)}`,
      threadId: "broadcast",
      senderRole: "merchant",
      senderName: activeStore?.name || "Shop",
      body: payload.body.trim(),
      priceCents,
      unlockableUrl: cleanUrl ?? undefined,
      createdAt: new Date().toISOString(),
    };
    const nextBroadcasts = [item, ...(cfg.dmBroadcasts ?? [])];
    await saveStoreMessagingConfig(welcomeMsg, nextBroadcasts, "Broadcast published to shop DMs");
    setBroadcastOpen(false);
  }

  if (!activeStore) {
    return (
      <NoStoreState description="Select or create a store to manage direct messages and PPV broadcasts." />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("console.page.messages")}
        description={t("console.ext.messages.subtitle")}
        actions={
          <>
            <Link
              to={ROUTES.consoleCompliance}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-8"
            >
              <ShieldAlert className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              {t("console.nav.compliance")}
            </Link>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11 sm:min-h-8"
              onClick={() => setBroadcastOpen(true)}
            >
              <Megaphone className="h-3.5 w-3.5" aria-hidden="true" />
              Broadcast DM ({(cfg.dmBroadcasts ?? []).length})
            </Button>
            {activeStore.published?.slug && (
              <Link
                to={ROUTES.storeMessages(activeStore.published.slug)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-8"
              >
                Customer DM View
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
          </>
        }
      />

      <DraftStoreBanner store={activeStore} />

      {operatorDmLocked && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-xs"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
          <div>
            <div className="font-semibold text-foreground">
              Direct Messaging Locked by GALX Trust &amp; Safety
            </div>
            <p className="mt-0.5 text-muted-foreground">
              {compliance?.policy?.operatorLockReason ||
                "Replies and broadcasts are suspended pending operator compliance review."}
            </p>
          </div>
        </div>
      )}

      {inboxError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50/70 px-4 py-2.5 text-xs text-foreground dark:border-amber-800 dark:bg-amber-950/30"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
            {inboxError}
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => liveSlug && void refreshInboxData(liveSlug)}
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            {t("common.retry")}
          </Button>
        </div>
      )}

      {/* Primary Section Tabs: Inbox, Memberships, Outreach & Campaigns, Quick Replies & Presence */}
      <div
        role="tablist"
        aria-label={t("console.page.messages")}
        className="flex flex-nowrap gap-1.5 overflow-x-auto border-b border-border pb-2 sm:flex-wrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {(
          [
            { id: "inbox", label: `${t("console.ext.messages.inbox")} (${threads.length})`, Icon: MessageSquare },
            { id: "memberships", label: `${t("console.ext.creator.membershipTiers")} (${(cfg.subscriptionTiers ?? []).length})`, Icon: Crown },
            { id: "outreach", label: `${t("console.ext.messages.outreach")} (${campaigns.length})`, Icon: Sparkles },
            { id: "macros", label: t("console.ext.messages.macros"), Icon: Zap },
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
              className={`inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-8 sm:px-3 sm:py-1.5 ${
                selected
                  ? "bg-primary text-primary-foreground"
                  : "border border-border bg-card text-foreground hover:bg-muted/60"
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {label}
            </button>
          );
        })}
      </div>

      {activeTab === "memberships" && (
        <MessagesTiersPanel
          activeStore={activeStore}
          storeKey={liveSlug || activeStore.app_id}
          cfg={cfg}
          planTier={principal?.plan_tier ?? "free"}
          upsertStore={upsertStore}
        />
      )}

      {activeTab === "outreach" && (
        <MessagesOutreachPanel
          storeName={activeStore.name}
          threads={threads}
          campaigns={campaigns}
          recoveredNotice={campaignsRecovered}
          operatorDmLocked={operatorDmLocked}
          busy={busy}
          onCampaignsChange={(next) => {
            setCampaigns(next);
            if (liveSlug) saveOutreachCampaigns(liveSlug, next);
          }}
          onPublishCampaignBroadcast={async ({ body }) => {
            await handleSendBroadcast({ body, priceDollars: "0", url: "" });
          }}
        />
      )}

      {activeTab === "macros" && (
        <MessagesMacrosPanel
          storeName={activeStore.name}
          welcomeMsg={welcomeMsg}
          busy={busy}
          macros={cannedMacros}
          presence={presenceSettings}
          onWelcomeMsgChange={setWelcomeMsg}
          onSaveWelcome={() =>
            void saveStoreMessagingConfig(
              welcomeMsg,
              cfg.dmBroadcasts ?? [],
              "DM welcome message saved",
            )
          }
          onMacrosChange={(next) => {
            setCannedMacros(next);
            if (liveSlug) saveCannedMacros(liveSlug, next);
          }}
          onPresenceChange={(next) => {
            setPresenceSettings(next);
            if (liveSlug) savePresenceSettings(liveSlug, next);
          }}
        />
      )}

      {activeTab === "inbox" && (
      <div className="grid gap-4 lg:grid-cols-12">
        <MessagesInboxList
          storeName={activeStore.name}
          threads={filteredThreads}
          selectedThreadId={selectedThreadId}
          search={search}
          inboxFilter={inboxFilter}
          mobileThreadOpen={mobileThreadOpen}
          compliance={compliance}
          threadSlaMap={threadSlaMap}
          onSearchChange={setSearch}
          onInboxFilterChange={setInboxFilter}
          onSelectThread={handleSelectThread}
        />

        <div className={`min-w-0 lg:col-span-8 ${!mobileThreadOpen ? "hidden lg:block" : ""}`}>
          <MessagesThreadPane
            liveSlug={liveSlug}
            storeName={activeStore.name}
            activeThread={activeThread}
            activeMessages={activeMessages}
            activeThreadBlock={activeThreadBlock}
            activeThreadCustomerBlocked={activeThreadCustomerBlocked}
            operatorDmLocked={operatorDmLocked}
            currency={cfg.currency}
            busy={busy}
            replyText={replyText}
            ppvDollars={ppvDollars}
            unlockNote={unlockNote}
            unlockUrl={unlockUrl}
            cannedMacros={cannedMacros}
            threadSla={selectedThreadId ? (threadSlaMap.get(selectedThreadId) ?? null) : null}
            onReplyTextChange={setReplyText}
            onPpvDollarsChange={setPpvDollars}
            onUnlockNoteChange={setUnlockNote}
            onUnlockUrlChange={setUnlockUrl}
            onSendReply={handleSendReply}
            onMobileBack={() => navigate(ROUTES.consoleMessages)}
            onRequestMute={() => setConfirmBlockAction("mute24h")}
            onRequestBlock={() => setConfirmBlockAction("block")}
            onRequestUnblock={() => setConfirmBlockAction("unblock")}
            onOpenReportModal={() => setReportModalOpen(true)}
          />
        </div>
      </div>
      )}

      <ReportCustomerModal
        open={reportModalOpen}
        onClose={() => setReportModalOpen(false)}
        customerName={activeThread?.customerName ?? ""}
        busy={busy}
        onSubmit={handleSubmitCustomerReport}
      />

      <BroadcastDmModal
        open={broadcastOpen}
        onClose={() => setBroadcastOpen(false)}
        slug={liveSlug}
        currency={cfg.currency}
        busy={busy}
        broadcasts={cfg.dmBroadcasts ?? []}
        onPublish={handleSendBroadcast}
        onDelete={(id) =>
          saveStoreMessagingConfig(
            welcomeMsg,
            (cfg.dmBroadcasts ?? []).filter((x) => x.id !== id),
            "Broadcast removed",
          )
        }
      />

      <ConfirmDialog
        open={Boolean(confirmBlockAction)}
        onClose={() => setConfirmBlockAction(null)}
        tone={confirmBlockAction === "unblock" ? "primary" : "destructive"}
        title={
          confirmBlockAction === "mute24h"
            ? `Mute ${activeThread?.customerName ?? "customer"} for 24h?`
            : confirmBlockAction === "block"
              ? `Block direct messages from ${activeThread?.customerName ?? "customer"}?`
              : `Unblock ${activeThread?.customerName ?? "customer"}?`
        }
        description={
          confirmBlockAction === "unblock"
            ? "This lifts your merchant block so the customer can message your storefront again."
            : "This stops direct message delivery from this participant to your storefront inbox."
        }
        confirmLabel={
          confirmBlockAction === "mute24h"
            ? "Mute 24h"
            : confirmBlockAction === "block"
              ? "Block Customer"
              : "Unblock"
        }
        loading={busy}
        onConfirm={async () => {
          if (!liveSlug || !activeThread) return;
          const act = confirmBlockAction;
          setConfirmBlockAction(null);
          setBusy(true);
          try {
            if (act === "unblock" && activeThreadBlock) {
              await deleteMerchantBlock(liveSlug, activeThreadBlock.blockId);
              toast({ kind: "success", title: "Block lifted" });
            } else {
              const durationMinutes = act === "mute24h" ? 24 * 60 : undefined;
              await createMerchantBlock(liveSlug, {
                targetKey: activeThread.id,
                targetLabel: activeThread.customerName,
                reason: durationMinutes
                  ? "Merchant applied 24h messaging cooldown"
                  : "Blocked by storefront merchant from DM inbox",
                durationMinutes,
              });
              toast({
                kind: "success",
                title: durationMinutes ? "Customer muted (24h)" : "Customer blocked",
              });
            }
            await refreshInboxData(liveSlug);
          } catch (err) {
            toast({
              kind: "error",
              title: "Action failed",
              description: err instanceof Error ? err.message : "Error",
            });
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
}
