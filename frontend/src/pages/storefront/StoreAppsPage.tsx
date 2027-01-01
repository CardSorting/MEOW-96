// [LAYER: UI]
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  Cpu,
  Download,
  FileArchive,
  Flag,
  FolderCheck,
  Info,
  MessageSquare,
  Play,
  Search,
  ShoppingBag,
  Unlock,
  X,
} from "lucide-react";
import { ApiError } from "@/api/http";
import { addToStoreCart } from "@/api/storefront";
import { ROUTES } from "@/lib/routes";
import {
  buildCdnAssetUrl,
  getPublicDigitalCatalog,
  purchaseDigitalProduct,
  type DigitalAssetRecord,
  type DigitalEntitlementRecord,
  type MicroAppBundleRecord,
} from "@/api/digital";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CommandTriggerButton } from "@/components/ui/CommandTriggerButton";
import { Input } from "@/components/ui/Input";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useStorefront } from "@/layouts/StorefrontLayout";
import { resolveCdnImageUrl } from "@/lib/cdn";
import { usePageSeo } from "@/lib/seo";
import { buildAppCatalogEntries, type AppCatalogEntry } from "./storeAppCatalog";

type AppsCategory = "all" | "apps" | "downloads" | "library";

export function StoreAppsPage() {
  const { slug, store, branding, catalog, setCartDirect, openReportModal } = useStorefront();
  const storeName = branding.storeName || slug;
  const currency = (branding.currency || "USD").toUpperCase();

  const { toast } = useToast();
  const { t, formatMoney, formatNumber } = useI18n();
  const navigate = useNavigate();

  usePageSeo({
    title: `${t("store.apps.title", { storeName })} | GALX`,
    description: t("store.apps.subtitle"),
  });

  const [assets, setAssets] = useState<DigitalAssetRecord[]>([]);
  const [microapps, setMicroapps] = useState<MicroAppBundleRecord[]>([]);
  const [entitlements, setEntitlements] = useState<DigitalEntitlementRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [category, setCategory] = useState<AppsCategory>("all");
  const [searchQuery, setSearchQuery] = useState("");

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
    setAssets([]);
    setMicroapps([]);
    setEntitlements([]);
    const controller = new AbortController();
    void fetchCatalog(controller.signal);
    return () => controller.abort();
  }, [fetchCatalog]);

  const entitlementByProductId = useMemo(
    () => new Map(entitlements.map((e) => [e.productId, e])),
    [entitlements],
  );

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

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((entry) => {
      if (category === "apps" && entry.kind !== "microapp") return false;
      if (category === "downloads" && entry.kind !== "asset") return false;
      if (category === "library" && !entitlementByProductId.has(entry.productId)) return false;
      if (!q) return true;
      return (
        entry.title.toLowerCase().includes(q) ||
        entry.subtitle.toLowerCase().includes(q) ||
        entry.description.toLowerCase().includes(q)
      );
    });
  }, [entries, category, searchQuery, entitlementByProductId]);

  const featuredEntry =
    category === "all" && !searchQuery.trim() && filteredEntries.length > 0
      ? filteredEntries[0]
      : null;

  const unlockedCount = useMemo(
    () => entries.filter((e) => entitlementByProductId.has(e.productId)).length,
    [entries, entitlementByProductId],
  );

  async function handleAcquire(productId: string, priceCents?: number) {
    if (busyId) return;
    setBusyId(productId);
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
      setBusyId(null);
    }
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

  const categoryTabs: { id: AppsCategory; label: string; count: number }[] = [
    { id: "all", label: t("common.all"), count: entries.length },
    { id: "apps", label: t("landing.shopper.interactiveApps"), count: microapps.length },
    { id: "downloads", label: t("store.ext.apps.digitalDownloads"), count: assets.length },
    { id: "library", label: t("store.ext.apps.myLibrary"), count: unlockedCount },
  ];

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-background">
      {/* Compact App Store / Steam Top Bar with Breadcrumb Back Link */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-3 py-2 sm:px-5">
        <nav aria-label={t("store.nav.breadcrumbAria")} className="flex min-w-0 items-center gap-1.5 text-xs">
          <Link
            to={ROUTES.storeRoot(slug)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 font-medium text-foreground hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="max-w-[140px] truncate sm:max-w-[220px]">{storeName}</span>
          </Link>
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span aria-current="page" className="truncate font-semibold text-foreground">
            {t("console.nav.digital")}
          </span>
        </nav>

        <div className="flex flex-1 items-center justify-end gap-1.5 sm:max-w-md">
          <div className="relative hidden flex-1 sm:block">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t("store.ext.apps.searchPlaceholder")}
              aria-label={t("store.ext.apps.searchPlaceholder")}
              className="h-8 pl-8 pr-7 text-xs"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label={t("store.kb.clearSearch")}
                onClick={() => setSearchQuery("")}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer rounded p-0.5 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
          <CommandTriggerButton />
          <Link
            to={ROUTES.storeMessages(slug)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-foreground hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <MessageSquare className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            <span className="hidden md:inline">{t("store.nav.messages")}</span>
          </Link>
        </div>
      </header>

      {/* Full-Width Split App Store / Steam Workspace */}
      <div className="flex min-h-0 flex-1 w-full overflow-hidden">
        {/* Left Storefront Profile, Library Navigation & Trust Rail */}
        <aside
          aria-label={t("console.nav.digital")}
          className="hidden lg:flex lg:w-80 xl:w-96 shrink-0 flex-col space-y-4 overflow-y-auto border-r border-border bg-card/40 p-4"
        >
          <div className="space-y-3 rounded-xl border border-border bg-card p-4">
            <div className="flex items-start gap-3.5">
              <div className="relative shrink-0">
                {storeAvatarUrl ? (
                  <img
                    src={resolveCdnImageUrl(storeAvatarUrl)}
                    alt={storeName}
                    className="h-14 w-14 rounded-full border border-border object-cover shadow-sm"
                  />
                ) : (
                  <div className="flex h-14 w-14 items-center justify-center rounded-full border border-primary/25 bg-primary/10 text-base font-bold text-primary shadow-sm">
                    {storeInitials}
                  </div>
                )}
                <span
                  aria-label={t("common.active")}
                  title={t("common.active")}
                  className="absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full border-2 border-card bg-emerald-500"
                />
              </div>

              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-sm font-bold text-foreground">{storeName}</p>
                  <Badge tone="success" className="shrink-0">
                    {t("common.active")}
                  </Badge>
                </div>
                <p className="truncate text-xs text-muted-foreground">@{slug}</p>
                <p className="line-clamp-3 pt-1 text-xs leading-relaxed text-muted-foreground">
                  {storeBio}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-border/70 pt-2.5 text-[11px] text-muted-foreground">
              <span>
                {formatNumber(entries.length)} · {formatNumber(unlockedCount)} {t("store.ext.feed.unlocked")}
              </span>
              <Link
                to={ROUTES.storeBio(slug)}
                className="rounded font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t("store.nav.bio")}
              </Link>
            </div>
          </div>

          {/* App Store / Steam Category Filter Rail */}
          <nav aria-label={t("console.nav.digital")} className="space-y-1 rounded-xl border border-border bg-card p-2">
            {categoryTabs.map((tab) => {
              const active = category === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-current={active ? "true" : undefined}
                  onClick={() => setCategory(tab.id)}
                  className={`flex w-full cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    active
                      ? "bg-primary text-primary-foreground"
                      : "text-foreground hover:bg-muted/70"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      active ? "bg-primary-foreground/20 text-primary-foreground" : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {formatNumber(tab.count)}
                  </span>
                </button>
              );
            })}
          </nav>

          <div className="space-y-2 rounded-xl border border-border bg-card p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              {t("store.bio.quickLinks")}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Link
                to={ROUTES.storeRoot(slug)}
                className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-foreground hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ShoppingBag className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                {t("store.nav.home")}
              </Link>
              <Link
                to={ROUTES.storeMessages(slug)}
                className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-foreground hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <MessageSquare className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                {t("store.nav.messages")}
              </Link>
            </div>
          </div>
        </aside>

        {/* Right Full-Height Scrollable Storefront Catalog */}
        <section
          aria-label={t("console.nav.digital")}
          className="flex min-w-0 flex-1 flex-col overflow-y-auto bg-background"
        >
          <div className="mx-auto w-full max-w-6xl space-y-5 p-3 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-3">
              <div>
                <h1 className="text-lg font-bold tracking-tight text-foreground sm:text-xl">
                  {t("store.apps.title", { storeName })}
                </h1>
                <p className="text-xs text-muted-foreground">{t("store.apps.subtitle")}</p>
              </div>
              <Badge tone="neutral" className="hidden sm:inline-flex">
                <FolderCheck className="me-1 h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                {formatNumber(unlockedCount)} {t("store.ext.feed.unlocked")}
              </Badge>
            </div>

            {/* Mobile/Tablet Search + Filter Pills */}
            <div className="space-y-2.5 lg:hidden">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t("store.ext.apps.searchPlaceholder")}
                  aria-label={t("store.ext.apps.searchPlaceholder")}
                  className="h-9 pl-8 text-xs"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {categoryTabs.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setCategory(tab.id)}
                    className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-medium ${
                      category === tab.id
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-card text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {tab.label} ({formatNumber(tab.count)})
                  </button>
                ))}
              </div>
            </div>

            {loading && entries.length === 0 ? (
              <LoadingState label={t("common.loading")} />
            ) : loadError && entries.length === 0 ? (
              <ErrorState message={loadError} onRetry={() => void fetchCatalog()} />
            ) : filteredEntries.length === 0 ? (
              <EmptyState
                title={t("store.apps.empty")}
                description={t("store.catalog.emptyDesc")}
                action={
                  category !== "all" || searchQuery ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setCategory("all");
                        setSearchQuery("");
                      }}
                    >
                      {t("store.kb.clearSearch")}
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <>
                {/* Steam / App Store Featured Spotlight */}
                {featuredEntry && (
                  <div className="rounded-2xl border border-primary/25 bg-gradient-to-br from-primary/10 via-card to-accent/10 p-5 shadow-sm">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-start gap-4">
                        {featuredEntry.imageUrl ? (
                          <img
                            src={resolveCdnImageUrl(featuredEntry.imageUrl)}
                            alt={featuredEntry.title}
                            className="h-16 w-16 shrink-0 rounded-2xl border border-border object-cover shadow-sm"
                          />
                        ) : (
                          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-primary/30 bg-primary/15 text-primary shadow-sm">
                            {featuredEntry.kind === "microapp" ? (
                              <Cpu className="h-8 w-8" aria-hidden="true" />
                            ) : (
                              <FileArchive className="h-8 w-8" aria-hidden="true" />
                            )}
                          </div>
                        )}
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge tone="primary">{t("store.ext.apps.featured")}</Badge>
                            <Badge tone="neutral">
                              {featuredEntry.kind === "microapp"
                                ? featuredEntry.runtimeLabel
                                : featuredEntry.sizeLabel}
                            </Badge>
                          </div>
                          <Link
                            to={ROUTES.storeAppDetail(slug, featuredEntry.id)}
                            className="block text-base font-bold text-foreground hover:text-primary hover:underline sm:text-lg"
                          >
                            {featuredEntry.title}
                          </Link>
                          <p className="line-clamp-2 max-w-2xl text-xs leading-relaxed text-muted-foreground">
                            {featuredEntry.description}
                          </p>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        <Link
                          to={ROUTES.storeAppDetail(slug, featuredEntry.id)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <Info className="h-3.5 w-3.5" aria-hidden="true" />
                          {t("store.ext.apps.details")}
                        </Link>
                        {renderPrimaryAction(featuredEntry)}
                      </div>
                    </div>
                  </div>
                )}

                {/* App Store / Google Play Grid */}
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {filteredEntries.map((entry) => {
                    const ent = entitlementByProductId.get(entry.productId);
                    const priceLabel =
                      entry.priceCents !== undefined
                        ? entry.priceCents === 0
                          ? t("store.checkout.free")
                          : formatMoney(entry.priceCents, currency)
                        : null;

                    return (
                      <article
                        key={`${entry.kind}-${entry.id}`}
                        className="flex flex-col justify-between rounded-2xl border border-border bg-card p-4 transition-shadow hover:shadow-md"
                      >
                        <div className="space-y-3">
                          <div className="flex items-start gap-3">
                            {entry.imageUrl ? (
                              <img
                                src={resolveCdnImageUrl(entry.imageUrl)}
                                alt={entry.title}
                                className="h-14 w-14 shrink-0 rounded-2xl border border-border object-cover"
                              />
                            ) : (
                              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-primary/20 bg-primary/10 text-primary">
                                {entry.kind === "microapp" ? (
                                  <Cpu className="h-7 w-7" aria-hidden="true" />
                                ) : (
                                  <FileArchive className="h-7 w-7" aria-hidden="true" />
                                )}
                              </div>
                            )}
                            <div className="min-w-0 flex-1 space-y-1">
                              <Link
                                to={ROUTES.storeAppDetail(slug, entry.id)}
                                className="block truncate rounded text-sm font-bold text-foreground hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                {entry.title}
                              </Link>
                              <p className="truncate text-[11px] text-muted-foreground">
                                @{slug} · {entry.subtitle}
                              </p>
                              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                <Badge tone={entry.kind === "microapp" ? "primary" : "neutral"}>
                                  {entry.kind === "microapp" ? entry.runtimeLabel : entry.sizeLabel}
                                </Badge>
                                {ent ? (
                                  <Badge tone="success">
                                    <CheckCircle2 className="me-1 h-3 w-3" aria-hidden="true" />
                                    {t("store.ext.apps.owned")}
                                  </Badge>
                                ) : (
                                  priceLabel && <Badge tone="warning">{priceLabel}</Badge>
                                )}
                              </div>
                            </div>
                          </div>

                          <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                            {entry.description}
                          </p>
                        </div>

                        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
                          <div className="flex items-center gap-1.5">
                            {renderPrimaryAction(entry)}
                            <Link
                              to={ROUTES.storeAppDetail(slug, entry.id)}
                              className="inline-flex h-8 items-center rounded-lg px-2.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              {t("store.ext.apps.details")}
                            </Link>
                          </div>
                          <button
                            type="button"
                            aria-label={`${t("store.footer.reportAbuse")} · ${entry.title}`}
                            onClick={() =>
                              openReportModal({
                                targetKind: "digital_asset",
                                targetId: entry.id,
                                targetLabel: entry.title,
                                defaultCategory: "copyright_ip",
                              })
                            }
                            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  );

  function renderPrimaryAction(entry: AppCatalogEntry) {
    const ent = entitlementByProductId.get(entry.productId);
    const isBusy = busyId === entry.id || busyId === entry.productId;
    if (ent) {
      if (entry.kind === "microapp") {
        return (
          <Link
            to={`${ROUTES.storeAppDetail(slug, entry.id)}?launch=1`}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            {t("store.apps.launchApp")}
          </Link>
        );
      }
      return (
        <a
          href={buildCdnAssetUrl(slug, entry.productId, entry.asset.assetId, ent.downloadToken)}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          {t("common.download")}
        </a>
      );
    }
    const isFreeEntry = entry.priceCents === 0;
    return (
      <Button
        type="button"
        size="sm"
        loading={isBusy}
        onClick={() => void handleAcquire(entry.productId, entry.priceCents)}
      >
        {isFreeEntry ? (
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        {isFreeEntry ? t("common.download") : t("store.apps.unlockDownload")}
      </Button>
    );
  }
}
