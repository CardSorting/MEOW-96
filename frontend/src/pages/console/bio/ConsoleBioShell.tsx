// [LAYER: UI]
import {
  createContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useRequiredContext } from "@/lib/react-context";
import {
  Check,
  Copy,
  ExternalLink,
} from "lucide-react";
import { Link, Outlet } from "react-router-dom";
import {
  getOpsOverview,
  parseStorefrontConfig,
  publishStorefront,
  saveStorefrontConfig,
} from "@/api/console";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ContextualSaveBar } from "@/components/ui/ContextualSaveBar";
import { PageHeader } from "@/components/ui/PageHeader";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import {
  MAX_BIO_FEATURED_PRODUCTS,
  normalizeBioConfig,
} from "@/lib/bio-commerce";
import { copyTextToClipboard, slugify } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import type {
  BioPageConfig,
  CmsAppRecord,
  CmsProductRecord,
  SocialLinkItem,
  StorefrontBrandingConfig,
} from "@/types/galx";
import { BioMobilePreview } from "../BioMobilePreview";
import { DraftStoreBanner, NoStoreState } from "../NoStoreState";

function buildInitialBio(
  storeName: string,
  slug: string,
  tagline: string,
  existing?: BioPageConfig,
): BioPageConfig {
  return normalizeBioConfig({
    ...existing,
    headline: existing?.headline || storeName,
    handle: existing?.handle || (slug ? `@${slug}` : ""),
    bio: existing?.bio || tagline,
    avatarUrl: existing?.avatarUrl,
    showStoreCatalogLink: existing?.showStoreCatalogLink ?? true,
    showSupportLink: existing?.showSupportLink ?? true,
    featuredProductIds: existing?.featuredProductIds ?? [],
    customLinks: existing?.customLinks ?? [],
  });
}

export interface ConsoleBioWorkspaceContextValue {
  activeStore: CmsAppRecord;
  liveSlug: string;
  storeCfg: StorefrontBrandingConfig;
  products: CmsProductRecord[];
  productsLoaded: boolean;
  featuredProducts: CmsProductRecord[];
  bio: BioPageConfig;
  setBio: React.Dispatch<React.SetStateAction<BioPageConfig>>;
  socials: SocialLinkItem[];
  setSocials: React.Dispatch<React.SetStateAction<SocialLinkItem[]>>;
  toggleFeaturedProduct: (productId: string) => void;
  moveFeaturedProduct: (idx: number, dir: -1 | 1) => void;
  autoFillFeatured: (limit: number) => void;
}

const ConsoleBioContext = createContext<ConsoleBioWorkspaceContextValue | null>(null);

export function useConsoleBioWorkspace(): ConsoleBioWorkspaceContextValue {
  return useRequiredContext(ConsoleBioContext, "useConsoleBioWorkspace must be used inside ConsoleBioShell");
}

