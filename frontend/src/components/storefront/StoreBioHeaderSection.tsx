// [LAYER: UI]
import {
  ArrowRight,
  Check,
  Copy,
  Layers,
  Nfc,
  ShoppingBag,
  Tag,
  UserPlus,
  X,
} from "lucide-react";
import { Link } from "react-router-dom";
import { resolveBackendPath } from "@/api/http";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useI18n } from "@/i18n/context";
import type { ParsedBioDropQuery } from "@/lib/bio-commerce";
import { resolveCdnImageUrl } from "@/lib/cdn";
import { ROUTES } from "@/lib/routes";

interface StoreBioHeaderSectionProps {
  slug: string;
  headline: string;
  handle: string;
  bioCopy: string;
  avatarSrc?: string;
  activeCatalogCount: number;
  categoryCount: number;
  arrivedViaNfc: boolean;
  nfcTag: string;
  copiedKey: "url" | "handle" | null;
  canonicalBioUrl: string;
  parsedDrop: ParsedBioDropQuery;
  dropDismissed: boolean;
  dropTotalCents: number;
  storeCurrency: string;
  dropBusy: boolean;
  checkoutBusy: boolean;
  activePromoOfferCode: string;
  appliedPromoCode?: string;
  promoLabel?: string;
  promoBusy: boolean;
  cartItemCount: number;
  onCopyText: (kind: "url" | "handle", value: string, successTitle: string) => void;
  onDismissDrop: () => void;
  onApplyDrop: (goToCheckout: boolean) => void;
  onClaimBioPromo: () => void;
}

