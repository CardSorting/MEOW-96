// [LAYER: UI]
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Menu, Moon, Sun, X } from "lucide-react";
import { DesktopPrimaryNav, MobilePrimaryNavList } from "@/components/marketing/PrimaryNavMenu";
import { LanguageSwitcher } from "@/components/ui/LanguageSwitcher";
import { Meow96Mark } from "@/components/ui/Meow96Mark";
import { useI18n } from "@/i18n/context";
import { ROUTES } from "@/lib/routes";
import { useFocusTrap } from "@/lib/use-focus-trap";

interface LandingHeaderProps {
  activeSection: string;
  isDark: boolean;
  isSignedIn: boolean;
  portalTo?: string;
  onToggleTheme: () => void;
}

function ScrollProgressBar() {
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let rafId = 0;
    function updateBar() {
      rafId = 0;
      const el = barRef.current;
      if (!el) return;
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      const ratio = docHeight > 0 ? Math.min(1, Math.max(0, window.scrollY / docHeight)) : 0;
      el.style.transform = `scaleX(${ratio})`;
    }
    function onScroll() {
      if (rafId) return;
      rafId = window.requestAnimationFrame(updateBar);
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    updateBar();
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div aria-hidden="true" className="h-[2px] w-full bg-transparent">
      <div
        ref={barRef}
        className="h-full w-full origin-left bg-primary"
        style={{ transform: "scaleX(0)" }}
      />
    </div>
  );
}

export function LandingHeader({
  activeSection: _activeSection,
  isDark,
  isSignedIn,
  portalTo = ROUTES.consoleOverview,
  onToggleTheme,
}: LandingHeaderProps) {
  const { t } = useI18n();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const drawerRef = useRef<HTMLDivElement>(null);

  useFocusTrap(drawerRef, {
    active: mobileMenuOpen,
    onEscape: () => setMobileMenuOpen(false),
    lockScroll: true,
  });

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/92 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:px-6 lg:gap-4">
        {/* Brand */}
        <Link
          to={ROUTES.home}
          className="flex shrink-0 items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Meow96Mark size={34} />
          <div className="flex items-baseline gap-1.5">
            <span className="meow-font-studio text-lg font-bold tracking-tight text-foreground">
              MEOW<span className="text-[#ff6b1a]">96</span>
            </span>
            <span className="hidden rounded-full bg-accent px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-accent-foreground sm:inline">
              {t("landing.brandBadge")}
            </span>
          </div>
        </Link>

        {/* Product-First Navigation (Hosting, Storefronts, Solutions, Developers, Pricing) */}
        <DesktopPrimaryNav ariaLabel={t("marketing.nav.primaryAria")} />

        {/* Right Controls */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <div className="hidden items-center gap-1.5 sm:flex">
            <LanguageSwitcher compact />
            <button
              type="button"
              aria-label={isDark ? t("marketing.theme.toLight") : t("marketing.theme.toDark")}
              onClick={onToggleTheme}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-card text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {isDark ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>

          {isSignedIn ? (
            <Link
              to={portalTo}
              className="galx-cta-glow inline-flex h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-bold text-primary-foreground shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>{t("landing.nav.openConsole")}</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </Link>
          ) : (
            <>
              <Link
                to={ROUTES.consoleAuth}
                className="hidden shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-bold text-muted-foreground transition-colors hover:text-foreground sm:inline-flex"
              >
                {t("landing.nav.signIn")}
              </Link>
              <Link
                to={`${ROUTES.consoleAuth}?tab=signup`}
                className="galx-cta-glow inline-flex h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-bold text-primary-foreground shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span>{t("landing.cta.startSellingFree")}</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </Link>
            </>
          )}

          <button
            type="button"
            aria-label={mobileMenuOpen ? t("common.close") : "Open menu"}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-card text-foreground lg:hidden cursor-pointer"
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Mobile / Tablet Drawer */}
      {mobileMenuOpen && (
        <div
          ref={drawerRef}
          className="border-t border-border bg-card px-4 py-4 lg:hidden"
        >
          <MobilePrimaryNavList onNavigate={() => setMobileMenuOpen(false)} />
          <div className="mt-3 flex items-center justify-between border-t border-border pt-3">
            <LanguageSwitcher compact />
            <button
              type="button"
              onClick={onToggleTheme}
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1.5 text-xs font-bold text-foreground cursor-pointer"
            >
              {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              <span>{isDark ? "Creme Mode" : "Espresso Mode"}</span>
            </button>
          </div>
        </div>
      )}

      <ScrollProgressBar />
    </header>
  );
}
