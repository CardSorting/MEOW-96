// [LAYER: UI]
import { Plus } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import { ROUTES } from "@/lib/routes";

export function ConsoleQuickCreateMenu({
  onCreateStore: _onCreateStore,
}: {
  onCreateStore?: () => void;
}) {
  const { t } = useI18n();
  const { activeStore } = useAuth();
  const { pathname } = useLocation();
  const isActive = pathname === ROUTES.consoleCreate;

  if (!activeStore) {
    return null;
  }

  return (
    <Link
      to={ROUTES.consoleCreate}
      aria-label={t("console.ext.quickCreate.menuAria")}
      aria-current={isActive ? "page" : undefined}
      className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold shadow-2xs transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
        isActive
          ? "bg-primary/15 text-primary ring-1 ring-primary/40"
          : "bg-primary text-primary-foreground"
      }`}
    >
      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
      <span>{t("common.create")}</span>
    </Link>
  );
}
