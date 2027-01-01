// [LAYER: UI]
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Navigation,
  Phone,
  RefreshCw,
  WifiOff,
} from "lucide-react";
import { useParams, useSearchParams } from "react-router-dom";
import {
  getDriverDeliveryRoute,
  updateDeliveryRouteStopStatus,
  type DeliveryRouteDriverView,
  type DeliveryRouteStop,
} from "@/api/local-commerce";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { LanguageSwitcher } from "@/components/ui/LanguageSwitcher";
import { ErrorState, LoadingState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { computeStopPerishableAlert } from "@/lib/delivery-route-helpers";
import { buildSafeTelHref, loadLocalPickupConfig } from "@/lib/local-commerce-ops";
import { sanitizeExternalUrl } from "@/lib/socials";
import { StoreDriverActiveStopCard } from "./StoreDriverActiveStopCard";

function readHashToken(): string {
  if (typeof window === "undefined") return "";
  const hash = window.location.hash.replace(/^#/, "");
  if (!hash) return "";
  const params = new URLSearchParams(hash);
  return params.get("token")?.trim() || params.get("driver_token")?.trim() || "";
}

export function StoreDriverRoutePage() {
  const { tenantSlug = "", routeId = "" } = useParams<{ tenantSlug: string; routeId: string }>();
  const [searchParams] = useSearchParams();
  const { toast } = useToast();
  const { t, formatDate, formatNumber } = useI18n();

  const [driverToken] = useState<string>(() => {
    const hashTok = readHashToken();
    const queryTok =
      searchParams.get("token")?.trim() || searchParams.get("driver_token")?.trim() || "";
    const storageKey = `galx_driver_tok:${tenantSlug}:${routeId}`;
    const stored =
      typeof window !== "undefined" ? window.sessionStorage.getItem(storageKey)?.trim() || "" : "";
    const resolved = hashTok || queryTok || stored;
    if (typeof window !== "undefined" && resolved) {
      window.sessionStorage.setItem(storageKey, resolved);
      if (hashTok || queryTok) {
        window.history.replaceState(null, "", window.location.pathname);
      }
    }
    return resolved;
  });

  const [route, setRoute] = useState<DeliveryRouteDriverView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [focusedStopId, setFocusedStopId] = useState<string | null>(null);
  const [pinInput, setPinInput] = useState("");
  const [noteInput, setNoteInput] = useState("");
  const [photoUrl, setPhotoUrl] = useState("");
  const [failReason, setFailReason] = useState("");
  const [showFailBox, setShowFailBox] = useState(false);

  const offlineKey = `galx_driver_offline_q:${tenantSlug}:${routeId}`;
  type QueuedTransition = {
    stopId: string;
    sequence: number;
    payload: Parameters<typeof updateDeliveryRouteStopStatus>[3];
  };
  const [offlineQueue, setOfflineQueue] = useState<QueuedTransition[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = window.localStorage.getItem(offlineKey);
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      return Array.isArray(parsed) ? (parsed as QueuedTransition[]) : [];
    } catch {
      return [];
    }
  });
  const persistOfflineQueue = useCallback(
    (next: QueuedTransition[]) => {
      setOfflineQueue(next);
      if (typeof window !== "undefined") {
        try {
          if (next.length === 0) window.localStorage.removeItem(offlineKey);
          else window.localStorage.setItem(offlineKey, JSON.stringify(next));
        } catch {
          // Ignore storage quota errors cleanly
        }
      }
    },
    [offlineKey],
  );

  const loadRoute = useCallback(
    async (silent = false) => {
      if (!tenantSlug || !routeId) return;
      if (!silent) setLoading(true);
      setError(null);
      try {
        const view = await getDriverDeliveryRoute(tenantSlug, routeId, driverToken || undefined);
        setRoute(view);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : t("common.errorTitle"),
        );
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [tenantSlug, routeId, driverToken, t],
  );

  const flushOfflineQueue = useCallback(async () => {
    if (offlineQueue.length === 0 || !tenantSlug || !routeId) return;
    setBusy(true);
    const remaining: QueuedTransition[] = [];
    let synced = 0;
    for (let i = 0; i < offlineQueue.length; i++) {
      const item = offlineQueue[i];
      try {
        await updateDeliveryRouteStopStatus(
          tenantSlug,
          routeId,
          item.stopId,
          item.payload,
          driverToken || undefined,
        );
        synced += 1;
      } catch (err) {
        const hasHttpStatus = Boolean(err && typeof err === "object" && "status" in err);
        if (!hasHttpStatus) {
          remaining.push(...offlineQueue.slice(i));
          break;
        }
        toast({
          kind: "error",
          title: t("common.errorTitle"),
          description: err instanceof Error ? err.message : undefined,
        });
      }
    }
    persistOfflineQueue(remaining);
    if (synced > 0) {
      await loadRoute(true);
      toast({
        kind: "success",
        title: `${t("common.done")} (${formatNumber(synced)})`,
      });
    } else if (remaining.length < offlineQueue.length) {
      await loadRoute(true);
    }
    setBusy(false);
  }, [offlineQueue, tenantSlug, routeId, driverToken, persistOfflineQueue, loadRoute, toast, t, formatNumber]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onOnline = () => {
      void flushOfflineQueue();
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [flushOfflineQueue]);

  useEffect(() => {
    void loadRoute(false);
  }, [loadRoute]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void loadRoute(true);
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [loadRoute]);

  const queuedByStopId = useMemo(() => {
    const map = new Map<string, QueuedTransition>();
    for (const item of offlineQueue) {
      map.set(item.stopId, item);
    }
    return map;
  }, [offlineQueue]);

  const displayStops: DeliveryRouteStop[] = useMemo(() => {
    if (!route) return [];
    if (queuedByStopId.size === 0) return route.stops;
    return route.stops.map((st) => {
      const q = queuedByStopId.get(st.stop_id);
      if (!q) return st;
      return {
        ...st,
        status: q.payload.status,
        proof_note: q.payload.proof_note ?? st.proof_note,
        proof_photo_url: q.payload.proof_photo_url ?? st.proof_photo_url,
        failure_reason: q.payload.failure_reason ?? st.failure_reason,
      };
    });
  }, [route, queuedByStopId]);

  const defaultActiveStop: DeliveryRouteStop | null = useMemo(() => {
    if (!route) return null;
    return (
      displayStops.find((s) => s.status === "arrived" || s.status === "en_route") ??
      displayStops.find((s) => s.status === "pending") ??
      null
    );
  }, [route, displayStops]);

  const activeStop: DeliveryRouteStop | null = useMemo(() => {
    if (!route) return null;
    if (focusedStopId) {
      const found = displayStops.find(
        (s) =>
          s.stop_id === focusedStopId &&
          !["delivered", "failed", "skipped"].includes(s.status),
      );
      if (found) return found;
    }
    return defaultActiveStop;
  }, [route, displayStops, focusedStopId, defaultActiveStop]);

  async function handleTransition(
    stop: DeliveryRouteStop,
    status: "en_route" | "arrived" | "delivered" | "failed" | "skipped",
  ) {
    const payload = {
      status,
      verification_pin: status === "delivered" ? pinInput.trim() || undefined : undefined,
      proof_note: noteInput.trim() || undefined,
      proof_photo_url: status === "delivered" ? photoUrl.trim() || undefined : undefined,
      failure_reason: status === "failed" ? failReason.trim() || undefined : undefined,
      auto_advance_next: true,
    };
    setBusy(true);
    try {
      const res = await updateDeliveryRouteStopStatus(
        tenantSlug,
        routeId,
        stop.stop_id,
        payload,
        driverToken || undefined,
      );
      setPinInput("");
      setNoteInput("");
      setPhotoUrl("");
      setFailReason("");
      setShowFailBox(false);
      setFocusedStopId(null);
      toast({
        kind: status === "failed" || status === "skipped" ? "info" : "success",
        title: `#${stop.sequence}: ${formatStatusLabel(status)}`,
      });
      if (res.route) {
        const completed = res.route.stops.filter((s) =>
          ["delivered", "failed", "skipped"].includes(s.status),
        ).length;
        setRoute({
          ...res.route,
          store_name: route?.store_name,
          completed_stops: completed,
          total_stops: res.route.stops.length,
        });
      } else {
        await loadRoute(true);
      }
    } catch (err) {
      const hasHttpStatus = Boolean(err && typeof err === "object" && "status" in err);
      if (!hasHttpStatus || (typeof navigator !== "undefined" && !navigator.onLine)) {
        persistOfflineQueue([
          ...offlineQueue,
          { stopId: stop.stop_id, sequence: stop.sequence, payload },
        ]);
        setPinInput("");
        setNoteInput("");
        setPhotoUrl("");
        setFailReason("");
        setShowFailBox(false);
        setFocusedStopId(null);
        toast({
          kind: "info",
          title: t("store.ext.driver.offlineQueued", { count: formatNumber(offlineQueue.length + 1) }),
        });
      } else {
        await loadRoute(true);
        toast({
          kind: "error",
          title: t("common.errorTitle"),
          description: err instanceof Error ? err.message : undefined,
        });
      }
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto flex min-h-screen max-w-xl items-center justify-center p-4">
        <LoadingState label={t("common.loading")} />
      </div>
    );
  }

  if (error || !route) {
    return (
      <div className="mx-auto max-w-xl space-y-3 p-4 sm:p-6">
        <div className="flex justify-end">
          <LanguageSwitcher compact align="end" />
        </div>
        <ErrorState
          title={t("common.errorTitle")}
          message={error || t("common.errorTitle")}
          onRetry={() => void loadRoute(false)}
        />
      </div>
    );
  }

  const completedCount = displayStops.filter((s) =>
    ["delivered", "failed", "skipped"].includes(s.status),
  ).length;
  const pct =
    route.total_stops > 0 ? Math.round((completedCount / route.total_stops) * 100) : 0;
  const allDone = route.total_stops > 0 && completedCount === route.total_stops;
  const deliveredCount = displayStops.filter((s) => s.status === "delivered").length;
  const failedCount = displayStops.filter((s) => s.status === "failed").length;
  const safeDispatchTel = buildSafeTelHref(route.depot_address.phone);
  const perishableSlaMinutes = loadLocalPickupConfig(tenantSlug).perishableSlaMinutes;
  const routeReadyAtIso = route.started_at || route.planned_departure_at || route.created_at;

  return (
    <div className="mx-auto min-h-screen max-w-xl space-y-4 overflow-x-hidden bg-background px-4 pt-4 pb-[calc(4rem+env(safe-area-inset-bottom))] sm:px-6 sm:pt-6">
      <header className="space-y-3 rounded-2xl border border-border bg-card p-4 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="truncate text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {route.store_name || route.depot_address.company || t("store.ext.driver.runFallback")}
            </div>
            <h1 className="break-words text-lg font-bold text-foreground">{route.name}</h1>
            <div className="text-xs text-muted-foreground">
              {t("store.ext.driver.driverMeta", {
                name: route.driver_name,
                miles: formatNumber(Number(route.optimized_distance_miles.toFixed(1))),
              })}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {safeDispatchTel && (
              <a
                href={safeDispatchTel}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Phone className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                {t("store.ext.driver.callDispatch")}
              </a>
            )}
            <Badge tone={statusTone(route.status)}>{formatStatusLabel(route.status)}</Badge>
            <LanguageSwitcher compact align="end" />
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="min-h-11 min-w-11"
              aria-label={t("store.ext.msg.refresh")}
              onClick={() => void loadRoute(false)}
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>
              {t("store.ext.driver.progress", {
                completed: formatNumber(completedCount),
                total: formatNumber(route.total_stops),
              })}
            </span>
            <span>{formatNumber(pct)}%</span>
          </div>
          <div
            role="progressbar"
            aria-label={t("store.ext.driver.progress", {
              completed: formatNumber(completedCount),
              total: formatNumber(route.total_stops),
            })}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            className="h-2 w-full overflow-hidden rounded-full bg-muted"
          >
            <div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {route.google_maps_leg_urls.map((rawUrl, i) => {
            const safeUrl = sanitizeExternalUrl(rawUrl);
            if (!safeUrl) return null;
            return (
              <a
                key={`leg-${i}`}
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Navigation className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                {route.google_maps_leg_urls.length > 1
                  ? `${t("store.ext.driver.openMaps")} (${formatNumber(i + 1)})`
                  : t("store.ext.driver.openMaps")}
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            );
          })}
        </div>
      </header>

      {offlineQueue.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-foreground">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <WifiOff className="h-4 w-4 text-amber-600" aria-hidden="true" />
            {t("store.ext.driver.offlineQueued", { count: formatNumber(offlineQueue.length) })}
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="min-h-11"
            loading={busy}
            onClick={() => void flushOfflineQueue()}
          >
            {t("store.ext.driver.syncNow")}
          </Button>
        </div>
      )}

      {route.status === "draft" && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-foreground">
          {t("store.ext.driver.draftWarning")}
        </div>
      )}

      {allDone && (
        <Card className="border-emerald-500/40 bg-emerald-500/5">
          <CardHeader
            title={t("store.ext.driver.runComplete")}
            description={`${t("store.ext.driver.progress", { completed: formatNumber(deliveredCount), total: formatNumber(route.total_stops) })}${failedCount > 0 ? ` · ${formatNumber(failedCount)}` : ""}`}
            actions={<CheckCircle2 className="h-5 w-5 text-emerald-600" aria-hidden="true" />}
          />
        </Card>
      )}

      {activeStop && (
        <StoreDriverActiveStopCard
          tenantSlug={tenantSlug}
          route={route}
          activeStop={activeStop}
          showBackToActive={Boolean(
            focusedStopId && defaultActiveStop && focusedStopId !== defaultActiveStop.stop_id,
          )}
          onBackToActive={() => setFocusedStopId(null)}
          routeReadyAtIso={routeReadyAtIso}
          perishableSlaMinutes={perishableSlaMinutes}
          busy={busy}
          pinInput={pinInput}
          onPinInputChange={setPinInput}
          noteInput={noteInput}
          onNoteInputChange={setNoteInput}
          photoUrl={photoUrl}
          onPhotoUrlChange={setPhotoUrl}
          failReason={failReason}
          onFailReasonChange={setFailReason}
          showFailBox={showFailBox}
          onShowFailBox={setShowFailBox}
          onTransition={(stop, status) => void handleTransition(stop, status)}
        />
      )}

      <Card>
        <CardHeader title={`${t("common.all")} (${formatNumber(displayStops.length)})`} />
        <CardBody>
          <ol className="space-y-2 text-xs">
            {displayStops.map((st) => {
              const terminal = ["delivered", "failed", "skipped"].includes(st.status);
              const isSelected = activeStop?.stop_id === st.stop_id;
              const isQueuedOffline = queuedByStopId.has(st.stop_id);
              const sla = computeStopPerishableAlert(st, routeReadyAtIso, perishableSlaMinutes);
              return (
                <li key={st.stop_id}>
                  <button
                    type="button"
                    disabled={terminal}
                    onClick={() => setFocusedStopId(st.stop_id)}
                    className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left transition-colors disabled:cursor-default ${
                      isSelected
                        ? "border-primary bg-primary/5"
                        : "border-border hover:bg-muted/40"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold text-foreground">
                        #{st.sequence} {st.customer_name}
                      </div>
                      <div className="truncate text-muted-foreground">
                        {st.address.line1}, {st.address.city}
                      </div>
                      {(st.proof_note || st.failure_reason || st.completed_at) && (
                        <div className="mt-0.5 break-words text-[11px] text-muted-foreground">
                          {st.completed_at ? formatDate(st.completed_at) : ""}
                          {st.proof_note ? ` · ${st.proof_note}` : ""}
                          {st.failure_reason ? ` · ${st.failure_reason}` : ""}
                        </div>
                      )}
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                      {sla && sla.level !== "ok" && (
                        <Badge tone={sla.level === "urgent" ? "destructive" : "warning"}>
                          <span className="inline-flex items-center gap-0.5">
                            <Clock className="h-2.5 w-2.5" aria-hidden="true" />
                            {sla.elapsedMinutes}m
                          </span>
                        </Badge>
                      )}
                      {isQueuedOffline && <Badge tone="warning">{t("store.ext.driver.syncNow")}</Badge>}
                      <Badge tone={statusTone(st.status)}>{formatStatusLabel(st.status)}</Badge>
                    </div>
                  </button>
                </li>
              );
            })}
          </ol>
        </CardBody>
      </Card>
    </div>
  );
}
