// [LAYER: UI]
import { Suspense, useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useParams, useSearchParams } from "react-router-dom";
import { RouteAnnouncer } from "@/components/ui/RouteAnnouncer";
import { lazyWithRetry as lazy } from "@/lib/lazy-import";
import { RouteSeoManager } from "@/lib/seo";
import { ErrorBoundary, LoadingState } from "@/components/ui/StateViews";
import { ToastProvider } from "@/components/ui/Toast";
import { I18nProvider, useI18n } from "@/i18n/context";
import { AccessibilityProvider } from "@/lib/a11y-context";
import { AuthProvider } from "@/lib/auth-context";
import { MusicPlayerProvider, useMusicPlayer } from "@/lib/music-player-context";
import { ROUTES } from "@/lib/routes";

const LandingPage = lazy(() =>
  import("@/pages/landing/LandingPage").then((m) => ({ default: m.LandingPage })),
);
const SetupWizardPage = lazy(() =>
  import("@/pages/setup/SetupWizardPage").then((m) => ({ default: m.SetupWizardPage })),
);
const OpenSourceHubPage = lazy(() =>
  import("@/pages/ecosystem/OpenSourceHubPage").then((m) => ({ default: m.OpenSourceHubPage })),
);
const OpenSourceHostingPage = lazy(() =>
  import("@/pages/ecosystem/OpenSourceHostingPage").then((m) => ({
    default: m.OpenSourceHostingPage,
  })),
);
const OpenSourceDevelopersPage = lazy(() =>
  import("@/pages/ecosystem/OpenSourceDevelopersPage").then((m) => ({
    default: m.OpenSourceDevelopersPage,
  })),
);
const OpenSourceCommunityPage = lazy(() =>
  import("@/pages/ecosystem/OpenSourceCommunityPage").then((m) => ({
    default: m.OpenSourceCommunityPage,
  })),
);
const ManagedCloudPage = lazy(() =>
  import("@/pages/ecosystem/ManagedCloudPage").then((m) => ({ default: m.ManagedCloudPage })),
);
const CloudAgenciesPage = lazy(() =>
  import("@/pages/ecosystem/CloudAgenciesPage").then((m) => ({ default: m.CloudAgenciesPage })),
);
const CloudVipPage = lazy(() =>
  import("@/pages/ecosystem/CloudVipPage").then((m) => ({ default: m.CloudVipPage })),
);
const CloudStudioPage = lazy(() =>
  import("@/pages/ecosystem/CloudStudioPage").then((m) => ({ default: m.CloudStudioPage })),
);
const CommercePlaygroundPage = lazy(() =>
  import("@/pages/ecosystem/CommercePlaygroundPage").then((m) => ({
    default: m.CommercePlaygroundPage,
  })),
);
const ExtendDirectoryPage = lazy(() =>
  import("@/pages/ecosystem/ExtendDirectoryPage").then((m) => ({
    default: m.ExtendDirectoryPage,
  })),
);
const ExtendBlueprintsPage = lazy(() =>
  import("@/pages/ecosystem/ExtendBlueprintsPage").then((m) => ({
    default: m.ExtendBlueprintsPage,
  })),
);
const ShowcasePage = lazy(() =>
  import("@/pages/ecosystem/ShowcasePage").then((m) => ({
    default: m.ShowcasePage,
  })),
);
const NotFoundPage = lazy(() =>
  import("@/pages/NotFoundPage").then((m) => ({ default: m.NotFoundPage })),
);
const LazyCommandPalette = lazy(() =>
  import("@/components/ui/CommandPalette").then((m) => ({ default: m.CommandPalette })),
);
const LazyKeyboardShortcutsModal = lazy(() =>
  import("@/components/ui/KeyboardShortcutsModal").then((m) => ({
    default: m.KeyboardShortcutsModal,
  })),
);
const LazyMusicPlayerDock = lazy(() =>
  import("@/components/music/MusicPlayerDock").then((m) => ({ default: m.MusicPlayerDock })),
);

