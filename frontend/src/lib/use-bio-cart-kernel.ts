// [LAYER: UI]
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "@/api/http";
import {
  addToStoreCart,
  removeFromStoreCart,
  revalidateStoreCart,
  syncStoreCart,
  updateStoreCartItemQuantity,
  validatePromoCode,
} from "@/api/storefront";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useAccessibility } from "@/lib/a11y-context";
import {
  clampBioQuantity,
  createBioCartMutationQueue,
  sanitizeBioPromoCode,
  type BioCartMutationQueue,
} from "@/lib/bio-commerce";
import {
  clearSavedPromo,
  formatFriendlyPromoError,
  loadSavedPromo,
  savePromo,
  type StoredPromoCode,
} from "@/lib/checkout-storage";
import type { CartStateRecord } from "@/types/galx";

interface UseBioCartKernelParams {
  slug: string;
  cart: CartStateRecord | null;
  setCartDirect: (next: CartStateRecord) => void;
  refreshCart: () => Promise<void>;
  currency?: string;
}

interface BioCheckoutPrepResult {
  ready: boolean;
  adjusted: boolean;
  message?: string;
}

export function useBioCartKernel({
  slug,
  cart,
  setCartDirect,
  refreshCart,
  currency,
}: UseBioCartKernelParams) {
  const { toast } = useToast();
  const { t } = useI18n();
  const { announce } = useAccessibility();

  const [pendingCounts, setPendingCounts] = useState<Record<string, number>>({});
  const [appliedPromo, setAppliedPromo] = useState<StoredPromoCode | null>(() =>
    loadSavedPromo(slug, cart?.cart_id),
  );
  const [promoBusy, setPromoBusy] = useState(false);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [checkoutBusy, setCheckoutBusy] = useState(false);

  const latestCartRef = useRef<CartStateRecord | null>(cart);
  latestCartRef.current = cart;

  const setCartDirectRef = useRef(setCartDirect);
  setCartDirectRef.current = setCartDirect;

  const refreshCartRef = useRef(refreshCart);
  refreshCartRef.current = refreshCart;

  const toastRef = useRef(toast);
  toastRef.current = toast;

  const tRef = useRef(t);
  tRef.current = t;

  const queueRef = useRef<BioCartMutationQueue | null>(null);
  if (!queueRef.current) {
    queueRef.current = createBioCartMutationQueue({
      onPendingChange: (counts) => setPendingCounts(counts),
      onSuccess: (nextCart) => {
        latestCartRef.current = nextCart;
        setCartDirectRef.current(nextCart);
      },
      onError: (err) => {
        // Reconcile server cart truth on conflict/inventory errors so UI never drifts
        if (err instanceof ApiError && (err.status === 409 || err.status === 400 || err.status === 422)) {
          void refreshCartRef.current();
        }
        toastRef.current({
          kind: "error",
          title: tRef.current("store.ext.cart.updateError"),
          description:
            err instanceof Error ? err.message : tRef.current("common.errorTitle"),
        });
      },
    });
  }

  useEffect(() => {
    queueRef.current?.reset();
    setPendingCounts({});
    setPromoError(null);
    setAppliedPromo(loadSavedPromo(slug, latestCartRef.current?.cart_id));
  }, [slug]);

  useEffect(() => {
    const saved =
      loadSavedPromo(slug, cart?.cart_id) ??
      (cart?.promo_code
        ? { code: cart.promo_code, discount_cents: cart.discount_cents ?? 0 }
        : null);
    setAppliedPromo(saved);
  }, [slug, cart?.cart_id, cart?.promo_code, cart?.discount_cents]);

  const isAnyPending = useMemo(
    () => Object.keys(pendingCounts).length > 0,
    [pendingCounts],
  );

  const isKeyPending = useCallback(
    (key: string) => (pendingCounts[key] ?? 0) > 0,
    [pendingCounts],
  );

  const addItem = useCallback(
    async (params: {
      productId: string;
      variantId?: string | null;
      quantity?: number;
      title?: string;
      promoCode?: string;
    }) => {
      const qty = Math.max(1, params.quantity ?? 1);
      const promo = sanitizeBioPromoCode(params.promoCode || appliedPromo?.code) || undefined;
      const result = await queueRef.current!.enqueue(params.productId, () =>
        addToStoreCart(slug, {
          product_id: params.productId,
          variant_id: params.variantId ?? null,
          quantity: qty,
          ...(promo ? { promo_code: promo } : {}),
        }),
      );
      if (result && params.title) {
        announce(`${params.title} — ${t("store.ext.cart.addedToCart")}`);
      }
      return result;
    },
    [slug, appliedPromo?.code, announce, t],
  );

  const setItemQuantity = useCallback(
    async (params: {
      productId: string;
      variantId?: string | null;
      nextQty: number;
      maxAvailableQty?: number;
      title?: string;
    }) => {
      const clampedQty =
        params.nextQty <= 0
          ? 0
          : clampBioQuantity(params.nextQty, params.maxAvailableQty);
      if (
        params.nextQty > 0 &&
        typeof params.maxAvailableQty === "number" &&
        params.nextQty > params.maxAvailableQty
      ) {
        toastRef.current({
          kind: "info",
          title: tRef.current("store.ext.bio.stockLimitReached", {
            count: params.maxAvailableQty,
          }),
        });
        return null;
      }
      const result = await queueRef.current!.enqueue(params.productId, () =>
        clampedQty <= 0
          ? removeFromStoreCart(slug, params.productId, params.variantId ?? null)
          : updateStoreCartItemQuantity(
              slug,
              params.productId,
              clampedQty,
              params.variantId ?? null,
            ),
      );
      if (result) {
        announce(
          clampedQty <= 0 && params.title
            ? t("store.cart.removedAnnouncement", { title: params.title })
            : t("store.cart.updatedAnnouncement"),
        );
      }
      return result;
    },
    [slug, announce, t],
  );

  const syncBatch = useCallback(
    async (params: {
      key?: string;
      items: { product_id: string; variant_id?: string | null; quantity: number }[];
      promoCode?: string;
      mergeMode?: "if_empty" | "merge" | "replace";
    }) => {
      if (params.items.length === 0) return null;
      const promo = sanitizeBioPromoCode(params.promoCode || appliedPromo?.code) || undefined;
      const result = await queueRef.current!.enqueue(params.key ?? "__batch__", () =>
        syncStoreCart(slug, {
          items: params.items,
          ...(promo ? { promo_code: promo } : {}),
          merge_mode: params.mergeMode ?? "merge",
        }),
      );
      if (result) {
        announce(t("store.ext.cart.addedToCart"));
      }
      return result;
    },
    [slug, appliedPromo?.code, announce, t],
  );

  const applyPromo = useCallback(
    async (rawCode: string, explicitSubtotalCents?: number): Promise<boolean> => {
      const code = sanitizeBioPromoCode(rawCode);
      if (!code) return false;
      setPromoBusy(true);
      setPromoError(null);
      const effectiveCurrency = currency || latestCartRef.current?.currency || "USD";
      try {
        const subtotal = explicitSubtotalCents ?? latestCartRef.current?.subtotal_cents ?? 0;
        const res = await validatePromoCode(slug, code, subtotal);
        if (!res.valid) {
          const msg = formatFriendlyPromoError(
            res.message || t("store.ext.cart.promoInvalid"),
            effectiveCurrency,
          );
          setPromoError(msg);
          return false;
        }
        try {
          await revalidateStoreCart(slug, res.code || code);
        } catch {
          // Best-effort server cart promo sync; persisted in storage for checkout
        }
        const stored: StoredPromoCode = {
          code: res.code || code,
          discount_cents: res.discount_cents ?? 0,
          kind: res.kind,
          value: res.value,
          min_order_cents: res.min_order_cents,
          max_discount_cents: res.max_discount_cents,
        };
        setAppliedPromo(stored);
        savePromo(slug, stored, latestCartRef.current?.cart_id);
        toast({
          kind: "success",
          title: t("store.ext.cart.promoApplied", { code: stored.code }),
        });
        return true;
      } catch (err) {
        setPromoError(
          formatFriendlyPromoError(
            err instanceof Error ? err.message : t("store.ext.cart.promoInvalid"),
            effectiveCurrency,
          ),
        );
        return false;
      } finally {
        setPromoBusy(false);
      }
    },
    [slug, currency, t, toast],
  );

  const clearPromo = useCallback(async () => {
    setPromoBusy(true);
    setPromoError(null);
    try {
      await revalidateStoreCart(slug, "");
    } catch {
      // ignore revalidation errors when clearing
    } finally {
      setAppliedPromo(null);
      clearSavedPromo(slug, latestCartRef.current?.cart_id);
      setPromoBusy(false);
      toast({ kind: "info", title: t("store.ext.cart.promoRemoved") });
    }
  }, [slug, toast, t]);

  const prepareCheckout = useCallback(async (): Promise<BioCheckoutPrepResult> => {
    setCheckoutBusy(true);
    try {
      await queueRef.current!.flush();
      const curCart = latestCartRef.current;
      if (!curCart || (curCart.items?.length ?? 0) === 0) {
        return { ready: false, adjusted: false };
      }

      if (appliedPromo?.code) {
        savePromo(slug, appliedPromo, curCart.cart_id);
      }

      try {
        const report = await revalidateStoreCart(slug, appliedPromo?.code || undefined);
        const status = (report.overall_status ?? "").toLowerCase();
        const needsRefresh =
          status !== "" && status !== "valid" && status !== "ok" && status !== "unchanged";
        if (needsRefresh) {
          await refreshCart();
          const hasUnavailable =
            status === "unavailable" || status === "out_of_stock" || status === "empty";
          if (hasUnavailable) {
            toast({
              kind: "error",
              title: t("store.ext.bio.stockChangedTitle"),
              description: t("store.ext.bio.stockEmptiedDesc"),
            });
            return { ready: false, adjusted: true };
          }
          toast({
            kind: "info",
            title: t("store.ext.bio.bagAdjustedTitle"),
            description: t("store.ext.bio.bagAdjustedDesc"),
          });
          return { ready: true, adjusted: true };
        }
      } catch {
        // Revalidation is advisory before navigating to checkout (checkout enforces full checks).
      }

      return { ready: true, adjusted: false };
    } finally {
      setCheckoutBusy(false);
    }
  }, [slug, appliedPromo, refreshCart, toast, t]);

  return {
    pendingCounts,
    isAnyPending,
    isKeyPending,
    appliedPromo,
    promoBusy,
    promoError,
    setPromoError,
    checkoutBusy,
    addItem,
    setItemQuantity,
    syncBatch,
    applyPromo,
    clearPromo,
    prepareCheckout,
  };
}
