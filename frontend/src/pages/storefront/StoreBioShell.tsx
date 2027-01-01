// [LAYER: UI]
import { createContext, useCallback, useContext, useEffect, useMemo, useRef } from "react";
import {
  ChevronLeft,
  Layers,
  QrCode,
  ShoppingBag,
  Sparkles,
  Store,
} from "lucide-react";
import {
  Link,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { AccessibilityMenu } from "@/components/ui/AccessibilityMenu";
import { LanguageSwitcher } from "@/components/ui/LanguageSwitcher";
import { BioCheckoutDock } from "@/components/storefront/BioCheckoutDock";
import { useI18n } from "@/i18n/context";
import { useStorefront } from "@/layouts/StorefrontLayout";
import {
  getBundleEligibleProducts,
  normalizeBioConfig,
  resolveFeaturedBioProducts,
} from "@/lib/bio-commerce";
import { resolveCdnImageUrl } from "@/lib/cdn";
import { cn } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import { formatBioHandle, sanitizeExternalUrl } from "@/lib/socials";
import { useBioCartKernel } from "@/lib/use-bio-cart-kernel";
import type {
  BioPageConfig,
  CmsProductRecord,
  SocialLinkItem,
} from "@/types/galx";

export type BioAppSection = "shop" | "item" | "drop" | "bag" | "share";

export function resolveStoreBioSection(pathname: string): BioAppSection {
  const clean = pathname.replace(/\/+$/, "");
  if (/\/bio\/item\/[^/]+$/.test(clean)) return "item";
  if (/\/bio\/drop$/.test(clean)) return "drop";
  if (/\/bio\/bag$/.test(clean)) return "bag";
  if (/\/bio\/share$/.test(clean)) return "share";
  return "shop";
}

export interface StoreBioShellContextValue {
  slug: string;
  bio: BioPageConfig;
  headline: string;
  handle: string;
  bioCopy: string;
  avatarSrc?: string;
  storeCurrency: string;
  activeCatalog: CmsProductRecord[];
  featuredProducts: CmsProductRecord[];
  bundleEligible: CmsProductRecord[];
  socials: (SocialLinkItem & { href: string | null })[];
  categoryCounts: { name: string; count: number }[];
  cartQtyByProduct: Map<string, number>;
  cartItemCount: number;
  activeSection: BioAppSection;
  kernel: ReturnType<typeof useBioCartKernel>;
  goToBioCheckout: () => Promise<void>;
}

const StoreBioShellContext = createContext<StoreBioShellContextValue | null>(null);

export function useStoreBioShell(): StoreBioShellContextValue {
  const ctx = useContext(StoreBioShellContext);
  if (!ctx) {
    throw new Error("useStoreBioShell must be used inside StoreBioShell");
  }
  return ctx;
}

export function StoreBioShell() {
  const {
    slug,
    branding,
    catalog,
    cart,
    categories,
    setCartDirect,
    refreshCart,
  } = useStorefront();
  const { t } = useI18n();
  const location = useLocation();
  const navigate = useNavigate();

  const bio = useMemo(() => normalizeBioConfig(branding.bio), [branding.bio]);
  const headline = bio.headline || branding.storeName || slug;
  const handle = formatBioHandle(bio.handle, slug);
  const bioCopy = bio.bio || branding.tagline;
  const avatarSrc = bio.avatarUrl || branding.logoUrl;
  const storeCurrency = branding.currency || "USD";

  const activeCatalog = useMemo(
    () => catalog.filter((p) => p.active !== false),
    [catalog],
  );

  const featuredProducts = useMemo(
    () => resolveFeaturedBioProducts(activeCatalog, bio.featuredProductIds),
    [activeCatalog, bio.featuredProductIds],
  );

  const bundleEligible = useMemo(
    () => getBundleEligibleProducts(featuredProducts),
    [featuredProducts],
  );

  const socials = useMemo(
    () =>
      (branding.socials ?? [])
        .map((s) => ({ ...s, href: sanitizeExternalUrl(s.url) }))
        .filter((s) => Boolean(s.href)),
    [branding.socials],
  );

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of activeCatalog) {
      const cat = item.category?.trim();
      if (cat) counts.set(cat, (counts.get(cat) ?? 0) + 1);
    }
    return categories
      .map((cat) => ({ name: cat, count: counts.get(cat) ?? 0 }))
      .filter((c) => c.count > 0);
  }, [activeCatalog, categories]);

  const cartQtyByProduct = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of cart?.items ?? []) {
      map.set(item.product_id, (map.get(item.product_id) ?? 0) + item.quantity);
    }
    return map;
  }, [cart]);

  const cartItemCount = useMemo(
    () => (cart?.items ?? []).reduce((sum, item) => sum + item.quantity, 0),
    [cart],
  );

  const kernel = useBioCartKernel({
    slug,
    cart,
    setCartDirect,
    refreshCart,
    currency: storeCurrency,
  });

  const activeSection = resolveStoreBioSection(location.pathname);
  const isSubPage = activeSection !== "shop";

  // Native mobile-app scroll restoration: preserve /bio scroll offset across item/bag/drop visits
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const shopScrollTopRef = useRef<number>(0);
  const prevSectionRef = useRef<BioAppSection>(activeSection);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    if (activeSection === "shop" && prevSectionRef.current !== "shop") {
      el.scrollTop = shopScrollTopRef.current;
    } else if (activeSection !== "shop") {
      el.scrollTop = 0;
    }
    prevSectionRef.current = activeSection;
  }, [activeSection, location.pathname]);

  const goToBioCheckout = useCallback(async () => {
    const prep = await kernel.prepareCheckout();
    if (prep.ready) {
      navigate(`${ROUTES.storeCheckout(slug)}?from=bio`);
    }
  }, [kernel, navigate, slug]);

  const subPageTitle =
    activeSection === "bag"
      ? t("store.cart.drawerTitle")
      : activeSection === "drop"
        ? t("store.ext.bio.dropKitTitle")
        : activeSection === "share"
          ? t("store.bio.tapShare")
          : activeSection === "item"
            ? t("store.ext.bio.itemDetailsTitle")
            : headline;

  // Show persistent floating express checkout pill on shop & share routes (item, bag, drop have their own dedicated primary action bars)
  const showFloatingDock =
    cartItemCount > 0 && (activeSection === "shop" || activeSection === "share");

  const contextValue = useMemo<StoreBioShellContextValue>(
    () => ({
      slug,
      bio,
      headline,
      handle,
      bioCopy,
      avatarSrc,
      storeCurrency,
      activeCatalog,
      featuredProducts,
      bundleEligible,
      socials,
      categoryCounts,
      cartQtyByProduct,
      cartItemCount,
      activeSection,
      kernel,
      goToBioCheckout,
    }),
    [
      slug,
      bio,
      headline,
      handle,
      bioCopy,
      avatarSrc,
      storeCurrency,
      activeCatalog,
      featuredProducts,
      bundleEligible,
      socials,
      categoryCounts,
      cartQtyByProduct,
      cartItemCount,
      activeSection,
      kernel,
      goToBioCheckout,
    ],
  );

  return (
    <StoreBioShellContext.Provider value={contextValue}>
      <div className="flex min-h-0 flex-1 flex-col bg-background">
        {/* Native-App Sticky Top Header */}
        <header className="sticky top-0 z-20 shrink-0 border-b border-border bg-card/95 backdrop-blur">
          <div className="mx-auto flex h-13 w-full max-w-2xl items-center justify-between gap-2 px-3 sm:px-4">
            <div className="flex min-w-0 items-center gap-2">
              {isSubPage ? (
                <Link
                  to={ROUTES.storeBio(slug)}
                  aria-label={t("store.ext.bio.backToBio")}
                  className="inline-flex h-10 items-center gap-1 rounded-xl px-2 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <ChevronLeft className="h-4 w-4 shrink-0 rtl:rotate-180" aria-hidden="true" />
                  <span className="truncate">{subPageTitle}</span>
                </Link>
              ) : (
                <Link
                  to={ROUTES.storeBio(slug)}
                  className="flex min-w-0 items-center gap-2 rounded-xl py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {avatarSrc ? (
                    <img
                      src={resolveCdnImageUrl(avatarSrc)}
                      alt=""
                      className="h-8 w-8 shrink-0 rounded-full border border-border object-cover"
                    />
                  ) : (
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                      {headline.slice(0, 2).toUpperCase()}
                    </span>
                  )}
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-bold leading-tight text-foreground">
                      {headline}
                    </span>
                    {handle && (
                      <span className="block truncate font-mono text-[11px] leading-tight text-muted-foreground">
                        {handle}
                      </span>
                    )}
                  </span>
                </Link>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <LanguageSwitcher compact align="end" />
              <AccessibilityMenu
                compact
                statementHref={ROUTES.storePage(slug, "accessibility")}
              />
              <Link
                to={ROUTES.storeBioShare(slug)}
                aria-label={t("store.bio.tapShare")}
                className={cn(
                  "inline-flex h-10 w-10 items-center justify-center rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  activeSection === "share"
                    ? "border-primary bg-accent text-primary"
                    : "border-border bg-background text-foreground hover:bg-muted",
                )}
              >
                <QrCode className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                to={ROUTES.storeBioBag(slug)}
                aria-label={t("store.nav.cart", { count: cartItemCount })}
                className={cn(
                  "inline-flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  activeSection === "bag" || cartItemCount > 0
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-foreground hover:bg-muted",
                )}
              >
                <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                <span>{cartItemCount}</span>
              </Link>
            </div>
          </div>
        </header>

        {/* Scrollable Mobile-App Viewport */}
        <div
          ref={scrollContainerRef}
          onScroll={(e) => {
            if (activeSection === "shop") {
              shopScrollTopRef.current = e.currentTarget.scrollTop;
            }
          }}
          className={cn(
            "flex-1 overflow-y-auto px-3 py-4 sm:px-4",
            showFloatingDock
              ? "pb-[calc(9.5rem+env(safe-area-inset-bottom))]"
              : "pb-[calc(5.25rem+env(safe-area-inset-bottom))]",
          )}
        >
          <div className="mx-auto w-full max-w-2xl">
            <Outlet />
          </div>
        </div>

        {/* Floating Express Checkout Pill Dock (Zero Drawer/Modal Overlap) */}
        {showFloatingDock && (
          <BioCheckoutDock
            slug={slug}
            cart={cart}
            catalog={activeCatalog}
            currency={storeCurrency}
            checkoutCtaLabel={bio.quickCheckoutCta}
            freeShippingThresholdCents={bio.freeShippingThresholdCents}
            appliedPromo={kernel.appliedPromo}
            isSyncing={kernel.isAnyPending}
            checkoutBusy={kernel.checkoutBusy}
            onCheckout={() => void goToBioCheckout()}
          />
        )}

        {/* Native Mobile-App Bottom Tab Bar */}
        <nav
          aria-label={t("store.ext.bio.appNavAria")}
          className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
        >
          <div className="mx-auto grid h-14 w-full max-w-2xl grid-cols-5 items-center px-1">
            <NavLink
              to={ROUTES.storeBio(slug)}
              end
              className={({ isActive }) =>
                cn(
                  "flex h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isActive ? "text-primary" : "text-muted-foreground hover:text-foreground",
                )
              }
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span className="truncate">{t("store.footer.shop")}</span>
            </NavLink>

            <NavLink
              to={ROUTES.storeBioDrop(slug)}
              className={({ isActive }) =>
                cn(
                  "flex h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isActive ? "text-primary" : "text-muted-foreground hover:text-foreground",
                )
              }
            >
              <Layers className="h-4 w-4" aria-hidden="true" />
              <span className="truncate">{t("store.ext.bio.navDrop")}</span>
            </NavLink>

            <NavLink
              to={ROUTES.storeBioBag(slug)}
              className={({ isActive }) =>
                cn(
                  "relative flex h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isActive ? "text-primary" : "text-muted-foreground hover:text-foreground",
                )
              }
            >
              <span className="relative">
                <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                {cartItemCount > 0 && (
                  <span className="absolute -end-2.5 -top-1.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold tabular-nums text-primary-foreground">
                    {cartItemCount > 99 ? "99+" : cartItemCount}
                  </span>
                )}
              </span>
              <span className="truncate">{t("store.ext.cart")}</span>
            </NavLink>

            <NavLink
              to={ROUTES.storeBioShare(slug)}
              className={({ isActive }) =>
                cn(
                  "flex h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isActive ? "text-primary" : "text-muted-foreground hover:text-foreground",
                )
              }
            >
              <QrCode className="h-4 w-4" aria-hidden="true" />
              <span className="truncate">{t("store.ext.bio.navPass")}</span>
            </NavLink>

            <Link
              to={ROUTES.storeRoot(slug)}
              className="flex h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Store className="h-4 w-4" aria-hidden="true" />
              <span className="truncate">{t("store.ext.storefront")}</span>
            </Link>
          </div>
        </nav>
      </div>
    </StoreBioShellContext.Provider>
  );
}
