// [LAYER: UI]
import { MessageSquareQuote, RotateCcw, Star, Truck } from "lucide-react";
import { Link } from "react-router-dom";
import { useI18n } from "@/i18n/context";
import { ROUTES } from "@/lib/routes";

interface StoreProductTrustSectionsProps {
  slug: string;
  storeName: string;
  productTitle: string;
}

export function StoreProductTrustSections({
  slug,
  storeName,
  productTitle,
}: StoreProductTrustSectionsProps) {
  const { t } = useI18n();

  return (
    <>
      <section
        className="space-y-4 border-t border-border pt-8"
        aria-labelledby="prod-reviews-heading"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="prod-reviews-heading" className="text-lg font-semibold tracking-tight text-foreground">
            {t("store.product.reviews")}
          </h2>
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Star className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t("store.ext.product.verifiedOnly")}</span>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card p-5">
          <div className="flex items-start gap-3">
            <MessageSquareQuote
              className="mt-0.5 h-5 w-5 shrink-0 text-primary"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <div className="text-sm font-semibold text-foreground">
                {t("store.ext.product.noReviewsTitle")}
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {t("store.ext.product.noReviewsDesc", { title: productTitle })}
              </p>
            </div>
          </div>
        </div>
      </section>

      <section
        className="space-y-4 border-t border-border pt-8"
        aria-labelledby="prod-policies-heading"
      >
        <h2 id="prod-policies-heading" className="text-lg font-semibold tracking-tight text-foreground">
          {t("store.footer.purchaseReturns")}
        </h2>
        <div className="grid gap-3 text-xs sm:grid-cols-2">
          <div className="flex items-start gap-3 rounded-xl border border-border bg-card p-4">
            <Truck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <div className="font-semibold text-foreground">{t("store.product.trackedShipping")}</div>
              <p className="mt-0.5 leading-relaxed text-muted-foreground">
                {t("store.ext.product.purchaseProtection", { storeName })}
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3 rounded-xl border border-border bg-card p-4">
            <RotateCcw className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <div className="font-semibold text-foreground">{t("store.product.thirtyDayReturns")}</div>
              <p className="mt-0.5 leading-relaxed text-muted-foreground">
                <Link
                  to={ROUTES.storePage(slug, "returns")}
                  className="underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {t("store.footer.purchaseReturns")}
                </Link>
              </p>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
