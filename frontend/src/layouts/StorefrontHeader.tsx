// [LAYER: UI]
import {
  Home,
  PackageSearch,
  ShoppingBag,
  ShoppingCart,
  Store,
  User,
} from "lucide-react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { AccessibilityMenu } from "@/components/ui/AccessibilityMenu";
import { LanguageSwitcher } from "@/components/ui/LanguageSwitcher";
import { useI18n } from "@/i18n/context";
import { resolveCdnImageUrl } from "@/lib/cdn";
import { cn } from "@/lib/format";
import { ROUTES, toCollectionSlug } from "@/lib/routes";
import type { CmsProductRecord, StorefrontBrandingConfig } from "@/types/galx";
import { StorefrontDesktopSearch } from "./StorefrontSearchControls";

export interface StorefrontNavItem {
  to: string;
  label: string;
  end?: boolean;
}

export function StorefrontHeader({
  slug,
  displayStoreName,
  branding,
  catalog,
  categories,
  cartCount,
  navItems,
  r18Active,
  r18MinAge,
  isAgeGated,
  onOpenCartDrawer,
}: {
  slug: string;
  displayStoreName: string;
  branding: StorefrontBrandingConfig;
  catalog: CmsProductRecord[];
  categories: string[];
  cartCount: number;
  navItems: StorefrontNavItem[];
  r18Active: boolean;
  r18MinAge: number;
  isAgeGated: boolean;
  onOpenCartDrawer: () => void;
}) {
  const { t } = useI18n();
  const location = useLocation();

  return (
    <header className="sticky top-0 z-20 border-b border-border bg-card/95 backdrop-blur">
      {/* Primary Amazon/Shopify-inspired Top Bar */}
      <div className="mx-auto flex h-12 max-w-7xl items-center justify-between gap-2 px-3 sm:h-14 sm:gap-3 sm:px-6">
        <Link
          to={ROUTES.storeRoot(slug)}
          className="flex min-w-0 shrink-0 items-center gap-2 rounded-md text-sm font-bold tracking-tight sm:text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          {branding.logoUrl ? (
            <img
              src={resolveCdnImageUrl(branding.logoUrl)}
              alt={displayStoreName}
              className="h-7 w-7 shrink-0 rounded-md border border-border object-cover"
            />
          ) : (
            <Store className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
          )}
          <span className="max-w-[140px] truncate sm:max-w-[220px]">{displayStoreName}</span>
          {r18Active && (
            <span className="shrink-0 rounded-full border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
              {r18MinAge}+
            </span>
          )}
        </Link>

        {/* Prominent Desktop Product Search Bar */}
        <div className="hidden min-w-0 flex-1 max-w-2xl md:block">
          <StorefrontDesktopSearch slug={slug} catalog={catalog} categories={categories} />
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <div className="flex items-center gap-1.5">
            <LanguageSwitcher compact align="end" />
            <div className="hidden sm:block">
              <AccessibilityMenu
                compact
                statementHref={ROUTES.storePage(slug, "accessibility")}
              />
            </div>
          </div>
          <NavLink
            to={ROUTES.storeTrack(slug)}
            className={({ isActive }) =>
              cn(
                "hidden lg:inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                isActive
                  ? "border-primary bg-accent text-accent-foreground"
                  : "border-border bg-background text-foreground hover:bg-muted",
              )
            }
          >
            <PackageSearch className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t("store.kb.orderLookupBtn")}</span>
          </NavLink>
          <NavLink
            to={ROUTES.storeAccount(slug)}
            aria-label={t("store.nav.accountAria")}
            className={({ isActive }) =>
              cn(
                "inline-flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors sm:h-9 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                isActive
                  ? "border-primary bg-accent text-accent-foreground"
                  : "border-border bg-background text-foreground hover:bg-muted",
              )
            }
          >
            <User className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">{t("store.nav.account")}</span>
          </NavLink>
          <button
            type="button"
            onClick={onOpenCartDrawer}
            aria-label={t("store.nav.cartAria", { count: cartCount })}
            className="relative inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground shadow-2xs hover:opacity-90 sm:h-9 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <ShoppingCart className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">{t("store.ext.cart")}</span>
            <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-primary-foreground/20 px-1.5 py-0.5 font-mono text-[11px] font-bold leading-none">
              {cartCount}
            </span>
          </button>
        </div>
      </div>

      {/* Mobile Prominent Search Bar */}
      <div className="border-t border-border/50 bg-card/80 px-3 py-1.5 sm:px-4 sm:py-2 md:hidden">
        <StorefrontDesktopSearch
          slug={slug}
          catalog={catalog}
          categories={categories}
          enableSlashShortcut={false}
        />
      </div>

      {/* Section Quick-Links & Category Bar */}
      <div className="border-t border-border/60 bg-background/85">
        <div className="mx-auto flex max-w-7xl items-center gap-2 overflow-x-auto scroll-smooth px-3 py-1.5 text-xs sm:px-6">
          <nav
            id="store-primary-nav"
            aria-label={t("store.nav.primaryNavAria")}
            className="flex shrink-0 items-center gap-1 font-medium"
          >
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isActive
                      ? "bg-accent text-accent-foreground font-semibold"
                      : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
                  )
                }
              >
                <span>{item.label}</span>
              </NavLink>
            ))}
          </nav>

          {!isAgeGated && (
            <nav
              aria-label={t("store.ext.quickCategoriesAria")}
              className="flex shrink-0 items-center gap-1.5"
            >
              {categories.length > 0 && (
                <>
                  <span className="mx-1 h-3.5 w-px shrink-0 bg-border" aria-hidden="true" />
                  {categories.slice(0, 6).map((cat) => {
                    const isActiveCat = location.pathname.includes(
                      `/collections/${toCollectionSlug(cat)}`,
                    );
                    return (
                      <Link
                        key={cat}
                        to={ROUTES.storeCollections(slug, cat)}
                        className={cn(
                          "shrink-0 rounded-full px-2.5 py-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          isActiveCat
                            ? "bg-accent font-semibold text-accent-foreground"
                            : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
                        )}
                      >
                        {cat}
                      </Link>
                    );
                  })}
                </>
              )}
              <span className="mx-1 h-3.5 w-px shrink-0 bg-border" aria-hidden="true" />
              <Link
                to={ROUTES.storeTrack(slug)}
                className="shrink-0 rounded-full px-2.5 py-1 text-muted-foreground hover:bg-muted/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t("store.kb.orderLookupBtn")}
              </Link>
              <Link
                to={ROUTES.storePage(slug, "faq")}
                className="shrink-0 rounded-full px-2.5 py-1 text-muted-foreground hover:bg-muted/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t("store.ext.helpPolicies")}
              </Link>
            </nav>
          )}
        </div>
      </div>
    </header>
  );
}

