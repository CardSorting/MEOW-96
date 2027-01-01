// [LAYER: UI]
import { ArrowLeft, Home, LockKeyhole, LogOut, ShieldAlert } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useI18n } from "@/i18n/context";
import { ADMIN_ROUTE_PERMISSION, resolveAdminRoleMeta } from "@/lib/admin-access";
import { ROUTES } from "@/lib/routes";
import type { PlatformPrincipal } from "@/types/galx";

interface AdminAccessDeniedViewProps {
  principal: PlatformPrincipal;
  onSignOut: () => Promise<void> | void;
  reason?: string;
}

export function AdminAccessDeniedView({
  principal,
  onSignOut,
  reason,
}: AdminAccessDeniedViewProps) {
  const { t } = useI18n();
  const navigate = useNavigate();

  async function handleSwitchAccount() {
    await onSignOut();
    navigate(`${ROUTES.consoleAuth}?reason=admin_auth_required`, { replace: true });
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-12 text-foreground">
      <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-sm sm:p-8">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-destructive/30 bg-destructive/10 text-destructive">
            <ShieldAlert className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-destructive/30 bg-destructive/10 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-destructive">
              <LockKeyhole className="h-3 w-3" aria-hidden="true" />
              <span>{t("admin.ext.access.badge403")}</span>
            </div>
            <h1 className="pt-1 text-xl font-semibold tracking-tight text-foreground">
              {t("admin.ext.access.title")}
            </h1>
            <p className="text-sm text-muted-foreground">
              {reason || t("admin.ext.access.defaultReason")}
            </p>
          </div>
        </div>

        <div className="mt-5 space-y-3 rounded-xl border border-border bg-muted/40 p-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-muted-foreground">{t("admin.ext.access.identity")}</span>
            <span className="font-mono font-medium text-foreground">
              {principal.email || principal.display_name || principal.account_id || principal.tenant_id}
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-muted-foreground">{t("admin.ext.access.workspaceRole")}</span>
            <span className="rounded-md border border-border bg-background px-2 py-0.5 font-mono text-[11px] font-semibold text-foreground">
              {principal.role_id}
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-muted-foreground">{t("admin.ext.access.platformRole")}</span>
            <span className="font-mono text-[11px] text-muted-foreground">
              {principal.platform_role || "none (tenant-scoped only)"}
            </span>
          </div>
          <p className="border-t border-border/70 pt-2.5 text-[11px] leading-relaxed text-muted-foreground">
            Store owners and workspace admins manage their own stores inside the Merchant Console, which is isolated from cross-tenant Platform Administration. If you should have operator access, ask a Super Admin to assign a platform role or add your account to the deployment allowlist.
          </p>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-2.5">
          <Link
            to={ROUTES.consoleOverview}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-xs hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t("admin.ext.access.returnConsole")}</span>
          </Link>
          <button
            type="button"
            onClick={() => void handleSwitchAccount()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3.5 py-2 text-xs font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t("admin.ext.access.switchAccount")}</span>
          </button>
          <Link
            to={ROUTES.home}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Home className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t("store.nav.home")}</span>
          </Link>
        </div>
      </div>
    </div>
  );
}

interface AdminSectionRestrictedCardProps {
  route: string;
  platformRole?: string | null;
}

export function AdminSectionRestrictedCard({
  route,
  platformRole,
}: AdminSectionRestrictedCardProps) {
  const { t } = useI18n();
  const roleMeta = resolveAdminRoleMeta(platformRole, t);
  const cleanRoute = route.split("?")[0].replace(/\/+$/, "") || "/";
  const requiredPerm = ADMIN_ROUTE_PERMISSION[cleanRoute] ?? "platform:admin";

  return (
    <div className="mx-auto my-8 max-w-xl rounded-2xl border border-border bg-card p-6 shadow-xs">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400">
          <LockKeyhole className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-lg font-semibold text-foreground">
            {t("admin.ext.access.sectionRestricted", { role: roleMeta.label })}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("admin.ext.common.readOnlyPerm", { permission: requiredPerm })}
          </p>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-border pt-4">
        <Link
          to={ROUTES.adminRoot}
          className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t("admin.ext.access.backOverview")}</span>
        </Link>
        <Link
          to={ROUTES.consoleOverview}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-2 text-xs font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span>{t("common.openConsole")}</span>
        </Link>
      </div>
    </div>
  );
}
