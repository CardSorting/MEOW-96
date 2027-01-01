// [LAYER: UI]
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Menu, Moon, Sun, X } from "lucide-react";
import { DesktopPrimaryNav, MobilePrimaryNavList } from "@/components/marketing/PrimaryNavMenu";
import { CommandTriggerButton } from "@/components/ui/CommandTriggerButton";
import { LanguageSwitcher } from "@/components/ui/LanguageSwitcher";
import { Meow96Mark } from "@/components/ui/Meow96Mark";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import { resolveMerchantPortalRoute } from "@/lib/onboarding-routing";
import { ROUTES } from "@/lib/routes";
import { useFocusTrap } from "@/lib/use-focus-trap";

function ReadingProgressBar() {
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let rafId = 0;
    let cachedDocHeight = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    function measureHeight() {
      cachedDocHeight = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    }
    function updateBar() {
      rafId = 0;
      const el = barRef.current;
      if (!el) return;
      const ratio =
        cachedDocHeight > 0 ? Math.min(1, Math.max(0, window.scrollY / cachedDocHeight)) : 0;
      el.style.transform = `scaleX(${ratio})`;
    }
    function onScroll() {
      if (rafId) return;
      rafId = window.requestAnimationFrame(updateBar);
    }
    function onResize() {
      measureHeight();
      onScroll();
    }
    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => {
            measureHeight();
            onScroll();
          })
        : null;
    ro?.observe(document.documentElement);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize, { passive: true });
    updateBar();
    return () => {
      ro?.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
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

export function PublicHeader({
  showProgress = true,
}: {
  showProgress?: boolean;
}) {
  const { t } = useI18n();
  const { settings, principal, stores, updateSettings } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const drawerRef = useRef<HTMLDivElement>(null);

  const isDark = settings.themeMode === "dark";
  const isSignedIn = Boolean(principal);

  useFocusTrap(drawerRef, {
    active: mobileMenuOpen,
    onEscape: () => setMobileMenuOpen(false),
    lockScroll: true,
  });

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/92 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:px-6 lg:gap-4">
        <div className="flex items-center gap-3 lg:gap-6">
          <Link
            to={ROUTES.home}
            className="flex shrink-0 items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Meow96Mark size={32} />
            <div className="flex items-baseline gap-1.5">
              <span className="meow-font-studio text-lg font-bold tracking-tight text-foreground">
                MEOW<span className="text-[#ff6b1a]">96</span>
              </span>
              <span className="hidden rounded-full bg-accent px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-accent-foreground sm:inline">
                {t("landing.brandBadge")}
              </span>
            </div>
          </Link>

          <DesktopPrimaryNav ariaLabel={t("marketing.nav.primaryAria")} />
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <CommandTriggerButton className="hidden xl:inline-flex" />

          <div className="hidden items-center gap-1.5 md:flex">
            <LanguageSwitcher compact />
            <button
              type="button"
              aria-label={isDark ? t("marketing.theme.toLight") : t("marketing.theme.toDark")}
              onClick={() => updateSettings({ themeMode: isDark ? "light" : "dark" })}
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
              to={resolveMerchantPortalRoute(principal, stores)}
              className="inline-flex h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full bg-primary px-3.5 text-xs font-bold text-primary-foreground shadow-xs transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>{t("landing.nav.openConsole")}</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </Link>
          ) : (
            <Link
              to={`${ROUTES.consoleAuth}?tab=signup`}
              className="inline-flex h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full bg-primary px-3.5 text-xs font-bold text-primary-foreground shadow-xs transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span>Open Console</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </Link>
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

      {mobileMenuOpen && (
        <div ref={drawerRef} className="border-t border-border bg-card px-4 py-4 lg:hidden">
          <MobilePrimaryNavList onNavigate={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {showProgress && <ReadingProgressBar />}
    </header>
  );
}
