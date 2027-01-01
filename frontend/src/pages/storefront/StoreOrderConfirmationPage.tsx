// [LAYER: UI]
import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Bike,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Cpu,
  Download,
  ExternalLink,
  Film,
  KeyRound,
  Music,
  RotateCcw,
  ShoppingBag,
  Truck,
} from "lucide-react";
import { getPublicLocalCommerceOptions, type PublicLocalCommerceOptions } from "@/api/local-commerce";
import { LocalPickupHandoffCard } from "@/components/storefront/LocalPickupHandoffCard";
import { TouchlessContractSummary } from "@/components/storefront/TouchlessContractSummary";
import { loadOrderPickupMetadata, resolveEffectivePickupConfig } from "@/lib/storefront-pickup-helpers";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  buildCdnAssetUrl,
  getPublicDigitalCatalog,
  type DigitalAssetRecord,
  type DigitalEntitlementRecord,
  type MicroAppBundleRecord,
} from "@/api/digital";
import { getPublicEbookCatalog, type EbookRecord } from "@/api/ebooks";
import { buildMediaDownloadUrl, getPublicMediaCatalog, type MediaRecord } from "@/api/media";
import { getPublicOrderStatus, reorderIntoCart } from "@/api/storefront";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ErrorState, LoadingState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useStorefront } from "@/layouts/StorefrontLayout";
import { getDeviceProfile } from "@/lib/device-profile";
import { ROUTES } from "@/lib/routes";
import type { PublicOrderStatusRecord } from "@/types/galx";

