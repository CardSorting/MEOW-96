// [LAYER: UI]
import { Cpu, Image as ImageIcon } from "lucide-react";
import { DigitalPricingCard } from "@/components/console/DigitalPricingCard";
import { Field, Input, Textarea } from "@/components/ui/Input";
import { R2MediaPicker } from "@/components/ui/R2MediaPicker";
import { useI18n } from "@/i18n/context";
import { resolveCdnImageUrl } from "@/lib/cdn";
import type { DigitalPricingState } from "@/lib/digital-listing";
import type { MicroAppDraft } from "@/lib/microapp-metadata";
import type { CmsProductRecord } from "@/types/galx";

export function MicroAppListingStep({
  liveSlug,
  draft,
  products,
  onUpdateDraft,
}: {
  liveSlug: string;
  draft: MicroAppDraft;
  products: CmsProductRecord[];
  onUpdateDraft: (patch: Partial<MicroAppDraft>) => void;
}) {
  const { t } = useI18n();
  const pricingValue: DigitalPricingState = {
    mode: draft.pricingMode ?? "free",
    priceDollars: draft.priceDollars ?? "4.99",
    compareAtDollars: draft.compareAtDollars ?? "",
    productId: draft.appProductId,
    status: draft.publishStatus ?? "published",
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("console.ext.common.name")} htmlFor="app-display-name" required>
          <Input
            id="app-display-name"
            value={draft.displayName}
            onChange={(e) => onUpdateDraft({ displayName: e.target.value })}
            placeholder="e.g. Pixel Synth Studio"
            maxLength={60}
            required
          />
        </Field>
        <Field label="Short Promo Tagline (80 chars)" htmlFor="app-tagline">
          <Input
            id="app-tagline"
            value={draft.tagline}
            onChange={(e) => onUpdateDraft({ tagline: e.target.value })}
            placeholder="Interactive browser synthesizer & sequencer"
            maxLength={80}
          />
        </Field>
      </div>

      <Field
        label={t("console.ext.common.description")}
        htmlFor="app-description"
        hint={`${draft.description.length} / 4000 characters`}
        required
      >
        <Textarea
          id="app-description"
          rows={4}
          maxLength={4000}
          value={draft.description}
          onChange={(e) => onUpdateDraft({ description: e.target.value })}
          placeholder="Describe features, controls, supported formats, and what customers get when they launch this app."
          required
        />
      </Field>

      <Field
        label="Support Contact URL or Email"
        htmlFor="app-support-url"
        hint="Required by Apple App Store & Google Play for customer support"
      >
        <Input
          id="app-support-url"
          value={draft.supportUrl}
          onChange={(e) => onUpdateDraft({ supportUrl: e.target.value })}
          placeholder="https://support.example.com or support@example.com"
        />
      </Field>

      <DigitalPricingCard
        idPrefix="microapp"
        value={pricingValue}
        onChange={(next) =>
          onUpdateDraft({
            pricingMode: next.mode,
            priceDollars: next.priceDollars,
            compareAtDollars: next.compareAtDollars,
            appProductId: next.productId || draft.appProductId,
            publishStatus: next.status,
          })
        }
        products={products}
        itemLabel="micro-app"
      />

      {/* App Icon & Splashscreen Media Uploaders */}
      <div className="grid gap-6 md:grid-cols-2">
        <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-4">
          <div className="flex items-center gap-3">
            {draft.iconUrl ? (
              <img
                src={resolveCdnImageUrl(draft.iconUrl)}
                alt={draft.displayName || "App icon preview"}
                className="h-16 w-16 shrink-0 rounded-2xl border border-border object-cover shadow-sm"
              />
            ) : (
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10 text-primary">
                <Cpu className="h-7 w-7" aria-hidden="true" />
              </div>
            )}
            <div className="text-xs">
              <div className="font-semibold text-foreground">App Icon (1:1)</div>
              <p className="text-[11px] text-muted-foreground">
                Recommended 512×512 PNG/WebP shown on store cards and launch screens.
              </p>
            </div>
          </div>
          <R2MediaPicker
            slug={liveSlug}
            value={draft.iconUrl}
            onChange={(url) => onUpdateDraft({ iconUrl: url })}
            scope="site-media"
            isPublic
            label="App Icon Image"
            placeholder="Upload icon or paste URL"
          />
        </div>

        <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-4">
          <div className="space-y-1.5">
            {draft.splashscreenUrl ? (
              <img
                src={resolveCdnImageUrl(draft.splashscreenUrl)}
                alt={draft.displayName ? `${draft.displayName} splashscreen` : "Splashscreen preview"}
                className="aspect-video w-full rounded-xl border border-border object-cover shadow-sm"
              />
            ) : (
              <div className="flex aspect-video w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-border bg-card text-xs text-muted-foreground">
                <ImageIcon className="h-6 w-6 text-primary/60" aria-hidden="true" />
                <span>Splashscreen / Feature Graphic (16:9)</span>
              </div>
            )}
          </div>
          <R2MediaPicker
            slug={liveSlug}
            value={draft.splashscreenUrl}
            onChange={(url) => onUpdateDraft({ splashscreenUrl: url })}
            scope="site-media"
            isPublic
            label="Splashscreen / Feature Graphic"
            placeholder="Upload 16:9 banner or paste URL"
          />
        </div>
      </div>
    </div>
  );
}
