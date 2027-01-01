// [LAYER: UI]
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Copy,
  Database,
  Layers,
  Power,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShoppingCart,
  Zap,
} from "lucide-react";
import {
  getAdminInfraTelemetry,
  healAdminJobQueue,
  listAdminQueueDlqBundle,
  replayAdminPersistenceMirror,
  replayAdminQueueDlq,
  runAdminInfraSweep,
  setAdminStorageContainment,
  transitionAdminLifecycle,
  type AdminBroccoliDlqEntry,
  type AdminInfraTelemetryResponse,
  type AdminQueueDlqEntry,
} from "@/api/admin";
import { AdminInfraQueuePanel } from "@/components/admin/AdminInfraQueuePanel";
import { AdminWorkloadLanesPanel } from "@/components/admin/AdminWorkloadLanesPanel";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { formatBytes, formatLatencyUs } from "@/lib/format";

type PollIntervalMs = 0 | 5_000 | 15_000;
type LifecycleMode = "active" | "announcing" | "draining" | "maintenance" | "recovering";

function pressureTone(level: string): "success" | "warning" | "destructive" | "neutral" {
  switch (level.toLowerCase()) {
    case "normal":
    case "active":
      return "success";
    case "elevated":
    case "announcing":
    case "draining":
    case "recovering":
      return "warning";
    case "high":
    case "critical":
    case "maintenance":
      return "destructive";
    default:
      return "neutral";
  }
}

