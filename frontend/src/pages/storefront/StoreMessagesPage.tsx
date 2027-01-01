// [LAYER: UI]
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ArrowLeft, Ban, ChevronRight, Flag, ShieldCheck, ShoppingBag,
} from "lucide-react";
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  acknowledgeConductPolicy, getCreatorMessages, getPublicComplianceState,
  sendCreatorCustomerDm, setCustomerSelfBlock, type PublicDirectMessageView,
} from "@/api/compliance";
import { ApiError } from "@/api/http";
import { getCustomerMe } from "@/api/storefront";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { LoadingState } from "@/components/ui/StateViews";
import { StoreDmSafetyBanners } from "@/components/ui/StoreDmSafetyBanners";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useStorefront } from "@/layouts/StorefrontLayout";
import { resolveCdnImageUrl } from "@/lib/cdn";
import {
  getOrCreateTenantGuestThreadId, loadTenantDmMessages, loadTenantDmThreads,
  loadTenantEntitlement, recordTenantTransaction, saveTenantDmMessages,
  saveTenantDmThreads, saveTenantEntitlement, subscribeToTenantCreatorStorage,
  type TenantViewerEntitlement,
} from "@/lib/creator-commerce";
import { slugify } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import { loadStorefrontToken, saveStorefrontToken } from "@/lib/storage";
import type {
  DirectMessageRecord, DirectMessageThread, DmSafetyPolicy, ViewerSafetySnapshot,
} from "@/types/galx";
import {
  StoreCreatorUnlockModal,
  type StoreCreatorCheckoutTarget,
} from "./StoreCreatorUnlockModal";
import { StoreMembershipsSection } from "./StoreMembershipsSection";
import { StoreMessagesBroadcasts, type DmViewRecord } from "./StoreMessagesBroadcasts";
import { StoreMessagesThread } from "./StoreMessagesThread";

const POLL_INTERVAL_MS = 12_000;

function dmNameStorageKey(slug: string, viewerScope: string): string {
  const clean = slugify(slug);
  return clean ? `galx:creator:${clean}:${viewerScope}:dm-name` : "";
}