export function StorefrontMobileBottomNav({
  slug,
  cartCount,
  onOpenCartDrawer,
}: {
  slug: string;
  cartCount: number;
  onOpenCartDrawer: () => void;
}) {
  const { t } = useI18n();
  const thirdSlot = {
    to: ROUTES.storeTrack(slug),
    label: t("store.ext.nav.trackShort"),
    icon: PackageSearch,
  };
  const ThirdIcon = thirdSlot.icon;

  return (
    <nav
      aria-label={t("store.nav.mobileNavAria")}
      className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
    >
      <NavLink
        to={ROUTES.storeRoot(slug)}
        end
        className={({ isActive }) =>
          cn(
            "flex min-h-[56px] flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] font-medium",
            isActive ? "text-primary" : "text-muted-foreground",
          )
        }
      >
        <Home className="h-4 w-4" aria-hidden="true" />
        <span>{t("store.nav.home")}</span>
      </NavLink>
      <NavLink
        to={ROUTES.storeProducts(slug)}
        className={({ isActive }) =>
          cn(
            "flex min-h-[56px] flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] font-medium",
            isActive ? "text-primary" : "text-muted-foreground",
          )
        }
      >
        <ShoppingBag className="h-4 w-4" aria-hidden="true" />
        <span>{t("store.footer.shop")}</span>
      </NavLink>
      <NavLink
        to={thirdSlot.to}
        className={({ isActive }) =>
          cn(
            "flex min-h-[56px] flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] font-medium",
            isActive ? "text-primary" : "text-muted-foreground",
          )
        }
      >
        <ThirdIcon className="h-4 w-4" aria-hidden="true" />
        <span>{thirdSlot.label}</span>
      </NavLink>
      <NavLink
        to={ROUTES.storeAccount(slug)}
        className={({ isActive }) =>
          cn(
            "flex min-h-[56px] flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] font-medium",
            isActive ? "text-primary" : "text-muted-foreground",
          )
        }
      >
        <User className="h-4 w-4" aria-hidden="true" />
        <span>{t("store.nav.account")}</span>
      </NavLink>
      <button
        type="button"
        onClick={onOpenCartDrawer}
        aria-label={t("store.nav.cartAria", { count: cartCount })}
        className="flex min-h-[56px] flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] font-medium text-muted-foreground hover:text-foreground cursor-pointer"
      >
        <span className="relative">
          <ShoppingCart className="h-4 w-4" aria-hidden="true" />
          {cartCount > 0 && (
            <span className="absolute -end-2.5 -top-1.5 inline-flex min-w-[16px] items-center justify-center rounded-full bg-primary px-1 text-[9px] font-bold leading-4 text-primary-foreground">
              {cartCount > 99 ? "99+" : cartCount}
            </span>
          )}
        </span>
        <span>{t("store.ext.cart")}</span>
      </button>
    </nav>
  );
}
