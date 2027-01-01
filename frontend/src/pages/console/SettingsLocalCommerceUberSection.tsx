// [LAYER: UI]
import { Copy } from "lucide-react";
import type { LocalCommerceConfigSummary, UndeliverableAction } from "@/api/local-commerce";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";

interface SettingsLocalCommerceUberSectionProps {
  enabled: boolean;
  summary: LocalCommerceConfigSummary | null;
  sandboxMode: boolean;
  setSandboxMode: (v: boolean) => void;
  roboCourierMode: boolean;
  setRoboCourierMode: (v: boolean) => void;
  customerId: string;
  setCustomerId: (v: string) => void;
  clientId: string;
  setClientId: (v: string) => void;
  clientSecret: string;
  setClientSecret: (v: string) => void;
  webhookKey: string;
  setWebhookKey: (v: string) => void;
  fullWebhookUrl: string;
  flatFeeUsd: string;
  setFlatFeeUsd: (v: string) => void;
  freeOverUsd: string;
  setFreeOverUsd: (v: string) => void;
  maxSurgeUsd: string;
  setMaxSurgeUsd: (v: string) => void;
  sigAboveUsd: string;
  setSigAboveUsd: (v: string) => void;
  requirePhotoProof: boolean;
  setRequirePhotoProof: (v: boolean) => void;
  undeliverableAction: UndeliverableAction;
  setUndeliverableAction: (v: UndeliverableAction) => void;
}

const MOBILE_INPUT = "min-h-11 text-base sm:min-h-0 sm:text-sm";

export function SettingsLocalCommerceUberSection({
  enabled,
  summary,
  sandboxMode,
  setSandboxMode,
  roboCourierMode,
  setRoboCourierMode,
  customerId,
  setCustomerId,
  clientId,
  setClientId,
  clientSecret,
  setClientSecret,
  webhookKey,
  setWebhookKey,
  fullWebhookUrl,
  flatFeeUsd,
  setFlatFeeUsd,
  freeOverUsd,
  setFreeOverUsd,
  maxSurgeUsd,
  setMaxSurgeUsd,
  sigAboveUsd,
  setSigAboveUsd,
  requirePhotoProof,
  setRequirePhotoProof,
  undeliverableAction,
  setUndeliverableAction,
}: SettingsLocalCommerceUberSectionProps) {
  const { toast } = useToast();
  const { t } = useI18n();
  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-xl border border-border bg-background-lighter p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold text-foreground">
            {t("console.ext.orders.uberDirect")}
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 sm:min-h-0">
              <input
                type="checkbox"
                checked={sandboxMode}
                onChange={(e) => setSandboxMode(e.target.checked)}
                className="h-4 w-4 rounded border-input"
              />
              Sandbox Mode
            </label>
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 sm:min-h-0">
              <input
                type="checkbox"
                checked={roboCourierMode}
                onChange={(e) => setRoboCourierMode(e.target.checked)}
                className="h-4 w-4 rounded border-input"
              />
              Robo Courier Simulation
            </label>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Uber Customer ID" htmlFor="lc-customer-id">
            <Input
              id="lc-customer-id"
              className={MOBILE_INPUT}
              placeholder="sandbox_sim_store or Uber UUID"
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
            />
          </Field>
          <Field
            label={
              summary?.client_id_last4
                ? `OAuth Client ID (saved ••••${summary.client_id_last4})`
                : "OAuth Client ID"
            }
            htmlFor="lc-client-id"
          >
            <Input
              id="lc-client-id"
              className={MOBILE_INPUT}
              type="password"
              autoComplete="off"
              placeholder={summary?.client_id_last4 ? "Leave blank to keep saved" : "sandbox_sim_client..."}
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
            />
          </Field>
          <Field
            label={
              summary?.client_secret_last4
                ? `OAuth Client Secret (saved ••••${summary.client_secret_last4})`
                : "OAuth Client Secret"
            }
            htmlFor="lc-client-secret"
          >
            <Input
              id="lc-client-secret"
              className={MOBILE_INPUT}
              type="password"
              autoComplete="off"
              placeholder={summary?.client_secret_last4 ? "Leave blank to keep saved" : "Uber OAuth secret"}
              value={clientSecret}
              onChange={(e) => setClientSecret(e.target.value)}
            />
          </Field>
          <Field
            label={
              summary?.webhook_secret_last4
                ? `Webhook Signing Key (saved ••••${summary.webhook_secret_last4})`
                : "Webhook HMAC Signing Key"
            }
            htmlFor="lc-webhook-key"
          >
            <Input
              id="lc-webhook-key"
              className={MOBILE_INPUT}
              type="password"
              autoComplete="off"
              placeholder={summary?.webhook_secret_last4 ? "Leave blank to keep saved" : "whsec_..."}
              value={webhookKey}
              onChange={(e) => setWebhookKey(e.target.value)}
            />
          </Field>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2 text-xs">
          <div className="min-w-0 flex-1 break-all font-mono text-[11px] text-muted-foreground sm:truncate">
            Webhook URL: {fullWebhookUrl}
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="min-h-11 sm:min-h-0"
            onClick={() => {
              void navigator.clipboard?.writeText(fullWebhookUrl);
              toast({ kind: "info", title: "Webhook URL copied" });
            }}
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            {t("common.copy")}
          </Button>
        </div>
      </div>

      {enabled && (
        <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-3.5">
          <div className="text-xs font-semibold text-foreground">
            Uber Direct Fees, Surge &amp; Proof Rules
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Flat Customer Fee USD (blank = live quote)" htmlFor="lc-flat-fee">
              <Input
                id="lc-flat-fee"
                className={MOBILE_INPUT}
                placeholder="e.g. 6.99"
                value={flatFeeUsd}
                onChange={(e) => setFlatFeeUsd(e.target.value)}
              />
            </Field>
            <Field label="Free Delivery Over USD" htmlFor="lc-free-over">
              <Input
                id="lc-free-over"
                className={MOBILE_INPUT}
                placeholder="e.g. 150.00"
                value={freeOverUsd}
                onChange={(e) => setFreeOverUsd(e.target.value)}
              />
            </Field>
            <Field label="Max Courier Surge Cap USD" htmlFor="lc-surge-cap">
              <Input
                id="lc-surge-cap"
                className={MOBILE_INPUT}
                value={maxSurgeUsd}
                onChange={(e) => setMaxSurgeUsd(e.target.value)}
              />
            </Field>
            <Field label="Require Signature Above USD" htmlFor="lc-sig-thresh">
              <Input
                id="lc-sig-thresh"
                className={MOBILE_INPUT}
                placeholder="e.g. 250.00"
                value={sigAboveUsd}
                onChange={(e) => setSigAboveUsd(e.target.value)}
              />
            </Field>
            <Field label="Undeliverable Action" htmlFor="lc-undeliverable">
              <Select
                id="lc-undeliverable"
                className={MOBILE_INPUT}
                value={undeliverableAction}
                onChange={(e) => setUndeliverableAction(e.target.value as UndeliverableAction)}
              >
                <option value="return">Return to Store (High-Value Safe)</option>
                <option value="leave_at_door">Leave at Door</option>
              </Select>
            </Field>
          </div>
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-xs text-foreground sm:min-h-0">
            <input
              type="checkbox"
              checked={requirePhotoProof}
              onChange={(e) => setRequirePhotoProof(e.target.checked)}
              className="h-4 w-4 rounded border-input"
            />
            Require Uber courier Dropoff Photo Proof
          </label>
        </div>
      )}
    </div>
  );
}
