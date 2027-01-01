// [LAYER: UI]
import { Cpu } from "lucide-react";
import { Link } from "react-router-dom";
import { useI18n } from "@/i18n/context";
import { ROUTES } from "@/lib/routes";
import { getCategoryLabel, getFormatLabel, type DiscoverProduct } from "./discoverData";
import { getMicroAppGenreLabel, type DiscoverMicroApp } from "./microAppsData";

export function DiscoverDetailRelatedSections({
  kind,
  studioProducts,
  studioApps,
}: {
  kind: "product" | "store" | "app";
  studioProducts: DiscoverProduct[];
  studioApps: DiscoverMicroApp[];
}) {
  const { t, formatMoney } = useI18n();
  return (
    <>
      {studioProducts.length > 0 && (
        <section aria-labelledby="related-products-heading" className="space-y-4">
          <h2 id="related-products-heading" className="text-base font-bold text-foreground">
            {kind === "store" ? t("console.nav.products") : t("store.product.related")}
          </h2>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {studioProducts.map((p) => (
              <Link
                key={`${p.storeSlug}:${p.id}`}
                to={ROUTES.discoverProductDetail(p.id, p.storeSlug)}
                className="galx-card-glow overflow-hidden rounded-2xl border border-border bg-card"
              >
                <div className="aspect-[16/10] w-full overflow-hidden bg-background-darker">
                  <img src={p.coverImage} alt={p.coverAlt} className="h-full w-full object-cover" />
                </div>
                <div className="p-4">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                    <span>{getFormatLabel(p.format, t)}</span>
                    {p.collection && (
                      <>
                        <span>·</span>
                        <span className="font-medium text-foreground">{p.collection}</span>
                      </>
                    )}
                    <span>·</span>
                    <span className="text-primary">{getCategoryLabel(p.category, t)}</span>
                  </div>
                  <div className="mt-1.5 text-sm font-semibold text-foreground">{p.title}</div>
                  <div className="mt-2 font-mono text-xs font-bold text-primary">
                    {p.priceCents === 0
                      ? t("store.checkout.free")
                      : formatMoney(p.priceCents, p.currency)}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {studioApps.length > 0 && (
        <section aria-labelledby="related-apps-heading" className="space-y-4">
          <h2 id="related-apps-heading" className="inline-flex items-center gap-2 text-base font-bold text-foreground">
            <Cpu className="h-4 w-4 text-primary" aria-hidden="true" />
            {t("discover.microApps")}
          </h2>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {studioApps.map((a) => (
              <Link
                key={a.id}
                to={ROUTES.discoverAppDetail(a.id)}
                className="galx-card-glow overflow-hidden rounded-2xl border border-border bg-card"
              >
                <div className="aspect-[16/10] w-full overflow-hidden bg-background-darker">
                  <img src={a.coverImage} alt={a.coverAlt} className="h-full w-full object-cover" />
                </div>
                <div className="p-4">
                  <div className="font-mono text-[10px] text-primary">{a.runtimeLabel}</div>
                  <div className="mt-1 text-sm font-semibold text-foreground">{a.title}</div>
                  <div className="mt-2 text-xs text-muted-foreground">
                    {getMicroAppGenreLabel(a.genre, t)}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