const AdminLayout = lazy(() =>
  import("@/layouts/AdminLayout").then((m) => ({ default: m.AdminLayout })),
);
const ConsoleLayout = lazy(() =>
  import("@/layouts/ConsoleLayout").then((m) => ({ default: m.ConsoleLayout })),
);
const CreateWizardPage = lazy(() =>
  import("@/pages/console/CreateWizardPage").then((m) => ({
    default: m.CreateWizardPage,
  })),
);
const StorefrontLayout = lazy(() =>
  import("@/layouts/StorefrontLayout").then((m) => ({ default: m.StorefrontLayout })),
);
const AdminAuditPage = lazy(() =>
  import("@/pages/admin/AdminAuditPage").then((m) => ({ default: m.AdminAuditPage })),
);
const AdminBillingPage = lazy(() =>
  import("@/pages/admin/AdminBillingPage").then((m) => ({ default: m.AdminBillingPage })),
);
const AdminCompliancePage = lazy(() =>
  import("@/pages/admin/AdminCompliancePage").then((m) => ({ default: m.AdminCompliancePage })),
);
const AdminConfigPage = lazy(() =>
  import("@/pages/admin/AdminConfigPage").then((m) => ({ default: m.AdminConfigPage })),
);
const AdminOperationsPage = lazy(() =>
  import("@/pages/admin/AdminOperationsPage").then((m) => ({ default: m.AdminOperationsPage })),
);
const AdminOverviewPage = lazy(() =>
  import("@/pages/admin/AdminOverviewPage").then((m) => ({ default: m.AdminOverviewPage })),
);
const AdminTenantsPage = lazy(() =>
  import("@/pages/admin/AdminTenantsPage").then((m) => ({ default: m.AdminTenantsPage })),
);
const AdminUsersPage = lazy(() =>
  import("@/pages/admin/AdminUsersPage").then((m) => ({ default: m.AdminUsersPage })),
);
const AnalyticsPage = lazy(() =>
  import("@/pages/console/AnalyticsPage").then((m) => ({ default: m.AnalyticsPage })),
);
const ZenithIntelligencePage = lazy(() =>
  import("@/pages/console/ZenithIntelligencePage").then((m) => ({
    default: m.ZenithIntelligencePage,
  })),
);
const BillingPayoutsPage = lazy(() =>
  import("@/pages/console/BillingPayoutsPage").then((m) => ({ default: m.BillingPayoutsPage })),
);
const NowPaymentsHubPage = lazy(() =>
  import("@/pages/console/NowPaymentsHubPage").then((m) => ({ default: m.NowPaymentsHubPage })),
);
const NowPaymentsSetupWizardPage = lazy(() =>
  import("@/pages/console/NowPaymentsSetupWizardPage").then((m) => ({
    default: m.NowPaymentsSetupWizardPage,
  })),
);
const NowPaymentsWithdrawPage = lazy(() =>
  import("@/pages/console/NowPaymentsWithdrawPage").then((m) => ({
    default: m.NowPaymentsWithdrawPage,
  })),
);
const NowPaymentsHistoryPage = lazy(() =>
  import("@/pages/console/NowPaymentsHistoryPage").then((m) => ({
    default: m.NowPaymentsHistoryPage,
  })),
);
const CollectionsPage = lazy(() =>
  import("@/pages/console/CollectionsPage").then((m) => ({ default: m.CollectionsPage })),
);
const CollectionDetailPage = lazy(() =>
  import("@/pages/console/CollectionDetailPage").then((m) => ({
    default: m.CollectionDetailPage,
  })),
);
const CompliancePage = lazy(() =>
  import("@/pages/console/CompliancePage").then((m) => ({ default: m.CompliancePage })),
);
const ConsoleAuthPage = lazy(() =>
  import("@/pages/console/ConsoleAuthPage").then((m) => ({ default: m.ConsoleAuthPage })),
);
const OnboardingPage = lazy(() =>
  import("@/pages/console/OnboardingPage").then((m) => ({ default: m.OnboardingPage })),
);
const CustomersPage = lazy(() =>
  import("@/pages/console/CustomersPage").then((m) => ({ default: m.CustomersPage })),
);
const CustomerCreatePage = lazy(() =>
  import("@/pages/console/CustomerCreatePage").then((m) => ({ default: m.CustomerCreatePage })),
);
const CustomerDetailPage = lazy(() =>
  import("@/pages/console/CustomerDetailPage").then((m) => ({ default: m.CustomerDetailPage })),
);
const DigitalProductsPage = lazy(() =>
  import("@/pages/console/DigitalProductsPage").then((m) => ({ default: m.DigitalProductsPage })),
);
const DigitalMicroAppsPage = lazy(() =>
  import("@/pages/console/DigitalMicroAppsPage").then((m) => ({
    default: m.DigitalMicroAppsPage,
  })),
);
const DigitalMicroAppsReleasePage = lazy(() =>
  import("@/pages/console/DigitalMicroAppsWizard").then((m) => ({
    default: m.DigitalMicroAppsReleasePage,
  })),
);
const EbooksPage = lazy(() =>
  import("@/pages/console/EbooksPage").then((m) => ({ default: m.EbooksPage })),
);
const MediaStudioPage = lazy(() =>
  import("@/pages/console/MediaStudioPage").then((m) => ({ default: m.MediaStudioPage })),
);
const LinkInBioPage = lazy(() =>
  import("@/pages/console/bio/ConsoleBioShell").then((m) => ({ default: m.ConsoleBioShell })),
);
const ConsoleBioOverviewPage = lazy(() =>
  import("@/pages/console/bio/ConsoleBioOverviewPage").then((m) => ({
    default: m.ConsoleBioOverviewPage,
  })),
);
const ConsoleBioCheckoutPage = lazy(() =>
  import("@/pages/console/bio/ConsoleBioCheckoutPage").then((m) => ({
    default: m.ConsoleBioCheckoutPage,
  })),
);
const ConsoleBioLinksPage = lazy(() =>
  import("@/pages/console/bio/ConsoleBioLinksPage").then((m) => ({
    default: m.ConsoleBioLinksPage,
  })),
);
const ConsoleBioSharePage = lazy(() =>
  import("@/pages/console/bio/ConsoleBioSharePage").then((m) => ({
    default: m.ConsoleBioSharePage,
  })),
);
const MessagesPage = lazy(() =>
  import("@/pages/console/MessagesPage").then((m) => ({ default: m.MessagesPage })),
);
const OrdersPage = lazy(() =>
  import("@/pages/console/OrdersPage").then((m) => ({ default: m.OrdersPage })),
);
const OrderDetailPage = lazy(() =>
  import("@/pages/console/OrderDetailPage").then((m) => ({ default: m.OrderDetailPage })),
);
const DeliveryRoutesPage = lazy(() =>
  import("@/pages/console/DeliveryRoutesPage").then((m) => ({ default: m.DeliveryRoutesPage })),
);
const StoreDriverRoutePage = lazy(() =>
  import("@/pages/storefront/StoreDriverRoutePage").then((m) => ({
    default: m.StoreDriverRoutePage,
  })),
);
const OverviewPage = lazy(() =>
  import("@/pages/console/OverviewPage").then((m) => ({ default: m.OverviewPage })),
);
const ProductsPage = lazy(() =>
  import("@/pages/console/ProductsPage").then((m) => ({ default: m.ProductsPage })),
);
const ProductEditorPage = lazy(() =>
  import("@/pages/console/ProductEditorPage").then((m) => ({ default: m.ProductEditorPage })),
);
const SettingsPage = lazy(() =>
  import("@/pages/console/SettingsPage").then((m) => ({ default: m.SettingsPage })),
);
const ShortLinksPage = lazy(() =>
  import("@/pages/console/ShortLinksPage").then((m) => ({ default: m.ShortLinksPage })),
);
const ConsoleAppsPage = lazy(() =>
  import("@/pages/console/ConsoleAppsPage").then((m) => ({ default: m.ConsoleAppsPage })),
);
const StorefrontConfigPage = lazy(() =>
  import("@/pages/console/StorefrontConfigPage").then((m) => ({ default: m.StorefrontConfigPage })),
);
const SuppliersPage = lazy(() =>
  import("@/pages/console/SuppliersPage").then((m) => ({ default: m.SuppliersPage })),
);
const SupplierDetailPage = lazy(() =>
  import("@/pages/console/SupplierDetailPage").then((m) => ({ default: m.SupplierDetailPage })),
);
const SupportPage = lazy(() =>
  import("@/pages/console/SupportPage").then((m) => ({ default: m.SupportPage })),
);
const StoreAccountPage = lazy(() =>
  import("@/pages/storefront/StoreAccountPage").then((m) => ({ default: m.StoreAccountPage })),
);
const StoreAppsPage = lazy(() =>
  import("@/pages/storefront/StoreAppsPage").then((m) => ({ default: m.StoreAppsPage })),
);
const StoreBioShell = lazy(() =>
  import("@/pages/storefront/StoreBioShell").then((m) => ({ default: m.StoreBioShell })),
);
const StoreBioPage = lazy(() =>
  import("@/pages/storefront/StoreBioPage").then((m) => ({ default: m.StoreBioPage })),
);
const StoreBioItemPage = lazy(() =>
  import("@/pages/storefront/StoreBioItemPage").then((m) => ({
    default: m.StoreBioItemPage,
  })),
);
const StoreBioBagPage = lazy(() =>
  import("@/pages/storefront/StoreBioBagPage").then((m) => ({
    default: m.StoreBioBagPage,
  })),
);
const StoreBioDropPage = lazy(() =>
  import("@/pages/storefront/StoreBioDropPage").then((m) => ({
    default: m.StoreBioDropPage,
  })),
);
const StoreBioSharePage = lazy(() =>
  import("@/pages/storefront/StoreBioSharePage").then((m) => ({
    default: m.StoreBioSharePage,
  })),
);
const StoreCartPage = lazy(() =>
  import("@/pages/storefront/StoreCartPage").then((m) => ({ default: m.StoreCartPage })),
);
const StoreCatalogPage = lazy(() =>
  import("@/pages/storefront/StoreCatalogPage").then((m) => ({ default: m.StoreCatalogPage })),
);
const StoreCheckoutPage = lazy(() =>
  import("@/pages/storefront/StoreCheckoutPage").then((m) => ({ default: m.StoreCheckoutPage })),
);
const StoreEbooksPage = lazy(() =>
  import("@/pages/storefront/StoreEbooksPage").then((m) => ({ default: m.StoreEbooksPage })),
);
const StoreMediaPage = lazy(() =>
  import("@/pages/storefront/StoreMediaPage").then((m) => ({ default: m.StoreMediaPage })),
);
const StoreHomePage = lazy(() =>
  import("@/pages/storefront/StoreHomePage").then((m) => ({ default: m.StoreHomePage })),
);
const StoreInfoPage = lazy(() =>
  import("@/pages/storefront/StoreInfoPage").then((m) => ({ default: m.StoreInfoPage })),
);
const StoreAppDetailPage = lazy(() =>
  import("@/pages/storefront/StoreAppDetailPage").then((m) => ({
    default: m.StoreAppDetailPage,
  })),
);
const StoreMessagesPage = lazy(() =>
  import("@/pages/storefront/StoreMessagesPage").then((m) => ({ default: m.StoreMessagesPage })),
);
const StoreOrderConfirmationPage = lazy(() =>
  import("@/pages/storefront/StoreOrderConfirmationPage").then((m) => ({
    default: m.StoreOrderConfirmationPage,
  })),
);
const StoreProductPage = lazy(() =>
  import("@/pages/storefront/StoreProductPage").then((m) => ({ default: m.StoreProductPage })),
);
const StoreTrackOrderPage = lazy(() =>
  import("@/pages/storefront/StoreTrackOrderPage").then((m) => ({
    default: m.StoreTrackOrderPage,
  })),
);
const DiscoverDetailPage = lazy(() =>
  import("@/pages/discover/DiscoverDetailPage").then((m) => ({ default: m.DiscoverDetailPage })),
);
const DiscoverPage = lazy(() =>
  import("@/pages/discover/DiscoverPage").then((m) => ({ default: m.DiscoverPage })),
);
const TermsPage = lazy(() =>
  import("@/pages/landing/TermsPage").then((m) => ({ default: m.TermsPage })),
);
const AlternativesHubPage = lazy(() =>
  import("@/pages/alternatives/AlternativesHubPage").then((m) => ({
    default: m.AlternativesHubPage,
  })),
);
const AlternativeDetailPage = lazy(() =>
  import("@/pages/alternatives/AlternativeDetailPage").then((m) => ({
    default: m.AlternativeDetailPage,
  })),
);
const BlogHubPage = lazy(() =>
  import("@/pages/blog/BlogHubPage").then((m) => ({ default: m.BlogHubPage })),
);
const BlogArticlePage = lazy(() =>
  import("@/pages/blog/BlogArticlePage").then((m) => ({ default: m.BlogArticlePage })),
);
const SolutionsHubPage = lazy(() =>
  import("@/pages/solutions/SolutionsHubPage").then((m) => ({ default: m.SolutionsHubPage })),
);
const SolutionDetailPage = lazy(() =>
  import("@/pages/solutions/SolutionDetailPage").then((m) => ({ default: m.SolutionDetailPage })),
);
const ToolsHubPage = lazy(() =>
  import("@/pages/tools/ToolsHubPage").then((m) => ({ default: m.ToolsHubPage })),
);
const ToolDetailPage = lazy(() =>
  import("@/pages/tools/ToolDetailPage").then((m) => ({ default: m.ToolDetailPage })),
);
const MigrateHubPage = lazy(() =>
  import("@/pages/migrate/MigrateHubPage").then((m) => ({ default: m.MigrateHubPage })),
);
const MigrateDetailPage = lazy(() =>
  import("@/pages/migrate/MigrateDetailPage").then((m) => ({ default: m.MigrateDetailPage })),
);
const GlossaryHubPage = lazy(() =>
  import("@/pages/glossary/GlossaryHubPage").then((m) => ({ default: m.GlossaryHubPage })),
);
const GlossaryDetailPage = lazy(() =>
  import("@/pages/glossary/GlossaryDetailPage").then((m) => ({ default: m.GlossaryDetailPage })),
);
const PricingPage = lazy(() =>
  import("@/pages/pricing/PricingPage").then((m) => ({ default: m.PricingPage })),
);
const PlayHubPage = lazy(() =>
  import("@/pages/play/PlayHubPage").then((m) => ({ default: m.PlayHubPage })),
);
const PlayCategoryPage = lazy(() =>
  import("@/pages/play/PlayCategoryPage").then((m) => ({ default: m.PlayCategoryPage })),
);
const TemplatesHubPage = lazy(() =>
  import("@/pages/templates/TemplatesHubPage").then((m) => ({ default: m.TemplatesHubPage })),
);
const TemplateDetailPage = lazy(() =>
  import("@/pages/templates/TemplateDetailPage").then((m) => ({ default: m.TemplateDetailPage })),
);
const BenchmarksHubPage = lazy(() =>
  import("@/pages/benchmarks/BenchmarksHubPage").then((m) => ({ default: m.BenchmarksHubPage })),
);
const BenchmarkDetailPage = lazy(() =>
  import("@/pages/benchmarks/BenchmarkDetailPage").then((m) => ({ default: m.BenchmarkDetailPage })),
);
const CompareMatrixPage = lazy(() =>
  import("@/pages/compare/CompareMatrixPage").then((m) => ({ default: m.CompareMatrixPage })),
);
const SellHubPage = lazy(() =>
  import("@/pages/sell/SellHubPage").then((m) => ({ default: m.SellHubPage })),
);
const SellDetailPage = lazy(() =>
  import("@/pages/sell/SellDetailPage").then((m) => ({ default: m.SellDetailPage })),
);
const CountriesHubPage = lazy(() =>
  import("@/pages/countries/CountriesHubPage").then((m) => ({ default: m.CountriesHubPage })),
);
const CountryDetailPage = lazy(() =>
  import("@/pages/countries/CountryDetailPage").then((m) => ({ default: m.CountryDetailPage })),
);
const EnginesHubPage = lazy(() =>
  import("@/pages/engines/EnginesHubPage").then((m) => ({ default: m.EnginesHubPage })),
);
const EngineDetailPage = lazy(() =>
  import("@/pages/engines/EngineDetailPage").then((m) => ({ default: m.EngineDetailPage })),
);
const VersusHubPage = lazy(() =>
  import("@/pages/versus/VersusHubPage").then((m) => ({ default: m.VersusHubPage })),
);
const VersusDetailPage = lazy(() =>
  import("@/pages/versus/VersusDetailPage").then((m) => ({ default: m.VersusDetailPage })),
);

