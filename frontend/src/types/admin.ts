// [LAYER: UI]
import type { InferenceTierKind } from "./billing.ts";

export interface TenantHealthRecord {
  tenant_id: string;
  status: string;
  active_concurrent_runs: number;
  active_installations: number;
  quarantined_installations: number;
  queue_depth: number;
  storage_bytes_used: number;
  limits: {
    max_concurrent_runs: number;
    max_queue_depth: number;
    max_storage_bytes: number;
    max_installations: number;
  };
  recent_isolation_violations: number;
  recent_failures: number;
}

export interface TenantQuotaRecord {
  tenant_id: string;
  tier: InferenceTierKind;
  policy: {
    max_shards: number;
    max_concurrency_per_shard: number;
    daily_run_limit: number;
    daily_token_limit: number;
    monthly_token_limit: number;
  };
  usage: {
    active_shards: number;
    runs_used: number;
    tokens_used: number;
  };
  shard_quotas: Record<
    string,
    {
      shard_id: string;
      daily_run_limit?: number | null;
      daily_token_limit?: number | null;
      runs_used: number;
      tokens_used: number;
    }
  >;
}

export interface IsolationApplicationRecord {
  application_id: string;
  name: string;
  description: string;
  owner_scope: string;
  status: string;
  current_version: string;
  published_versions: string[];
  created_at?: string;
  updated_at?: string;
}

export interface IsolationInstallationRecord {
  tenant_application_id: string;
  tenant_id: string;
  application_id: string;
  lifecycle_state: string;
  installed_version: string;
  generation_epoch?: number;
  consecutive_failures?: number;
  recovery_status?: string;
  updated_at?: string;
}

export interface IsolationEventRecord {
  event_id: string;
  tenant_id: string;
  application_id?: string | null;
  tenant_application_id?: string | null;
  boundary: string;
  classification: string;
  recovery_status: string;
  action: string;
  outcome: string;
  detail: string;
  created_at: string;
}

export interface DependencyCircuitRecord {
  dependency: string;
  circuit: {
    state: "closed" | "open" | "half_open";
    until?: string;
    reason?: string;
  };
}

export interface AdminSessionResponse {
  authenticated: boolean;
  is_platform_admin: boolean;
  platform_role: string | null;
  role_id: string;
  permissions: string[];
  account_id: string | null;
  email?: string | null;
  display_name?: string | null;
  tenant_id: string;
  active_tenant_name?: string | null;
  capabilities: {
    can_manage_tenants: boolean;
    can_manage_users: boolean;
    can_manage_ops: boolean;
    can_manage_compliance: boolean;
    can_manage_billing: boolean;
    can_manage_config: boolean;
    can_read_audit: boolean;
  };
}

export interface AdminOverviewResponse {
  total_tenants: number;
  active_tenants: number;
  suspended_tenants: number;
  quarantined_tenants: number;
  total_accounts: number;
  restricted_accounts?: number;
  suspended_accounts?: number;
  platform_admin_count: number;
  open_compliance_reports: number;
  escalated_compliance_reports: number;
  active_compliance_blocks: number;
  open_dependency_circuits: number;
  degraded_installations: number;
  recent_denied_auth_count: number;
  recent_security_events_count?: number;
  suppressed_security_flood_count?: number;
  active_elevated_subjects?: number;
  coordinator_circuit_state?: "closed" | "open" | "half_open";
  system_health: {
    ledger_mode: string;
    stripe_configured: boolean;
  };
}

export interface AdminTenantDirectoryRow {
  tenant_id: string;
  name: string;
  slug: string;
  plan_tier: InferenceTierKind;
  lifecycle_status: string;
  member_count: number;
  owner_emails: string[];
  active_installations: number;
  quarantined_installations: number;
  created_at: string;
}

export interface AdminUserRecord {
  account_id: string;
  email: string;
  display_name: string;
  status: string;
  status_reason?: string | null;
  status_updated_at?: string | null;
  status_expires_at?: string | null;
  primary_tenant_id: string;
  platform_role: string | null;
  persisted_platform_role: string | null;
  allowlisted: boolean;
  workspace_count: number;
  tenant_ids: string[];
  created_at: string;
  updated_at: string;
}

export type AccountContainmentStatusValue =
  | "active"
  | "verification_required"
  | "restricted"
  | "suspended";

export interface AdminAccountContainmentResponse {
  user: AdminUserRecord;
  revoked_tokens: number;
}

export interface SecurityEventRecord {
  event_id: string;
  timestamp: string;
  request_id?: string | null;
  correlation_id?: string | null;
  category: string;
  severity: "info" | "low" | "medium" | "high" | "critical";
  actor_hash?: string | null;
  subject_hash?: string | null;
  tenant_id?: string | null;
  route: string;
  rule: string;
  outcome: string;
  risk_score: number;
  detail: string;
}

export interface ElevatedRiskSubjectSummary {
  subject_hash: string;
  score: number;
  disposition: "allow" | "observe" | "step_up_challenge" | "cooldown" | "temp_restrict";
  signal_count: number;
  distinct_categories: number;
  recurrence_count: number;
  contributing_signals: string[];
  explanation: string;
}

