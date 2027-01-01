// [LAYER: UI]
import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Layers,
  Minus,
  Plus,
  ShoppingBag,
  Tag,
} from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { BioCategoryGlyph } from "@/components/storefront/BioProductTile";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import {
  clampBioQuantity,
  getBioProductPresentation,
  parseBioDropQuery,
  type BioDropLine,
} from "@/lib/bio-commerce";
import { buildBioDropJsonLd } from "@/lib/bio-schema";
import { resolveCdnImageUrl } from "@/lib/cdn";
import { cn } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import { usePageSeo } from "@/lib/seo";
import { useStoreBioShell } from "./StoreBioShell";

export function StoreBioDropPage() {
  const [searchParams] = useSearchParams();
  const {
    slug,
    bio,
    headline,
    storeCurrency,
    activeCatalog,
    featuredProducts,
    bundleEligible,
    kernel,
    goToBioCheckout,
  } = useStoreBioShell();
  const { t, formatMoney } = useI18n();
  const { toast } = useToast();

  const parsedDrop = useMemo(
    () => parseBioDropQuery(searchParams, activeCatalog),
    [searchParams, activeCatalog],
  );

  // If no explicit ?pick= query is present, showcase the seller's curated featured drop!
  const baseLines = useMemo<BioDropLine[]>(() => {
    if (parsedDrop.lines.length > 0) return parsedDrop.lines;
    const source = bundleEligible.length > 0 ? bundleEligible : featuredProducts.filter((p) => p.available_qty !== 0);
    return source.slice(0, 8).map((p) => {
      const pres = getBioProductPresentation(p);
      const defaultVar = pres.activeVariants[0] ?? null;
      return {
        product_id: p.product_id,
        variant_id: defaultVar?.variant_id ?? null,
        quantity: 1,
        product: p,
        variant: defaultVar,
      };
    });
  }, [parsedDrop.lines, bundleEligible, featuredProducts]);

  const [selectedMap, setSelectedMap] = useState<Record<string, boolean>>({});
  const [qtyMap, setQtyMap] = useState<Record<string, number>>({});
  const [submitMode, setSubmitMode] = useState<"bag" | "buy" | null>(null);

  const lineKey = (line: BioDropLine) => `${line.product_id}::${line.variant_id ?? ""}`;

  useEffect(() => {
    const nextSel: Record<string, boolean> = {};
    const nextQty: Record<string, number> = {};
    for (const line of baseLines) {
      const k = lineKey(line);
      nextSel[k] = true;
      nextQty[k] = line.quantity;
    }
    setSelectedMap(nextSel);
    setQtyMap(nextQty);
  }, [baseLines]);

  const dropTitle =
    parsedDrop.title ||
    bio.bundleLabel ||
    t("store.ext.bio.dropKitTitle");
  const effectivePromo = parsedDrop.promoCode || bio.promoCode || "";

  usePageSeo({
    title: `${dropTitle} — ${headline} | GALX`,
    description: `Curated direct-to-cart drop from ${headline} on GALX.`,
    jsonLd: buildBioDropJsonLd({
      slug,
      storeName: headline,
      title: dropTitle,
      products: baseLines.map((l) => l.product),
    }),
  });

  const activeSelection = useMemo(
    () =>
      baseLines
        .filter((line) => selectedMap[lineKey(line)] !== false)
        .map((line) => ({
          ...line,
          quantity: qtyMap[lineKey(line)] ?? line.quantity,
        })),
    [baseLines, selectedMap, qtyMap],
  );

  const totalItems = activeSelection.reduce((sum, l) => sum + l.quantity, 0);
  const totalCents = activeSelection.reduce(
    (sum, l) => sum + (l.variant?.price_cents ?? l.product.price_cents) * l.quantity,
    0,
  );

  async function handleCommitDrop(goToCheckout: boolean) {
    if (activeSelection.length === 0 || submitMode !== null) return;
    setSubmitMode(goToCheckout ? "buy" : "bag");
    try {
      const updated = await kernel.syncBatch({
        key: "__drop__",
        items: activeSelection.map((line) => ({
          product_id: line.product_id,
          variant_id: line.variant_id,
          quantity: line.quantity,
        })),
        promoCode: effectivePromo || undefined,
        mergeMode: "merge",
      });
      if (!updated) return;
      if (effectivePromo) {
        await kernel.applyPromo(effectivePromo, updated.subtotal_cents);
      }
      toast({
        kind: "success",
        title: t("store.ext.bio.bundleAdded", { count: totalItems }),
      });
      if (goToCheckout) {
        await goToBioCheckout();
      }
    } finally {
      setSubmitMode(null);
    }
  }

  if (baseLines.length === 0) {
    return (
      <EmptyState
        icon={<Layers className="h-6 w-6" aria-hidden="true" />}
        title={t("store.ext.bio.dropEmptyTitle")}
        description={t("store.ext.bio.dropEmptyDesc")}
        action={
          <Link
            to={ROUTES.storeBio(slug)}
            className="inline-flex h-11 items-center rounded-xl bg-primary px-5 text-xs font-bold text-primary-foreground"
          >
            {t("store.ext.bio.backToBio")}
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-4 pb-24">
      <header className="space-y-2 rounded-2xl border border-border bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight text-foreground">
            <Layers className="h-5 w-5 text-primary" aria-hidden="true" />
            <span>{dropTitle}</span>
          </h1>
          <Badge tone="primary">
            {t("store.cart.itemCount", { count: totalItems })}
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground">
          {t("store.ext.bio.dropCustomizeHint")}
        </p>
        {effectivePromo && (
          <div className="inline-flex items-center gap-1.5 rounded-full border border-primary/35 bg-accent/25 px-3 py-1 text-xs font-semibold text-foreground">
            <Tag className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span className="font-mono">{effectivePromo}</span>
            {bio.promoLabel && (
              <span className="text-muted-foreground">· {bio.promoLabel}</span>
            )}
          </div>
        )}
      </header>

      {parsedDrop.invalidRefs.length > 0 && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-2xl border border-warning/40 bg-warning/10 p-3.5 text-xs text-foreground"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          <span>
            {t("store.ext.bio.dropSkippedUnavailable", {
              count: parsedDrop.invalidRefs.length,
            })}
          </span>
        </div>
      )}

      <div className="space-y-2.5">
        {baseLines.map((line) => {
          const k = lineKey(line);
          const checked = selectedMap[k] !== false;
          const qty = qtyMap[k] ?? line.quantity;
          const unitCents = line.variant?.price_cents ?? line.product.price_cents;
          const thumb = line.product.media?.[0]?.url
            ? resolveCdnImageUrl(line.product.media[0].url)
            : "";
          const pres = getBioProductPresentation(line.product);
          const maxQty =
            typeof line.product.available_qty === "number" && line.product.available_qty > 0
              ? Math.min(line.product.available_qty, 20)
              : 20;

          return (
            <div
              key={k}
              className={cn(
                "flex items-center justify-between gap-3 rounded-2xl border bg-card p-3 transition-colors",
                checked ? "border-primary bg-accent/10" : "border-border opacity-65",
              )}
            >
              <div className="flex min-w-0 items-center gap-3">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  aria-label={line.product.title}
                  onClick={() =>
                    setSelectedMap((prev) => ({ ...prev, [k]: !checked }))
                  }
                  className={cn(
                    "flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md border transition-colors",
                    checked
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-input bg-background",
                  )}
                >
                  {checked && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                </button>
                <Link
                  to={ROUTES.storeBioItem(
                    slug,
                    line.product.slug || line.product.product_id,
                    line.variant_id ?? undefined,
                  )}
                  className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-muted/35"
                >
                  {thumb ? (
                    <img
                      src={thumb}
                      alt={line.product.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <BioCategoryGlyph kind={pres.iconKind} className="h-6 w-6 text-primary" />
                  )}
                </Link>
                <div className="min-w-0">
                  <Link
                    to={ROUTES.storeBioItem(
                      slug,
                      line.product.slug || line.product.product_id,
                      line.variant_id ?? undefined,
                    )}
                    className="block truncate text-sm font-semibold text-foreground hover:text-primary"
                  >
                    {line.product.title}
                  </Link>
                  {line.variant?.title && (
                    <div className="truncate text-xs text-muted-foreground">
                      {line.variant.title}
                    </div>
                  )}
                  <div className="text-xs font-bold tabular-nums text-foreground">
                    {formatMoney(unitCents * qty, line.product.currency)}
                  </div>
                </div>
              </div>

              <div className="inline-flex shrink-0 items-center rounded-xl border border-border bg-background">
                <button
                  type="button"
                  disabled={!checked || qty <= 1}
                  aria-label={`${t("store.product.decreaseQty")}: ${line.product.title}`}
                  onClick={() =>
                    setQtyMap((prev) => ({ ...prev, [k]: Math.max(1, qty - 1) }))
                  }
                  className="flex h-10 w-9 cursor-pointer items-center justify-center rounded-s-xl text-foreground hover:bg-muted disabled:opacity-40"
                >
                  <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <span className="w-7 text-center text-xs font-bold tabular-nums text-foreground">
                  {qty}
                </span>
                <button
                  type="button"
                  disabled={!checked || qty >= maxQty}
                  aria-label={`${t("store.product.increaseQty")}: ${line.product.title}`}
                  onClick={() =>
                    setQtyMap((prev) => ({
                      ...prev,
                      [k]: clampBioQuantity(qty + 1, maxQty),
                    }))
                  }
                  className="flex h-10 w-9 cursor-pointer items-center justify-center rounded-e-xl text-foreground hover:bg-muted disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Sticky Drop Action Bar */}
      <div className="fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-30 px-3">
        <div className="mx-auto grid w-full max-w-2xl grid-cols-2 gap-2 rounded-2xl border border-border bg-card/95 p-2.5 shadow-lg backdrop-blur">
          <Button
            type="button"
            variant="outline"
            disabled={activeSelection.length === 0 || submitMode !== null}
            loading={submitMode === "bag"}
            className="min-h-11 w-full bg-background"
            onClick={() => void handleCommitDrop(false)}
          >
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            {t("store.ext.bio.addDropToBag")}
          </Button>
          <Button
            type="button"
            disabled={activeSelection.length === 0 || submitMode !== null}
            loading={submitMode === "buy"}
            className="min-h-11 w-full"
            onClick={() => void handleCommitDrop(true)}
          >
            <span className="truncate tabular-nums">
              {t("store.ext.bio.buyNow")} · {formatMoney(totalCents, storeCurrency)}
            </span>
            <ArrowRight className="h-4 w-4 shrink-0 rtl:rotate-180" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </div>
  );
}
