// [LAYER: UI]
import { useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  GitBranch,
  Layers,
  ShieldCheck,
} from "lucide-react";
import {
  reconcileAdminUncertainWork,
  type AdminWorkloadCoordinationBundle,
  type AdminWorkloadLaneSnapshot,
} from "@/api/admin-infra";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { useToast } from "@/components/ui/Toast";

function formatLaneTitle(lane: string): string {
  switch (lane) {
    case "checkout":
      return "Checkout & Cart Write";
    case "cart_read":
      return "Cart Read";
    case "payment_webhook":
      return "Payment Webhooks";
    case "media":
      return "Media & Uploads";
    case "listings":
      return "Catalog & Listings";
    case "microapp_sandbox":
      return "Micro-App Sandbox";
    case "messages":
      return "Chat & Messaging";
    case "streaming":
      return "Live SSE & Streams";
    case "control_plane":
      return "Control Plane";
    default:
      return lane;
  }
}

const CIRCUIT_TONE_MAP: Record<AdminWorkloadLaneSnapshot["circuit_state"], "success" | "warning" | "destructive"> = {
  open: "destructive",
  half_open: "warning",
  closed: "success",
};

function circuitTone(state: AdminWorkloadLaneSnapshot["circuit_state"]): "success" | "warning" | "destructive" {
  return CIRCUIT_TONE_MAP[state] ?? "success";
}

const CIRCUIT_LABEL_MAP: Record<AdminWorkloadLaneSnapshot["circuit_state"], string> = {
  open: "Circuit Open",
  half_open: "Half-Open Probe",
  closed: "Healthy",
};

function circuitLabel(state: AdminWorkloadLaneSnapshot["circuit_state"]): string {
  return CIRCUIT_LABEL_MAP[state] ?? "Healthy";
}

function formatMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "0 ms";
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)} s`;
  return `${Math.round(ms)} ms`;
}

interface AdminWorkloadLanesPanelProps {
  workload?: AdminWorkloadCoordinationBundle;
  canWriteOps: boolean;
  onReconciled?: () => void;
}

export function AdminWorkloadLanesPanel({
  workload,
  canWriteOps,
  onReconciled,
}: AdminWorkloadLanesPanelProps) {
  const { toast } = useToast();
  const [reconcilingKey, setReconcilingKey] = useState<string | null>(null);
  const [showAudit, setShowAudit] = useState(false);

  if (!workload || !Array.isArray(workload.lanes) || workload.lanes.length === 0) {
    return null;
  }

  const { lanes, reconciliation, recent_audit_events = [] } = workload;

  async function handleReconcile(workKey: string) {
    setReconcilingKey(workKey);
    try {
      await reconcileAdminUncertainWork(workKey, "operator_reconciled_from_admin_console");
      toast({
        kind: "success",
        title: "Uncertain work reconciled",
        description: `Cleared UncertainCompletion hold for ${workKey}.`,
      });
      onReconciled?.();
    } catch (err) {
      toast({
        kind: "error",
        title: "Reconciliation failed",
        description: err instanceof Error ? err.message : "Could not reconcile work key.",
      });
    } finally {
      setReconcilingKey(null);
    }
  }

  return (
    <Card>
      <CardHeader
        title="Adaptive Workload Lanes & Work Coordination"
        description="9 isolated Gradient2 + AIMD concurrency bulkheads paired with fenced idempotency replay, StartToCloseTimeout guards, and SHA-256 hash-chained audit reconciliation."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={reconciliation.audit_chain_healthy ? "success" : "destructive"}>
              <ShieldCheck className="mr-1 h-3 w-3" aria-hidden="true" />
              {reconciliation.audit_chain_healthy ? "SHA-256 Chain Verified" : "Audit Chain Alert"}
            </Badge>
            {reconciliation.uncertain_items_count > 0 && (
              <Badge tone="warning">
                <AlertTriangle className="mr-1 h-3 w-3" aria-hidden="true" />
                {reconciliation.uncertain_items_count} Uncertain
              </Badge>
            )}
          </div>
        }
      />
      <CardBody className="space-y-5">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-lg border border-border/60 bg-surface-subtle/50 p-3">
            <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Verified Receipts
            </div>
            <div className="mt-1 text-lg font-semibold tabular-nums">
              {reconciliation.verified_total.toLocaleString()}
            </div>
            <div className="text-[11px] text-muted-foreground">
              {reconciliation.verified_receipts_cached} live cached
            </div>
          </div>
          <div className="rounded-lg border border-border/60 bg-surface-subtle/50 p-3">
            <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Idempotent Replays
            </div>
            <div className="mt-1 text-lg font-semibold tabular-nums">
              {reconciliation.replayed_total.toLocaleString()}
            </div>
            <div className="text-[11px] text-muted-foreground">zero duplicate writes</div>
          </div>
          <div className="rounded-lg border border-border/60 bg-surface-subtle/50 p-3">
            <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Single-Flight Joined
            </div>
            <div className="mt-1 text-lg font-semibold tabular-nums">
              {reconciliation.coalesced_total.toLocaleString()}
            </div>
            <div className="text-[11px] text-muted-foreground">in-flight coalesced</div>
          </div>
          <div className="rounded-lg border border-border/60 bg-surface-subtle/50 p-3">
            <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Stale Fence Blocks
            </div>
            <div className="mt-1 text-lg font-semibold tabular-nums">
              {reconciliation.stale_commits_rejected.toLocaleString()}
            </div>
            <div className="text-[11px] text-muted-foreground">ABA & stale commits</div>
          </div>
          <div className="rounded-lg border border-border/60 bg-surface-subtle/50 p-3">
            <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Timeouts / Uncertain
            </div>
            <div className="mt-1 text-lg font-semibold tabular-nums">
              {reconciliation.timeouts_total} / {reconciliation.uncertain_total}
            </div>
            <div className="text-[11px] text-muted-foreground">
              {reconciliation.uncertain_reconciled_total} reconciled
            </div>
          </div>
          <div className="rounded-lg border border-border/60 bg-surface-subtle/50 p-3">
            <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              Audit Head Hash
            </div>
            <div
              className="mt-1 truncate font-mono text-xs font-medium"
              title={reconciliation.audit_head_hash}
            >
              {reconciliation.audit_head_hash.slice(0, 12)}…
            </div>
            <div className="text-[11px] text-muted-foreground">
              {reconciliation.audit_event_count} chained events
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {lanes.map((lane) => {
            const limit = Math.max(1, lane.effective_global_limit || lane.max_global || 1);
            const pct = Math.min(100, Math.round((lane.active_global / limit) * 100));
            const shedTotal = lane.rejected_global_total + lane.rejected_tenant_total;
            return (
              <div
                key={lane.lane}
                className="rounded-xl border border-border/70 bg-surface p-3.5 shadow-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Layers className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    <span className="truncate text-sm font-semibold">
                      {formatLaneTitle(lane.lane)}
                    </span>
                  </div>
                  <Badge tone={circuitTone(lane.circuit_state)}>
                    {circuitLabel(lane.circuit_state)}
                  </Badge>
                </div>

                <div className="mt-3">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>
                      In-flight:{" "}
                      <strong className="font-mono text-foreground">{lane.active_global}</strong> /{" "}
                      <strong className="font-mono text-foreground">{limit}</strong>{" "}
                      <span className="text-[11px]">(max {lane.max_global})</span>
                    </span>
                    <span className="font-mono">{pct}%</span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={`${formatLaneTitle(lane.lane)} lane utilization`}
                    aria-valuenow={pct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle"
                  >
                    <div
                      className={`h-full transition-all ${
                        lane.circuit_state === "open"
                          ? "bg-destructive"
                          : pct >= 80
                            ? "bg-amber-500"
                            : "bg-primary"
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-3 gap-2 text-[11px]">
                  <div>
                    <div className="text-muted-foreground">RTT base / p95</div>
                    <div className="font-mono font-medium">
                      {formatMs(lane.baseline_rtt_ms)} / {formatMs(lane.current_p95_ms)}
                    </div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Admitted / Shed</div>
                    <div className="font-mono font-medium">
                      {lane.admitted_total.toLocaleString()} / {shedTotal.toLocaleString()}
                    </div>
                  </div>
                  <div>
                    <div className="text-muted-foreground">Fail % / Trips</div>
                    <div className="font-mono font-medium">
                      {lane.failure_rate_pct.toFixed(1)}% / {lane.circuit_trips_total}
                    </div>
                  </div>
                </div>

                {lane.last_adjustment_reason && (
                  <div className="mt-2 truncate rounded bg-surface-subtle/70 px-2 py-1 font-mono text-[10px] text-muted-foreground">
                    AIMD: {lane.last_adjustment_reason}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {reconciliation.uncertain_keys.length > 0 && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-amber-700 dark:text-amber-300">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              Uncertain External-Mutating Items Pending Reconciliation
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Blind retries are blocked for these keys after timeout so external side effects
              (such as payment charges) cannot duplicate. Confirm external status, then clear.
            </p>
            <div className="mt-3 space-y-2">
              {reconciliation.uncertain_keys.map((key) => (
                <div
                  key={key}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 bg-surface px-3 py-2"
                >
                  <code className="break-all text-xs">{key}</code>
                  {canWriteOps && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={reconcilingKey !== null}
                      onClick={() => void handleReconcile(key)}
                    >
                      <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                      {reconcilingKey === key ? "Reconciling…" : "Reconcile & Clear"}
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {recent_audit_events.length > 0 && (
          <div className="border-t border-border/60 pt-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                Recent Hash-Chained Work Audit Events ({recent_audit_events.length})
              </div>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setShowAudit((v) => !v)}
              >
                <Activity className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                {showAudit ? "Hide Audit Log" : "Inspect Audit Log"}
              </Button>
            </div>
            {showAudit && (
              <div className="mt-3 overflow-x-auto rounded-lg border border-border/60">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-subtle/60 text-[11px] uppercase text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2">Seq</th>
                      <th className="px-3 py-2">Lane</th>
                      <th className="px-3 py-2">Event</th>
                      <th className="px-3 py-2">State</th>
                      <th className="px-3 py-2">Work Key</th>
                      <th className="px-3 py-2">Chain Hash</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50 font-mono">
                    {recent_audit_events.slice(0, 12).map((ev) => (
                      <tr key={ev.seq}>
                        <td className="px-3 py-1.5">#{ev.seq}</td>
                        <td className="px-3 py-1.5">{ev.lane}</td>
                        <td className="px-3 py-1.5">{ev.action}</td>
                        <td className="px-3 py-1.5">{ev.state}</td>
                        <td className="max-w-[200px] truncate px-3 py-1.5" title={ev.work_key}>
                          {ev.work_key}
                        </td>
                        <td className="px-3 py-1.5 text-muted-foreground" title={ev.chain_hash}>
                          {ev.chain_hash.slice(0, 12)}…
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
