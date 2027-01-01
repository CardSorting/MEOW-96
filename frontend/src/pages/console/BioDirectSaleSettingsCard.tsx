// [LAYER: UI]
import { useState } from "react";
import {
  Check,
  Copy,
  Grid2x2,
  LayoutGrid,
  List,
  ShoppingBag,
  Sparkles,
  Zap,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field, Input, Select } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import {
  buildBioDropShareUrl,
  normalizeBioLayout,
  normalizeBioTapBehavior,
  sanitizeBioPromoCode,
} from "@/lib/bio-commerce";
import { cn, copyTextToClipboard } from "@/lib/format";
import type {
  BioPageConfig,
  BioShopLayout,
  BioTapBehavior,
  CmsProductRecord,
} from "@/types/galx";

const LAYOUT_OPTIONS: {
  id: BioShopLayout;
  label: string;
  desc: string;
}[] = [
  {
    id: "grid",
    label: "Large Icon Grid",
    desc: "Bold visual 2–3 column tap-to-cart tiles",
  },
  {
    id: "spotlight",
    label: "Spotlight + Grid",
    desc: "Lead hero drop followed by large icon tiles",
  },
  {
    id: "compact",
    label: "Compact Rows",
    desc: "High-density horizontal quick-add rows",
  },
];

export function BioDirectSaleSettingsCard({
  bio,
  publishedSlug,
  featuredProducts,
  currency,
  onChange,
}: {
  bio: BioPageConfig;
  publishedSlug?: string;
  featuredProducts: CmsProductRecord[];
  currency: string;
  onChange: (patch: Partial<BioPageConfig>) => void;
}) {
  const { toast } = useToast();
  const [copiedDrop, setCopiedDrop] = useState(false);

  const layout = normalizeBioLayout(bio.shopLayout);
  const tapBehavior = normalizeBioTapBehavior(bio.tapBehavior);
  const thresholdDollars =
    bio.freeShippingThresholdCents && bio.freeShippingThresholdCents > 0
      ? String(Math.round(bio.freeShippingThresholdCents / 100))
      : "";

  const dropUrl =
    publishedSlug && featuredProducts.length > 0
      ? buildBioDropShareUrl({
          origin:
            typeof window !== "undefined" ? window.location.origin : "https://galx.ai",
          slug: publishedSlug,
          items: featuredProducts.slice(0, 6).map((p) => ({
            product_id: p.product_id,
            quantity: 1,
          })),
          promoCode: bio.promoCode,
        })
      : "";

  async function handleCopyDropUrl() {
    if (!dropUrl) return;
    const ok = await copyTextToClipboard(dropUrl);
    if (!ok) {
      toast({ kind: "error", title: "Could not copy Drop Link", description: dropUrl });
      return;
    }
    setCopiedDrop(true);
    setTimeout(() => setCopiedDrop(false), 2000);
    toast({
      kind: "success",
      title: "Direct-to-Cart Drop Link copied",
      description: "Visitors who tap this link can add your featured drop to cart in one tap.",
    });
  }

  return (
    <Card>
      <CardHeader
        title="Direct-Sale Cart & Tile Flow"
        description="Turn your Link in Bio into a fast tap-to-cart checkout surface powered by the shopping cart kernel."
        actions={<Zap className="h-4 w-4 text-primary" aria-hidden="true" />}
      />
      <CardBody className="space-y-5">
        <div className="space-y-2">
          <div className="text-xs font-semibold text-foreground">Product Array Layout</div>
          <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Product array layout">
            {LAYOUT_OPTIONS.map((opt) => {
              const selected = layout === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => onChange({ shopLayout: opt.id })}
                  className={cn(
                    "flex cursor-pointer flex-col items-start gap-1 rounded-xl border p-3 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    selected
                      ? "border-primary bg-accent/35 text-foreground"
                      : "border-border bg-background text-foreground hover:border-primary/40",
                  )}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                      {opt.id === "grid" ? (
                        <Grid2x2 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      ) : opt.id === "spotlight" ? (
                        <LayoutGrid className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      ) : (
                        <List className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      )}
                      {opt.label}
                    </span>
                    {selected && <Check className="h-3.5 w-3.5 text-primary" aria-hidden="true" />}
                  </div>
                  <span className="text-[11px] leading-snug text-muted-foreground">
                    {opt.desc}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Tap-to-Cart Behavior"
            htmlFor="bio-tap-behavior"
            hint="Quick Bag lets shoppers tap multiple large icons before checking out from the floating dock."
          >
            <Select
              id="bio-tap-behavior"
              value={tapBehavior}
              onChange={(e) => onChange({ tapBehavior: e.target.value as BioTapBehavior })}
            >
              <option value="quick_bag">Quick Bag + Sticky Checkout Dock (Recommended)</option>
              <option value="express_checkout">1-Tap Instant Checkout</option>
              <option value="open_drawer">Open Cart Drawer on Every Tap</option>
            </Select>
          </Field>

          <Field
            label="Checkout Dock CTA Label"
            htmlFor="bio-checkout-cta"
            hint="Optional custom label for the floating checkout button."
          >
            <Input
              id="bio-checkout-cta"
              placeholder="Checkout Now"
              maxLength={40}
              value={bio.quickCheckoutCta ?? ""}
              onChange={(e) => onChange({ quickCheckoutCta: e.target.value })}
            />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Shop Array Heading" htmlFor="bio-shop-title">
            <Input
              id="bio-shop-title"
              placeholder="Quick Shop Drops"
              maxLength={60}
              value={bio.shopTitle ?? ""}
              onChange={(e) => onChange({ shopTitle: e.target.value })}
            />
          </Field>

          <Field
            label={`Free Shipping Progress Goal (${currency || "USD"})`}
            htmlFor="bio-free-ship"
            hint="Shows a live progress bar in the Bio Checkout Dock (0 = off)."
          >
            <Input
              id="bio-free-ship"
              type="number"
              min={0}
              max={100000}
              step={1}
              placeholder="50"
              value={thresholdDollars}
              onChange={(e) => {
                const n = Number.parseFloat(e.target.value);
                onChange({
                  freeShippingThresholdCents:
                    Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0,
                });
              }}
            />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Bio Promo Code (1-Tap Claim)"
            htmlFor="bio-promo-code"
            hint="Must match an active promotion in your store."
          >
            <Input
              id="bio-promo-code"
              placeholder="BIO10"
              maxLength={32}
              value={bio.promoCode ?? ""}
              onChange={(e) =>
                onChange({ promoCode: sanitizeBioPromoCode(e.target.value) })
              }
            />
          </Field>
          <Field label="Promo Offer Callout" htmlFor="bio-promo-label">
            <Input
              id="bio-promo-label"
              placeholder="10% off when you shop from bio"
              maxLength={80}
              value={bio.promoLabel ?? ""}
              onChange={(e) => onChange({ promoLabel: e.target.value })}
            />
          </Field>
        </div>

        <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-3.5">
          <div className="flex flex-wrap gap-4 text-xs">
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={Boolean(bio.enableBundleAddAll)}
                onChange={(e) => onChange({ enableBundleAddAll: e.target.checked })}
                className="rounded border-input"
              />
              <span className="font-medium">Enable 1-Tap &ldquo;Add All Featured&rdquo; bundle</span>
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={bio.showSearch !== false}
                onChange={(e) => onChange({ showSearch: e.target.checked })}
                className="rounded border-input"
              />
              <span className="font-medium">Show quick search when catalog has 7+ items</span>
            </label>
          </div>
          {bio.enableBundleAddAll && (
            <Field label="Bundle Button Label" htmlFor="bio-bundle-label">
              <Input
                id="bio-bundle-label"
                placeholder="Grab the Full Drop"
                maxLength={64}
                value={bio.bundleLabel ?? ""}
                onChange={(e) => onChange({ bundleLabel: e.target.value })}
              />
            </Field>
          )}
        </div>

        {dropUrl && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/35 bg-accent/20 px-3.5 py-3">
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                <span>Direct-to-Cart Drop Link</span>
                <Badge tone="primary">
                  {Math.min(featuredProducts.length, 6)} items
                </Badge>
              </div>
              <p className="truncate font-mono text-[11px] text-muted-foreground">
                {dropUrl}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handleCopyDropUrl()}
              className="shrink-0 bg-card"
            >
              {copiedDrop ? (
                <Check className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              ) : (
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {copiedDrop ? "Copied" : "Copy Drop Link"}
            </Button>
          </div>
        )}

        {!publishedSlug && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <ShoppingBag className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
            <span>
              Publish your storefront to generate shareable Direct-to-Cart Drop Links for Instagram, TikTok, and NFC tags.
            </span>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