function appendLangParam(dest: string, lang: string): string {
  if (!lang) return dest;
  const sep = dest.includes("?") ? "&" : "?";
  return `${dest}${sep}lang=${encodeURIComponent(lang)}`;
}

function PortalRedirectBridge() {
  const { tenantSlug } = useParams<{ tenantSlug: string }>();
  const [searchParams] = useSearchParams();
  const lang = searchParams.get("lang")?.trim() || "";
  const slug =
    tenantSlug ||
    (typeof document !== "undefined"
      ? document
          .querySelector<HTMLMetaElement>('meta[name="galx-site-slug"]')
          ?.getAttribute("content")
          ?.trim()
      : "") ||
    "";
  if (!slug) {
    return <Navigate to={appendLangParam(ROUTES.home, lang)} replace />;
  }
  const view = (searchParams.get("view") || "").toLowerCase();
  const orderId = searchParams.get("order_id") || "";
  const token = searchParams.get("order_token") || searchParams.get("token") || "";
  let dest = ROUTES.storeRoot(slug);
  if (view === "shop") dest = ROUTES.storeProducts(slug);
  else if (view === "cart") dest = ROUTES.storeCart(slug);
  else if (view === "checkout") dest = ROUTES.storeCheckout(slug);
  else if (view === "track") {
    const qs: string[] = [];
    if (orderId) qs.push(`order_id=${encodeURIComponent(orderId)}`);
    if (token) qs.push(`order_token=${encodeURIComponent(token)}`);
    dest = qs.length > 0 ? `${ROUTES.storeTrack(slug)}?${qs.join("&")}` : ROUTES.storeTrack(slug);
  } else if (view === "order" && orderId) {
    dest = `${ROUTES.storeOrderConfirmation(slug, orderId)}${token ? `?order_token=${encodeURIComponent(token)}` : ""}`;
  } else if (view === "orders" || view === "account") {
    dest = ROUTES.storeAccount(slug);
  }
  return <Navigate to={appendLangParam(dest, lang)} replace />;
}

