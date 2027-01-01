// [LAYER: UI]
import type {
  AdminConnectRiskQueueResponse,
  ConnectEligibilityAssessment,
  ConnectRiskOverrideAction,
} from "../types/billing.ts";
import type {
  AccountContainmentStatusValue,
  AdminAccountContainmentResponse,
  AdminAuditEventRecord,
  AdminOverviewResponse,
  AdminSecurityTelemetryResponse,
  AdminSessionResponse,
  AdminTenantDirectoryRow,
  AdminUpdateEconomicContainmentRequest,
  AdminUserRecord,
  DependencyCircuitRecord,
  EconomicContainmentSnapshot,
  InferenceTierKind,
  IsolationApplicationRecord,
  IsolationEventRecord,
  IsolationInstallationRecord,
  PlatformRoleInfo,
  TenantHealthRecord,
  TenantQuotaRecord,
} from "../types/galx.ts";
import { loadSettings } from "../lib/storage.ts";
import { fetchSwr, tenantSwrKey } from "../lib/swr-cache.ts";
import { apiFetch, apiPostJson } from "./http.ts";

export function getAdminSession(): Promise<AdminSessionResponse> {
  return apiFetch<AdminSessionResponse>("/v1/admin/session", { method: "GET" });
}

export function getAdminOverview(forceRefresh = false): Promise<AdminOverviewResponse> {
  const run = () => apiFetch<AdminOverviewResponse>("/v1/admin/overview", { method: "GET" });
  if (typeof window === "undefined") return run();
  return fetchSwr<AdminOverviewResponse>(
    tenantSwrKey(loadSettings().tenantId, "admin:overview"),
    run,
    { freshTtlMs: 30_000, staleTtlMs: 120_000, forceRefresh, persistSession: false },
  );
}

export async function listAdminTenants(
  q?: string,
  status?: string,
): Promise<AdminTenantDirectoryRow[]> {
  const qs = new URLSearchParams();
  if (q?.trim()) qs.set("q", q.trim());
  if (status?.trim() && status !== "all") qs.set("status", status.trim());
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  const res = await apiFetch<{ tenants?: AdminTenantDirectoryRow[] }>(
    `/v1/admin/tenants${suffix}`,
    { method: "GET" },
  );
  return Array.isArray(res?.tenants) ? res.tenants : [];
}

export function setAdminTenantTier(
  tenantId: string,
  tier: InferenceTierKind,
  reason?: string,
): Promise<Record<string, unknown>> {
  return apiFetch<Record<string, unknown>>(
    `/v1/admin/tenants/${encodeURIComponent(tenantId)}/tier`,
    {
      method: "PUT",
      body: JSON.stringify({
        tier,
        ...(reason?.trim() ? { reason: reason.trim() } : {}),
      }),
    },
  );
}

export async function listAdminUsers(
  q?: string,
  role?: string,
): Promise<{ users: AdminUserRecord[]; platform_roles: PlatformRoleInfo[] }> {
  const qs = new URLSearchParams();
  if (q?.trim()) qs.set("q", q.trim());
  if (role?.trim() && role !== "all") qs.set("role", role.trim());
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  const res = await apiFetch<{
    users?: AdminUserRecord[];
    platform_roles?: PlatformRoleInfo[];
  }>(`/v1/admin/users${suffix}`, { method: "GET" });
  return {
    users: Array.isArray(res?.users) ? res.users : [],
    platform_roles: Array.isArray(res?.platform_roles) ? res.platform_roles : [],
  };
}

export async function setAdminUserPlatformRole(
  accountId: string,
  platformRole: string | null,
): Promise<AdminUserRecord> {
  const res = await apiFetch<{ user: AdminUserRecord }>(
    `/v1/admin/users/${encodeURIComponent(accountId)}/platform-role`,
    {
      method: "PUT",
      body: JSON.stringify({ platform_role: platformRole }),
    },
  );
  return res.user;
}

export async function listAdminAudit(params?: {
  limit?: number;
  outcome?: string;
  tenant_id?: string;
}): Promise<AdminAuditEventRecord[]> {
  const qs = new URLSearchParams();
  if (params?.limit) qs.set("limit", String(params.limit));
  if (params?.outcome?.trim() && params.outcome !== "all") {
    qs.set("outcome", params.outcome.trim());
  }
  if (params?.tenant_id?.trim()) {
    qs.set("tenant_id", params.tenant_id.trim());
  }
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  const res = await apiFetch<{ events?: AdminAuditEventRecord[] }>(
    `/v1/admin/audit${suffix}`,
    { method: "GET" },
  );
  return Array.isArray(res?.events) ? res.events : [];
}

