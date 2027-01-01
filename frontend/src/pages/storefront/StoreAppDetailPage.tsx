// [LAYER: UI]
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  FileArchive,
  Flag,
  Lock,
  MessageSquare,
  Play,
  ShieldCheck,
  ShoppingBag,
  Unlock,
  X,
} from "lucide-react";
import {
  buildCdnAssetUrl,
  executeMicroAppSandbox,
  getPublicDigitalCatalog,
  purchaseDigitalProduct,
  type ClientSandboxBundleResponse,
  type DigitalAssetRecord,
  type DigitalEntitlementRecord,
  type MicroAppBundleRecord,
  type SandboxExecutionResult,
} from "@/api/digital";
import { getMicroAppClientBundleStream } from "@/api/digital-stream";
import { ApiError } from "@/api/http";
import { addToStoreCart } from "@/api/storefront";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CommandTriggerButton } from "@/components/ui/CommandTriggerButton";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useStorefront } from "@/layouts/StorefrontLayout";
import { resolveCdnImageUrl } from "@/lib/cdn";
import { ROUTES } from "@/lib/routes";
import { usePageSeo } from "@/lib/seo";
import {
  formatAgeRatingLabel,
  formatDataCollectionLabel,
} from "@/lib/microapp-metadata";
import { buildAppCatalogEntries } from "./storeAppCatalog";

const ClientMicroAppSandbox = lazy(() =>
  import("@/components/ClientMicroAppSandbox").then((m) => ({
    default: m.ClientMicroAppSandbox,
  })),
);

