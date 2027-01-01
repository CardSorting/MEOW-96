// [LAYER: UI]
import { BookOpen, Film, LayoutGrid, ShieldAlert } from "lucide-react";
import { Link } from "react-router-dom";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { useI18n } from "@/i18n/context";
import { applyAppToggleToConfig, type ConsoleAppId } from "@/lib/console-apps";
import { ROUTES } from "@/lib/routes";
import type { StorefrontBrandingConfig } from "@/types/galx";

export function StorefrontModulesCard({
  config,
  onChange,
}: {
  config: StorefrontBrandingConfig;
  onChange: (patch: Partial<StorefrontBrandingConfig>) => void;
}) {
  const { t } = useI18n();
  function toggleModuleApp(appId: ConsoleAppId, enabled: boolean) {
    const next = applyAppToggleToConfig(config, appId, enabled);
    onChange({
      enabledApps: next.enabledApps,
      ebooksEnabled: next.ebooksEnabled,
      mediaEnabled: next.mediaEnabled,
    });
  }
  return (
    <Card>
      <CardHeader
        title={t("console.ext.storefront.modules")}
        description="Choose which commerce extensions appear in your storefront header and navigation — including eBooks and Audio/Video."
      />
      <CardBody className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-background-lighter p-4">
          <label className="inline-flex items-center gap-2.5 text-sm font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(config.ebooksEnabled)}
              onChange={(e) => toggleModuleApp("ebooks", e.target.checked)}
            />
            <BookOpen className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>Enable PDF / EPUB eBook Library &amp; Reader</span>
          </label>
          <Link
            to={ROUTES.consoleEbooks}
            className="text-xs font-medium text-primary hover:underline"
          >
            {t("console.ext.common.manage")} {t("console.nav.ebooks")} &rarr;
          </Link>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border bg-background-lighter p-4">
          <label className="inline-flex items-center gap-2.5 text-sm font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(config.mediaEnabled)}
              onChange={(e) => toggleModuleApp("media", e.target.checked)}
            />
            <Film className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>Enable Audio/Music &amp; Video Clips Showcase</span>
          </label>
          <Link
            to={ROUTES.consoleMedia}
            className="text-xs font-medium text-primary hover:underline"
          >
            {t("console.ext.common.manage")} {t("console.nav.media")} &rarr;
          </Link>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/20 p-4 text-xs">
          <div className="flex items-center gap-2 text-muted-foreground">
            <ShieldAlert className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>
              {t("console.ext.compliance.subtitle")}
            </span>
          </div>
          <Link
            to={ROUTES.consoleCompliance}
            className="font-medium text-primary hover:underline"
          >
            {t("console.nav.compliance")} &rarr;
          </Link>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/20 p-4 text-xs">
          <div className="flex items-center gap-2 text-muted-foreground">
            <LayoutGrid className="h-4 w-4 text-primary" aria-hidden="true" />
            <span>
              Want to show or hide other seller tools (Zenith AI, Buyer Inbox &amp; Memberships, Suppliers, Support) in your console sidebar?
            </span>
          </div>
          <Link
            to={ROUTES.consoleApps}
            className="font-medium text-primary hover:underline"
          >
            Manage Console Apps &rarr;
          </Link>
        </div>
      </CardBody>
    </Card>
  );
}
