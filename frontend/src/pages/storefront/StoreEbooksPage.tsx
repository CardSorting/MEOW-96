// [LAYER: UI]
import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { BookOpen, CheckCircle2, Flag, Lock, ShoppingBag, Zap } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { ROUTES } from "@/lib/routes";
import type { DigitalEntitlementRecord } from "@/api/digital";
import { resolveCdnImageUrl } from "@/lib/cdn";
import {
  getPublicEbookCatalog,
  type EbookFormat,
  type EbookReadingProgress,
  type EbookRecord,
} from "@/api/ebooks";
import { addToStoreCart } from "@/api/storefront";
const EbookReader = lazy(() =>
  import("@/components/EbookReader").then((m) => ({ default: m.EbookReader })),
);
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useStorefront } from "@/layouts/StorefrontLayout";
import { usePageSeo } from "@/lib/seo";

export function StoreEbooksPage() {
  const { slug, branding, catalog, ebookCatalog, setCartDirect, openCartDrawer, openReportModal } = useStorefront();
  const { toast } = useToast();
  const navigate = useNavigate();
  const { t, formatMoney, formatNumber } = useI18n();
  usePageSeo({
    title: `${t("store.ebooks.title")} — ${branding.storeName || slug} | GALX`,
    description: t("store.ebooks.subtitle"),
  });

  const [enabled, setEnabled] = useState(false);
  const [ebooks, setEbooks] = useState<EbookRecord[]>([]);
  const [entitlements, setEntitlements] = useState<DigitalEntitlementRecord[]>([]);
  const [progress, setProgress] = useState<EbookReadingProgress[]>([]);
  const [filter, setFilter] = useState<"all" | EbookFormat>("all");
  const [activeBook, setActiveBook] = useState<EbookRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const applyCatalog = useCallback((res: NonNullable<typeof ebookCatalog>) => {
    setEnabled(Boolean(res.enabled));
    setEbooks(res.ebooks ?? []);
    setEntitlements(res.entitlements ?? []);
    setProgress(res.progress ?? []);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getPublicEbookCatalog(slug);
      applyCatalog(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("common.errorTitle"));
    } finally {
      setLoading(false);
    }
  }, [slug, applyCatalog, t]);

  useEffect(() => {
    if (ebookCatalog) {
      applyCatalog(ebookCatalog);
      setError(null);
      setLoading(false);
    } else {
      void load();
    }
  }, [ebookCatalog, applyCatalog, load]);

  const entByProd = useMemo(() => {
    const map = new Map<string, DigitalEntitlementRecord>();
    for (const e of entitlements) map.set(e.productId, e);
    return map;
  }, [entitlements]);

  const progressByBook = useMemo(() => {
    const map = new Map<string, EbookReadingProgress>();
    for (const p of progress) map.set(p.ebookId, p);
    return map;
  }, [progress]);

  const productById = useMemo(() => {
    const map = new Map(catalog.map((p) => [p.product_id, p]));
    return map;
  }, [catalog]);

  async function handleAddLinkedProduct(prodId: string, buyNow = false) {
    try {
      const cart = await addToStoreCart(slug, { product_id: prodId, quantity: 1 });
      setCartDirect(cart);
      if (buyNow) {
        navigate(ROUTES.storeCheckout(slug));
        return;
      }
      openCartDrawer();
      toast({ kind: "success", title: t("store.cart.updatedAnnouncement") });
    } catch (err) {
      toast({
        kind: "error",
        title: t("store.home.addError"),
        description: err instanceof Error ? err.message : undefined,
      });
    }
  }

  if (loading) return <LoadingState label={t("common.loading")} />;
  if (error) return <ErrorState message={error} onRetry={() => void load()} />;
  if (!enabled) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-bold tracking-tight">{t("store.ebooks.title")}</h1>
        <EmptyState
          title={t("store.ebooks.disabledTitle")}
          description={t("store.ebooks.disabledDesc")}
        />
      </div>
    );
  }

  const visible = filter === "all" ? ebooks : ebooks.filter((b) => b.format === filter);
  const activeEnt = activeBook?.productId ? entByProd.get(activeBook.productId) : undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight">{t("store.ebooks.title")}</h1>
          <p className="text-xs text-muted-foreground">
            {t("store.ebooks.subtitle")}
          </p>
        </div>
        <div className="flex gap-1.5">
          {(["all", "epub", "pdf"] as const).map((f) => (
            <Button
              key={f}
              type="button"
              size="sm"
              variant={filter === f ? "primary" : "outline"}
              onClick={() => setFilter(f)}
            >
              {f === "all" ? t("common.all") : f.toUpperCase()}
            </Button>
          ))}
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          title={t("store.ext.media.emptySection")}
          description={t("store.ebooks.subtitle")}
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((book) => {
            const linkedProd = book.productId ? productById.get(book.productId) : undefined;
            const ent = book.productId ? entByProd.get(book.productId) : undefined;
            const unlocked = book.isFree || Boolean(ent);
            const prog = progressByBook.get(book.ebookId);
            const canPreviewEpub = book.format === "epub" && book.previewChapters > 0;

            return (
              <Card key={book.ebookId} className="flex flex-col justify-between">
                <CardBody className="space-y-3">
                  <div className="flex gap-3.5">
                    {book.coverUrl ? (
                      <img
                        src={resolveCdnImageUrl(book.coverUrl)}
                        alt={book.title}
                        className="h-28 w-20 shrink-0 rounded-lg border border-border object-cover"
                      />
                    ) : (
                      <div className="flex h-28 w-20 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/40">
                        <BookOpen className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
                      </div>
                    )}
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap gap-1.5">
                        <Badge tone="primary">{book.format.toUpperCase()}</Badge>
                        {unlocked ? (
                          <Badge tone="success">
                            <CheckCircle2 className="mr-1 h-3 w-3" aria-hidden="true" />
                            {book.isFree ? t("store.checkout.free") : t("store.ext.feed.unlocked")}
                          </Badge>
                        ) : (
                          <Badge tone="warning">
                            <Lock className="mr-1 h-3 w-3" aria-hidden="true" />
                            {canPreviewEpub
                              ? `${t("store.ebooks.preview")} (${formatNumber(book.previewChapters)})`
                              : t("store.feed.filterPpv")}
                          </Badge>
                        )}
                      </div>
                      <h2 className="font-semibold text-sm leading-snug text-foreground">
                        {book.title}
                      </h2>
                      <div className="text-xs text-muted-foreground">
                        {t("store.ext.apps.byAuthor", { author: book.author })}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {formatNumber(book.pageCount)} {t("store.ebooks.pageLabel")}
                        {book.chapters.length > 0
                          ? ` · ${t("store.ebooks.chapterProgress", { current: 1, total: book.chapters.length })}`
                          : ""}
                      </div>
                    </div>
                  </div>

                  {book.description && (
                    <p className="line-clamp-2 text-xs text-muted-foreground">{book.description}</p>
                  )}

                  {prog && (
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] text-muted-foreground">
                        <span>{t("store.ebooks.readNow")}</span>
                        <span>{formatNumber(prog.percent)}%</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div className="h-full bg-primary" style={{ width: `${prog.percent}%` }} />
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2 pt-1">
                    {(unlocked || canPreviewEpub) && (
                      <Button type="button" size="sm" onClick={() => setActiveBook(book)}>
                        <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                        {unlocked ? t("store.ebooks.readNow") : t("store.ebooks.preview")}
                      </Button>
                    )}
                    {!unlocked && linkedProd && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant={canPreviewEpub ? "outline" : "primary"}
                          onClick={() => void handleAddLinkedProduct(linkedProd.product_id, true)}
                        >
                          <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                          {t("store.ext.apps.buyNow")} · {formatMoney(linkedProd.price_cents, linkedProd.currency)}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => void handleAddLinkedProduct(linkedProd.product_id, false)}
                        >
                          <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
                          {t("store.home.addToCart")}
                        </Button>
                      </>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        openReportModal({
                          targetKind: "ebook",
                          targetId: book.ebookId,
                          targetLabel: book.title,
                          defaultCategory: "copyright_ip",
                        })
                      }
                    >
                      <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                      {t("store.footer.reportAbuse")}
                    </Button>
                  </div>
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}

      {activeBook && (
        <Suspense fallback={null}>
          <EbookReader
            open
            onClose={() => {
              setActiveBook(null);
              void load();
            }}
            slug={slug}
            ebook={activeBook}
            downloadToken={activeEnt?.downloadToken}
            onRequestPurchase={(pid) => void handleAddLinkedProduct(pid)}
          />
        </Suspense>
      )}
    </div>
  );
}
