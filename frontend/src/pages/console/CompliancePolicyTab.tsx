// [LAYER: UI]
import { type FormEvent } from "react";
import { CheckCircle2, ShieldAlert, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ContextualSaveBar } from "@/components/ui/ContextualSaveBar";
import { Field, Input, Select, Textarea } from "@/components/ui/Input";
import { useI18n } from "@/i18n/context";
import type { DmAccessMode } from "@/types/galx";

export function CompliancePolicyTab({
  storeName,
  dmAccessMode,
  requireConductAck,
  blockExternalLinks,
  maxPerMin,
  strikeThreshold,
  keywordsText,
  legalEntityName,
  copyrightNotice,
  dmcaContactEmail,
  r18Disclosed,
  r18MinimumAge,
  r18CustomNotice,
  dirty,
  busy,
  onDmAccessModeChange,
  onRequireConductAckChange,
  onBlockExternalLinksChange,
  onMaxPerMinChange,
  onStrikeThresholdChange,
  onKeywordsTextChange,
  onLegalEntityNameChange,
  onCopyrightNoticeChange,
  onDmcaContactEmailChange,
  onR18DisclosedChange,
  onR18MinimumAgeChange,
  onR18CustomNoticeChange,
  onDiscard,
  onSave,
}: {
  storeName: string;
  dmAccessMode: DmAccessMode;
  requireConductAck: boolean;
  blockExternalLinks: boolean;
  maxPerMin: string;
  strikeThreshold: string;
  keywordsText: string;
  legalEntityName: string;
  copyrightNotice: string;
  dmcaContactEmail: string;
  r18Disclosed: boolean;
  r18MinimumAge: number;
  r18CustomNotice: string;
  dirty: boolean;
  busy: boolean;
  onDmAccessModeChange: (v: DmAccessMode) => void;
  onRequireConductAckChange: (v: boolean) => void;
  onBlockExternalLinksChange: (v: boolean) => void;
  onMaxPerMinChange: (v: string) => void;
  onStrikeThresholdChange: (v: string) => void;
  onKeywordsTextChange: (v: string) => void;
  onLegalEntityNameChange: (v: string) => void;
  onCopyrightNoticeChange: (v: string) => void;
  onDmcaContactEmailChange: (v: string) => void;
  onR18DisclosedChange: (v: boolean) => void;
  onR18MinimumAgeChange: (v: number) => void;
  onR18CustomNoticeChange: (v: string) => void;
  onDiscard: () => void;
  onSave: () => Promise<void>;
}) {
  const { t } = useI18n();

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void onSave();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <ContextualSaveBar
        dirty={dirty}
        saving={busy}
        onSave={() => void onSave()}
        onDiscard={onDiscard}
        message="You have unsaved compliance and DM safety policy changes."
        saveLabel={t("console.ext.common.saveChanges")}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Direct Message Anti-Harassment Controls"
            description="Enforced server-side across customer DMs and broadcasts."
            actions={<SlidersHorizontal className="h-4 w-4 text-primary" aria-hidden="true" />}
          />
          <CardBody className="space-y-4 text-xs">
            <Field label="Who Can Start Direct Messages" htmlFor="pol-access">
              <Select
                id="pol-access"
                value={dmAccessMode}
                onChange={(e) => onDmAccessModeChange(e.target.value as DmAccessMode)}
              >
                <option value="open">Open (All Visitors)</option>
                <option value="authenticated_only">Signed-In Customer Accounts Only</option>
                <option value="subscribers_only">Active Paid Subscribers Only</option>
                <option value="disabled">{t("common.disabled")}</option>
              </Select>
            </Field>

            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={requireConductAck}
                onChange={(e) => onRequireConductAckChange(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                <strong>Require Conduct Policy Agreement</strong> before a customer sends their first
                direct message.
              </span>
            </label>

            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={blockExternalLinks}
                onChange={(e) => onBlockExternalLinksChange(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                <strong>Block External Links from Customers</strong> (prevents off-platform phishing
                and scam URLs in DMs).
              </span>
            </label>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Max Messages / Min (1–30)" htmlFor="pol-rpm">
                <Input
                  id="pol-rpm"
                  type="number"
                  min={1}
                  max={30}
                  value={maxPerMin}
                  onChange={(e) => onMaxPerMinChange(e.target.value)}
                />
              </Field>
              <Field label="Auto-Mute Strike Threshold (1–10)" htmlFor="pol-strikes">
                <Input
                  id="pol-strikes"
                  type="number"
                  min={1}
                  max={10}
                  value={strikeThreshold}
                  onChange={(e) => onStrikeThresholdChange(e.target.value)}
                />
              </Field>
            </div>

            <Field
              label="Custom Blocked Keywords (comma-separated)"
              htmlFor="pol-keywords"
              hint="Matched whole-word / case-insensitively in addition to built-in filters."
            >
              <Textarea
                id="pol-keywords"
                rows={2}
                placeholder="telegram, whatsapp, free-crypto"
                value={keywordsText}
                onChange={(e) => onKeywordsTextChange(e.target.value)}
              />
            </Field>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Copyright & DMCA Legal Notice Overrides"
            description="Displayed in your storefront footer and Copyright / DMCA Policy page."
            actions={<ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />}
          />
          <CardBody className="space-y-4 text-xs">
            <Field label="Legal Entity / Rights Holder Name" htmlFor="pol-entity">
              <Input
                id="pol-entity"
                placeholder={storeName}
                value={legalEntityName}
                onChange={(e) => onLegalEntityNameChange(e.target.value)}
              />
            </Field>

            <Field label="DMCA / IP Contact Email" htmlFor="pol-dmca">
              <Input
                id="pol-dmca"
                type="email"
                placeholder="legal@yourdomain.com"
                value={dmcaContactEmail}
                onChange={(e) => onDmcaContactEmailChange(e.target.value)}
              />
            </Field>

            <Field label="Custom Footer Copyright & Trademark Disclaimer" htmlFor="pol-notice">
              <Textarea
                id="pol-notice"
                rows={4}
                placeholder="Optional custom copyright disclaimer..."
                value={copyrightNotice}
                onChange={(e) => onCopyrightNoticeChange(e.target.value)}
              />
            </Field>

            <Button type="submit" loading={busy} className="w-full">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              {t("console.ext.common.saveChanges")}
            </Button>
          </CardBody>
        </Card>
      </div>

      {/* Mature Content & Age Verification (R18 / 18+) Self-Disclosure */}
      <Card>
        <CardHeader
          title="Mature Content & Age Verification (R18 / 18+)"
          description="Self-disclose mature content to automatically exclude your storefront from public Discover & Social Feeds while enabling a birthdate age gate for direct visitors."
          actions={<ShieldAlert className="h-4 w-4 text-amber-500" aria-hidden="true" />}
        />
        <CardBody className="space-y-4 text-xs">
          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-muted/20 p-3.5">
            <input
              type="checkbox"
              checked={r18Disclosed}
              onChange={(e) => onR18DisclosedChange(e.target.checked)}
              className="mt-0.5"
            />
            <div>
              <div className="font-semibold text-foreground">
                This storefront contains R18 / 18+ mature content
              </div>
              <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                {r18Disclosed
                  ? `Active: Your storefront, products, and feed posts are excluded from public Discover & Social Feeds. Visitors must verify their birthdate (${r18MinimumAge}+) before entering.`
                  : "Standard: Your storefront is eligible for public Discover & Social Feeds with no age gate."}
              </p>
            </div>
          </label>

          {r18Disclosed && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Minimum Required Age"
                htmlFor="pol-r18-age"
                hint="Visitors must verify their birthdate meets this threshold."
              >
                <Select
                  id="pol-r18-age"
                  value={String(r18MinimumAge)}
                  onChange={(e) => onR18MinimumAgeChange(Number(e.target.value))}
                >
                  <option value="18">18+ (Standard Adult)</option>
                  <option value="21">21+ (Strict Age-Restricted)</option>
                </Select>
              </Field>
              <Field
                label="Custom Age-Gate Notice (optional)"
                htmlFor="pol-r18-notice"
                hint="Shown inside the age verification popup before entering."
              >
                <Input
                  id="pol-r18-notice"
                  maxLength={300}
                  placeholder="e.g. Contains mature art & adult collectibles."
                  value={r18CustomNotice}
                  onChange={(e) => onR18CustomNoticeChange(e.target.value)}
                />
              </Field>
            </div>
          )}
        </CardBody>
      </Card>
    </form>
  );
}
