// [LAYER: UI]
import { CheckCircle2, Cpu, FileCheck2, Lock, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Field, Input, Select } from "@/components/ui/Input";
import { useI18n } from "@/i18n/context";
import { resolveCdnImageUrl } from "@/lib/cdn";
import {
  formatAgeRatingLabel,
  formatDataCollectionLabel,
  type MicroAppAgeRating,
  type MicroAppDataCollection,
  type MicroAppDraft,
  type MicroAppNetworkAccess,
} from "@/lib/microapp-metadata";

export function MicroAppDataSafetyStep({
  liveSlug,
  draft,
  onUpdateDraft,
}: {
  liveSlug: string;
  draft: MicroAppDraft;
  onUpdateDraft: (patch: Partial<MicroAppDraft>) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2.5 rounded-xl border border-primary/25 bg-primary/5 p-3.5 text-xs">
        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <div>
          <div className="font-semibold text-foreground">
            App Privacy &amp; Google Play Data Safety
          </div>
          <p className="mt-0.5 text-muted-foreground">
            Disclose how your app collects, encrypts, and shares user data before customers launch it.
          </p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("console.ext.common.category")} htmlFor="app-comp-cat">
          <Select
            id="app-comp-cat"
            value={draft.appCategory}
            onChange={(e) => onUpdateDraft({ appCategory: e.target.value })}
          >
            <option value="utility">Utilities &amp; Tools</option>
            <option value="game">Interactive Game</option>
            <option value="productivity">Productivity</option>
            <option value="creative">Audio / Visual Studio</option>
            <option value="education">Education</option>
          </Select>
        </Field>
        <Field
          label="Privacy Policy URL"
          htmlFor="app-privacy-url"
          hint={`Defaults to /store/${liveSlug}/pages/privacy if left blank`}
        >
          <Input
            id="app-privacy-url"
            value={draft.privacyPolicyUrl}
            onChange={(e) => onUpdateDraft({ privacyPolicyUrl: e.target.value })}
            placeholder={`/store/${liveSlug}/pages/privacy`}
          />
        </Field>
        <Field label="User Data Collection" htmlFor="app-comp-data">
          <Select
            id="app-comp-data"
            value={draft.dataCollection}
            onChange={(e) =>
              onUpdateDraft({ dataCollection: e.target.value as MicroAppDataCollection })
            }
          >
            <option value="none">No data collected</option>
            <option value="session_only">Ephemeral session input only</option>
            <option value="account_email">Storefront account email (with consent)</option>
          </Select>
        </Field>
        <Field label="Network &amp; Sandbox Policy" htmlFor="app-comp-net">
          <Select
            id="app-comp-net"
            value={draft.networkAccess}
            onChange={(e) =>
              onUpdateDraft({ networkAccess: e.target.value as MicroAppNetworkAccess })
            }
          >
            <option value="sandbox_offline">Offline / Isolated Sandbox (HTTPS only)</option>
            <option value="disclosed_api">Disclosed External APIs</option>
          </Select>
        </Field>
      </div>

      <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-card p-3 text-xs">
        <input
          type="checkbox"
          checked={!draft.dataSharingThirdParty}
          onChange={(e) => onUpdateDraft({ dataSharingThirdParty: !e.target.checked })}
          className="mt-0.5"
        />
        <span>
          <strong>Zero Third-Party Ad/Broker Sharing:</strong> No user data is sold or shared with ad networks or data brokers.
        </span>
      </label>

      <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-card p-3.5 text-xs">
        <input
          type="checkbox"
          checked={draft.privacyAck}
          onChange={(e) => onUpdateDraft({ privacyAck: e.target.checked })}
          className="mt-0.5"
        />
        <span className="leading-relaxed text-foreground">
          I certify that this Data Safety &amp; App Privacy declaration is accurate and that this micro-app does not harvest customer credentials, cookies, or hidden telemetry.
        </span>
      </label>
    </div>
  );
}

