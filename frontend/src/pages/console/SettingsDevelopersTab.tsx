// [LAYER: UI]
import type { FormEvent } from "react";
import { Copy, KeyRound, ShieldCheck, X } from "lucide-react";
import { Badge, formatStatusLabel } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field, Input, Select } from "@/components/ui/Input";
import { EmptyState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import type { PlatformRoleInfo, ScopedTokenSummary } from "@/types/galx";
import { SettingsLocalCommerceCard } from "./SettingsLocalCommerceCard";
import { SettingsShippingCard } from "./SettingsShippingCard";

interface SettingsDevelopersTabProps {
  tokens: ScopedTokenSummary[];
  roles: PlatformRoleInfo[];
  tokenLabel: string;
  onTokenLabelChange: (val: string) => void;
  tokenRole: string;
  onTokenRoleChange: (val: string) => void;
  tokenBusy: boolean;
  issuedSecret: string | null;
  onDismissSecret: () => void;
  onIssueToken: (e: FormEvent) => void;
  onRequestRevoke: (token: ScopedTokenSummary) => void;
  canManageTokens?: boolean;
}

export function SettingsDevelopersTab({
  tokens,
  roles,
  tokenLabel,
  onTokenLabelChange,
  tokenRole,
  onTokenRoleChange,
  tokenBusy,
  issuedSecret,
  onDismissSecret,
  onIssueToken,
  onRequestRevoke,
  canManageTokens = true,
}: SettingsDevelopersTabProps) {
  const { toast } = useToast();
  const { t } = useI18n();

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3 rounded-xl border border-border bg-muted/35 p-4 text-xs">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <div className="space-y-1">
          <p className="font-semibold text-foreground">{t("console.ext.settings.developers")}</p>
          <p className="text-muted-foreground">
            Everyday store management doesn&apos;t require API keys. Create scoped keys here only if you connect custom apps, webhooks, or external inventory sync scripts.
          </p>
        </div>
      </div>

      <Card>
        <CardHeader
          title="Scoped Integration Keys"
          description="Issue least-privilege bearer tokens for custom automations and external ERP sync."
          actions={<KeyRound className="h-4 w-4 text-primary" aria-hidden="true" />}
        />
        <CardBody className="space-y-4">
          {!canManageTokens ? (
            <div
              role="status"
              className="rounded-lg border border-amber-300/60 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200"
            >
              Your role does not have permission to issue or revoke integration keys (<span className="font-mono">tokens:write</span> required).
            </div>
          ) : (
          <form onSubmit={onIssueToken} className="grid gap-3 sm:grid-cols-3 sm:items-end">
            <Field label="Key Label" htmlFor="token-label" required>
              <Input
                id="token-label"
                placeholder="e.g. ERP Inventory Sync"
                required
                value={tokenLabel}
                onChange={(e) => onTokenLabelChange(e.target.value)}
              />
            </Field>
            <Field label="Access Scope" htmlFor="token-role">
              <Select
                id="token-role"
                value={tokenRole}
                onChange={(e) => onTokenRoleChange(e.target.value)}
              >
                {roles
                  .filter((r) => r.scope !== "platform" && !r.role_id.startsWith("platform_"))
                  .map((r) => (
                    <option key={r.role_id} value={r.role_id}>
                      {formatStatusLabel(r.role_id)}
                    </option>
                  ))}
              </Select>
            </Field>
            <Button type="submit" size="md" loading={tokenBusy}>
              Create Integration Key
            </Button>
          </form>
          )}

          {issuedSecret && (
            <div className="space-y-2 rounded-lg border border-primary/30 bg-accent/40 p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">Copy your new key now (shown once):</span>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      void navigator.clipboard?.writeText(issuedSecret).catch(() => undefined);
                      toast({ kind: "success", title: "Integration key copied" });
                    }}
                  >
                    <Copy className="h-3 w-3" aria-hidden="true" />
                    {t("common.copy")}
                  </Button>
                  <button
                    type="button"
                    aria-label={t("console.ext.common.dismiss")}
                    onClick={onDismissSecret}
                    className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
              <div className="break-all font-mono">{issuedSecret}</div>
            </div>
          )}

          {tokens.length === 0 ? (
            <EmptyState
              headingLevel="h3"
              title="No integration keys created"
              description="Most merchants don't need API keys. Issue one above whenever you connect an external app."
            />
          ) : (
            <div className="divide-y divide-border rounded-lg border border-border">
              {tokens.map((tok) => (
                <div
                  key={tok.token_id}
                  className="flex items-center justify-between gap-2 p-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium">{tok.label}</div>
                    <div className="font-mono text-[11px] text-muted-foreground">
                      {formatStatusLabel(tok.role_id)}
                    </div>
                  </div>
                  {tok.revoked_at ? (
                    <Badge tone="destructive">{t("admin.ext.common.revoked")}</Badge>
                  ) : canManageTokens ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => onRequestRevoke(tok)}
                    >
                      {t("admin.ext.users.revokeToken")}
                    </Button>
                  ) : (
                    <Badge tone="neutral">{t("common.active")}</Badge>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      <SettingsShippingCard />
      <SettingsLocalCommerceCard />
    </div>
  );
}
