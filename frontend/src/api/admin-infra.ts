// [LAYER: UI]
import { apiFetch, apiPostJson } from "./http.ts";

export interface AdminWorkloadLaneSnapshot {
  lane: string;
  active_global: number;
  max_global: number;
  effective_global_limit: number;
  min_global_inflight: number;
  active_tenants: number;
  max_per_tenant: number;
  admitted_total: number;
  rejected_global_total: number;
  rejected_tenant_total: number;
  coalesced_total: number;
  baseline_rtt_ms: number;
  current_p95_ms: number;
  failure_rate_pct: number;
  circuit_state: "closed" | "open" | "half_open";
  circuit_trips_total: number;
  adjustments_total: number;
  last_adjustment_reason?: string | null;
}

interface AdminEndpointWorkReconciliation {
  active_claims: number;
  verified_receipts_cached: number;
  uncertain_items_count: number;
  uncertain_keys: string[];
  claims_total: number;
  verified_total: number;
  replayed_total: number;
  coalesced_total: number;
  stale_commits_rejected: number;
  timeouts_total: number;
  uncertain_total: number;
  uncertain_reconciled_total: number;
  audit_chain_healthy: boolean;
  audit_event_count: number;
  audit_head_hash: string;
}

interface AdminEndpointWorkAuditEvent {
  seq: number;
  at_ms: number;
  lane: string;
  work_key: string;
  action: string;
  generation: number;
  state: string;
  detail: string;
  prev_chain_hash: string;
  chain_hash: string;
}

export interface AdminWorkloadCoordinationBundle {
  lanes: AdminWorkloadLaneSnapshot[];
  reconciliation: AdminEndpointWorkReconciliation;
  recent_audit_events?: AdminEndpointWorkAuditEvent[];
}