export function MicroAppContentRatingStep({
  draft,
  onUpdateDraft,
}: {
  draft: MicroAppDraft;
  onUpdateDraft: (patch: Partial<MicroAppDraft>) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3.5 text-xs">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
        <div>
          <div className="font-semibold text-foreground">
            IARC / Apple Age Rating, Export &amp; IP Compliance
          </div>
          <p className="mt-0.5 text-muted-foreground">
            Required before publishing. Misrepresenting age suitability, encryption, or copyright results in immediate suspension.
          </p>
        </div>
      </div>

      <Field label="Target Age Rating (App Store / IARC)" htmlFor="app-age-rating">
        <Select
          id="app-age-rating"
          value={draft.ageRating}
          onChange={(e) => onUpdateDraft({ ageRating: e.target.value as MicroAppAgeRating })}
        >
          <option value="4+">4+ (Everyone · No objectionable material)</option>
          <option value="9+">9+ (Mild fantasy or infrequent cartoon action)</option>
          <option value="12+">12+ Teen (Moderate themes or interactive community)</option>
          <option value="17+">17+ Mature (Age-Gated / Adult-oriented)</option>
        </Select>
      </Field>

      <div className="grid gap-2 sm:grid-cols-3 rounded-xl border border-border bg-muted/20 p-3 text-xs">
        <label className="flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={draft.hasUgc}
            onChange={(e) => onUpdateDraft({ hasUgc: e.target.checked })}
          />
          User-Generated Content
        </label>
        <label className="flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={draft.hasInAppPurchases}
            onChange={(e) => onUpdateDraft({ hasInAppPurchases: e.target.checked })}
          />
          In-App Purchases / Unlocks
        </label>
        <label className="flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={draft.hasExternalLinks}
            onChange={(e) => onUpdateDraft({ hasExternalLinks: e.target.checked })}
          />
          Unrestricted Web Links
        </label>
      </div>

      <div className="space-y-2.5">
        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-card p-3 text-xs">
          <input
            type="checkbox"
            checked={draft.exportComplianceAck}
            onChange={(e) => onUpdateDraft({ exportComplianceAck: e.target.checked })}
            className="mt-0.5"
          />
          <span>
            <strong>US EAR Cryptography &amp; Export Compliance:</strong> This app uses only standard HTTPS/TLS transport encryption and contains no restricted proprietary cryptography.
          </span>
        </label>
        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-card p-3 text-xs">
          <input
            type="checkbox"
            checked={draft.noMalwareAck}
            onChange={(e) => onUpdateDraft({ noMalwareAck: e.target.checked })}
            className="mt-0.5"
          />
          <span>
            <strong>No Malware or Sandbox Abuse:</strong> This bundle contains no malware, crypto-miners, phishing forms, or sandbox-escape attempts.
          </span>
        </label>
        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-card p-3 text-xs">
          <input
            type="checkbox"
            checked={draft.ipOwnershipAck}
            onChange={(e) => onUpdateDraft({ ipOwnershipAck: e.target.checked })}
            className="mt-0.5"
          />
          <span>
            <strong>Intellectual Property &amp; Licensing:</strong> I own the rights or hold a valid commercial/open-source license for every file, icon, and asset.
          </span>
        </label>
        <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-card p-3 text-xs">
          <input
            type="checkbox"
            checked={draft.noOffPlatformPayAck}
            onChange={(e) => onUpdateDraft({ noOffPlatformPayAck: e.target.checked })}
            className="mt-0.5"
          />
          <span>
            <strong>Official Checkout Compliance:</strong> All paid unlocks flow strictly through GALX checkout without unauthorized off-platform payment links.
          </span>
        </label>
      </div>
    </div>
  );
}

export function MicroAppReviewStep({ draft }: { draft: MicroAppDraft }) {
  return (
    <div className="space-y-5">
      {/* Live App Store / Google Play Listing Preview */}
      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        {draft.splashscreenUrl && (
          <img
            src={resolveCdnImageUrl(draft.splashscreenUrl)}
            alt={draft.displayName || "App splashscreen"}
            className="aspect-video max-h-52 w-full border-b border-border object-cover"
          />
        )}
        <div className="flex items-start gap-4 p-4">
          {draft.iconUrl ? (
            <img
              src={resolveCdnImageUrl(draft.iconUrl)}
              alt={draft.displayName || "App icon"}
              className="h-16 w-16 shrink-0 rounded-2xl border border-border object-cover shadow-sm"
            />
          ) : (
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10 text-primary">
              <Cpu className="h-7 w-7" aria-hidden="true" />
            </div>
          )}
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <h2 className="text-base font-bold text-foreground">
                {draft.displayName || draft.repoFullName}
              </h2>
              <Badge tone="neutral">{formatAgeRatingLabel(draft.ageRating)}</Badge>
              <Badge tone="primary">{draft.appCategory}</Badge>
            </div>
            {draft.tagline && (
              <p className="text-xs font-medium text-muted-foreground">{draft.tagline}</p>
            )}
            <p className="line-clamp-2 text-xs text-muted-foreground">{draft.description}</p>
          </div>
        </div>
      </div>

      {/* Compliance Summary */}
      <div className="space-y-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4 text-xs">
        <div className="flex items-center gap-2 font-bold text-foreground">
          <FileCheck2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
          App Store &amp; Google Play Compliance Summary
        </div>
        <dl className="grid gap-2 sm:grid-cols-2">
          <div className="rounded-lg border border-border bg-card p-2.5">
            <dt className="text-[10px] font-semibold uppercase text-muted-foreground">
              Repository / Product
            </dt>
            <dd className="mt-0.5 font-mono font-semibold text-foreground">
              {draft.repoFullName}{" "}
              {draft.sourceMode === "inline"
                ? `(inline: ${draft.inlineEntryPath || "index.html"})`
                : `(${draft.gitRef || "main"}${draft.rootDir ? ` · /${draft.rootDir}` : ""})`}{" "}
              → {draft.appProductId}
            </dd>
          </div>
          <div className="rounded-lg border border-border bg-card p-2.5">
            <dt className="text-[10px] font-semibold uppercase text-muted-foreground">
              Data Safety &amp; Network
            </dt>
            <dd className="mt-0.5 font-medium text-foreground">
              {formatDataCollectionLabel(draft.dataCollection)} ·{" "}
              {draft.networkAccess === "sandbox_offline" ? "Isolated offline" : "Disclosed API"}
            </dd>
          </div>
          <div className="rounded-lg border border-border bg-card p-2.5 sm:col-span-2">
            <dt className="text-[10px] font-semibold uppercase text-muted-foreground">
              Signed Attestations
            </dt>
            <dd className="mt-1 flex flex-wrap items-center gap-2 font-medium text-foreground">
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                {formatAgeRatingLabel(draft.ageRating)}
              </span>
              <span>· Export/EAR Verified</span>
              <span>· No Malware/Mining</span>
              <span>· IP/License Verified</span>
              <span>· Official Checkout</span>
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
