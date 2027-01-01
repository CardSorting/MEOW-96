// [LAYER: UI]
import { useMemo, useState } from "react";
import { Cpu, RotateCcw, Search, ShieldCheck, Sparkles } from "lucide-react";
import type {
  AdminBroccoliDlqEntry,
  AdminInfraTelemetryResponse,
  AdminQueueDlqEntry,
} from "@/api/admin-infra";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { formatBytes, formatLatencyUs } from "@/lib/format";

type DlqSourceFilter = "all" | "dispatch" | "job_queue";

function pressureTone(level: string): "success" | "warning" | "destructive" | "neutral" {
  switch (level.toLowerCase()) {
    case "normal":
      return "success";
    case "elevated":
      return "warning";
    case "high":
    case "critical":
      return "destructive";
    default:
      return "neutral";
  }
}

interface AdminInfraQueuePanelProps {
  jobQueue?: AdminInfraTelemetryResponse["job_queue"];
  dispatchQueue?: AdminInfraTelemetryResponse["dispatch_queue"];
  checkoutAdmission?: AdminInfraTelemetryResponse["checkout_admission"];
  stripeHttp?: AdminInfraTelemetryResponse["stripe_http"];
  nowpaymentsHttp?: AdminInfraTelemetryResponse["nowpayments_http"];
  sweeper?: AdminInfraTelemetryResponse["sweeper"];
  dispatchDlq: AdminQueueDlqEntry[];
  jobQueueDlq: AdminBroccoliDlqEntry[];
  canWriteOps: boolean;
  busyAction: string | null;
  onHealJobQueue: () => void;
  onRunSweep?: () => void;
  onReplayDispatchDlq: (runId?: string) => void;
  onReplayJobQueueDlq: (jobId?: string) => void;
}

