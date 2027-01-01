// [LAYER: UI]
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  CreditCard,
  Globe,
  KeyRound,
  Moon,
  Palette,
  Plus,
  Settings as SettingsIcon,
  Store,
  Sun,
  Tag,
  UserPlus,
  Users,
} from "lucide-react";
import {
  createScopedToken,
  listPlatformRoles,
  listScopedTokens,
  revokeScopedToken,
} from "@/api/auth";
import {
  createPromotion,
  createStaffUser,
  getOpsOverview,
  peekOpsOverview,
  revokeStaffSessions,
  updateStaffUserRole,
} from "@/api/console";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { TwoFactorSettingsCard } from "@/components/auth/TwoFactorSettingsCard";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Field, Input, Select } from "@/components/ui/Input";
import { LocalePackManager } from "@/components/ui/LocalePackManager";
import { PageHeader } from "@/components/ui/PageHeader";
import { PlanUpgradeBanner } from "@/components/console/PlanUpgradeBanner";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { ErrorState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import { ROUTES } from "@/lib/routes";
import {
  canManageTeam,
  canManageTokens,
  formatPlanTierLabel,
} from "@/lib/tenant-access";
import type {
  CmsPromotionRecord,
  CmsRole,
  PlatformRoleInfo,
  PortalUserView,
  ScopedTokenSummary,
} from "@/types/galx";
import { ConsoleMobileSaveBar } from "./ConsoleMobileSaveBar";
import { NoStoreState } from "./NoStoreState";
import { SettingsDevelopersTab } from "./SettingsDevelopersTab";

import type { TranslationKey } from "@/i18n/registry";

type SettingsTab = "general" | "team" | "discounts" | "languages" | "developers";

const SETTINGS_TABS: { key: SettingsTab; labelKey: TranslationKey; icon: typeof SettingsIcon }[] = [
  { key: "general", labelKey: "console.ext.settings.general", icon: Store },
  { key: "team", labelKey: "console.ext.settings.team", icon: Users },
  { key: "discounts", labelKey: "console.ext.settings.discounts", icon: Tag },
  { key: "languages", labelKey: "lang.switcherLabel", icon: Globe },
  { key: "developers", labelKey: "console.ext.settings.developers", icon: KeyRound },
];

export function SettingsPage() {
  const { section: rawSection } = useParams<{ section?: string }>();
  const navigate = useNavigate();
  const { activeStore, activeSlug, principal, settings, updateSettings } = useAuth();
  const { toast } = useToast();
  const { t, formatMoney } = useI18n();
  const [searchParams] = useSearchParams();

  const rawTab = (rawSection || searchParams.get("tab")) as SettingsTab | null;
  const activeTab: SettingsTab = SETTINGS_TABS.some((item) => item.key === rawTab)
    ? (rawTab as SettingsTab)
    : "general";

  const [staff, setStaff] = useState<PortalUserView[]>([]);
  const [promotions, setPromotions] = useState<CmsPromotionRecord[]>([]);
  const [tokens, setTokens] = useState<ScopedTokenSummary[]>([]);
  const [roles, setRoles] = useState<PlatformRoleInfo[]>([
    { role_id: "tenant_owner", description: "Full workspace owner access", permissions: [] },
    { role_id: "inference_developer", description: "Execute inference runs", permissions: [] },
    { role_id: "security_admin", description: "Manage security & tokens", permissions: [] },
    { role_id: "auditor_readonly", description: "Read-only audit access", permissions: [] },
    { role_id: "service_worker", description: "Automated service tasks", permissions: [] },
  ]);
  const [tokenRole, setTokenRole] = useState("tenant_owner");
  const allowManageTeam = canManageTeam(principal);
  const allowManageTokens = canManageTokens(principal);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [staffEmail, setStaffEmail] = useState("");
  const [staffName, setStaffName] = useState("");
  const [staffPass, setStaffPass] = useState("");
  const [staffRole, setStaffRole] = useState<CmsRole>("commerce_manager");

  const [promoCode, setPromoCode] = useState("");
  const [promoPercent, setPromoPercent] = useState("15");

  const [tokenLabel, setTokenLabel] = useState("");
  const [issuedSecret, setIssuedSecret] = useState<string | null>(null);
  const [staffBusy, setStaffBusy] = useState(false);
  const [promoBusy, setPromoBusy] = useState(false);
  const [tokenBusy, setTokenBusy] = useState(false);

  const [pendingConfirm, setPendingConfirm] = useState<
    | { kind: "revoke-token"; token: ScopedTokenSummary }
    | { kind: "revoke-sessions"; user: PortalUserView }
    | { kind: "promote-owner"; user: PortalUserView }
    | null
  >(null);

  function selectTab(next: SettingsTab) {
    if (next === "general") {
      navigate(ROUTES.consoleSettings);
    } else {
      navigate(ROUTES.consoleSettingsSection(next));
    }
  }

  const load = useCallback(
    async (isCancelled?: () => boolean) => {
      const needsOps = activeTab === "team" || activeTab === "discounts";
      const needsDev = activeTab === "developers";
      if (!needsOps && !needsDev) {
        setLoading(false);
        setError(null);
        return;
      }
      const cachedOv = needsOps && activeSlug ? peekOpsOverview(activeSlug) : null;
      if (cachedOv) {
        setStaff((cachedOv.users ?? []).filter((u) => u.account_kind === "staff"));
        setPromotions(cachedOv.promotions ?? []);
        setLoading(false);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const tasks: Promise<unknown>[] = [];
        if (needsDev) {
          tasks.push(listScopedTokens(), listPlatformRoles());
        }
        if (needsOps && activeSlug) {
          tasks.push(getOpsOverview(activeSlug));
        }
        const results = await Promise.allSettled(tasks);
        if (isCancelled?.()) return;
        const anyFulfilled = results.length === 0 || results.some((r) => r.status === "fulfilled");
        if (!anyFulfilled) {
          const firstErr = results.find((r) => r.status === "rejected");
          throw firstErr && firstErr.status === "rejected"
            ? firstErr.reason
            : new Error("Failed to load settings");
        }
        let cursor = 0;
        if (needsDev) {
          const tokRes = results[cursor++] as PromiseSettledResult<Awaited<ReturnType<typeof listScopedTokens>>>;
          const roleRes = results[cursor++] as PromiseSettledResult<Awaited<ReturnType<typeof listPlatformRoles>>>;
          if (tokRes?.status === "fulfilled") setTokens(tokRes.value);
          if (roleRes?.status === "fulfilled" && roleRes.value.length > 0) {
            const tenantRoles = roleRes.value.filter(
              (r) => r.scope !== "platform" && !r.role_id.startsWith("platform_"),
            );
            if (tenantRoles.length > 0) {
              setRoles(tenantRoles);
              setTokenRole((prev) =>
                tenantRoles.some((r) => r.role_id === prev) ? prev : tenantRoles[0].role_id,
              );
            }
          }
        }
        if (needsOps && activeSlug) {
          const ovRes = results[cursor++] as PromiseSettledResult<Awaited<ReturnType<typeof getOpsOverview>>>;
          if (ovRes?.status === "fulfilled") {
            setStaff((ovRes.value?.users ?? []).filter((u) => u.account_kind === "staff"));
            setPromotions(ovRes.value?.promotions ?? []);
          }
        }
      } catch (err) {
        if (!isCancelled?.()) {
          setError(err instanceof Error ? err.message : "Failed to load settings");
        }
      } finally {
        if (!isCancelled?.()) {
          setLoading(false);
        }
      }
    },
    [activeSlug, activeTab],
  );

  useEffect(() => {
    let cancelled = false;
    void load(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [load]);

  async function handleAddStaff(e: FormEvent) {
    e.preventDefault();
    if (!activeSlug) return;
    setStaffBusy(true);
    try {
      const created = await createStaffUser(activeSlug, {
        email: staffEmail.trim(),
        name: staffName.trim(),
        password: staffPass,
        role: staffRole,
      });
      if (created.account_kind === "staff") {
        setStaff((prev) => [
          created,
          ...prev.filter((u) => u.user_id !== created.user_id),
        ]);
      }
      toast({ kind: "success", title: "Team member added", description: staffEmail.trim() });
      setStaffEmail("");
      setStaffName("");
      setStaffPass("");
    } catch (err) {
      toast({
        kind: "error",
        title: "Failed to add team member",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setStaffBusy(false);
    }
  }

  async function handleRoleChange(user: PortalUserView, role: CmsRole) {
    if (!activeSlug) return;
    if (role === "site_owner" && user.role !== "site_owner") {
      setPendingConfirm({ kind: "promote-owner", user });
      return;
    }
    try {
      const updated = await updateStaffUserRole(activeSlug, user.user_id, role);
      setStaff((prev) =>
        prev.map((u) => (u.user_id === updated.user_id ? updated : u)),
      );
      toast({ kind: "success", title: `Role updated to ${formatStatusLabel(role)}` });
    } catch (err) {
      toast({
        kind: "error",
        title: "Failed to update role",
        description: err instanceof Error ? err.message : "Error",
      });
    }
  }

  async function handleAddPromo(e: FormEvent) {
    e.preventDefault();
    if (!activeSlug) return;
    const pct = Number.parseFloat(promoPercent || "0");
    if (!Number.isFinite(pct) || pct <= 0 || pct > 100) {
      toast({ kind: "error", title: "Discount percentage must be between 1 and 100%" });
      return;
    }
    setPromoBusy(true);
    try {
      const created = await createPromotion(activeSlug, {
        code: promoCode.trim().toUpperCase(),
        kind: "percent_bps",
        value: Math.round(pct * 100),
        min_order_cents: 0,
      });
      setPromotions((prev) => [
        created,
        ...prev.filter((p) => p.promo_id !== created.promo_id && p.code !== created.code),
      ]);
      toast({ kind: "success", title: `Promotion ${promoCode.trim().toUpperCase()} created` });
      setPromoCode("");
    } catch (err) {
      toast({
        kind: "error",
        title: "Failed to create promotion",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setPromoBusy(false);
    }
  }

  async function handleIssueToken(e: FormEvent) {
    e.preventDefault();
    if (!tokenLabel.trim()) return;
    setTokenBusy(true);
    try {
      const { bearer_token, ...summary } = await createScopedToken({
        label: tokenLabel.trim(),
        role_id: tokenRole,
      });
      setIssuedSecret(bearer_token);
      setTokens((prev) => [
        summary,
        ...prev.filter((item) => item.token_id !== summary.token_id),
      ]);
      setTokenLabel("");
      toast({ kind: "success", title: "Integration key created" });
    } catch (err) {
      toast({
        kind: "error",
        title: "Failed to create integration key",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setTokenBusy(false);
    }
  }

  if (loading && tokens.length === 0 && staff.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader
          title={t("console.page.settings")}
          description={t("console.page.settingsDesc")}
        />
        <TableSkeleton rows={4} columns={3} label="Loading store settings..." />
      </div>
    );
  }

  if (error) return <ErrorState message={error} onRetry={() => void load()} />;

  const hasTeamDraft =
    activeTab === "team" && Boolean(activeSlug) && Boolean(staffName.trim() || staffEmail.trim());
  const hasPromoDraft =
    activeTab === "discounts" && Boolean(activeSlug) && Boolean(promoCode.trim());
  const showMobileSaveBar = hasTeamDraft || hasPromoDraft;

  return (
    <div className={showMobileSaveBar ? "space-y-6 pb-24 lg:pb-0" : "space-y-6"}>
      <PageHeader
        title={t("console.page.settings")}
        description={t("console.page.settingsDesc")}
        actions={
          <Link
            to={ROUTES.consoleBilling}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0"
          >
            <CreditCard className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            {t("console.ext.billing.pageTitle")}
          </Link>
        }
      />

      {/* Settings Hub Layout (mobile/tablet tab strip; desktop uses ConsoleLayout header sections) */}
      <div className="space-y-6">
        <div
          role="tablist"
          aria-label={t("console.page.settings")}
          className="no-scrollbar flex flex-nowrap gap-1.5 overflow-x-auto rounded-xl border border-border bg-card p-1.5 lg:hidden"
        >
          {SETTINGS_TABS.map((item) => {
            const Icon = item.icon;
            const selected = activeTab === item.key;
            return (
              <button
                key={item.key}
                id={`settings-tab-${item.key}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls="settings-tabpanel"
                onClick={() => selectTab(item.key)}
                className={`inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:min-h-0 ${selected
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{t(item.labelKey)}</span>
              </button>
            );
          })}
        </div>

        <div id="settings-tabpanel" role="tabpanel" aria-labelledby={`settings-tab-${activeTab}`} className="min-w-0">
          {activeTab === "general" && (
            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader
                  title="Merchant Account & Store Details"
                  description="Your account profile, active plan, and active store."
                  actions={<SettingsIcon className="h-4 w-4 text-primary" aria-hidden="true" />}
                />
                <CardBody className="space-y-4 text-xs">
                  <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="rounded-lg border border-border bg-background-lighter p-3">
                      <dt className="text-muted-foreground">Owner name</dt>
                      <dd className="mt-0.5 font-semibold text-foreground">
                        {principal?.display_name || "Merchant"}
                      </dd>
                    </div>
                    <div className="rounded-lg border border-border bg-background-lighter p-3">
                      <dt className="text-muted-foreground">Account email</dt>
                      <dd className="mt-0.5 truncate font-semibold text-foreground">
                        {principal?.email || "—"}
                      </dd>
                    </div>
                    <div className="rounded-lg border border-border bg-background-lighter p-3">
                      <dt className="text-muted-foreground">{t("console.activeStore")}</dt>
                      <dd className="mt-0.5 font-semibold text-foreground">
                        {activeStore?.name || t("console.noStoreSelected")}
                      </dd>
                    </div>
                    <div className="rounded-lg border border-border bg-background-lighter p-3">
                      <dt className="text-muted-foreground">{t("admin.ext.common.planTier")}</dt>
                      <dd className="mt-0.5 font-semibold text-foreground">
                        {formatPlanTierLabel(principal?.plan_tier)}
                      </dd>
                    </div>
                  </dl>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <Link
                      to={ROUTES.consoleStorefront}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0 sm:h-8"
                    >
                      <Palette className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      Customize Storefront Design
                    </Link>
                    <Link
                      to={ROUTES.consoleBilling}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0 sm:h-8"
                    >
                      <CreditCard className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      Manage Plan &amp; Payouts
                    </Link>
                  </div>
                  {(principal?.plan_tier === "free" || !principal?.plan_tier) && (
                    <PlanUpgradeBanner
                      compact
                      title="Unlock unlimited products, custom domains &amp; lower platform fees"
                      description="Upgrade from Starter to Global ($9/mo), Growth ($29/mo), or Studio ($79/mo) with instant Stripe Checkout or prorated switching."
                      currentTier={principal?.plan_tier ?? "free"}
                      targetPlan="global"
                    />
                  )}
                </CardBody>
              </Card>

              <TwoFactorSettingsCard />

              <Card>
                <CardHeader
                  title="Console Appearance"
                  description="Choose how your Seller Console looks on this device."
                />
                <CardBody className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background-lighter p-3.5">
                    <div>
                      <p className="text-xs font-semibold text-foreground">Color mode</p>
                      <p className="text-[11px] text-muted-foreground">
                        Currently using {settings.themeMode === "dark" ? "Dark" : "Light"} theme
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="min-h-11 sm:min-h-0"
                      onClick={() =>
                        updateSettings({
                          themeMode: settings.themeMode === "dark" ? "light" : "dark",
                        })
                      }
                    >
                      {settings.themeMode === "dark" ? (
                        <>
                          <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                          Switch to Light
                        </>
                      ) : (
                        <>
                          <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                          Switch to Dark
                        </>
                      )}
                    </Button>
                  </div>
                </CardBody>
              </Card>
            </div>
          )}

          {activeTab === "team" && (
            !activeSlug ? (
              <NoStoreState description="Select or create a store to manage team members and roles." />
            ) : (
              <Card>
                <CardHeader
                  title="Merchant Team & Permissions"
                  description="Invite staff operators and manage storefront role assignments."
                  actions={<UserPlus className="h-4 w-4 text-primary" aria-hidden="true" />}
                />
                <CardBody className="space-y-4">
                  {!allowManageTeam && (
                    <div
                      role="status"
                      className="rounded-lg border border-amber-300/60 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200"
                    >
                      Your current role (<span className="font-mono">{principal?.role_id}</span>) has read-only access to team settings. Ask a Workspace Owner to invite staff or change roles.
                    </div>
                  )}
                  {allowManageTeam && (
                  <form id="settings-add-staff-form" onSubmit={handleAddStaff} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <Field label={t("console.ext.common.name")} htmlFor="staff-name" required>
                      <Input
                        id="staff-name"
                        placeholder="Alex Operator"
                        required
                        value={staffName}
                        onChange={(e) => setStaffName(e.target.value)}
                        className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
                      />
                    </Field>
                    <Field label={t("console.auth.email")} htmlFor="staff-email" required>
                      <Input
                        id="staff-email"
                        type="email"
                        placeholder="staff@store.com"
                        required
                        value={staffEmail}
                        onChange={(e) => setStaffEmail(e.target.value)}
                        className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
                      />
                    </Field>
                    <Field label="Temporary Password" htmlFor="staff-pass" required>
                      <Input
                        id="staff-pass"
                        type="password"
                        minLength={8}
                        placeholder="At least 8 characters"
                        required
                        value={staffPass}
                        onChange={(e) => setStaffPass(e.target.value)}
                        className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
                      />
                    </Field>
                    <Field label="Role" htmlFor="staff-role">
                      <Select
                        id="staff-role"
                        value={staffRole}
                        onChange={(e) => setStaffRole(e.target.value as CmsRole)}
                        className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
                      >
                        <option value="commerce_manager">Commerce Manager</option>
                        <option value="support_agent">Support Agent</option>
                        <option value="warehouse_operator">Warehouse Operator</option>
                        <option value="ops_admin">Ops Admin</option>
                        <option value="auditor_readonly">Read-Only Auditor</option>
                      </Select>
                    </Field>
                    <Button
                      type="submit"
                      size="sm"
                      loading={staffBusy}
                      className="min-h-11 w-full sm:col-span-2 sm:min-h-0 sm:w-fit lg:col-span-4"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Add Team Member
                    </Button>
                  </form>
                  )}

                  <div className="divide-y divide-border rounded-lg border border-border">
                    {staff.length === 0 ? (
                      <div className="p-4 text-center text-xs text-muted-foreground">
                        No team accounts configured yet.
                      </div>
                    ) : (
                      staff.map((u) => (
                        <div key={u.user_id} className="flex flex-col gap-3 p-3.5 text-xs sm:flex-row sm:items-center sm:justify-between">
                          <div className="min-w-0">
                            <div className="truncate font-medium">
                              {u.display_name || u.name || u.email}
                            </div>
                            <div className="truncate text-muted-foreground">{u.email}</div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              aria-label={`Role for ${u.email}`}
                              value={u.role}
                              disabled={!allowManageTeam}
                              onChange={(e) => void handleRoleChange(u, e.target.value as CmsRole)}
                              className="min-h-11 flex-1 rounded-lg border border-input bg-background px-2.5 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 sm:min-h-0 sm:h-8 sm:flex-none sm:rounded sm:px-2 sm:text-xs"
                            >
                              <option value="commerce_manager">Commerce Manager</option>
                              <option value="support_agent">Support Agent</option>
                              <option value="warehouse_operator">Warehouse Operator</option>
                              <option value="ops_admin">Ops Admin</option>
                              <option value="auditor_readonly">Read-Only Auditor</option>
                              <option value="site_owner">Site Owner</option>
                            </select>
                            {allowManageTeam && (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="min-h-11 sm:min-h-0"
                                onClick={() => setPendingConfirm({ kind: "revoke-sessions", user: u })}
                              >
                                {t("admin.ext.users.revokeSessions")}
                              </Button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </CardBody>
              </Card>
            )
          )}

          {activeTab === "discounts" && (
            !activeSlug ? (
              <NoStoreState description="Select or create a store to configure discount codes and promotions." />
            ) : (
              <Card>
                <CardHeader
                  title="Store Promotions & Discount Codes"
                  description="Codes validated automatically at customer checkout."
                  actions={<Tag className="h-4 w-4 text-primary" aria-hidden="true" />}
                />
                <CardBody className="space-y-4">
                  <form id="settings-add-promo-form" onSubmit={handleAddPromo} className="grid gap-2.5 sm:grid-cols-[1fr_140px_auto] sm:items-end">
                    <Field label={t("store.cart.promoLabel")} htmlFor="promo-code" required>
                      <Input
                        id="promo-code"
                        placeholder="SAVE15"
                        required
                        value={promoCode}
                        onChange={(e) => setPromoCode(e.target.value)}
                        className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
                      />
                    </Field>
                    <Field label={`${t("store.cart.discount")} (%)`} htmlFor="promo-pct" required>
                      <Input
                        id="promo-pct"
                        type="number"
                        min="1"
                        max="100"
                        step="1"
                        required
                        value={promoPercent}
                        onChange={(e) => setPromoPercent(e.target.value)}
                        className="min-h-11 text-base sm:min-h-0 sm:h-9 sm:text-sm"
                      />
                    </Field>
                    <Button type="submit" size="md" loading={promoBusy} className="min-h-11 w-full sm:min-h-0 sm:w-auto">
                      {t("console.ext.quickCreate.discount")}
                    </Button>
                  </form>

                  <div className="divide-y divide-border rounded-lg border border-border">
                    {promotions.length === 0 ? (
                      <div className="p-4 text-center text-xs text-muted-foreground">
                        {t("console.ext.common.noResults")}
                      </div>
                    ) : (
                      promotions.map((p) => (
                        <div key={p.promo_id} className="flex items-center justify-between p-3 text-xs">
                          <div>
                            <span className="font-mono font-semibold">{p.code}</span>
                            <span className="ms-2 text-muted-foreground">
                              {p.kind === "percent_bps"
                                ? `${(p.value / 100).toFixed(0)}% off`
                                : formatMoney(p.value)}
                            </span>
                          </div>
                          <Badge tone={statusTone(p.active ? "active" : "inactive")}>
                            {p.used_count} uses
                          </Badge>
                        </div>
                      ))
                    )}
                  </div>
                </CardBody>
              </Card>
            )
          )}

          {activeTab === "languages" && <LocalePackManager />}

          {activeTab === "developers" && (
            <SettingsDevelopersTab
              tokens={tokens}
              roles={roles}
              tokenLabel={tokenLabel}
              onTokenLabelChange={setTokenLabel}
              tokenRole={tokenRole}
              onTokenRoleChange={setTokenRole}
              tokenBusy={tokenBusy}
              issuedSecret={issuedSecret}
              onDismissSecret={() => setIssuedSecret(null)}
              onIssueToken={(e) => void handleIssueToken(e)}
              onRequestRevoke={(tok) => setPendingConfirm({ kind: "revoke-token", token: tok })}
              canManageTokens={allowManageTokens}
            />
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(pendingConfirm)}
        onClose={() => setPendingConfirm(null)}
        tone={pendingConfirm?.kind === "promote-owner" ? "warning" : "destructive"}
        title={
          pendingConfirm?.kind === "revoke-token"
            ? `Revoke integration key "${pendingConfirm.token.label}"?`
            : pendingConfirm?.kind === "revoke-sessions"
              ? `Revoke active sessions for ${pendingConfirm.user.email}?`
              : pendingConfirm?.kind === "promote-owner"
                ? `Grant Owner role to ${pendingConfirm.user.email}?`
                : "Confirm change"
        }
        description={
          pendingConfirm?.kind === "revoke-token"
            ? "Any connected app using this key will immediately stop receiving access."
            : pendingConfirm?.kind === "revoke-sessions"
              ? "This signs out all active sessions for this team member."
              : "Owners have full billing, team management, and storefront control."
        }
        confirmLabel={
          pendingConfirm?.kind === "promote-owner" ? "Grant Owner Role" : "Revoke"
        }
        onConfirm={async () => {
          if (!pendingConfirm) return;
          const act = pendingConfirm;
          setPendingConfirm(null);
          try {
            if (act.kind === "revoke-token") {
              await revokeScopedToken(act.token.token_id);
              const revokedAt = new Date().toISOString();
              setTokens((prev) =>
                prev.map((tok) =>
                  tok.token_id === act.token.token_id ? { ...tok, revoked_at: revokedAt } : tok,
                ),
              );
              toast({ kind: "success", title: `Key "${act.token.label}" revoked` });
            } else if (act.kind === "revoke-sessions" && activeSlug) {
              await revokeStaffSessions(activeSlug, act.user.user_id);
              toast({ kind: "success", title: `Sessions revoked for ${act.user.email}` });
            } else if (act.kind === "promote-owner" && activeSlug) {
              const updated = await updateStaffUserRole(activeSlug, act.user.user_id, "site_owner");
              setStaff((prev) =>
                prev.map((u) => (u.user_id === updated.user_id ? updated : u)),
              );
              toast({ kind: "success", title: `${act.user.email} updated to Site Owner` });
            }
          } catch (err) {
            toast({
              kind: "error",
              title: "Action failed",
              description: err instanceof Error ? err.message : "Error",
            });
          }
        }}
      />
      <ConsoleMobileSaveBar
        visible={showMobileSaveBar}
        saving={hasTeamDraft ? staffBusy : promoBusy}
        message={hasTeamDraft ? "Ready to add team member" : `Promo ${promoCode.trim().toUpperCase()}`}
        saveLabel={hasTeamDraft ? "Add Member" : "Create Promo"}
        onSave={() => {
          const formId = hasTeamDraft ? "settings-add-staff-form" : "settings-add-promo-form";
          const form = document.getElementById(formId) as HTMLFormElement | null;
          form?.requestSubmit();
        }}
        onDiscard={() => {
          if (hasTeamDraft) {
            setStaffName("");
            setStaffEmail("");
            setStaffPass("");
          } else {
            setPromoCode("");
          }
        }}
      />
    </div>
  );
}