export function manageAdminDependencyCircuit(
  dependency: string,
  action: "trip" | "reset" | "open" | "close",
  options?: { cooldown_secs?: number; reason?: string },
): Promise<DependencyCircuitRecord> {
  return apiFetch<DependencyCircuitRecord>(
    `/v1/admin/dependencies/${encodeURIComponent(dependency)}/circuit`,
    {
      method: "POST",
      body: JSON.stringify({
        action,
        ...(options?.cooldown_secs ? { cooldown_secs: options.cooldown_secs } : {}),
        ...(options?.reason?.trim() ? { reason: options.reason.trim() } : {}),
      }),
    },
  );
}

export function getHealthz(): Promise<{ status: string }> {
  return apiFetch<{ status: string }>("/healthz", { method: "GET", requireAuth: false });
}

export function getReadyz(): Promise<{ status: string }> {
  return apiFetch<{ status: string }>("/readyz", { method: "GET", requireAuth: false });
}

export function getTenantUsage(): Promise<Record<string, unknown>> {
  return apiFetch<Record<string, unknown>>("/v1/usage", { method: "GET" });
}

export function getCacheStats(): Promise<Record<string, unknown>> {
  return apiFetch<Record<string, unknown>>("/v1/cache/stats", { method: "GET" });
}

export function getTenantQuotas(): Promise<TenantQuotaRecord> {
  return apiFetch<TenantQuotaRecord>("/v1/quotas", { method: "GET" });
}

export function setTenantTier(tier: InferenceTierKind): Promise<TenantQuotaRecord> {
  return apiFetch<TenantQuotaRecord>("/v1/quotas/tier", {
    method: "PUT",
    body: JSON.stringify({ tier }),
  });
}

export function setShardQuota(
  shardId: string,
  body: {
    daily_run_limit?: number | null;
    daily_token_limit?: number | null;
  },
): Promise<Record<string, unknown>> {
  return apiFetch<Record<string, unknown>>(
    `/v1/shards/${encodeURIComponent(shardId)}/quota`,
    {
      method: "PUT",
      body: JSON.stringify(body),
    },
  );
}

export function getTenantIsolationHealth(): Promise<TenantHealthRecord> {
  return apiFetch<TenantHealthRecord>("/v1/isolation/tenant/health", {
    method: "GET",
  });
}

export function setTenantLifecycleStatus(
  tenantId: string,
  status: string,
): Promise<Record<string, unknown>> {
  return apiFetch<Record<string, unknown>>(
    `/v1/isolation/tenants/${encodeURIComponent(tenantId)}/status`,
    {
      method: "PUT",
      body: JSON.stringify({ status }),
    },
  );
}

function unwrapArray<T>(res: unknown, key: string): T[] {
  if (Array.isArray(res)) return res as T[];
  if (res && typeof res === "object" && key in res) {
    const val = (res as Record<string, unknown>)[key];
    if (Array.isArray(val)) return val as T[];
  }
  return [];
}

export async function listIsolationApplications(): Promise<IsolationApplicationRecord[]> {
  const res = await apiFetch<unknown>("/v1/isolation/applications", {
    method: "GET",
  });
  return unwrapArray<IsolationApplicationRecord>(res, "applications");
}

export function setIsolationApplicationStatus(
  appId: string,
  status: string,
): Promise<Record<string, unknown>> {
  return apiFetch<Record<string, unknown>>(
    `/v1/isolation/applications/${encodeURIComponent(appId)}/status`,
    {
      method: "PUT",
      body: JSON.stringify({ status }),
    },
  );
}

export async function listIsolationInstallations(): Promise<IsolationInstallationRecord[]> {
  const res = await apiFetch<unknown>("/v1/isolation/installations", {
    method: "GET",
  });
  return unwrapArray<IsolationInstallationRecord>(res, "installations");
}

export function lifecycleIsolationInstallation(
  instId: string,
  action:
    | "activate"
    | "suspend"
    | "quarantine"
    | "restart"
    | "recover"
    | "rollback"
    | "uninstall",
  reason?: string,
): Promise<Record<string, unknown>> {
  return apiFetch<Record<string, unknown>>(
    `/v1/isolation/installations/${encodeURIComponent(instId)}/lifecycle`,
    {
      method: "POST",
      body: JSON.stringify({
        action,
        ...(reason?.trim() ? { reason: reason.trim() } : {}),
      }),
    },
  );
}

export async function listIsolationEvents(): Promise<IsolationEventRecord[]> {
  const res = await apiFetch<unknown>("/v1/isolation/events", { method: "GET" });
  return unwrapArray<IsolationEventRecord>(res, "events");
}

export async function listDependencyCircuits(): Promise<DependencyCircuitRecord[]> {
  const res = await apiFetch<unknown>("/v1/isolation/dependencies", {
    method: "GET",
  });
  return unwrapArray<DependencyCircuitRecord>(res, "dependencies");
}

interface AdminMicroAppQueueItem {
  storeKey: string;
  bundle: import("./digital.ts").MicroAppBundleRecord;
}

