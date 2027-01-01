// [LAYER: UI]
import { Check, Lock } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { useI18n } from "@/i18n/context";
import type { TenantBillingSummary } from "@/types/galx";

function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 MB";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) {
    const gb = mb / 1024;
    return `${gb >= 100 ? gb.toFixed(0) : gb.toFixed(1)} GB`;
  }
  return `${mb >= 10 ? mb.toFixed(0) : mb.toFixed(1)} MB`;
}

export function PlanUsageLimitsCard({ summary }: { summary: TenantBillingSummary }) {
  const { t } = useI18n();
  const { plan, billing } = summary;
  const maxStores = Math.max(plan.max_storefronts, 1);
  const storePct = Math.min(100, Math.round((summary.storefront_count / maxStores) * 100));

  const quotaBytes =
    summary.storage_quota_bytes > 0
      ? summary.storage_quota_bytes
      : plan.storage_quota_mb * 1024 * 1024;
  const usedBytes = Math.max(0, summary.storage_used_bytes || 0);
  const storagePct =
    quotaBytes > 0 ? Math.min(100, Math.round((usedBytes / quotaBytes) * 100)) : 0;

  const capabilities = [
    { label: "Custom domains & SSL", enabled: plan.allow_custom_domain },
    { label: "Multi-currency pricing", enabled: plan.allow_multi_currency },
    { label: "Paid memberships, PPV & DMs", enabled: plan.allow_paid_memberships_and_ppv },
  ];

  return (
    <Card>
      <CardHeader
        title={t("console.ext.billing.usageTitle")}
        description={`Real-time limits enforced for ${plan.name} (${billing.billing_interval} cycle).`}
        actions={
          <Badge tone={plan.tier === "free" ? "warning" : "primary"}>
            {plan.name}
          </Badge>
        }
      />
      <CardBody className="space-y-4">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5 rounded-lg border border-border p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">{t("console.ext.billing.storefronts")}</span>
              <span className="font-mono font-semibold text-foreground">
                {summary.storefront_count} / {plan.max_storefronts}
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className={`h-full rounded-full ${storePct >= 90 ? "bg-warning" : "bg-primary"}`}
                style={{ width: `${storePct}%` }}
              />
            </div>
          </div>

          <div className="space-y-1.5 rounded-lg border border-border p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">{t("console.ext.billing.mediaStorage")}</span>
              <span className="font-mono font-semibold text-foreground">
                {formatStorageBytes(usedBytes)} / {formatStorageBytes(quotaBytes)}
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className={`h-full rounded-full ${storagePct >= 90 ? "bg-warning" : "bg-primary"}`}
                style={{ width: `${storagePct}%` }}
              />
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-lg border border-border p-3 text-xs">
            <span className="text-muted-foreground">{t("console.ext.billing.productsPerStore")}</span>
            <span className="mt-1 font-mono text-sm font-semibold text-foreground">
              {plan.max_products_per_store == null
                ? t("console.ext.billing.unlimited")
                : t("console.ext.billing.upTo", { count: plan.max_products_per_store })}
            </span>
          </div>

          <div className="flex flex-col justify-between rounded-lg border border-border p-3 text-xs">
            <span className="text-muted-foreground">{t("console.ext.billing.staffSeats")}</span>
            <span className="mt-1 font-mono text-sm font-semibold text-foreground">
              {plan.max_staff_per_store == null
                ? t("console.ext.billing.unlimited")
                : t("console.ext.billing.upTo", { count: plan.max_staff_per_store })}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {capabilities.map((cap) => (
            <span
              key={cap.label}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${
                cap.enabled
                  ? "border-success/30 bg-success/10 text-foreground"
                  : "border-border bg-muted/40 text-muted-foreground"
              }`}
            >
              {cap.enabled ? (
                <Check className="h-3 w-3 text-success" aria-hidden="true" />
              ) : (
                <Lock className="h-3 w-3 text-muted-foreground" aria-hidden="true" />
              )}
              <span>{cap.label}</span>
            </span>
          ))}
        </div>
      </CardBody>
    </Card>
  );
}
