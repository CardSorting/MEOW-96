// [LAYER: UI]
import { Suspense, lazy } from "react";
import { LazyStoreMessengerWidget } from "@/lib/extension-registry";
import type {
  CartStateRecord,
  CmsProductRecord,
  PublicComplianceState,
  StorefrontBrandingConfig,
} from "@/types/galx";
import type { ReportPreset } from "@/lib/storefront-policies";

const ComplianceReportModal = lazy(() =>
  import("@/components/ui/ComplianceReportModal").then((m) => ({
    default: m.ComplianceReportModal,
  })),
);
const AgeGateModal = lazy(() =>
  import("@/components/ui/AgeGateModal").then((m) => ({
    default: m.AgeGateModal,
  })),
);
const CookieConsentBanner = lazy(() =>
  import("@/components/ui/CookieConsentBanner").then((m) => ({
    default: m.CookieConsentBanner,
  })),
);
const QuickCartDrawer = lazy(() =>
  import("@/components/ui/QuickCartDrawer").then((m) => ({
    default: m.QuickCartDrawer,
  })),
);

export function StorefrontOverlays({
  slug,
  displayStoreName,
  branding,
  pagePath,
  hideMessenger = false,
  cart,
  catalog,
  cartDrawerOpen,
  onCloseCartDrawer,
  onCartUpdated,
  needsCookieBanner,
  cookiePrefsOpen,
  onOpenCookiePrefs,
  onCloseCookiePrefs,
  onConsentSaved,
  reportModalOpen,
  reportPreset,
  onCloseReportModal,
  onRefreshCompliance,
  isAgeGated,
  r18MinAge,
  complianceState,
  onAgeVerified,
}: {
  slug: string;
  displayStoreName: string;
  branding?: StorefrontBrandingConfig;
  pagePath?: string;
  hideMessenger?: boolean;
  cart: CartStateRecord | null;
  catalog: CmsProductRecord[];
  cartDrawerOpen: boolean;
  onCloseCartDrawer: () => void;
  onCartUpdated: (next: CartStateRecord) => void;
  needsCookieBanner: boolean;
  cookiePrefsOpen: boolean;
  onOpenCookiePrefs: () => void;
  onCloseCookiePrefs: () => void;
  onConsentSaved: () => void;
  reportModalOpen: boolean;
  reportPreset: ReportPreset | null;
  onCloseReportModal: () => void;
  onRefreshCompliance: () => void;
  isAgeGated: boolean;
  r18MinAge: number;
  complianceState: PublicComplianceState | null;
  onAgeVerified: () => void;
}) {
  const cartItemCount = (cart?.items ?? []).reduce((sum, item) => sum + item.quantity, 0);

  return (
    <>
      {cartDrawerOpen && (
        <Suspense fallback={null}>
          <QuickCartDrawer
            open={cartDrawerOpen}
            onClose={onCloseCartDrawer}
            slug={slug}
            cart={cart}
            catalog={catalog}
            freeShippingThresholdCents={branding?.bio?.freeShippingThresholdCents ?? 0}
            onCartUpdated={onCartUpdated}
          />
        </Suspense>
      )}

      {(needsCookieBanner || cookiePrefsOpen) && (
        <Suspense fallback={null}>
          <CookieConsentBanner
            slug={slug}
            storeName={displayStoreName}
            preferencesOpen={cookiePrefsOpen}
            onOpenPreferences={onOpenCookiePrefs}
            onClosePreferences={onCloseCookiePrefs}
            onConsentSaved={onConsentSaved}
          />
        </Suspense>
      )}

      {reportModalOpen && (
        <Suspense fallback={null}>
          <ComplianceReportModal
            open={reportModalOpen}
            onClose={onCloseReportModal}
            slug={slug}
            storeName={displayStoreName}
            preset={reportPreset}
            onSelfBlocked={onRefreshCompliance}
          />
        </Suspense>
      )}

      {isAgeGated && (
        <Suspense fallback={null}>
          <AgeGateModal
            open={isAgeGated}
            slug={slug}
            storeName={displayStoreName}
            minimumAge={r18MinAge}
            customNotice={complianceState?.policy?.r18CustomNotice}
            serverAgeDenied={Boolean(complianceState?.viewer?.ageDenied)}
            onVerified={onAgeVerified}
          />
        </Suspense>
      )}

      {!isAgeGated && !hideMessenger && LazyStoreMessengerWidget && (
        <Suspense fallback={null}>
          <LazyStoreMessengerWidget
            slug={slug}
            storeName={displayStoreName}
            logoUrl={branding?.logoUrl}
            welcomeMessage={branding?.dmWelcomeMessage}
            supportEmail={branding?.supportEmail}
            currency={branding?.currency}
            hidden={cartDrawerOpen || needsCookieBanner || cookiePrefsOpen}
            context={{
              pagePath,
              cartItemCount,
            }}
          />
        </Suspense>
      )}
    </>
  );
}
