// [LAYER: UI]
import { useEffect, useId, useMemo, useState } from "react";
import {
  ArrowRight,
  ExternalLink,
  Layers,
  Search,
  ShoppingBag,
  Sparkles,
  X,
} from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { BioProductTile } from "@/components/storefront/BioProductTile";
import { StoreBioHeaderSection } from "@/components/storefront/StoreBioHeaderSection";
import { StoreBioLinksSection } from "@/components/storefront/StoreBioLinksSection";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useStorefront } from "@/layouts/StorefrontLayout";
import {
  parseBioDropQuery,
  resolveBioShowcaseItems,
  type BioShowcaseTab,
} from "@/lib/bio-commerce";
import { buildBioProfileJsonLd } from "@/lib/bio-schema";
import { cn, copyTextToClipboard } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import { usePageSeo } from "@/lib/seo";
import { getPlatformLabel } from "@/lib/socials";
import type { CmsProductRecord } from "@/types/galx";
import { useStoreBioShell } from "./StoreBioShell";

export function StoreBioPage() {
  const { branding, openCartDrawer, openReportModal } = useStorefront();
  const {
    slug,
    bio,
    headline,
    handle,
    bioCopy,
    avatarSrc,
    storeCurrency,
    activeCatalog,
    featuredProducts,
    bundleEligible,
    socials,
    categoryCounts,
    cartQtyByProduct,
    cartItemCount,
    kernel,
    goToBioCheckout,
  } = useStoreBioShell();

  usePageSeo({
    title: `${headline || slug} — Link in Bio | GALX`,
    description:
      bioCopy || `Shop featured drops and links from ${headline || slug} on GALX.`,
    image: avatarSrc,
    jsonLd: buildBioProfileJsonLd({
      slug,
      headline,
      handle,
      description:
        bioCopy || `Shop featured drops and links from ${headline || slug} on GALX.`,
      avatarUrl: avatarSrc,
      sameAs: socials
        .map((s) => s.href)
        .filter((h): h is string => Boolean(h && !h.startsWith("mailto:"))),
      featuredProducts,
    }),
  });

  const navigate = useNavigate();
  const { toast } = useToast();
  const { t, formatMoney } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const searchInputId = useId();

  const [copiedKey, setCopiedKey] = useState<"url" | "handle" | null>(null);
  const [showcaseTab, setShowcaseTab] = useState<BioShowcaseTab>("featured");
  const [searchQuery, setSearchQuery] = useState("");
  const [dropDismissed, setDropDismissed] = useState(false);

  const arrivedViaNfc = searchParams.get("via") === "nfc";
  const nfcTag = searchParams.get("tag")?.trim() || "";

  useEffect(() => {
    setCopiedKey(null);
    setShowcaseTab("featured");
    setSearchQuery("");
    setDropDismissed(false);
  }, [slug]);

  const parsedDrop = useMemo(
    () => parseBioDropQuery(searchParams, activeCatalog),
    [searchParams, activeCatalog],
  );

  const hasUnder50 = useMemo(
    () => activeCatalog.some((p) => p.price_cents > 0 && p.price_cents < 5000),
    [activeCatalog],
  );

  const showcaseItems = useMemo(
    () =>
      resolveBioShowcaseItems({
        activeCatalog,
        featuredProducts,
        tab: showcaseTab,
        searchQuery,
        cartQtyByProduct,
      }),
    [activeCatalog, featuredProducts, showcaseTab, searchQuery, cartQtyByProduct],
  );

  async function handleQuickAdd(product: CmsProductRecord) {
    const updated = await kernel.addItem({
      productId: product.product_id,
      quantity: 1,
      title: product.title,
    });
    if (!updated) return;
    if (bio.tapBehavior === "express_checkout") {
      await goToBioCheckout();
      return;
    }
    if (bio.tapBehavior === "open_drawer") {
      openCartDrawer();
    }
  }

  async function handleTileQuantityChange(product: CmsProductRecord, nextQty: number) {
    await kernel.setItemQuantity({
      productId: product.product_id,
      nextQty,
      maxAvailableQty: product.available_qty,
      title: product.title,
    });
  }

  async function handleAddBundle() {
    if (bundleEligible.length < 2) return;
    const updated = await kernel.syncBatch({
      key: "__bundle__",
      items: bundleEligible.map((p) => ({
        product_id: p.product_id,
        quantity: 1,
      })),
      promoCode: bio.promoCode || undefined,
      mergeMode: "merge",
    });
    if (!updated) return;
    toast({
      kind: "success",
      title: t("store.ext.bio.bundleAdded", { count: bundleEligible.length }),
    });
    if (bio.tapBehavior === "express_checkout") {
      await goToBioCheckout();
    }
  }

  async function handleApplyDrop(goToCheckout: boolean) {
    if (parsedDrop.lines.length === 0) return;
    const updated = await kernel.syncBatch({
      key: "__drop__",
      items: parsedDrop.lines.map((line) => ({
        product_id: line.product_id,
        variant_id: line.variant_id,
        quantity: line.quantity,
      })),
      promoCode: parsedDrop.promoCode || bio.promoCode || undefined,
      mergeMode: "merge",
    });
    if (!updated) return;
    if (parsedDrop.promoCode) {
      await kernel.applyPromo(parsedDrop.promoCode, updated.subtotal_cents);
    }
    setDropDismissed(true);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete("pick");
    nextParams.delete("promo");
    setSearchParams(nextParams, { replace: true });
    if (goToCheckout) {
      await goToBioCheckout();
    }
  }

  async function handleClaimBioPromo() {
    const code = parsedDrop.promoCode || bio.promoCode;
    if (!code) return;
    if (cartItemCount === 0) {
      const ok = await copyTextToClipboard(code);
      toast({
        kind: "success",
        title: ok
          ? t("store.ext.bio.promoCopied", { code })
          : t("store.ext.bio.promoReady", { code }),
      });
      return;
    }
    await kernel.applyPromo(code);
  }

  const showcaseMoreLink = useMemo(() => {
    if (showcaseTab.startsWith("cat:")) {
      const cat = showcaseTab.slice(4);
      return {
        to: ROUTES.storeCollections(slug, cat),
        label: t("store.ext.bio.viewAllCategory", { category: cat }),
      };
    }
    if (showcaseTab === "under_50") {
      return {
        to: `${ROUTES.storeProducts(slug)}?max_price=50`,
        label: t("store.ext.catalog.priceUnder", {
          amount: formatMoney(5000, storeCurrency),
        }),
      };
    }
    return {
      to: ROUTES.storeProducts(slug),
      label: t("store.home.viewAll"),
    };
  }, [showcaseTab, slug, t, formatMoney, storeCurrency]);

  async function handleCopyText(
    kind: "url" | "handle",
    value: string,
    successTitle: string,
  ) {
    const ok = await copyTextToClipboard(value);
    if (!ok) {
      toast({ kind: "error", title: t("common.errorTitle"), description: value });
      return;
    }
    setCopiedKey(kind);
    setTimeout(() => setCopiedKey((cur) => (cur === kind ? null : cur)), 2000);
    toast({ kind: "success", title: successTitle });
  }

  const canonicalBioUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}${ROUTES.storeBio(slug)}`
      : `https://galx.ai${ROUTES.storeBio(slug)}`;

  const effectiveLayout = bio.shopLayout ?? "grid";
  const showSearchBar = bio.showSearch !== false && activeCatalog.length > 6;
  const activePromoOfferCode = bio.promoCode || parsedDrop.promoCode || "";
  const dropTotalCents = parsedDrop.lines.reduce(
    (sum, line) =>
      sum + (line.variant?.price_cents ?? line.product.price_cents) * line.quantity,
    0,
  );
  const bundleTotalCents = bundleEligible.reduce((sum, p) => sum + p.price_cents, 0);

  return (
    <div className="space-y-6">
      <StoreBioHeaderSection
        slug={slug}
        headline={headline}
        handle={handle}
        bioCopy={bioCopy}
        avatarSrc={avatarSrc}
        activeCatalogCount={activeCatalog.length}
        categoryCount={categoryCounts.length}
        arrivedViaNfc={arrivedViaNfc}
        nfcTag={nfcTag}
        copiedKey={copiedKey}
        canonicalBioUrl={canonicalBioUrl}
        parsedDrop={parsedDrop}
        dropDismissed={dropDismissed}
        dropTotalCents={dropTotalCents}
        storeCurrency={storeCurrency}
        dropBusy={kernel.isKeyPending("__drop__")}
        checkoutBusy={kernel.checkoutBusy}
        activePromoOfferCode={activePromoOfferCode}
        appliedPromoCode={kernel.appliedPromo?.code}
        promoLabel={bio.promoLabel}
        promoBusy={kernel.promoBusy}
        cartItemCount={cartItemCount}
        onCopyText={(kind, value, title) => void handleCopyText(kind, value, title)}
        onDismissDrop={() => setDropDismissed(true)}
        onApplyDrop={(goToCheckout) => void handleApplyDrop(goToCheckout)}
        onClaimBioPromo={() => void handleClaimBioPromo()}
      />

      {socials.length > 0 && (
        <nav
          aria-label={t("store.nav.socialLinksAria")}
          className="flex flex-wrap justify-center gap-2"
        >
          {socials.map((s) => (
            <a
              key={s.platform}
              href={s.href!}
              target={s.href!.startsWith("mailto:") ? undefined : "_blank"}
              rel={
                s.href!.startsWith("mailto:")
                  ? undefined
                  : "ugc nofollow noopener noreferrer"
              }
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-card px-3.5 text-xs font-medium text-foreground hover:border-primary/40 hover:bg-accent/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>{s.label?.trim() || getPlatformLabel(s.platform)}</span>
              <ExternalLink className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
            </a>
          ))}
        </nav>
      )}

      {/* Large Visual Shoppable Icon / Tile Array */}
      {activeCatalog.length > 0 && (
        <section
          className="space-y-3.5"
          aria-label={bio.shopTitle || t("store.bio.featuredProducts")}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="inline-flex items-center gap-2 text-base font-bold tracking-tight text-foreground">
              <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>{bio.shopTitle || t("store.bio.featuredProducts")}</span>
            </h2>
            <div className="flex items-center gap-2">
              {bio.enableBundleAddAll && bundleEligible.length >= 2 && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  loading={kernel.isKeyPending("__bundle__")}
                  onClick={() => void handleAddBundle()}
                  className="min-h-10 rounded-full px-3 text-xs"
                >
                  <Layers className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  <span>
                    {bio.bundleLabel ||
                      t("store.ext.bio.addAllBundle", { count: bundleEligible.length })}
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                    {formatMoney(bundleTotalCents, storeCurrency)}
                  </span>
                </Button>
              )}
              <Link
                to={showcaseMoreLink.to}
                className="inline-flex min-h-10 items-center gap-1 text-xs font-semibold text-primary hover:underline"
              >
                <span>{showcaseMoreLink.label}</span>
                <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className="space-y-2.5">
            {(categoryCounts.length > 0 ||
              hasUnder50 ||
              cartItemCount > 0 ||
              activeCatalog.length > featuredProducts.length) && (
              <div
                role="tablist"
                aria-label={bio.shopTitle || t("store.bio.featuredProducts")}
                className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1 text-xs"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={showcaseTab === "featured" && !searchQuery}
                  onClick={() => {
                    setShowcaseTab("featured");
                    setSearchQuery("");
                  }}
                  className={cn(
                    "inline-flex min-h-10 shrink-0 cursor-pointer items-center rounded-full border px-3.5 font-semibold transition-colors",
                    showcaseTab === "featured" && !searchQuery
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-muted-foreground hover:text-foreground",
                  )}
                >
                  {t("events.ext.featured")} ({featuredProducts.length})
                </button>
                {activeCatalog.length > featuredProducts.length && (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={showcaseTab === "all" && !searchQuery}
                    onClick={() => {
                      setShowcaseTab("all");
                      setSearchQuery("");
                    }}
                    className={cn(
                      "inline-flex min-h-10 shrink-0 cursor-pointer items-center rounded-full border px-3.5 font-semibold transition-colors",
                      showcaseTab === "all" && !searchQuery
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {t("store.ext.home.shopAll")} ({activeCatalog.length})
                  </button>
                )}
                {cartItemCount > 0 && (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={showcaseTab === "in_bag" && !searchQuery}
                    onClick={() => {
                      setShowcaseTab("in_bag");
                      setSearchQuery("");
                    }}
                    className={cn(
                      "inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 font-semibold transition-colors tabular-nums",
                      showcaseTab === "in_bag" && !searchQuery
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-primary/40 bg-accent/35 text-accent-foreground hover:bg-accent/55",
                    )}
                  >
                    <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t("store.nav.cart", { count: cartItemCount })}</span>
                  </button>
                )}
                {categoryCounts.slice(0, 6).map((cat) => {
                  const key = `cat:${cat.name}` as const;
                  const active = showcaseTab === key && !searchQuery;
                  return (
                    <button
                      key={cat.name}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setShowcaseTab(key);
                        setSearchQuery("");
                      }}
                      className={cn(
                        "inline-flex min-h-10 shrink-0 cursor-pointer items-center rounded-full border px-3.5 font-medium transition-colors",
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {cat.name} ({cat.count})
                    </button>
                  );
                })}
                {hasUnder50 && (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={showcaseTab === "under_50" && !searchQuery}
                    onClick={() => {
                      setShowcaseTab("under_50");
                      setSearchQuery("");
                    }}
                    className={cn(
                      "inline-flex min-h-10 shrink-0 cursor-pointer items-center rounded-full border px-3.5 font-medium transition-colors",
                      showcaseTab === "under_50" && !searchQuery
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {t("store.ext.catalog.priceUnder", {
                      amount: formatMoney(5000, storeCurrency),
                    })}
                  </button>
                )}
              </div>
            )}

            {showSearchBar && (
              <div className="relative">
                <label htmlFor={searchInputId} className="sr-only">
                  {t("store.ext.bio.searchItemsPlaceholder")}
                </label>
                <Search
                  className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  id={searchInputId}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t("store.ext.bio.searchItemsPlaceholder")}
                  className="h-11 rounded-xl ps-10 pe-9 text-base sm:text-sm"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label={t("store.ext.bio.resetFilter")}
                    onClick={() => setSearchQuery("")}
                    className="absolute end-2 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            )}
          </div>

          {showcaseItems.length === 0 ? (
            <div className="space-y-2 rounded-2xl border border-dashed border-border bg-card p-6 text-center">
              <p className="text-sm font-medium text-foreground">
                {t("store.ext.bio.noMatchingItems")}
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearchQuery("");
                  setShowcaseTab("featured");
                }}
              >
                {t("store.ext.bio.resetFilter")}
              </Button>
            </div>
          ) : (
            <div
              className={cn(
                effectiveLayout === "compact"
                  ? "space-y-2.5"
                  : "grid grid-cols-2 gap-3 sm:grid-cols-3",
              )}
            >
              {showcaseItems.map((product, index) => (
                <BioProductTile
                  key={product.product_id}
                  slug={slug}
                  product={product}
                  layout={effectiveLayout}
                  isSpotlightLead={
                    effectiveLayout === "spotlight" &&
                    index === 0 &&
                    showcaseItems.length > 1 &&
                    !searchQuery
                  }
                  qtyInCart={cartQtyByProduct.get(product.product_id) ?? 0}
                  pending={kernel.isKeyPending(product.product_id)}
                  onQuickAdd={(p) => void handleQuickAdd(p)}
                  onUpdateQty={(p, nextQty) => void handleTileQuantityChange(p, nextQty)}
                  onOpenVariants={(p) =>
                    navigate(ROUTES.storeBioItem(slug, p.slug || p.product_id))
                  }
                />
              ))}
            </div>
          )}
        </section>
      )}

      <StoreBioLinksSection
        slug={slug}
        headline={headline}
        bio={bio}
        branding={branding}
        activeCatalogCount={activeCatalog.length}
        categoryCounts={categoryCounts}
        onReport={() =>
          openReportModal({
            targetKind: "bio_link",
            targetLabel: headline,
          })
        }
      />
    </div>
  );
}
