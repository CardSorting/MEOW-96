// [LAYER: UI]
import { opsFetch } from "./console.ts";
import type { ApiFetchOptions } from "./http.ts";

export const ZENITH_SCHEMA_VERSION = "zenith.v1" as const;

export type ExecutionPosture = "Plan" | "Ask" | "AcceptEdits" | "AutoReview" | "FullAccess";

type ZenithCapability = "operator" | "conversion" | "marketing" | "seo_geo";

type VerificationStatus = "verified" | "unverified" | "failed" | "skipped";

type DeliveryStatus =
  | "queued"
  | "sent"
  | "delivered"
  | "suppressed"
  | "adapter_unavailable"
  | "failed";

interface ProviderTokenUsage {
  prompt_tokens: number;
  completion_tokens: number;
  cached_prompt_tokens?: number;
  is_exact?: boolean;
}

interface EvidenceEnvelope {
  schema_version?: string;
  tenant_id: string;
  site_slug: string;
  ops_epoch: number;
  analytics_updated_at?: string | null;
  observed_at_ms: number;
  freshness_ms?: number;
  provenance: string[];
  product_count?: number;
  order_count?: number;
  customer_count?: number;
}

interface SpecialistFinding {
  finding_id: string;
  capability: ZenithCapability;
  severity: "info" | "warning" | "high" | "critical";
  title: string;
  summary: string;
  target_resource_id?: string | null;
  confidence: number;
  evidence_refs?: string[];
  origin_capability?: ZenithCapability;
  causation_id?: string | null;
}

interface ZenithActionCommand {
  kind:
    | "UpdateProductSeoMetadata"
    | "CreateTargetedPromotion"
    | "LaunchMarketingWorkflow"
    | "PauseExperiment"
    | "PromoteExperimentWinner";
  target_resource_id: string;
  expected_ops_epoch: number;
  idempotency_key: string;
  summary?: string;
  params?: Record<string, unknown>;
}

interface ZenithRecommendation {
  recommendation_id: string;
  finding_id: string;
  capability: ZenithCapability;
  proposed_command: ZenithActionCommand;
  expected_outcome: string;
  risk: "low" | "medium" | "high";
  guardrails: string[];
  required_permission?: string;
  conflict_reason?: string | null;
}

export interface VerificationReceipt {
  receipt_id: string;
  schema: string;
  action_id: string;
  idempotency_key: string;
  replayed: boolean;
  verified_status: VerificationStatus;
  before_epoch: number;
  after_epoch: number;
  claim_ceiling: string[];
  not_recorded: string[];
  usage?: ProviderTokenUsage | null;
  duration_ms: number;
  detail?: string | null;
  recorded_at_ms?: number;
}

export interface OperatorTask {
  task_id: string;
  schema_version?: string;
  site_slug: string;
  objective: string;
  posture: ExecutionPosture;
  status:
    | "planned"
    | "awaiting_authorization"
    | "executed"
    | "verified"
    | "rejected"
    | "failed"
    | "cancelled";
  evidence?: EvidenceEnvelope | null;
  findings: SpecialistFinding[];
  recommendations: ZenithRecommendation[];
  receipt?: VerificationReceipt | null;
  delegations_used?: number;
  llm_calls_used?: number;
  hop_count?: number;
  created_at_ms: number;
  updated_at_ms: number;
}

interface SubmitOperatorTaskPayload {
  objective: string;
  posture?: ExecutionPosture;
}

interface AuthorizeOperatorTaskPayload {
  approve: boolean;
  idempotency_key?: string;
  recommendation_id?: string;
}

interface ExperimentVariantMetrics {
  variant_id: string;
  label?: string;
  weight_bps?: number;
  exposures: number;
  conversions: number;
  revenue_cents?: number;
  conversion_rate?: number;
  wilson_ci_low?: number;
  wilson_ci_high?: number;
}

export interface ExperimentStatEvaluation {
  experiment_id: string;
  srm_chi_square: number;
  srm_p_value: number;
  srm_detected: boolean;
  z_score: number;
  p_value: number;
  obrien_fleming_alpha: number;
  sample_sufficient: boolean;
  statistically_significant: boolean;
  stopping_status: "continue" | "stop_winner" | "stop_futility" | "srm_halted" | "insufficient_sample";
  winning_variant_id?: string | null;
  relative_lift_pct?: number | null;
  confounders: string[];
  variants: ExperimentVariantMetrics[];
  evaluated_at_ms?: number;
}