function deriveCustomerDmScope(slug: string): string {
  const tok = loadStorefrontToken(slug).trim();
  if (!tok) return "guest";
  let h = 2166136261;
  for (let i = 0; i < tok.length; i += 1) {
    h ^= tok.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `v_${(h >>> 0).toString(36)}`;
}

function loadSavedSenderName(slug: string, viewerScope: string, fallback: string): string {
  const key = dmNameStorageKey(slug, viewerScope);
  if (!key || typeof window === "undefined" || !window.sessionStorage) return fallback;
  try {
    return window.sessionStorage.getItem(key)?.trim() || fallback;
  } catch {
    return fallback;
  }
}

function toViewRecord(m: PublicDirectMessageView): DmViewRecord {
  return {
    id: m.id, threadId: m.threadId, senderRole: m.senderRole, senderName: m.senderName,
    body: m.body ?? "", priceCents: m.priceCents, unlockableUrl: m.unlockableUrl ?? undefined,
    unlockableNote: m.unlockableNote ?? undefined, createdAt: m.createdAt, unlocked: m.unlocked,
  };
}

export function StoreMessagesPage() {
  const {
    slug,
    store,
    branding,
    compliancePolicy: ctxPolicy,
    complianceState,
    refreshCompliance,
    openReportModal,
  } = useStorefront();
  const { toast } = useToast();
  const { t, formatNumber } = useI18n();
  const guestLabel = t("store.ext.msg.guest");
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();

  const [authState, setAuthState] = useState<"checking" | "authenticated" | "unauthenticated">(() =>
    loadStorefrontToken(slug) ? "checking" : "unauthenticated",
  );
  const authRedirectUrl = useMemo(
    () =>
      `${ROUTES.storeAccount(slug)}?returnTo=${encodeURIComponent(
        `${location.pathname}${location.search}`,
      )}`,
    [slug, location.pathname, location.search],
  );

  const dmViewerScope = useMemo(
    () => deriveCustomerDmScope(slug),
    [slug, authState],
  );
  const localThreadId = useMemo(() => getOrCreateTenantGuestThreadId(slug), [slug]);
  const [serverThreadId, setServerThreadId] = useState<string | null>(null);
  const [customerName, setCustomerName] = useState(() =>
    loadSavedSenderName(slug, deriveCustomerDmScope(slug), guestLabel),
  );
  const [messageBody, setMessageBody] = useState(() => {
    const order = searchParams.get("order")?.trim();
    const product = searchParams.get("product")?.trim();
    if (order) return t("store.ext.msg.orderQuestion", { ref: order });
    if (product) return t("store.ext.msg.orderQuestion", { ref: product });
    return "";
  });
  const [messages, setMessages] = useState<DmViewRecord[]>(() => loadTenantDmMessages(slug, deriveCustomerDmScope(slug)));
  const [serverBroadcasts, setServerBroadcasts] = useState<DmViewRecord[] | null>(null);
  const [serverWelcome, setServerWelcome] = useState<string | null>(null);
  const [serverAllowTips, setServerAllowTips] = useState<boolean | undefined>(undefined);
  const [entitlement, setEntitlement] = useState<TenantViewerEntitlement>(() => loadTenantEntitlement(slug));
  const [policy, setPolicy] = useState<DmSafetyPolicy | null>(ctxPolicy);
  const [viewerSafety, setViewerSafety] = useState<ViewerSafetySnapshot | null>(complianceState?.viewer ?? null);
  const [conductChecked, setConductChecked] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [checkoutTarget, setCheckoutTarget] = useState<StoreCreatorCheckoutTarget | null>(null);
  const [membershipNonce, setMembershipNonce] = useState(0);
  const [mobilePane, setMobilePane] = useState<"chat" | "updates">("chat");

  const complianceStateRef = useRef(complianceState);
  complianceStateRef.current = complianceState;
  const pollInFlightRef = useRef(false);

  const handleCustomerNameChange = useCallback(
    (nextName: string) => {
      setCustomerName(nextName);
      const key = dmNameStorageKey(slug, dmViewerScope);
      if (key && typeof window !== "undefined" && window.sessionStorage) {
        try {
          window.sessionStorage.setItem(key, nextName);
        } catch {
          // ignore storage quota errors
        }
      }
    },
    [slug, dmViewerScope],
  );

  const loadFromBackend = useCallback(
    async (opts?: { silent?: boolean; signal?: AbortSignal }) => {
      if (!opts?.silent) setRefreshing(true);
      try {
        const existingCompliance = complianceStateRef.current;
        const [msgRes, compRes] = await Promise.all([
          getCreatorMessages(slug, opts?.signal),
          existingCompliance && opts?.silent
            ? Promise.resolve(existingCompliance)
            : getPublicComplianceState(slug),
        ]);
        if (opts?.signal?.aborted) return;
        if (msgRes.viewerThreadId) setServerThreadId(msgRes.viewerThreadId);
        if (msgRes.dmWelcomeMessage !== undefined) {
          setServerWelcome(msgRes.dmWelcomeMessage ?? null);
        }
        if (msgRes.dmAllowTips !== undefined) {
          setServerAllowTips(msgRes.dmAllowTips);
        }
        const mappedBroadcasts = msgRes.broadcasts.map(toViewRecord);
        const mappedMsgs = msgRes.messages.map(toViewRecord);
        setServerBroadcasts(mappedBroadcasts);

        // Reconcile server-authoritative message state & unlock IDs
        const unlockedFromServer = [...mappedBroadcasts, ...mappedMsgs]
          .filter((m) => m.unlocked && m.priceCents > 0)
          .map((m) => m.id);
        if (unlockedFromServer.length > 0) {
          setEntitlement((prev) => {
            const mergedIds = Array.from(
              new Set([...prev.unlockedMessageIds, ...unlockedFromServer]),
            );
            if (mergedIds.length === prev.unlockedMessageIds.length) return prev;
            const updated = { ...prev, unlockedMessageIds: mergedIds };
            saveTenantEntitlement(slug, updated);
            return updated;
          });
        }

        setMessages((prev) => {
          const seen = new Set(mappedMsgs.map((m) => m.id));
          const merged = [
            ...mappedMsgs,
            ...prev.filter((m) => m.threadId === localThreadId && !seen.has(m.id)),
          ];
          return merged.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        });

        setPolicy(compRes.policy);
        setViewerSafety(msgRes.compliance ?? compRes.viewer);
        setLastSyncedAt(new Date());
      } catch {
        // Keep cached UI if offline
      } finally {
        if (!opts?.silent) setRefreshing(false);
      }
    },
    [slug, localThreadId],
  );

  useEffect(() => {
    const scope = deriveCustomerDmScope(slug);
    setServerThreadId(null);
    setServerBroadcasts(null);
    setServerWelcome(null);
    setServerAllowTips(undefined);
    setInlineError(null);
    setConductChecked(false);
    setCustomerName(loadSavedSenderName(slug, scope, guestLabel));
    setMessages(loadTenantDmMessages(slug, scope));
    setEntitlement(loadTenantEntitlement(slug));

    const token = loadStorefrontToken(slug);
    if (!token) {
      setAuthState("unauthenticated");
      navigate(authRedirectUrl, { replace: true });
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    setAuthState("checking");
    void getCustomerMe(slug, controller.signal)
      .then((user) => {
        if (cancelled) return;
        setAuthState("authenticated");
        const displayName = (user.display_name || user.name || user.email || "").trim();
        if (displayName) {
          setCustomerName(displayName);
          const nameKey = dmNameStorageKey(slug, scope);
          if (nameKey && typeof window !== "undefined" && window.sessionStorage) {
            try {
              window.sessionStorage.setItem(nameKey, displayName);
            } catch {
              // ignore quota errors
            }
          }
        }
        void loadFromBackend();
      })
      .catch((err) => {
        if (cancelled || (err instanceof DOMException && err.name === "AbortError")) return;
        if (err instanceof ApiError && err.status === 401) {
          saveStorefrontToken(slug, "");
          setAuthState("unauthenticated");
          navigate(authRedirectUrl, { replace: true });
        }
      });

    const unsub = subscribeToTenantCreatorStorage(
      slug,
      () => {
        setMessages(loadTenantDmMessages(slug, scope));
        setEntitlement(loadTenantEntitlement(slug));
      },
      scope,
    );
    return () => {
      cancelled = true;
      controller.abort();
      unsub();
    };
  }, [slug, authRedirectUrl, navigate, loadFromBackend, handleCustomerNameChange]);

  useEffect(() => {
    if (authState !== "authenticated") return;
    const pollAbortRef: { current: AbortController | null } = { current: null };
    const timer = window.setInterval(() => {
      if (pollInFlightRef.current) return;
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        pollInFlightRef.current = true;
        pollAbortRef.current?.abort();
        const ctrl = new AbortController();
        pollAbortRef.current = ctrl;
        void loadFromBackend({ silent: true, signal: ctrl.signal }).finally(() => {
          pollInFlightRef.current = false;
        });
      }
    }, POLL_INTERVAL_MS);
    return () => {
      pollAbortRef.current?.abort();
      window.clearInterval(timer);
    };
  }, [authState, loadFromBackend]);

  useEffect(() => {
    if (ctxPolicy) setPolicy(ctxPolicy);
    if (complianceState?.viewer) setViewerSafety(complianceState.viewer);
  }, [ctxPolicy, complianceState]);

  const activeThreadId = serverThreadId || localThreadId;

  const broadcasts = useMemo<DmViewRecord[]>(
    () => serverBroadcasts ?? branding.dmBroadcasts ?? [],
    [serverBroadcasts, branding.dmBroadcasts],
  );

  const threadMessages = useMemo(
    () =>
      messages.filter(
        (m) => m.threadId === activeThreadId || m.threadId === localThreadId,
      ),
    [messages, activeThreadId, localThreadId],
  );

  const blockedByCustomer = Boolean(viewerSafety?.blockedByCustomer);
  const blockedByMerchantOrOperator = Boolean(viewerSafety?.blockedByMerchantOrOperator);
  const operatorDmLocked = Boolean(
    viewerSafety?.operatorDmLocked || policy?.operatorDmLocked,
  );
  const dmDisabled = policy?.dmAccessMode === "disabled";
  const requiresConductGate = Boolean(
    (policy?.requireConductAck ?? true) && !viewerSafety?.conductAcknowledged,
  );
  const composerBlocked =
    blockedByCustomer || blockedByMerchantOrOperator || operatorDmLocked || dmDisabled;

  async function handleAcceptConduct() {
    if (!conductChecked) return;
    setBusy(true);
    setInlineError(null);
    try {
      await acknowledgeConductPolicy(slug);
      await Promise.all([loadFromBackend(), refreshCompliance()]);
      toast({ kind: "success", title: t("common.done") });
    } catch (err) {
      const msg = err instanceof Error ? err.message : t("common.errorTitle");
      setInlineError(msg);
      toast({ kind: "error", title: t("common.errorTitle"), description: msg });
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleSelfBlock() {
    const nextBlocked = !blockedByCustomer;
    setBusy(true);
    setInlineError(null);
    try {
      await setCustomerSelfBlock(
        slug,
        nextBlocked,
        nextBlocked ? t("store.messages.blockStore") : undefined,
      );
      await Promise.all([loadFromBackend(), refreshCompliance()]);
      toast({
        kind: nextBlocked ? "info" : "success",
        title: nextBlocked ? t("store.messages.blockStore") : t("store.messages.unblockStore"),
        description: nextBlocked ? t("store.ext.msg.blockedHint") : t("store.messages.subtitle"),
      });
    } catch (err) {
      toast({
        kind: "error",
        title: t("common.errorTitle"),
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setBusy(false);
    }
  }

  function handleUnlockedMessage(unlockedView: PublicDirectMessageView) {
    const record = toViewRecord(unlockedView);
    const nextEntitlement: TenantViewerEntitlement = {
      ...entitlement,
      unlockedMessageIds: Array.from(new Set([...entitlement.unlockedMessageIds, record.id])),
    };
    setEntitlement(nextEntitlement);
    saveTenantEntitlement(slug, nextEntitlement);
    recordTenantTransaction(slug, {
      kind: "ppv_dm",
      label: `PPV DM Unlock (${branding.storeName || slug})`,
      amountCents: record.priceCents,
      currency: branding.currency || "USD",
    });
    setServerBroadcasts((prev) =>
      prev ? prev.map((b) => (b.id === record.id ? record : b)) : prev,
    );
    setMessages((prev) => {
      const exists = prev.some((m) => m.id === record.id);
      const next = exists ? prev.map((m) => (m.id === record.id ? record : m)) : prev;
      saveTenantDmMessages(slug, next, dmViewerScope);
      return next;
    });
    void loadFromBackend({ silent: true });
  }

  async function handleSend(e: FormEvent) {
    e.preventDefault();
    if (!messageBody.trim() || composerBlocked || requiresConductGate) return;
    const now = new Date().toISOString();
    const sender = customerName.trim() || guestLabel;
    const bodyText = messageBody.trim();

    setBusy(true);
    setInlineError(null);
    try {
      const saved = await sendCreatorCustomerDm(slug, {
        customerName: sender,
        body: bodyText,
        conductAcknowledged: true,
      });

      const msg: DirectMessageRecord = {
        id: saved.id, threadId: saved.threadId, senderRole: "customer", senderName: saved.senderName,
        body: saved.body, priceCents: 0, createdAt: saved.createdAt || now,
      };

      setMessages((prev) => {
        const nextMessages = [...prev, { ...msg, unlocked: true }];
        saveTenantDmMessages(slug, nextMessages, dmViewerScope);
        return nextMessages;
      });

      const existingThreads = loadTenantDmThreads(slug, dmViewerScope);
      const hasThread = existingThreads.some((th) => th.id === saved.threadId);
      const nextThreads: DirectMessageThread[] = hasThread
        ? existingThreads.map((th) =>
            th.id === saved.threadId
              ? { ...th, customerName: sender, isSubscriber: Boolean(entitlement.activeTierId), unreadCount: th.unreadCount + 1, updatedAt: msg.createdAt }
              : th,
          )
        : [{ id: saved.threadId, customerName: sender, isSubscriber: Boolean(entitlement.activeTierId), unreadCount: 1, updatedAt: msg.createdAt }, ...existingThreads];
      saveTenantDmThreads(slug, nextThreads, dmViewerScope);

      setMessageBody("");
      toast({ kind: "success", title: t("store.ext.msg.sent") });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : t("common.errorTitle");
      setInlineError(errMsg);
      await loadFromBackend({ silent: true });
      toast({ kind: "error", title: t("common.errorTitle"), description: errMsg });
    } finally {
      setBusy(false);
    }
  }

  const welcomeBanner = serverWelcome ?? branding.dmWelcomeMessage;
  const allowTips = serverAllowTips ?? branding.dmAllowTips !== false;
  const storeLabel = branding.storeName || slug;
  const storeAvatarUrl = branding.bio?.avatarUrl || branding.logoUrl;
  const storeBio =
    branding.bio?.bio?.trim() ||
    branding.tagline?.trim() ||
    store?.description?.trim() ||
    t("store.messages.subtitle");
  const storeInitials = storeLabel
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("") || "S";
  const hasBlockingSafetyAlert =
    blockedByCustomer ||
    blockedByMerchantOrOperator ||
    operatorDmLocked ||
    Boolean(dmDisabled);

  if (authState === "unauthenticated" || !loadStorefrontToken(slug)) {
    return <Navigate to={authRedirectUrl} replace />;
  }
  if (authState === "checking") {
    return (
      <div className="flex h-full min-h-0 w-full items-center justify-center p-6">
        <LoadingState label={t("common.loading")} />
      </div>
    );
  }

  const safetyBannersNode = (
    <StoreDmSafetyBanners
      slug={slug}
      storeName={storeLabel}
      policy={policy}
      viewerSafety={viewerSafety}
      blockedByCustomer={blockedByCustomer}
      blockedByMerchantOrOperator={blockedByMerchantOrOperator}
      operatorDmLocked={operatorDmLocked}
      dmDisabled={Boolean(dmDisabled)}
      busy={busy}
      onUnblock={() => void handleToggleSelfBlock()}
    />
  );

  const broadcastsBlock = !blockedByCustomer && (
    <StoreMessagesBroadcasts
      storeName={storeLabel}
      currency={branding.currency || "USD"}
      welcomeBanner={welcomeBanner}
      broadcasts={broadcasts}
      entitlement={entitlement}
      hasThreadMessages={threadMessages.length > 0}
      onUnlockBroadcast={(b) =>
        setCheckoutTarget({
          kind: "ppv_dm",
          message: { id: b.id, priceCents: b.priceCents, senderName: b.senderName, isBroadcast: true },
        })
      }
      onReport={openReportModal}
    />
  );

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-background">
      {/* Compact Messenger/IG top bar with breadcrumb to go back */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-3 py-2 sm:px-5">
        <nav aria-label={t("store.nav.breadcrumbAria")} className="flex min-w-0 items-center gap-1.5 text-xs">
          <Link
            to={ROUTES.storeRoot(slug)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border bg-background px-3 font-medium text-foreground hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="max-w-[120px] truncate sm:max-w-[220px]">{storeLabel}</span>
          </Link>
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span aria-current="page" className="truncate font-semibold text-foreground">
            {t("store.nav.messages")}
          </span>
        </nav>

        <div className="flex items-center gap-1.5">
          <Link
            to={ROUTES.storePage(slug, "conduct")}
            aria-label={t("store.footer.conductSafety")}
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
            <span className="hidden sm:inline">{t("store.footer.conductSafety")}</span>
          </Link>
          <Button
            type="button"
            size="sm"
            variant={blockedByCustomer ? "primary" : "outline"}
            loading={busy}
            aria-label={blockedByCustomer ? t("store.messages.unblockStore") : t("store.messages.blockStore")}
            className="min-h-11 min-w-11 px-2.5"
            onClick={() => void handleToggleSelfBlock()}
          >
            <Ban className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">{blockedByCustomer ? t("store.messages.unblockStore") : t("store.messages.blockStore")}</span>
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-label={t("store.messages.reportDm")}
            className="min-h-11 min-w-11 px-2.5"
            onClick={() =>
              openReportModal({
                targetKind: "direct_message",
                defaultCategory: "direct_message_abuse",
                targetId: activeThreadId,
                targetLabel: t("store.messages.title", { storeName: storeLabel }),
              })
            }
          >
            <Flag className="h-4 w-4 text-destructive" aria-hidden="true" />
            <span className="hidden sm:inline">{t("store.messages.reportDm")}</span>
          </Button>
        </div>
      </header>

      {/* Full-width split Messenger/IG DM workspace */}
      <div className="flex min-h-0 flex-1 w-full overflow-hidden">
        {/* Left conversation & shop updates rail (desktop) */}
        <aside
          aria-label={t("store.messages.title", { storeName: storeLabel })}
          className="hidden lg:flex lg:w-80 xl:w-96 shrink-0 flex-col overflow-y-auto border-r border-border bg-card/40 p-4 space-y-4"
        >
          <div className="rounded-xl border border-border bg-card p-4 space-y-3">
            <div className="flex items-start gap-3.5">
              <div className="relative shrink-0">
                {storeAvatarUrl ? (
                  <img
                    src={resolveCdnImageUrl(storeAvatarUrl)}
                    alt={storeLabel}
                    className="h-14 w-14 rounded-full border border-border object-cover shadow-sm"
                  />
                ) : (
                  <div className="flex h-14 w-14 items-center justify-center rounded-full border border-primary/25 bg-primary/10 text-base font-bold text-primary shadow-sm">
                    {storeInitials}
                  </div>
                )}
                <span
                  aria-label={t("common.active")}
                  title={t("common.active")}
                  className="absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full border-2 border-card bg-emerald-500"
                />
              </div>

              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-sm font-bold text-foreground">{storeLabel}</p>
                  <Badge tone="success" className="shrink-0">
                    {t("common.active")}
                  </Badge>
                </div>
                <p className="truncate text-xs text-muted-foreground">@{slug}</p>
                <p className="pt-1 text-xs leading-relaxed text-muted-foreground line-clamp-3">
                  {storeBio}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-border/70 pt-2.5 text-[11px] text-muted-foreground">
              <span>
                {threadMessages.length > 0
                  ? t("store.ext.msg.threadCount", { count: formatNumber(threadMessages.length) })
                  : t("store.ext.msg.noMessages")}
              </span>
              <Link
                to={ROUTES.storeBio(slug)}
                className="font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
              >
                {t("store.nav.bio")}
              </Link>
            </div>
          </div>

          {safetyBannersNode}

          <StoreMembershipsSection
            slug={slug} fallbackTiers={branding.subscriptionTiers} entitlement={entitlement}
            refreshNonce={membershipNonce} onEntitlementSync={setEntitlement}
            onSubscribe={(tier, initialMonths) => setCheckoutTarget({ kind: "subscribe", tier, initialMonths })}
          />

          {broadcastsBlock}

          <div className="rounded-xl border border-border bg-card p-3 space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              {t("store.bio.quickLinks")}
            </p>
            <div className="grid grid-cols-1 gap-2">
              <Link
                to={ROUTES.storeRoot(slug)}
                className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-foreground hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ShoppingBag className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                {t("store.nav.home")}
              </Link>
            </div>
          </div>
        </aside>

        {/* Center/Right full-height chat pane */}
        <section
          aria-label={t("store.nav.messages")}
          className="flex min-w-0 flex-1 flex-col overflow-hidden bg-background"
        >
          {(hasBlockingSafetyAlert || Boolean(welcomeBanner || broadcasts.length > 0)) && (
            <div className="shrink-0 space-y-2 border-b border-border/70 bg-card/60 px-3 py-2 lg:hidden">
              {hasBlockingSafetyAlert && safetyBannersNode}
              {!blockedByCustomer && (welcomeBanner || broadcasts.length > 0) && (
                <div role="tablist" aria-label={t("store.nav.messages")} className="flex gap-2 overflow-x-auto">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mobilePane === "chat"}
                    onClick={() => setMobilePane("chat")}
                    className={`inline-flex min-h-11 shrink-0 cursor-pointer items-center rounded-full border px-4 text-xs font-semibold ${
                      mobilePane === "chat" ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-muted-foreground"
                    }`}
                  >
                    {t("store.nav.messages")} ({formatNumber(threadMessages.length)})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={mobilePane === "updates"}
                    onClick={() => setMobilePane("updates")}
                    className={`inline-flex min-h-11 shrink-0 cursor-pointer items-center rounded-full border px-4 text-xs font-semibold ${
                      mobilePane === "updates" ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-muted-foreground"
                    }`}
                  >
                    {t("store.ext.msg.fromShop")} ({formatNumber(broadcasts.length)})
                  </button>
                </div>
              )}
            </div>
          )}

          {mobilePane === "updates" && !blockedByCustomer && (
            <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4 lg:hidden space-y-4">
              <StoreMembershipsSection
                slug={slug}
                fallbackTiers={branding.subscriptionTiers}
                entitlement={entitlement}
                refreshNonce={membershipNonce}
                onEntitlementSync={setEntitlement}
                onSubscribe={(tier, initialMonths) =>
                  setCheckoutTarget({ kind: "subscribe", tier, initialMonths })
                }
              />
              {broadcastsBlock}
            </div>
          )}

          <div
            className={`min-h-0 flex-1 flex-col overflow-hidden p-2.5 sm:p-4 ${
              mobilePane === "updates" ? "hidden lg:flex" : "flex"
            }`}
          >
            <StoreMessagesThread
              slug={slug}
              storeName={storeLabel}
              logoUrl={storeAvatarUrl}
              currency={branding.currency || "USD"}
              customerName={customerName}
              onCustomerNameChange={handleCustomerNameChange}
              messageBody={messageBody}
              onMessageBodyChange={setMessageBody}
              threadMessages={threadMessages}
              entitlement={entitlement}
              policy={policy}
              allowTips={allowTips}
              blockedByCustomer={blockedByCustomer}
              composerBlocked={composerBlocked}
              requiresConductGate={requiresConductGate}
              conductChecked={conductChecked}
              onConductCheckedChange={setConductChecked}
              onAcceptConduct={() => void handleAcceptConduct()}
              inlineError={inlineError}
              busy={busy}
              refreshing={refreshing}
              lastSyncedAt={lastSyncedAt}
              onRefresh={() => void loadFromBackend()}
              onSend={(e) => void handleSend(e)}
              onUnlockMessage={(m) =>
                setCheckoutTarget({
                  kind: "ppv_dm",
                  message: {
                    id: m.id,
                    priceCents: m.priceCents,
                    senderName: m.senderName,
                    isBroadcast: false,
                  },
                })
              }
              onOpenTipModal={(presetCents) => setCheckoutTarget({ kind: "tip", presetCents })}
              onReport={openReportModal}
              yourNamePlaceholder={t("store.messages.yourName")}
              composerPlaceholder={t("store.messages.placeholder")}
              sendLabel={t("common.send")}
            />
          </div>
        </section>
      </div>

      <StoreCreatorUnlockModal
        open={Boolean(checkoutTarget)}
        onClose={() => setCheckoutTarget(null)}
        slug={slug}
        storeName={storeLabel}
        currency={branding.currency || "USD"}
        target={checkoutTarget}
        onUnlockedMessage={handleUnlockedMessage}
        onSubscribed={() => {
          setMembershipNonce((n) => n + 1);
          void loadFromBackend({ silent: true });
        }}
        onTipped={(cents) => {
          const nextEntitlement: TenantViewerEntitlement = {
            ...entitlement,
            tipTotalCents: entitlement.tipTotalCents + cents,
          };
          setEntitlement(nextEntitlement);
          saveTenantEntitlement(slug, nextEntitlement);
          recordTenantTransaction(slug, {
            kind: "tip",
            label: `DM Tip to ${storeLabel}`,
            amountCents: cents,
            currency: branding.currency || "USD",
          });
        }}
      />
    </div>
  );
}