export interface AdminInfraTelemetryResponse {
  persistence: {
    durability_mode: string;
    queue_depth: number;
    queue_cap: number;
    write_count: number;
    compactions: number;
    wal_records: number;
    wal_bytes: number;
    active_generation: number;
    ewma_commit_us: number;
    p50_commit_us: number;
    p95_commit_us: number;
    p99_commit_us: number;
    max_commit_us: number;
    group_commit_batches: number;
    group_commit_coalesced_ops: number;
    wal_pressure_level: string;
    d1_mirror_lag: number;
    unresolved_mirror_count: number;
    mirror_recovery_status: string;
  };
  r2_cache: {
    shards?: number;
    entries: number;
    max_entries: number;
    cached_bytes: number;
    max_bytes: number;
    hits: number;
    misses: number;
    evictions: number;
    single_flight_coalesced?: number;
    cas_blobs_written?: number;
    cas_raw_bytes?: number;
    cas_wire_bytes?: number;
    cas_compression_ratio?: number;
    hit_ratio: number;
    byte_utilization: number;
    pressure_level: string;
    durable_backed: boolean;
  };
  dispatch_queue: {
    backend_mode: string;
    normal_depth: number;
    control_depth: number;
    delayed_depth?: number;
    total_depth: number;
    active_tenants: number;
    dlq_depth: number;
    max_per_tenant: number;
    max_global: number;
    reserved_control_slots: number;
    enqueued_total: number;
    dequeued_total: number;
    rejected_total: number;
    dedup_dropped_total: number;
    delayed_retry_enqueued_total?: number;
    dlq_recorded_total: number;
    dlq_replayed_total: number;
    p50_wait_us: number;
    p95_wait_us: number;
    p99_wait_us: number;
    max_wait_us: number;
    pressure_level: string;
  };
  job_queue?: {
    namespace: string;
    queues: number;
    waiting: number;
    delayed: number;
    active: number;
    completed: number;
    failed: number;
    dead_letter: number;
    control_waiting: number;
    active_locks: number;
    total_enqueued: number;
    total_completed: number;
    total_failed: number;
    total_dead_lettered: number;
    total_replayed: number;
    total_fencing_rejections: number;
    deltas_since_checkpoint: number;
    checkpoints_written: number;
    p50_claim_us: number;
    p95_claim_us: number;
    p99_claim_us: number;
  };
  lifecycle?: {
    mode: "active" | "announcing" | "draining" | "maintenance" | "recovering";
    accepting_work?: boolean;
    in_flight_work?: number;
    shed_requests_total?: number;
    reason: string;
    updated_at_ms: number;
    strict_flush_failures: number;
    recent_transitions: Array<{
      seq: number;
      from: string;
      to: string;
      actor: string;
      reason: string;
      at_ms: number;
      flushed: boolean;
    }>;
  };
  cart_engine?: {
    shards: number;
    entries: number;
    max_entries: number;
    max_shard_entries?: number;
    negative_entries?: number;
    hits: number;
    misses: number;
    negative_hits?: number;
    lru_touches?: number;
    stale_writes_rejected?: number;
    hit_ratio: number;
    evictions: number;
    guest_evictions: number;
    sweep_reaped_total?: number;
    writes_total: number;
    cas_conflicts: number;
    r2_write_retries: number;
    conditional_304_hits: number;
    single_flight_read_hits?: number;
    raw_bytes_written: number;
    wire_bytes_written: number;
    compression_ratio: number;
    p50_write_us: number;
    p95_write_us: number;
    p99_write_us: number;
    max_write_us: number;
    pressure_level: string;
  };
  checkout_admission?: {
    enforcement_scope: string;
    global_active: number;
    global_max: number;
    per_tenant_max: number;
    fair_reserve_slots: number;
    queue_depth: number;
    attempts_total: number;
    admitted_immediate_total: number;
    admitted_queued_total: number;
    settled_ok_total: number;
    avg_wait_ms: number;
    p50_wait_ms?: number;
    p95_wait_ms?: number;
    p99_wait_ms?: number;
    max_wait_ms: number;
  };
  stripe_http?: {
    requests_total: number;
    successes: number;
    retries: number;
    definitive_rejections: number;
    indeterminate_errors: number;
    p50_latency_us: number;
    p95_latency_us: number;
    p99_latency_us: number;
    max_latency_us: number;
  };
  nowpayments_http?: {
    requests_total: number;
    successes: number;
    retries: number;
    rate_limited_429: number;
    definitive_rejections: number;
    indeterminate_errors: number;
    p50_latency_us: number;
    p95_latency_us: number;
    p99_latency_us: number;
    max_latency_us: number;
  };
  containment: {
    safe_mode_active: boolean;
    deflate_writes_disabled: boolean;
    sharding_disabled: boolean;
    rejected_payloads: number;
    oom_guard_trips: number;
    crc_failures: number;
    peak_verified_bytes: number;
    last_verify_latency_ms: number;
  };
  compression: {
    jsonb_version: number;
    cas_codecs: string[];
    stream_format: string;
    stream_block_bytes: number;
    entropy_prescreening: boolean;
    decompression_bomb_guard: boolean;
  };
  streaming: {
    o1_ram_wal_filter: boolean;
    chunked_r2_streaming: boolean;
    wal_group_commit_enabled: boolean;
  };
  sweeper?: AdminRuntimeSweeperSnapshot;
  workload_coordination?: AdminWorkloadCoordinationBundle;
}

interface AdminRuntimeSweepReport {
  swept_at_ms: number;
  duration_us: number;
  skipped_cooldown: boolean;
  skipped_inflight: boolean;
  budget_capped: boolean;
  budget_trip_reason?: string | null;
  joyride_expired_reaped: number;
  dispatch_zombie_queued_reaped: number;
  dispatch_zombie_delayed_reaped: number;
  dispatch_ghost_tenants_pruned: number;
  dispatch_stale_retry_trackers_pruned: number;
  dispatch_expired_dlq_pruned: number;
  job_queue_expired_leases_reclaimed: number;
  job_queue_delayed_promoted: number;
  job_queue_terminal_pruned: number;
  job_queue_expired_locks_purged: number;
  job_queue_checkpoint_compacted: boolean;
  r2_zombie_etags_pruned: number;
  r2_lru_tombstones_compacted: number;
  r2_orphan_tmps_reaped: number;
  r2_bytes_reclaimed: number;
  cms_stale_guest_carts: number;
  cms_stale_member_carts: number;
  cms_stale_sites: number;
  cms_zombie_locks_reaped: number;
  stream_zombie_channels_reaped: number;
  stream_stale_sequences_reaped: number;
  federation_expired_leases_reaped: number;
  rate_limiter_expired_buckets_reaped: number;
  r2_json_cache_expired_reaped: number;
  moderation_expired_verdicts_reaped: number;
  total_items_reclaimed: number;
}

