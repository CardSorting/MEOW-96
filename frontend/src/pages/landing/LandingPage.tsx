// [LAYER: UI]
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { LiveActivityShowcase } from "@/components/marketing/LiveActivityShowcase";
import { PublicFooter } from "@/components/marketing/PublicFooter";
import { FloatingPreferencesBubble } from "@/components/ui/FloatingPreferencesBubble";
import { LoadingState } from "@/components/ui/StateViews";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import { resolveMerchantPortalRoute } from "@/lib/onboarding-routing";
import { ROUTES } from "@/lib/routes";
import { useIsMobileDevice } from "@/lib/use-is-mobile-device";
import { DualEcosystemSection } from "./DualEcosystemSection";
import { HeroSection } from "./HeroSection";
import { LandingHeader } from "./LandingHeader";
import { Meow96CapabilitiesSection } from "./Meow96CapabilitiesSection";

const MobileLandingPage = lazy(() =>
  import("./MobileLandingPage").then((m) => ({ default: m.MobileLandingPage })),
);

const OBSERVED_SECTIONS = ["hero", "ecosystem", "activity", "capabilities", "compare", "faq"];

export function LandingPage() {
  const isMobile = useIsMobileDevice();
  if (isMobile) {
    return (
      <Suspense
        fallback={
          <div className="flex min-h-screen items-center justify-center bg-[#fff6e8] dark:bg-[#140d08]">
            <LoadingState />
          </div>
        }
      >
        <MobileLandingPage />
      </Suspense>
    );
  }
  return <DesktopLandingPage />;
}

function DesktopLandingPage() {
  const { t } = useI18n();
  const {
    settings,
    principal,
    stores,
    storesLoaded,
    storesLoading,
    storesError,
    ensureStoresLoaded,
    activeStore,
    updateSettings,
  } = useAuth();
  const [activeSection, setActiveSection] = useState<string>("hero");
  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (principal && !storesLoaded && !storesLoading && !storesError) {
      void ensureStoresLoaded();
    }
  }, [principal, storesLoaded, storesLoading, storesError, ensureStoresLoaded]);

  const isDark = settings.themeMode === "dark";
  const primaryCtaTo = principal
    ? storesLoaded
      ? resolveMerchantPortalRoute(principal, stores)
      : ROUTES.consoleOverview
    : `${ROUTES.consoleAuth}?tab=signup`;
  const publishedSlug = activeStore?.published?.slug || settings.activeStoreSlug || "";

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (visible?.target.id) {
          setActiveSection(visible.target.id);
        }
      },
      { rootMargin: "-25% 0px -55% 0px", threshold: [0.1, 0.3, 0.6] },
    );

    for (const id of OBSERVED_SECTIONS) {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    }

    return () => observer.disconnect();
  }, []);

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* WCAG 2.4.1 Skip Link */}
      <div className="skip-links">
        <a href="#main-content" className="skip-link">
          {t("a11y.skipToMain")}
        </a>
      </div>

      <LandingHeader
        activeSection={activeSection}
        isDark={isDark}
        isSignedIn={Boolean(principal)}
        portalTo={primaryCtaTo}
        onToggleTheme={() => updateSettings({ themeMode: isDark ? "light" : "dark" })}
      />

      <main ref={mainRef} id="main-content" tabIndex={-1} className="overflow-x-clip">
        <HeroSection
          isSignedIn={Boolean(principal)}
          portalTo={primaryCtaTo}
          publishedSlug={publishedSlug}
        />

        <DualEcosystemSection
          primaryCtaTo={primaryCtaTo}
          isSignedIn={Boolean(principal)}
        />

        <LiveActivityShowcase />

        <Meow96CapabilitiesSection
          primaryCtaTo={primaryCtaTo}
          isSignedIn={Boolean(principal)}
        />
      </main>

      <PublicFooter />

      <FloatingPreferencesBubble />
    </div>
  );
}