export function StoreOrderConfirmationPage() {
  const { orderId = "" } = useParams<{ orderId: string }>();
  const [searchParams] = useSearchParams();
  const token = searchParams.get("order_token") ?? searchParams.get("token") ?? undefined;
  const { slug, branding, setCartDirect, ebookCatalog, mediaCatalog } = useStorefront();
  const orderCurrency = branding.currency || "USD";
  const catalogsRef = useRef({ ebookCatalog, mediaCatalog });
  catalogsRef.current = { ebookCatalog, mediaCatalog };
  const { toast } = useToast();
  const { t, formatMoney, formatDate } = useI18n();
  const navigate = useNavigate();

  const [order, setOrder] = useState<PublicOrderStatusRecord | null>(null);
  const [localOptions, setLocalOptions] = useState<PublicLocalCommerceOptions | null>(null);
  const [digitalAssets, setDigitalAssets] = useState<DigitalAssetRecord[]>([]);
  const [digitalMicroapps, setDigitalMicroapps] = useState<MicroAppBundleRecord[]>([]);
  const [digitalEntitlements, setDigitalEntitlements] = useState<DigitalEntitlementRecord[]>([]);
  const [ebooks, setEbooks] = useState<EbookRecord[]>([]);
  const [mediaItems, setMediaItems] = useState<MediaRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);
  const [refreshingStatus, setRefreshingStatus] = useState(false);

  const pollStatus = async (refreshEnt: boolean) => {
    const res = await getPublicOrderStatus(slug, orderId, token);
    setOrder(res);
    if (refreshEnt && (res.payment_status || "").toLowerCase() === "captured") {
      const digital = await getPublicDigitalCatalog(slug).catch(() => null);
      if (digital) {
        setDigitalAssets(digital.assets);
        setDigitalMicroapps(digital.microapps);
        setDigitalEntitlements(digital.entitlements);
      }
    }
    return res;
  };

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const { ebookCatalog: cachedEbooks, mediaCatalog: cachedMedia } = catalogsRef.current;
        const [res, digital, eb, loadedMediaCatalog] = await Promise.all([
          getPublicOrderStatus(slug, orderId, token),
          getPublicDigitalCatalog(slug).catch(() => null),
          cachedEbooks ? Promise.resolve(cachedEbooks) : getPublicEbookCatalog(slug).catch(() => null),
          cachedMedia ? Promise.resolve(cachedMedia) : getPublicMediaCatalog(slug).catch(() => null),
        ]);
        if (active) {
          setOrder(res);
          if (
            res.delivery_method === "local_pickup" ||
            res.delivery_method === "local_courier_uber" ||
            res.delivery_method === "local_delivery_self"
          ) {
            void getPublicLocalCommerceOptions(slug)
              .then((opts) => {
                if (active) setLocalOptions(opts);
              })
              .catch(() => null);
          }
          if (digital) {
            setDigitalAssets(digital.assets);
            setDigitalMicroapps(digital.microapps);
            setDigitalEntitlements(digital.entitlements);
          }
          if (eb?.enabled) {
            setEbooks(eb.ebooks ?? []);
          }
          if (loadedMediaCatalog?.enabled) {
            setMediaItems(loadedMediaCatalog.media ?? []);
          }
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Order not found");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [slug, orderId, token]);

  const pollStatusRef = useRef(pollStatus);
  pollStatusRef.current = pollStatus;
  const payStatus = (order?.payment_status || "").toLowerCase();
  const ordStatus = (order?.status || "").toLowerCase();
  const isSettled =
    payStatus === "captured" || ((order?.total_cents ?? 0) === 0 && ordStatus === "confirmed");
  const isFailed =
    ordStatus === "cancelled" ||
    ordStatus === "refunded" ||
    payStatus === "failed" ||
    payStatus === "voided";
  const isPendingVerification = Boolean(order) && !isSettled && !isFailed;

  useEffect(() => {
    if (!isPendingVerification || loading || !order) return;
    let active = true;
    let inFlight = false;
    let attempts = 0;
    const pollIntervalMs = Math.round(3000 * getDeviceProfile().limits.pollMultiplier);
    const timer = window.setInterval(() => {
      if (!active || inFlight || (typeof document !== "undefined" && document.hidden)) {
        return;
      }
      attempts += 1;
      if (attempts > 20) {
        window.clearInterval(timer);
        return;
      }
      inFlight = true;
      void pollStatusRef
        .current(true)
        .catch(() => null)
        .finally(() => {
          inFlight = false;
        });
    }, pollIntervalMs);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [isPendingVerification, loading, order?.order_id]);

  async function handleReorder() {
    setReordering(true);
    try {
      const nextCart = await reorderIntoCart(
        slug,
        orderId,
        token ? { order_token: token } : undefined,
      );
      setCartDirect(nextCart);
      toast({ kind: "success", title: t("store.ext.cart.addedToCart") });
      navigate(ROUTES.storeCart(slug));
    } catch (err) {
      toast({
        kind: "error",
        title: t("common.errorTitle"),
        description: err instanceof Error ? err.message : t("common.errorTitle"),
      });
    } finally {
      setReordering(false);
    }
  }

  if (loading) return <LoadingState label={t("store.order.loading")} />;
  if (error || !order) return <ErrorState message={error || t("store.order.notFound")} />;

  const step3Label = isSettled
    ? t("store.checkout.stepConfirm")
    : isFailed
      ? t("store.ext.order.stepFailed")
      : t("store.ext.checkout.paymentPending");
  const headerHeading = isSettled
    ? t("store.order.title", { orderId: order.order_id })
    : isFailed
      ? t("store.ext.order.failedHeading", { orderId: order.order_id })
      : t("store.ext.order.pendingHeading", { orderId: order.order_id });

  const trackOrderHref = `${ROUTES.storeTrack(slug)}?order_id=${encodeURIComponent(order.order_id)}${token ? `&order_token=${encodeURIComponent(token)}` : ""}`;

  return (
    <div className="mx-auto max-w-3xl space-y-5 sm:space-y-6">
      <div className="flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <Link
          to={ROUTES.storeProducts(slug)}
          className="inline-flex min-h-11 items-center gap-1.5 self-start rounded-lg px-2 text-sm font-medium text-primary hover:bg-muted/50 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-xs"
        >
          <ShoppingBag className="h-4 w-4" aria-hidden="true" />
          {t("store.cart.continueShopping")}
        </Link>
        <nav aria-label={t("store.checkout.stepsAria")} className="flex items-center gap-1.5 overflow-x-auto pb-0.5 text-xs">
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-3 py-1.5 font-medium text-foreground">
            <Check className="h-3 w-3 text-success" aria-hidden="true" />
            {t("store.checkout.stepCart")}
          </span>
          <span className="shrink-0 text-muted-foreground" aria-hidden="true">→</span>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-3 py-1.5 font-medium text-foreground">
            <Check className="h-3 w-3 text-success" aria-hidden="true" />
            {t("store.checkout.stepCheckout")}
          </span>
          <span className="shrink-0 text-muted-foreground" aria-hidden="true">→</span>
          <span
            aria-current="step"
            className={
              isSettled
                ? "inline-flex shrink-0 items-center gap-1 rounded-full bg-primary px-3 py-1.5 font-semibold text-primary-foreground"
                : isFailed
                  ? "inline-flex shrink-0 items-center gap-1 rounded-full bg-destructive/15 px-3 py-1.5 font-semibold text-destructive"
                  : "inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-500/15 px-3 py-1.5 font-semibold text-amber-700 dark:text-amber-300"
            }
          >
            {isSettled ? (
              <Check className="h-3 w-3" aria-hidden="true" />
            ) : isFailed ? (
              <AlertCircle className="h-3 w-3" aria-hidden="true" />
            ) : (
              <Clock className="h-3 w-3" aria-hidden="true" />
            )}
            {step3Label}
          </span>
        </nav>
      </div>

      {isPendingVerification && (
        <div
          role="status"
          className="flex flex-col gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200 sm:flex-row sm:items-center sm:justify-between"
        >
          <span>{t("store.ext.order.pendingBanner")}</span>
          <button
            type="button"
            disabled={refreshingStatus}
            onClick={() => {
              setRefreshingStatus(true);
              void pollStatus(true).finally(() => setRefreshingStatus(false));
            }}
            className="inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-amber-500/40 bg-background/70 px-3.5 text-xs font-semibold hover:bg-background disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {refreshingStatus ? t("common.loading") : t("report.refreshStatus")}
          </button>
        </div>
      )}
      {isFailed && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs text-destructive"
        >
          {t("store.ext.order.failedBanner")}
        </div>
      )}

      <div className="space-y-4 rounded-xl border border-border bg-card p-4 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            {isSettled ? (
              <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-success" aria-hidden="true" />
            ) : isFailed ? (
              <AlertCircle className="mt-0.5 h-6 w-6 shrink-0 text-destructive" aria-hidden="true" />
            ) : (
              <Clock className="mt-0.5 h-6 w-6 shrink-0 text-amber-500" aria-hidden="true" />
            )}
            <div className="min-w-0">
              <h1 className="break-words text-lg font-bold tracking-tight sm:text-xl">
                {headerHeading}
              </h1>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {t("store.order.placed", { date: formatDate(order.created_at) })}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={statusTone(order.status)}>{formatStatusLabel(order.status)}</Badge>
            <Badge tone={statusTone(order.payment_status)}>
              {formatStatusLabel(order.payment_status)}
            </Badge>
          </div>
        </div>

        <div className="flex flex-col gap-2.5 border-t border-border/70 pt-4 sm:flex-row sm:flex-wrap sm:items-center">
          <Link
            to={trackOrderHref}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-xs transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto"
          >
            <Truck className="h-4 w-4" aria-hidden="true" />
            {t("store.kb.orderLookupBtn")}
          </Link>
          <Link
            to={ROUTES.storeProducts(slug)}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border border-border bg-background px-4 text-sm font-semibold text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto"
          >
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            {t("store.cart.continueShopping")}
          </Link>
          {order.can_reorder && (
            <Button
              size="md"
              variant="outline"
              loading={reordering}
              onClick={() => void handleReorder()}
              className="min-h-11 w-full sm:w-auto"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              {t("store.order.reorder")}
            </Button>
          )}
        </div>
      </div>

      {order.delivery_method === "local_pickup" && (
        <LocalPickupHandoffCard
          slug={slug}
          order={order}
          localOptions={localOptions}
          showStepper
          trackOrderHref={trackOrderHref}
        />
      )}

      {(order.delivery_method === "local_courier_uber" ||
        order.delivery_method === "local_delivery_self") && (
          <Card>
            <CardHeader
              title={
                order.delivery_method === "local_delivery_self"
                  ? t("store.ext.checkout.localStoreDelivery")
                  : t("store.ext.checkout.localCourier")
              }
              description={t("store.ext.order.localDeliveryDesc")}
              actions={
                order.delivery_method === "local_delivery_self" ? (
                  <Truck className="h-4 w-4 text-primary" aria-hidden="true" />
                ) : (
                  <Bike className="h-4 w-4 text-primary" aria-hidden="true" />
                )
              }
            />
            <CardBody className="space-y-3 text-xs">
              {order.delivery_method === "local_delivery_self" && localOptions && (
                <div className="space-y-1 text-foreground">
                  <div className="font-medium">
                    {localOptions.self_delivery_window_note ||
                      t("store.ext.checkout.etaMinutes", { minutes: localOptions.self_delivery_eta_minutes ?? 120 })}
                  </div>
                  {localOptions.store_hours_note && (
                    <div className="text-muted-foreground">{localOptions.store_hours_note}</div>
                  )}
                </div>
              )}
              <TouchlessContractSummary
                slug={slug}
                orderId={order.order_id}
                orderMeta={loadOrderPickupMetadata(slug, order.order_id)}
                pickupConfig={resolveEffectivePickupConfig(slug, localOptions)}
                fallbackShipmentPin={order.shipments?.find((s) => s.verification_pin)?.verification_pin}
              />
              {order.shipments?.find((s) => s.verification_pin)?.verification_pin && (
                <div className="inline-flex items-center gap-1.5 rounded-md border border-primary/30 bg-primary/5 px-2.5 py-1 font-mono font-bold text-primary">
                  <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("store.ext.order.deliveryPin", { pin: order.shipments.find((s) => s.verification_pin)?.verification_pin ?? "" })}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Link
                  to={trackOrderHref}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("store.kb.orderLookupBtn")}
                </Link>
              </div>
            </CardBody>
          </Card>
        )}

      {order.steps.length > 0 && (
        <Card>
          <CardHeader title={t("store.order.progress")} />
          <CardBody className="space-y-3">
            {order.steps.map((step) => {
              const isDone = step.state === "completed";
              return (
                <div key={step.key} className="flex items-start justify-between gap-3 text-sm">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                        isDone
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-muted text-muted-foreground"
                      }`}
                    >
                      {isDone ? <Check className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
                    </span>
                    <div className="min-w-0">
                      <div className="font-medium text-foreground">{step.label}</div>
                      {step.detail && (
                        <div className="text-xs text-muted-foreground">{step.detail}</div>
                      )}
                    </div>
                  </div>
                  <Badge
                    className="shrink-0"
                    tone={statusTone(step.state === "completed" ? "active" : step.state)}
                  >
                    {formatStatusLabel(step.state)}
                  </Badge>
                </div>
              );
            })}
          </CardBody>
        </Card>
      )}

      <Card>
        <CardHeader title={t("store.order.itemsTotals")} description={t("store.cart.itemCount", { count: order.items.length })} />
        <CardBody className="space-y-3 text-sm">
          {order.items.map((item, idx) => (
            <div key={`${item.product_id}-${item.sku || idx}`} className="flex items-start justify-between gap-3">
              <span className="min-w-0 break-words">
                {item.title} × {item.quantity}
              </span>
              <span className="shrink-0 font-mono tabular-nums">
                {formatMoney(item.line_total_cents, orderCurrency)}
              </span>
            </div>
          ))}
          <div className="flex justify-between border-t border-border pt-3 text-base font-semibold">
            <span>{t("store.order.total")}</span>
            <span className="font-mono tabular-nums">{formatMoney(order.total_cents, orderCurrency)}</span>
          </div>
        </CardBody>
      </Card>

      {(() => {
        const orderProductIds = new Set(order.items.map((i) => i.product_id));
        const unlockedAssets = digitalAssets
          .filter((a) => orderProductIds.has(a.productId))
          .map((a) => ({
            asset: a,
            ent: digitalEntitlements.find((e) => e.productId === a.productId),
          }))
          .filter((x) => Boolean(x.ent));
        const unlockedApps = digitalMicroapps.filter(
          (m) =>
            orderProductIds.has(m.productId) &&
            digitalEntitlements.some((e) => e.productId === m.productId),
        );
        const unlockedEbooks = ebooks.filter(
          (b) =>
            Boolean(b.productId && orderProductIds.has(b.productId)) &&
            digitalEntitlements.some((e) => e.productId === b.productId),
        );
        const unlockedMedia = mediaItems
          .map((item) => ({
            item,
            ent: item.productId
              ? digitalEntitlements.find((e) => e.productId === item.productId)
              : undefined,
          }))
          .filter(
            (x) =>
              Boolean(x.item.productId && orderProductIds.has(x.item.productId)) &&
              Boolean(x.ent),
          );
        if (
          unlockedAssets.length === 0 &&
          unlockedApps.length === 0 &&
          unlockedEbooks.length === 0 &&
          unlockedMedia.length === 0
        )
          return null;
        return (
          <Card>
            <CardHeader
              title={t("store.ext.order.digitalUnlockedTitle")}
              description={t("store.apps.subtitle")}
            />
            <CardBody className="space-y-3 text-sm">
              {unlockedAssets.map(({ asset, ent }) => (
                <div
                  key={asset.assetId}
                  className="flex flex-col gap-2.5 rounded-lg border border-border px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="min-w-0 break-all font-medium">{asset.filename}</span>
                  <a
                    href={buildCdnAssetUrl(slug, asset.productId, asset.assetId, ent?.downloadToken)}
                    className="inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:opacity-90 sm:w-auto"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    {t("common.download")}
                  </a>
                </div>
              ))}
              {unlockedEbooks.map((book) => (
                <div
                  key={book.ebookId}
                  className="flex flex-col gap-2.5 rounded-lg border border-border px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="inline-flex min-w-0 items-center gap-1.5 font-medium">
                    <BookOpen className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    <span className="break-words">{book.title} ({book.format.toUpperCase()})</span>
                  </span>
                  <Link
                    to={ROUTES.storeEbooks(slug)}
                    className="inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:opacity-90 sm:w-auto"
                  >
                    {t("store.ebooks.readNow")}
                  </Link>
                </div>
              ))}
              {unlockedMedia.map(({ item, ent }) => (
                <div
                  key={item.mediaId}
                  className="flex flex-col gap-2.5 rounded-lg border border-border px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="inline-flex min-w-0 items-center gap-1.5 font-medium">
                    {item.kind === "video" ? (
                      <Film className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    ) : (
                      <Music className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    )}
                    <span className="break-words">{item.title} ({item.kind.toUpperCase()})</span>
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={ROUTES.storeMedia(slug)}
                      className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:opacity-90 sm:flex-initial"
                    >
                      {t("store.media.play")}
                    </Link>
                    {item.allowDownload && (
                      <a
                        href={buildMediaDownloadUrl(slug, item.mediaId, ent?.downloadToken)}
                        className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3.5 text-xs font-semibold hover:bg-muted sm:flex-initial"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        {t("common.download")}
                      </a>
                    )}
                  </div>
                </div>
              ))}
              {unlockedApps.map((app) => (
                <div
                  key={app.appId}
                  className="flex flex-col gap-2.5 rounded-lg border border-border px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="inline-flex min-w-0 items-center gap-1.5 font-medium">
                    <Cpu className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    <span className="break-all">{app.repoFullName} ({app.runtimeEnv})</span>
                  </span>
                  <Link
                    to={ROUTES.storeApps(slug)}
                    className="inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3.5 text-xs font-semibold hover:bg-muted sm:w-auto"
                  >
                    {t("store.apps.launchApp")}
                  </Link>
                </div>
              ))}
            </CardBody>
          </Card>
        );
      })()}
    </div>
  );
}