function RouteLoadingFallback() {
  const { t } = useI18n();
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <LoadingState label={t("common.loading")} />
    </div>
  );
}

function KeyedProductEditorPage() {
  const { productId } = useParams<{ productId: string }>();
  return <ProductEditorPage key={productId ?? "edit"} />;
}

function CommandPaletteHost() {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    if (mounted) return;
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setMounted(true);
      }
    }
    function onOpenEvent() {
      setMounted(true);
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("galx:open-command-palette", onOpenEvent);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("galx:open-command-palette", onOpenEvent);
    };
  }, [mounted]);

  if (!mounted) return null;
  return (
    <Suspense fallback={null}>
      <LazyCommandPalette defaultOpen />
    </Suspense>
  );
}

function KeyboardShortcutsHost() {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    if (mounted) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        target?.isContentEditable
      ) {
        return;
      }
      if (e.key === "?") {
        e.preventDefault();
        setMounted(true);
      }
    }
    function onOpenEvent() {
      setMounted(true);
    }
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("galx:open-shortcuts", onOpenEvent);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("galx:open-shortcuts", onOpenEvent);
    };
  }, [mounted]);

  if (!mounted) return null;
  return (
    <Suspense fallback={null}>
      <LazyKeyboardShortcutsModal defaultOpen />
    </Suspense>
  );
}

