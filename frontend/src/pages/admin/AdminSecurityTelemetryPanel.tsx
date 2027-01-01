// [LAYER: UI]
import { useMemo, useState } from "react";
import { ShieldAlert } from "lucide-react";
import { updateAdminEconomicContainment } from "@/api/admin";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { FilterToolbar } from "@/components/ui/FilterToolbar";
import { Select } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { hasAdminPermission } from "@/lib/admin-access";
import { useAuth } from "@/lib/auth-context";
import { formatDateTime, formatNumber } from "@/lib/format";
import { AdminCheckoutFairnessSection } from "./AdminCheckoutFairnessSection";
import type {
  AdminSecurityTelemetryResponse,
  AdminUpdateEconomicContainmentRequest,
  EconomicContainmentSnapshot,
  ListingModerationStatsSnapshot,
} from "@/types/galx";

export function AdminSecurityTelemetryPanel({
  telemetry,
  economics = null,
  moderationStats = null,
  onEconomicsUpdated,
}: {
  telemetry: AdminSecurityTelemetryResponse | null;
  economics?: EconomicContainmentSnapshot | null;
  moderationStats?: ListingModerationStatsSnapshot | null;
  onEconomicsUpdated?: (next: EconomicContainmentSnapshot) => void;
}) {
  const { principal } = useAuth();
  const { toast } = useToast();
  const { t } = useI18n();
  const canOperateContainment = hasAdminPermission(principal, "platform:ops:write");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [severityFilter, setSeverityFilter] = useState("all");
  const [busyToggle, setBusyToggle] = useState<string | null>(null);

  async function handleContainmentToggle(
    key: string,
    payload: AdminUpdateEconomicContainmentRequest,
    label: string,
  ) {
    if (!canOperateContainment || busyToggle) return;
    setBusyToggle(key);
    try {
      const updated = await updateAdminEconomicContainment(payload);
      onEconomicsUpdated?.(updated);
      toast({
        kind: "success",
        title: `${label} updated`,
        description: updated.policy.reason ?? "Economic containment policy updated.",
      });
    } catch (err) {
      toast({
        kind: "error",
        title: "Failed to update economic containment",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusyToggle(null);
    }
  }

  const categories = useMemo(() => {
    if (!telemetry) return [];
    return Object.keys(telemetry.category_counts).sort();
  }, [telemetry]);

  const filteredEvents = useMemo(() => {
    if (!telemetry) return [];
    const q = search.trim().toLowerCase();
    return telemetry.events.filter((ev) => {
      if (categoryFilter !== "all" && ev.category !== categoryFilter) return false;
      if (severityFilter !== "all" && ev.severity !== severityFilter) return false;
      if (!q) return true;
      return (
        ev.category.toLowerCase().includes(q) ||
        ev.rule.toLowerCase().includes(q) ||
        ev.route.toLowerCase().includes(q) ||
        ev.detail.toLowerCase().includes(q) ||
        (ev.actor_hash ?? "").toLowerCase().includes(q) ||
        (ev.subject_hash ?? "").toLowerCase().includes(q)
      );
    });
  }, [telemetry, search, categoryFilter, severityFilter]);

  if (!telemetry) {
    return (
      <Card>
        <CardBody>
          <p className="text-xs text-muted-foreground">
            Security telemetry feed unavailable for your current session.
          </p>
        </CardBody>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardBody>
            <div className="text-xs text-muted-foreground">Security Events Buffered</div>
            <div className="mt-1.5 text-2xl font-semibold">
              {formatNumber(telemetry.total_recorded)}
            </div>
            <div className="mt-1 text-[11px] text-muted-foreground">
              Cap {formatNumber(telemetry.buffer_capacity)} · Flood-shed{" "}
              {formatNumber(telemetry.suppressed_flood_count)}
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-xs text-muted-foreground">Elevated-Risk Subjects</div>
            <div className="mt-1.5 text-2xl font-semibold">
              {formatNumber(telemetry.active_elevated_subjects.length)}
            </div>
            <div className="mt-1 text-[11px] text-muted-foreground">
              Cross-endpoint &amp; campaign correlation
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-xs text-muted-foreground">Coordinator Circuit</div>
            <div className="mt-1.5 flex items-center gap-2">
              <Badge tone={statusTone(telemetry.coordinator_circuit.state)}>
                {formatStatusLabel(telemetry.coordinator_circuit.state)}
              </Badge>
              <span className="text-xs text-muted-foreground">
                Trips: {telemetry.coordinator_circuit.total_trips}
              </span>
            </div>
            <div className="mt-1 truncate text-[11px] text-muted-foreground">
              {telemetry.coordinator_circuit.last_error || "Distributed coordinator healthy"}
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-xs text-muted-foreground">Distinct Triggered Rules</div>
            <div className="mt-1.5 text-2xl font-semibold">
              {formatNumber(categories.length)}
            </div>
            <div className="mt-1 text-[11px] text-muted-foreground">
              Redacted · zero secrets/PII logged
            </div>
          </CardBody>
        </Card>
      </div>

      {moderationStats && (
        <Card>
          <CardHeader
            title={t("admin.ext.audit.moderationTitle")}
            description="Edge/L1 Cache → HEAV3NS-MICRO 4-Model Traditional ML → Composite OCR → Cloudflare Workers AI @cf/cloudflare/clairic"
          />
          <CardBody>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
              <div className="rounded-lg border border-border p-3">
                <div className="text-muted-foreground">Total Screened / Cache Hit</div>
                <div className="mt-1 text-lg font-semibold">
                  {formatNumber(moderationStats.hits + moderationStats.misses)}
                </div>
                <div className="mt-0.5 text-[11px] text-muted-foreground">
                  {moderationStats.hits + moderationStats.misses > 0
                    ? `${Math.round(
                        (moderationStats.hits /
                          (moderationStats.hits + moderationStats.misses)) *
                          100,
                      )}% L1 hit · avg ${formatNumber(moderationStats.avgScreenUs)} µs`
                    : `${formatNumber(moderationStats.entries)} cached entries`}
                </div>
              </div>
              <div className="rounded-lg border border-border p-3">
                <div className="text-muted-foreground">Verdict Breakdown</div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <Badge tone="success">OK {formatNumber(moderationStats.approved)}</Badge>
                  <Badge tone="warning">Review {formatNumber(moderationStats.review)}</Badge>
                  <Badge tone="destructive">Blocked {formatNumber(moderationStats.rejected)}</Badge>
                </div>
              </div>
              <div className="rounded-lg border border-border p-3">
                <div className="text-muted-foreground">Stage 3 Image OCR</div>
                <div className="mt-1 text-lg font-semibold">
                  {formatNumber(moderationStats.ocrRuns)} runs
                </div>
                <div className="mt-0.5 text-[11px] text-muted-foreground">
                  {formatNumber(moderationStats.ocrCatches)} catches ·{" "}
                  {formatNumber(moderationStats.ocrFailures)} fallbacks
                </div>
              </div>
              <div className="rounded-lg border border-border p-3">
                <div className="text-muted-foreground">Stage 4 Clairic Multimodal</div>
                <div className="mt-1 text-lg font-semibold">
                  {formatNumber(moderationStats.clairicEscalations)} escalations
                </div>
                <div className="mt-0.5 text-[11px] text-muted-foreground">
                  {formatNumber(moderationStats.clairicRejects)} rejected ·{" "}
                  {formatNumber(moderationStats.clairicApproves)} cleared ·{" "}
                  {formatNumber(moderationStats.clairicErrors)} err
                </div>
              </div>
            </div>
          </CardBody>
        </Card>
      )}

      {economics && (
        <Card>
          <CardHeader
            title={t("admin.ext.audit.economicsTitle")}
            description="Bounding AI, media, micro-app, registration, and queue spend while keeping sign-in & admin recovery active."
          />
          <CardBody className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge tone="neutral">Revision v{economics.policy_revision}</Badge>
              <Badge tone={statusTone(economics.policy_storage_healthy ? "healthy" : "degraded")}>
                Storage: {economics.policy_storage_healthy ? "Healthy" : "Degraded (cached)"}
              </Badge>
              <Badge tone={statusTone(economics.budget_state)}>
                Budget State: {formatStatusLabel(economics.budget_state)}
              </Badge>
              <span className="text-[11px] text-muted-foreground">
                Last Synced: {formatDateTime(economics.policy_last_synced_at)}
                {economics.provider_usage_freshness_secs !== null &&
                  economics.provider_usage_freshness_secs !== undefined &&
                  ` · Provider Usage Age: ${economics.provider_usage_freshness_secs}s`}
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
              <div className="rounded-lg border border-border bg-muted/20 p-3">
                <div className="text-muted-foreground">AI Wizard Slots</div>
                <div className="mt-1 font-mono font-semibold text-foreground">
                  {economics.global_active_ai_wizard} / {economics.global_max_ai_wizard}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-muted/20 p-3">
                <div className="text-muted-foreground">Micro-App Slots</div>
                <div className="mt-1 font-mono font-semibold text-foreground">
                  {economics.global_active_microapp} / {economics.global_max_microapp}
                </div>
              </div>
              <div className="rounded-lg border border-border bg-muted/20 p-3">
                <div className="text-muted-foreground">Dispatch Queue Depth</div>
                <div className="mt-1 font-mono font-semibold text-foreground">
                  {economics.queue_global_depth} / {economics.queue_global_max} (dropped{" "}
                  {formatNumber(economics.queue_dropped_total)})
                </div>
              </div>
              <div className="rounded-lg border border-border bg-muted/20 p-3">
                <div className="text-muted-foreground">Cost Budget Rejections</div>
                <div className="mt-1 font-mono font-semibold text-foreground">
                  {formatNumber(economics.total_cost_rejections)}
                </div>
              </div>
            </div>

            {canOperateContainment && (
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    {
                      key: "disable_ai_wizard",
                      label: "AI Wizard",
                      active: economics.policy.disable_ai_wizard,
                      payload: {
                        disable_ai_wizard: !economics.policy.disable_ai_wizard,
                        reason: !economics.policy.disable_ai_wizard
                          ? "Operator paused AI wizard compute"
                          : "Operator restored AI wizard compute",
                      },
                    },
                    {
                      key: "disable_heavy_media",
                      label: "Heavy Media",
                      active: economics.policy.disable_heavy_media,
                      payload: {
                        disable_heavy_media: !economics.policy.disable_heavy_media,
                        reason: !economics.policy.disable_heavy_media
                          ? "Operator paused media transcoding"
                          : "Operator restored media transcoding",
                      },
                    },
                    {
                      key: "disable_microapp_exec",
                      label: "Micro-Apps",
                      active: economics.policy.disable_microapp_exec,
                      payload: {
                        disable_microapp_exec: !economics.policy.disable_microapp_exec,
                        reason: !economics.policy.disable_microapp_exec
                          ? "Operator paused micro-app execution"
                          : "Operator restored micro-app execution",
                      },
                    },
                    {
                      key: "pause_public_signups",
                      label: "Public Signups",
                      active: economics.policy.pause_public_signups,
                      payload: {
                        pause_public_signups: !economics.policy.pause_public_signups,
                        reason: !economics.policy.pause_public_signups
                          ? "Operator paused public registrations"
                          : "Operator restored public registrations",
                      },
                    },
                    {
                      key: "pause_background_work",
                      label: "Background Work",
                      active: economics.policy.pause_background_work,
                      payload: {
                        pause_background_work: !economics.policy.pause_background_work,
                        reason: !economics.policy.pause_background_work
                          ? "Operator paused non-critical background jobs"
                          : "Operator restored background jobs",
                      },
                    },
                  ] as const
                ).map((ctrl) => (
                  <Button
                    key={ctrl.key}
                    size="sm"
                    variant={ctrl.active ? "destructive" : "outline"}
                    loading={busyToggle === ctrl.key}
                    disabled={Boolean(busyToggle)}
                    onClick={() =>
                      void handleContainmentToggle(
                        ctrl.key,
                        { ...ctrl.payload, expected_revision: economics.policy_revision },
                        ctrl.label,
                      )
                    }
                  >
                    {ctrl.active ? `Resume ${ctrl.label}` : `Pause ${ctrl.label}`}
                  </Button>
                ))}
                {economics.budget_state === "emergency_shed" && (
                  <Button
                    size="sm"
                    variant="outline"
                    loading={busyToggle === "explicit_recovery"}
                    disabled={Boolean(busyToggle)}
                    onClick={() =>
                      void handleContainmentToggle(
                        "explicit_recovery",
                        {
                          expected_revision: economics.policy_revision,
                          explicit_recovery: true,
                          emergency_shed_percent: 0,
                          disable_ai_wizard: false,
                          disable_heavy_media: false,
                          disable_microapp_exec: false,
                          pause_public_signups: false,
                          pause_background_work: false,
                          reason: "Operator authorized explicit recovery",
                        },
                        "Explicit Recovery",
                      )
                    }
                  >
                    Authorize Recovery
                  </Button>
                )}
              </div>
            )}

            {economics.provider_usage && economics.provider_usage.length > 0 && (
              <div className="divide-y divide-border rounded-lg border border-border">
                {economics.provider_usage.slice(0, 6).map((obs) => (
                  <div
                    key={obs.idempotency_key}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-foreground">
                        {obs.provider}
                      </span>
                      <Badge tone="neutral">{formatStatusLabel(obs.cost_basis)}</Badge>
                    </div>
                    <div className="font-mono text-[11px] text-muted-foreground">
                      {obs.quantity} {obs.unit} · {formatDateTime(obs.observed_at)}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {economics.top_tenants.length > 0 && (
              <div className="divide-y divide-border rounded-lg border border-border">
                {economics.top_tenants.slice(0, 8).map((row) => (
                  <div
                    key={`${row.tenant_id}:${row.cost_center}`}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-foreground">
                        {row.tenant_id}
                      </span>
                      <Badge tone="neutral">{row.cost_center}</Badge>
                    </div>
                    <div className="font-mono text-[11px] text-muted-foreground">
                      accepted:{formatNumber(row.accepted_units)} · rejected:
                      {formatNumber(row.rejected_units)} · active:{row.active_concurrency}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardBody>
        </Card>
      )}

      {economics && <AdminCheckoutFairnessSection admission={economics.checkout_admission} />}

      {telemetry.active_elevated_subjects.length > 0 && (
        <Card>
          <CardHeader
            title="Active Elevated-Risk Subjects (Cross-Account & Sequence Intelligence)"
            description="Short-lived explainable behavioral scores with shared-IP safeguards."
          />
          <CardBody className="divide-y divide-border p-0">
            {telemetry.active_elevated_subjects.slice(0, 12).map((subj) => (
              <div
                key={subj.subject_hash}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold text-foreground">
                      {subj.subject_hash}
                    </span>
                    <Badge tone={statusTone(subj.disposition)}>
                      {formatStatusLabel(subj.disposition)}
                    </Badge>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      Score {subj.score} · {subj.distinct_categories} cat(s) · Recurrence{" "}
                      {subj.recurrence_count}
                    </span>
                  </div>
                  <div className="text-[11px] text-muted-foreground">{subj.explanation}</div>
                </div>
                <div className="flex flex-wrap gap-1">
                  {subj.contributing_signals.map((sig) => (
                    <Badge key={sig} tone="neutral">
                      {sig}
                    </Badge>
                  ))}
                </div>
              </div>
            ))}
          </CardBody>
        </Card>
      )}

      <FilterToolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Filter telemetry by category, rule, route, hashed actor, or detail..."
        searchAriaLabel="Search security telemetry"
        totalCount={telemetry.events.length}
        filteredCount={filteredEvents.length}
        hasActiveFilters={Boolean(search || categoryFilter !== "all" || severityFilter !== "all")}
        onResetFilters={() => {
          setSearch("");
          setCategoryFilter("all");
          setSeverityFilter("all");
        }}
      >
        <Select
          aria-label="Filter telemetry by category"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="h-9 w-auto text-xs"
        >
          <option value="all">All Categories</option>
          {categories.map((cat) => (
            <option key={cat} value={cat}>
              {formatStatusLabel(cat)}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Filter telemetry by severity"
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value)}
          className="h-9 w-auto text-xs"
        >
          <option value="all">All Severities</option>
          <option value="critical">Critical</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
          <option value="info">Info</option>
        </Select>
      </FilterToolbar>

      <Card>
        <CardHeader
          title="Recent Security Telemetry Events"
          actions={<ShieldAlert className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
        />
        <CardBody className="divide-y divide-border p-0">
          {filteredEvents.length === 0 ? (
            <div className="p-6 text-center text-xs text-muted-foreground">
              No security telemetry events match the active filter.
            </div>
          ) : (
            filteredEvents.map((ev) => (
              <div
                key={ev.event_id}
                className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono font-semibold text-foreground">{ev.category}</span>
                    <Badge tone={statusTone(ev.severity)}>{formatStatusLabel(ev.severity)}</Badge>
                    <Badge tone="neutral">{ev.rule}</Badge>
                    <Badge tone={statusTone(ev.outcome)}>{formatStatusLabel(ev.outcome)}</Badge>
                    {ev.actor_hash && (
                      <span className="font-mono text-[11px] text-muted-foreground">
                        actor:{ev.actor_hash}
                      </span>
                    )}
                    {ev.risk_score > 0 && (
                      <span className="font-mono text-[11px] text-muted-foreground">
                        risk:{ev.risk_score}
                      </span>
                    )}
                  </div>
                  <div className="text-muted-foreground">
                    <span className="font-mono text-[11px]">{ev.route}</span> — {ev.detail}
                  </div>
                </div>
                <span className="text-[11px] text-muted-foreground">
                  {formatDateTime(ev.timestamp)}
                </span>
              </div>
            ))
          )}
        </CardBody>
      </Card>
    </div>
  );
}