export function StoreBioHeaderSection({
  slug,
  headline,
  handle,
  bioCopy,
  avatarSrc,
  activeCatalogCount,
  categoryCount,
  arrivedViaNfc,
  nfcTag,
  copiedKey,
  canonicalBioUrl,
  parsedDrop,
  dropDismissed,
  dropTotalCents,
  storeCurrency,
  dropBusy,
  checkoutBusy,
  activePromoOfferCode,
  appliedPromoCode,
  promoLabel,
  promoBusy,
  cartItemCount,
  onCopyText,
  onDismissDrop,
  onApplyDrop,
  onClaimBioPromo,
}: StoreBioHeaderSectionProps) {
  const { t, formatMoney } = useI18n();

  return (
    <>
      <header className="space-y-3 rounded-2xl border border-border bg-card p-5 text-center sm:p-6">
        {avatarSrc ? (
          <img
            src={resolveCdnImageUrl(avatarSrc)}
            alt={headline}
            className="mx-auto h-20 w-20 rounded-full border-2 border-primary/25 bg-muted/40 object-cover"
          />
        ) : (
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full border-2 border-primary/25 bg-primary text-xl font-bold text-primary-foreground">
            {headline.slice(0, 2).toUpperCase()}
          </div>
        )}

        <div className="space-y-1">
          <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
            {headline}
          </h1>
          <div className="flex flex-wrap items-center justify-center gap-2 text-xs text-muted-foreground">
            {handle && (
              <button
                type="button"
                onClick={() => onCopyText("handle", handle, t("common.copied"))}
                className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full bg-muted/70 px-3.5 font-mono text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                title={t("common.copy")}
              >
                <span className="break-all">{handle}</span>
                {copiedKey === "handle" && (
                  <Check className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                )}
              </button>
            )}
            {activeCatalogCount > 0 && (
              <span className="tabular-nums">
                {t("store.catalog.count", { count: activeCatalogCount })}
                {categoryCount > 1
                  ? ` · ${t("store.ext.bio.collectionsCount", { count: categoryCount })}`
                  : ""}
              </span>
            )}
          </div>
        </div>

        {bioCopy && (
          <p className="mx-auto max-w-lg text-sm leading-relaxed text-muted-foreground">
            {bioCopy}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          {arrivedViaNfc && (
            <Badge tone="primary">
              <Nfc className="me-1 h-3 w-3" aria-hidden="true" />
              {nfcTag
                ? t("store.bio.arrivedNfcTag", { tag: nfcTag })
                : t("store.bio.arrivedNfc")}
            </Badge>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onCopyText("url", canonicalBioUrl, t("common.copied"))}
            className="min-h-11 rounded-full px-3.5"
          >
            {copiedKey === "url" ? (
              <Check className="h-4 w-4 text-primary" aria-hidden="true" />
            ) : (
              <Copy className="h-4 w-4" aria-hidden="true" />
            )}
            {copiedKey === "url" ? t("common.copied") : t("common.copy")}
          </Button>
          <Link
            to={ROUTES.storeBioShare(slug)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-xs font-medium text-foreground hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Nfc className="h-4 w-4 text-primary" aria-hidden="true" />
            {t("store.bio.tapShare")}
          </Link>
          <a
            href={resolveBackendPath(
              `/v1/cms/sites/${encodeURIComponent(slug)}/contact.vcf`,
            )}
            download={`${slug}.vcf`}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-xs font-medium text-foreground hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <UserPlus className="h-4 w-4 text-primary" aria-hidden="true" />
            {t("store.bio.saveContact")}
          </a>
        </div>
      </header>

      {!dropDismissed && parsedDrop.lines.length > 0 && (
        <section
          aria-label={t("store.ext.bio.dropKitTitle")}
          className="space-y-3 rounded-2xl border border-primary bg-accent/25 p-4"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-0.5">
              <h2 className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                <Layers className="h-4 w-4 text-primary" aria-hidden="true" />
                {t("store.ext.bio.dropKitTitle")}
              </h2>
              <p className="text-xs tabular-nums text-muted-foreground">
                {t("store.cart.itemCount", {
                  count: parsedDrop.lines.reduce((s, l) => s + l.quantity, 0),
                })}{" "}
                · {formatMoney(dropTotalCents, storeCurrency)}
                {parsedDrop.promoCode ? ` · ${parsedDrop.promoCode}` : ""}
              </p>
            </div>
            <button
              type="button"
              aria-label={t("common.close")}
              onClick={onDismissDrop}
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-card hover:text-foreground"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {parsedDrop.lines.map((line) => (
              <span
                key={`${line.product_id}-${line.variant_id ?? ""}`}
                className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground"
              >
                <span className="font-bold tabular-nums text-primary">
                  {line.quantity}×
                </span>
                <span className="max-w-[180px] truncate">{line.product.title}</span>
                {line.variant?.title && (
                  <span className="text-muted-foreground">({line.variant.title})</span>
                )}
              </span>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Button
              type="button"
              variant="outline"
              loading={dropBusy}
              className="min-h-11 w-full bg-card"
              onClick={() => onApplyDrop(false)}
            >
              <ShoppingBag className="h-4 w-4" aria-hidden="true" />
              {t("store.ext.bio.addDropToBag")}
            </Button>
            <Button
              type="button"
              loading={dropBusy || checkoutBusy}
              className="min-h-11 w-full"
              onClick={() => onApplyDrop(true)}
            >
              <span>{t("store.ext.bio.buyNow")}</span>
              <ArrowRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
            </Button>
          </div>
          <div className="text-center">
            <Link
              to={ROUTES.storeBioDrop(slug, {
                pick: parsedDrop.lines
                  .map((l) => {
                    const ref = l.variant_id ? `${l.product_id}~${l.variant_id}` : l.product_id;
                    return l.quantity > 1 ? `${ref}:${l.quantity}` : ref;
                  })
                  .join(","),
                promo: parsedDrop.promoCode ?? undefined,
                title: parsedDrop.title ?? undefined,
              })}
              className="text-xs font-semibold text-primary hover:underline"
            >
              {t("store.ext.bio.customizeDrop")} →
            </Link>
          </div>
        </section>
      )}

      {activePromoOfferCode && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-border bg-card px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent text-primary">
              <Tag className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-foreground">
                <span className="font-mono">{activePromoOfferCode}</span>
                {appliedPromoCode === activePromoOfferCode && (
                  <Badge tone="success">{t("common.active")}</Badge>
                )}
              </div>
              <div className="truncate text-xs text-muted-foreground">
                {promoLabel || t("store.ext.bio.promoOfferHint")}
              </div>
            </div>
          </div>
          {appliedPromoCode !== activePromoOfferCode && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              loading={promoBusy}
              className="min-h-10 shrink-0 rounded-full"
              onClick={onClaimBioPromo}
            >
              {cartItemCount > 0 ? t("store.cart.applyPromo") : t("common.copy")}
            </Button>
          )}
        </div>
      )}
    </>
  );
}