export function AdminInfraQueuePanel({
  jobQueue: bq,
  dispatchQueue: q,
  checkoutAdmission,
  stripeHttp,
  nowpaymentsHttp,
  sweeper,
  dispatchDlq,
  jobQueueDlq,
  canWriteOps,
  busyAction,
  onHealJobQueue,
  onRunSweep,
  onReplayDispatchDlq,
  onReplayJobQueueDlq,
}: AdminInfraQueuePanelProps) {
  const [dlqFilter, setDlqFilter] = useState<DlqSourceFilter>("all");
  const [dlqSearch, setDlqSearch] = useState("");

  const searchLower = dlqSearch.trim().toLowerCase();
  const filteredDispatch = useMemo(() => {
    if (dlqFilter === "job_queue") return [];
    if (!searchLower) return dispatchDlq;
    return dispatchDlq.filter(
      (e) =>
        e.message.run_id.toLowerCase().includes(searchLower) ||
        e.message.tenant_id.toLowerCase().includes(searchLower) ||
        e.reason.toLowerCase().includes(searchLower),
    );
  }, [dispatchDlq, dlqFilter, searchLower]);

  const filteredJobQueue = useMemo(() => {
    if (dlqFilter === "dispatch") return [];
    if (!searchLower) return jobQueueDlq;
    return jobQueueDlq.filter(
      (j) =>
        j.id.toLowerCase().includes(searchLower) ||
        j.queue_name.toLowerCase().includes(searchLower) ||
        (j.last_error ?? "").toLowerCase().includes(searchLower),
    );
  }, [jobQueueDlq, dlqFilter, searchLower]);

  const totalDlq = dispatchDlq.length + jobQueueDlq.length;
  const visibleDlq = filteredDispatch.length + filteredJobQueue.length;

  return (
    <div className="space-y-6">
      {(checkoutAdmission || stripeHttp || nowpaymentsHttp) && (
        <Card>
          <CardHeader
            title="Checkout Admission & Payment HTTP Engines"
            description="O(1) fair round-robin admission protecting quiet tenants from noisy buyers, paired with pooled keepalive Stripe & NOWPayments HTTP retries, Retry-After backoff, and payout double-spend guards."
            actions={
              <div className="flex flex-wrap items-center gap-2">
                {checkoutAdmission && (
                  <Badge tone={checkoutAdmission.queue_depth > 0 ? "warning" : "success"}>
                    Active {checkoutAdmission.global_active}/{checkoutAdmission.global_max}
                  </Badge>
                )}
                {stripeHttp && (
                  <Badge tone={stripeHttp.indeterminate_errors > 0 ? "warning" : "success"}>
                    Stripe Retries: {stripeHttp.retries}
                  </Badge>
                )}
                {nowpaymentsHttp && (
                  <Badge
                    tone={
                      nowpaymentsHttp.indeterminate_errors > 0 || nowpaymentsHttp.rate_limited_429 > 0
                        ? "warning"
                        : "success"
                    }
                  >
                    NOWPayments Retries: {nowpaymentsHttp.retries}
                  </Badge>
                )}
              </div>
            }
          />
          <CardBody className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {checkoutAdmission && (
              <>
                <div className="rounded-lg border border-border bg-muted/15 px-3 py-2">
                  <div className="text-[11px] text-muted-foreground">Admission Queue</div>
                  <div className="mt-0.5 text-sm font-semibold">
                    {checkoutAdmission.queue_depth} queued · Reserve {checkoutAdmission.fair_reserve_slots}
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-muted/15 px-3 py-2">
                  <div className="text-[11px] text-muted-foreground">Wait Latency (p50 / p95 / p99)</div>
                  <div className="mt-0.5 text-sm font-semibold">
                    {checkoutAdmission.p50_wait_ms ?? 0} / {checkoutAdmission.p95_wait_ms ?? 0} /{" "}
                    {checkoutAdmission.p99_wait_ms ?? 0} ms
                  </div>
                </div>
              </>
            )}
            {stripeHttp && (
              <>
                <div className="rounded-lg border border-border bg-muted/15 px-3 py-2">
                  <div className="text-[11px] text-muted-foreground">Stripe HTTP Calls</div>
                  <div className="mt-0.5 text-sm font-semibold">
                    {stripeHttp.successes}/{stripeHttp.requests_total} ok ·{" "}
                    {stripeHttp.indeterminate_errors} indet.
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-muted/15 px-3 py-2">
                  <div className="text-[11px] text-muted-foreground">Stripe Latency (p50 / p95)</div>
                  <div className="mt-0.5 text-sm font-semibold">
                    {formatLatencyUs(stripeHttp.p50_latency_us)} /{" "}
                    {formatLatencyUs(stripeHttp.p95_latency_us)}
                  </div>
                </div>
              </>
            )}
            {nowpaymentsHttp && (
              <>
                <div className="rounded-lg border border-border bg-muted/15 px-3 py-2">
                  <div className="text-[11px] text-muted-foreground">NOWPayments HTTP</div>
                  <div className="mt-0.5 text-sm font-semibold">
                    {nowpaymentsHttp.successes}/{nowpaymentsHttp.requests_total} ok ·{" "}
                    {nowpaymentsHttp.rate_limited_429} 429s
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-muted/15 px-3 py-2">
                  <div className="text-[11px] text-muted-foreground">NOWPayments Latency (p50 / p95)</div>
                  <div className="mt-0.5 text-sm font-semibold">
                    {formatLatencyUs(nowpaymentsHttp.p50_latency_us)} /{" "}
                    {formatLatencyUs(nowpaymentsHttp.p95_latency_us)}
                  </div>
                </div>
              </>
            )}
          </CardBody>
        </Card>
      )}
      {sweeper && (
        <Card>
          <CardHeader
            title="Runtime Zombie Cache & Queue Sweeper (IoCycleGuard)"
            description="Single-flight, anti-thrashing bounded sweeper across 10 runtime subsystems: JoyRide, DispatchQueue, BroccoliJobQueue, R2 orphans/ETags, Cart caches/locks, StreamHub, Federation leases, RateLimiter, R2JsonCache, and Moderation cache."
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={sweeper.budget_capped_sweeps > 0 ? "warning" : "success"}>
                  {sweeper.sweeping_now ? "SWEEPING" : "ARMED"}
                </Badge>
                <Badge tone="neutral">
                  Cooldown: {(sweeper.policy.min_sweep_cooldown_ms / 1000).toFixed(0)}s
                </Badge>
                {canWriteOps && onRunSweep && (
                  <Button
                    size="sm"
                    variant="outline"
                    loading={busyAction === "sweep"}
                    disabled={busyAction !== null}
                    onClick={onRunSweep}
                  >
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Run Sweep</span>
                  </Button>
                )}
              </div>
            }
          />
          <CardBody className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border border-border bg-muted/15 px-3 py-2">
                <div className="text-[11px] text-muted-foreground">Sweeps Executed</div>
                <div className="mt-0.5 text-sm font-semibold">
                  {sweeper.total_sweeps}{" "}
                  <span className="text-xs font-normal text-muted-foreground">
                    ({sweeper.total_skipped_cooldown} cooldown skips)
                  </span>
                </div>
              </div>
              <div className="rounded-lg border border-border bg-muted/15 px-3 py-2">
                <div className="text-[11px] text-muted-foreground">Total Reclaimed</div>
                <div className="mt-0.5 text-sm font-semibold">
                  {sweeper.total_items_reclaimed} items · {formatBytes(sweeper.total_bytes_reclaimed)}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-muted/15 px-3 py-2">
                <div className="text-[11px] text-muted-foreground">Last Sweep Latency</div>
                <div className="mt-0.5 text-sm font-semibold">
                  {sweeper.last_sweep_ms > 0 ? formatLatencyUs(sweeper.last_duration_us) : "Pending"}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-muted/15 px-3 py-2">
                <div className="text-[11px] text-muted-foreground">IoCycleGuard Trips</div>
                <div className="mt-0.5 text-sm font-semibold">
                  {sweeper.budget_capped_sweeps}
                </div>
              </div>
            </div>
            {sweeper.last_report && (
              <p className="text-[11px] text-muted-foreground">
                Last cycle: JoyRide {sweeper.last_report.joyride_expired_reaped} · Dispatch{" "}
                {sweeper.last_report.dispatch_zombie_queued_reaped +
                  sweeper.last_report.dispatch_zombie_delayed_reaped +
                  sweeper.last_report.dispatch_ghost_tenants_pruned +
                  sweeper.last_report.dispatch_stale_retry_trackers_pruned +
                  sweeper.last_report.dispatch_expired_dlq_pruned}{" "}
                · JobQueue{" "}
                {sweeper.last_report.job_queue_expired_leases_reclaimed +
                  sweeper.last_report.job_queue_terminal_pruned +
                  sweeper.last_report.job_queue_expired_locks_purged}{" "}
                · R2{" "}
                {sweeper.last_report.r2_zombie_etags_pruned +
                  sweeper.last_report.r2_lru_tombstones_compacted +
                  sweeper.last_report.r2_orphan_tmps_reaped}{" "}
                · Carts/Locks{" "}
                {sweeper.last_report.cms_stale_guest_carts +
                  sweeper.last_report.cms_stale_member_carts +
                  sweeper.last_report.cms_stale_sites +
                  sweeper.last_report.cms_zombie_locks_reaped}{" "}
                · Streams{" "}
                {sweeper.last_report.stream_zombie_channels_reaped +
                  sweeper.last_report.stream_stale_sequences_reaped}{" "}
                · RateLimit/JSON/Mod{" "}
                {sweeper.last_report.rate_limiter_expired_buckets_reaped +
                  sweeper.last_report.r2_json_cache_expired_reaped +
                  sweeper.last_report.moderation_expired_verdicts_reaped}
              </p>
            )}
          </CardBody>
        </Card>
      )}
      {bq && (
        <Card>
          <CardHeader
            title="Durable 4-Heap BroccoliJobQueue Engine"
            description="Sub-ms FIFO priority-aging, fair multi-queue claiming, 128-bit lease fencing, fenced resource locks, and O(1) GJNB v5 coalescing delta WAL."
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="neutral">{bq.namespace}</Badge>
                <Badge tone={bq.dead_letter > 0 ? "warning" : "success"}>
                  DLQ: {bq.dead_letter}
                </Badge>
                {canWriteOps && bq.dead_letter > 0 && (
                  <Button
                    size="sm"
                    variant="outline"
                    loading={busyAction === "jq-dlq:all"}
                    disabled={busyAction !== null}
                    onClick={() => onReplayJobQueueDlq()}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Replay Job DLQ ({bq.dead_letter})</span>
                  </Button>
                )}
                {canWriteOps && (
                  <Button
                    size="sm"
                    variant="outline"
                    loading={busyAction === "heal"}
                    disabled={busyAction !== null}
                    onClick={onHealJobQueue}
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Audit &amp; Heal</span>
                  </Button>
                )}
              </div>
            }
          />
          <CardBody>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
              <div className="rounded-xl border border-border bg-muted/20 p-3">
                <div className="text-[11px] text-muted-foreground">Ready / Control</div>
                <div className="mt-1 font-mono text-base font-semibold">
                  {bq.waiting}{" "}
                  <span className="text-xs font-normal text-muted-foreground">
                    ({bq.control_waiting} ctrl)
                  </span>
                </div>
              </div>
              <div className="rounded-xl border border-border bg-muted/20 p-3">
                <div className="text-[11px] text-muted-foreground">Delayed / Active</div>
                <div className="mt-1 font-mono text-base font-semibold">
                  {bq.delayed} / {bq.active}
                </div>
              </div>
              <div className="rounded-xl border border-border bg-muted/20 p-3">
                <div className="text-[11px] text-muted-foreground">Completed / Failed</div>
                <div className="mt-1 font-mono text-base font-semibold">
                  {bq.total_completed} / {bq.total_failed}
                </div>
              </div>
              <div className="rounded-xl border border-border bg-muted/20 p-3">
                <div className="text-[11px] text-muted-foreground">Fenced Locks</div>
                <div className="mt-1 font-mono text-base font-semibold">{bq.active_locks}</div>
                <div className="text-[11px] text-muted-foreground">
                  Rejects: {bq.total_fencing_rejections}
                </div>
              </div>
              <div className="rounded-xl border border-border bg-muted/20 p-3">
                <div className="text-[11px] text-muted-foreground">WAL Deltas / Ckpts</div>
                <div className="mt-1 font-mono text-base font-semibold">
                  {bq.deltas_since_checkpoint}/128 · {bq.checkpoints_written}
                </div>
              </div>
              <div className="rounded-xl border border-border bg-muted/20 p-3">
                <div className="text-[11px] text-muted-foreground">Claim p50 / p95</div>
                <div className="mt-1 font-mono text-sm font-semibold">
                  {formatLatencyUs(bq.p50_claim_us)} / {formatLatencyUs(bq.p95_claim_us)}
                </div>
              </div>
            </div>
          </CardBody>
        </Card>
      )}

      {q && (
        <Card>
          <CardHeader
            title="Dispatch Queue, Automatic Backoff & Unified Dead-Letter Explorer"
            description="Tenant-fair priority queue with immune control-plane headroom, jittered exponential backoff retries, SHA-256 deduplication, and unified one-click DLQ replay across Dispatch & BroccoliJobQueue."
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={pressureTone(q.pressure_level)}>
                  Queue {q.pressure_level.toUpperCase()}
                </Badge>
                <Badge tone="neutral">{q.backend_mode}</Badge>
                {canWriteOps && q.dlq_depth > 0 && (
                  <Button
                    size="sm"
                    loading={busyAction === "dlq:all"}
                    disabled={busyAction !== null}
                    onClick={() => onReplayDispatchDlq()}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Replay Dispatch DLQ ({q.dlq_depth})</span>
                  </Button>
                )}
              </div>
            }
          />
          <CardBody className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div className="rounded-xl border border-border bg-muted/20 p-3">
                <div className="text-[11px] text-muted-foreground">Normal / Delayed</div>
                <div className="mt-1 font-mono text-base font-semibold">
                  {q.normal_depth} / {q.delayed_depth ?? 0}
                </div>
                <div className="text-[11px] text-muted-foreground">
                  Retries: {q.delayed_retry_enqueued_total ?? 0} · {q.active_tenants} tenant
                  {q.active_tenants === 1 ? "" : "s"}
                </div>
              </div>
              <div className="rounded-xl border border-border bg-muted/20 p-3">
                <div className="text-[11px] text-muted-foreground">Reserved Control Lane</div>
                <div className="mt-1 font-mono text-base font-semibold">
                  {q.control_depth} / {q.reserved_control_slots}
                </div>
                <div className="text-[11px] text-muted-foreground">Preemptive priority 0</div>
              </div>
              <div className="rounded-xl border border-border bg-muted/20 p-3">
                <div className="text-[11px] text-muted-foreground">Queue Wait p50 / p95</div>
                <div className="mt-1 font-mono text-base font-semibold">
                  {formatLatencyUs(q.p50_wait_us)} / {formatLatencyUs(q.p95_wait_us)}
                </div>
                <div className="text-[11px] text-muted-foreground">
                  p99: {formatLatencyUs(q.p99_wait_us)}
                </div>
              </div>
              <div className="rounded-xl border border-border bg-muted/20 p-3">
                <div className="text-[11px] text-muted-foreground">Throughput &amp; Dedup</div>
                <div className="mt-1 font-mono text-base font-semibold">{q.dequeued_total}</div>
                <div className="text-[11px] text-muted-foreground">
                  Deduped {q.dedup_dropped_total} · Rejected {q.rejected_total}
                </div>
              </div>
              <div className="rounded-xl border border-border bg-muted/20 p-3">
                <div className="text-[11px] text-muted-foreground">Total Dead Letters</div>
                <div className="mt-1 font-mono text-base font-semibold">{totalDlq}</div>
                <div className="text-[11px] text-muted-foreground">
                  Replayed: {q.dlq_replayed_total + (bq?.total_replayed ?? 0)}
                </div>
              </div>
            </div>

            {totalDlq > 0 ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div
                    role="group"
                    aria-label="Filter dead-letter queue source"
                    className="inline-flex items-center rounded-lg border border-border bg-muted/20 p-0.5 text-[11px]"
                  >
                    {(
                      [
                        { id: "all", label: `All (${totalDlq})` },
                        { id: "dispatch", label: `Dispatch (${dispatchDlq.length})` },
                        { id: "job_queue", label: `Job Queue (${jobQueueDlq.length})` },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={dlqFilter === opt.id}
                        onClick={() => setDlqFilter(opt.id)}
                        className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                          dlqFilter === opt.id
                            ? "bg-background text-foreground shadow-sm"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <div className="relative w-full sm:w-64">
                    <Search
                      className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={dlqSearch}
                      onChange={(e) => setDlqSearch(e.target.value)}
                      placeholder="Filter by run/job ID, tenant, error…"
                      aria-label="Filter dead-letter entries"
                      className="w-full rounded-lg border border-border bg-background py-1.5 pl-8 pr-3 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    />
                  </div>
                </div>

                {visibleDlq > 0 ? (
                  <div className="divide-y divide-border rounded-xl border border-border">
                    {filteredDispatch.slice(0, 12).map((entry) => (
                      <div
                        key={`d:${entry.message.tenant_id}:${entry.message.run_id}:${entry.failed_at_ms}`}
                        className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2 font-mono font-medium">
                            <Cpu className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                            <Badge tone="neutral">dispatch</Badge>
                            <span className="truncate">{entry.message.run_id}</span>
                            <Badge tone="neutral">{entry.message.tenant_id}</Badge>
                            <Badge tone="warning">{entry.attempts} attempts</Badge>
                          </div>
                          <div className="truncate text-[11px] text-muted-foreground">
                            {entry.reason}
                          </div>
                        </div>
                        {canWriteOps && (
                          <Button
                            size="sm"
                            variant="outline"
                            loading={busyAction === `dlq:${entry.message.run_id}`}
                            disabled={busyAction !== null}
                            onClick={() => onReplayDispatchDlq(entry.message.run_id)}
                          >
                            <RotateCcw className="h-3 w-3" aria-hidden="true" />
                            <span>Replay</span>
                          </Button>
                        )}
                      </div>
                    ))}
                    {filteredJobQueue.slice(0, 12).map((job) => (
                      <div
                        key={`jq:${job.id}`}
                        className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2 font-mono font-medium">
                            <Sparkles
                              className="h-3.5 w-3.5 text-muted-foreground"
                              aria-hidden="true"
                            />
                            <Badge tone="neutral">job_queue</Badge>
                            <span className="truncate">{job.id}</span>
                            <Badge tone="neutral">{job.queue_name}</Badge>
                            <Badge tone="warning">
                              {job.attempts}/{job.max_attempts} attempts
                            </Badge>
                          </div>
                          <div className="truncate text-[11px] text-muted-foreground">
                            {job.last_error || "Exhausted retry attempts"}
                          </div>
                        </div>
                        {canWriteOps && (
                          <Button
                            size="sm"
                            variant="outline"
                            loading={busyAction === `jq-dlq:${job.id}`}
                            disabled={busyAction !== null}
                            onClick={() => onReplayJobQueueDlq(job.id)}
                          >
                            <RotateCcw className="h-3 w-3" aria-hidden="true" />
                            <span>Replay</span>
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    No dead-letter entries match &ldquo;{dlqSearch}&rdquo;.
                  </p>
                )}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                Dead-letter queues are clean across both DispatchQueue and BroccoliJobQueue.
                Failed runs or durable jobs that exhaust jittered exponential backoff appear here
                for forensics and one-click replay.
              </p>
            )}
          </CardBody>
        </Card>
      )}
    </div>
  );
}
