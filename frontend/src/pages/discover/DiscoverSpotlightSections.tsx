// [LAYER: UI]
import { Clock, Flame, Star, Trophy } from "lucide-react";
import { Link } from "react-router-dom";
import { useI18n } from "@/i18n/context";
import { ROUTES } from "@/lib/routes";
import type { DiscoverProduct } from "./discoverData";
import type { RecentDiscoverItem } from "./discoverStorage";

type RankedProductItem = DiscoverProduct;

export function DiscoverTopRankedSection({ items }: { items: RankedProductItem[] }) {
  const { t, formatMoney, formatNumber } = useI18n();
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="rankings-heading" className="mt-7">
      <div className="mb-3 flex items-center justify-between">
        <h2
          id="rankings-heading"
          className="inline-flex items-center gap-2 text-sm font-bold text-foreground"
        >
          <Trophy className="h-4 w-4 text-primary" aria-hidden="true" />
          {t("discover.bestSellers")}
        </h2>
        <span className="font-mono text-[11px] text-muted-foreground">
          {t("common.active")}
        </span>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {items.map((item, idx) => (
          <Link
            key={`${item.storeSlug}:${item.id}`}
            to={ROUTES.discoverProductDetail(item.id, item.storeSlug)}
            className="galx-card-glow group flex min-w-0 items-center gap-3.5 rounded-2xl border border-border bg-card p-3 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <div className="relative h-20 w-24 shrink-0 overflow-hidden rounded-xl bg-background-darker">
              <img
                src={item.coverImage}
                alt={item.coverAlt}
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
              <span className="absolute start-1.5 top-1.5 rounded-md bg-primary px-1.5 py-0.5 font-mono text-[10px] font-bold text-primary-foreground">
                #{item.rank ?? idx + 1}
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-semibold text-foreground">{item.title}</div>
              <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
                {item.storeName}
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px]">
                {item.reviewCount > 0 ? (
                  <span className="inline-flex items-center gap-1 font-medium text-foreground">
                    <Star className="h-3 w-3 fill-amber-400 text-amber-400" aria-hidden="true" />
                    {item.rating.toFixed(1)} ({formatNumber(item.reviewCount)})
                  </span>
                ) : item.salesCount > 0 ? (
                  <span className="inline-flex items-center gap-1 font-medium text-foreground">
                    <Flame className="h-3 w-3 text-primary" aria-hidden="true" />
                    {t("discover.card.soldCount", { count: formatNumber(item.salesCount) })}
                  </span>
                ) : (
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {t("common.active")}
                  </span>
                )}
                <span className="font-mono font-bold text-primary">
                  {item.priceCents === 0
                    ? t("store.checkout.free")
                    : formatMoney(item.priceCents, item.currency)}
                </span>
              </div>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}

export function DiscoverRecentlyViewedSection({ items }: { items: RecentDiscoverItem[] }) {
  const { t } = useI18n();
  if (items.length === 0) return null;
  return (
    <section
      aria-labelledby="recently-viewed-heading"
      className="mt-14 border-t border-border pt-8"
    >
      <h2
        id="recently-viewed-heading"
        className="mb-4 inline-flex items-center gap-2 text-sm font-bold text-foreground"
      >
        <Clock className="h-4 w-4 text-primary" aria-hidden="true" />
        {t("discover.spotlight.recentlyViewed")}
      </h2>
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {items.map((item) => (
          <Link
            key={`${item.kind}-${item.id}`}
            to={item.to}
            className="galx-card-glow overflow-hidden rounded-xl border border-border bg-card"
          >
            <div className="aspect-[16/10] w-full overflow-hidden bg-background-darker">
              <img
                src={item.coverImage}
                alt={item.title}
                loading="lazy"
                className="h-full w-full object-cover"
              />
            </div>
            <div className="p-2.5">
              <div className="truncate text-xs font-semibold text-foreground">{item.title}</div>
              <div className="truncate text-[10px] text-muted-foreground">{item.subtitle}</div>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
