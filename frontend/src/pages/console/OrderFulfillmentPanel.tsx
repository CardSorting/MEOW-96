// [LAYER: UI]
import { useState, type FormEvent } from "react";
import { ChevronDown, ChevronUp, PackageCheck, Truck } from "lucide-react";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field, Input } from "@/components/ui/Input";
import { useI18n } from "@/i18n/context";
import type { OrderFulfillmentSchemaDescriptor } from "@/lib/order-schemas";
import type {
  CmsCustomerRecord,
  CmsOrderRecord,
  CmsShipmentRecord,
} from "@/types/galx";
import { OrderDetailByocPanel } from "./OrderDetailByocPanel";
import { OrderDetailUberPanel } from "./OrderDetailUberPanel";

const CARRIER_PRESETS = ["USPS", "UPS", "FedEx", "DHL"];

interface OrderFulfillmentPanelProps {
  activeSlug: string;
  order: CmsOrderRecord;
  customer: CmsCustomerRecord | null;
  schema: OrderFulfillmentSchemaDescriptor;
  orderShipments: CmsShipmentRecord[];
  carrier: string;
  setCarrier: (val: string) => void;
  trackingNumber: string;
  setTrackingNumber: (val: string) => void;
  busy: boolean;
  onFulfill: (e: FormEvent) => Promise<void> | void;
  onLabelPurchased: () => Promise<void>;
}

export function OrderFulfillmentPanel({
  activeSlug,
  order,
  customer,
  schema,
  orderShipments,
  carrier,
  setCarrier,
  trackingNumber,
  setTrackingNumber,
  busy,
  onFulfill,
  onLabelPurchased,
}: OrderFulfillmentPanelProps) {
  const { t } = useI18n();
  const [showBuyLabel, setShowBuyLabel] = useState(false);
  const isCancelled = order.status.toLowerCase() === "cancelled";

  if (schema.kind === "local_delivery") {
    return (
      <Card>
        <CardHeader
          title="Next step: Dispatch local delivery"
          description="Quote and dispatch a courier or assign this order to your store delivery route."
          actions={<Badge tone="neutral">{schema.shortLabel}</Badge>}
        />
        <CardBody className="space-y-4">
          <OrderDetailUberPanel
            activeSlug={activeSlug}
            orderId={order.order_id}
            order={order}
            customer={customer}
            orderShipments={orderShipments}
            disabled={isCancelled}
            onLabelPurchased={onLabelPurchased}
          />
        </CardBody>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader
        title="Next step: Ship this order"
        description="Enter a carrier and tracking number to notify the buyer and mark this order fulfilled."
        actions={<Truck className="h-4 w-4 text-primary" aria-hidden="true" />}
      />
      <CardBody className="space-y-4">
        {orderShipments.length > 0 && (
          <div className="space-y-2">
            {orderShipments.map((s) => (
              <div
                key={s.shipment_id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background-lighter px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold">{s.carrier}</span>{" "}
                  <span className="font-mono text-muted-foreground">{s.tracking_number}</span>
                </div>
                <Badge tone={statusTone(s.status)}>{formatStatusLabel(s.status)}</Badge>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={onFulfill} className="space-y-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {CARRIER_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setCarrier(preset)}
                className={`cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  carrier === preset
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border bg-card text-muted-foreground hover:text-foreground"
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label={t("console.ext.orders.carrier")} htmlFor="detail-fulfill-carrier" required>
              <Input
                id="detail-fulfill-carrier"
                name="carrier"
                required
                value={carrier}
                onChange={(e) => setCarrier(e.target.value)}
              />
            </Field>
            <Field label={t("console.ext.orders.trackingNumber")} htmlFor="detail-fulfill-track" required>
              <Input
                id="detail-fulfill-track"
                name="tracking_number"
                required
                placeholder="1Z999AA101..."
                value={trackingNumber}
                onChange={(e) => setTrackingNumber(e.target.value)}
              />
            </Field>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button
              type="submit"
              size="sm"
              disabled={isCancelled}
              loading={busy}
            >
              <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />
              {t("console.ext.orders.markShipped")}
            </Button>
            <button
              type="button"
              onClick={() => setShowBuyLabel((v) => !v)}
              className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>Need a shipping label?</span>
              {showBuyLabel ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          </div>
        </form>

        {showBuyLabel && (
          <div className="border-t border-border pt-4">
            <OrderDetailByocPanel
              activeSlug={activeSlug}
              orderId={order.order_id}
              order={order}
              customer={customer}
              disabled={isCancelled}
              onLabelPurchased={onLabelPurchased}
            />
          </div>
        )}
      </CardBody>
    </Card>
  );
}
