// [LAYER: UI]
import { ExternalLink } from "lucide-react";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/StateViews";
import { useI18n } from "@/i18n/context";
import { sanitizeExternalUrl } from "@/lib/socials";
import type { BillingInvoiceRecord } from "@/types/galx";

export function BillingInvoicesCard({ invoices }: { invoices: BillingInvoiceRecord[] }) {
  const { t, formatMoney, formatDate } = useI18n();
  return (
    <Card>
      <CardHeader
        title={t("console.ext.billing.invoicesTitle")}
        description="Live Stripe invoices synchronized automatically from invoice.paid and invoice.payment_failed webhooks."
      />
      <CardBody>
        {!invoices.length ? (
          <EmptyState
            title={t("console.ext.billing.noInvoices")}
            description="Invoices appear here automatically once a paid Stripe subscription billing cycle starts."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border text-muted-foreground">
                <tr>
                  <th scope="col" className="py-2 pr-4 font-medium">{t("console.ext.billing.invoice")}</th>
                  <th scope="col" className="py-2 pr-4 font-medium">{t("common.status")}</th>
                  <th scope="col" className="py-2 pr-4 font-medium">{t("console.ext.common.paid")}</th>
                  <th scope="col" className="py-2 pr-4 font-medium">{t("console.ext.billing.due")}</th>
                  <th scope="col" className="py-2 pr-4 font-medium">{t("console.ext.common.created")}</th>
                  <th scope="col" className="py-2 font-medium">{t("console.ext.billing.links")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {invoices.map((inv) => (
                  <tr key={inv.invoice_id}>
                    <td className="py-2.5 pr-4 font-mono text-foreground">{inv.invoice_id}</td>
                    <td className="py-2.5 pr-4">
                      <Badge tone={statusTone(inv.status)}>{formatStatusLabel(inv.status)}</Badge>
                    </td>
                    <td className="py-2.5 pr-4 font-mono">
                      {formatMoney(inv.amount_paid_cents, inv.currency.toUpperCase())}
                    </td>
                    <td className="py-2.5 pr-4 font-mono">
                      {formatMoney(inv.amount_due_cents, inv.currency.toUpperCase())}
                    </td>
                    <td className="py-2.5 pr-4 text-muted-foreground">
                      {formatDate(inv.created_at)}
                    </td>
                    <td className="py-2.5">
                      {(() => {
                        const safeInvoiceUrl = inv.hosted_invoice_url
                          ? sanitizeExternalUrl(inv.hosted_invoice_url)
                          : null;
                        return safeInvoiceUrl && !/^mailto:/i.test(safeInvoiceUrl) ? (
                          <a
                            href={safeInvoiceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                          >
                            {t("console.ext.common.view")}
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        );
                      })()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
