// [LAYER: UI]
import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  ArrowRight,
  Compass,
  Copy,
  ExternalLink,
  Home,
  Keyboard,
  Moon,
  Plus,
  Search,
  Shield,
  Store,
  Sun,
} from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { canAccessAdminRoute, hasAdminSurfaceAccess } from "@/lib/admin-access";
import { canCreateStore } from "@/lib/tenant-access";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/format";

type EditorialArticleEntry =
  (typeof import("@/data/editorialFallback").FALLBACK_EDITORIAL_ARTICLES)[number];
import { isConsoleRouteEnabled } from "@/lib/console-apps";
import { parseStorefrontConfig } from "@/lib/storefront-config";
import {
  ALL_ADMIN_NAV_ITEMS,
  ALL_CONSOLE_NAV_ITEMS,
  openCreateStoreModal,
} from "@/lib/navigation";
import { ROUTES } from "@/lib/routes";
import { useFocusTrap } from "@/lib/use-focus-trap";
import {
  CONSOLE_SHORTCUT_BY_ROUTE,
  filterAndRankPaletteItems,
  readRecentPaths,
  recordRecentPath,
  SCOPE_OPTIONS,
  type PaletteItem,
  type PaletteScope,
} from "./command-palette-model";
import { openKeyboardShortcuts } from "./KeyboardShortcutsModal";

export { CommandTriggerButton, openCommandPalette } from "./CommandTriggerButton";

let cachedEditorialArticles: EditorialArticleEntry[] | null = null;

