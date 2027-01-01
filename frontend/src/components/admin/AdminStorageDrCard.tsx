// [LAYER: UI]
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Camera,
  Database,
  History,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import {
  captureAdminStorageSnapshot,
  getAdminStorageDrStatus,
  recoverAdminStorageKey,
  runAdminStorageMaintenance,
  runAdminStorageScrub,
  type StorageDrSnapshotRecord,
  type StorageDrStatusResponse,
} from "@/api/admin";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";

type TierFilter = "all" | "hot" | "warm" | "cold" | "pre_migration";

function formatBytes(n: number): string {
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MiB`;
  if (n >= 1024) return `${(n / 1024).toFixed(1)} KiB`;
  return `${n} B`;
}

function formatRelativeTime(ms: number): string {
  if (!ms) return "Never";
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

const STORAGE_HEALTH_TONE: Record<StorageDrStatusResponse["storage_health"], "success" | "warning" | "destructive"> = {
  healthy: "success",
  degraded: "warning",
  critical: "destructive",
};

function healthTone(
  health: StorageDrStatusResponse["storage_health"],
): "success" | "warning" | "destructive" {
  return STORAGE_HEALTH_TONE[health] ?? "destructive";
}

export function AdminStorageDrCard({ canWriteOps }: { canWriteOps: boolean }) {
  const { toast } = useToast();
  const { t } = useI18n();
  const [status, setStatus] = useState<StorageDrStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [tierFilter, setTierFilter] = useState<TierFilter>("all");
  const [query, setQuery] = useState("");
  const [confirmRestoreKey, setConfirmRestoreKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getAdminStorageDrStatus();
      setStatus(data);
    } catch {
      // Non-fatal if container storage DR endpoint is unavailable
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredSnapshots = useMemo(() => {
    if (!status) return [];
    const q = query.trim().toLowerCase();
    return status.recent_snapshots.filter((snap) => {
      if (tierFilter !== "all" && snap.tier !== tierFilter) return false;
      if (!q) return true;
      return (
        snap.source_key.toLowerCase().includes(q) ||
        snap.snapshot_key.toLowerCase().includes(q) ||
        snap.reason.toLowerCase().includes(q) ||
        snap.format.toLowerCase().includes(q)
      );
    });
  }, [status, tierFilter, query]);

  async function handleScrub() {
    setBusyAction("scrub");
    try {
      const res = await runAdminStorageScrub(true);
      toast({
        kind: res.corrupt_primaries.length > 0 || res.corrupt_snapshots.length > 0 ? "info" : "success",
        title: "Storage integrity scrub complete",
        description: `Checked ${res.total_objects_checked} objects (${res.healthy_objects} healthy, ${res.auto_healed_keys.length} auto-healed, ${res.corrupt_snapshots.length} corrupt snapshots).`,
      });
      await load();
    } catch (err) {
      toast({
        kind: "error",
        title: "Storage scrub failed",
        description: err instanceof Error ? err.message : "Could not run integrity scrub",
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleMaintenance() {
    setBusyAction("maintenance");
    try {
      await runAdminStorageMaintenance(true);
      toast({
        kind: "success",
        title: "Storage DR maintenance complete",
        description: "Captured tiered snapshots, verified CRC32 checksums, pruned GFS tiers & quarantine, and swept stale temp files.",
      });
      await load();
    } catch (err) {
      toast({
        kind: "error",
        title: "Storage maintenance failed",
        description: err instanceof Error ? err.message : "Could not run maintenance",
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleQuickSnapshot(sourceKey: string) {
    setBusyAction(`snap:${sourceKey}`);
    try {
      const res = await captureAdminStorageSnapshot(sourceKey, "hot", "admin_quick_snapshot");
      toast({
        kind: "success",
        title: res.status === "captured" ? "Snapshot captured" : "Snapshot deduplicated",
        description:
          res.status === "captured"
            ? `Saved CRC32-verified Hot snapshot of ${sourceKey}.`
            : `${sourceKey} matches the newest verified Hot snapshot (no duplicate written).`,
      });
      await load();
    } catch (err) {
      toast({
        kind: "error",
        title: "Snapshot capture failed",
        description: err instanceof Error ? err.message : "Could not capture snapshot",
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handlePitrRestore(snap: StorageDrSnapshotRecord) {
    setBusyAction(`restore:${snap.snapshot_key}`);
    try {
      const res = await recoverAdminStorageKey(snap.source_key, snap.snapshot_key);
      toast({
        kind: res.recovered ? "success" : "info",
        title: res.recovered ? "Point-in-time restore complete" : "Restore did not apply",
        description: `${snap.source_key}: ${res.detail} (pre-rollback checkpoint saved automatically).`,
      });
      setConfirmRestoreKey(null);
      await load();
    } catch (err) {
      toast({
        kind: "error",
        title: "Point-in-time restore failed",
        description: err instanceof Error ? err.message : "Could not restore snapshot",
      });
    } finally {
      setBusyAction(null);
    }
  }

  const tierTabs: Array<{ id: TierFilter; label: string; count: number }> = status
    ? [
        { id: "all", label: t("common.all"), count: status.total_snapshots },
        { id: "hot", label: "Hot", count: status.hot_snapshots },
        { id: "warm", label: "Warm", count: status.warm_snapshots },
        { id: "cold", label: "Cold", count: status.cold_snapshots },
        { id: "pre_migration", label: "Pre-Migration", count: status.pre_migration_snapshots },
      ]
    : [];

  return (
    <Card>
      <CardHeader
        title={t("admin.ext.ops.storageDrTitle")}
        description="GFS snapshot tiers (Hot / Warm / Cold / Pre-Migration), IEEE CRC32 scrubbing, reversible Point-in-Time Recovery, and forensic quarantine across GJNS/GJNB R2 state."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {status && (
              <Badge tone={healthTone(status.storage_health)}>
                {status.storage_health === "healthy"
                  ? "DR Healthy"
                  : status.storage_health === "degraded"
                    ? "DR Degraded"
                    : "DR Critical"}
              </Badge>
            )}
            <Button
              size="sm"
              variant="outline"
              loading={loading}
              onClick={() => void load()}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t("console.ext.common.refresh")}</span>
            </Button>
            {canWriteOps && (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  loading={busyAction === "scrub"}
                  disabled={busyAction !== null}
                  onClick={() => void handleScrub()}
                >
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t("admin.ext.ops.scrubHeal")}</span>
                </Button>
                <Button
                  size="sm"
                  loading={busyAction === "maintenance"}
                  disabled={busyAction !== null}
                  onClick={() => void handleMaintenance()}
                >
                  <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t("admin.ext.ops.runMaintenance")}</span>
                </Button>
              </>
            )}
          </div>
        }
      />
      <CardBody className="space-y-4">
        {!status ? (
          <p className="text-xs text-muted-foreground">
            {loading ? "Loading storage disaster recovery posture…" : "Storage DR telemetry unavailable."}
          </p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
              <div className="rounded-xl border border-border bg-muted/20 p-3">
                <div className="text-[11px] text-muted-foreground">Hot / Hourly</div>
                <div className="mt-1 text-lg font-semibold">{status.hot_snapshots}</div>
              </div>
              <div className="rounded-xl border border-border bg-muted/20 p-3">
                <div className="text-[11px] text-muted-foreground">Warm / Daily</div>
                <div className="mt-1 text-lg font-semibold">{status.warm_snapshots}</div>
              </div>
              <div className="rounded-xl border border-border bg-muted/20 p-3">
                <div className="text-[11px] text-muted-foreground">Cold / Weekly</div>
                <div className="mt-1 text-lg font-semibold">{status.cold_snapshots}</div>
              </div>
              <div className="rounded-xl border border-border bg-muted/20 p-3">
                <div className="text-[11px] text-muted-foreground">DR Footprint</div>
                <div className="mt-1 text-lg font-semibold">{formatBytes(status.total_snapshot_bytes)}</div>
              </div>
              <div className="rounded-xl border border-border bg-muted/20 p-3">
                <div className="text-[11px] text-muted-foreground">Quarantined</div>
                <div className="mt-1 text-lg font-semibold">{status.quarantined_objects.length}</div>
              </div>
              <div className="rounded-xl border border-border bg-muted/20 p-3">
                <div className="text-[11px] text-muted-foreground">Last Scrub</div>
                <div className="mt-1 text-sm font-semibold">
                  {formatRelativeTime(status.schedule.last_scrub_at_ms)}
                </div>
                <div className="text-[10px] text-muted-foreground">
                  {status.schedule.total_auto_recoveries} auto-heals
                </div>
              </div>
            </div>

            {status.corrupt_snapshots > 0 && (
              <div className="flex items-center gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {status.corrupt_snapshots} snapshot(s) failed CRC32 verification. Run Maintenance to
                  evict damaged backups and capture fresh verified checkpoints.
                </span>
              </div>
            )}

            {canWriteOps && status.critical_keys.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-muted-foreground">Protected stores:</span>
                {status.critical_keys.slice(0, 8).map((key) => (
                  <button
                    key={key}
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleQuickSnapshot(key)}
                    title={`Capture verified Hot snapshot of ${key}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2 py-1 font-mono text-[11px] text-foreground transition hover:bg-muted/60 disabled:opacity-50"
                  >
                    <Camera className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
                    <span>{key}</span>
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Filter snapshots by tier">
                {tierTabs.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={tierFilter === tab.id}
                    onClick={() => setTierFilter(tab.id)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                      tierFilter === tab.id
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground"
                    }`}
                  >
                    {tab.label} <span className="opacity-75">({tab.count})</span>
                  </button>
                ))}
              </div>
              <div className="relative min-w-[180px]">
                <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter snapshots…"
                  aria-label="Filter snapshots"
                  className="w-full rounded-lg border border-border bg-background py-1 pe-2.5 ps-8 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                />
              </div>
            </div>

            {filteredSnapshots.length > 0 ? (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <Database className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    Showing {Math.min(filteredSnapshots.length, 10)} of {filteredSnapshots.length} snapshots
                    ({status.critical_keys.length} protected stores)
                  </span>
                </div>
                <div className="divide-y divide-border rounded-xl border border-border">
                  {filteredSnapshots.slice(0, 10).map((snap) => {
                    const isConfirming = confirmRestoreKey === snap.snapshot_key;
                    return (
                      <div
                        key={snap.snapshot_key}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-mono text-[11px] font-medium text-foreground">
                            {snap.source_key}
                          </span>
                          <span className="ms-2 text-muted-foreground">
                            {snap.format} · {snap.codec} · {formatBytes(snap.byte_len)} ·{" "}
                            {formatRelativeTime(snap.created_at_ms)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge tone="neutral">{snap.tier}</Badge>
                          <Badge tone={snap.crc32_valid ? "success" : "destructive"}>
                            {snap.crc32_valid ? "CRC32 OK" : "Corrupt"}
                          </Badge>
                          {canWriteOps && snap.crc32_valid && (
                            isConfirming ? (
                              <div className="flex items-center gap-1">
                                <Button
                                  size="sm"
                                  loading={busyAction === `restore:${snap.snapshot_key}`}
                                  disabled={busyAction !== null}
                                  onClick={() => void handlePitrRestore(snap)}
                                >
                                  Confirm PITR
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={busyAction !== null}
                                  onClick={() => setConfirmRestoreKey(null)}
                                >
                                  {t("common.cancel")}
                                </Button>
                              </div>
                            ) : (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busyAction !== null}
                                onClick={() => setConfirmRestoreKey(snap.snapshot_key)}
                              >
                                <History className="h-3 w-3" aria-hidden="true" />
                                <span>{t("console.ext.common.restore")}</span>
                              </Button>
                            )
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                {status.total_snapshots === 0 ? (
                  <>
                    No tiered snapshots captured yet. Click &ldquo;Run Maintenance&rdquo; or run{" "}
                    <code>galxai storage maintenance --force</code> to seed initial DR tiers.
                  </>
                ) : (
                  "No snapshots match the current tier/search filter."
                )}
              </p>
            )}
          </>
        )}
      </CardBody>
    </Card>
  );
}
