// [LAYER: UI]
import {
  BookOpen,
  Check,
  Coffee,
  Download,
  Headphones,
  Loader2,
  Minus,
  Plus,
  Shirt,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Ticket,
  Zap,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/Badge";
import { useI18n } from "@/i18n/context";
import {
  getBioProductPresentation,
  type BioCategoryIconKind,
} from "@/lib/bio-commerce";
import { resolveCdnImageUrl } from "@/lib/cdn";
import { cn } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import type { BioShopLayout, CmsProductRecord } from "@/types/galx";

export function BioCategoryGlyph({
  kind,
  className = "h-10 w-10",
}: {
  kind: BioCategoryIconKind;
  className?: string;
}) {
  switch (kind) {
    case "apparel":
      return <Shirt className={className} aria-hidden="true" />;
    case "audio":
      return <Headphones className={className} aria-hidden="true" />;
    case "digital":
      return <Download className={className} aria-hidden="true" />;
    case "book":
      return <BookOpen className={className} aria-hidden="true" />;
    case "ticket":
      return <Ticket className={className} aria-hidden="true" />;
    case "collectible":
      return <Sparkles className={className} aria-hidden="true" />;
    case "drink":
      return <Coffee className={className} aria-hidden="true" />;
    default:
      return <ShoppingBag className={className} aria-hidden="true" />;
  }
}

interface BioProductTileProps {
  slug: string;
  product: CmsProductRecord;
  layout: BioShopLayout;
  isSpotlightLead?: boolean;
  qtyInCart: number;
  pending: boolean;
  onQuickAdd: (product: CmsProductRecord) => void;
  onUpdateQty: (product: CmsProductRecord, nextQty: number) => void;
  onOpenVariants: (product: CmsProductRecord) => void;
}

export function BioProductTile({
  slug,
  product,
  layout,
  isSpotlightLead = false,
  qtyInCart,
  pending,
  onQuickAdd,
  onUpdateQty,
  onOpenVariants,
}: BioProductTileProps) {
  const { t, formatMoney } = useI18n();
  const info = getBioProductPresentation(product);
  const productSlug = product.slug || product.product_id;
  const thumbUrl = product.media?.[0]?.url ? resolveCdnImageUrl(product.media[0].url) : "";
  const inCart = qtyInCart > 0;
  const atStockLimit =
    typeof product.available_qty === "number" &&
    product.available_qty > 0 &&
    qtyInCart >= product.available_qty;
  const itemRoute = ROUTES.storeBioItem(slug, productSlug);

  function handlePrimaryTap() {
    if (info.outOfStock || pending) return;
    if (info.hasVariants) {
      onOpenVariants(product);
      return;
    }
    onQuickAdd(product);
  }

  if (layout === "compact") {
    return (
      <article
        className={cn(
          "flex items-center justify-between gap-3 rounded-2xl border bg-card p-3 transition-colors",
          inCart
            ? "border-primary bg-accent/15"
            : "border-border hover:border-primary/40",
          info.outOfStock && "opacity-70",
        )}
      >
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            disabled={info.outOfStock || pending}
            onClick={handlePrimaryTap}
            aria-label={
              info.hasVariants
                ? `${t("store.ext.product.selectOptions")}: ${product.title}`
                : t("store.home.addToCartAria", { title: product.title })
            }
            className={cn(
              "relative flex h-16 w-16 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-xl border bg-muted/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed",
              inCart ? "border-primary/60" : "border-border/70",
            )}
          >
            {thumbUrl ? (
              <img
                src={thumbUrl}
                alt={product.title}
                loading="lazy"
                className="h-full w-full object-cover"
              />
            ) : (
              <BioCategoryGlyph
                kind={info.iconKind}
                className="h-7 w-7 text-primary/75"
              />
            )}
            {inCart && (
              <span className="absolute end-1 top-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-bold text-primary-foreground tabular-nums">
                {qtyInCart}
              </span>
            )}
          </button>

          <div className="min-w-0 space-y-0.5">
            <Link
              to={itemRoute}
              className="block truncate text-sm font-semibold text-foreground hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
            >
              {product.title}
            </Link>
            {(product.category || info.hasVariants) && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                {product.category && <span className="truncate">{product.category}</span>}
                {info.hasVariants && (
                  <span>
                    · {t("store.ext.bio.optionsCount", { count: info.activeVariants.length })}
                  </span>
                )}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-1.5 text-xs tabular-nums">
              <span className="font-bold text-foreground">
                {formatMoney(product.price_cents, product.currency)}
              </span>
              {info.onSale && (
                <>
                  <span className="text-[11px] text-muted-foreground line-through">
                    {formatMoney(product.compare_at_price_cents!, product.currency)}
                  </span>
                  <Badge tone="success">
                    {t("store.ext.product.savePct", { pct: info.savePct })}
                  </Badge>
                </>
              )}
              {info.lowStockQty !== null && (
                <Badge tone="warning">
                  {t("store.ext.bio.lowStock", { count: info.lowStockQty })}
                </Badge>
              )}
            </div>
          </div>
        </div>

        <div className="shrink-0">
          {info.outOfStock ? (
            <Badge tone="warning">{t("store.ext.product.outOfStock")}</Badge>
          ) : inCart && !info.hasVariants ? (
            <div className="inline-flex items-center rounded-xl border border-primary/50 bg-background">
              <button
                type="button"
                disabled={pending}
                aria-label={`${t("store.product.decreaseQty")}: ${product.title}`}
                onClick={() => onUpdateQty(product, qtyInCart - 1)}
                className="flex h-11 w-10 cursor-pointer items-center justify-center rounded-s-xl text-foreground hover:bg-muted disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Minus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <span className="w-7 text-center text-xs font-bold tabular-nums text-foreground">
                {pending ? (
                  <Loader2 className="mx-auto h-3.5 w-3.5 animate-spin text-primary" aria-hidden="true" />
                ) : (
                  qtyInCart
                )}
              </span>
              <button
                type="button"
                disabled={pending || atStockLimit}
                aria-label={`${t("store.product.increaseQty")}: ${product.title}`}
                onClick={() => onUpdateQty(product, qtyInCart + 1)}
                className="flex h-11 w-10 cursor-pointer items-center justify-center rounded-e-xl text-foreground hover:bg-muted disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={pending}
              onClick={handlePrimaryTap}
              aria-label={
                info.hasVariants
                  ? `${t("store.ext.product.selectOptions")}: ${product.title}`
                  : t("store.home.addToCartAria", { title: product.title })
              }
              className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {pending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : info.hasVariants ? (
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>
                {info.hasVariants
                  ? t("store.ext.product.selectOptions")
                  : t("store.home.addToCart")}
              </span>
            </button>
          )}
        </div>
      </article>
    );
  }

  // Large Visual Icon Tile (default "grid" & "spotlight")
  return (
    <article
      className={cn(
        "group flex flex-col overflow-hidden rounded-2xl border bg-card transition-colors",
        inCart
          ? "border-primary ring-1 ring-primary/30"
          : "border-border hover:border-primary/45",
        isSpotlightLead && "col-span-2 sm:col-span-2",
        info.outOfStock && "opacity-75",
      )}
    >
      <button
        type="button"
        disabled={info.outOfStock || pending}
        onClick={handlePrimaryTap}
        aria-label={
          info.hasVariants
            ? `${t("store.ext.product.selectOptions")}: ${product.title}`
            : t("store.home.addToCartAria", { title: product.title })
        }
        className={cn(
          "relative flex w-full cursor-pointer items-center justify-center overflow-hidden bg-muted/35 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-not-allowed",
          isSpotlightLead ? "aspect-[16/9]" : "aspect-square",
        )}
      >
        {thumbUrl ? (
          <img
            src={thumbUrl}
            alt={product.title}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-accent/25 p-4 text-primary">
            <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-primary/20 bg-card text-primary">
              <BioCategoryGlyph kind={info.iconKind} className="h-8 w-8" />
            </div>
            {product.category && (
              <span className="max-w-full truncate rounded-full bg-card/90 px-2.5 py-0.5 text-[11px] font-semibold text-foreground">
                {product.category}
              </span>
            )}
          </div>
        )}

        {/* Top-start status chips */}
        <div className="pointer-events-none absolute inset-x-2.5 top-2.5 flex items-start justify-between gap-1.5">
          <div className="flex flex-wrap items-center gap-1">
            {info.onSale && (
              <span className="inline-flex items-center rounded-full bg-success px-2 py-0.5 text-[11px] font-bold text-success-foreground tabular-nums">
                -{info.savePct}%
              </span>
            )}
            {info.isDigitalHint && !info.outOfStock && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-card/90 px-2 py-0.5 text-[11px] font-semibold text-foreground border border-border/70">
                <Zap className="h-3 w-3 text-primary" aria-hidden="true" />
                {t("store.ext.bio.instantBadge")}
              </span>
            )}
            {info.lowStockQty !== null && (
              <span className="inline-flex items-center rounded-full bg-warning px-2 py-0.5 text-[11px] font-bold text-warning-foreground tabular-nums">
                {t("store.ext.bio.lowStock", { count: info.lowStockQty })}
              </span>
            )}
          </div>

          {inCart && (
            <span className="inline-flex h-7 min-w-7 shrink-0 items-center justify-center gap-0.5 rounded-full bg-primary px-2 text-xs font-bold text-primary-foreground tabular-nums">
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              {qtyInCart}
            </span>
          )}
        </div>

        {/* Bottom-end quick price pill overlay for instant scanability */}
        <div className="pointer-events-none absolute bottom-2.5 start-2.5 flex items-center gap-1.5 rounded-full border border-border/80 bg-card/95 px-2.5 py-1 text-xs font-bold text-foreground tabular-nums">
          <span>{formatMoney(product.price_cents, product.currency)}</span>
          {info.onSale && (
            <span className="text-[11px] font-normal text-muted-foreground line-through">
              {formatMoney(product.compare_at_price_cents!, product.currency)}
            </span>
          )}
        </div>

        {info.outOfStock && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-background/60">
            <span className="rounded-full border border-border bg-card px-3 py-1 text-xs font-bold text-foreground">
              {t("store.ext.product.outOfStock")}
            </span>
          </div>
        )}
      </button>

      <div className="flex flex-1 flex-col justify-between gap-2.5 p-3">
        <div className="min-w-0 space-y-0.5">
          <Link
            to={itemRoute}
            className="line-clamp-2 text-sm font-semibold leading-snug text-foreground hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
          >
            {product.title}
          </Link>
          {isSpotlightLead && product.summary && (
            <p className="line-clamp-2 text-xs text-muted-foreground">
              {product.summary}
            </p>
          )}
          {info.hasVariants && (
            <div className="text-[11px] font-medium text-muted-foreground">
              {t("store.ext.bio.optionsCount", { count: info.activeVariants.length })}
            </div>
          )}
        </div>

        <div>
          {info.outOfStock ? (
            <div className="flex min-h-11 w-full items-center justify-center rounded-xl border border-border bg-muted/50 px-3 text-xs font-medium text-muted-foreground">
              {t("store.ext.product.outOfStock")}
            </div>
          ) : inCart && !info.hasVariants ? (
            <div className="flex min-h-11 w-full items-center justify-between rounded-xl border border-primary bg-accent/25 p-0.5">
              <button
                type="button"
                disabled={pending}
                aria-label={`${t("store.product.decreaseQty")}: ${product.title}`}
                onClick={() => onUpdateQty(product, qtyInCart - 1)}
                className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg bg-card text-foreground hover:bg-muted disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Minus className="h-4 w-4" aria-hidden="true" />
              </button>
              <span
                className="px-2 text-xs font-bold tabular-nums text-foreground"
                aria-label={`${t("store.product.quantity")}: ${qtyInCart}`}
              >
                {pending ? (
                  <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
                ) : (
                  qtyInCart
                )}
              </span>
              <button
                type="button"
                disabled={pending || atStockLimit}
                aria-label={`${t("store.product.increaseQty")}: ${product.title}`}
                onClick={() => onUpdateQty(product, qtyInCart + 1)}
                className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={pending}
              onClick={handlePrimaryTap}
              aria-label={
                info.hasVariants
                  ? `${t("store.ext.product.selectOptions")}: ${product.title}`
                  : t("store.home.addToCartAria", { title: product.title })
              }
              className={cn(
                "inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                inCart
                  ? "border border-primary bg-accent/35 text-accent-foreground hover:bg-accent/55"
                  : "bg-primary text-primary-foreground hover:opacity-90",
              )}
            >
              {pending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : info.hasVariants ? (
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Plus className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {info.hasVariants
                  ? inCart
                    ? t("store.ext.addMore")
                    : t("store.ext.product.selectOptions")
                  : t("store.home.addToCart")}
              </span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