function SearchPreservingRedirect({ to }: { to: string }) {
  const location = useLocation();
  return <Navigate to={{ pathname: to, search: location.search, hash: location.hash }} replace />;
}

function MusicPlayerDockHost() {
  const { currentTrack, queue } = useMusicPlayer();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    if (currentTrack !== null || queue.length > 0) {
      setMounted(true);
    }
  }, [currentTrack, queue.length]);

  if (!mounted) return null;
  return (
    <Suspense fallback={null}>
      <LazyMusicPlayerDock />
    </Suspense>
  );
}

function ScrollToTopOnRouteChange() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (!hash) {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
    }
  }, [pathname, hash]);
  return null;
}

export function App() {
  return (
    <AccessibilityProvider>
      <BrowserRouter>
        <ScrollToTopOnRouteChange />
        <I18nProvider>
          <ErrorBoundary>
            <ToastProvider>
              <AuthProvider>
                <MusicPlayerProvider>
                  <RouteSeoManager />
                  <RouteAnnouncer />
                  <CommandPaletteHost />
                  <KeyboardShortcutsHost />
                  <MusicPlayerDockHost />
                  <Suspense fallback={<RouteLoadingFallback />}>
                    <Routes>
                    <Route path="/" element={<LandingPage />} />
                  <Route path="/setup" element={<SetupWizardPage />} />
                  <Route path="/open-source" element={<OpenSourceHubPage />} />
                  <Route path="/open-source/hosting" element={<OpenSourceHostingPage />} />
                  <Route path="/open-source/developers" element={<OpenSourceDevelopersPage />} />
                  <Route path="/open-source/community" element={<OpenSourceCommunityPage />} />
                  <Route path="/cloud" element={<ManagedCloudPage />} />
                  <Route path="/cloud/agencies" element={<CloudAgenciesPage />} />
                  <Route path="/cloud/vip" element={<CloudVipPage />} />
                  <Route path="/cloud/studio" element={<CloudStudioPage />} />
                  <Route path="/playground" element={<CommercePlaygroundPage />} />
                  <Route path="/extend" element={<ExtendDirectoryPage />} />
                  <Route path="/extend/blueprints" element={<ExtendBlueprintsPage />} />
                  <Route path="/showcase" element={<ShowcasePage />} />
                  <Route path="/terms" element={<TermsPage />} />
                  <Route path="/privacy" element={<Navigate to={ROUTES.terms} replace />} />
                  <Route path="/faq" element={<Navigate to="/#faq" replace />} />
                  <Route path="/pricing" element={<PricingPage />} />
                  <Route path="/about" element={<Navigate to={ROUTES.home} replace />} />
                  <Route path="/play" element={<PlayHubPage />} />
                  <Route path="/play/:category" element={<PlayCategoryPage />} />
                  <Route path="/templates" element={<TemplatesHubPage />} />
                  <Route path="/templates/:slug" element={<TemplateDetailPage />} />
                  <Route path="/alternatives" element={<AlternativesHubPage />} />
                  <Route path="/alternatives/:competitor" element={<AlternativeDetailPage />} />
                  <Route path="/compare" element={<CompareMatrixPage />} />
                  <Route path="/compare/:slug" element={<AlternativeDetailPage />} />
                  <Route path="/sell" element={<SellHubPage />} />
                  <Route path="/sell/:item" element={<SellDetailPage />} />
                  <Route path="/countries" element={<CountriesHubPage />} />
                  <Route path="/countries/:country" element={<CountryDetailPage />} />
                  <Route path="/engines" element={<EnginesHubPage />} />
                  <Route path="/engines/:engine" element={<EngineDetailPage />} />
                  <Route path="/versus" element={<VersusHubPage />} />
                  <Route path="/versus/:pair" element={<VersusDetailPage />} />
                  <Route path="/solutions" element={<SolutionsHubPage />} />
                  <Route path="/solutions/:slug" element={<SolutionDetailPage />} />
                  <Route path="/tools" element={<ToolsHubPage />} />
                  <Route path="/tools/:slug" element={<ToolDetailPage />} />
                  <Route path="/migrate" element={<MigrateHubPage />} />
                  <Route path="/migrate/:platform" element={<MigrateDetailPage />} />
                  <Route path="/glossary" element={<GlossaryHubPage />} />
                  <Route path="/glossary/:term" element={<GlossaryDetailPage />} />
                  <Route path="/benchmarks" element={<BenchmarksHubPage />} />
                  <Route path="/benchmarks/:slug" element={<BenchmarkDetailPage />} />
                  <Route path="/blog" element={<BlogHubPage />} />
                  <Route path="/blog/:slug" element={<BlogArticlePage />} />
                  <Route path="/discover" element={<DiscoverPage mode="products" />} />
                  <Route path="/discover/stores" element={<DiscoverPage mode="stores" />} />
                  <Route path="/discover/apps" element={<DiscoverPage mode="microapps" />} />
                  <Route path="/discover/products/:productId" element={<DiscoverDetailPage kind="product" />} />
                  <Route path="/discover/stores/:storeSlug" element={<DiscoverDetailPage kind="store" />} />
                  <Route path="/discover/apps/:appId" element={<DiscoverDetailPage kind="app" />} />

                  {/* Surface A: Platform Administration (/galx/admin/*) */}
                  <Route path="/galx/admin" element={<AdminLayout />}>
                    <Route index element={<AdminOverviewPage />} />
                    <Route path="tenants" element={<AdminTenantsPage />} />
                    <Route path="users" element={<AdminUsersPage />} />
                    <Route path="operations" element={<AdminOperationsPage />} />
                    <Route path="compliance" element={<AdminCompliancePage />} />
                    <Route path="config" element={<AdminConfigPage />} />
                    <Route path="billing" element={<AdminBillingPage />} />
                    <Route path="audit" element={<AdminAuditPage />} />
                  </Route>

                  {/* Dedicated Onboarding, Plan & Store Creation Schema */}
                  <Route path="/onboarding" element={<OnboardingPage />} />
                  <Route path="/onboarding/plan" element={<OnboardingPage />} />
                  <Route path="/onboarding/store" element={<OnboardingPage />} />
                  <Route
                    path="/console/onboarding"
                    element={<SearchPreservingRedirect to={ROUTES.onboarding} />}
                  />

                  {/* Surface B: Store Dashboard (/console/*) */}
                  <Route
                    path="/auth"
                    element={<SearchPreservingRedirect to={ROUTES.consoleAuth} />}
                  />
                  <Route path="/console/auth" element={<ConsoleAuthPage />} />
                  <Route path="/console" element={<ConsoleLayout />}>
                    <Route index element={<Navigate to={ROUTES.consoleOverview} replace />} />
                    <Route path="overview" element={<OverviewPage />} />
                    <Route path="create" element={<CreateWizardPage />} />
                    <Route path="analytics" element={<AnalyticsPage />} />
                    <Route path="zenith" element={<ZenithIntelligencePage />} />
                    <Route path="products" element={<ProductsPage />} />
                    <Route path="products/new" element={<ProductEditorPage key="new" />} />
                    <Route path="products/bulk" element={<Navigate to={ROUTES.consoleProducts} replace />} />
                    <Route path="products/:productId/edit" element={<KeyedProductEditorPage />} />
                    <Route path="collections" element={<CollectionsPage />} />
                    <Route path="collections/:collectionSlug" element={<CollectionDetailPage />} />
                    <Route path="orders" element={<OrdersPage />} />
                    <Route path="orders/:orderId" element={<OrderDetailPage />} />
                    <Route path="orders/:orderId/:section" element={<OrderDetailPage />} />
                    <Route path="delivery-routes" element={<DeliveryRoutesPage />} />
                    <Route path="customers" element={<CustomersPage />} />
                    <Route path="customers/new" element={<CustomerCreatePage />} />
                    <Route path="customers/:customerId" element={<CustomerDetailPage />} />
                    <Route path="suppliers" element={<SuppliersPage />} />
                    <Route path="suppliers/:supplierId" element={<SupplierDetailPage />} />
                    <Route path="support" element={<SupportPage />} />
                    <Route path="support/:ticketId" element={<SupportPage />} />
                    <Route path="links" element={<ShortLinksPage />} />
                    <Route path="bio" element={<LinkInBioPage />}>
                      <Route index element={<ConsoleBioOverviewPage />} />
                      <Route path="checkout" element={<ConsoleBioCheckoutPage />} />
                      <Route path="links" element={<ConsoleBioLinksPage />} />
                      <Route path="share" element={<ConsoleBioSharePage />} />
                    </Route>
                    <Route path="messages" element={<MessagesPage />} />
                    <Route path="messages/:threadId" element={<MessagesPage />} />
                    <Route path="digital" element={<DigitalProductsPage />} />
                    <Route
                      path="digital/microapps"
                      element={<Navigate to={ROUTES.consoleMicroapps} replace />}
                    />
                    <Route path="microapps" element={<DigitalMicroAppsPage />} />
                    <Route
                      path="microapps/new"
                      element={<Navigate to={ROUTES.consoleMicroappNewStep("source")} replace />}
                    />
                    <Route path="microapps/new/:step" element={<DigitalMicroAppsReleasePage />} />
                    <Route path="ebooks" element={<EbooksPage />} />
                    <Route path="ebooks/:section" element={<EbooksPage />} />
                    <Route path="media" element={<MediaStudioPage />} />
                    <Route path="media/:section" element={<MediaStudioPage />} />
                    <Route path="compliance" element={<CompliancePage />} />
                    <Route path="compliance/:section" element={<CompliancePage />} />
                    <Route path="apps" element={<ConsoleAppsPage />} />
                    <Route path="storefront" element={<StorefrontConfigPage />} />
                    <Route path="storefront/:section" element={<StorefrontConfigPage />} />
                    <Route path="billing" element={<BillingPayoutsPage />} />
                    <Route path="billing/crypto" element={<NowPaymentsHubPage />} />
                    <Route path="billing/crypto/setup" element={<NowPaymentsSetupWizardPage />} />
                    <Route path="billing/crypto/withdraw" element={<NowPaymentsWithdrawPage />} />
                    <Route path="billing/crypto/history" element={<NowPaymentsHistoryPage />} />
                    <Route path="billing/:section" element={<BillingPayoutsPage />} />
                    <Route path="settings" element={<SettingsPage />} />
                    <Route path="settings/:section" element={<SettingsPage />} />
                  </Route>

                  {/* Surface C: Customer Storefront (/store/:tenantSlug/*) */}
                  <Route path="/store/:tenantSlug" element={<StorefrontLayout />}>
                    <Route index element={<StoreHomePage />} />
                    <Route path="collections" element={<StoreCatalogPage />} />
                    <Route path="collections/:categoryId" element={<StoreCatalogPage />} />
                    <Route path="products" element={<StoreCatalogPage />} />
                    <Route path="products/:productId" element={<StoreProductPage />} />
                    <Route path="cart" element={<StoreCartPage />} />
                    <Route path="checkout" element={<StoreCheckoutPage />} />
                    <Route path="orders/:orderId" element={<StoreOrderConfirmationPage />} />
                    <Route path="track" element={<StoreTrackOrderPage />} />
                    <Route path="account" element={<StoreAccountPage />} />
                    <Route path="pages/:pageSlug" element={<StoreInfoPage />} />
                    <Route path="bio" element={<StoreBioShell />}>
                      <Route index element={<StoreBioPage />} />
                      <Route path="item/:productId" element={<StoreBioItemPage />} />
                      <Route path="bag" element={<StoreBioBagPage />} />
                      <Route path="drop" element={<StoreBioDropPage />} />
                      <Route path="share" element={<StoreBioSharePage />} />
                    </Route>
                    <Route path="messages" element={<StoreMessagesPage />} />
                    <Route path="apps" element={<StoreAppsPage />} />
                    <Route path="apps/:appId" element={<StoreAppDetailPage />} />
                    <Route path="ebooks" element={<StoreEbooksPage />} />
                    <Route path="media" element={<StoreMediaPage />} />
                  </Route>

                  <Route
                    path="/store/:tenantSlug/driver/:routeId"
                    element={<StoreDriverRoutePage />}
                  />
                  <Route path="/v1/cms/sites/:tenantSlug/portal" element={<PortalRedirectBridge />} />
                  <Route path="/portal" element={<PortalRedirectBridge />} />

                  <Route path="*" element={<NotFoundPage />} />
                    </Routes>
                  </Suspense>
                </MusicPlayerProvider>
              </AuthProvider>
            </ToastProvider>
          </ErrorBoundary>
        </I18nProvider>
      </BrowserRouter>
    </AccessibilityProvider>
  );
}

export default App;
