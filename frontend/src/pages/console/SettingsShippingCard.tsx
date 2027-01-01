// [LAYER: UI]
import { useEffect, useState, type FormEvent } from "react";
import { ShieldCheck, Trash2, Truck } from "lucide-react";
import {
  deleteByocShippingConfig,
  getByocShippingConfig,
  saveByocShippingConfig,
  type ByocShippingProvider,
  type ByocShippingSummary,
} from "@/api/shipping";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Field, Input, Select } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";

const PROVIDER_LABELS: Record<ByocShippingProvider, string> = {
  easypost: "EasyPost (EZAK / EZTK key)",
  shippo: "Shippo (shippo_live / shippo_test token)",
  shipengine: "ShipEngine (API-Key)",
};

export function SettingsShippingCard() {
  const { activeSlug } = useAuth();
  const { toast } = useToast();
  const { t } = useI18n();

  const [summary, setSummary] = useState<ByocShippingSummary | null>(null);
  const [provider, setProvider] = useState<ByocShippingProvider>("easypost");
  const [apiKey, setApiKey] = useState("");
  const [testMode, setTestMode] = useState(true);
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [street1, setStreet1] = useState("");
  const [city, setCity] = useState("");
  const [stateCode, setStateCode] = useState("");
  const [zip, setZip] = useState("");
  const [country, setCountry] = useState("US");
  const [busy, setBusy] = useState(false);
  const [disconnectOpen, setDisconnectOpen] = useState(false);

  useEffect(() => {
    if (!activeSlug) return;
    let active = true;
    void getByocShippingConfig(activeSlug)
      .then((res) => {
        if (!active) return;
        setSummary(res);
        if (res.provider) setProvider(res.provider);
        setTestMode(Boolean(res.test_mode));
        if (res.ship_from) {
          setName(res.ship_from.name || "");
          setCompany(res.ship_from.company || "");
          setStreet1(res.ship_from.street1 || "");
          setCity(res.ship_from.city || "");
          setStateCode(res.ship_from.state || "");
          setZip(res.ship_from.zip || "");
          setCountry(res.ship_from.country || "US");
        }
      })
      .catch(() => {
        if (active) setSummary(null);
      });
    return () => {
      active = false;
    };
  }, [activeSlug]);

  if (!activeSlug) return null;

  const canReuseKey = Boolean(summary?.configured && summary.provider === provider);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!activeSlug) return;
    setBusy(true);
    try {
      const saved = await saveByocShippingConfig(activeSlug, {
        provider,
        api_key: apiKey.trim(),
        test_mode: testMode,
        ship_from: {
          name: name.trim(),
          company: company.trim() || undefined,
          street1: street1.trim(),
          city: city.trim(),
          state: stateCode.trim(),
          zip: zip.trim(),
          country: country.trim() || "US",
        },
      });
      setSummary(saved);
      setApiKey("");
      toast({
        kind: "success",
        title: "BYOC carrier credentials saved",
        description: `${PROVIDER_LABELS[provider].split(" ")[0]} key ending in ${saved.key_last4}`,
      });
    } catch (err) {
      toast({
        kind: "error",
        title: "Failed to save carrier credentials",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleDisconnect() {
    if (!activeSlug) return;
    setBusy(true);
    try {
      await deleteByocShippingConfig(activeSlug);
      setSummary({ configured: false, test_mode: false });
      setDisconnectOpen(false);
      toast({ kind: "info", title: "Carrier credentials removed" });
    } catch (err) {
      toast({
        kind: "error",
        title: "Disconnect failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title="BYOC Carrier & Label Credentials"
        description="Bring your own EasyPost, Shippo, or ShipEngine key to fetch rates and purchase labels directly on your carrier account."
        badge={
          summary?.configured ? (
            <Badge tone="success">
              Connected · ••••{summary.key_last4}
            </Badge>
          ) : (
            <Badge tone="neutral">{t("console.ext.connect.badgeNotConnected")}</Badge>
          )
        }
        actions={<Truck className="h-4 w-4 text-primary" aria-hidden="true" />}
      />
      <CardBody className="space-y-4">
        <div className="flex items-start gap-2.5 rounded-lg border border-border bg-muted/35 p-3 text-xs">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <p className="text-muted-foreground">
            Your API key is encrypted per store with AES-256-GCM and is never returned after save.
            GALXAI never fronts shipping funds — labels are billed directly to your own carrier account.
          </p>
        </div>

        <form onSubmit={handleSave} className="space-y-4 text-xs">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Carrier Aggregator" htmlFor="byoc-provider">
              <Select
                id="byoc-provider"
                value={provider}
                onChange={(e) => setProvider(e.target.value as ByocShippingProvider)}
              >
                <option value="easypost">{PROVIDER_LABELS.easypost}</option>
                <option value="shippo">{PROVIDER_LABELS.shippo}</option>
                <option value="shipengine">{PROVIDER_LABELS.shipengine}</option>
              </Select>
            </Field>
            <Field
              label={
                canReuseKey
                  ? `Replace API Key (optional · saved ••••${summary?.key_last4})`
                  : "Carrier API Key"
              }
              htmlFor="byoc-api-key"
              required={!canReuseKey}
            >
              <Input
                id="byoc-api-key"
                type="password"
                required={!canReuseKey}
                placeholder={
                  canReuseKey
                    ? `Leave blank to keep saved key ••••${summary?.key_last4}`
                    : "Paste your EasyPost / Shippo / ShipEngine key"
                }
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
              />
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Ship-From Contact Name" htmlFor="byoc-from-name" required>
              <Input
                id="byoc-from-name"
                required
                placeholder="Fulfillment Desk"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <Field label="Company (optional)" htmlFor="byoc-from-company">
              <Input
                id="byoc-from-company"
                placeholder="Studio Warehouse"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
              />
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <div className="sm:col-span-2">
              <Field label={t("store.checkout.address1")} htmlFor="byoc-from-street" required>
                <Input
                  id="byoc-from-street"
                  required
                  placeholder="100 Market St"
                  value={street1}
                  onChange={(e) => setStreet1(e.target.value)}
                />
              </Field>
            </div>
            <Field label={t("store.checkout.city")} htmlFor="byoc-from-city" required>
              <Input
                id="byoc-from-city"
                required
                placeholder="Austin"
                value={city}
                onChange={(e) => setCity(e.target.value)}
              />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label={t("store.checkout.region")} htmlFor="byoc-from-state">
                <Input
                  id="byoc-from-state"
                  placeholder="TX"
                  value={stateCode}
                  onChange={(e) => setStateCode(e.target.value)}
                />
              </Field>
              <Field label={t("store.checkout.postalCode")} htmlFor="byoc-from-zip" required>
                <Input
                  id="byoc-from-zip"
                  required
                  placeholder="78701"
                  value={zip}
                  onChange={(e) => setZip(e.target.value)}
                />
              </Field>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
            <label className="inline-flex items-center gap-2 cursor-pointer text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={testMode}
                onChange={(e) => setTestMode(e.target.checked)}
                className="rounded border-input"
              />
              <span>Sandbox / Test mode key</span>
            </label>
            <div className="flex items-center gap-2">
              {summary?.configured && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setDisconnectOpen(true)}
                >
                  <Trash2 className="h-3.5 w-3.5 text-destructive" aria-hidden="true" />
                  Disconnect
                </Button>
              )}
              <Button type="submit" size="sm" loading={busy}>
                {t("console.ext.common.saveChanges")}
              </Button>
            </div>
          </div>
        </form>
      </CardBody>

      <ConfirmDialog
        open={disconnectOpen}
        onClose={() => setDisconnectOpen(false)}
        tone="destructive"
        title="Disconnect carrier credentials?"
        description="Removing your BYOC carrier key disables live rate lookup and direct label purchasing until you connect a new key."
        confirmLabel="Disconnect"
        loading={busy}
        onConfirm={() => void handleDisconnect()}
      />
    </Card>
  );
}
