// [LAYER: UI]
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, Check, ChevronDown, ChevronUp, Sparkles } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ApiError } from "@/api/http";
import { emitCacheInvalidation } from "@/api/cache-bus";
import { clearStoreCartCache } from "@/api/storefront-cart";
import { getPublicDigitalCatalog } from "@/api/digital";
import { useLocalCommerceCheckout } from "@/lib/use-local-commerce-checkout";
import {
  formatHandoffPreferenceLabel,
  formatScheduledDateTag,
} from "@/lib/storefront-pickup-helpers";
import {
  checkoutStoreCart,
  createNowPaymentsInvoice,
  createStripePaymentIntent,
  getCustomerMe,
  getNowPaymentsPublicConfig,
  getStripePublicConfig,
  revalidateStoreCart,
  validatePromoCode,
  type NowPaymentsPublicConfig,
} from "@/api/storefront";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/StateViews";
import { CheckoutContactCard } from "./CheckoutContactCard";
import { CheckoutMobileSummary } from "./CheckoutMobileSummary";
import { CheckoutPaymentSection } from "./CheckoutPaymentSection";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useStorefront } from "@/layouts/StorefrontLayout";
import {
  type CheckoutErrorGuidance,
  type CheckoutShippingId,
  type StoredPromoCode,
  buildCheckoutSignature, clearCheckoutIdempotencyKey, clearSavedPromo,
  formatCheckoutErrorGuidance, formatFriendlyPromoError, getOrCreateCheckoutIdempotencyKey, hasPendingCheckoutRecovery,
  loadConfirmedPaymentIntent, loadSavedAddress, loadSavedPromo, persistSavedAddress,
  resolveCheckoutShippingSummary, resolveCombinedCheckoutAddress, saveConfirmedPaymentIntent,
  savePromo, TAX_BPS, validateCheckoutPaymentFields,
} from "@/lib/checkout-storage";
import { useRetryCountdown } from "@/lib/use-retry-countdown";
import { isDigitalOnlyCart } from "@/lib/digital-listing";
import { ROUTES } from "@/lib/routes";
import { loadStorefrontToken } from "@/lib/storage";
import {
  detectCardBrand,
  getStripeConfigStatus,
  isValidCvc,
  isValidExpiry,
  isValidLuhn,
  loadStripeJs,
  preloadStripeScript,
  type StripeCardElement,
  type StripeInstance,
} from "@/lib/stripe-checkout";
import { CheckoutShippingCard } from "./CheckoutShippingCard";
import { CheckoutSummaryCard } from "./CheckoutSummaryCard";

