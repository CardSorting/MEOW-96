// [LAYER: UI]
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import { getTenantQuotas, setShardQuota } from "@/api/admin";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Field, Input } from "@/components/ui/Input";
import { PageHeader } from "@/components/ui/PageHeader";
import { KpiGridSkeleton } from "@/components/ui/Skeleton";
import { ErrorState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { hasAdminPermission } from "@/lib/admin-access";
import { useAuth } from "@/lib/auth-context";
import { formatNumber } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import type { TenantQuotaRecord } from "@/types/galx";

export function AdminConfigPage() {
  const { principal } = useAuth();
  const { toast } = useToast();
  const { t } = useI18n();
  const canWriteConfig = hasAdminPermission(principal, "platform:config:write");

  const [quotas, setQuotas] = useState<TenantQuotaRecord | null>(null);
  const [shardId, setShardId] = useState("");
  const [dailyRunLimit, setDailyRunLimit] = useState("1000");
  const [dailyTokenLimit, setDailyTokenLimit] = useState("1000000");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const q = await getTenantQuotas();
      setQuotas(q);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load quotas");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function executeShardQuota() {
    if (!shardId.trim() || !canWriteConfig) return;
    setBusy(true);
    try {
      const parsedRuns = Number.parseInt(dailyRunLimit.trim(), 10);
      const parsedTokens = Number.parseInt(dailyTokenLimit.trim(), 10);
      await setShardQuota(shardId.trim(), {
        ...(Number.isFinite(parsedRuns) && parsedRuns > 0
          ? { daily_run_limit: parsedRuns }
          : {}),
        ...(Number.isFinite(parsedTokens) && parsedTokens > 0
          ? { daily_token_limit: parsedTokens }
          : {}),
      });
      toast({ kind: "success", title: `Shard quota updated (${shardId.trim()})` });
      setShardId("");
      await load();
    } catch (err) {
      toast({
        kind: "error",
        title: "Failed to update shard quota",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  function handleShardQuotaSubmit(e: FormEvent) {
    e.preventDefault();
    if (!shardId.trim() || !canWriteConfig) return;
    setConfirmOpen(true);
  }

  const shardEntries = Object.values(quotas?.shard_quotas ?? {});

  if (loading && !quotas) {
    return (
      <div className="space-y-6">
        <PageHeader
          title={t("admin.page.config")}
          description={t("admin.ext.config.desc")}
        />
        <KpiGridSkeleton count={2} />
      </div>
    );
  }
  if (error && !quotas) return <ErrorState message={error} onRetry={() => void load()} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("admin.page.config")}
        description={t("admin.ext.config.desc")}
        actions={
          <>
            <Link
              to={ROUTES.adminBilling}
              className="inline-flex items-center rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted"
            >
              {t("admin.nav.billing")}
            </Link>
            <Link
              to={ROUTES.adminOperations}
              className="inline-flex items-center rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted"
            >
              {t("admin.nav.operations")}
            </Link>
            <Button size="sm" variant="outline" onClick={() => void load()} loading={loading}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {t("console.ext.common.refresh")}
            </Button>
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title={t("admin.ext.config.quotaPolicyTitle")} />
          <CardBody className="space-y-3 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Tenant / Tier</span>
              <span className="font-mono font-semibold">
                {quotas?.tenant_id ?? "—"} · {quotas?.tier ?? "—"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Shards (Active / Max)</span>
              <span>
                {formatNumber(quotas?.usage?.active_shards ?? 0)} /{" "}
                {formatNumber(quotas?.policy?.max_shards ?? 0)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Max Concurrency / Shard</span>
              <span>{formatNumber(quotas?.policy?.max_concurrency_per_shard ?? 0)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Daily Runs (Used / Limit)</span>
              <span>
                {formatNumber(quotas?.usage?.runs_used ?? 0)} /{" "}
                {formatNumber(quotas?.policy?.daily_run_limit ?? 0)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Daily Tokens (Used / Limit)</span>
              <span>
                {formatNumber(quotas?.usage?.tokens_used ?? 0)} /{" "}
                {formatNumber(quotas?.policy?.daily_token_limit ?? 0)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Monthly Token Limit</span>
              <span>{formatNumber(quotas?.policy?.monthly_token_limit ?? 0)}</span>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title={t("admin.ext.config.shardQuotaTitle")}
            description={t("admin.ext.config.desc")}
          />
          <CardBody>
            <form onSubmit={handleShardQuotaSubmit} className="space-y-4">
              <Field label="Shard ID" htmlFor="cfg-shard" required>
                <Input
                  id="cfg-shard"
                  required
                  disabled={!canWriteConfig}
                  placeholder="shard_primary"
                  value={shardId}
                  onChange={(e) => setShardId(e.target.value)}
                />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Daily Run Limit" htmlFor="cfg-daily-runs">
                  <Input
                    id="cfg-daily-runs"
                    type="number"
                    min={1}
                    disabled={!canWriteConfig}
                    value={dailyRunLimit}
                    onChange={(e) => setDailyRunLimit(e.target.value)}
                  />
                </Field>
                <Field label="Daily Token Limit" htmlFor="cfg-daily-tokens">
                  <Input
                    id="cfg-daily-tokens"
                    type="number"
                    min={1}
                    disabled={!canWriteConfig}
                    value={dailyTokenLimit}
                    onChange={(e) => setDailyTokenLimit(e.target.value)}
                  />
                </Field>
              </div>
              {!canWriteConfig && (
                <p className="text-xs text-muted-foreground">
                  {t("admin.ext.common.readOnlyPerm", { permission: "platform:config:write" })}
                </p>
              )}
              <Button type="submit" loading={busy} disabled={!canWriteConfig || busy}>
                {t("admin.ext.config.updateQuota")}
              </Button>
            </form>
          </CardBody>
        </Card>
      </div>

      {shardEntries.length > 0 && (
        <Card>
          <CardHeader title={`Per-Shard Quotas (${shardEntries.length})`} />
          <CardBody className="divide-y divide-border p-0 text-xs">
            {shardEntries.map((s) => (
              <div key={s.shard_id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                <span className="font-mono font-semibold">{s.shard_id}</span>
                <span className="text-muted-foreground">
                  Runs: {formatNumber(s.runs_used)} / {s.daily_run_limit ? formatNumber(s.daily_run_limit) : "tier default"} · Tokens:{" "}
                  {formatNumber(s.tokens_used)} / {s.daily_token_limit ? formatNumber(s.daily_token_limit) : "tier default"}
                </span>
              </div>
            ))}
          </CardBody>
        </Card>
      )}

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={async () => {
          setConfirmOpen(false);
          await executeShardQuota();
        }}
        title={`Update shard quota for "${shardId.trim()}"?`}
        description="This immediately updates daily run and token enforcement limits for the shard."
        confirmLabel="Update Quota"
        loading={busy}
      />
    </div>
  );
}
