// [LAYER: UI]
import { useEffect, useState, type FormEvent } from "react";
import { publishProduct, unpublishProduct, updateProductDraft } from "@/api/console";
import { DigitalPricingCard } from "@/components/console/DigitalPricingCard";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import {
  parseDollarsToCents,
  resolveOrCreateListingProduct,
  type DigitalPricingState,
  type ListingPublishStatus,
} from "@/lib/digital-listing";
import type { CmsProductRecord } from "@/types/galx";

export interface EditListingTarget {
  kind: "digital" | "ebook" | "media" | "microapp";
  id: string;
  title: string;
  skuPrefix: string;
  category: string;
  currentProductId?: string | null;
  isFree: boolean;
  status: ListingPublishStatus;
  coverUrl?: string | null;
}

export function EditListingModal({
  open,
  onClose,
  slug,
  target,
  products,
  currency = "USD",
  onProductCreated,
  onProductUpdated,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  slug: string;
  target: EditListingTarget | null;
  products: CmsProductRecord[];
  currency?: string;
  onProductCreated: (prod: CmsProductRecord) => void;
  onProductUpdated: (prod: CmsProductRecord) => void;
  onSave: (result: {
    productId?: string;
    isFree: boolean;
    status: ListingPublishStatus;
  }) => Promise<void>;
}) {
  const { t } = useI18n();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pricing, setPricing] = useState<DigitalPricingState>({
    mode: "free",
    priceDollars: "9.99",
    compareAtDollars: "",
    productId: "",
    status: "published",
  });

  useEffect(() => {
    if (!target) return;
    setError(null);
    const linked = target.currentProductId
      ? products.find((p) => p.product_id === target.currentProductId)
      : undefined;
    if (target.isFree && (!linked || linked.price_cents <= 0)) {
      setPricing({
        mode: "free",
        priceDollars: "0.00",
        compareAtDollars: "",
        productId: linked?.product_id || "",
        status: target.status,
      });
    } else if (linked) {
      setPricing({
        mode: "create_new",
        priceDollars: (linked.price_cents / 100).toFixed(2),
        compareAtDollars: linked.compare_at_price_cents
          ? (linked.compare_at_price_cents / 100).toFixed(2)
          : "",
        productId: linked.product_id,
        status: target.status,
      });
    } else {
      setPricing({
        mode: "free",
        priceDollars: "9.99",
        compareAtDollars: "",
        productId: "",
        status: target.status,
      });
    }
  }, [target, products]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!target) return;
    setError(null);

    if (pricing.mode === "create_new") {
      const parsed = Number.parseFloat(pricing.priceDollars.trim());
      if (!Number.isFinite(parsed) || parsed <= 0) {
        setError("Enter a valid price greater than $0.00, or switch to Free.");
        return;
      }
    }

    setBusy(true);
    try {
      const existingProd = target.currentProductId
        ? products.find((p) => p.product_id === target.currentProductId)
        : undefined;

      if (pricing.mode === "create_new" && existingProd) {
        const priceCents = parseDollarsToCents(pricing.priceDollars);
        const compareCents = parseDollarsToCents(pricing.compareAtDollars);
        const updated = await updateProductDraft(slug, {
          product_id: existingProd.product_id,
          expected_version: existingProd.version ?? 1,
          price_cents: priceCents,
          compare_at_price_cents: compareCents > priceCents ? compareCents : null,
        });
        const finalProd =
          pricing.status === "published"
            ? await publishProduct(slug, updated.product_id).catch(() => updated)
            : await unpublishProduct(slug, updated.product_id).catch(() => updated);
        onProductUpdated(finalProd);
        await onSave({
          productId: finalProd.product_id,
          isFree: priceCents <= 0,
          status: pricing.status,
        });
      } else {
        const { productId: resolvedId, isFree } = await resolveOrCreateListingProduct({
          slug,
          state: pricing,
          skuPrefix: target.skuPrefix,
          title: target.title,
          summary: `${target.category} · ${target.title}`,
          category: target.category,
          coverUrl: target.coverUrl ?? undefined,
          createFreeProduct:
            (target.kind === "digital" || target.kind === "microapp") &&
            pricing.mode === "free" &&
            !existingProd,
          onProductCreated,
        });
        await onSave({
          productId: resolvedId ?? existingProd?.product_id,
          isFree,
          status: pricing.status,
        });
      }
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to update pricing & listing.";
      setError(msg);
      toast({
        kind: "error",
        title: "Failed to save pricing",
        description: msg,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("console.ext.products.editPricingTitle", { title: target?.title ?? "" })}
      description="Switch between For Sale and Free, update prices, or change storefront visibility."
      size="lg"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 text-xs">
        <DigitalPricingCard
          idPrefix="edit-listing"
          value={pricing}
          onChange={(next) => {
            setPricing(next);
            if (error) setError(null);
          }}
          products={products}
          currency={currency}
          itemLabel={target?.kind ?? "item"}
        />
        {error && (
          <p role="alert" className="text-xs font-medium text-destructive">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" size="sm" loading={busy}>
            {t("console.ext.products.savePricingBtn")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