export interface ConversionExperiment {
  experiment_id: string;
  site_slug: string;
  name: string;
  hypothesis: string;
  target_resource_id: string;
  primary_metric: string;
  guardrail_metrics: string[];
  status: "draft" | "running" | "paused" | "completed" | "halted";
  mutual_exclusion_locked?: boolean;
  min_sample_per_variant: number;
  variants: ExperimentVariantMetrics[];
  latest_evaluation?: ExperimentStatEvaluation | null;
  created_at_ms: number;
  updated_at_ms: number;
}

export interface CreateExperimentPayload {
  name: string;
  hypothesis: string;
  target_resource_id: string;
  primary_metric?: string;
  guardrail_metrics?: string[];
  min_sample_per_variant?: number;
  variants?: Array<{ variant_id: string; label?: string; weight_bps?: number }>;
}

export interface MarketingConsentRecord {
  customer_email: string;
  status: "opted_in" | "opted_out" | "unsubscribed" | "suppressed";
  reason?: string | null;
  updated_at_ms: number;
}

export interface MarketingDeliveryReceipt {
  delivery_id: string;
  workflow_id: string;
  recipient_email: string;
  status: DeliveryStatus;
  verified_status: VerificationStatus;
  idempotency_key: string;
  detail?: string | null;
  not_recorded?: string[];
  recorded_at_ms: number;
}

export interface MarketingWorkflow {
  workflow_id: string;
  site_slug: string;
  name: string;
  trigger_event: string;
  segment: string;
  subject: string;
  body_template: string;
  status: "draft" | "active" | "paused";
  cooldown_ms?: number;
  hop_count?: number;
  suppressed_count?: number;
  sent_count?: number;
  recent_deliveries?: MarketingDeliveryReceipt[];
  created_at_ms: number;
  updated_at_ms: number;
}

export interface CreateMarketingWorkflowPayload {
  name: string;
  trigger_event: string;
  segment: string;
  subject: string;
  body_template: string;
  cooldown_ms?: number;
}

interface TriggerMarketingWorkflowPayload {
  idempotency_key?: string;
  recipient_emails?: string[];
  causation_id?: string;
}

interface TriggerMarketingWorkflowResponse {
  workflow: MarketingWorkflow;
  deliveries: MarketingDeliveryReceipt[];
  receipt?: VerificationReceipt | null;
}

export interface UpdateMarketingConsentPayload {
  customer_email: string;
  status: "opted_in" | "opted_out" | "unsubscribed" | "suppressed";
  reason?: string;
}

interface SeoFinding {
  finding_id: string;
  resource_id: string;
  category: "metadata" | "structured_data" | "canonical" | "crawlability" | "geo_llms" | "dom";
  severity: "info" | "warning" | "high" | "critical";
  issue: string;
  proposed_title?: string | null;
  proposed_description?: string | null;
  auto_remediable: boolean;
}

export interface SeoAuditReport {
  audit_id: string;
  site_slug: string;
  ops_epoch: number;
  products_audited: number;
  score: number;
  llms_txt_valid: boolean;
  sitemap_valid: boolean;
  json_ld_valid_count: number;
  findings: SeoFinding[];
  not_recorded: string[];
  audited_at_ms: number;
}

export interface SeoRemediationPayload {
  product_id: string;
  seo_title: string;
  seo_description: string;
  expected_ops_epoch?: number;
  idempotency_key?: string;
}

export interface SeoRemediationResult {
  product_id: string;
  receipt: VerificationReceipt;
  post_audit_score?: number | null;
}

export interface ZenithTelemetrySnapshot {
  schema_version?: string;
  site_slug: string;
  ops_epoch: number;
  deterministic_hit_rate: number;
  total_operations: number;
  verified_operations: number;
  llm_calls_total: number;
  total_prompt_tokens: number;
  total_completion_tokens: number;
  loop_breaker_trips: number;
  srm_halts: number;
  suppressed_deliveries: number;
  latency_p50_ms: number;
  latency_p95_ms: number;
  estimated_cost_usd_per_verified_op?: number | null;
  updated_at_ms: number;
}

export function buildZenithPath(siteSlug: string, subPath: string): string {
  const normalized = subPath.startsWith("/") ? subPath : `/${subPath}`;
  return `/v1/cms/sites/${encodeURIComponent(siteSlug)}/zenith${normalized}`;
}

function zenithSubPath(subPath: string): string {
  const normalized = subPath.startsWith("/") ? subPath : `/${subPath}`;
  return `/zenith${normalized}`;
}

interface FormattedReceiptSummary {
  tone: "success" | "warning" | "destructive" | "neutral";
  statusLabel: string;
  epochTransition: string;
  hasUnrecordedClaims: boolean;
  claimCeilingCount: number;
  notRecordedCount: number;
}

