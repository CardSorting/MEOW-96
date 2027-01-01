// [LAYER: UI]
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { RefreshCw, ShieldCheck } from "lucide-react";
import {
  listAdminUsers,
  revokeAdminUserSessions,
  setAdminUserPlatformRole,
  setAdminUserStatus,
} from "@/api/admin";
import { listPlatformRoles, listScopedTokens, revokeScopedToken } from "@/api/auth";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { DataTable } from "@/components/ui/DataTable";
import { FilterToolbar } from "@/components/ui/FilterToolbar";
import { Select } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { PageHeader } from "@/components/ui/PageHeader";
import { TableSkeleton } from "@/components/ui/Skeleton";
import { ErrorState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import {
  PLATFORM_ADMIN_ROLES,
  hasAdminPermission,
  resolveAdminRoleMeta,
} from "@/lib/admin-access";
import { useAuth } from "@/lib/auth-context";
import { formatDateTime } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import { useAsyncSequence } from "@/lib/use-async-sequence";
import type {
  AccountContainmentStatusValue,
  AdminUserRecord,
  PlatformRoleInfo,
  ScopedTokenSummary,
} from "@/types/galx";

export function AdminUsersPage() {
  const { principal } = useAuth();
  const { toast } = useToast();
  const { t } = useI18n();
  const asyncSeq = useAsyncSequence();
  const canWriteUsers = hasAdminPermission(principal, "platform:users:write");

  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [roles, setRoles] = useState<PlatformRoleInfo[]>([]);
  const [tokens, setTokens] = useState<ScopedTokenSummary[]>([]);
  const [userSearch, setUserSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [tokenFilter, setTokenFilter] = useState("all");
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingRevoke, setPendingRevoke] = useState<ScopedTokenSummary | null>(null);
  const [pendingRoleChange, setPendingRoleChange] = useState<{
    user: AdminUserRecord;
    nextRole: string | null;
  } | null>(null);
  const [containmentModal, setContainmentModal] = useState<{
    user: AdminUserRecord;
    status: AccountContainmentStatusValue;
    reason: string;
  } | null>(null);

  const load = useCallback(async () => {
    const seq = asyncSeq.next();
    setLoading(true);
    setError(null);
    try {
      const [usersRes, rolesRes, tokRes] = await Promise.all([
        listAdminUsers(),
        listPlatformRoles(),
        listScopedTokens().catch(() => []),
      ]);
      if (!asyncSeq.isCurrent(seq)) return;
      setUsers(usersRes.users);
      setRoles(
        rolesRes.length > 0 ? rolesRes : usersRes.platform_roles,
      );
      setTokens(tokRes);
      setHasLoaded(true);
    } catch (err) {
      if (!asyncSeq.isCurrent(seq)) return;
      setError(err instanceof Error ? err.message : "Failed to load platform users & roles");
    } finally {
      if (asyncSeq.isCurrent(seq)) {
        setLoading(false);
      }
    }
  }, [asyncSeq]);

  useEffect(() => {
    void load();
    return () => {
      asyncSeq.invalidate();
    };
  }, [load, asyncSeq]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter === "admins" && !u.platform_role) return false;
      if (roleFilter === "standard" && u.platform_role) return false;
      if (
        roleFilter !== "all" &&
        roleFilter !== "admins" &&
        roleFilter !== "standard" &&
        u.platform_role !== roleFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        u.email.toLowerCase().includes(q) ||
        u.display_name.toLowerCase().includes(q) ||
        u.account_id.toLowerCase().includes(q) ||
        u.primary_tenant_id.toLowerCase().includes(q)
      );
    });
  }, [users, userSearch, roleFilter]);

  const filteredTokens = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tokens.filter((tok) => {
      if (q) {
        const hit =
          tok.label.toLowerCase().includes(q) ||
          tok.role_id.toLowerCase().includes(q) ||
          tok.token_id.toLowerCase().includes(q);
        if (!hit) return false;
      }
      if (tokenFilter === "active" && tok.revoked_at) return false;
      if (tokenFilter === "revoked" && !tok.revoked_at) return false;
      return true;
    });
  }, [tokens, search, tokenFilter]);

  async function applyPlatformRoleChange(user: AdminUserRecord, nextRole: string | null) {
    if (busyId) return;
    setBusyId(user.account_id);
    try {
      const updated = await setAdminUserPlatformRole(user.account_id, nextRole);
      setUsers((prev) =>
        prev.map((row) => (row.account_id === updated.account_id ? updated : row)),
      );
      toast({
        kind: "success",
        title: updated.platform_role
          ? `Assigned ${resolveAdminRoleMeta(updated.platform_role).label}`
          : "Revoked Platform Admin role",
        description: updated.email,
      });
    } catch (err) {
      toast({
        kind: "error",
        title: "Platform role update blocked",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleApplyContainment() {
    if (!containmentModal || busyId) return;
    const reason = containmentModal.reason.trim();
    if (!reason) {
      toast({
        kind: "error",
        title: "Reason required",
        description: "Provide an auditable reason before changing account status.",
      });
      return;
    }
    setBusyId(containmentModal.user.account_id);
    try {
      const res = await setAdminUserStatus(containmentModal.user.account_id, {
        status: containmentModal.status,
        reason,
        revoke_sessions: containmentModal.status !== "active",
      });
      setUsers((prev) =>
        prev.map((row) => (row.account_id === res.user.account_id ? res.user : row)),
      );
      toast({
        kind: "success",
        title: `Account ${formatStatusLabel(res.user.status)}`,
        description: `${res.user.email} · ${res.revoked_tokens} token(s) revoked`,
      });
      setContainmentModal(null);
    } catch (err) {
      toast({
        kind: "error",
        title: "Containment update failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleRevokeAllAccountSessions(u: AdminUserRecord) {
    if (busyId) return;
    setBusyId(u.account_id);
    try {
      const res = await revokeAdminUserSessions(u.account_id, "Admin security session reset");
      setUsers((prev) =>
        prev.map((row) => (row.account_id === res.user.account_id ? res.user : row)),
      );
      toast({
        kind: "info",
        title: "All sessions revoked",
        description: `${res.user.email} · ${res.revoked_tokens} active token(s) revoked`,
      });
    } catch (err) {
      toast({
        kind: "error",
        title: "Session revocation failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleRevoke(tok: ScopedTokenSummary) {
    if (!canWriteUsers || busyId) return;
    setBusyId(tok.token_id);
    try {
      await revokeScopedToken(tok.token_id);
      const revokedAt = new Date().toISOString();
      setTokens((prev) =>
        prev.map((t) => (t.token_id === tok.token_id ? { ...t, revoked_at: revokedAt } : t)),
      );
      toast({ kind: "info", title: "Scoped token revoked", description: tok.label });
    } catch (err) {
      toast({
        kind: "error",
        title: "Failed to revoke token",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusyId(null);
    }
  }

  const isSelfLockoutRisk = Boolean(
    pendingRevoke &&
      (pendingRevoke.token_id === principal?.token_id ||
        (pendingRevoke.account_id &&
          principal?.account_id &&
          pendingRevoke.account_id === principal.account_id)),
  );

  const platformRoleDefs = roles.filter(
    (r) => r.scope === "platform" || r.role_id.startsWith("platform_"),
  );
  const tenantRoleDefs = roles.filter(
    (r) => r.scope !== "platform" && !r.role_id.startsWith("platform_"),
  );

  if (loading && !hasLoaded) {
    return (
      <div className="space-y-6">
        <PageHeader
          title={t("admin.page.users")}
          description={t("admin.ext.users.desc")}
        />
        <TableSkeleton rows={5} columns={4} />
      </div>
    );
  }
  if (error && !hasLoaded) return <ErrorState message={error} onRetry={() => void load()} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("admin.page.users")}
        description={t("admin.ext.users.desc")}
        actions={
          <>
            <Link
              to={ROUTES.adminAudit}
              className="inline-flex items-center rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted"
            >
              {t("admin.nav.audit")}
            </Link>
            <Link
              to={ROUTES.adminCompliance}
              className="inline-flex items-center rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted"
            >
              {t("admin.nav.compliance")}
            </Link>
            <Button size="sm" variant="outline" onClick={() => void load()} loading={loading}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {t("console.ext.common.refresh")}
            </Button>
          </>
        }
      />

      <div className="space-y-3">
        <FilterToolbar
          searchValue={userSearch}
          onSearchChange={setUserSearch}
          searchPlaceholder={t("common.search")}
          searchAriaLabel={t("common.search")}
          totalCount={users.length}
          filteredCount={filteredUsers.length}
          hasActiveFilters={Boolean(userSearch || roleFilter !== "all")}
          onResetFilters={() => {
            setUserSearch("");
            setRoleFilter("all");
          }}
        >
          <Select
            aria-label={t("admin.ext.access.platformRole")}
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="h-9 w-auto text-xs"
          >
            <option value="all">{t("common.all")}</option>
            <option value="admins">{t("common.platformAdmin")}</option>
            <option value="standard">Standard Workspace Users</option>
            {PLATFORM_ADMIN_ROLES.map((r) => (
              <option key={r} value={r}>
                {resolveAdminRoleMeta(r, t).label}
              </option>
            ))}
          </Select>
        </FilterToolbar>

        <DataTable<AdminUserRecord>
          rows={filteredUsers}
          rowKey={(u) => u.account_id}
          pageSize={12}
          caption={t("admin.ext.users.accountsTitle")}
          emptyState={
            <div className="p-6 text-center text-xs text-muted-foreground">
              {t("console.ext.common.noResults")}
            </div>
          }
          mobileCardRender={(u) => {
            const meta = resolveAdminRoleMeta(u.platform_role, t);
            return (
              <div className="space-y-2 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-foreground">{u.email}</div>
                    <div className="font-mono text-[11px] text-muted-foreground">{u.account_id}</div>
                  </div>
                  <Badge tone={u.platform_role ? "primary" : "neutral"}>
                    {u.platform_role ? meta.shortLabel : "Workspace Only"}
                  </Badge>
                </div>
                {u.allowlisted && (
                  <div className="inline-flex items-center gap-1 text-[11px] text-primary">
                    <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                    <span>Deployment Allowlisted Super Admin</span>
                  </div>
                )}
              </div>
            );
          }}
          columns={[
            {
              key: "email",
              header: t("store.nav.account"),
              sortable: true,
              sortValue: (u) => u.email.toLowerCase(),
              render: (u) => (
                <div>
                  <div className="font-medium text-foreground">{u.email}</div>
                  <div className="font-mono text-[11px] text-muted-foreground">
                    {u.display_name} · {u.account_id}
                  </div>
                </div>
              ),
            },
            {
              key: "workspaces",
              header: t("admin.nav.tenants"),
              render: (u) => (
                <div className="text-xs">
                  <div>{u.workspace_count} tenant(s)</div>
                  <div className="font-mono text-[11px] text-muted-foreground">
                    {u.primary_tenant_id}
                  </div>
                </div>
              ),
            },
            {
              key: "platform_role",
              header: t("admin.ext.access.platformRole"),
              sortable: true,
              sortValue: (u) => u.platform_role ?? "",
              render: (u) => (
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone={u.platform_role ? "primary" : "neutral"}>
                    {u.platform_role ? resolveAdminRoleMeta(u.platform_role, t).shortLabel : "Standard User"}
                  </Badge>
                  {u.allowlisted && (
                    <Badge tone="success">Allowlisted</Badge>
                  )}
                </div>
              ),
            },
            {
              key: "status",
              header: t("common.status"),
              sortable: true,
              sortValue: (u) => u.status,
              render: (u) => (
                <div className="space-y-1">
                  <Badge tone={statusTone(u.status)}>{formatStatusLabel(u.status)}</Badge>
                  {u.status_reason && (
                    <div className="max-w-[180px] truncate text-[11px] text-muted-foreground">
                      {u.status_reason}
                    </div>
                  )}
                </div>
              ),
            },
            {
              key: "assign",
              header: t("console.ext.common.actions"),
              render: (u) => (
                <div className="flex flex-wrap items-center gap-1.5">
                  <Select
                    aria-label={`Assign platform role for ${u.email}`}
                    value={u.persisted_platform_role ?? "none"}
                    disabled={!canWriteUsers || busyId === u.account_id || u.allowlisted}
                    onChange={(e) => {
                      const nextVal = e.target.value === "none" ? null : e.target.value;
                      setPendingRoleChange({ user: u, nextRole: nextVal });
                    }}
                    className="h-8 w-auto text-xs"
                  >
                    <option value="none">None (Standard User)</option>
                    {PLATFORM_ADMIN_ROLES.map((roleId) => (
                      <option key={roleId} value={roleId}>
                        {resolveAdminRoleMeta(roleId, t).label}
                      </option>
                    ))}
                  </Select>
                  {canWriteUsers && !u.allowlisted && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyId === u.account_id}
                        onClick={() =>
                          setContainmentModal({
                            user: u,
                            status: u.status === "active" ? "restricted" : "active",
                            reason: "",
                          })
                        }
                      >
                        {u.status === "active" ? "Contain" : "Recover"}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyId === u.account_id}
                        onClick={() => void handleRevokeAllAccountSessions(u)}
                      >
                        {t("admin.ext.users.revokeSessions")}
                      </Button>
                    </>
                  )}
                </div>
              ),
            },
          ]}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Platform Admin Roles (Global Control Plane)" />
          <CardBody className="grid gap-3">
            {platformRoleDefs.map((r) => (
              <div
                key={r.role_id}
                className="space-y-1.5 rounded-xl border border-primary/25 bg-primary/5 p-3.5 text-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-primary">{r.role_id}</span>
                  <Badge tone="primary">{r.permissions.length} platform perms</Badge>
                </div>
                <p className="text-xs text-muted-foreground">{r.description}</p>
              </div>
            ))}
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Workspace Roles (Isolated Tenant Scope)" />
          <CardBody className="grid gap-3">
            {tenantRoleDefs.map((r) => (
              <div
                key={r.role_id}
                className="space-y-1.5 rounded-xl border border-border bg-muted/20 p-3.5 text-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold">{r.role_id}</span>
                  <Badge>{r.permissions.length} tenant perms</Badge>
                </div>
                <p className="text-xs text-muted-foreground">{r.description}</p>
              </div>
            ))}
          </CardBody>
        </Card>
      </div>

      <div className="space-y-3">
        <FilterToolbar
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search tokens by label, role, or token ID..."
          searchAriaLabel="Search scoped tokens"
          totalCount={tokens.length}
          filteredCount={filteredTokens.length}
          hasActiveFilters={Boolean(search || tokenFilter !== "all")}
          onResetFilters={() => {
            setSearch("");
            setTokenFilter("all");
          }}
        >
          <Select
            aria-label={t("common.status")}
            value={tokenFilter}
            onChange={(e) => setTokenFilter(e.target.value)}
            className="h-9 w-auto text-xs"
          >
            <option value="all">{t("admin.ext.common.allStatuses")}</option>
            <option value="active">{t("common.active")}</option>
            <option value="revoked">{t("admin.ext.common.revoked")}</option>
          </Select>
        </FilterToolbar>

        <DataTable<ScopedTokenSummary>
          rows={filteredTokens}
          rowKey={(tok) => tok.token_id}
          pageSize={12}
          caption={t("admin.ext.users.scopedTokensTitle")}
          emptyState={
            <div className="p-6 text-center text-xs text-muted-foreground">
              {t("console.ext.common.noResults")}
            </div>
          }
          mobileCardRender={(tok) => (
            <div className="space-y-2 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-medium text-foreground">{tok.label}</div>
                  <div className="font-mono text-[11px] text-muted-foreground">
                    {tok.role_id} · {tok.token_id}
                  </div>
                </div>
                {tok.revoked_at ? (
                  <Badge tone="destructive">Revoked</Badge>
                ) : (
                  <Badge tone="success">Active</Badge>
                )}
              </div>
              {!tok.revoked_at && canWriteUsers && (
                <Button
                  size="sm"
                  variant="outline"
                  loading={busyId === tok.token_id}
                  onClick={() => setPendingRevoke(tok)}
                >
                  Revoke Token
                </Button>
              )}
            </div>
          )}
          columns={[
            {
              key: "label",
              header: "Label",
              sortable: true,
              sortValue: (tok) => tok.label.toLowerCase(),
              render: (tok) => (
                <div>
                  <div className="font-medium text-foreground">{tok.label}</div>
                  <div className="font-mono text-[11px] text-muted-foreground">{tok.token_id}</div>
                </div>
              ),
            },
            {
              key: "role",
              header: "Role",
              sortable: true,
              sortValue: (tok) => tok.role_id,
              render: (tok) => (
                <Badge tone="neutral">{formatStatusLabel(tok.role_id)}</Badge>
              ),
            },
            {
              key: "created",
              header: "Created",
              sortable: true,
              sortValue: (tok) => tok.created_at,
              render: (tok) => (
                <span className="text-xs text-muted-foreground">
                  {formatDateTime(tok.created_at)}
                </span>
              ),
            },
            {
              key: "status",
              header: "Status",
              sortable: true,
              sortValue: (tok) => (tok.revoked_at ? "revoked" : "active"),
              render: (tok) =>
                tok.revoked_at ? (
                  <Badge tone="destructive">Revoked</Badge>
                ) : (
                  <Badge tone="success">Active</Badge>
                ),
            },
            {
              key: "actions",
              header: "Actions",
              render: (tok) =>
                tok.revoked_at || !canWriteUsers ? (
                  <span className="text-xs text-muted-foreground">—</span>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    loading={busyId === tok.token_id}
                    onClick={() => setPendingRevoke(tok)}
                  >
                    Revoke
                  </Button>
                ),
            },
          ]}
        />
      </div>

      <ConfirmDialog
        open={Boolean(pendingRoleChange)}
        onClose={() => setPendingRoleChange(null)}
        onConfirm={async () => {
          const item = pendingRoleChange;
          setPendingRoleChange(null);
          if (item) await applyPlatformRoleChange(item.user, item.nextRole);
        }}
        tone={pendingRoleChange?.nextRole ? "primary" : "warning"}
        title={
          pendingRoleChange?.nextRole
            ? `Assign ${resolveAdminRoleMeta(pendingRoleChange.nextRole).label} to "${pendingRoleChange.user.email}"?`
            : `Revoke Platform Admin access from "${pendingRoleChange?.user.email ?? ""}"?`
        }
        description="Platform Admin role changes take effect immediately across all sessions."
        confirmLabel="Confirm Role Update"
        loading={Boolean(busyId)}
      />

      <ConfirmDialog
        open={Boolean(pendingRevoke)}
        onClose={() => setPendingRevoke(null)}
        onConfirm={async () => {
          const tok = pendingRevoke;
          setPendingRevoke(null);
          if (tok) await handleRevoke(tok);
        }}
        tone="destructive"
        title={`Revoke Scoped Token "${pendingRevoke?.label ?? ""}"?`}
        description="Revoking a scoped token immediately rejects future requests authenticated with it."
        consequences={[
          ...(isSelfLockoutRisk
            ? [
                "SELF-LOCKOUT WARNING: This token is associated with your active session or account and may sign you out immediately.",
              ]
            : []),
          `Token ID: ${pendingRevoke?.token_id ?? ""}`,
        ]}
        confirmLabel="Revoke Token"
        confirmTextMatch={isSelfLockoutRisk ? "REVOKE" : undefined}
        loading={Boolean(busyId)}
      />

      <Modal
        open={Boolean(containmentModal)}
        onClose={() => setContainmentModal(null)}
        title="Account Containment & Recovery"
        description={
          containmentModal
            ? `Target: ${containmentModal.user.email} (${containmentModal.user.account_id})`
            : undefined
        }
        size="sm"
      >
        {containmentModal && (
          <div className="space-y-4">
            <div className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="font-medium text-foreground">Target Security State</span>
                <Select
                  value={containmentModal.status}
                  onChange={(e) =>
                    setContainmentModal((prev) =>
                      prev
                        ? { ...prev, status: e.target.value as AccountContainmentStatusValue }
                        : prev,
                    )
                  }
                  className="h-9 w-full text-xs"
                >
                  <option value="active">Active (Recover Access)</option>
                  <option value="verification_required">Verification Required</option>
                  <option value="restricted">Restricted (Temporary Security Hold)</option>
                  <option value="suspended">Suspended (Operator Lockdown)</option>
                </Select>
              </label>
              <label className="block space-y-1">
                <span className="font-medium text-foreground">Audit Reason (Required)</span>
                <input
                  type="text"
                  value={containmentModal.reason}
                  onChange={(e) =>
                    setContainmentModal((prev) =>
                      prev ? { ...prev, reason: e.target.value } : prev,
                    )
                  }
                  placeholder="e.g., Compromised credential investigation or verified recovery"
                  className="h-9 w-full rounded-lg border border-border bg-background px-3 text-xs text-foreground"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="outline" onClick={() => setContainmentModal(null)}>
                Cancel
              </Button>
              <Button
                size="sm"
                loading={busyId === containmentModal.user.account_id}
                onClick={() => void handleApplyContainment()}
              >
                Apply Security State
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