export function ConsoleBioShell() {
  const { activeStore, activeSlug, upsertStore } = useAuth();
  const { t } = useI18n();
  const { toast } = useToast();

  const [products, setProducts] = useState<CmsProductRecord[]>([]);
  const [productsLoaded, setProductsLoaded] = useState(false);
  const [socials, setSocials] = useState<SocialLinkItem[]>([]);
  const [bio, setBio] = useState<BioPageConfig>(() =>
    buildInitialBio(
      activeStore?.name || "Store",
      activeSlug,
      activeStore?.description || "",
    ),
  );
  const [savedSnapshot, setSavedSnapshot] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setCopied(false);
    if (!activeStore) {
      setSocials([]);
      setSavedSnapshot("");
      return;
    }
    const cfg = parseStorefrontConfig(activeStore);
    const slug =
      activeStore.published?.slug || slugify(activeStore.name || activeStore.app_id);
    const nextSocials = cfg.socials ?? [];
    const nextBio = buildInitialBio(cfg.storeName, slug, cfg.tagline, cfg.bio);
    setSocials(nextSocials);
    setBio(nextBio);
    setSavedSnapshot(JSON.stringify({ socials: nextSocials, bio: nextBio }));
  }, [activeStore]);

  useEffect(() => {
    if (!activeStore?.app_id || !activeSlug) {
      setProducts([]);
      setProductsLoaded(false);
      return;
    }
    let cancelled = false;
    setProductsLoaded(false);
    void getOpsOverview(activeSlug)
      .then((ov) => {
        if (!cancelled) {
          setProducts((ov.products ?? []).filter((p) => p.active));
          setProductsLoaded(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setProducts([]);
          setProductsLoaded(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeStore?.app_id, activeSlug]);

  const liveSlug = activeStore?.published?.slug || activeSlug || "";
  const activeAppIdRef = useRef<string | null>(activeStore?.app_id ?? null);
  activeAppIdRef.current = activeStore?.app_id ?? null;

  const storeCfg = useMemo(() => parseStorefrontConfig(activeStore), [activeStore]);

  const featuredProducts = useMemo(() => {
    const byId = new Map(products.map((p) => [p.product_id, p]));
    return bio.featuredProductIds
      .map((id) => byId.get(id))
      .filter((p): p is CmsProductRecord => Boolean(p));
  }, [products, bio.featuredProductIds]);

  const dirty = useMemo(() => {
    if (!savedSnapshot) return false;
    return JSON.stringify({ socials, bio }) !== savedSnapshot;
  }, [savedSnapshot, socials, bio]);

  function handleDiscard() {
    if (!savedSnapshot) return;
    try {
      const parsed = JSON.parse(savedSnapshot) as {
        socials: SocialLinkItem[];
        bio: BioPageConfig;
      };
      setSocials(parsed.socials);
      setBio(parsed.bio);
    } catch {
      // ignore
    }
  }

  function moveFeaturedProduct(idx: number, dir: -1 | 1) {
    const target = idx + dir;
    if (target < 0 || target >= bio.featuredProductIds.length) return;
    setBio((prev) => {
      const next = [...prev.featuredProductIds];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return { ...prev, featuredProductIds: next };
    });
  }

  function toggleFeaturedProduct(productId: string) {
    setBio((prev) => {
      const exists = prev.featuredProductIds.includes(productId);
      if (exists) {
        return {
          ...prev,
          featuredProductIds: prev.featuredProductIds.filter((id) => id !== productId),
        };
      }
      if (prev.featuredProductIds.length >= MAX_BIO_FEATURED_PRODUCTS) {
        toast({
          kind: "info",
          title: `Up to ${MAX_BIO_FEATURED_PRODUCTS} featured products can be highlighted`,
        });
        return prev;
      }
      return {
        ...prev,
        featuredProductIds: [...prev.featuredProductIds, productId],
      };
    });
  }

  function autoFillFeatured(limit: number) {
    const inStock = products.filter((p) => p.available_qty !== 0);
    const source = inStock.length > 0 ? inStock : products;
    const ids = source
      .slice(0, Math.min(limit, MAX_BIO_FEATURED_PRODUCTS))
      .map((p) => p.product_id);
    setBio((prev) => ({ ...prev, featuredProductIds: ids }));
  }

  async function saveAll() {
    if (!activeStore) return;
    const targetAppId = activeStore.app_id;
    setBusy(true);
    try {
      const baseCfg = parseStorefrontConfig(activeStore);
      const normalizedBio = normalizeBioConfig(bio);
      const nextCfg = { ...baseCfg, socials, bio: normalizedBio };
      const safeProducts = productsLoaded ? products : undefined;
      const updatedApp = activeStore.published
        ? await publishStorefront(targetAppId, {
            slug: activeStore.published.slug,
            visibility: activeStore.published.visibility,
            custom_domain: baseCfg.customDomain.trim() || undefined,
            config: nextCfg,
            products: safeProducts,
          })
        : await saveStorefrontConfig(targetAppId, nextCfg, safeProducts);
      if (activeAppIdRef.current !== targetAppId) return;
      setBio(normalizedBio);
      setSavedSnapshot(JSON.stringify({ socials, bio: normalizedBio }));
      upsertStore(updatedApp);
      toast({ kind: "success", title: "Link in Bio & direct-sale flow saved" });
    } catch (err) {
      if (activeAppIdRef.current !== targetAppId) return;
      toast({
        kind: "error",
        title: "Save failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      if (activeAppIdRef.current === targetAppId) setBusy(false);
    }
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    await saveAll();
  }

  async function handleCopyBioUrl() {
    const pubSlug = activeStore?.published?.slug;
    if (!pubSlug) return;
    const url = `${window.location.origin}${ROUTES.storeBio(pubSlug)}`;
    const ok = await copyTextToClipboard(url);
    if (!ok) {
      toast({ kind: "error", title: "Could not copy URL", description: url });
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    toast({ kind: "success", title: "Copied Link in Bio URL" });
  }

  if (!activeStore) {
    return (
      <NoStoreState description="Create or select a store to configure its Link in Bio page and direct-sale checkout flow." />
    );
  }

  const contextValue: ConsoleBioWorkspaceContextValue = {
    activeStore,
    liveSlug,
    storeCfg,
    products,
    productsLoaded,
    featuredProducts,
    bio,
    setBio,
    socials,
    setSocials,
    toggleFeaturedProduct,
    moveFeaturedProduct,
    autoFillFeatured,
  };

  return (
    <ConsoleBioContext.Provider value={contextValue}>
      <form onSubmit={handleSave} className="space-y-5">
        <PageHeader
          title={t("console.page.bio")}
          description={t("console.ext.creator.bioSubtitle")}
          actions={
            <>
              {activeStore.published?.slug ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void handleCopyBioUrl()}
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {copied ? t("common.copied") : t("common.copy")}
                  </Button>
                  <Link
                    to={ROUTES.storeBio(activeStore.published.slug)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {t("console.ext.common.viewOnStorefront")}
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </>
              ) : (
                <Badge tone="warning">
                  Draft · Publish storefront to enable live /bio &amp; NFC
                </Badge>
              )}
              <Button type="submit" size="sm" loading={busy}>
                {t("console.ext.common.saveChanges")}
              </Button>
            </>
          }
        />

        <DraftStoreBanner
          store={activeStore}
          context="Your Link in Bio edits are saved to this draft workspace. Publish your storefront in Storefront Config to activate your live /bio URL, QR, and NFC sharing."
        />

        <ContextualSaveBar
          dirty={dirty}
          saving={busy}
          onSave={() => void saveAll()}
          onDiscard={handleDiscard}
          message="You have unsaved Link in Bio changes (visible in interactive preview)."
        />

        <div className="grid gap-8 lg:grid-cols-12 lg:items-start">
          <div className="space-y-6 lg:col-span-7">
            <Outlet />
          </div>

          <BioMobilePreview
            activeStore={activeStore}
            liveSlug={liveSlug}
            bio={bio}
            socials={socials}
            featuredProducts={featuredProducts}
            logoUrl={storeCfg.logoUrl}
            currency={storeCfg.currency || "USD"}
          />
        </div>
      </form>
    </ConsoleBioContext.Provider>
  );
}