export function StoreAppDetailPage() {
  const { appId = "" } = useParams<{ appId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { slug, store, branding, catalog, setCartDirect, openReportModal } = useStorefront();
  const storeName = branding.storeName || slug;
  const currency = (branding.currency || "USD").toUpperCase();

  const { toast } = useToast();
  const { t, formatMoney, formatNumber } = useI18n();
  const navigate = useNavigate();

  const [assets, setAssets] = useState<DigitalAssetRecord[]>([]);
  const [microapps, setMicroapps] = useState<MicroAppBundleRecord[]>([]);
  const [entitlements, setEntitlements] = useState<DigitalEntitlementRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<"acquire" | "launch" | null>(null);
  const [copiedSha, setCopiedSha] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);
  const [clientBundle, setClientBundle] = useState<ClientSandboxBundleResponse | null>(null);
  const [execResult, setExecResult] = useState<SandboxExecutionResult | null>(null);
  const [launchStageText, setLaunchStageText] = useState<string | null>(null);
  const autoLaunchedRef = useRef(false);

  const fetchCatalog = useCallback(
    async (signal?: AbortSignal) => {
      if (!slug) return;
      setLoading(true);
      setLoadError(null);
      try {
        const res = await getPublicDigitalCatalog(slug, signal);
        if (signal?.aborted) return;
        setAssets(res.assets ?? []);
        setMicroapps(res.microapps ?? []);
        setEntitlements(res.entitlements ?? []);
      } catch (err) {
        if (signal?.aborted || (err instanceof DOMException && err.name === "AbortError")) return;
        setLoadError(err instanceof Error ? err.message : t("common.errorTitle"));
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [slug, t],
  );

  useEffect(() => {
    setClientBundle(null);
    setExecResult(null);
    autoLaunchedRef.current = false;
    const controller = new AbortController();
    void fetchCatalog(controller.signal);
    return () => controller.abort();
  }, [fetchCatalog, appId]);

  const entries = useMemo(
    () =>
      buildAppCatalogEntries({
        slug,
        microapps,
        assets,
        catalog,
        storeName,
        labels: {
          digitalDownload: t("store.ext.apps.digitalDownloads"),
          isolatedSandbox: t("store.ext.apps.isolatedSandbox"),
          publishedBy: (name) => t("store.ext.apps.byAuthor", { author: name }),
        },
      }),
    [slug, microapps, assets, catalog, storeName, t],
  );

  const entry = useMemo(
    () =>
      entries.find((e) => e.id === appId || e.productId === appId) ?? null,
    [entries, appId],
  );

  const relatedEntries = useMemo(
    () => entries.filter((e) => e.id !== entry?.id).slice(0, 6),
    [entries, entry?.id],
  );

  const entitlementByProductId = useMemo(
    () => new Map(entitlements.map((e) => [e.productId, e])),
    [entitlements],
  );
  const entitlement = entry ? entitlementByProductId.get(entry.productId) : undefined;

  usePageSeo({
    title: entry
      ? `${entry.title} — ${t("store.apps.title", { storeName })} | GALX`
      : `${t("store.apps.title", { storeName })} | GALX`,
    description: entry?.description ?? t("store.apps.subtitle"),
  });

  const handleLaunch = useCallback(
    async (app: MicroAppBundleRecord, token: string) => {
      if (busyAction) return;
      setBusyAction("launch");
      try {
        if (
          app.runtimeEnv === "static_html" ||
          app.runtimeEnv === "react_spa" ||
          app.runtimeEnv === "c_raylib_make" ||
          app.runtimeEnv === "webgpu_webgl"
        ) {
          const bundle = await getMicroAppClientBundleStream(slug, app.appId, {
            downloadToken: token,
            onStage: (st) => setLaunchStageText(st.detail || st.stage),
          });
          setClientBundle(bundle);
          setExecResult(null);
        } else {
          const res = await executeMicroAppSandbox(
            slug,
            app.appId,
            { inputJson: { store: slug } },
            token,
          );
          setExecResult(res);
          setClientBundle(null);
        }
      } catch (err) {
        toast({
          kind: "error",
          title: t("common.errorTitle"),
          description: err instanceof Error ? err.message : undefined,
        });
      } finally {
        setBusyAction(null);
        setLaunchStageText(null);
      }
    },
    [busyAction, slug, toast, t],
  );

  useEffect(() => {
    if (
      !autoLaunchedRef.current &&
      searchParams.get("launch") === "1" &&
      entry?.kind === "microapp" &&
      entitlement
    ) {
      autoLaunchedRef.current = true;
      const next = new URLSearchParams(searchParams);
      next.delete("launch");
      setSearchParams(next, { replace: true });
      void handleLaunch(entry.app, entitlement.downloadToken);
    }
  }, [searchParams, setSearchParams, entry, entitlement, handleLaunch]);

  async function handleAcquire(productId: string, priceCents?: number) {
    if (busyAction) return;
    setBusyAction("acquire");
    try {
      if (priceCents && priceCents > 0) {
        const nextCart = await addToStoreCart(slug, { product_id: productId, quantity: 1 });
        setCartDirect(nextCart);
        navigate(ROUTES.storeCheckout(slug));
        return;
      }
      const ent = await purchaseDigitalProduct(slug, productId);
      setEntitlements((prev) => [ent, ...prev.filter((e) => e.productId !== productId)]);
      toast({ kind: "success", title: t("store.ext.apps.addedLibrary") });
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        const nextCart = await addToStoreCart(slug, { product_id: productId, quantity: 1 }).catch(() => null);
        if (nextCart) {
          setCartDirect(nextCart);
          navigate(ROUTES.storeCheckout(slug));
          return;
        }
        toast({
          kind: "info",
          title: t("store.ext.apps.checkoutRequired"),
          description: t("store.apps.subtitle"),
        });
        navigate(ROUTES.storeProductDetail(slug, productId));
        return;
      }
      toast({
        kind: "error",
        title: t("common.errorTitle"),
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      setBusyAction(null);
    }
  }

  function handleCopyShare() {
    if (typeof window === "undefined") return;
    void navigator.clipboard?.writeText(window.location.href).then(() => {
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 1800);
      toast({ kind: "success", title: t("common.copied") });
    });
  }

  function handleCopySha(sha: string) {
    void navigator.clipboard?.writeText(sha).then(() => {
      setCopiedSha(true);
      setTimeout(() => setCopiedSha(false), 1800);
    });
  }

  const storeAvatarUrl = branding.bio?.avatarUrl || branding.logoUrl;
  const rawBio = branding.bio?.bio?.trim() || "";
  const isDefaultAutoBio = /^Curated storefront and direct commerce by /i.test(rawBio);
  const storeBio =
    (rawBio && !isDefaultAutoBio ? rawBio : "") ||
    branding.tagline?.trim() ||
    rawBio ||
    store?.description?.trim() ||
    t("store.apps.subtitle");
  const storeInitials =
    storeName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? "")
      .join("") || "S";

  const priceLabel =
    entry?.priceCents !== undefined
      ? entry.priceCents === 0
        ? t("store.checkout.free")
        : formatMoney(entry.priceCents, currency)
      : t("console.nav.digital");

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-background">
      {/* Top Breadcrumb Navigation Bar */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-3 py-2 sm:px-5">
        <nav aria-label={t("store.nav.breadcrumbAria")} className="flex min-w-0 items-center gap-1.5 text-xs">
          <Link
            to={ROUTES.storeRoot(slug)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 font-medium text-foreground hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="max-w-[110px] truncate sm:max-w-[160px]">{storeName}</span>
          </Link>
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <Link
            to={ROUTES.storeApps(slug)}
            className="truncate font-medium text-muted-foreground hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
          >
            {t("console.nav.digital")}
          </Link>
          {entry && (
            <>
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span aria-current="page" className="max-w-[160px] truncate font-semibold text-foreground sm:max-w-[280px]">
                {entry.title}
              </span>
            </>
          )}
        </nav>

        <div className="flex items-center gap-1.5">
          <CommandTriggerButton />
          <Button type="button" size="sm" variant="outline" onClick={handleCopyShare}>
            {copiedShare ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{copiedShare ? t("common.copied") : t("common.share")}</span>
          </Button>
          <Link
            to={ROUTES.storeMessages(slug)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-foreground hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <MessageSquare className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span className="hidden sm:inline">{t("console.nav.support")}</span>
          </Link>
        </div>
      </header>

      {/* Main Scrollable App Detail Canvas */}
      <div className="min-h-0 flex-1 overflow-y-auto bg-background">
        {loading && entries.length === 0 ? (
          <div className="flex h-full items-center justify-center p-6">
            <LoadingState label={t("common.loading")} />
          </div>
        ) : loadError && entries.length === 0 ? (
          <div className="flex h-full items-center justify-center p-6">
            <ErrorState message={loadError} onRetry={() => void fetchCatalog()} />
          </div>
        ) : !entry ? (
          <div className="mx-auto max-w-xl p-6 py-16">
            <EmptyState
              title={t("store.product.notFound")}
              description={t("store.apps.empty")}
              action={
                <Link
                  to={ROUTES.storeApps(slug)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("common.back")}
                </Link>
              }
            />
          </div>
        ) : (
          <div className="mx-auto w-full max-w-7xl space-y-6 p-4 sm:p-6">
            {launchStageText && !clientBundle && (
              <div
                role="status"
                aria-live="polite"
                className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 font-mono text-xs text-amber-200 flex items-center gap-2"
              >
                <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse" aria-hidden="true" />
                <span>{launchStageText}</span>
              </div>
            )}

            {/* Full-Width Kongregate-Style Arcade Sandbox Stage (spans full width above sidebar!) */}
            {clientBundle && (
              <section aria-label={t("store.ext.apps.isolatedSandbox")} className="w-full">
                <Suspense fallback={<LoadingState label={t("common.loading")} />}>
                  <ClientMicroAppSandbox
                    bundle={clientBundle}
                    title={entry.title}
                    onClose={() => setClientBundle(null)}
                  />
                </Suspense>
              </section>
            )}

            <div className="grid w-full gap-6 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_360px]">
              {/* Left Main Content Column */}
              <div className="min-w-0 space-y-6">
              {/* App Store / Google Play Hero */}
              <section className="overflow-hidden rounded-2xl border border-border bg-card">
                {entry.splashscreenUrl && (
                  <img
                    src={resolveCdnImageUrl(entry.splashscreenUrl)}
                    alt={entry.title}
                    className="aspect-video max-h-64 w-full border-b border-border object-cover"
                  />
                )}
                <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-start sm:justify-between sm:p-6">
                  <div className="flex items-start gap-4">
                    {entry.imageUrl ? (
                      <img
                        src={resolveCdnImageUrl(entry.imageUrl)}
                        alt={entry.title}
                        className="h-20 w-20 shrink-0 rounded-2xl border border-border object-cover shadow-sm sm:h-24 sm:w-24"
                      />
                    ) : (
                      <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10 text-primary shadow-sm sm:h-24 sm:w-24">
                        {entry.kind === "microapp" ? (
                          <Cpu className="h-10 w-10" aria-hidden="true" />
                        ) : (
                          <FileArchive className="h-10 w-10" aria-hidden="true" />
                        )}
                      </div>
                    )}
                    <div className="min-w-0 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge tone={entry.kind === "microapp" ? "primary" : "neutral"}>
                          {entry.kind === "microapp" ? entry.runtimeLabel : entry.sizeLabel}
                        </Badge>
                        {entry.kind === "microapp" && entry.ageRating && (
                          <Badge tone="neutral">{formatAgeRatingLabel(entry.ageRating)}</Badge>
                        )}
                        {entitlement ? (
                          <Badge tone="success">
                            <CheckCircle2 className="me-1 h-3 w-3" aria-hidden="true" />
                            {t("store.ext.apps.owned")}
                          </Badge>
                        ) : (
                          <Badge tone="warning">
                            <Lock className="me-1 h-3 w-3" aria-hidden="true" />
                            {priceLabel}
                          </Badge>
                        )}
                      </div>
                      <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                        {entry.title}
                      </h1>
                      <p className="text-xs text-muted-foreground">
                        <Link
                          to={ROUTES.storeBio(slug)}
                          className="font-semibold text-primary hover:underline"
                        >
                          {t("store.ext.apps.byAuthor", { author: `${storeName} (@${slug})` })}
                        </Link>{" "}
                        · {entry.categoryLabel}
                        {entry.kind === "microapp" && entry.dataCollection && (
                          <> · {formatDataCollectionLabel(entry.dataCollection)}</>
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {entitlement ? (
                      entry.kind === "microapp" ? (
                        <Button
                          type="button"
                          size="md"
                          loading={busyAction === "launch"}
                          onClick={() => void handleLaunch(entry.app, entitlement.downloadToken)}
                        >
                          <Play className="h-4 w-4" aria-hidden="true" />
                          {t("store.apps.launchApp")}
                        </Button>
                      ) : (
                        <a
                          href={buildCdnAssetUrl(
                            slug,
                            entry.productId,
                            entry.asset.assetId,
                            entitlement.downloadToken,
                          )}
                          className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-5 text-xs font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <Download className="h-4 w-4" aria-hidden="true" />
                          {t("common.download")} ({entry.sizeLabel})
                        </a>
                      )
                    ) : (
                      <Button
                        type="button"
                        size="md"
                        loading={busyAction === "acquire"}
                        onClick={() => void handleAcquire(entry.productId, entry.priceCents)}
                      >
                        <Unlock className="h-4 w-4" aria-hidden="true" />
                        {entry.priceCents === 0
                          ? t("store.checkout.free")
                          : t("store.ext.feed.unlockTarget", { name: priceLabel })}
                      </Button>
                    )}

                    <Link
                      to={ROUTES.storeProductDetail(slug, entry.productId)}
                      className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-border bg-background px-3.5 text-xs font-medium text-foreground hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      {t("store.ext.apps.details")}
                    </Link>
                  </div>
                </div>
              </section>

              {execResult && (
                <section
                  aria-label={t("store.ext.apps.isolatedSandbox")}
                  className="rounded-2xl border border-primary/30 bg-card p-4 space-y-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
                    <div className="flex flex-wrap items-center gap-1.5 font-semibold text-emerald-600">
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                      {t("store.ext.apps.isolatedSandbox")} ({formatNumber(execResult.durationMs)}ms)
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setExecResult(null)}
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      {t("common.close")}
                    </Button>
                  </div>
                  {execResult.stdout && (
                    <pre className="max-h-64 overflow-auto rounded-lg border border-border bg-muted/40 p-3 font-mono text-[11px]">
                      {execResult.stdout}
                    </pre>
                  )}
                  {execResult.stderr && (
                    <pre className="max-h-40 overflow-auto rounded-lg border border-destructive/30 bg-destructive/5 p-3 font-mono text-[11px] text-destructive">
                      {execResult.stderr}
                    </pre>
                  )}
                </section>
              )}

              {/* Screenshots / Gallery */}
              {entry.galleryUrls.length > 1 && (
                <section className="rounded-2xl border border-border bg-card p-5 space-y-3">
                  <h2 className="text-sm font-bold text-foreground">{t("store.media.previewBtn")}</h2>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {entry.galleryUrls.map((url, idx) => (
                      <img
                        key={`${url}-${idx}`}
                        src={resolveCdnImageUrl(url)}
                        alt={`${entry.title} ${idx + 1}`}
                        className="aspect-video w-full rounded-xl border border-border object-cover"
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* About & Release Details */}
              <section className="rounded-2xl border border-border bg-card p-5 space-y-4">
                <h2 className="text-sm font-bold text-foreground">{t("store.ext.apps.aboutRelease")}</h2>
                <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
                  {entry.description}
                </p>

                {entry.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {entry.tags.map((tag) => (
                      <Badge key={tag} tone="neutral">
                        #{tag}
                      </Badge>
                    ))}
                  </div>
                )}

                {/* Technical Specs Grid */}
                <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-muted/25 p-4 text-xs sm:grid-cols-3">
                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                      {t("common.status")}
                    </div>
                    <div className="mt-0.5 font-medium text-foreground">
                      {entry.kind === "microapp" ? t("store.ext.apps.isolatedSandbox") : t("store.apps.downloadCdn")}
                    </div>
                  </div>
                  {entry.kind === "microapp" ? (
                    <>
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                          {t("store.nav.apps")}
                        </div>
                        <div className="mt-0.5 font-medium text-foreground">{entry.runtimeLabel}</div>
                      </div>
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                          {t("store.ext.apps.details")}
                        </div>
                        <div className="mt-0.5 font-medium text-foreground">
                          {formatNumber(entry.filesCount)} ({entry.entrypoint})
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                          {t("store.ext.apps.details")}
                        </div>
                        <div className="mt-0.5 font-medium text-foreground">{entry.sizeLabel}</div>
                      </div>
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                          SHA-256
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopySha(entry.sha256Hex)}
                          className="mt-0.5 inline-flex items-center gap-1 font-mono text-[11px] text-primary hover:underline cursor-pointer"
                        >
                          <span>{entry.sha256Hex.slice(0, 14)}…</span>
                          {copiedSha ? (
                            <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3 w-3" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              </section>
            </div>

            {/* Right Sidebar: Publisher Card, More Releases & Compliance */}
            <aside aria-label={t("store.product.related")} className="space-y-4">
              <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
                <div className="flex items-start gap-3">
                  {storeAvatarUrl ? (
                    <img
                      src={resolveCdnImageUrl(storeAvatarUrl)}
                      alt={storeName}
                      className="h-12 w-12 shrink-0 rounded-full border border-border object-cover"
                    />
                  ) : (
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-primary/25 bg-primary/10 text-sm font-bold text-primary">
                      {storeInitials}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-foreground">{storeName}</p>
                    <p className="truncate text-xs text-muted-foreground">@{slug}</p>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground line-clamp-3">
                      {storeBio}
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 border-t border-border/70 pt-3">
                  <Link
                    to={ROUTES.storeRoot(slug)}
                    className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-foreground hover:bg-muted/60"
                  >
                    <ShoppingBag className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    {t("store.nav.home")}
                  </Link>
                  <Link
                    to={ROUTES.storeMessages(slug)}
                    className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-foreground hover:bg-muted/60"
                  >
                    <MessageSquare className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                    {t("store.nav.messages")}
                  </Link>
                </div>
              </div>

              {relatedEntries.length > 0 && (
                <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      {t("store.product.related")}
                    </h2>
                    <Link
                      to={ROUTES.storeApps(slug)}
                      className="text-xs font-semibold text-primary hover:underline"
                    >
                      {t("store.home.viewAll")}
                    </Link>
                  </div>
                  <div className="space-y-2">
                    {relatedEntries.map((rel) => (
                      <Link
                        key={`${rel.kind}-${rel.id}`}
                        to={ROUTES.storeAppDetail(slug, rel.id)}
                        className="flex items-center gap-3 rounded-xl border border-border/70 bg-background p-2.5 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {rel.imageUrl ? (
                          <img
                            src={resolveCdnImageUrl(rel.imageUrl)}
                            alt={rel.title}
                            className="h-10 w-10 shrink-0 rounded-xl border border-border object-cover"
                          />
                        ) : (
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
                            {rel.kind === "microapp" ? (
                              <Cpu className="h-5 w-5" aria-hidden="true" />
                            ) : (
                              <FileArchive className="h-5 w-5" aria-hidden="true" />
                            )}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-foreground">
                            {rel.title}
                          </p>
                          <p className="truncate text-[11px] text-muted-foreground">
                            {rel.kind === "microapp" ? rel.runtimeLabel : rel.sizeLabel}
                          </p>
                        </div>
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() =>
                  openReportModal({
                    targetKind: "digital_asset",
                    targetId: entry.id,
                    targetLabel: entry.title,
                    defaultCategory: "copyright_ip",
                  })
                }
                className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                {t("store.product.reportListing")}
              </button>
            </aside>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
