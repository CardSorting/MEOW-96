// [LAYER: UI]
import { Link } from "react-router-dom";
import { AccessibilityMenu } from "@/components/ui/AccessibilityMenu";
import { LanguageSwitcher } from "@/components/ui/LanguageSwitcher";
import { useI18n } from "@/i18n/context";
import { hasAdminSurfaceAccess } from "@/lib/admin-access";
import { useAuth } from "@/lib/auth-context";
import { ROUTES } from "@/lib/routes";
import { NOT_FOUND_SEO_META, usePageSeo } from "@/lib/seo";

export function NotFoundPage() {
  usePageSeo(NOT_FOUND_SEO_META);
  const { t } = useI18n();
  const { principal } = useAuth();
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="flex min-h-screen flex-col items-center justify-center bg-background p-6"
    >
      <div className="mb-4 flex items-center gap-2">
        <LanguageSwitcher compact align="end" />
        <AccessibilityMenu compact />
      </div>
      <div className="max-w-md space-y-4 rounded-xl border border-border bg-card p-6 text-center">
        <div className="font-mono text-xs font-semibold text-primary">
          {t("common.notFoundCode")}
        </div>
        <h1 className="text-lg font-semibold">{t("common.notFoundTitle")}</h1>
        <p className="text-xs text-muted-foreground">
          {t("common.notFoundDesc")}
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <Link
            to={ROUTES.home}
            className="inline-flex h-8 items-center rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground"
          >
            GALX Home
          </Link>
          <Link
            to={ROUTES.consoleOverview}
            className="inline-flex h-8 items-center rounded-lg border border-border px-3 text-xs font-medium"
          >
            {t("common.openConsole")}
          </Link>
          {hasAdminSurfaceAccess(principal) && (
            <Link
              to={ROUTES.adminRoot}
              className="inline-flex h-8 items-center rounded-lg border border-border px-3 text-xs font-medium"
            >
              {t("common.platformAdmin")}
            </Link>
          )}
        </div>
      </div>
    </main>
  );
}