export function CommandPalette({
  defaultOpen = false,
}: {
  defaultOpen?: boolean;
} = {}) {
  const { t } = useI18n();
  const { toast } = useToast();
  const { settings, principal, stores, activeStore, ensureStoresLoaded, selectStore, updateSettings } =
    useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(defaultOpen);
  const [editorialArticles, setEditorialArticles] = useState<EditorialArticleEntry[]>(
    () => cachedEditorialArticles ?? [],
  );
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<PaletteScope>("all");
  const [activeIndex, setActiveIndex] = useState(0);
  const [recentPaths, setRecentPaths] = useState<string[]>([]);
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listboxId = useId();

  useFocusTrap(dialogRef, {
    active: open,
    onEscape: () => setOpen(false),
  });

  useEffect(() => {
    recordRecentPath(location.pathname);
    setRecentPaths(readRecentPaths());
  }, [location.pathname]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
        return;
      }
      if (!e.metaKey && !e.ctrlKey && !e.altKey && e.key === "/") {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName?.toLowerCase();
        if (
          tag === "input" ||
          tag === "textarea" ||
          tag === "select" ||
          target?.isContentEditable ||
          document.querySelector('[role="dialog"], [role="alertdialog"]')
        ) {
          return;
        }
        e.preventDefault();
        setOpen(true);
      }
    }
    function handleOpenEvent() {
      setOpen(true);
    }
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("galx:open-command-palette", handleOpenEvent);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("galx:open-command-palette", handleOpenEvent);
    };
  }, []);

  useEffect(() => {
    if (open) {
      setQuery("");
      setScope("all");
      setActiveIndex(0);
      window.requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  // Lazy-load the 160 KB editorial article catalog only when the user actually opens the Command Palette.
  useEffect(() => {
    if (!open || cachedEditorialArticles !== null) return;
    let cancelled = false;
    void import("@/data/editorialFallback")
      .then((mod) => {
        cachedEditorialArticles = mod.FALLBACK_EDITORIAL_ARTICLES;
        if (!cancelled) setEditorialArticles(mod.FALLBACK_EDITORIAL_ARTICLES);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (open && principal) {
      void ensureStoresLoaded();
    }
  }, [open, principal, ensureStoresLoaded]);

  const allItems = useMemo<PaletteItem[]>(() => {
    const items: PaletteItem[] = [];
    const go = (to: string) => {
      setOpen(false);
      navigate(to);
    };
    const isDark = settings.themeMode === "dark";
    const liveSlug = activeStore?.published?.slug;

    items.push(
      {
        id: "landing-home",
        routePath: ROUTES.home,
        title: "GALX Home & Micro-Site Showcase",
        subtitle: "Public SaaS landing page, live sandbox & pricing",
        section: "Navigation",
        keywords: "home landing marketing showcase pricing preview",
        onSelect: () => go(ROUTES.home),
        kind: "route",
      },
      {
        id: "public-alternatives",
        routePath: ROUTES.alternatives,
        title: "GALXAI Alternatives & Comparisons",
        subtitle: "Compare vs OpenRouter, LiteLLM, Shopify, Etsy, Gumroad & more",
        section: "Navigation",
        keywords: "alternatives compare vs openrouter shopify etsy gumroad litellm",
        onSelect: () => go(ROUTES.alternatives),
        kind: "route",
      },
      {
        id: "public-blog",
        routePath: ROUTES.blog,
        title: "GALXAI Engineering & Commerce Blog",
        subtitle: "Benchmarks, JoyRide architecture, TCO studies & guides",
        section: "Navigation",
        keywords: "blog engineering benchmarks articles joyride heav3ns-press",
        onSelect: () => go(ROUTES.blog),
        kind: "route",
      },
      {
        id: "public-discover",
        routePath: ROUTES.discover,
        title: "Discover Marketplace & Storefronts",
        subtitle: "Browse independent stores, products & micro-apps",
        section: "Navigation",
        keywords: "discover marketplace stores products microapps",
        onSelect: () => go(ROUTES.discover),
        kind: "route",
      },
    );

    for (const entry of editorialArticles) {
      items.push({
        id: `editorial-${entry.slug}`,
        routePath: entry.canonical_path,
        title: entry.title,
        subtitle: entry.kind === "alternative" ? `Comparison · ${entry.category}` : `Blog · ${entry.category}`,
        section: entry.kind === "alternative" ? "Comparisons" : "Blog Articles",
        keywords: `${entry.competitor_name ?? ""} ${entry.category} ${entry.tags.join(" ")}`,
        onSelect: () => go(entry.canonical_path),
        kind: "route",
      });
    }

    if (!principal) {
      items.push({
        id: "auth-signin",
        title: "Sign In or Create Micro-Site Workspace",
        subtitle: "/console/auth",
        section: "Navigation",
        keywords: "login signup auth register workspace claim",
        onSelect: () => go(ROUTES.consoleAuth),
        kind: "route",
      });
    }

    const isStorefrontSurface = location.pathname.startsWith("/store/");
    const pathSlug = isStorefrontSurface ? location.pathname.split("/")[2] || "" : "";
    const activeShopSlug = pathSlug ? decodeURIComponent(pathSlug) : liveSlug;

    if (!isStorefrontSurface && stores.length > 0) {
      for (const s of stores) {
        const val = s.published?.slug || s.app_id;
        const isCurrent = s.app_id === activeStore?.app_id;
        items.push({
          id: `switch-store-${s.app_id}`,
          title: isCurrent ? `${s.name} (Active Store)` : `Switch to Store: ${s.name}`,
          subtitle: s.published?.slug ? `Live · /store/${s.published.slug}` : "Draft storefront",
          section: "Switch Store",
          keywords: `store switch workspace ${s.name} ${val}`,
          onSelect: () => {
            selectStore(val);
            setOpen(false);
            toast({ kind: "info", title: t("ui.cmd.switchedStore", { name: s.name }) });
            if (!location.pathname.startsWith("/console")) {
              navigate(ROUTES.consoleOverview);
            }
          },
          kind: "store",
        });
      }
    }

    if (activeShopSlug) {
      const shopSec = isStorefrontSurface ? "Shop This Store" : "Active Storefront";
      const shopEntries: Array<[string, string, string, string]> = [
        ["store-live-home", isStorefrontSurface ? t("store.nav.home") : `${t("console.openStorefront")} (${activeShopSlug})`, ROUTES.storeRoot(activeShopSlug), `store storefront shop live ${activeShopSlug}`],
        ["store-live-products", t("store.footer.allProducts"), ROUTES.storeProducts(activeShopSlug), `catalog products items shop ${activeShopSlug}`],
        ["store-live-collections", t("store.footer.collections"), ROUTES.storeCollections(activeShopSlug), `collections categories sets shop ${activeShopSlug}`],
        ["store-live-apps", t("store.nav.apps"), ROUTES.storeApps(activeShopSlug), `apps microapps sandbox webgl interactive ${activeShopSlug}`],
        ["store-live-ebooks", t("store.footer.ebooksReader"), ROUTES.storeEbooks(activeShopSlug), `ebooks books reader zine comics ${activeShopSlug}`],
        ["store-live-messages", t("store.nav.messages"), ROUTES.storeMessages(activeShopSlug), `messages dm membership tiers ${activeShopSlug}`],
        ["store-live-media", t("store.footer.audioVideo"), ROUTES.storeMedia(activeShopSlug), `music video audio albums playlists ${activeShopSlug}`],
        ["store-live-cart", t("store.footer.shoppingCart"), ROUTES.storeCart(activeShopSlug), `cart bag checkout ${activeShopSlug}`],
      ];
      for (const [id, title, route, keywords] of shopEntries) {
        items.push({ id, title, subtitle: route, section: shopSec, keywords, onSelect: () => go(route), kind: "storefront" });
      }
      items.push(
        {
          id: "store-live-track",
          title: "Track Order",
          subtitle: ROUTES.storeTrack(activeShopSlug),
          section: isStorefrontSurface ? "Shop This Store" : "Active Storefront",
          keywords: `track shipping delivery order status ${activeShopSlug}`,
          onSelect: () => go(ROUTES.storeTrack(activeShopSlug)),
          kind: "storefront",
        },
        {
          id: "store-live-bio",
          title: isStorefrontSurface ? "Link-in-Bio & Socials" : `Storefront Link-in-Bio (${activeShopSlug})`,
          subtitle: ROUTES.storeBio(activeShopSlug),
          section: isStorefrontSurface ? "Shop This Store" : "Active Storefront",
          keywords: `bio links nfc social ${activeShopSlug}`,
          onSelect: () => go(ROUTES.storeBio(activeShopSlug)),
          kind: "storefront",
        },
      );
    }

    if (!isStorefrontSurface) {
      const activeStoreCfg = parseStorefrontConfig(activeStore ?? null);
      for (const entry of ALL_CONSOLE_NAV_ITEMS) {
        if (!isConsoleRouteEnabled(entry.to, activeStoreCfg)) continue;
        const label = entry.labelKey
          ? t(entry.labelKey) || entry.fallbackLabel
          : entry.fallbackLabel;
        items.push({
          id: `console-${entry.to}`,
          routePath: entry.to,
          title: label,
          subtitle: `Console · ${entry.group}`,
          section: "Merchant Console",
          keywords: `${label} ${entry.group} ${entry.keywords.join(" ")} ${entry.to}`,
          shortcut: CONSOLE_SHORTCUT_BY_ROUTE[entry.to],
          onSelect: () => go(entry.to),
          kind: "route",
        });
      }

      items.push(
        {
          id: "console-overview-checklist",
          title: "Store Launch Checklist & Overview",
          subtitle: "Console · Store health, alerts & next launch step",
          section: "Merchant Console",
          keywords: "overview launch checklist setup store health",
          onSelect: () => go(ROUTES.consoleOverview),
          kind: "route",
        },
        {
          id: "console-billing-payouts",
          title: "Stripe Connect Payouts",
          subtitle: "Billing · Bank verification, deposit status & Express dashboard",
          section: "Merchant Console",
          keywords: "stripe bank payouts express connect deposit verification money",
          onSelect: () => go(ROUTES.consoleBillingSection("payouts")),
          kind: "route",
        },
        {
          id: "console-billing-plans",
          title: "Plans & Subscription Tiers",
          subtitle: "Billing · Compare fees, store quotas & upgrade plan",
          section: "Merchant Console",
          keywords: "plan upgrade subscription starter growth pro enterprise pricing",
          onSelect: () => go(ROUTES.consoleBillingSection("plans")),
          kind: "route",
        },
        {
          id: "console-add-product",
          title: "Add New Product",
          subtitle: "Console · Guided Listing Builder",
          section: "Merchant Console",
          keywords: "new product create item listing sku price",
          onSelect: () => go(ROUTES.consoleProductNew),
          kind: "route",
        },
        {
          id: "console-orders-unfulfilled",
          title: "Unfulfilled Orders Queue",
          subtitle: "Console · Orders Ready to Ship",
          section: "Merchant Console",
          keywords: "unfulfilled orders ship pending tracking fulfill",
          onSelect: () => go(`${ROUTES.consoleOrders}?status=unfulfilled`),
          kind: "route",
        },
        {
          id: "console-products-low-stock",
          title: "Low Stock Products",
          subtitle: "Console · Inventory Alerts",
          section: "Merchant Console",
          keywords: "low stock inventory reorder alert products",
          onSelect: () => go(`${ROUTES.consoleProducts}?filter=low_stock`),
          kind: "route",
        },
        {
          id: "console-messages-outreach",
          title: "Customer Outreach Campaigns & Playbooks",
          subtitle: "Marketing & Outreach · Welcome, Follow-ups, VIP Drops",
          section: "Merchant Console",
          keywords: "outreach campaigns playbooks marketing broadcast welcome abandoned cart vip",
          onSelect: () => go(`${ROUTES.consoleMessages}?tab=outreach`),
          kind: "route",
        },
        {
          id: "console-messages-macros",
          title: "Quick Replies & Messenger Widget",
          subtitle: "Marketing & Outreach · Canned responses & online presence",
          section: "Merchant Console",
          keywords: "macros quick replies canned responses widget presence intercom tawk",
          onSelect: () => go(`${ROUTES.consoleMessages}?tab=macros`),
          kind: "route",
        },
        {
          id: "console-settings-discounts",
          title: "Discount & Promo Codes",
          subtitle: "Console · Settings & Promotions",
          section: "Merchant Console",
          keywords: "discount promo coupon sale codes",
          onSelect: () => go(ROUTES.consoleSettingsSection("discounts")),
          kind: "route",
        },
        {
          id: "console-settings-team",
          title: "Team & Staff Access",
          subtitle: "Console · Settings & Permissions",
          section: "Merchant Console",
          keywords: "team staff roles permissions invite",
          onSelect: () => go(ROUTES.consoleSettingsSection("team")),
          kind: "route",
        },
      );

      if (hasAdminSurfaceAccess(principal)) {
        for (const entry of ALL_ADMIN_NAV_ITEMS) {
          if (!canAccessAdminRoute(principal, entry.to)) continue;
          const label = entry.labelKey
            ? t(entry.labelKey) || entry.fallbackLabel
            : entry.fallbackLabel;
          items.push({
            id: `admin-${entry.to}`,
            routePath: entry.to,
            title: `${label} (Admin)`,
            subtitle: `Platform Admin · ${entry.group}`,
            section: "Platform Administration",
            keywords: `admin ${label} ${entry.group} ${entry.keywords.join(" ")} ${entry.to}`,
            onSelect: () => go(entry.to),
            kind: "route",
          });
        }
        if (canAccessAdminRoute(principal, ROUTES.adminAudit)) {
          items.push({
            id: "admin-security-telemetry",
            routePath: `${ROUTES.adminAudit}?tab=telemetry`,
            title: "Security Telemetry & Circuit Breaker (Admin)",
            subtitle: "Platform Admin · Abuse Intelligence & Rate-Limit Health",
            section: "Platform Administration",
            keywords:
              "admin security telemetry circuit breaker abuse intelligence iron citadel rate limit lockout checkout fairness admission bulkhead queue",
            onSelect: () => go(`${ROUTES.adminAudit}?tab=telemetry`),
            kind: "route",
          });
        }
        if (canAccessAdminRoute(principal, ROUTES.adminUsers)) {
          items.push({
            id: "admin-account-containment",
            routePath: ROUTES.adminUsers,
            title: "Account Containment & Session Revocation (Admin)",
            subtitle: "Platform Admin · Suspend, Restrict & Revoke Sessions",
            section: "Platform Administration",
            keywords:
              "admin containment suspend restrict revoke sessions users security",
            onSelect: () => go(ROUTES.adminUsers),
            kind: "route",
          });
        }
      }

      if (canCreateStore(principal)) {
        items.push({
          id: "action-create-store",
          title: "Create New Store",
          subtitle: "Open the storefront creation wizard in Console",
          section: "Quick Actions",
          keywords: "new store create workspace storefront",
          onSelect: () => {
            setOpen(false);
            if (!location.pathname.startsWith("/console")) {
              navigate(ROUTES.consoleOverview);
            }
            window.setTimeout(() => openCreateStoreModal(), 50);
          },
          kind: "action",
        });
      }
    }

    if (activeShopSlug) {
      items.push({
        id: "action-copy-storefront-url",
        title: `Copy Live Storefront Link (/${activeShopSlug})`,
        subtitle: `${window.location.origin}${ROUTES.storeRoot(activeShopSlug)}`,
        section: "Quick Actions",
        keywords: "copy link share url storefront",
        onSelect: () => {
          const url = `${window.location.origin}${ROUTES.storeRoot(activeShopSlug)}`;
          void navigator.clipboard?.writeText(url).catch(() => undefined);
          toast({ kind: "success", title: "Storefront link copied", description: url });
          setOpen(false);
        },
        kind: "action",
      });
    }

    items.push(
      {
        id: "action-theme",
        title: isDark ? "Switch to Light Mode" : "Switch to Dark Mode",
        subtitle: "Toggle interface appearance across all GALX surfaces",
        section: "Quick Actions",
        keywords: "theme dark light mode appearance contrast",
        onSelect: () => {
          updateSettings({ themeMode: isDark ? "light" : "dark" });
          setOpen(false);
        },
        kind: "action",
      },
      {
        id: "action-shortcuts",
        title: "Keyboard Shortcuts Reference (?)",
        subtitle: "View navigation and command shortcuts",
        section: "Quick Actions",
        keywords: "keyboard shortcuts help keybindings ?",
        onSelect: () => {
          setOpen(false);
          openKeyboardShortcuts();
        },
        kind: "action",
      },
    );

    return items;
  }, [
    activeStore?.app_id,
    activeStore?.published?.slug,
    editorialArticles,
    location.pathname,
    navigate,
    principal,
    selectStore,
    settings.themeMode,
    stores,
    t,
    toast,
    updateSettings,
  ]);

  const scopedItems = useMemo(() => {
    if (scope === "all") return allItems;
    if (scope === "route") return allItems.filter((i) => i.kind === "route" || i.kind === "storefront");
    return allItems.filter((i) => i.kind === scope);
  }, [allItems, scope]);

  const filteredItems = useMemo(() => {
    const canAdmin = hasAdminSurfaceAccess(principal);
    const filteredRecent = recentPaths.filter(
      (p) => !p.startsWith("/galx/admin") || (canAdmin && canAccessAdminRoute(principal, p)),
    );
    return filterAndRankPaletteItems(scopedItems, query, filteredRecent);
  }, [scopedItems, query, recentPaths, principal]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, scope]);

  useEffect(() => {
    itemRefs.current[activeIndex]?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  if (!open) return null;

  const clampedIndex = Math.min(activeIndex, Math.max(0, filteredItems.length - 1));
  const activeOptionId = filteredItems[clampedIndex]
    ? `${listboxId}-opt-${filteredItems[clampedIndex].id}`
    : undefined;

  function handleInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) =>
        filteredItems.length > 0 ? (prev + 1) % filteredItems.length : 0,
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) =>
        filteredItems.length > 0
          ? (prev - 1 + filteredItems.length) % filteredItems.length
          : 0,
      );
    } else if (e.key === "Home") {
      e.preventDefault();
      setActiveIndex(0);
    } else if (e.key === "End" && filteredItems.length > 0) {
      e.preventDefault();
      setActiveIndex(filteredItems.length - 1);
    } else if (e.key === "Enter" && filteredItems[clampedIndex]) {
      e.preventDefault();
      filteredItems[clampedIndex].onSelect();
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 pt-[12vh] backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t("ui.cmd.aria")}
        tabIndex={-1}
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-border bg-card shadow-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <div className="flex items-center gap-2.5 border-b border-border px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <input
            ref={inputRef}
            id="cmd-palette-search"
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls={listboxId}
            aria-activedescendant={activeOptionId}
            aria-autocomplete="list"
            aria-label={t("ui.cmd.searchAria")}
            placeholder={t("ui.cmd.placeholder")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleInputKeyDown}
            className="h-8 w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-0"
          />
          <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
            ESC
          </kbd>
        </div>

        <div
          role="group"
          aria-label={t("ui.cmd.filterAria")}
          className="flex flex-wrap items-center gap-1.5 border-b border-border/70 bg-background-lighter/60 px-4 py-2"
        >
          {SCOPE_OPTIONS.map((opt) => {
            const scopeLabel =
              opt.id === "all"
                ? t("common.all")
                : opt.id === "route"
                  ? t("ui.cmd.scopeRoutes")
                  : opt.id === "store"
                    ? t("ui.cmd.scopeStores")
                    : t("ui.cmd.scopeActions");
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={scope === opt.id}
                onClick={() => setScope(opt.id)}
                className={cn(
                  "rounded-md px-2.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  scope === opt.id
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted/70 text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                {scopeLabel}
              </button>
            );
          })}
        </div>

        <div
          id={listboxId}
          role="listbox"
          aria-label={t("ui.cmd.resultsAria")}
          className="max-h-[56vh] overflow-y-auto p-2"
        >
          {filteredItems.length === 0 ? (
            <div className="py-10 text-center text-xs text-muted-foreground">
              {t("ui.cmd.noMatches", { query })}
            </div>
          ) : (
            <div className="space-y-1">
              {filteredItems.map((item, idx) => {
                const isSelected = idx === clampedIndex;
                const prevSection = idx > 0 ? filteredItems[idx - 1].section : null;
                const showSectionHeader = item.section !== prevSection;
                return (
                  <div key={item.id}>
                    {showSectionHeader && (
                      <div className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                        {item.section}
                      </div>
                    )}
                    <button
                      ref={(el) => {
                        itemRefs.current[idx] = el;
                      }}
                      id={`${listboxId}-opt-${item.id}`}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={item.onSelect}
                      className={cn(
                        "flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-start transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        isSelected
                          ? "bg-accent text-accent-foreground"
                          : "text-foreground hover:bg-muted/60",
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground">
                          {item.id === "landing-home" ? (
                            <Home className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : item.id === "action-theme" ? (
                            settings.themeMode === "dark" ? (
                              <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                            )
                          ) : item.id === "action-create-store" ? (
                            <Plus className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                          ) : item.id === "action-copy-storefront-url" ? (
                            <Copy className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                          ) : item.id === "action-shortcuts" ? (
                            <Keyboard className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                          ) : item.kind === "store" ? (
                            <ArrowLeftRight className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                          ) : item.kind === "storefront" ? (
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : item.subtitle.startsWith("Platform Admin") ? (
                            <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : item.subtitle.startsWith("Console") ? (
                            <Store className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold">{item.title}</div>
                          <div className="truncate text-[11px] text-muted-foreground">
                            {item.subtitle}
                          </div>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {item.shortcut && item.shortcut.length > 0 && (
                          <span className="hidden items-center gap-0.5 sm:inline-flex">
                            {item.shortcut.map((k) => (
                              <kbd
                                key={k}
                                className="rounded border border-border bg-muted/70 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground"
                              >
                                {k}
                              </kbd>
                            ))}
                          </span>
                        )}
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 opacity-60 rtl:rotate-180" aria-hidden="true" />
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-border bg-background-lighter px-4 py-2 text-[11px] text-muted-foreground">
          <div className="flex items-center gap-3">
            <span>{t("ui.cmd.navHint")}</span>
            <span>{t("ui.cmd.openHint")}</span>
            <span>{t("ui.cmd.closeHint")}</span>
          </div>
          <span className="font-mono text-[10px]">{t("ui.cmd.footerHint")}</span>
        </div>
      </div>
    </div>
  );
}