interface AdminRuntimeSweeperSnapshot {
  policy: {
    min_sweep_cooldown_ms: number;
    dispatch_max_queued_age_ms: number;
    dispatch_max_retry_tracker_age_ms: number;
    dispatch_max_dlq_age_ms: number;
    guest_cart_idle_secs: number;
    member_cart_idle_secs: number;
    site_cache_idle_secs: number;
    r2_orphan_tmp_ttl_ms: number;
    stream_sequence_idle_ms: number;
    federation_lease_max_age_secs: number;
  };
  sweeping_now: boolean;
  total_sweeps: number;
  total_skipped_cooldown: number;
  total_items_reclaimed: number;
  total_bytes_reclaimed: number;
  budget_capped_sweeps: number;
  last_sweep_ms: number;
  last_duration_us: number;
  last_report?: AdminRuntimeSweepReport | null;
}

export interface AdminQueueDlqEntry {
  message: {
    tenant_id: string;
    run_id: string;
    application_id?: string | null;
  };
  priority: number;
  is_control: boolean;
  reason: string;
  failed_at_ms: number;
  attempts: number;
}

export interface AdminBroccoliDlqEntry {
  id: string;
  queue_name: string;
  priority: number;
  is_control: boolean;
  attempts: number;
  max_attempts: number;
  last_error?: string | null;
  created_at_ms: number;
  completed_at_ms?: number | null;
}

interface AdminUnifiedDlqBundle {
  dispatch_entries: AdminQueueDlqEntry[];
  job_queue_entries: AdminBroccoliDlqEntry[];
}

export function getAdminInfraTelemetry(): Promise<AdminInfraTelemetryResponse> {
  return apiFetch<AdminInfraTelemetryResponse>("/v1/admin/infra/telemetry", { method: "GET" });
}

export function setAdminStorageContainment(payload: {
  safe_mode: boolean;
  disable_deflate: boolean;
  disable_sharding: boolean;
}): Promise<AdminInfraTelemetryResponse["containment"]> {
  return apiPostJson("/v1/admin/storage/containment", payload);
}

export async function listAdminQueueDlqBundle(): Promise<AdminUnifiedDlqBundle> {
  const res = await apiFetch<{
    entries?: AdminQueueDlqEntry[];
    job_queue_entries?: AdminBroccoliDlqEntry[];
  }>("/v1/admin/queue/dlq", { method: "GET" });
  return {
    dispatch_entries: Array.isArray(res?.entries) ? res.entries : [],
    job_queue_entries: Array.isArray(res?.job_queue_entries) ? res.job_queue_entries : [],
  };
}

export function replayAdminQueueDlq(payload?: {
  run_id?: string;
  job_id?: string;
  source?: "dispatch" | "job_queue";
  limit?: number;
}): Promise<{ replayed: number; source?: string }> {
  return apiFetch("/v1/admin/queue/dlq/replay", {
    method: "POST",
    body: JSON.stringify(payload ?? {}),
  });
}

export function replayAdminPersistenceMirror(): Promise<{ replayed: number }> {
  return apiFetch("/v1/admin/persistence/mirror/replay", {
    method: "POST",
  });
}

export function healAdminJobQueue(): Promise<{
  report: {
    expired_leases_reclaimed: number;
    promoted_delayed_jobs: number;
    pruned_terminal_jobs: number;
    expired_locks_purged: number;
    checkpoint_compacted: boolean;
  };
}> {
  return apiFetch("/v1/admin/queue/heal", {
    method: "POST",
  });
}

export function transitionAdminLifecycle(
  mode: "active" | "announcing" | "draining" | "maintenance" | "recovering",
  reason: string,
): Promise<NonNullable<AdminInfraTelemetryResponse["lifecycle"]>> {
  return apiFetch("/v1/admin/infra/lifecycle", {
    method: "POST",
    body: JSON.stringify({ mode, reason }),
  });
}

export function runAdminInfraSweep(force = true): Promise<{
  report: AdminRuntimeSweepReport;
  sweeper: AdminRuntimeSweeperSnapshot;
}> {
  return apiFetch("/v1/admin/infra/sweep", {
    method: "POST",
    body: JSON.stringify({ force }),
  });
}

export function reconcileAdminUncertainWork(
  workKey: string,
  note?: string,
): Promise<{
  status: string;
  work_key: string;
  next_state: string;
  reconciliation: AdminEndpointWorkReconciliation;
}> {
  return apiFetch("/v1/admin/infra/workload/reconcile", {
    method: "POST",
    body: JSON.stringify({ work_key: workKey, ...(note ? { note } : {}) }),
  });
}
