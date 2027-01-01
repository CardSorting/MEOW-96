// [LAYER: UI]
import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, ChevronDown, Github, RefreshCw, ShieldAlert, ShieldCheck, Trash2 } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import {
  checkGitHubConnectionStatus,
  connectGitHubAccount,
  startGitHubAppOAuth,
  type GitHubConnectionStatusResponse,
  type GitHubConnectionSummary,
} from "@/api/digital";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";

export function GitHubAccountConnectCard({
  liveSlug,
  connections,
  activeConnection,
  reposLoading,
  onSelectConnection,
  onRefreshRepos,
  onConnectionsChange,
  onReloadConnections,
  onRequestUnlink,
}: {
  liveSlug: string;
  connections: GitHubConnectionSummary[];
  activeConnection: GitHubConnectionSummary | null;
  reposLoading: boolean;
  onSelectConnection: (connectionId: string, silent?: boolean) => void;
  onRefreshRepos: () => void;
  onConnectionsChange: (
    updater: (prev: GitHubConnectionSummary[]) => GitHubConnectionSummary[],
  ) => void;
  onReloadConnections: () => Promise<GitHubConnectionSummary[]>;
  onRequestUnlink: (conn: GitHubConnectionSummary) => void;
}) {
  const { toast } = useToast();
  const { t } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const [oauthNotice, setOauthNotice] = useState<string | null>(null);
  const [tokenFallbackOpen, setTokenFallbackOpen] = useState(false);
  const [ghLogin, setGhLogin] = useState("");
  const [ghToken, setGhToken] = useState("");
  const [verifyLive, setVerifyLive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [checkingConnId, setCheckingConnId] = useState<string | null>(null);
  const [healthByConn, setHealthByConn] = useState<Record<string, GitHubConnectionStatusResponse>>(
    {},
  );

  async function handleCheckHealth(conn: GitHubConnectionSummary) {
    setCheckingConnId(conn.connectionId);
    try {
      const status = await checkGitHubConnectionStatus(liveSlug, conn.connectionId);
      setHealthByConn((prev) => ({ ...prev, [conn.connectionId]: status }));
      toast({
        kind: status.healthy ? "success" : "error",
        title: status.healthy
          ? `@${status.githubLogin} token verified`
          : `@${conn.githubLogin} token needs attention`,
        description: status.healthy
          ? status.rateLimitRemaining !== null && status.rateLimitRemaining !== undefined
            ? `GitHub API quota: ${status.rateLimitRemaining}/${status.rateLimitLimit ?? 5000} remaining`
            : "Credentials active"
          : status.error || "Token expired or revoked — reconnect GitHub.",
      });
    } catch (err) {
      toast({
        kind: "error",
        title: "Could not verify GitHub connection",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setCheckingConnId(null);
    }
  }

  useEffect(() => {
    const connected = searchParams.get("github_connected");
    const login = searchParams.get("github_login");
    const connId = searchParams.get("github_connection_id");
    const oauthErr = searchParams.get("github_error");
    if (connected === "1") {
      toast({
        kind: "success",
        title: login ? `Connected GitHub @${login}` : "GitHub account connected",
      });
      const next = new URLSearchParams(searchParams);
      next.delete("github_connected");
      next.delete("github_login");
      next.delete("github_connection_id");
      setSearchParams(next, { replace: true });
      void onReloadConnections().then((fresh) => {
        const targetId = connId || fresh[0]?.connectionId;
        if (targetId) onSelectConnection(targetId, true);
      });
    } else if (oauthErr) {
      toast({
        kind: "error",
        title: "GitHub authorization did not complete",
        description: oauthErr.replace(/_/g, " "),
      });
      const next = new URLSearchParams(searchParams);
      next.delete("github_error");
      setSearchParams(next, { replace: true });
    }
  }, [onReloadConnections, onSelectConnection, searchParams, setSearchParams, toast]);

  useEffect(() => {
    function onOAuthMessage(ev: MessageEvent) {
      if (ev.origin !== window.location.origin) return;
      const d = ev.data as {
        source?: string;
        ok?: boolean;
        login?: string;
        connectionId?: string;
        error?: string;
      } | null;
      if (!d || d.source !== "galx-github-oauth") return;
      if (d.ok) {
        toast({
          kind: "success",
          title: d.login ? `Connected GitHub @${d.login}` : "GitHub account connected",
        });
        void onReloadConnections().then((fresh) => {
          const targetId = d.connectionId || fresh[0]?.connectionId;
          if (targetId) onSelectConnection(targetId, true);
        });
      } else {
        toast({
          kind: "error",
          title: "GitHub authorization did not complete",
          description: (d.error || "Authorization cancelled").replace(/_/g, " "),
        });
      }
    }
    window.addEventListener("message", onOAuthMessage);
    return () => window.removeEventListener("message", onOAuthMessage);
  }, [onReloadConnections, onSelectConnection, toast]);

  async function handleOAuthConnect() {
    setBusy(true);
    setOauthNotice(null);
    try {
      const res = await startGitHubAppOAuth(liveSlug, "/console/microapps/new/source", "popup");
      if (res.configured && res.authorizeUrl) {
        let isGitHubOAuth = false;
        try {
          const parsed = new URL(res.authorizeUrl);
          isGitHubOAuth =
            parsed.protocol === "https:" && parsed.hostname.toLowerCase() === "github.com";
        } catch {
          isGitHubOAuth = false;
        }
        if (!isGitHubOAuth) {
          throw new Error("Untrusted OAuth redirect host");
        }
        const width = 620;
        const height = 740;
        const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
        const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));
        const popup = window.open(
          res.authorizeUrl,
          "galx_github_oauth",
          `width=${width},height=${height},left=${left},top=${top},noopener=no`,
        );
        if (!popup) {
          const redirectRes = await startGitHubAppOAuth(
            liveSlug,
            "/console/microapps/new/source",
            "redirect",
          );
          if (redirectRes.authorizeUrl) {
            window.location.assign(redirectRes.authorizeUrl);
            return;
          }
        }
        return;
      }
      setOauthNotice(
        `GALX GitHub App (${res.appSlug}) OAuth client credentials are not configured on this server. Set GALX_GITHUB_CLIENT_ID and GALX_GITHUB_CLIENT_SECRET, or connect with a scoped GitHub Personal Access Token below.`,
      );
      setTokenFallbackOpen(true);
    } catch (err) {
      toast({
        kind: "error",
        title: "Could not start GitHub authorization",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleConnectGitHub(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const conn = await connectGitHubAccount(liveSlug, {
        githubLogin: ghLogin.trim() || undefined,
        accessToken: ghToken.trim(),
        verifyLive,
      });
      onConnectionsChange((prev) => [
        conn,
        ...prev.filter((c) => c.githubLogin !== conn.githubLogin),
      ]);
      onSelectConnection(conn.connectionId, !verifyLive);
      setGhToken("");
      setOauthNotice(null);
      setTokenFallbackOpen(false);
      toast({ kind: "success", title: `Linked GitHub @${conn.githubLogin}` });
    } catch (err) {
      toast({
        kind: "error",
        title: "GitHub link failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="text-xs font-bold text-foreground">GitHub Account</h2>
          <p className="text-[11px] text-muted-foreground">
            Connect via PKCE S256 embedded OAuth popup to browse private and public repositories. Access tokens are AES-256-GCM encrypted in your tenant vault.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {activeConnection && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              loading={reposLoading}
              onClick={onRefreshRepos}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {t("console.ext.common.refresh")}
            </Button>
          )}
          <Button type="button" size="sm" loading={busy} onClick={() => void handleOAuthConnect()}>
            <Github className="h-3.5 w-3.5" aria-hidden="true" />
            {connections.length > 0 ? "Connect Another Account" : "Connect with GitHub"}
          </Button>
        </div>
      </div>

      {oauthNotice && (
        <div
          role="status"
          className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-foreground"
        >
          {oauthNotice}
        </div>
      )}

      {connections.length > 0 && (
        <div className="space-y-1.5">
          {connections.map((c) => {
            const isSelected = activeConnection?.connectionId === c.connectionId;
            const health = healthByConn[c.connectionId];
            return (
              <div
                key={c.connectionId}
                className={`space-y-1.5 rounded-lg border px-3 py-2 text-xs transition-colors ${
                  health && !health.healthy
                    ? "border-destructive/45 bg-destructive/5"
                    : isSelected
                      ? "border-emerald-500/45 bg-emerald-500/5"
                      : "border-border bg-card"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectConnection(c.connectionId, false)}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
                  >
                    <CheckCircle2
                      className={`h-3.5 w-3.5 shrink-0 ${isSelected ? "text-emerald-600" : "text-muted-foreground"}`}
                      aria-hidden="true"
                    />
                    <span className="truncate font-semibold">@{c.githubLogin}</span>
                    {isSelected && <Badge tone="success">Active</Badge>}
                    {health && (
                      <Badge tone={health.healthy ? "success" : "destructive"}>
                        {health.healthy ? (
                          <>
                            <ShieldCheck className="mr-1 inline h-2.5 w-2.5" aria-hidden="true" />
                            Verified
                            {health.rateLimitRemaining !== null &&
                            health.rateLimitRemaining !== undefined
                              ? ` · ${health.rateLimitRemaining} req left`
                              : ""}
                          </>
                        ) : (
                          <>
                            <ShieldAlert className="mr-1 inline h-2.5 w-2.5" aria-hidden="true" />
                            Reconnect required
                          </>
                        )}
                      </Badge>
                    )}
                    <span className="hidden text-[10px] text-muted-foreground sm:inline">
                      {(health?.scopes?.length ? health.scopes : c.scopes).join(", ")}
                    </span>
                  </button>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {c.tokenRedacted}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      loading={checkingConnId === c.connectionId}
                      onClick={() => void handleCheckHealth(c)}
                    >
                      Verify
                    </Button>
                    <button
                      type="button"
                      aria-label={`Unlink @${c.githubLogin}`}
                      onClick={() => onRequestUnlink(c)}
                      className="cursor-pointer rounded p-1 text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
                {health && !health.healthy && health.error && (
                  <p className="text-[11px] text-destructive">{health.error}</p>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className="border-t border-border/70 pt-2">
        <button
          type="button"
          aria-expanded={tokenFallbackOpen}
          onClick={() => setTokenFallbackOpen((v) => !v)}
          className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
        >
          <span>Developer / Personal Access Token Fallback</span>
          <ChevronDown
            className={`h-3 w-3 transition-transform ${tokenFallbackOpen ? "rotate-180" : ""}`}
            aria-hidden="true"
          />
        </button>
        {tokenFallbackOpen && (
          <form
            onSubmit={(e) => void handleConnectGitHub(e)}
            className="mt-2.5 grid gap-3 sm:grid-cols-3"
          >
            <Field label="GitHub Handle" htmlFor="gh-login">
              <Input
                id="gh-login"
                value={ghLogin}
                onChange={(e) => setGhLogin(e.target.value)}
                placeholder="octocat"
              />
            </Field>
            <Field label="Personal Access Token" htmlFor="gh-token" required>
              <Input
                id="gh-token"
                type="password"
                value={ghToken}
                onChange={(e) => setGhToken(e.target.value)}
                placeholder="github_pat_... or ghp_..."
                required
              />
            </Field>
            <div className="flex flex-col justify-end gap-2">
              <label className="flex cursor-pointer items-center gap-2 text-[11px]">
                <input
                  type="checkbox"
                  checked={verifyLive}
                  onChange={(e) => setVerifyLive(e.target.checked)}
                />
                Verify token with GitHub API
              </label>
              <Button type="submit" size="sm" variant="outline" loading={busy}>
                <Github className="h-3.5 w-3.5" aria-hidden="true" />
                Link Token
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
