// [LAYER: UI]
import { Link } from "react-router-dom";
import { Layers } from "lucide-react";
import { useI18n } from "@/i18n/context";
import { ROUTES } from "@/lib/routes";

export function DiscoverFooter() {
  const { t } = useI18n();
  return (
    <footer className="mt-14 border-t border-border bg-card/60 py-8 text-xs text-muted-foreground">
      <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-4 sm:flex-row sm:items-center sm:px-6">
        <div className="flex items-center gap-2 text-foreground">
          <div className="flex h-6 w-6 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
          </div>
          <span className="font-bold">GALX {t("landing.nav.marketplace")}</span>
          <span className="text-muted-foreground">· {t("discover.footerTagline")}</span>
        </div>
        <nav aria-label={t("landing.nav.marketplace")} className="flex flex-wrap items-center gap-4">
          <Link to={ROUTES.home} className="hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm">
            {t("store.nav.home")}
          </Link>
          <Link to={ROUTES.play} className="hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm">
            Play
          </Link>
          <Link to={ROUTES.sell} className="hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm">
            Sell
          </Link>
          <Link to={ROUTES.compare} className="hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm">
            Compare
          </Link>
          <Link to={ROUTES.pricing} className="hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm">
            Pricing
          </Link>
          <Link to={ROUTES.templates} className="hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm">
            Templates
          </Link>
          <Link to={ROUTES.solutions} className="hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm">
            Solutions
          </Link>
          <Link to={ROUTES.tools} className="hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm">
            Tools
          </Link>
          <Link to={ROUTES.benchmarks} className="hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm">
            Benchmarks
          </Link>
          <Link to={ROUTES.alternatives} className="hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm">
            {t("discover.alternatives")}
          </Link>
          <Link to={ROUTES.blog} className="hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm">
            {t("discover.blog")}
          </Link>
          <Link to={ROUTES.discover} className="hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm">
            {t("console.nav.products")}
          </Link>
          <Link to={ROUTES.discoverStores} className="hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm">
            {t("discover.stores")}
          </Link>
          <Link to={ROUTES.discoverApps} className="hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm">
            {t("discover.microApps")}
          </Link>
          <Link to={ROUTES.consoleOverview} className="hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm">
            {t("common.openConsole")}
          </Link>
          <Link to={ROUTES.terms} className="hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm">
            {t("store.footer.termsOfService")}
          </Link>
        </nav>
      </div>
    </footer>
  );
}