export interface AdminMicroAppsQueueResponse {
  items: AdminMicroAppQueueItem[];
  counts: {
    pendingReview: number;
    quarantined: number;
    approved: number;
    rejected: number;
  };
}

interface AdminMicroAppInspectFile {
  path: string;
  bytes: number;
  isBinary: boolean;
  preview?: string | null;
}

export interface AdminMicroAppInspectResponse {
  storeKey: string;
  bundle: import("./digital.ts").MicroAppBundleRecord;
  files: AdminMicroAppInspectFile[];
}

export function listAdminMicroApps(status?: string): Promise<AdminMicroAppsQueueResponse> {
  const qs = status && status !== "all" ? `?status=${encodeURIComponent(status)}` : "";
  return apiFetch<AdminMicroAppsQueueResponse>(`/v1/admin/microapps${qs}`, {
    method: "GET",
  });
}

export function inspectAdminMicroApp(
  storeKey: string,
  appId: string,
): Promise<AdminMicroAppInspectResponse> {
  return apiFetch<AdminMicroAppInspectResponse>(
    `/v1/admin/microapps/${encodeURIComponent(storeKey)}/${encodeURIComponent(appId)}/inspect`,
    { method: "GET" },
  );
}

export function reviewAdminMicroApp(
  storeKey: string,
  appId: string,
  decision: import("./digital.ts").MicroAppReviewStatus,
  notes?: string,
): Promise<{ storeKey: string; bundle: import("./digital.ts").MicroAppBundleRecord }> {
  return apiFetch<{ storeKey: string; bundle: import("./digital.ts").MicroAppBundleRecord }>(
    `/v1/admin/microapps/${encodeURIComponent(storeKey)}/${encodeURIComponent(appId)}/review`,
    {
      method: "PUT",
      body: JSON.stringify({
        decision,
        ...(notes?.trim() ? { notes: notes.trim() } : {}),
      }),
    },
  );
}

export interface StorageDrSnapshotRecord {
  snapshot_key: string;
  source_key: string;
  tier: "hot" | "warm" | "cold" | "pre_migration";
  created_at_ms: number;
  byte_len: number;
  uncompressed_bytes: number;
  sha256_hex: string;
  crc32_valid: boolean;
  format: string;
  codec: string;
  section_count: number;
  reason: string;
}

export interface StorageDrStatusResponse {
  storage_health: "healthy" | "degraded" | "critical";
  schedule: {
    last_hot_snapshot_at_ms: number;
    last_warm_snapshot_at_ms: number;
    last_cold_snapshot_at_ms: number;
    last_scrub_at_ms: number;
    last_prune_at_ms: number;
    total_runs: number;
    total_auto_recoveries: number;
    last_run_status: string;
  };
  critical_keys: string[];
  total_snapshots: number;
  corrupt_snapshots: number;
  total_snapshot_bytes: number;
  hot_snapshots: number;
  warm_snapshots: number;
  cold_snapshots: number;
  pre_migration_snapshots: number;
  quarantined_objects: string[];
  recent_snapshots: StorageDrSnapshotRecord[];
}

export function getAdminStorageDrStatus(): Promise<StorageDrStatusResponse> {
  return apiFetch<StorageDrStatusResponse>("/v1/admin/storage/dr", { method: "GET" });
}

export function captureAdminStorageSnapshot(
  sourceKey: string,
  tier: "hot" | "warm" | "cold" | "pre_migration" = "hot",
  reason = "admin_manual",
): Promise<{ status: string; snapshot?: StorageDrSnapshotRecord }> {
  return apiFetch("/v1/admin/storage/snapshot", {
    method: "POST",
    body: JSON.stringify({ source_key: sourceKey, tier, reason }),
  });
}

export function recoverAdminStorageKey(
  sourceKey: string,
  snapshotKey?: string,
): Promise<{
  source_key: string;
  recovered: boolean;
  promoted_snapshot_key?: string | null;
  promoted_tier?: string | null;
  restored_bytes: number;
  detail: string;
}> {
  return apiFetch("/v1/admin/storage/recover", {
    method: "POST",
    body: JSON.stringify({
      source_key: sourceKey,
      ...(snapshotKey ? { snapshot_key: snapshotKey } : {}),
    }),
  });
}

export function runAdminStorageMaintenance(force = false): Promise<Record<string, unknown>> {
  return apiFetch<Record<string, unknown>>("/v1/admin/storage/maintenance", {
    method: "POST",
    body: JSON.stringify({ force }),
  });
}

export function runAdminStorageScrub(autoHeal = true): Promise<{
  total_objects_checked: number;
  healthy_objects: number;
  corrupt_primaries: Array<{ key: string; error: string }>;
  corrupt_snapshots: Array<{ key: string; error: string }>;
  auto_healed_keys: string[];
}> {
  return apiFetch("/v1/admin/storage/scrub", {
    method: "POST",
    body: JSON.stringify({ auto_heal: autoHeal }),
  });
}