export function formatReceiptSummary(receipt: VerificationReceipt): FormattedReceiptSummary {
  const tone =
    receipt.verified_status === "verified"
      ? "success"
      : receipt.verified_status === "unverified"
        ? "warning"
        : receipt.verified_status === "failed"
          ? "destructive"
          : "neutral";
  const statusLabel =
    receipt.verified_status === "verified"
      ? receipt.replayed
        ? "Verified (Replayed)"
        : "Verified"
      : receipt.verified_status === "unverified"
        ? "Unverified"
        : receipt.verified_status === "failed"
          ? "Failed"
          : "Skipped";
  return {
    tone,
    statusLabel,
    epochTransition: `epoch ${receipt.before_epoch} → ${receipt.after_epoch}`,
    hasUnrecordedClaims: receipt.not_recorded.length > 0,
    claimCeilingCount: receipt.claim_ceiling.length,
    notRecordedCount: receipt.not_recorded.length,
  };
}

interface FormattedExperimentVerdict {
  tone: "success" | "warning" | "destructive" | "neutral";
  label: string;
  canClaimWinner: boolean;
  detail: string;
}

export function formatExperimentVerdict(
  evalRes: ExperimentStatEvaluation,
): FormattedExperimentVerdict {
  if (evalRes.srm_detected || evalRes.stopping_status === "srm_halted") {
    return {
      tone: "destructive",
      label: "SRM Halted",
      canClaimWinner: false,
      detail: `Sample ratio mismatch detected (χ²=${evalRes.srm_chi_square.toFixed(2)}, p=${evalRes.srm_p_value.toFixed(4)}). Results invalid.`,
    };
  }
  if (!evalRes.sample_sufficient || evalRes.stopping_status === "insufficient_sample") {
    return {
      tone: "neutral",
      label: "Insufficient Sample",
      canClaimWinner: false,
      detail: "Minimum sample size per variant not yet reached; do not interpret as positive.",
    };
  }
  if (evalRes.confounders.length > 0) {
    return {
      tone: "warning",
      label: "Confounder Flagged",
      canClaimWinner: false,
      detail: `Concurrent confounders detected: ${evalRes.confounders.join(", ")}.`,
    };
  }
  if (evalRes.statistically_significant && evalRes.winning_variant_id) {
    const lift =
      typeof evalRes.relative_lift_pct === "number"
        ? ` (${evalRes.relative_lift_pct >= 0 ? "+" : ""}${evalRes.relative_lift_pct.toFixed(1)}%)`
        : "";
    return {
      tone: "success",
      label: `Winner: ${evalRes.winning_variant_id}`,
      canClaimWinner: true,
      detail: `Statistically significant (z=${evalRes.z_score.toFixed(2)}, p=${evalRes.p_value.toFixed(4)} ≤ α=${evalRes.obrien_fleming_alpha.toFixed(4)})${lift}.`,
    };
  }
  return {
    tone: "neutral",
    label: evalRes.stopping_status === "stop_futility" ? "Stopped (Futility)" : "Inconclusive",
    canClaimWinner: false,
    detail: `Not statistically significant (z=${evalRes.z_score.toFixed(2)}, p=${evalRes.p_value.toFixed(4)}).`,
  };
}

// ---------------------------------------------------------------------------
// 1. AI Commerce Operator
// ---------------------------------------------------------------------------

