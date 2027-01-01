// [LAYER: UI]
import { ShoppingBag } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { useI18n } from "@/i18n/context";
import { resolveCdnImageUrl } from "@/lib/cdn";
import { ROUTES } from "@/lib/routes";
import { cartLineKey } from "@/lib/use-storefront-cart-kernel";
import type { CmsProductRecord } from "@/types/galx";

export interface SavedCartItem {
  product_id: string;
  variant_id?: string | null;
  sku: string;
  title: string;
  unit_price_cents: number;
}

export function StoreCartShelves({
  slug,
  currency,
  savedItems,
  crossSell,
  busyId,
  onMoveToCart,
  onDeleteSaved,
  onQuickCrossSell,
}: {
  slug: string;
  currency?: string;
  savedItems: SavedCartItem[];
  crossSell: CmsProductRecord[];
  busyId: string | null;
  onMoveToCart: (saved: SavedCartItem) => void;
  onDeleteSaved: (productId: string, variantId?: string | null) => void;
  onQuickCrossSell: (productId: string) => void;
}) {
  const { t, formatMoney } = useI18n();

  return (
    <>
      {savedItems.length > 0 && (
        <section className="space-y-4 border-t border-border pt-8" aria-labelledby="saved-heading">
          <h2 id="saved-heading" className="text-lg font-semibold tracking-tight">
            {t("store.cart.savedTitle", { count: savedItems.length })}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {savedItems.map((saved) => (
              <Card key={cartLineKey(saved.product_id, saved.variant_id)}>
                <CardBody className="space-y-3">
                  <Link
                    to={ROUTES.storeProductDetail(slug, saved.product_id)}
                    className="block font-semibold hover:text-primary"
                  >
                    {saved.title}
                  </Link>
                  <div className="text-sm font-medium">
                    {formatMoney(saved.unit_price_cents, currency)}
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      className="flex-1"
                      loading={busyId === cartLineKey(saved.product_id, saved.variant_id)}
                      onClick={() => onMoveToCart(saved)}
                    >
                      {t("store.cart.moveToCart")}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => onDeleteSaved(saved.product_id, saved.variant_id)}
                    >
                      {t("common.remove")}
                    </Button>
                  </div>
                </CardBody>
              </Card>
            ))}
          </div>
        </section>
      )}

      {crossSell.length > 0 && (
        <section
          className="space-y-4 border-t border-border pt-8"
          aria-labelledby="cross-sell-heading"
        >
          <h2 id="cross-sell-heading" className="text-lg font-semibold tracking-tight">
            {t("store.product.related")}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {crossSell.map((p) => {
              const hasVariants = Boolean(p.variants && p.variants.length > 0);
              const outOfStock = p.available_qty !== undefined && p.available_qty <= 0;
              const thumb = p.media?.[0]?.url;
              return (
                <Card key={p.product_id} className="flex flex-col justify-between">
                  <CardBody className="space-y-3">
                    <div className="relative">
                      <Link
                        to={ROUTES.storeProductDetail(slug, p.slug || p.product_id)}
                        tabIndex={-1}
                        aria-hidden="true"
                        className="flex aspect-4/3 items-center justify-center overflow-hidden rounded-lg bg-muted/60 text-muted-foreground"
                      >
                        {thumb ? (
                          <img
                            src={resolveCdnImageUrl(thumb)}
                            alt={p.media?.[0]?.alt_text || p.title}
                            className="h-full w-full rounded-lg object-contain p-2"
                          />
                        ) : (
                          <ShoppingBag className="h-8 w-8 opacity-40" aria-hidden="true" />
                        )}
                      </Link>
                      {outOfStock && (
                        <div className="pointer-events-none absolute start-2 top-2">
                          <Badge tone="destructive">{t("store.ext.product.outOfStock")}</Badge>
                        </div>
                      )}
                    </div>
                    <div>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                        <span>{p.category}</span>
                        {p.sku && (
                          <span className="truncate font-mono text-[10px] opacity-80">
                            {p.sku}
                          </span>
                        )}
                      </div>
                      <Link
                        to={ROUTES.storeProductDetail(slug, p.slug || p.product_id)}
                        className="mt-0.5 block font-semibold hover:text-primary"
                      >
                        {p.title}
                      </Link>
                    </div>
                    <div className="text-sm font-semibold">
                      {formatMoney(p.price_cents, p.currency)}
                    </div>
                  </CardBody>
                  <div className="border-t border-border px-5 py-3">
                    {outOfStock ? (
                      <Button size="sm" variant="outline" className="w-full" disabled>
                        {t("store.ext.product.outOfStock")}
                      </Button>
                    ) : hasVariants ? (
                      <Link
                        to={ROUTES.storeProductDetail(slug, p.slug || p.product_id)}
                        className="inline-flex h-8 w-full items-center justify-center rounded-lg border border-border bg-background px-3 text-xs font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {t("store.ext.product.selectOptions")}
                      </Link>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        className="w-full"
                        loading={busyId === cartLineKey(p.product_id, null)}
                        onClick={() => onQuickCrossSell(p.product_id)}
                      >
                        {t("store.home.addToCart")}
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}
