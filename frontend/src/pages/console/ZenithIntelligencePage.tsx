// [LAYER: UI]
import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Bot,
  Check,
  Cpu,
  FlaskConical,
  Globe,
  Mail,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import {
  authorizeOperatorTask,
  createExperiment,
  createMarketingWorkflow,
  evaluateExperiment,
  getZenithTelemetry,
  listExperiments,
  listMarketingWorkflows,
  listOperatorTasks,
  remediateSeo,
  runSeoAudit,
  submitOperatorTask,
  triggerMarketingWorkflow,
  updateMarketingConsent,
  type ConversionExperiment,
  type CreateExperimentPayload,
  type CreateMarketingWorkflowPayload,
  type ExecutionPosture,
  type MarketingConsentRecord,
  type MarketingDeliveryReceipt,
  type MarketingWorkflow,
  type OperatorTask,
  type SeoAuditReport,
  type SeoRemediationPayload,
  type SeoRemediationResult,
  type UpdateMarketingConsentPayload,
  type ZenithTelemetrySnapshot,
} from "@/api/zenith-intel";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { KpiGridSkeleton } from "@/components/ui/Skeleton";
import { ErrorState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import { canMutateZenithIntelligence } from "@/lib/tenant-access";
import { NoStoreState } from "./NoStoreState";
import { ZenithReceiptCard } from "./ZenithReceiptCard";
import {
  ZenithConversionPanel,
  ZenithMarketingPanel,
  ZenithSeoGeoPanel,
} from "./ZenithSpecialistsPanels";

type ZenithTab = "operator" | "conversion" | "marketing" | "seo_geo";

const POSTURE_OPTIONS: Array<{ value: ExecutionPosture; label: string; note: string }> = [
  { value: "Plan", label: "Plan (Read-Only)", note: "Observe + diagnose only; never mutates state." },
  { value: "Ask", label: "Ask (Explicit Approval)", note: "Proposes bounded commands; requires authorize." },
  { value: "AcceptEdits", label: "AcceptEdits", note: "Applies low-risk metadata edits with verification." },
  { value: "AutoReview", label: "AutoReview", note: "Bounded auto-execution with post-mutation readback." },
];

export function ZenithIntelligencePage() {
  const { activeStore, activeSlug, principal } = useAuth();
  const { t, formatNumber } = useI18n();
  const { toast } = useToast();
  const canMutate = canMutateZenithIntelligence(principal);

  const [tab, setTab] = useState<ZenithTab>("operator");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [telemetry, setTelemetry] = useState<ZenithTelemetrySnapshot | null>(null);
  const [tasks, setTasks] = useState<OperatorTask[]>([]);
  const [experiments, setExperiments] = useState<ConversionExperiment[]>([]);
  const [workflows, setWorkflows] = useState<MarketingWorkflow[]>([]);
  const [consentRecords, setConsentRecords] = useState<MarketingConsentRecord[]>([]);
  const [latestDeliveries, setLatestDeliveries] = useState<MarketingDeliveryReceipt[]>([]);
  const [seoAudit, setSeoAudit] = useState<SeoAuditReport | null>(null);
  const [seoRemediation, setSeoRemediation] = useState<SeoRemediationResult | null>(null);

  const [objective, setObjective] = useState("");
  const [posture, setPosture] = useState<ExecutionPosture>("Ask");

  const loadAll = useCallback(async () => {
    if (!activeStore || !activeSlug) return;
    setLoading(true);
    setError(null);
    try {
      const [telRes, taskRes, expRes, wfRes] = await Promise.all([
        getZenithTelemetry(activeSlug).catch(() => null),
        listOperatorTasks(activeSlug).catch(() => ({ tasks: [] })),
        listExperiments(activeSlug).catch(() => ({ experiments: [] })),
        listMarketingWorkflows(activeSlug).catch(() => ({ workflows: [], consent_records: [] })),
      ]);
      setTelemetry(telRes?.telemetry ?? null);
      setTasks(taskRes.tasks ?? []);
      setExperiments(expRes.experiments ?? []);
      setWorkflows(wfRes.workflows ?? []);
      setConsentRecords(wfRes.consent_records ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load Zenith Intelligence state");
    } finally {
      setLoading(false);
    }
  }, [activeStore, activeSlug]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  if (!activeStore || !activeSlug) {
    return <NoStoreState />;
  }

  async function handleSubmitObjective(e: React.FormEvent) {
    e.preventDefault();
    if (!activeSlug || !canMutate || !objective.trim()) return;
    setBusyId("submit-objective");
    try {
      const res = await submitOperatorTask(activeSlug, {
        objective: objective.trim(),
        posture,
      });
      setTasks((prev) => [res.task, ...prev.filter((t) => t.task_id !== res.task.task_id)]);
      setObjective("");
      toast({
        kind: "success",
        title: "Operator task created",
        description: `Posture ${res.task.posture} · ${res.task.findings.length} finding(s), ${res.task.recommendations.length} recommendation(s).`,
      });
      const tel = await getZenithTelemetry(activeSlug).catch(() => null);
      if (tel) setTelemetry(tel.telemetry);
    } catch (err) {
      toast({
        kind: "error",
        title: "Operator task failed",
        description: err instanceof Error ? err.message : "Unable to submit objective",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleAuthorizeTask(taskId: string, approve: boolean) {
    if (!activeSlug || !canMutate) return;
    setBusyId(taskId);
    try {
      const idempotencyKey = `auth_${taskId}_${approve ? "yes" : "no"}`;
      const res = await authorizeOperatorTask(activeSlug, taskId, {
        approve,
        idempotency_key: idempotencyKey,
      });
      setTasks((prev) => prev.map((t) => (t.task_id === taskId ? res.task : t)));
      toast({
        kind: approve ? "success" : "info",
        title: approve ? "Action authorized & executed" : "Action rejected",
        description: res.receipt
          ? `Receipt ${res.receipt.receipt_id}: ${res.receipt.verified_status} (${res.receipt.duration_ms}ms)`
          : `Task status: ${res.task.status}`,
      });
      const tel = await getZenithTelemetry(activeSlug).catch(() => null);
      if (tel) setTelemetry(tel.telemetry);
    } catch (err) {
      toast({
        kind: "error",
        title: "Authorization failed",
        description: err instanceof Error ? err.message : "Execution boundary rejected action",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateExperiment(payload: CreateExperimentPayload) {
    if (!activeSlug || !canMutate) return;
    setBusyId("create-experiment");
    try {
      const res = await createExperiment(activeSlug, payload);
      setExperiments((prev) => [res.experiment, ...prev]);
      toast({ kind: "success", title: "Experiment created", description: res.experiment.name });
    } catch (err) {
      toast({
        kind: "error",
        title: "Experiment creation failed",
        description: err instanceof Error ? err.message : "Could not create experiment",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleEvaluateExperiment(experimentId: string) {
    if (!activeSlug || !canMutate) return;
    setBusyId(experimentId);
    try {
      const res = await evaluateExperiment(activeSlug, experimentId);
      setExperiments((prev) =>
        prev.map((e) =>
          e.experiment_id === experimentId
            ? { ...res.experiment, latest_evaluation: res.evaluation }
            : e,
        ),
      );
      toast({
        kind: res.evaluation.srm_detected ? "error" : "info",
        title: "Statistical evaluation updated",
        description: `Status: ${res.evaluation.stopping_status} (p=${res.evaluation.p_value.toFixed(4)})`,
      });
    } catch (err) {
      toast({
        kind: "error",
        title: "Evaluation failed",
        description: err instanceof Error ? err.message : "Could not evaluate experiment",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateWorkflow(payload: CreateMarketingWorkflowPayload) {
    if (!activeSlug || !canMutate) return;
    setBusyId("create-workflow");
    try {
      const res = await createMarketingWorkflow(activeSlug, payload);
      setWorkflows((prev) => [res.workflow, ...prev]);
      toast({ kind: "success", title: "Workflow saved", description: res.workflow.name });
    } catch (err) {
      toast({
        kind: "error",
        title: "Workflow creation failed",
        description: err instanceof Error ? err.message : "Could not create workflow",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleTriggerWorkflow(workflowId: string, recipientEmails: string[]) {
    if (!activeSlug || !canMutate) return;
    setBusyId(workflowId);
    try {
      const res = await triggerMarketingWorkflow(activeSlug, workflowId, {
        idempotency_key: `wf_${workflowId}_${Date.now()}`,
        recipient_emails: recipientEmails.length > 0 ? recipientEmails : undefined,
      });
      setWorkflows((prev) => prev.map((w) => (w.workflow_id === workflowId ? res.workflow : w)));
      setLatestDeliveries(res.deliveries ?? []);
      toast({
        kind: "info",
        title: "Workflow executed",
        description: `${res.deliveries.length} delivery receipt(s) recorded.`,
      });
    } catch (err) {
      toast({
        kind: "error",
        title: "Workflow trigger failed",
        description: err instanceof Error ? err.message : "Could not trigger workflow",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleUpdateConsent(payload: UpdateMarketingConsentPayload) {
    if (!activeSlug || !canMutate) return;
    setBusyId("update-consent");
    try {
      const res = await updateMarketingConsent(activeSlug, payload);
      setConsentRecords((prev) => [
        res.consent,
        ...prev.filter((r) => r.customer_email !== res.consent.customer_email),
      ]);
      toast({
        kind: "success",
        title: "Consent updated",
        description: `${res.consent.customer_email} → ${res.consent.status}`,
      });
    } catch (err) {
      toast({
        kind: "error",
        title: "Consent update failed",
        description: err instanceof Error ? err.message : "Could not update consent",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleRunSeoAudit() {
    if (!activeSlug) return;
    setBusyId("seo-audit");
    try {
      const res = await runSeoAudit(activeSlug);
      setSeoAudit(res.audit);
      toast({
        kind: "info",
        title: "SEO / GEO audit complete",
        description: `Score ${res.audit.score}/100 across ${res.audit.products_audited} product(s).`,
      });
    } catch (err) {
      toast({
        kind: "error",
        title: "SEO audit failed",
        description: err instanceof Error ? err.message : "Could not run audit",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleRemediateSeo(payload: SeoRemediationPayload) {
    if (!activeSlug || !canMutate) return;
    setBusyId("seo-remediate");
    try {
      const res = await remediateSeo(activeSlug, {
        ...payload,
        idempotency_key: payload.idempotency_key || `seo_${payload.product_id}_${Date.now()}`,
      });
      setSeoRemediation(res);
      toast({
        kind: res.receipt.verified_status === "verified" ? "success" : "info",
        title: "SEO remediation processed",
        description: `Receipt ${res.receipt.receipt_id}: ${res.receipt.verified_status}`,
      });
    } catch (err) {
      toast({
        kind: "error",
        title: "SEO remediation failed",
        description: err instanceof Error ? err.message : "Could not apply SEO remediation",
      });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("console.ext.zenith.title")}
        description={t("console.ext.zenith.subtitle")}
        actions={
          <Button variant="outline" size="sm" onClick={() => void loadAll()} loading={loading}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {t("console.ext.common.refresh")}
          </Button>
        }
      />

      {!canMutate && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-lg border border-amber-300/60 bg-amber-50/70 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-900 dark:text-amber-200"
        >
          <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            <strong>Read-only access:</strong> Your role can inspect Zenith evidence, experiments,
            audits, and verification receipts, but write and authorization actions require{" "}
            <code className="font-mono">accounts:write</code>.
          </span>
        </div>
      )}

      {error && <ErrorState title={t("common.errorTitle")} message={error} onRetry={() => void loadAll()} />}

      {/* Live Telemetry Bar */}
      {loading && !telemetry ? (
        <KpiGridSkeleton count={4} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardBody className="py-3">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Deterministic-First Rate</span>
                <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
              </div>
              <div className="mt-1 text-xl font-bold">
                {telemetry ? `${formatNumber(Math.round(telemetry.deterministic_hit_rate * 100))}%` : "—"}
              </div>
              <div className="text-[11px] font-mono text-muted-foreground">
                {telemetry ? `${formatNumber(telemetry.verified_operations)}/${formatNumber(telemetry.total_operations)} verified ops` : "awaiting telemetry"}
              </div>
            </CardBody>
          </Card>
          <Card>
            <CardBody className="py-3">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Verified-Op Latency</span>
                <Activity className="h-3.5 w-3.5" aria-hidden="true" />
              </div>
              <div className="mt-1 text-xl font-bold">
                {telemetry ? `${formatNumber(telemetry.latency_p50_ms)}ms / ${formatNumber(telemetry.latency_p95_ms)}ms` : "—"}
              </div>
              <div className="text-[11px] font-mono text-muted-foreground">p50 / p95 · epoch {telemetry?.ops_epoch ?? 0}</div>
            </CardBody>
          </Card>
          <Card>
            <CardBody className="py-3">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Safety & Loop Breakers</span>
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
              </div>
              <div className="mt-1 text-xl font-bold">
                {telemetry ? `${formatNumber(telemetry.loop_breaker_trips)} trips` : "—"}
              </div>
              <div className="text-[11px] font-mono text-muted-foreground">
                {telemetry ? `${formatNumber(telemetry.srm_halts)} SRM halts · ${formatNumber(telemetry.suppressed_deliveries)} suppressed` : "0 halts"}
              </div>
            </CardBody>
          </Card>
          <Card>
            <CardBody className="py-3">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Model Token Budget</span>
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              </div>
              <div className="mt-1 text-xl font-bold">
                {telemetry ? `${formatNumber(telemetry.total_prompt_tokens + telemetry.total_completion_tokens)} tok` : "—"}
              </div>
              <div className="text-[11px] font-mono text-muted-foreground">
                {telemetry ? `${formatNumber(telemetry.llm_calls_total)} LLM call(s)` : "0 LLM calls"}
              </div>
            </CardBody>
          </Card>
        </div>
      )}

      {/* Capability Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-border pb-2" role="tablist" aria-label="Zenith capabilities">
        {(
          [
            { id: "operator", label: "AI Operator", icon: Bot },
            { id: "conversion", label: "Conversion & A/B", icon: FlaskConical },
            { id: "marketing", label: "Marketing Automation", icon: Mail },
            { id: "seo_geo", label: "SEO / GEO", icon: Globe },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                active
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: AI Commerce Operator */}
      {tab === "operator" && (
        <div className="space-y-4">
          {canMutate && (
            <Card>
              <CardHeader title="Submit Bounded Operator Objective" />
              <CardBody>
                <form onSubmit={handleSubmitObjective} className="space-y-3">
                  <label className="block space-y-1 text-xs">
                    <span className="font-medium">Commerce Objective</span>
                    <textarea
                      required
                      rows={2}
                      value={objective}
                      onChange={(e) => setObjective(e.target.value)}
                      placeholder="Audit catalog SEO metadata, detect checkout conversion drop-offs, and propose bounded actions..."
                      className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                    />
                  </label>
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <label className="space-y-1 text-xs min-w-[240px]">
                      <span className="font-medium">Execution Posture</span>
                      <select
                        value={posture}
                        onChange={(e) => setPosture(e.target.value as ExecutionPosture)}
                        className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                      >
                        {POSTURE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <Button type="submit" size="sm" loading={busyId === "submit-objective"}>
                      Run Bounded Plan
                    </Button>
                  </div>
                </form>
              </CardBody>
            </Card>
          )}

          {tasks.length === 0 ? (
            <Card>
              <CardBody className="py-8 text-center text-sm text-muted-foreground">
                No Operator tasks yet. Submit an objective to assemble fresh store evidence and bounded specialist plans.
              </CardBody>
            </Card>
          ) : (
            <div className="space-y-3">
              {tasks.map((task) => {
                const awaitingAuth =
                  task.status === "awaiting_authorization" ||
                  (task.status === "planned" && task.recommendations.length > 0 && !task.receipt);
                return (
                  <Card key={task.task_id}>
                    <CardBody className="space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold">{task.objective}</span>
                            <Badge tone="primary">{task.posture}</Badge>
                            <Badge
                              tone={
                                task.status === "verified"
                                  ? "success"
                                  : task.status === "failed" || task.status === "rejected"
                                    ? "destructive"
                                    : "neutral"
                              }
                            >
                              {task.status}
                            </Badge>
                          </div>
                          <div className="text-[11px] font-mono text-muted-foreground">
                            task={task.task_id}
                            {task.evidence ? ` · evidence_epoch=${task.evidence.ops_epoch}` : ""}
                            {typeof task.llm_calls_used === "number" ? ` · llm_calls=${task.llm_calls_used}` : ""}
                            {typeof task.hop_count === "number" ? ` · hops=${task.hop_count}` : ""}
                          </div>
                        </div>

                        {canMutate && awaitingAuth && (
                          <div className="flex items-center gap-2">
                            <Button
                              size="sm"
                              loading={busyId === task.task_id}
                              onClick={() => void handleAuthorizeTask(task.task_id, true)}
                            >
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              Authorize & Execute
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              loading={busyId === task.task_id}
                              onClick={() => void handleAuthorizeTask(task.task_id, false)}
                            >
                              <X className="h-3.5 w-3.5" aria-hidden="true" />
                              Reject
                            </Button>
                          </div>
                        )}
                      </div>

                      {task.findings.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-xs font-medium text-muted-foreground">
                            Specialist Findings ({task.findings.length})
                          </div>
                          <div className="grid gap-2 sm:grid-cols-2">
                            {task.findings.map((f) => (
                              <div key={f.finding_id} className="rounded-md border border-border p-2.5 text-xs space-y-1">
                                <div className="flex items-center gap-1.5">
                                  <Badge tone="neutral">{f.capability}</Badge>
                                  <Badge tone={f.severity === "high" || f.severity === "critical" ? "destructive" : "warning"}>
                                    {f.severity}
                                  </Badge>
                                  <span className="font-medium text-foreground">{f.title}</span>
                                </div>
                                <p className="text-muted-foreground">{f.summary}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {task.recommendations.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-xs font-medium text-muted-foreground">
                            Bounded Action Plan ({task.recommendations.length})
                          </div>
                          {task.recommendations.map((rec) => (
                            <div key={rec.recommendation_id} className="rounded-md border border-border bg-muted/20 p-2.5 text-xs space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <Badge tone="primary">{rec.proposed_command.kind}</Badge>
                                <span className="font-mono text-muted-foreground">
                                  target={rec.proposed_command.target_resource_id} · expected_epoch={rec.proposed_command.expected_ops_epoch}
                                </span>
                                <Badge tone={rec.risk === "high" ? "destructive" : rec.risk === "medium" ? "warning" : "success"}>
                                  risk: {rec.risk}
                                </Badge>
                              </div>
                              <p className="text-foreground">{rec.expected_outcome}</p>
                              {rec.conflict_reason && (
                                <p className="text-amber-700 dark:text-amber-300">
                                  Conflict guard: {rec.conflict_reason}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {task.receipt && <ZenithReceiptCard receipt={task.receipt} />}
                    </CardBody>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === "conversion" && (
        <ZenithConversionPanel
          experiments={experiments}
          canMutate={canMutate}
          busyId={busyId}
          onCreate={handleCreateExperiment}
          onEvaluate={handleEvaluateExperiment}
        />
      )}

      {tab === "marketing" && (
        <ZenithMarketingPanel
          workflows={workflows}
          consentRecords={consentRecords}
          latestDeliveries={latestDeliveries}
          canMutate={canMutate}
          busyId={busyId}
          onCreateWorkflow={handleCreateWorkflow}
          onTriggerWorkflow={handleTriggerWorkflow}
          onUpdateConsent={handleUpdateConsent}
        />
      )}

      {tab === "seo_geo" && (
        <ZenithSeoGeoPanel
          audit={seoAudit}
          remediationResult={seoRemediation}
          canMutate={canMutate}
          busyId={busyId}
          onRunAudit={handleRunSeoAudit}
          onRemediate={handleRemediateSeo}
        />
      )}
    </div>
  );
}