export function AdminInfraTelemetryCard({ canWriteOps }: { canWriteOps: boolean }) {
  const { toast } = useToast();
  const { t } = useI18n();
  const [telemetry, setTelemetry] = useState<AdminInfraTelemetryResponse | null>(null);
  const [dispatchDlq, setDispatchDlq] = useState<AdminQueueDlqEntry[]>([]);
  const [jobQueueDlq, setJobQueueDlq] = useState<AdminBroccoliDlqEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastUpdatedLabel, setLastUpdatedLabel] = useState<string>("");
  const [pollMs, setPollMs] = useState<PollIntervalMs>(0);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [pendingContainment, setPendingContainment] = useState<{
    safe_mode: boolean;
    disable_deflate: boolean;
    disable_sharding: boolean;
    label: string;
  } | null>(null);
  const [pendingLifecycle, setPendingLifecycle] = useState<{
    mode: LifecycleMode;
    label: string;
  } | null>(null);

  const mountedRef = useRef(true);
  const inflightRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const load = useCallback(async (silent = false) => {
    if (silent && inflightRef.current) return;
    inflightRef.current = true;
    if (!silent) setLoading(true);
    try {
      const [infra, dlqBundle] = await Promise.all([
        getAdminInfraTelemetry(),
        listAdminQueueDlqBundle().catch(() => ({
          dispatch_entries: [] as AdminQueueDlqEntry[],
          job_queue_entries: [] as AdminBroccoliDlqEntry[],
        })),
      ]);
      if (!mountedRef.current) return;
      setTelemetry(infra);
      setDispatchDlq(dlqBundle.dispatch_entries);
      setJobQueueDlq(dlqBundle.job_queue_entries);
      setLastUpdatedLabel(
        new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
      );
    } catch {
      // Non-fatal if container infra telemetry endpoint is unavailable
    } finally {
      inflightRef.current = false;
      if (!silent && mountedRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Visibility-aware live polling (auto-pauses when browser tab is hidden)
  useEffect(() => {
    if (pollMs === 0) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void load(true);
      }
    }, pollMs);
    return () => window.clearInterval(id);
  }, [pollMs, load]);

  async function handleCopyDiagnostics() {
    if (!telemetry) return;
    const bundle = {
      captured_at: new Date().toISOString(),
      telemetry,
      dlq_counts: {
        dispatch: dispatchDlq.length,
        job_queue: jobQueueDlq.length,
      },
    };
    try {
      await navigator.clipboard.writeText(JSON.stringify(bundle, null, 2));
      toast({
        kind: "success",
        title: "Diagnostic bundle copied",
        description: "Sanitized storage, cache, queue, and lifecycle JSON copied to clipboard.",
      });
    } catch {
      toast({
        kind: "error",
        title: "Clipboard unavailable",
        description: "Could not copy diagnostic bundle in this browser context.",
      });
    }
  }

  async function applyContainment() {
    const next = pendingContainment;
    setPendingContainment(null);
    if (!next || !canWriteOps) return;
    setBusyAction("containment");
    try {
      await setAdminStorageContainment({
        safe_mode: next.safe_mode,
        disable_deflate: next.disable_deflate,
        disable_sharding: next.disable_sharding,
      });
      toast({ kind: "success", title: "Storage containment updated", description: next.label });
      await load();
    } catch (err) {
      toast({
        kind: "error",
        title: "Containment update failed",
        description: err instanceof Error ? err.message : "Could not update containment switches",
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function applyLifecycle() {
    const next = pendingLifecycle;
    setPendingLifecycle(null);
    if (!next || !canWriteOps) return;
    setBusyAction("lifecycle");
    try {
      await transitionAdminLifecycle(next.mode, next.label);
      toast({
        kind: "success",
        title: `Lifecycle mode set to ${next.mode.toUpperCase()}`,
        description: "Strict flush-before-mark durability check succeeded.",
      });
      await load();
    } catch (err) {
      toast({
        kind: "error",
        title: "Lifecycle transition rejected",
        description: err instanceof Error ? err.message : "Could not transition lifecycle mode",
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleHealJobQueue() {
    setBusyAction("heal");
    try {
      const res = await healAdminJobQueue();
      const r = res.report;
      toast({
        kind: "success",
        title: "BroccoliJobQueue audit & heal complete",
        description: `Reclaimed ${r.expired_leases_reclaimed} leases, promoted ${r.promoted_delayed_jobs} delayed, pruned ${r.pruned_terminal_jobs} terminal, purged ${r.expired_locks_purged} locks${r.checkpoint_compacted ? ", compacted WAL checkpoint" : ""}.`,
      });
      await load();
    } catch (err) {
      toast({
        kind: "error",
        title: "Queue audit & heal failed",
        description: err instanceof Error ? err.message : "Could not run queue heal",
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleReplayDispatchDlq(runId?: string) {
    setBusyAction(runId ? `dlq:${runId}` : "dlq:all");
    try {
      const res = await replayAdminQueueDlq(runId ? { run_id: runId } : { source: "dispatch", limit: 50 });
      toast({
        kind: "success",
        title: "Dispatch DLQ replay complete",
        description: `Re-queued ${res.replayed} run${res.replayed === 1 ? "" : "s"} into active dispatch.`,
      });
      await load();
    } catch (err) {
      toast({
        kind: "error",
        title: "Dispatch DLQ replay failed",
        description: err instanceof Error ? err.message : "Could not replay Dispatch DLQ",
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleReplayJobQueueDlq(jobId?: string) {
    setBusyAction(jobId ? `jq-dlq:${jobId}` : "jq-dlq:all");
    try {
      const res = await replayAdminQueueDlq(
        jobId ? { job_id: jobId, source: "job_queue" } : { source: "job_queue", limit: 50 },
      );
      toast({
        kind: "success",
        title: "Job Queue DLQ replay complete",
        description: `Re-queued ${res.replayed} durable job${res.replayed === 1 ? "" : "s"} into BroccoliJobQueue.`,
      });
      await load();
    } catch (err) {
      toast({
        kind: "error",
        title: "Job Queue DLQ replay failed",
        description: err instanceof Error ? err.message : "Could not replay Job Queue DLQ",
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleReplayMirror() {
    setBusyAction("mirror");
    try {
      const res = await replayAdminPersistenceMirror();
      toast({
        kind: "success",
        title: "D1 mirror replay complete",
        description: `Replayed ${res.replayed} unresolved mirror batch${res.replayed === 1 ? "" : "es"}.`,
      });
      await load();
    } catch (err) {
      toast({
        kind: "error",
        title: "D1 mirror replay failed",
        description: err instanceof Error ? err.message : "Could not replay D1 mirrors",
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRunSweep() {
    setBusyAction("sweep");
    try {
      const res = await runAdminInfraSweep(true);
      const r = res.report;
      toast({
        kind: "success",
        title: "Runtime zombie cache & queue sweep complete",
        description: `Reclaimed ${r.total_items_reclaimed} item${r.total_items_reclaimed === 1 ? "" : "s"} (${formatBytes(r.r2_bytes_reclaimed)}) in ${formatLatencyUs(r.duration_us)}.`,
      });
      await load();
    } catch (err) {
      toast({
        kind: "error",
        title: "Runtime sweep failed",
        description: err instanceof Error ? err.message : "Could not run bounded runtime sweep",
      });
    } finally {
      setBusyAction(null);
    }
  }

  const p = telemetry?.persistence;
  const r2 = telemetry?.r2_cache;
  const q = telemetry?.dispatch_queue;
  const bq = telemetry?.job_queue;
  const lc = telemetry?.lifecycle;
  const ce = telemetry?.cart_engine;
  const c = telemetry?.containment;

  const activeAlerts: string[] = [];
  if (lc && lc.accepting_work === false) {
    activeAlerts.push(
      `Lifecycle in ${lc.mode.toUpperCase()} mode (shedding new submissions; ${lc.shed_requests_total ?? 0} shed)`,
    );
  }
  if (c?.safe_mode_active) {
    activeAlerts.push("Storage Safe Mode is ACTIVE (DEFLATE & sharding disabled)");
  }
  if (p && p.wal_pressure_level.toLowerCase() !== "normal") {
    activeAlerts.push(`WAL pressure ${p.wal_pressure_level.toUpperCase()}`);
  }
  if (p && (p.unresolved_mirror_count > 0 || p.d1_mirror_lag > 0)) {
    activeAlerts.push(
      `D1 mirror lag=${p.d1_mirror_lag}, unresolved=${p.unresolved_mirror_count}`,
    );
  }
  if (dispatchDlq.length + jobQueueDlq.length > 0) {
    activeAlerts.push(
      `${dispatchDlq.length + jobQueueDlq.length} dead-letter item(s) awaiting operator review`,
    );
  }

  return (
    <div className="space-y-6">
      {activeAlerts.length > 0 && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
            <div className="space-y-0.5">
              <div className="font-semibold text-foreground">
                Active Infrastructure Signals ({activeAlerts.length})
              </div>
              <div className="text-muted-foreground">{activeAlerts.join(" · ")}</div>
            </div>
          </div>
          {canWriteOps && lc && lc.accepting_work === false && (
            <Button
              size="sm"
              disabled={busyAction !== null}
              onClick={() =>
                setPendingLifecycle({
                  mode: "active",
                  label: "Resume Active traffic acceptance",
                })
              }
            >
              Resume Active
            </Button>
          )}
        </div>
      )}

      <Card>
        <CardHeader
          title="Storage Engine, Compression & WAL Telemetry"
          description="Group-commit WAL percentiles, 16-shard LRU R2 cache with N→1 single-flight read coalescing, adaptive codecs (GJNB v5 / HCASOBJ ZLIB+LZ4 / GSTR v1), and zero-restart containment."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              {lastUpdatedLabel && (
                <span className="hidden text-[11px] font-mono text-muted-foreground sm:inline">
                  Updated {lastUpdatedLabel}
                </span>
              )}
              <div
                role="group"
                aria-label="Live telemetry auto-refresh interval"
                className="inline-flex items-center rounded-lg border border-border bg-muted/20 p-0.5 text-[11px]"
              >
                {(
                  [
                    { ms: 0, label: "Manual" },
                    { ms: 5_000, label: "5s" },
                    { ms: 15_000, label: "15s" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.ms}
                    type="button"
                    aria-pressed={pollMs === opt.ms}
                    onClick={() => setPollMs(opt.ms)}
                    className={`rounded-md px-2 py-1 font-medium transition-colors ${
                      pollMs === opt.ms
                        ? "bg-background text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {p && (
                <Badge tone={pressureTone(p.wal_pressure_level)}>
                  WAL {p.wal_pressure_level.toUpperCase()}
                </Badge>
              )}
              {telemetry && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void handleCopyDiagnostics()}
                  title="Copy sanitized infrastructure diagnostic JSON for incident reports"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Copy JSON</span>
                </Button>
              )}
              <Button size="sm" variant="outline" loading={loading} onClick={() => void load()}>
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t("console.ext.common.refresh")}</span>
              </Button>
            </div>
          }
        />
        <CardBody className="space-y-5">
          {!telemetry ? (
            <p className="text-xs text-muted-foreground">
              {loading
                ? "Loading live storage, cache, and queue telemetry…"
                : "Infrastructure telemetry is currently unavailable."}
            </p>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-border bg-muted/20 p-3.5">
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5">
                      <Database className="h-3.5 w-3.5" aria-hidden="true" />
                      WAL Commit p50 / p95 / p99
                    </span>
                    <span className="font-mono uppercase">{p?.durability_mode}</span>
                  </div>
                  <div className="mt-1.5 font-mono text-sm font-semibold">
                    {formatLatencyUs(p?.p50_commit_us ?? 0)} /{" "}
                    {formatLatencyUs(p?.p95_commit_us ?? 0)} /{" "}
                    {formatLatencyUs(p?.p99_commit_us ?? 0)}
                  </div>
                  <div className="mt-1 text-[11px] text-muted-foreground">
                    Group commits: {p?.group_commit_batches ?? 0} ({p?.group_commit_coalesced_ops ?? 0}{" "}
                    ops) · Gen #{p?.active_generation ?? 1}
                  </div>
                </div>

                <div className="rounded-xl border border-border bg-muted/20 p-3.5">
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5">
                      <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                      {r2?.shards ?? 16}-Shard R2 LRU
                    </span>
                    <span className="font-mono">
                      {((r2?.hit_ratio ?? 0) * 100).toFixed(1)}% hit
                    </span>
                  </div>
                  <div className="mt-1.5 font-mono text-sm font-semibold">
                    {formatBytes(r2?.cached_bytes ?? 0)}{" "}
                    <span className="text-xs font-normal text-muted-foreground">
                      / {formatBytes(r2?.max_bytes ?? 0)}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary transition-all"
                      style={{
                        width: `${Math.min(100, Math.round((r2?.byte_utilization ?? 0) * 100))}%`,
                      }}
                    />
                  </div>
                  <div className="mt-1 text-[11px] text-muted-foreground">
                    Coalesced {r2?.single_flight_coalesced ?? 0} · Evicted {r2?.evictions ?? 0} ·{" "}
                    {r2?.entries ?? 0}/{r2?.max_entries ?? 0} keys
                  </div>
                </div>

                <div className="rounded-xl border border-border bg-muted/20 p-3.5">
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5">
                      <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                      Adaptive Compression
                    </span>
                    <Badge tone="success">GJNB v{telemetry.compression.jsonb_version}</Badge>
                  </div>
                  <div className="mt-1.5 font-mono text-sm font-semibold">
                    {telemetry.compression.stream_format} ·{" "}
                    {formatBytes(telemetry.compression.stream_block_bytes)} blocks
                  </div>
                  <div className="mt-1 text-[11px] text-muted-foreground">
                    CAS: {telemetry.compression.cas_codecs.join("/")} · Ratio{" "}
                    {((r2?.cas_compression_ratio ?? 1) * 100).toFixed(0)}% (
                    {r2?.cas_blobs_written ?? 0} blobs)
                  </div>
                </div>

                <div className="rounded-xl border border-border bg-muted/20 p-3.5">
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5">
                      <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                      D1 Mirror Replication
                    </span>
                    <Badge
                      tone={
                        p?.mirror_recovery_status === "healthy" ||
                        p?.mirror_recovery_status === "disabled"
                          ? "success"
                          : "warning"
                      }
                    >
                      {p?.mirror_recovery_status ?? "unknown"}
                    </Badge>
                  </div>
                  <div className="mt-1.5 font-mono text-sm font-semibold">
                    Lag: {p?.d1_mirror_lag ?? 0} · Unresolved: {p?.unresolved_mirror_count ?? 0}
                  </div>
                  {canWriteOps &&
                  ((p?.unresolved_mirror_count ?? 0) > 0 || (p?.d1_mirror_lag ?? 0) > 0) ? (
                    <div className="mt-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        loading={busyAction === "mirror"}
                        disabled={busyAction !== null}
                        onClick={() => void handleReplayMirror()}
                      >
                        <RotateCcw className="h-3 w-3" aria-hidden="true" />
                        <span>Replay Mirrors</span>
                      </Button>
                    </div>
                  ) : (
                    <div className="mt-1 text-[11px] text-muted-foreground">
                      WAL bytes: {formatBytes(p?.wal_bytes ?? 0)} · Compactions:{" "}
                      {p?.compactions ?? 0}
                    </div>
                  )}
                </div>
              </div>

              {ce && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/10 px-4 py-3">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                      <ShoppingCart className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      <span>{ce.shards}-Shard Shopping Cart Storage Engine (GJNB v5 + ETag CAS)</span>
                      <Badge tone={pressureTone(ce.pressure_level)}>
                        {ce.pressure_level.toUpperCase()}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Cache: {ce.entries}/{ce.max_entries} ({(ce.hit_ratio * 100).toFixed(1)}% hit,{" "}
                      {ce.conditional_304_hits} 304s, {ce.single_flight_read_hits ?? 0} coalesced,{" "}
                      {ce.guest_evictions}/{ce.evictions} guest evicts) · Writes: {ce.writes_total}{" "}
                      (p50 {formatLatencyUs(ce.p50_write_us)} / p95 {formatLatencyUs(ce.p95_write_us)})
                      · CAS conflicts: {ce.cas_conflicts} · R2 retries: {ce.r2_write_retries} ·
                      Ratio {(ce.compression_ratio * 100).toFixed(0)}%
                    </p>
                  </div>
                </div>
              )}

              {lc && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/10 px-4 py-3">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                      <Power className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      <span>Operational Lifecycle Gate (Strict Flush-Before-Mark)</span>
                      <Badge tone={pressureTone(lc.mode)}>{lc.mode.toUpperCase()}</Badge>
                      <Badge tone={lc.accepting_work === false ? "warning" : "success"}>
                        {lc.accepting_work === false ? "SHEDDING NEW WORK" : "ACCEPTING WORK"}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      In-flight: {lc.in_flight_work ?? 0} · Shed: {lc.shed_requests_total ?? 0} ·
                      Flush failures: {lc.strict_flush_failures} · Reason: {lc.reason}
                    </p>
                  </div>
                  {canWriteOps && (
                    <div className="flex flex-wrap gap-2">
                      {lc.mode !== "draining" && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyAction !== null}
                          onClick={() =>
                            setPendingLifecycle({
                              mode: "draining",
                              label: "Flush durable sinks and enter graceful Draining mode",
                            })
                          }
                        >
                          Drain Node
                        </Button>
                      )}
                      {lc.mode !== "maintenance" && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyAction !== null}
                          onClick={() =>
                            setPendingLifecycle({
                              mode: "maintenance",
                              label: "Flush durable sinks and enter Maintenance mode",
                            })
                          }
                        >
                          Enter Maintenance
                        </Button>
                      )}
                      {lc.mode !== "active" && (
                        <Button
                          size="sm"
                          disabled={busyAction !== null}
                          onClick={() =>
                            setPendingLifecycle({
                              mode: "active",
                              label: "Resume Active traffic acceptance",
                            })
                          }
                        >
                          Resume Active
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {c && (
                <div className="rounded-xl border border-border bg-muted/10 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 text-xs font-semibold">
                        <ShieldAlert className="h-4 w-4 text-amber-500" aria-hidden="true" />
                        <span>Live Storage Containment Kill Switches</span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        Zero-restart emergency posture controls. CRC failures: {c.crc_failures} ·
                        OOM guard trips: {c.oom_guard_trips} · Rejected payloads:{" "}
                        {c.rejected_payloads}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={c.safe_mode_active ? "destructive" : "success"}>
                        Safe Mode: {c.safe_mode_active ? "ACTIVE" : "OFF"}
                      </Badge>
                      <Badge tone={c.deflate_writes_disabled ? "warning" : "neutral"}>
                        DEFLATE Writes: {c.deflate_writes_disabled ? "DISABLED" : "ENABLED"}
                      </Badge>
                      <Badge tone={c.sharding_disabled ? "warning" : "neutral"}>
                        Sharding: {c.sharding_disabled ? "DISABLED" : "ENABLED"}
                      </Badge>
                    </div>
                  </div>
                  {canWriteOps && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyAction !== null}
                        onClick={() =>
                          setPendingContainment({
                            safe_mode: !c.safe_mode_active,
                            disable_deflate: c.deflate_writes_disabled,
                            disable_sharding: c.sharding_disabled,
                            label: !c.safe_mode_active
                              ? "Enable global Storage Safe Mode (disables DEFLATE & sharding immediately)"
                              : "Disable global Storage Safe Mode",
                          })
                        }
                      >
                        {c.safe_mode_active ? "Disable Safe Mode" : "Engage Safe Mode"}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyAction !== null}
                        onClick={() =>
                          setPendingContainment({
                            safe_mode: c.safe_mode_active,
                            disable_deflate: !c.deflate_writes_disabled,
                            disable_sharding: c.sharding_disabled,
                            label: !c.deflate_writes_disabled
                              ? "Force LZ4/raw JSONB writes (disable DEFLATE)"
                              : "Re-enable adaptive DEFLATE JSONB writes",
                          })
                        }
                      >
                        {c.deflate_writes_disabled
                          ? "Enable DEFLATE Writes"
                          : "Disable DEFLATE Writes"}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyAction !== null}
                        onClick={() =>
                          setPendingContainment({
                            safe_mode: c.safe_mode_active,
                            disable_deflate: c.deflate_writes_disabled,
                            disable_sharding: !c.sharding_disabled,
                            label: !c.sharding_disabled
                              ? "Pause automatic product sharding"
                              : "Re-enable automatic product sharding",
                          })
                        }
                      >
                        {c.sharding_disabled ? "Enable Sharding" : "Disable Sharding"}
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </CardBody>
      </Card>

      <AdminInfraQueuePanel
        jobQueue={bq}
        dispatchQueue={q}
        checkoutAdmission={telemetry?.checkout_admission}
        stripeHttp={telemetry?.stripe_http}
        nowpaymentsHttp={telemetry?.nowpayments_http}
        sweeper={telemetry?.sweeper}
        dispatchDlq={dispatchDlq}
        jobQueueDlq={jobQueueDlq}
        canWriteOps={canWriteOps}
        busyAction={busyAction}
        onHealJobQueue={() => void handleHealJobQueue()}
        onRunSweep={() => void handleRunSweep()}
        onReplayDispatchDlq={(runId) => void handleReplayDispatchDlq(runId)}
        onReplayJobQueueDlq={(jobId) => void handleReplayJobQueueDlq(jobId)}
      />

      <AdminWorkloadLanesPanel
        workload={telemetry?.workload_coordination}
        canWriteOps={canWriteOps}
        onReconciled={() => void load(true)}
      />

      <ConfirmDialog
        open={Boolean(pendingContainment)}
        onClose={() => setPendingContainment(null)}
        onConfirm={applyContainment}
        tone="warning"
        title="Apply Live Storage Containment Change?"
        description={
          pendingContainment?.label ??
          "Updating live storage containment overrides affects active serialization immediately."
        }
        confirmLabel="Apply Containment Override"
        loading={busyAction === "containment"}
      />

      <ConfirmDialog
        open={Boolean(pendingLifecycle)}
        onClose={() => setPendingLifecycle(null)}
        onConfirm={applyLifecycle}
        tone={pendingLifecycle?.mode === "active" ? "primary" : "warning"}
        title={`Transition Lifecycle to ${pendingLifecycle?.mode.toUpperCase() ?? ""}?`}
        description={
          pendingLifecycle?.label ??
          "Durable sinks are flushed strictly before marking Draining or Maintenance."
        }
        confirmLabel="Confirm Lifecycle Transition"
        loading={busyAction === "lifecycle"}
      />
    </div>
  );
}
