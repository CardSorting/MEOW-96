// [LAYER: UI]
import { ShoppingBag } from "lucide-react";
import { Link } from "react-router-dom";
import { Card, CardBody } from "@/components/ui/Card";
import { useI18n } from "@/i18n/context";
import { resolveCdnImageUrl } from "@/lib/cdn";
import { ROUTES } from "@/lib/routes";
import type { CmsProductRecord } from "@/types/galx";

interface Props {
  slug: string;
  storeName: string;
  recs: CmsProductRecord[];
}

export function StoreProductRecommendationsSection({ slug, storeName, recs }: Props) {
  const { t, formatMoney } = useI18n();
  if (recs.length === 0) return null;
  return (
    <section className="space-y-4 border-t border-border pt-8">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold tracking-tight">
          {t("store.ext.product.moreFrom", { storeName })}
        </h2>
        <Link
          to={ROUTES.storeProducts(slug)}
          className="text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t("store.home.viewAll")}
        </Link>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {recs.slice(0, 4).map((r) => {
          const thumb = r.media?.[0]?.url;
          const compareAt = r.compare_at_price_cents ?? 0;
          const onSale = compareAt > r.price_cents;
          return (
            <Card key={r.product_id} className="flex flex-col justify-between">
              <CardBody className="space-y-3">
                <Link
                  to={ROUTES.storeProductDetail(slug, r.slug || r.product_id)}
                  tabIndex={-1}
                  aria-hidden="true"
                  className="flex aspect-4/3 items-center justify-center overflow-hidden rounded-lg bg-muted/60 text-muted-foreground"
                >
                  {thumb ? (
                    <img
                      src={resolveCdnImageUrl(thumb)}
                      alt={r.media?.[0]?.alt_text || r.title}
                      className="h-full w-full rounded-lg object-contain p-2"
                    />
                  ) : (
                    <ShoppingBag className="h-8 w-8 opacity-40" aria-hidden="true" />
                  )}
                </Link>
                <div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                    <span>{r.category}</span>
                    {r.sku && (
                      <span className="truncate font-mono text-[10px] opacity-80">{r.sku}</span>
                    )}
                  </div>
                  <Link
                    to={ROUTES.storeProductDetail(slug, r.slug || r.product_id)}
                    className="mt-0.5 block rounded-sm font-semibold hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {r.title}
                  </Link>
                  {r.tags && r.tags.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {r.tags.slice(0, 2).map((tag) => (
                        <span
                          key={tag}
                          className="rounded-full border border-border bg-muted/40 px-2 py-0.5 font-mono text-[10px] text-muted-foreground"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </CardBody>
              <div className="flex items-center justify-between gap-2 border-t border-border px-5 py-3">
                <div className="flex items-baseline gap-1.5">
                  <span className="font-semibold">
                    {formatMoney(r.price_cents, r.currency)}
                  </span>
                  {onSale && (
                    <span className="text-[11px] text-muted-foreground line-through">
                      {formatMoney(compareAt, r.currency)}
                    </span>
                  )}
                </div>
                <Link
                  to={ROUTES.storeProductDetail(slug, r.slug || r.product_id)}
                  className="inline-flex h-8 items-center rounded-lg border border-border bg-background px-3 text-xs font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {t("store.ext.apps.details")}
                </Link>
              </div>
            </Card>
          );
        })}
      </div>
    </section>
  );
}