export function StoreCheckoutPage() {
  const { slug, cart, catalog, ebookCatalog, mediaCatalog, refreshCart } = useStorefront();
  const [digitalCatalogIds, setDigitalCatalogIds] = useState<string[]>([]);
  const { toast } = useToast();
  const { t, formatMoney } = useI18n();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const fromBio = searchParams.get("from") === "bio";

  const initialSaved = useMemo(() => loadSavedAddress(slug), [slug]);

  const [name, setName] = useState(initialSaved.name ?? "");
  const [email, setEmail] = useState(initialSaved.email ?? "");
  const [line1, setLine1] = useState(initialSaved.line1 ?? "");
  const [line2, setLine2] = useState(initialSaved.line2 ?? "");
  const [city, setCity] = useState(initialSaved.city ?? "");
  const [region, setRegion] = useState(initialSaved.region ?? "");
  const [country, setCountry] = useState(initialSaved.country ?? "US");
  const [postalCode, setPostalCode] = useState(initialSaved.postalCode ?? "");
  const [dropoffPhone, setDropoffPhone] = useState(initialSaved.phone ?? "");
  const [deliveryInstructions, setDeliveryInstructions] = useState(
    initialSaved.deliveryInstructions ?? "",
  );
  const [saveAddress, setSaveAddress] = useState(true);
  const [shippingId, setShippingId] = useState<CheckoutShippingId>("standard");
  const catalogById = useMemo(
    () => new Map(catalog.map((p) => [p.product_id, p])),
    [catalog],
  );
  const digitalProductIds = useMemo(() => {
    const ids = new Set<string>(digitalCatalogIds);
    for (const b of ebookCatalog?.ebooks ?? []) {
      if (b.productId) ids.add(b.productId);
    }
    for (const m of mediaCatalog?.media ?? []) {
      if (m.productId) ids.add(m.productId);
    }
    for (const a of mediaCatalog?.albums ?? []) {
      if (a.productId) ids.add(a.productId);
    }
    return ids;
  }, [digitalCatalogIds, ebookCatalog, mediaCatalog]);
  const isDigitalOnly = Boolean(
    cart?.items?.length && isDigitalOnlyCart(cart.items, catalogById, digitalProductIds),
  );
  const cartItemCount = cart?.items?.reduce((s, i) => s + i.quantity, 0) ?? 1;
  const {
    localOptions, localQuote, localQuoteLoading, localQuoteError,
    selfDeliveryQuote, selfDeliveryQuoteLoading, selfDeliveryQuoteError,
    pickupState, buildOrderInstructions, persistOrderLocalMeta,
  } = useLocalCommerceCheckout({
    slug, name, line1, line2, city, region, postalCode, country,
    dropoffPhone, deliveryInstructions, subtotalCents: cart?.subtotal_cents ?? 0,
    itemCount: cartItemCount,
    disabled: isDigitalOnly || !cart?.items?.length,
  });
  const savedCheckoutPromo = useMemo(
    () =>
      loadSavedPromo(slug, cart?.cart_id) ??
      (cart?.promo_code
        ? { code: cart.promo_code, discount_cents: cart.discount_cents ?? 0 }
        : null),
    [slug, cart?.cart_id, cart?.promo_code, cart?.discount_cents],
  );
  const [promoCode, setPromoCode] = useState(savedCheckoutPromo?.code ?? "");
  const [appliedPromo, setAppliedPromo] = useState<StoredPromoCode | null>(
    savedCheckoutPromo,
  );
  const [promoError, setPromoError] = useState<string | null>(null);
  useEffect(() => {
    setAppliedPromo(savedCheckoutPromo);
    setPromoCode(savedCheckoutPromo?.code ?? "");
  }, [savedCheckoutPromo]);
  const [promoBusy, setPromoBusy] = useState(false);
  const [confirmedPi, setConfirmedPi] = useState<{ signature: string; intentId: string } | null>(
    null,
  );
  const submittingRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<CheckoutErrorGuidance | null>(null);
  const { remainingSecs: retryRemainingSecs, startCooldown, resetCooldown } = useRetryCountdown(0);
  const [mobileSummaryOpen, setMobileSummaryOpen] = useState(false);
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);
  const [cardNumber, setCardNumber] = useState("");
  const [cardExpiry, setCardExpiry] = useState("");
  const [cardCvc, setCardCvc] = useState("");
  const [billingSameAsShipping, setBillingSameAsShipping] = useState(true);
  const [billingLine1, setBillingLine1] = useState("");
  const [billingPostal, setBillingPostal] = useState("");
  const [cardError, setCardError] = useState<string | null>(null);
  const [cardErrorField, setCardErrorField] = useState<"number" | "expiry" | "cvc" | null>(null);

  function focusField(id: string) {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.focus({ preventScroll: true });
    }
  }

  const [serverStripeCfg, setServerStripeCfg] = useState<{
    configured: boolean;
    publishable_key?: string | null;
    mode: string;
    connect_account_id?: string | null;
  } | null>(null);
  const [nowPaymentsCfg, setNowPaymentsCfg] = useState<NowPaymentsPublicConfig | null>(null);
  const [paymentRail, setPaymentRail] = useState<"stripe" | "nowpayments">("stripe");

  useEffect(() => {
    if (nowPaymentsCfg?.enabled && serverStripeCfg && !serverStripeCfg.connect_account_id) {
      setPaymentRail("nowpayments");
    }
  }, [nowPaymentsCfg?.enabled, serverStripeCfg]);
  const [stripeInstance, setStripeInstance] = useState<StripeInstance | null>(null);
  const [stripeLoading, setStripeLoading] = useState(false);
  const [stripeLoadError, setStripeLoadError] = useState<string | null>(null);
  const [stripeRetryNonce, setStripeRetryNonce] = useState(0);
  const stripeCardElRef = useRef<StripeCardElement | null>(null);
  const [stripeElComplete, setStripeElComplete] = useState(false);

  const stripeConfig = useMemo(
    () => getStripeConfigStatus(serverStripeCfg),
    [serverStripeCfg],
  );
  const cardBrand = useMemo(() => detectCardBrand(cardNumber), [cardNumber]);

  const handleStripeCardElementReady = useCallback((el: StripeCardElement | null) => {
    stripeCardElRef.current = el;
  }, []);

  const handleStripeElementChange = useCallback(
    (complete: boolean, errorMsg: string | null) => {
      setStripeElComplete(complete);
      setCardError(errorMsg);
      setCardErrorField(errorMsg ? "number" : null);
    },
    [],
  );

  useEffect(() => {
    const controller = new AbortController();
    setStripeLoading(true);
    setStripeLoadError(null);
    void getNowPaymentsPublicConfig(slug, controller.signal)
      .then((npCfg) => {
        if (!controller.signal.aborted) {
          setNowPaymentsCfg(npCfg);
        }
      })
      .catch(() => undefined);
    void getStripePublicConfig(slug, controller.signal)
      .then(async (cfg) => {
        if (controller.signal.aborted) return;
        setServerStripeCfg(cfg);
        // Load Stripe.js only when Stripe is actually configured (skip wasted third-party JS on $0/unconfigured stores).
        if (cfg.configured && cfg.publishable_key) {
          void preloadStripeScript();
          const inst = await loadStripeJs(cfg.publishable_key);
          if (!controller.signal.aborted) {
            setStripeInstance(inst);
            if (!inst) {
              setStripeLoadError(
                "Unable to load Stripe payment form. Check your connection and retry.",
              );
            }
          }
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setServerStripeCfg(null);
          setStripeLoadError("Unable to load Stripe configuration. Please retry.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setStripeLoading(false);
        }
      });
    return () => controller.abort();
  }, [slug, stripeRetryNonce]);

  useEffect(() => {
    const tok = loadStorefrontToken(slug);
    if (!tok) return;
    const controller = new AbortController();
    void getCustomerMe(slug, controller.signal)
      .then((me) => {
        if (controller.signal.aborted) return;
        setSignedInEmail(me.email);
        if (me.email) setEmail(me.email);
        const memberName = me.display_name || me.name || "";
        if (memberName) setName(memberName);
      })
      .catch(() => {
        if (!controller.signal.aborted) setSignedInEmail(null);
      });
    return () => controller.abort();
  }, [slug]);

  useEffect(() => {
    let active = true;
    void getPublicDigitalCatalog(slug)
      .then((res) => {
        if (!active) return;
        const ids = [
          ...(res.assets ?? []).map((a) => a.productId),
          ...(res.microapps ?? []).map((m) => m.productId),
        ].filter(Boolean);
        setDigitalCatalogIds(ids);
      })
      .catch(() => null);
    return () => {
      active = false;
    };
  }, [slug]);

  if (!cart || !Array.isArray(cart.items) || cart.items.length === 0) {
    const recoveryPending = hasPendingCheckoutRecovery(slug);
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          {t("store.checkout.title")}
        </h1>
        <EmptyState
          title={recoveryPending ? t("store.ext.checkout.recoveryTitle") : t("store.checkout.emptyTitle")}
          description={
            recoveryPending
              ? t("store.ext.checkout.recoveryDesc")
              : t("store.checkout.emptyDesc")
          }
          action={
            <Link
              to={recoveryPending ? ROUTES.storeAccount(slug) : ROUTES.storeProducts(slug)}
              className="inline-flex h-10 items-center rounded-lg bg-primary px-5 text-xs font-medium text-primary-foreground hover:opacity-90"
            >
              {recoveryPending ? t("store.ext.checkout.checkOrders") : t("store.cart.browseCatalog")}
            </Link>
          }
        />
      </div>
    );
  }

  const isPickup = !isDigitalOnly && shippingId === "local_pickup";
  const activeLocalFee =
    shippingId === "local_delivery_self"
      ? (selfDeliveryQuote?.eligible ? selfDeliveryQuote.customer_fee_cents : null)
      : (localQuote?.eligible ? localQuote.customer_fee_cents : null);
  const { cents: effectiveShippingCents, label: effectiveShippingLabel } =
    resolveCheckoutShippingSummary(shippingId, isDigitalOnly, activeLocalFee, {
      digital: t("store.ext.checkout.digitalTitle"),
      local_pickup: t("store.ext.checkout.localPickup"),
      local_courier_uber: t("store.ext.checkout.localCourier"),
      local_delivery_self: t("store.ext.checkout.localStoreDelivery"),
      standard: t("store.checkout.shipStandard"),
      express: t("store.checkout.shipExpress"),
      overnight: t("store.checkout.shipOvernight"),
    });
  const subtotalCents = cart.subtotal_cents ?? 0;
  const activePromoCode = appliedPromo?.code ?? cart.promo_code ?? undefined;
  const discountCents = appliedPromo ? appliedPromo.discount_cents : (cart.discount_cents ?? 0);
  const taxableCents = Math.max(0, subtotalCents - discountCents);
  const estimatedTaxCents = Math.round((taxableCents * TAX_BPS) / 10000);
  const estimatedTotalCents = taxableCents + effectiveShippingCents + estimatedTaxCents;
  const isFreeOrder = estimatedTotalCents <= 0;
  const itemCount = cart.items.reduce((s, i) => s + i.quantity, 0);
  const activeDeliveryMethod = isDigitalOnly ? undefined : shippingId;
  const activeQuoteId =
    !isDigitalOnly && shippingId === "local_courier_uber" ? (localQuote?.quote_id ?? undefined) : undefined;
  const checkoutSignature = buildCheckoutSignature({
    cartId: cart.cart_id,
    currency: cart.currency,
    subtotalCents,
    discountCents,
    shippingCents: effectiveShippingCents,
    promoCode: activePromoCode,
    deliveryMethod: activeDeliveryMethod,
    deliveryQuoteId: activeQuoteId,
    guestEmail: email,
    items: cart.items,
  });

  async function handleApplyPromo() {
    if (!promoCode.trim()) return;
    setPromoBusy(true);
    setPromoError(null);
    try {
      const code = promoCode.trim().toUpperCase();
      const check = await validatePromoCode(slug, code, subtotalCents);
      if (!check.valid) {
        const friendly = formatFriendlyPromoError(
          check.message || t("store.ext.cart.promoInvalid"),
          cart?.currency,
        );
        setPromoError(friendly);
        toast({ kind: "error", title: friendly });
        return;
      }
      await revalidateStoreCart(slug, code);
      const nextPromo: StoredPromoCode = {
        code: check.code ?? code,
        discount_cents: check.discount_cents ?? 0,
        kind: check.kind,
        value: check.value,
        min_order_cents: check.min_order_cents,
        max_discount_cents: check.max_discount_cents,
      };
      setAppliedPromo(nextPromo);
      savePromo(slug, nextPromo, cart?.cart_id);
      toast({ kind: "success", title: t("store.ext.cart.promoApplied", { code: nextPromo.code }) });
    } catch (err) {
      const friendly = formatFriendlyPromoError(
        err instanceof Error ? err.message : t("common.errorTitle"),
        cart?.currency,
      );
      setPromoError(friendly);
      toast({
        kind: "error",
        title: t("store.ext.cart.promoInvalid"),
        description: friendly,
      });
    } finally {
      setPromoBusy(false);
    }
  }

  async function handleClearPromo() {
    setPromoBusy(true);
    setPromoError(null);
    try {
      await revalidateStoreCart(slug, "");
      setAppliedPromo(null);
      setPromoCode("");
      clearSavedPromo(slug, cart?.cart_id);
      toast({ kind: "info", title: t("store.ext.cart.promoRemoved") });
    } catch {
      setAppliedPromo(null);
      setPromoCode("");
      clearSavedPromo(slug, cart?.cart_id);
    } finally {
      setPromoBusy(false);
    }
  }

  async function handleCheckout(e: FormEvent) {
    e.preventDefault();
    if (submittingRef.current || submitting || retryRemainingSecs > 0) return;
    submittingRef.current = true;
    try {
      await runCheckoutSubmit();
    } finally {
      submittingRef.current = false;
    }
  }

  async function runCheckoutSubmit() {
    setCheckoutError(null);
    resetCooldown();
    setCardError(null);
    setCardErrorField(null);

    const usingStripeElements = Boolean(
      !isFreeOrder &&
        paymentRail === "stripe" &&
        stripeConfig.isLiveConfigured &&
        stripeInstance &&
        stripeCardElRef.current,
    );

    const validationErr =
      paymentRail === "nowpayments" && !isFreeOrder
        ? null
        : validateCheckoutPaymentFields({
            isFreeOrder, isDigitalOnly, usingStripeElements, stripeLoading, stripeLoadError,
            stripeLiveConfigured: stripeConfig.isLiveConfigured, stripeElComplete,
            cardNumber, cardExpiry, cardCvc, cardBrand, billingSameAsShipping, billingLine1, billingPostal,
            isValidLuhn, isValidExpiry, isValidCvc,
          });
    if (validationErr) {
      if (validationErr.field) setCardErrorField(validationErr.field);
      setCardError(validationErr.message);
      if (validationErr.focusId) focusField(validationErr.focusId);
      return;
    }

    setSubmitting(true);
    try {
      if (isPickup && pickupState.pickupValidationError) {
        setCheckoutError({
          title: "Pickup timing required",
          message: pickupState.pickupValidationError,
          classification: "error",
          retryable: true,
        });
        setSubmitting(false);
        return;
      }
      if (!isDigitalOnly && (shippingId === "local_courier_uber" || shippingId === "local_delivery_self")) {
        if (pickupState.deliveryValidationError) {
          setCheckoutError({
            title: "Delivery handoff consent required",
            message: pickupState.deliveryValidationError,
            classification: "error",
            retryable: true,
          });
          focusField("chk-safe-drop-consent");
          setSubmitting(false);
          return;
        }
        const activeQuote = shippingId === "local_delivery_self" ? selfDeliveryQuote : localQuote;
        if (!dropoffPhone.trim()) {
          setCheckoutError({
            title: "Phone number required",
            message: "Enter a phone number so the local delivery driver can reach you.",
            classification: "error",
            retryable: true,
          });
          focusField("chk-phone");
          setSubmitting(false);
          return;
        }
        if (!activeQuote || !activeQuote.eligible) {
          setCheckoutError({
            title: "Local delivery unavailable",
            message:
              activeQuote?.ineligible_reason ||
              "Confirm an eligible local delivery zone quote or choose another shipping method.",
            classification: "error",
            retryable: true,
          });
          setSubmitting(false);
          return;
        }
      }
      const { combinedLine1, combinedCity, effectivePostal } = resolveCombinedCheckoutAddress({
        isDigitalOnly, isPickup, slug, pickupLabel: localOptions?.pickup_label,
        pickupCity: localOptions?.pickup_city, pickupZip: localOptions?.pickup_zip,
        line1, line2, city, region, postalCode,
      });

      const composedInstructions = buildOrderInstructions(shippingId);
      const shippingAddrPayload = {
        label: name.trim() || (isDigitalOnly ? "Digital Delivery" : "Shipping"),
        line1: combinedLine1,
        line2: line2.trim() || undefined,
        city: combinedCity,
        state: region.trim() || undefined,
        country: country.trim() || "US",
        postal_code: effectivePostal,
        phone: dropoffPhone.trim() || undefined,
        delivery_instructions: composedInstructions || deliveryInstructions.trim() || undefined,
      };
      if (saveAddress && !isDigitalOnly) {
        persistSavedAddress(slug, {
          name: name.trim(), email: email.trim(), line1: line1.trim(), line2: line2.trim(),
          city: city.trim(), region: region.trim(), postalCode: postalCode.trim(), country,
          phone: shippingAddrPayload.phone, deliveryInstructions: deliveryInstructions.trim() || undefined,
        });
      }

      const checkoutIdemKey = getOrCreateCheckoutIdempotencyKey(slug, checkoutSignature);
      if (!isFreeOrder && paymentRail === "nowpayments") {
        const origin = typeof window !== "undefined" ? window.location.origin : "";
        const invoice = await createNowPaymentsInvoice(slug, {
          guest_email: email.trim(),
          promo_code: activePromoCode,
          shipping_cents: effectiveShippingCents,
          tax_bps: TAX_BPS,
          currency: cart?.currency || "usd",
          delivery_method: activeDeliveryMethod,
          delivery_quote_id: activeQuoteId,
          shipping_address: shippingAddrPayload,
          success_url: origin ? `${origin}/store/${encodeURIComponent(slug)}/account` : undefined,
          cancel_url: origin ? `${origin}/store/${encodeURIComponent(slug)}/checkout` : undefined,
          idempotency_key: checkoutIdemKey,
          expected_version: cart?.version,
        });
        clearCheckoutIdempotencyKey(slug, checkoutSignature);
        clearSavedPromo(slug, cart?.cart_id);
        clearStoreCartCache(slug);
        void refreshCart();
        emitCacheInvalidation("storefront", slug);
        window.location.assign(invoice.invoice_url);
        return;
      }
      if (confirmedPi && confirmedPi.signature !== checkoutSignature) {
        throw new Error(
          "Your previous payment authorization no longer matches your updated cart or delivery details. Refresh the page before starting a new charge.",
        );
      }
      let paymentIntentId: string | undefined =
        (confirmedPi?.signature === checkoutSignature ? confirmedPi.intentId : undefined) ??
        loadConfirmedPaymentIntent(slug, checkoutSignature);
      if (!isFreeOrder && !paymentIntentId && usingStripeElements && stripeInstance && stripeCardElRef.current) {
        const intent = await createStripePaymentIntent(slug, {
          guest_email: email.trim(),
          promo_code: activePromoCode,
          shipping_cents: effectiveShippingCents,
          tax_bps: TAX_BPS,
          currency: cart?.currency || "usd",
          delivery_method: activeDeliveryMethod,
          delivery_quote_id: activeQuoteId,
          shipping_address: shippingAddrPayload,
          idempotency_key: `${checkoutIdemKey}:pi`,
          expected_version: cart?.version,
        });
        const confirmed = await stripeInstance.confirmCardPayment(intent.client_secret, {
          payment_method: {
            card: stripeCardElRef.current,
            billing_details: {
              name: name.trim() || undefined,
              email: email.trim() || undefined,
              address: {
                line1: billingSameAsShipping || isDigitalOnly ? combinedLine1 : billingLine1.trim(),
                postal_code:
                  billingSameAsShipping || isDigitalOnly ? effectivePostal : billingPostal.trim(),
                country: country.trim(),
              },
            },
          },
        });
        if (confirmed.error) {
          throw new Error(confirmed.error.message || "Stripe card authorization failed.");
        }
        const piStatus = confirmed.paymentIntent?.status;
        if (piStatus !== "succeeded" && piStatus !== "requires_capture") {
          throw new Error(
            piStatus
              ? `Payment requires additional confirmation (${piStatus}). Retry or use another card.`
              : "Payment confirmation did not complete; retry before placing order.",
          );
        }
        paymentIntentId = confirmed.paymentIntent?.id || intent.payment_intent_id;
        if (paymentIntentId) {
          setConfirmedPi({ signature: checkoutSignature, intentId: paymentIntentId });
          saveConfirmedPaymentIntent(slug, checkoutSignature, paymentIntentId);
        }
      }

      const res = await checkoutStoreCart(slug, {
        guest_email: email.trim(),
        shipping_address: shippingAddrPayload,
        shipping_cents: effectiveShippingCents,
        delivery_method: activeDeliveryMethod,
        delivery_quote_id: activeQuoteId,
        tax_bps: TAX_BPS,
        promo_code: activePromoCode,
        payment_method: isFreeOrder
          ? "free_order"
          : usingStripeElements
            ? "stripe_elements"
            : "stripe_card",
        payment_intent_id: paymentIntentId,
        idempotency_key: checkoutIdemKey,
        expected_version: cart?.version,
      });
      setConfirmedPi(null);
      clearCheckoutIdempotencyKey(slug, checkoutSignature);
      clearSavedPromo(slug, cart?.cart_id);
      clearStoreCartCache(slug);
      if (!isDigitalOnly) persistOrderLocalMeta(res.order_id, shippingId);
      emitCacheInvalidation("digital", slug);
      emitCacheInvalidation("ebooks", slug);
      emitCacheInvalidation("media", slug);
      emitCacheInvalidation("creator", slug);
      void refreshCart();
      const isSettled = res.payment_status === "captured" || (isFreeOrder && res.total_cents === 0);
      toast({
        kind: isSettled ? "success" : "info",
        title: isSettled ? t("store.ext.checkout.orderConfirmed") : t("store.ext.checkout.paymentPending"),
        description: isSettled ? res.order_id : `${res.order_id} (${res.payment_status ?? "pending"})`,
      });
      const tokQuery = res.tracking_token ? `?order_token=${encodeURIComponent(res.tracking_token)}` : "";
      navigate(`${ROUTES.storeOrderConfirmation(slug, res.order_id)}${tokQuery}`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        clearStoreCartCache(slug);
        void refreshCart();
      }
      const guidance = formatCheckoutErrorGuidance(err);
      setCheckoutError(guidance);
      if (guidance.retryAfterSecs) startCooldown(guidance.retryAfterSecs);
      toast({ kind: "error", title: guidance.title, description: guidance.message });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Stepper & Back to Cart */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
        <Link
          to={fromBio ? ROUTES.storeBio(slug) : ROUTES.storeCart(slug)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
          {fromBio ? t("store.ext.bio.backToBio") : t("store.checkout.backToCart")}
        </Link>

        <nav aria-label={t("store.checkout.stepsAria")} className="flex flex-wrap items-center gap-x-2 gap-y-2 text-xs">
          <Link
            to={ROUTES.storeCart(slug)}
            className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 font-medium text-foreground hover:bg-muted/80"
          >
            <Check className="h-3 w-3 text-success" aria-hidden="true" />
            {t("store.checkout.stepCart")}
          </Link>
          <span className="text-muted-foreground" aria-hidden="true">→</span>
          <span aria-current="step" className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3 py-1 font-semibold text-primary-foreground">
            {t("store.checkout.stepCheckout")}
          </span>
          <span className="text-muted-foreground" aria-hidden="true">→</span>
          <span className="rounded-full bg-muted px-3 py-1 font-medium text-muted-foreground">{t("store.checkout.stepConfirm")}</span>
        </nav>
      </div>

      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">{t("store.checkout.title")}</h1>
        <p className="mt-1 text-xs text-muted-foreground">{t("store.checkout.subtitle")}</p>
      </div>

      <div className="lg:hidden">
        <button
          type="button"
          aria-expanded={mobileSummaryOpen}
          aria-controls="mobile-order-summary-panel"
          onClick={() => setMobileSummaryOpen((v) => !v)}
          className="flex min-h-[48px] w-full items-center justify-between rounded-xl border border-border bg-card px-4 py-3 text-sm font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="inline-flex items-center gap-2 text-primary">
            {mobileSummaryOpen
              ? t("store.checkout.hideSummary")
              : t("store.checkout.showSummary", { total: formatMoney(estimatedTotalCents, cart.currency) })}
            {mobileSummaryOpen ? <ChevronUp className="h-4 w-4" aria-hidden="true" /> : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
          </span>
          <span className="font-bold text-foreground">{formatMoney(estimatedTotalCents, cart.currency)}</span>
        </button>
        {mobileSummaryOpen && (
          <div id="mobile-order-summary-panel" className="mt-2">
            <CheckoutMobileSummary
              cart={cart}
              open={mobileSummaryOpen}
              onToggle={() => setMobileSummaryOpen((v) => !v)}
              subtotalCents={subtotalCents}
              discountCents={discountCents}
              effectiveShippingLabel={effectiveShippingLabel}
              effectiveShippingCents={effectiveShippingCents}
              estimatedTaxCents={estimatedTaxCents}
              estimatedTotalCents={estimatedTotalCents}
            />
          </div>
        )}
      </div>

      <form
        onSubmit={handleCheckout}
        aria-busy={submitting}
        className="grid gap-8 lg:grid-cols-12 lg:items-start"
      >
        <div className="space-y-6 lg:col-span-7">
          <CheckoutContactCard
            slug={slug}
            signedInEmail={signedInEmail}
            name={name}
            email={email}
            inputClassName="text-base sm:text-sm"
            onChangeName={setName}
            onChangeEmail={setEmail}
          />

          {isDigitalOnly ? (
            <Card>
              <CardHeader
                title={t("store.ext.checkout.digitalTitle")}
                description={t("store.ext.checkout.digitalDesc")}
                actions={<Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />}
              />
              <CardBody className="text-xs text-muted-foreground">
                {t("store.ext.checkout.digitalNote")}
              </CardBody>
            </Card>
          ) : (
            <CheckoutShippingCard
              line1={line1} line2={line2} city={city} region={region} postalCode={postalCode} country={country}
              dropoffPhone={dropoffPhone} deliveryInstructions={deliveryInstructions} saveAddress={saveAddress}
              shippingId={shippingId} currency={cart.currency} subtotalCents={subtotalCents}
              localOptions={localOptions} localQuote={localQuote} localQuoteLoading={localQuoteLoading}
              localQuoteError={localQuoteError} selfDeliveryQuote={selfDeliveryQuote}
              selfDeliveryQuoteLoading={selfDeliveryQuoteLoading} selfDeliveryQuoteError={selfDeliveryQuoteError}
              pickupState={pickupState}
              onChangeLine1={setLine1} onChangeLine2={setLine2} onChangeCity={setCity} onChangeRegion={setRegion}
              onChangePostalCode={setPostalCode} onChangeCountry={setCountry} onChangeDropoffPhone={setDropoffPhone}
              onChangeDeliveryInstructions={setDeliveryInstructions} onChangeSaveAddress={setSaveAddress}
              onChangeShippingId={setShippingId}
            />
          )}

          <CheckoutPaymentSection
            isFreeOrder={isFreeOrder} nowPaymentsCfg={nowPaymentsCfg} paymentRail={paymentRail} onChangePaymentRail={setPaymentRail}
            stripeConfig={stripeConfig} stripeInstance={stripeInstance} stripeLoading={stripeLoading} stripeLoadError={stripeLoadError}
            onRetryStripeLoad={() => setStripeRetryNonce((n) => n + 1)}
            onStripeCardElementReady={handleStripeCardElementReady} onStripeElementChange={handleStripeElementChange}
            cardBrand={cardBrand} cardNumber={cardNumber} cardExpiry={cardExpiry} cardCvc={cardCvc}
            billingSameAsShipping={billingSameAsShipping} billingLine1={billingLine1} billingPostal={billingPostal}
            cardError={cardError} cardErrorField={cardErrorField}
            onChangeCardNumber={(v) => { setCardNumber(v); setCardError(null); setCardErrorField(null); }}
            onChangeCardExpiry={(v) => { setCardExpiry(v); setCardError(null); setCardErrorField(null); }}
            onChangeCardCvc={(v) => { setCardCvc(v); setCardError(null); setCardErrorField(null); }}
            onChangeBillingSame={setBillingSameAsShipping}
            onChangeBillingLine1={(v) => { setCardError(null); setBillingLine1(v); }}
            onChangeBillingPostal={(v) => { setCardError(null); setBillingPostal(v); }}
          />
        </div>

        <CheckoutSummaryCard
          slug={slug}
          cart={activePromoCode ? { ...cart, promo_code: activePromoCode, discount_cents: discountCents } : cart}
          itemCount={itemCount} catalogById={catalogById} promoCode={promoCode} onChangePromoCode={setPromoCode}
          appliedPromo={appliedPromo} promoError={promoError} onClearPromoError={() => setPromoError(null)}
          promoBusy={promoBusy} onApplyPromo={handleApplyPromo} onClearPromo={handleClearPromo}
          shippingLabel={effectiveShippingLabel} shippingCents={effectiveShippingCents}
          pickupSummaryNote={
            isPickup
              ? `${pickupState.timingMode === "scheduled" && pickupState.selectedSlot
                  ? `${formatScheduledDateTag(pickupState.scheduledDateKey)} ${pickupState.selectedSlot.label}–${pickupState.selectedSlot.endLabel}`
                  : pickupState.asapEta.label} · ${formatHandoffPreferenceLabel(pickupState.pickupHandoffPref)}`
              : null
          }
          subtotalCents={subtotalCents} discountCents={discountCents}
          estimatedTaxCents={estimatedTaxCents} estimatedTotalCents={estimatedTotalCents}
          checkoutError={checkoutError} retryRemainingSecs={retryRemainingSecs} submitting={submitting}
        />
      </form>
    </div>
  );
}