export * from "./admin-infra.ts";

export function getAdminSecurityTelemetry(params?: {
  limit?: number;
  category?: string;
  severity?: string;
}): Promise<AdminSecurityTelemetryResponse> {
  const qs = new URLSearchParams();
  if (params?.limit) qs.set("limit", String(params.limit));
  if (params?.category?.trim() && params.category !== "all") {
    qs.set("category", params.category.trim());
  }
  if (params?.severity?.trim() && params.severity !== "all") {
    qs.set("severity", params.severity.trim());
  }
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<AdminSecurityTelemetryResponse>(`/v1/admin/security/events${suffix}`, {
    method: "GET",
  });
}

export function getAdminModerationStats(): Promise<import("@/types/admin").ListingModerationStatsSnapshot> {
  return apiFetch<import("@/types/admin").ListingModerationStatsSnapshot>(
    "/v1/compliance/operator/moderation-stats",
    { method: "GET" },
  );
}

export function setAdminUserStatus(
  accountId: string,
  payload: {
    status: AccountContainmentStatusValue;
    reason: string;
    revoke_sessions?: boolean;
    duration_secs?: number;
  },
): Promise<AdminAccountContainmentResponse> {
  return apiFetch<AdminAccountContainmentResponse>(
    `/v1/admin/users/${encodeURIComponent(accountId)}/status`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}

export function revokeAdminUserSessions(
  accountId: string,
  reason?: string,
): Promise<AdminAccountContainmentResponse> {
  return apiFetch<AdminAccountContainmentResponse>(
    `/v1/admin/users/${encodeURIComponent(accountId)}/revoke-sessions`,
    {
      method: "POST",
      body: JSON.stringify({
        ...(reason?.trim() ? { reason: reason.trim() } : {}),
      }),
    },
  );
}

export function getAdminEconomicContainment(): Promise<EconomicContainmentSnapshot> {
  return apiFetch<EconomicContainmentSnapshot>("/v1/admin/security/containment", {
    method: "GET",
  });
}

export function updateAdminEconomicContainment(
  payload: AdminUpdateEconomicContainmentRequest,
): Promise<EconomicContainmentSnapshot> {
  return apiPostJson<EconomicContainmentSnapshot>("/v1/admin/security/containment", payload);
}

export function ingestAdminProviderUsage(payload: {
  provider: string;
  billing_kind: "prepaid_credit" | "postpaid_usage_billed" | "fixed_tier_capped" | "unknown";
  unit: string;
  quantity: number;
  cost_basis: "provider_reported" | "locally_estimated" | "billing_alert_observed" | "unknown";
  idempotency_key: string;
  window_seconds?: number;
  soft_budget_limit?: number;
}): Promise<{ observation: unknown; duplicate: boolean }> {
  return apiPostJson("/v1/admin/security/provider-usage", payload);
}

export function listAdminConnectRiskQueue(params?: {
  decision?: string;
  q?: string;
}): Promise<AdminConnectRiskQueueResponse> {
  const qs = new URLSearchParams();
  if (params?.decision && params.decision !== "all") {
    qs.set("decision", params.decision);
  }
  if (params?.q?.trim()) {
    qs.set("q", params.q.trim());
  }
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<AdminConnectRiskQueueResponse>(`/v1/admin/billing/connect-risk${suffix}`, {
    method: "GET",
  });
}

export async function triggerAdminConnectRiskScan(
  tenantId: string,
): Promise<ConnectEligibilityAssessment> {
  const res = await apiFetch<{ assessment: ConnectEligibilityAssessment }>(
    `/v1/admin/billing/connect-risk/${encodeURIComponent(tenantId)}/scan`,
    {
      method: "POST",
      body: JSON.stringify({}),
    },
  );
  return res.assessment;
}

export function applyAdminConnectRiskDecision(
  tenantId: string,
  payload: {
    action: ConnectRiskOverrideAction;
    reason: string;
    expires_in_days?: number;
    propagate_fingerprints?: boolean;
  },
): Promise<{ assessment: ConnectEligibilityAssessment; propagated_fingerprints: number }> {
  return apiFetch<{ assessment: ConnectEligibilityAssessment; propagated_fingerprints: number }>(
    `/v1/admin/billing/connect-risk/${encodeURIComponent(tenantId)}/decision`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}

export function removeAdminConnectRiskFingerprint(
  hash: string,
): Promise<{ removed: boolean; hash: string }> {
  return apiFetch<{ removed: boolean; hash: string }>(
    `/v1/admin/billing/connect-risk/fingerprints/${encodeURIComponent(hash)}`,
    {
      method: "DELETE",
    },
  );
}