export function submitOperatorTask(
  siteSlug: string,
  payload: SubmitOperatorTaskPayload,
  options?: ApiFetchOptions,
): Promise<{ task: OperatorTask }> {
  return opsFetch<{ task: OperatorTask }>(siteSlug, zenithSubPath("/operator/tasks"), {
    ...options,
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function authorizeOperatorTask(
  siteSlug: string,
  taskId: string,
  payload: AuthorizeOperatorTaskPayload,
  options?: ApiFetchOptions,
): Promise<{ task: OperatorTask; receipt?: VerificationReceipt | null }> {
  return opsFetch<{ task: OperatorTask; receipt?: VerificationReceipt | null }>(
    siteSlug,
    zenithSubPath(`/operator/tasks/${encodeURIComponent(taskId)}/authorize`),
    {
      ...options,
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}

export function listOperatorTasks(
  siteSlug: string,
  options?: ApiFetchOptions,
): Promise<{ tasks: OperatorTask[] }> {
  return opsFetch<{ tasks: OperatorTask[] }>(siteSlug, zenithSubPath("/operator/tasks"), {
    ...options,
    method: "GET",
  });
}

export function getOperatorTask(
  siteSlug: string,
  taskId: string,
  options?: ApiFetchOptions,
): Promise<{ task: OperatorTask }> {
  return opsFetch<{ task: OperatorTask }>(
    siteSlug,
    zenithSubPath(`/operator/tasks/${encodeURIComponent(taskId)}`),
    {
      ...options,
      method: "GET",
    },
  );
}

// ---------------------------------------------------------------------------
// 2. Conversion Optimization & Experimentation
// ---------------------------------------------------------------------------

export function listExperiments(
  siteSlug: string,
  options?: ApiFetchOptions,
): Promise<{ experiments: ConversionExperiment[] }> {
  return opsFetch<{ experiments: ConversionExperiment[] }>(
    siteSlug,
    zenithSubPath("/conversion/experiments"),
    {
      ...options,
      method: "GET",
    },
  );
}

export function createExperiment(
  siteSlug: string,
  payload: CreateExperimentPayload,
  options?: ApiFetchOptions,
): Promise<{ experiment: ConversionExperiment }> {
  return opsFetch<{ experiment: ConversionExperiment }>(
    siteSlug,
    zenithSubPath("/conversion/experiments"),
    {
      ...options,
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}

export function evaluateExperiment(
  siteSlug: string,
  experimentId: string,
  options?: ApiFetchOptions,
): Promise<{ experiment: ConversionExperiment; evaluation: ExperimentStatEvaluation }> {
  return opsFetch<{ experiment: ConversionExperiment; evaluation: ExperimentStatEvaluation }>(
    siteSlug,
    zenithSubPath(`/conversion/experiments/${encodeURIComponent(experimentId)}/evaluate`),
    {
      ...options,
      method: "POST",
      body: JSON.stringify({}),
    },
  );
}

// ---------------------------------------------------------------------------
// 3. Native Marketing Automation & Consent
// ---------------------------------------------------------------------------

export function listMarketingWorkflows(
  siteSlug: string,
  options?: ApiFetchOptions,
): Promise<{ workflows: MarketingWorkflow[]; consent_records?: MarketingConsentRecord[] }> {
  return opsFetch<{ workflows: MarketingWorkflow[]; consent_records?: MarketingConsentRecord[] }>(
    siteSlug,
    zenithSubPath("/marketing/workflows"),
    {
      ...options,
      method: "GET",
    },
  );
}

export function createMarketingWorkflow(
  siteSlug: string,
  payload: CreateMarketingWorkflowPayload,
  options?: ApiFetchOptions,
): Promise<{ workflow: MarketingWorkflow }> {
  return opsFetch<{ workflow: MarketingWorkflow }>(
    siteSlug,
    zenithSubPath("/marketing/workflows"),
    {
      ...options,
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}

export function triggerMarketingWorkflow(
  siteSlug: string,
  workflowId: string,
  payload: TriggerMarketingWorkflowPayload,
  options?: ApiFetchOptions,
): Promise<TriggerMarketingWorkflowResponse> {
  return opsFetch<TriggerMarketingWorkflowResponse>(
    siteSlug,
    zenithSubPath(`/marketing/workflows/${encodeURIComponent(workflowId)}/trigger`),
    {
      ...options,
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}

export function updateMarketingConsent(
  siteSlug: string,
  payload: UpdateMarketingConsentPayload,
  options?: ApiFetchOptions,
): Promise<{ consent: MarketingConsentRecord }> {
  return opsFetch<{ consent: MarketingConsentRecord }>(
    siteSlug,
    zenithSubPath("/marketing/consent"),
    {
      ...options,
      method: "PUT",
      body: JSON.stringify(payload),
    },
  );
}

// ---------------------------------------------------------------------------
// 4. Integrated SEO / GEO Discoverability
// ---------------------------------------------------------------------------

export function runSeoAudit(
  siteSlug: string,
  options?: ApiFetchOptions,
): Promise<{ audit: SeoAuditReport }> {
  return opsFetch<{ audit: SeoAuditReport }>(siteSlug, zenithSubPath("/seo/audit"), {
    ...options,
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function remediateSeo(
  siteSlug: string,
  payload: SeoRemediationPayload,
  options?: ApiFetchOptions,
): Promise<SeoRemediationResult> {
  return opsFetch<SeoRemediationResult>(siteSlug, zenithSubPath("/seo/remediate"), {
    ...options,
    method: "POST",
    body: JSON.stringify(payload),
  });
}

// ---------------------------------------------------------------------------
// 5. Zenith Telemetry
// ---------------------------------------------------------------------------

export function getZenithTelemetry(
  siteSlug: string,
  options?: ApiFetchOptions,
): Promise<{ telemetry: ZenithTelemetrySnapshot }> {
  return opsFetch<{ telemetry: ZenithTelemetrySnapshot }>(siteSlug, zenithSubPath("/telemetry"), {
    ...options,
    method: "GET",
  });
}
