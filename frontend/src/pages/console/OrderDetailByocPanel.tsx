// [LAYER: UI]
import { useEffect, useState } from "react";
import { ExternalLink, Package, Printer } from "lucide-react";
import { Link } from "react-router-dom";
import {
  buyByocOrderLabel,
  fetchByocOrderRates,
  getByocShippingConfig,
  type ByocShippingSummary,
  type PurchasedShippingLabel,
  type ShippingRateQuote,
} from "@/api/shipping";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { classifyDeliveryNote } from "@/lib/delivery-route-helpers";
import { formatPickupCode } from "@/lib/local-commerce-ops";
import { ROUTES } from "@/lib/routes";
import { sanitizeExternalUrl } from "@/lib/socials";
import { buildPirateShipOrdersCsv, downloadCsvFile } from "@/lib/shipping-helpers";
import type { CmsCustomerRecord, CmsOrderRecord } from "@/types/galx";

interface OrderDetailByocPanelProps {
  activeSlug: string;
  orderId: string;
  order?: CmsOrderRecord;
  customer?: CmsCustomerRecord | null;
  disabled: boolean;
  onLabelPurchased: () => Promise<void>;
}

export function OrderDetailByocPanel({
  activeSlug,
  orderId,
  order,
  customer,
  disabled,
  onLabelPurchased,
}: OrderDetailByocPanelProps) {
  const { toast } = useToast();
  const { t, formatMoney } = useI18n();

  const [config, setConfig] = useState<ByocShippingSummary | null>(null);
  const [weightOz, setWeightOz] = useState("16");
  const [lengthIn, setLengthIn] = useState("10");
  const [widthIn, setWidthIn] = useState("8");
  const [heightIn, setHeightIn] = useState("4");
  const [rates, setRates] = useState<ShippingRateQuote[]>([]);
  const [selectedRateId, setSelectedRateId] = useState<string>("");
  const [purchased, setPurchased] = useState<PurchasedShippingLabel | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void getByocShippingConfig(activeSlug)
      .then((res) => {
        if (active) setConfig(res);
      })
      .catch(() => {
        if (active) setConfig(null);
      });
    return () => {
      active = false;
    };
  }, [activeSlug]);

  if (!config) return null;

  if (!config.configured) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-muted/25 p-3.5 text-xs space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-foreground">
            Direct Rate Quotes &amp; Label Buying (BYOC)
          </span>
          <Badge tone="neutral">Not Configured</Badge>
        </div>
        <p className="text-muted-foreground">
          Connect your own EasyPost, Shippo, or ShipEngine key to fetch rates and buy labels on
          your own carrier account — or export unfulfilled orders as CSV for Pirate Ship.
        </p>
        <div className="flex flex-wrap gap-2">
          <Link
            to={ROUTES.consoleSettingsSection("developers")}
            className="inline-flex h-7 items-center rounded-md border border-border bg-card px-2.5 text-[11px] font-medium text-foreground hover:bg-muted"
          >
            {t("console.ext.common.configure")} &rarr;
          </Link>
          {order ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                const customerMap = new Map<string, CmsCustomerRecord>();
                if (customer) customerMap.set(customer.customer_id, customer);
                const csv = buildPirateShipOrdersCsv([order], customerMap);
                downloadCsvFile(`pirate-ship-${order.order_id}.csv`, csv);
                toast({
                  kind: "success",
                  title: "Exported Pirate Ship CSV",
                  description: `Ready to import ${order.order_id} into Pirate Ship, Shippo, or EasyPost.`,
                });
              }}
            >
              {t("console.ext.common.export")} CSV
            </Button>
          ) : (
            <Link
              to={ROUTES.consoleOrders}
              className="inline-flex h-7 items-center rounded-md border border-border bg-card px-2.5 text-[11px] font-medium text-foreground hover:bg-muted"
            >
              {t("console.ext.common.export")} CSV
            </Link>
          )}
        </div>
      </div>
    );
  }

  async function handleFetchRates() {
    setBusy(true);
    setRates([]);
    setSelectedRateId("");
    try {
      const res = await fetchByocOrderRates(activeSlug, orderId, {
        weight_oz: Number.parseFloat(weightOz) || 16,
        length_in: Number.parseFloat(lengthIn) || 10,
        width_in: Number.parseFloat(widthIn) || 8,
        height_in: Number.parseFloat(heightIn) || 4,
      });
      setRates(res.rates);
      if (res.rates[0]) setSelectedRateId(res.rates[0].rate_id);
      if (res.rates.length === 0) {
        toast({ kind: "info", title: "No carrier rates returned for these dimensions" });
      }
    } catch (err) {
      toast({
        kind: "error",
        title: "Rate lookup failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleBuyLabel() {
    const chosen = rates.find((r) => r.rate_id === selectedRateId);
    if (!chosen) return;
    setBusy(true);
    try {
      const res = await buyByocOrderLabel(activeSlug, orderId, {
        rate_id: chosen.rate_id,
        shipment_ref: chosen.shipment_ref,
        carrier: chosen.carrier,
      });
      setPurchased(res.label);
      setRates([]);
      await onLabelPurchased();
      toast({
        kind: "success",
        title: "Label purchased on your carrier account",
        description: `${res.label.carrier} · ${res.label.tracking_number}`,
      });
    } catch (err) {
      toast({
        kind: "error",
        title: "Label purchase failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold text-foreground">
          <Package className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          <span>Buy Label via Your {config.provider?.toUpperCase()} Account</span>
          <span className="rounded border border-primary/30 bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-primary">
            {formatPickupCode(orderId)}
          </span>
        </div>
        <Badge tone="neutral">Key ••••{config.key_last4}</Badge>
      </div>

      {(() => {
        const noteInfo = classifyDeliveryNote(order?.shipping_address?.delivery_instructions);
        if (!noteInfo) return null;
        return (
          <div className="rounded-lg border border-amber-500/50 bg-amber-500/10 px-2.5 py-2 text-xs text-foreground">
            <strong>Special Instructions:</strong> {noteInfo.text}
          </div>
        );
      })()}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Field label="Weight (oz)" htmlFor="byoc-wt">
          <Input
            id="byoc-wt"
            type="number"
            min="0.1"
            step="0.1"
            value={weightOz}
            onChange={(e) => setWeightOz(e.target.value)}
          />
        </Field>
        <Field label="L (in)" htmlFor="byoc-len">
          <Input
            id="byoc-len"
            type="number"
            min="1"
            value={lengthIn}
            onChange={(e) => setLengthIn(e.target.value)}
          />
        </Field>
        <Field label="W (in)" htmlFor="byoc-wid">
          <Input
            id="byoc-wid"
            type="number"
            min="1"
            value={widthIn}
            onChange={(e) => setWidthIn(e.target.value)}
          />
        </Field>
        <Field label="H (in)" htmlFor="byoc-hgt">
          <Input
            id="byoc-hgt"
            type="number"
            min="1"
            value={heightIn}
            onChange={(e) => setHeightIn(e.target.value)}
          />
        </Field>
      </div>

      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={disabled}
        loading={busy}
        onClick={() => void handleFetchRates()}
      >
        Fetch Live Rates
      </Button>

      {rates.length > 0 && (
        <div className="space-y-2 border-t border-border pt-3">
          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {rates.map((r) => (
              <label
                key={r.rate_id}
                className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 cursor-pointer ${selectedRateId === r.rate_id
                  ? "border-primary bg-primary/5"
                  : "border-border bg-card hover:bg-muted/40"
                  }`}
              >
                <span className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="byoc-rate"
                    checked={selectedRateId === r.rate_id}
                    onChange={() => setSelectedRateId(r.rate_id)}
                  />
                  <span className="font-medium text-foreground">
                    {r.carrier} · {r.service}
                  </span>
                  {r.est_days ? (
                    <span className="text-muted-foreground">({r.est_days}d)</span>
                  ) : null}
                </span>
                <span className="font-semibold tabular-nums">
                  {formatMoney(r.amount_cents, r.currency)}
                </span>
              </label>
            ))}
          </div>
          <Button
            type="button"
            size="sm"
            disabled={disabled || !selectedRateId}
            loading={busy}
            onClick={() => void handleBuyLabel()}
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            Buy Label on Your Carrier Account
          </Button>
        </div>
      )}

      {(() => {
        const safeLabelUrl = purchased?.label_url ? sanitizeExternalUrl(purchased.label_url) : null;
        if (!purchased?.label_url) return null;
        return (
          <div className="flex items-center justify-between rounded-lg border border-emerald-300 bg-emerald-50/70 px-3 py-2 text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">
            <span>
              Label ready: <strong className="font-mono">{purchased.tracking_number}</strong>
            </span>
            {safeLabelUrl && !/^mailto:/i.test(safeLabelUrl) && (
              <a
                href={safeLabelUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold underline"
              >
                Open Label PDF
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            )}
          </div>
        );
      })()}
    </div>
  );
}
