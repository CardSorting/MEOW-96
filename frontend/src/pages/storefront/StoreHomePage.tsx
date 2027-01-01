// [LAYER: UI]
import { useState } from "react";
import {
  ArrowRight,
  Headphones,
  RotateCcw,
  ShieldCheck,
  ShoppingBag,
  Truck,
} from "lucide-react";
import { Link } from "react-router-dom";
import { resolveCdnImageUrl } from "@/lib/cdn";
import { addToStoreCart } from "@/api/storefront";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useStorefront } from "@/layouts/StorefrontLayout";
import { useAccessibility } from "@/lib/a11y-context";
import { ROUTES } from "@/lib/routes";
import { usePageSeo } from "@/lib/seo";

export function StoreHomePage() {
  const {
    slug,
    branding,
    catalog,
    categories,
    setCartDirect,
    openCartDrawer,
  } = useStorefront();

  usePageSeo(
    branding.storeName
      ? {
          title: `${branding.storeName} — GALX Storefront`,
          description:
            branding.tagline ||
            `Shop products, digital releases, and experiences from ${branding.storeName} on GALX.`,
          ogType: "website",
          jsonLd: {
            "@type": "Store",
            name: branding.storeName,
            description: branding.tagline || undefined,
            url: `https://galx.ai/store/${encodeURIComponent(slug)}`,
          },
        }
      : null,
  );

  const { toast } = useToast();
  const { t, formatMoney } = useI18n();
  const { announce } = useAccessibility();
  const [addingId, setAddingId] = useState<string | null>(null);

  async function handleQuickAdd(productId: string, title?: string) {
    setAddingId(productId);
    try {
      const nextCart = await addToStoreCart(slug, { product_id: productId, quantity: 1 });
      setCartDirect(nextCart);
      openCartDrawer();
      announce(
        title
          ? `${t("store.home.addToCart")}: ${title}`
          : t("store.cart.updatedAnnouncement"),
      );
    } catch (err) {
      toast({
        kind: "error",
        title: t("store.home.addError"),
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setAddingId(null);
    }
  }

  const storeTitle = branding.storeName || slug;

  return (
    <div className="space-y-8">
      {/* Shopify / Amazon-inspired Storefront Hero */}
      <section className="overflow-hidden rounded-2xl border border-border bg-card">
        {branding.heroImageUrl && (
          <img
            src={resolveCdnImageUrl(branding.heroImageUrl)}
            alt={storeTitle}
            className="max-h-64 w-full object-cover"
          />
        )}
        <div className="flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-center sm:p-8">
          <div className="space-y-1.5">
            <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              {storeTitle}
            </h1>
            {branding.tagline && (
              <p className="max-w-xl text-sm text-muted-foreground">{branding.tagline}</p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={ROUTES.storeProducts(slug)}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-2xs hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>{t("store.ext.home.shopAll")}</span>
              <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {/* Trust, Shipping & Returns Clarity Bar */}
      <section
        aria-label={t("store.ext.home.guaranteesAria")}
        className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4"
      >
        <div className="flex items-start gap-2 rounded-xl border border-border bg-card p-3 text-xs sm:items-center sm:gap-2.5 sm:px-3.5">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary sm:mt-0" aria-hidden="true" />
          <div className="min-w-0">
            <div className="truncate font-semibold text-foreground">{t("store.ext.home.trustSecure")}</div>
            <div className="text-[11px] leading-snug text-muted-foreground">{t("store.ext.home.trustSecureSub")}</div>
          </div>
        </div>
        <div className="flex items-start gap-2 rounded-xl border border-border bg-card p-3 text-xs sm:items-center sm:gap-2.5 sm:px-3.5">
          <Truck className="mt-0.5 h-4 w-4 shrink-0 text-primary sm:mt-0" aria-hidden="true" />
          <div className="min-w-0">
            <div className="truncate font-semibold text-foreground">{t("store.product.trackedShipping")}</div>
            <div className="text-[11px] leading-snug text-muted-foreground">{t("store.ext.home.trustTrackedSub")}</div>
          </div>
        </div>
        <div className="flex items-start gap-2 rounded-xl border border-border bg-card p-3 text-xs sm:items-center sm:gap-2.5 sm:px-3.5">
          <RotateCcw className="mt-0.5 h-4 w-4 shrink-0 text-primary sm:mt-0" aria-hidden="true" />
          <div className="min-w-0">
            <div className="truncate font-semibold text-foreground">{t("store.product.thirtyDayReturns")}</div>
            <div className="text-[11px] leading-snug text-muted-foreground">{t("store.ext.home.trustReturnsSub")}</div>
          </div>
        </div>
        <div className="flex items-start gap-2 rounded-xl border border-border bg-card p-3 text-xs sm:items-center sm:gap-2.5 sm:px-3.5">
          <Headphones className="mt-0.5 h-4 w-4 shrink-0 text-primary sm:mt-0" aria-hidden="true" />
          <div className="min-w-0">
            <div className="truncate font-semibold text-foreground">{t("store.product.directSupport")}</div>
            <div className="text-[11px] leading-snug text-muted-foreground">{t("store.ext.home.trustSupportSub")}</div>
          </div>
        </div>
      </section>

      {/* Shop by Category Quick-Links */}
      {categories.length > 0 && (
        <section aria-label={t("store.ext.home.shopByCategory")} className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold tracking-tight text-foreground">
              {t("store.ext.home.shopByCategory")}
            </h2>
            <Link
              to={ROUTES.storeProducts(slug)}
              className="rounded-sm text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {t("store.ext.home.browseAllCount", { count: catalog.length })}
            </Link>
          </div>
          <div className="flex flex-nowrap gap-2 overflow-x-auto scroll-smooth pb-1 sm:flex-wrap sm:pb-0">
            {categories.slice(0, 10).map((cat) => {
              const count = catalog.filter((p) => p.category === cat).length;
              return (
                <Link
                  key={cat}
                  to={ROUTES.storeCollections(slug, cat)}
                  className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-primary/50 hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span>{cat}</span>
                  <span className="text-[11px] text-muted-foreground">({count})</span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Featured Products */}
      <section aria-label={t("store.home.title")} className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold tracking-tight">{t("store.home.title")}</h2>
          <Link
            to={ROUTES.storeProducts(slug)}
            className="rounded-sm text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {t("store.home.viewAll")}
          </Link>
        </div>

        {catalog.length === 0 ? (
          <EmptyState
            title={t("store.home.emptyTitle")}
            description={t("store.home.emptyDesc")}
          />
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {catalog.slice(0, 8).map((product) => {
              const hasVariants = Boolean(product.variants && product.variants.length > 0);
              const outOfStock =
                product.available_qty !== undefined && product.available_qty <= 0;
              const lowStock =
                product.available_qty !== undefined &&
                product.available_qty > 0 &&
                product.available_qty <= 5;
              const compareAt = product.compare_at_price_cents ?? 0;
              const onSale = compareAt > product.price_cents;
              const discountPct = onSale
                ? Math.round(((compareAt - product.price_cents) / compareAt) * 100)
                : 0;

              return (
                <Card key={product.product_id} className="flex flex-col justify-between overflow-hidden">
                  <CardBody className="space-y-2.5 p-3 sm:space-y-3 sm:p-5">
                    <div className="relative">
                      <Link
                        to={ROUTES.storeProductDetail(slug, product.slug || product.product_id)}
                        tabIndex={-1}
                        aria-hidden="true"
                        className="flex aspect-4/3 items-center justify-center overflow-hidden rounded-lg bg-muted/60 text-muted-foreground"
                      >
                        {product.media?.[0]?.url ? (
                          <img
                            src={resolveCdnImageUrl(product.media[0].url)}
                            alt={product.media[0].alt_text || product.title}
                            className="h-full w-full rounded-lg object-contain p-2 transition-transform duration-200 hover:scale-[1.03]"
                          />
                        ) : (
                          <ShoppingBag className="h-8 w-8 opacity-40" aria-hidden="true" />
                        )}
                      </Link>
                      <div className="pointer-events-none absolute start-2 top-2 flex flex-wrap gap-1">
                        {onSale && discountPct > 0 && (
                          <Badge tone="success">{t("store.ext.product.savePct", { pct: discountPct })}</Badge>
                        )}
                        {outOfStock && <Badge tone="destructive">{t("store.ext.product.outOfStock")}</Badge>}
                        {lowStock && (
                          <Badge tone="warning">{t("store.ext.product.onlyLeft", { count: product.available_qty ?? 0 })}</Badge>
                        )}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] font-medium text-muted-foreground">
                        {product.category}
                      </div>
                      <Link
                        to={ROUTES.storeProductDetail(slug, product.slug || product.product_id)}
                        className="mt-0.5 block rounded-sm font-semibold hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {product.title}
                      </Link>
                      <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                        {product.summary}
                      </p>
                    </div>
                  </CardBody>
                  <div className="flex flex-col gap-2 border-t border-border px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:py-3">
                    <div className="flex items-baseline gap-1.5">
                      <span className="font-semibold">
                        {formatMoney(product.price_cents, product.currency)}
                      </span>
                      {onSale && (
                        <span className="text-[11px] text-muted-foreground line-through">
                          {formatMoney(compareAt, product.currency)}
                        </span>
                      )}
                    </div>
                    {outOfStock ? (
                      <span className="text-xs font-medium text-muted-foreground">{t("store.ext.product.outOfStock")}</span>
                    ) : hasVariants ? (
                      <Link
                        to={ROUTES.storeProductDetail(slug, product.slug || product.product_id)}
                        className="inline-flex h-8 items-center rounded-lg border border-border bg-background px-3 text-xs font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {t("store.ext.product.selectOptions")}
                      </Link>
                    ) : (
                      <Button
                        size="sm"
                        loading={addingId === product.product_id}
                        aria-label={t("store.home.addToCartAria", { title: product.title })}
                        onClick={() => void handleQuickAdd(product.product_id, product.title)}
                      >
                        {t("store.home.addToCart")}
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