export interface CoordinatorCircuitSnapshot {
  state: "closed" | "open" | "half_open";
  consecutive_failures: number;
  total_trips: number;
  open_remaining_ms: number;
  last_error?: string | null;
}

export interface AdminSecurityTelemetryResponse {
  events: SecurityEventRecord[];
  total_recorded: number;
  suppressed_flood_count: number;
  buffer_capacity: number;
  category_counts: Record<string, number>;
  active_elevated_subjects: ElevatedRiskSubjectSummary[];
  coordinator_circuit: CoordinatorCircuitSnapshot;
}

export interface ListingModerationStatsSnapshot {
  hits: number;
  misses: number;
  approved: number;
  review: number;
  rejected: number;
  ocrRuns: number;
  ocrCatches: number;
  ocrFailures: number;
  clairicEscalations: number;
  clairicRejects: number;
  clairicApproves: number;
  clairicErrors: number;
  entries: number;
  avgScreenUs: number;
}

export interface EconomicContainmentPolicy {
  revision: number;
  disable_ai_wizard: boolean;
  disable_heavy_media: boolean;
  disable_microapp_exec: boolean;
  pause_public_signups: boolean;
  pause_background_work: boolean;
  emergency_shed_percent: number;
  throttled_tenants: Record<string, string>;
  updated_at?: string | null;
  updated_by?: string | null;
  reason?: string | null;
}

export interface AdminUpdateEconomicContainmentRequest {
  expected_revision?: number;
  explicit_recovery?: boolean;
  disable_ai_wizard?: boolean;
  disable_heavy_media?: boolean;
  disable_microapp_exec?: boolean;
  pause_public_signups?: boolean;
  pause_background_work?: boolean;
  emergency_shed_percent?: number;
  throttle_tenant_id?: string;
  unthrottle_tenant_id?: string;
  reason?: string;
}

export interface ProviderUsageObservation {
  provider: "openai" | "cloudflare" | "stripe";
  product: string;
  account_or_project: string;
  resource_category: string;
  quantity: number;
  unit: string;
  billing_period: string;
  cost_basis: "estimated_workload" | "provider_reported";
  cost_cents?: number | null;
  currency?: string | null;
  observed_at: string;
  freshness_secs: number;
  attribution_confidence: string;
  source_ref: string;
  idempotency_key: string;
  tenant_id?: string | null;
}

export interface TenantCostAttributionRow {
  tenant_id: string;
  cost_center: string;
  accepted_units: number;
  rejected_units: number;
  active_concurrency: number;
  last_seen_at: string;
}

export interface CheckoutTenantFairnessRow {
  tenant_id: string;
  attempts: number;
  admitted_immediate: number;
  admitted_queued: number;
  rejected_capacity: number;
  rejected_abuse: number;
  rejected_business: number;
  rejected_payment: number;
  settled_ok: number;
  settled_ambiguous: number;
  active_permits: number;
  queued_waiters: number;
}

export interface CheckoutAdmissionSnapshot {
  enforcement_scope: string;
  global_active: number;
  global_max: number;
  per_tenant_max: number;
  fair_reserve_slots: number;
  queue_depth: number;
  queue_max: number;
  attempts_total: number;
  admitted_immediate_total: number;
  admitted_queued_total: number;
  rejected_capacity_global: number;
  rejected_capacity_tenant: number;
  rejected_capacity_queue_full: number;
  rejected_capacity_timeout: number;
  rejected_containment_paused: number;
  rejected_abuse_rate_limit: number;
  rejected_business_rule: number;
  rejected_payment_provider: number;
  rejected_settlement_failure: number;
  settled_ok_total: number;
  settled_ambiguous_total: number;
  queue_expired_total: number;
  queue_cancelled_total: number;
  permits_acquired_total: number;
  permits_released_total: number;
  avg_wait_ms: number;
  max_wait_ms: number;
  top_tenants: CheckoutTenantFairnessRow[];
}

export interface EconomicContainmentSnapshot {
  policy: EconomicContainmentPolicy;
  policy_revision: number;
  policy_last_synced_at?: string | null;
  policy_storage_healthy: boolean;
  budget_state: "normal" | "warning" | "constrained" | "emergency_shed" | "recovery";
  provider_usage_freshness_secs?: number | null;
  provider_usage: ProviderUsageObservation[];
  global_active_ai_wizard: number;
  global_max_ai_wizard: number;
  global_active_microapp: number;
  global_max_microapp: number;
  global_active_media: number;
  global_max_media: number;
  checkout_admission?: CheckoutAdmissionSnapshot;
  queue_global_depth: number;
  queue_global_max: number;
  queue_dropped_total: number;
  total_cost_rejections: number;
  top_tenants: TenantCostAttributionRow[];
}

export interface AdminAuditEventRecord {
  event_id: string;
  tenant_id: string;
  application_id?: string | null;
  tenant_application_id?: string | null;
  actor_account_id: string | null;
  actor_role_id: string;
  action: string;
  target_type: string;
  target_id: string | null;
  outcome: string;
  reason: string | null;
  created_at: string;
}
