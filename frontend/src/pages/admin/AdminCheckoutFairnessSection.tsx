// [LAYER: UI]
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { useI18n } from "@/i18n/context";
import { formatNumber } from "@/lib/format";
import type { CheckoutAdmissionSnapshot } from "@/types/galx";

export function AdminCheckoutFairnessSection({
  admission,
}: {
  admission?: CheckoutAdmissionSnapshot;
}) {
  const { t } = useI18n();
  if (!admission) return null;
  const capacityRejections =
    admission.rejected_capacity_global +
    admission.rejected_capacity_tenant +
    admission.rejected_capacity_queue_full +
    admission.rejected_capacity_timeout;
  const permitsBalanced = admission.permits_acquired_total === admission.permits_released_total;

  return (
    <Card>
      <CardHeader
        title={t("admin.ext.audit.checkoutFairnessTitle")}
        description="Process-local checkout bulkhead, anti-monopoly fair reserve, round-robin wait queue, and semantic rejection split."
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone="neutral">Scope: {admission.enforcement_scope}</Badge>
            <Badge tone={permitsBalanced ? "success" : "warning"}>
              {permitsBalanced
                ? `Permits Balanced (${formatNumber(admission.permits_released_total)})`
                : `Permit Skew (${admission.permits_acquired_total}/${admission.permits_released_total})`}
            </Badge>
          </div>
        }
      />
      <CardBody className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <div className="rounded-lg border border-border bg-muted/20 p-3">
            <div className="text-muted-foreground">Checkout Slots</div>
            <div className="mt-1 font-mono font-semibold text-foreground">
              {admission.global_active} / {admission.global_max}
            </div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">
              Tenant cap {admission.per_tenant_max} · Reserve {admission.fair_reserve_slots}
            </div>
          </div>
          <div className="rounded-lg border border-border bg-muted/20 p-3">
            <div className="text-muted-foreground">Round-Robin Queue</div>
            <div className="mt-1 font-mono font-semibold text-foreground">
              {admission.queue_depth} / {admission.queue_max}
            </div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">
              Avg {admission.avg_wait_ms}ms · Max {admission.max_wait_ms}ms · Exp {admission.queue_expired_total}
            </div>
          </div>
          <div className="rounded-lg border border-border bg-muted/20 p-3">
            <div className="text-muted-foreground">Rejections (Cap / Abuse / Biz / Pay)</div>
            <div className="mt-1 font-mono font-semibold text-foreground">
              {formatNumber(capacityRejections)} / {formatNumber(admission.rejected_abuse_rate_limit)} /{" "}
              {formatNumber(admission.rejected_business_rule)} /{" "}
              {formatNumber(admission.rejected_payment_provider)}
            </div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">
              503 capacity never logged as 429 abuse
            </div>
          </div>
          <div className="rounded-lg border border-border bg-muted/20 p-3">
            <div className="text-muted-foreground">Settlement Outcomes</div>
            <div className="mt-1 font-mono font-semibold text-foreground">
              {formatNumber(admission.settled_ok_total)} OK ·{" "}
              {formatNumber(admission.settled_ambiguous_total)} Ambiguous
            </div>
            <div className="mt-0.5 text-[11px] text-muted-foreground">
              Immediate {formatNumber(admission.admitted_immediate_total)} · Queued{" "}
              {formatNumber(admission.admitted_queued_total)}
            </div>
          </div>
        </div>

        {admission.top_tenants.length > 0 && (
          <div className="divide-y divide-border rounded-lg border border-border">
            {admission.top_tenants.slice(0, 8).map((row) => (
              <div
                key={row.tenant_id}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-foreground">{row.tenant_id}</span>
                  <Badge tone="neutral">
                    active {row.active_permits} · queued {row.queued_waiters}
                  </Badge>
                </div>
                <div className="font-mono text-[11px] text-muted-foreground">
                  att:{formatNumber(row.attempts)} · imm:{formatNumber(row.admitted_immediate)} · q:
                  {formatNumber(row.admitted_queued)} · cap503:{formatNumber(row.rejected_capacity)} ·
                  rl429:{formatNumber(row.rejected_abuse)} · ok:{formatNumber(row.settled_ok)}
                </div>
              </div>
            ))}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
