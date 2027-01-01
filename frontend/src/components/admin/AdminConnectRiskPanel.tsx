// [LAYER: UI]
import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Fingerprint,
  RefreshCw,
  ShieldAlert,
  ShieldBan,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import {
  applyAdminConnectRiskDecision,
  listAdminConnectRiskQueue,
  removeAdminConnectRiskFingerprint,
  triggerAdminConnectRiskScan,
} from "@/api/admin";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input, Select } from "@/components/ui/Input";
import { EmptyState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { formatDateTime } from "@/lib/format";
import type {
  AdminConnectRiskQueueItem,
  AdminConnectRiskQueueResponse,
  ConnectRiskOverrideAction,
} from "@/types/galx";

interface AdminConnectRiskPanelProps {
  canWrite: boolean;
}

export function AdminConnectRiskPanel({ canWrite }: AdminConnectRiskPanelProps) {
  const { toast } = useToast();
  const [queue, setQueue] = useState<AdminConnectRiskQueueResponse | null>(null);
  const [decisionFilter, setDecisionFilter] = useState<string>("all");
  const [searchText, setSearchText] = useState<string>("");
  const [reasonDraft, setReasonDraft] = useState<string>("");
  const [expandedTenantId, setExpandedTenantId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listAdminConnectRiskQueue({
        decision: decisionFilter,
        q: searchText,
      });
      setQueue(res);
    } catch (err) {
      toast({
        kind: "error",
        title: "Failed to load Connect Radar risk queue",
        description: err instanceof Error ? err.message : "Request failed",
      });
    } finally {
      setLoading(false);
    }
  }, [decisionFilter, searchText, toast]);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  async function handleRescan(tenantId: string) {
    setBusyKey(`scan:${tenantId}`);
    try {
      const a = await triggerAdminConnectRiskScan(tenantId);
      toast({
        kind: "info",
        title: `Rescanned ${tenantId}`,
        description: `Decision: ${a.decision} (risk ${a.risk_score}/100, ${a.findings.length} finding(s))`,
      });
      await loadQueue();
    } catch (err) {
      toast({
        kind: "error",
        title: "Rescan failed",
        description: err instanceof Error ? err.message : "Request failed",
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDecision(
    item: AdminConnectRiskQueueItem,
    action: ConnectRiskOverrideAction,
  ) {
    const reason =
      reasonDraft.trim().length >= 4
        ? reasonDraft.trim()
        : `Admin underwriter ${action.replace(/_/g, " ")} via Billing Console`;
    setBusyKey(`${action}:${item.tenant_id}`);
    try {
      const res = await applyAdminConnectRiskDecision(item.tenant_id, {
        action,
        reason,
        expires_in_days: action === "approve_override" ? 90 : undefined,
        propagate_fingerprints: action === "block" || action === "quarantine",
      });
      toast({
        kind: "success",
        title: `Applied ${action.replace(/_/g, " ")} to ${item.tenant_id}`,
        description: `Decision=${res.assessment.decision}, risk=${res.assessment.risk_score}/100${
          res.propagated_fingerprints > 0
            ? ` · ${res.propagated_fingerprints} fraud fingerprint(s) propagated`
            : ""
        }`,
      });
      setReasonDraft("");
      await loadQueue();
    } catch (err) {
      toast({
        kind: "error",
        title: "Underwriter action failed",
        description: err instanceof Error ? err.message : "Request failed",
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleRemoveFingerprint(hash: string) {
    setBusyKey(`fp:${hash}`);
    try {
      await removeAdminConnectRiskFingerprint(hash);
      toast({
        kind: "success",
        title: "Removed risk fingerprint",
        description: `Fingerprint ${hash.slice(0, 12)}… removed from cross-tenant blocklist.`,
      });
      await loadQueue();
    } catch (err) {
      toast({
        kind: "error",
        title: "Failed to remove fingerprint",
        description: err instanceof Error ? err.message : "Request failed",
      });
    } finally {
      setBusyKey(null);
    }
  }

  const summary = queue?.summary;

  return (
    <Card>
      <CardHeader
        title="Stripe Radar Pre-Screen & Connect Risk Queue"
        description="Pre-emptive 7-pillar underwriting gate protecting the platform Stripe account from high-risk connected merchants, Radar EFW contagion, and Sybil respawn."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={(summary?.quarantined ?? 0) > 0 ? "destructive" : "success"}>
              Quarantined: {summary?.quarantined ?? 0}
            </Badge>
            <Button
              type="button"
              size="sm"
              variant="outline"
              loading={loading}
              onClick={() => void loadQueue()}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Refresh Queue
            </Button>
          </div>
        }
      />
      <CardBody className="space-y-4 text-xs">
        {/* KPI Strip */}
        <div className="grid gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-lg border border-border bg-background-lighter p-2.5">
            <div className="text-[11px] text-muted-foreground">Screened</div>
            <div className="mt-0.5 font-mono text-base font-bold text-foreground">
              {summary?.total_screened ?? 0}
            </div>
          </div>
          <div className="rounded-lg border border-border bg-background-lighter p-2.5">
            <div className="text-[11px] text-muted-foreground">Blocked Pre-Connect</div>
            <div className="mt-0.5 font-mono text-base font-bold text-destructive">
              {summary?.blocked ?? 0}
            </div>
          </div>
          <div className="rounded-lg border border-border bg-background-lighter p-2.5">
            <div className="text-[11px] text-muted-foreground">Manual Review</div>
            <div className="mt-0.5 font-mono text-base font-bold text-amber-600 dark:text-amber-400">
              {summary?.manual_review ?? 0}
            </div>
          </div>
          <div className="rounded-lg border border-border bg-background-lighter p-2.5">
            <div className="text-[11px] text-muted-foreground">Radar EFWs</div>
            <div className="mt-0.5 font-mono text-base font-bold text-foreground">
              {summary?.total_radar_efw ?? 0}
            </div>
          </div>
          <div className="rounded-lg border border-border bg-background-lighter p-2.5">
            <div className="text-[11px] text-muted-foreground">Disputes</div>
            <div className="mt-0.5 font-mono text-base font-bold text-foreground">
              {summary?.total_disputes ?? 0}
            </div>
          </div>
          <div className="rounded-lg border border-border bg-background-lighter p-2.5">
            <div className="text-[11px] text-muted-foreground">Fraud Fingerprints</div>
            <div className="mt-0.5 font-mono text-base font-bold text-foreground">
              {summary?.active_fingerprints ?? 0}
            </div>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label="Filter Connect risk decision"
            value={decisionFilter}
            onChange={(e) => setDecisionFilter(e.target.value)}
            className="w-44"
          >
            <option value="all">All Dispositions</option>
            <option value="block">Blocked</option>
            <option value="manual_review">Manual Review</option>
            <option value="quarantined">Radar Quarantined</option>
            <option value="allow_monitored">Allow (Monitored)</option>
            <option value="allow">Allow (Clean)</option>
          </Select>
          <Input
            aria-label="Search tenant, email, or Stripe account"
            placeholder="Search tenant, email, country, or acct_…"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            className="max-w-xs"
          />
          {canWrite && (
            <Input
              aria-label="Underwriter audit reason"
              placeholder="Audit reason for override / block / quarantine…"
              value={reasonDraft}
              onChange={(e) => setReasonDraft(e.target.value)}
              className="max-w-sm"
            />
          )}
        </div>

        {/* Merchant Queue Table */}
        {!queue?.items.length ? (
          <EmptyState
            title="No screened Connect workspaces matching filter"
            description="Pre-Connect eligibility assessments and Stripe Radar alerts appear here automatically."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border text-muted-foreground">
                <tr>
                  <th scope="col" className="py-2 pr-3 font-medium">Workspace</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Disposition</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Score</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Top Findings</th>
                  <th scope="col" className="py-2 pr-3 font-medium">Evaluated</th>
                  <th scope="col" className="py-2 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {queue.items.map((item) => {
                  const a = item.assessment;
                  const expanded = expandedTenantId === item.tenant_id;
                  const tone =
                    item.quarantined || a.decision === "block"
                      ? "destructive"
                      : a.decision === "manual_review"
                        ? "warning"
                        : a.decision === "allow_monitored"
                          ? "primary"
                          : "success";
                  return (
                    <tr key={item.tenant_id} className="align-top">
                      <td className="py-2.5 pr-3">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedTenantId(expanded ? null : item.tenant_id)
                          }
                          className="text-left font-medium text-foreground hover:underline"
                        >
                          {item.tenant_name || item.tenant_id}
                        </button>
                        <div className="font-mono text-[11px] text-muted-foreground">
                          {item.tenant_id} · {a.country}
                          {item.owner_email ? ` · ${item.owner_email}` : ""}
                        </div>
                        {item.connect_account_id && (
                          <div className="font-mono text-[11px] text-muted-foreground">
                            {item.connect_account_id}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="flex flex-wrap gap-1">
                          <Badge tone={tone}>{a.decision.replace(/_/g, " ")}</Badge>
                          {item.quarantined && <Badge tone="destructive">Quarantined</Badge>}
                          {a.override_applied && <Badge tone="primary">Override</Badge>}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 font-mono font-semibold">
                        {a.risk_score}/100
                      </td>
                      <td className="py-2.5 pr-3 max-w-xs">
                        {a.findings.length === 0 ? (
                          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            All pillars clear
                          </span>
                        ) : (
                          <div className="space-y-1">
                            {a.findings.slice(0, expanded ? 12 : 2).map((f) => (
                              <div key={f.code} className="text-[11px]">
                                <span className="font-mono font-semibold text-foreground">
                                  {f.code}
                                </span>
                                {expanded && (
                                  <span className="block text-muted-foreground">
                                    {f.summary}
                                  </span>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-muted-foreground whitespace-nowrap">
                        {formatDateTime(a.evaluated_at)}
                      </td>
                      <td className="py-2.5">
                        <div className="flex flex-wrap gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={!canWrite || busyKey !== null}
                            loading={busyKey === `scan:${item.tenant_id}`}
                            onClick={() => void handleRescan(item.tenant_id)}
                          >
                            <RefreshCw className="h-3 w-3" aria-hidden="true" />
                            Scan
                          </Button>
                          {a.decision !== "allow" && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={!canWrite || busyKey !== null}
                              loading={busyKey === `approve_override:${item.tenant_id}`}
                              onClick={() => void handleDecision(item, "approve_override")}
                            >
                              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                              Approve
                            </Button>
                          )}
                          {!item.quarantined ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={!canWrite || busyKey !== null}
                              loading={busyKey === `quarantine:${item.tenant_id}`}
                              onClick={() => void handleDecision(item, "quarantine")}
                            >
                              <ShieldBan className="h-3 w-3" aria-hidden="true" />
                              Quarantine
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={!canWrite || busyKey !== null}
                              loading={busyKey === `clear_override:${item.tenant_id}`}
                              onClick={() => void handleDecision(item, "clear_override")}
                            >
                              <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                              Clear
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Active Cross-Tenant Fraud-Ring Fingerprints */}
        {queue && queue.fingerprints.length > 0 && (
          <div className="space-y-2 border-t border-border pt-3">
            <div className="flex items-center gap-2 font-semibold text-foreground">
              <Fingerprint className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>
                Active Negative-List Sybil Fingerprints ({queue.fingerprints.length})
              </span>
            </div>
            <div className="grid gap-2 md:grid-cols-2">
              {queue.fingerprints.slice(0, 12).map((fp) => (
                <div
                  key={`${fp.kind}:${fp.hash}`}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background-lighter px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Badge tone="destructive">{fp.kind}</Badge>
                      <span className="truncate font-mono text-[11px] text-foreground">
                        {fp.hash.slice(0, 16)}…
                      </span>
                    </div>
                    <div className="truncate text-[11px] text-muted-foreground">
                      From {fp.source_tenant_id} · {fp.reason}
                    </div>
                  </div>
                  {canWrite && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      aria-label={`Remove fingerprint ${fp.hash.slice(0, 10)}`}
                      disabled={busyKey !== null}
                      loading={busyKey === `fp:${fp.hash}`}
                      onClick={() => void handleRemoveFingerprint(fp.hash)}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
