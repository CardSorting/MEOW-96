// [LAYER: UI]
import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Check,
  Layers,
  Minus,
  Nfc,
  Plus,
  QrCode,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  Tag,
  Truck,
} from "lucide-react";
import { Link } from "react-router-dom";
import { resolveBackendPath } from "@/api/http";
import { BioCategoryGlyph } from "@/components/storefront/BioProductTile";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { useI18n } from "@/i18n/context";
import {
  computeBioCheckoutProgress,
  getBioProductPresentation,
  normalizeBioLayout,
} from "@/lib/bio-commerce";
import { resolveCdnImageUrl } from "@/lib/cdn";
import { cn } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import { formatBioHandle, getPlatformLabel } from "@/lib/socials";
import type {
  BioPageConfig,
  CmsAppRecord,
  CmsProductRecord,
  SocialLinkItem,
} from "@/types/galx";

export function BioMobilePreview({
  activeStore,
  liveSlug,
  bio,
  socials,
  featuredProducts,
  logoUrl,
  currency = "USD",
}: {
  activeStore: CmsAppRecord;
  liveSlug: string;
  bio: BioPageConfig;
  socials: SocialLinkItem[];
  featuredProducts: CmsProductRecord[];
  logoUrl?: string;
  currency?: string;
}) {
  const { t, formatMoney } = useI18n();
  const [simCart, setSimCart] = useState<Record<string, number>>({});
  const [simTab, setSimTab] = useState<"shop" | "drop" | "bag" | "pass">("shop");

  useEffect(() => {
    setSimCart({});
    setSimTab("shop");
  }, [activeStore.app_id]);

  const avatarSrc = bio.avatarUrl || logoUrl;
  const layout = normalizeBioLayout(bio.shopLayout);

  const productById = useMemo(
    () => new Map(featuredProducts.map((p) => [p.product_id, p])),
    [featuredProducts],
  );

  const simSummary = useMemo(() => {
    let count = 0;
    let subtotalCents = 0;
    for (const [id, qty] of Object.entries(simCart)) {
      if (qty <= 0) continue;
      const prod = productById.get(id);
      if (!prod) continue;
      count += qty;
      subtotalCents += prod.price_cents * qty;
    }
    return {
      count,
      subtotalCents,
      progress: computeBioCheckoutProgress({
        subtotalCents,
        freeShippingThresholdCents: bio.freeShippingThresholdCents,
      }),
    };
  }, [simCart, productById, bio.freeShippingThresholdCents]);

  function adjustSim(productId: string, delta: number) {
    setSimCart((prev) => {
      const nextQty = Math.max(0, (prev[productId] ?? 0) + delta);
      const next = { ...prev };
      if (nextQty === 0) delete next[productId];
      else next[productId] = nextQty;
      return next;
    });
  }

  return (
    <div className="space-y-4 lg:sticky lg:top-20 lg:col-span-5">
      <Card>
        <CardHeader
          title={t("console.ext.common.preview")}
          description={
            activeStore.published?.slug
              ? `Interactive preview · /store/${activeStore.published.slug}/bio`
              : "Interactive preview · tap tiles to test your checkout dock"
          }
          actions={
            simSummary.count > 0 ? (
              <button
                type="button"
                onClick={() => setSimCart({})}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border px-2 py-1 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                Reset
              </button>
            ) : undefined
          }
        />
        <CardBody className="flex justify-center bg-muted/30 p-5">
          <div className="relative flex w-full max-w-[350px] flex-col overflow-hidden rounded-[2rem] border-4 border-foreground/15 bg-card shadow-xl">
            <div className="max-h-[540px] space-y-4 overflow-y-auto p-4 pb-6">
              {simTab === "bag" ? (
                <div className="space-y-3">
                  <div className="text-xs font-bold text-foreground">
                    Bag ({simSummary.count})
                  </div>
                  {simSummary.count === 0 ? (
                    <div className="rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                      Tap tiles in Shop to test your Bag &amp; Express Checkout Dock.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {Object.entries(simCart)
                        .filter(([, q]) => q > 0)
                        .map(([id, qty]) => {
                          const p = productById.get(id);
                          if (!p) return null;
                          return (
                            <div
                              key={id}
                              className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background px-2.5 py-2 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="truncate font-semibold">{p.title}</div>
                                <div className="text-[11px] font-bold tabular-nums text-muted-foreground">
                                  {formatMoney(p.price_cents * qty, p.currency)}
                                </div>
                              </div>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  aria-label={`Remove one ${p.title} from preview bag`}
                                  onClick={() => adjustSim(id, -1)}
                                  className="flex h-6 w-6 cursor-pointer items-center justify-center rounded border border-border bg-card"
                                >
                                  <Minus className="h-3 w-3" aria-hidden="true" />
                                </button>
                                <span className="w-5 text-center font-bold tabular-nums">{qty}</span>
                                <button
                                  type="button"
                                  aria-label={`Add one ${p.title} to preview bag`}
                                  onClick={() => adjustSim(id, 1)}
                                  className="flex h-6 w-6 cursor-pointer items-center justify-center rounded bg-primary text-primary-foreground"
                                >
                                  <Plus className="h-3 w-3" aria-hidden="true" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  )}
                </div>
              ) : simTab === "drop" ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="text-xs font-bold text-foreground">
                      {bio.bundleLabel || "Featured Drop"}
                    </div>
                    <Badge tone="primary">{featuredProducts.length} items</Badge>
                  </div>
                  {featuredProducts.slice(0, 6).map((p) => (
                    <div
                      key={p.product_id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-primary/40 bg-accent/15 px-3 py-2 text-xs"
                    >
                      <span className="truncate font-medium">{p.title}</span>
                      <span className="shrink-0 font-bold tabular-nums">
                        {formatMoney(p.price_cents, p.currency)}
                      </span>
                    </div>
                  ))}
                  {featuredProducts.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSimCart((prev) => {
                          const next = { ...prev };
                          for (const p of featuredProducts.slice(0, 6)) {
                            next[p.product_id] = (next[p.product_id] ?? 0) + 1;
                          }
                          return next;
                        });
                        setSimTab("bag");
                      }}
                      className="flex h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-primary text-xs font-bold text-primary-foreground"
                    >
                      <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                      Add Drop to Preview Bag
                    </button>
                  )}
                </div>
              ) : simTab === "pass" ? (
                <div className="space-y-3 py-2 text-center">
                  <div className="text-sm font-bold text-foreground">
                    {bio.headline || activeStore.name}
                  </div>
                  <div className="font-mono text-[11px] text-muted-foreground">
                    {formatBioHandle(bio.handle, liveSlug || activeStore.name)}
                  </div>
                  <div className="mx-auto inline-flex rounded-2xl border border-border bg-white p-3">
                    {activeStore.published?.slug ? (
                      <img
                        src={resolveBackendPath(
                          `/v1/cms/sites/${encodeURIComponent(liveSlug)}/qr.svg`,
                        )}
                        alt="Preview QR"
                        className="h-36 w-36"
                      />
                    ) : (
                      <div className="flex h-36 w-36 items-center justify-center text-muted-foreground">
                        <QrCode className="h-12 w-12" aria-hidden="true" />
                      </div>
                    )}
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    QR Poster · NFC Tap Pass · vCard 3.0
                  </div>
                </div>
              ) : (
                <>
              <div className="space-y-2 text-center">
                {avatarSrc ? (
                  <img
                    src={resolveCdnImageUrl(avatarSrc)}
                    alt={bio.headline || activeStore.name}
                    className="mx-auto h-14 w-14 rounded-full border border-border object-cover"
                  />
                ) : (
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-primary text-base font-bold text-primary-foreground">
                    {(bio.headline || activeStore.name).slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div>
                  <div className="text-base font-bold text-foreground">
                    {bio.headline || activeStore.name}
                  </div>
                  <div className="font-mono text-xs text-muted-foreground">
                    {formatBioHandle(bio.handle, liveSlug || activeStore.name)}
                  </div>
                </div>
                {bio.bio && (
                  <p className="text-xs leading-relaxed text-muted-foreground">{bio.bio}</p>
                )}
              </div>

              {bio.promoCode && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 py-2 text-[11px]">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <Tag className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                    <span className="font-mono font-bold text-foreground">
                      {bio.promoCode}
                    </span>
                    {bio.promoLabel && (
                      <span className="truncate text-muted-foreground">
                        · {bio.promoLabel}
                      </span>
                    )}
                  </div>
                  <span className="shrink-0 rounded-full border border-border px-2 py-0.5 font-semibold text-primary">
                    Apply
                  </span>
                </div>
              )}

              {socials.length > 0 && (
                <div className="flex flex-wrap justify-center gap-1.5">
                  {socials.map((s) => (
                    <span
                      key={s.platform}
                      className="rounded-full border border-border bg-background px-2.5 py-1 text-[11px] font-medium text-foreground"
                    >
                      {getPlatformLabel(s.platform)}
                    </span>
                  ))}
                </div>
              )}

              {featuredProducts.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-foreground">
                      {bio.shopTitle || t("store.bio.featuredProducts")}
                    </div>
                    {bio.enableBundleAddAll && featuredProducts.length >= 2 && (
                      <button
                        type="button"
                        onClick={() => {
                          setSimCart((prev) => {
                            const next = { ...prev };
                            for (const p of featuredProducts) {
                              next[p.product_id] = (next[p.product_id] ?? 0) + 1;
                            }
                            return next;
                          });
                        }}
                        className="cursor-pointer rounded-full border border-primary/40 bg-accent/30 px-2 py-0.5 text-[10px] font-semibold text-primary hover:bg-accent/50"
                      >
                        + {bio.bundleLabel || "Add All"}
                      </button>
                    )}
                  </div>

                  {layout === "compact" ? (
                    <div className="space-y-1.5">
                      {featuredProducts.slice(0, 8).map((p) => {
                        const qty = simCart[p.product_id] ?? 0;
                        const info = getBioProductPresentation(p);
                        return (
                          <div
                            key={p.product_id}
                            className={cn(
                              "flex items-center justify-between gap-2 rounded-xl border bg-background px-2.5 py-2 text-xs",
                              qty > 0 ? "border-primary" : "border-border",
                            )}
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted/50">
                                {p.media?.[0]?.url ? (
                                  <img
                                    src={resolveCdnImageUrl(p.media[0].url)}
                                    alt={p.title}
                                    className="h-full w-full object-cover"
                                  />
                                ) : (
                                  <BioCategoryGlyph
                                    kind={info.iconKind}
                                    className="h-4 w-4 text-primary"
                                  />
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="truncate font-semibold">{p.title}</div>
                                <div className="text-[11px] font-bold tabular-nums text-muted-foreground">
                                  {formatMoney(p.price_cents, p.currency)}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => adjustSim(p.product_id, 1)}
                              className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-primary px-2.5 text-[11px] font-semibold text-primary-foreground"
                            >
                              {qty > 0 ? `×${qty}` : "+ Add"}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      {featuredProducts.slice(0, 8).map((p, idx) => {
                        const qty = simCart[p.product_id] ?? 0;
                        const info = getBioProductPresentation(p);
                        const isLead = layout === "spotlight" && idx === 0 && featuredProducts.length > 1;
                        return (
                          <div
                            key={p.product_id}
                            className={cn(
                              "flex flex-col overflow-hidden rounded-xl border bg-background transition-colors",
                              qty > 0 ? "border-primary ring-1 ring-primary/30" : "border-border",
                              isLead && "col-span-2",
                            )}
                          >
                            <button
                              type="button"
                              onClick={() => adjustSim(p.product_id, 1)}
                              className={cn(
                                "relative flex w-full cursor-pointer items-center justify-center overflow-hidden bg-muted/40",
                                isLead ? "aspect-[16/9]" : "aspect-square",
                              )}
                            >
                              {p.media?.[0]?.url ? (
                                <img
                                  src={resolveCdnImageUrl(p.media[0].url)}
                                  alt={p.title}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-card text-primary border border-primary/20">
                                  <BioCategoryGlyph
                                    kind={info.iconKind}
                                    className="h-5 w-5"
                                  />
                                </div>
                              )}
                              {qty > 0 && (
                                <span className="absolute end-1.5 top-1.5 inline-flex h-5 min-w-5 items-center justify-center gap-0.5 rounded-full bg-primary px-1.5 text-[10px] font-bold text-primary-foreground tabular-nums">
                                  <Check className="h-2.5 w-2.5" aria-hidden="true" />
                                  {qty}
                                </span>
                              )}
                              <span className="absolute bottom-1.5 start-1.5 rounded-full bg-card/95 px-2 py-0.5 text-[10px] font-bold tabular-nums text-foreground border border-border/80">
                                {formatMoney(p.price_cents, p.currency)}
                              </span>
                            </button>
                            <div className="space-y-1.5 p-2">
                              <div className="truncate text-[11px] font-semibold text-foreground">
                                {p.title}
                              </div>
                              {qty > 0 ? (
                                <div className="flex items-center justify-between rounded-lg border border-primary bg-accent/25 px-1 py-0.5">
                                  <button
                                    type="button"
                                    aria-label={`Remove one ${p.title} from preview`}
                                    onClick={() => adjustSim(p.product_id, -1)}
                                    className="flex h-6 w-6 cursor-pointer items-center justify-center rounded bg-card text-foreground"
                                  >
                                    <Minus className="h-3 w-3" aria-hidden="true" />
                                  </button>
                                  <span className="text-[11px] font-bold tabular-nums">{qty}</span>
                                  <button
                                    type="button"
                                    aria-label={`Add one ${p.title} to preview`}
                                    onClick={() => adjustSim(p.product_id, 1)}
                                    className="flex h-6 w-6 cursor-pointer items-center justify-center rounded bg-primary text-primary-foreground"
                                  >
                                    <Plus className="h-3 w-3" aria-hidden="true" />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => adjustSim(p.product_id, 1)}
                                  className="flex h-7 w-full cursor-pointer items-center justify-center gap-1 rounded-lg bg-primary text-[11px] font-semibold text-primary-foreground"
                                >
                                  <Plus className="h-3 w-3" aria-hidden="true" />
                                  Add
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-2">
                {bio.customLinks
                  .filter((l) => l.active)
                  .map((lnk) => (
                    <div
                      key={lnk.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background px-3.5 py-2.5 text-xs font-medium"
                    >
                      <div className="min-w-0">
                        <div className="truncate">{lnk.title}</div>
                        {lnk.subtitle && (
                          <div className="truncate text-[10px] text-muted-foreground">
                            {lnk.subtitle}
                          </div>
                        )}
                      </div>
                      {lnk.badge && <Badge tone="primary">{lnk.badge}</Badge>}
                    </div>
                  ))}
                {bio.showStoreCatalogLink && (
                  <div className="rounded-xl bg-primary px-3.5 py-2.5 text-center text-xs font-semibold text-primary-foreground">
                    Shop Full Catalog
                  </div>
                )}
                {bio.showSupportLink && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <div className="rounded-xl border border-border bg-background px-2.5 py-2 text-center text-[11px] font-medium text-foreground">
                      Track Order
                    </div>
                    <div className="rounded-xl border border-border bg-background px-2.5 py-2 text-center text-[11px] font-medium text-foreground">
                      Help &amp; Policies
                    </div>
                  </div>
                )}
              </div>
              </>
              )}
            </div>

            {/* Simulated Sticky Bio Checkout Dock */}
            {simSummary.count > 0 && (
              <div className="border-t border-border bg-card px-3.5 py-2.5 space-y-2">
                {simSummary.progress.freeShippingThresholdCents > 0 && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-medium text-foreground">
                      <span className="inline-flex items-center gap-1">
                        <Truck className="h-3 w-3 text-primary" aria-hidden="true" />
                        {simSummary.progress.freeShippingUnlocked
                          ? "Free shipping unlocked!"
                          : `${formatMoney(simSummary.progress.remainingForFreeShippingCents, currency)} to free shipping`}
                      </span>
                      <span className="tabular-nums text-muted-foreground">
                        {simSummary.progress.freeShippingProgressPct}%
                      </span>
                    </div>
                    <div className="h-1 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className={cn(
                          "h-full rounded-full",
                          simSummary.progress.freeShippingUnlocked
                            ? "bg-success"
                            : "bg-primary",
                        )}
                        style={{
                          width: `${simSummary.progress.freeShippingProgressPct}%`,
                        }}
                      />
                    </div>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setSimTab("bag")}
                    className="flex cursor-pointer items-center gap-2 text-start text-xs"
                  >
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-accent text-primary">
                      <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    <div>
                      <div className="font-bold tabular-nums text-foreground">
                        {formatMoney(simSummary.subtotalCents, currency)}
                      </div>
                      <div className="text-[10px] text-muted-foreground">
                        {simSummary.count} {simSummary.count === 1 ? "item" : "items"}
                      </div>
                    </div>
                  </button>
                  <span className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-[11px] font-bold text-primary-foreground">
                    {bio.quickCheckoutCta?.trim() || "Checkout"}
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </span>
                </div>
              </div>
            )}

            {/* Simulated Native Mobile-App Bottom Tab Bar */}
            <div className="grid grid-cols-4 border-t border-border bg-background px-1 py-1.5 text-[10px] font-semibold">
              {(
                [
                  { id: "shop", label: "Shop", Icon: Sparkles },
                  { id: "drop", label: "Drop", Icon: Layers },
                  { id: "bag", label: `Bag${simSummary.count ? ` (${simSummary.count})` : ""}`, Icon: ShoppingBag },
                  { id: "pass", label: "Pass", Icon: QrCode },
                ] as const
              ).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSimTab(id)}
                  className={cn(
                    "flex cursor-pointer flex-col items-center gap-0.5 rounded-lg py-1 transition-colors",
                    simTab === id ? "text-primary" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="truncate">{label}</span>
                </button>
              ))}
            </div>
          </div>
        </CardBody>
      </Card>

      {activeStore.published?.slug && (
        <Card>
          <CardBody className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-muted-foreground">
              <QrCode className="h-4 w-4 text-primary" aria-hidden="true" />
              Shareable Assets
            </span>
            <div className="flex flex-wrap gap-2">
              <Link
                to={ROUTES.consoleBioSection("share")}
                className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1 font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Nfc className="h-3 w-3 text-primary" aria-hidden="true" />
                NFC &amp; Drop Studio
              </Link>
              <a
                href={resolveBackendPath(
                  `/v1/cms/sites/${encodeURIComponent(liveSlug)}/qr.svg`,
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-md border border-border px-2.5 py-1 font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                QR SVG
              </a>
              <a
                href={resolveBackendPath(
                  `/v1/cms/sites/${encodeURIComponent(liveSlug)}/contact.vcf`,
                )}
                download={`${liveSlug}.vcf`}
                className="rounded-md border border-border px-2.5 py-1 font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                vCard
              </a>
            </div>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
