// [LAYER: UI]
import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  Cpu,
  DollarSign,
  ExternalLink,
  FolderGit2,
  GitBranch,
  MessageSquare,
  Play,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { Link } from "react-router-dom";
import { getOpsOverview } from "@/api/console";
import {
  deleteMicroApp,
  executeMicroAppSandbox,
  getDigitalOverview,
  getMicroAppSyncStatus,
  updateMicroApp,
  type ClientSandboxBundleResponse,
  type HostSandboxCapabilities,
  type MicroAppBundleRecord,
  type MicroAppSyncStatusResponse,
  type SandboxExecutionResult,
} from "@/api/digital";
import {
  getMicroAppClientBundleStream,
  resyncMicroAppRepoStream,
} from "@/api/digital-stream";
import { EditListingModal, type EditListingTarget } from "@/components/console/EditListingModal";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Field, Input } from "@/components/ui/Input";
import { PageHeader } from "@/components/ui/PageHeader";
import { CardGridSkeleton } from "@/components/ui/Skeleton";
import { EmptyState, ErrorState } from "@/components/ui/StateViews";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { useAuth } from "@/lib/auth-context";
import { resolveCdnImageUrl } from "@/lib/cdn";
import {
  findPublishedMicroAppMeta,
  formatAgeRatingLabel,
  formatBundleBytes,
} from "@/lib/microapp-metadata";
import { ROUTES } from "@/lib/routes";
import type { CmsProductRecord } from "@/types/galx";
import { MicroAppBackendSandboxCard } from "./MicroAppBackendSandboxCard";
import { DraftStoreBanner, NoStoreState } from "./NoStoreState";

const ClientMicroAppSandbox = lazy(() =>
  import("@/components/ClientMicroAppSandbox").then((m) => ({
    default: m.ClientMicroAppSandbox,
  })),
);

export function DigitalMicroAppsPage() {
  const { activeStore, activeSlug } = useAuth();
  const { toast } = useToast();
  const { t, formatMoney } = useI18n();
  const liveSlug = activeStore?.published?.slug || activeSlug || "";

  const [microapps, setMicroapps] = useState<MicroAppBundleRecord[]>([]);
  const [products, setProducts] = useState<CmsProductRecord[]>([]);
  const [capabilities, setCapabilities] = useState<HostSandboxCapabilities | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clientBundle, setClientBundle] = useState<ClientSandboxBundleResponse | null>(null);
  const [execResult, setExecResult] = useState<SandboxExecutionResult | null>(null);
  const [execApp, setExecApp] = useState<MicroAppBundleRecord | null>(null);
  const [sandboxArgsText, setSandboxArgsText] = useState("");
  const [sandboxInputJsonText, setSandboxInputJsonText] = useState('{"preview": true}');
  const [resyncingAppId, setResyncingAppId] = useState<string | null>(null);
  const [resyncOverrideAppId, setResyncOverrideAppId] = useState<string | null>(null);
  const [resyncOverrideRef, setResyncOverrideRef] = useState("");
  const [resyncOverrideDir, setResyncOverrideDir] = useState("");
  const [streamStatusText, setStreamStatusText] = useState<string | null>(null);
  const [checkingSyncAppId, setCheckingSyncAppId] = useState<string | null>(null);
  const [syncStatusByApp, setSyncStatusByApp] = useState<
    Record<string, MicroAppSyncStatusResponse>
  >({});
  const [deleteTarget, setDeleteTarget] = useState<MicroAppBundleRecord | null>(null);
  const [editTarget, setEditTarget] = useState<EditListingTarget | null>(null);

  const loadMicroApps = useCallback(async () => {
    if (!liveSlug) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [ov, opsOv] = await Promise.all([
        getDigitalOverview(liveSlug),
        getOpsOverview(liveSlug).catch(() => null),
      ]);
      setMicroapps(ov.microapps ?? []);
      setProducts(opsOv?.products ?? []);
      if (ov.capabilities) setCapabilities(ov.capabilities);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load micro-app store");
    } finally {
      setLoading(false);
    }
  }, [liveSlug]);

  useEffect(() => {
    void loadMicroApps();
  }, [loadMicroApps]);

  async function handleTestSandbox(
    app: MicroAppBundleRecord,
    forceClient?: boolean,
    customPayload?: { args?: string[]; inputJson?: unknown },
  ) {
    setBusy(true);
    setStreamStatusText("Connecting to isolated sandbox...");
    try {
      if (
        forceClient ||
        app.runtimeEnv === "static_html" ||
        app.runtimeEnv === "react_spa" ||
        app.runtimeEnv === "webgpu_webgl"
      ) {
        const bundle = await getMicroAppClientBundleStream(liveSlug, app.appId, {
          useMerchantAuth: true,
          onStage: (st) => setStreamStatusText(st.detail || st.stage),
        });
        setClientBundle(bundle);
        setExecResult(null);
        setExecApp(null);
      } else {
        const result = await executeMicroAppSandbox(
          liveSlug,
          app.appId,
          customPayload ?? { inputJson: { preview: true } },
          undefined,
          true,
        );
        setExecResult(result);
        setExecApp(app);
        setClientBundle(null);
      }
    } catch (err) {
      toast({
        kind: "error",
        title: "Sandbox execution failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
      setStreamStatusText(null);
    }
  }

  async function handleRerunBackendSandbox() {
    if (!execApp) return;
    let parsedInput: unknown = { preview: true };
    const trimmedJson = sandboxInputJsonText.trim();
    if (trimmedJson) {
      try {
        parsedInput = JSON.parse(trimmedJson);
      } catch {
        toast({
          kind: "error",
          title: "Invalid JSON input",
          description: "Enter valid JSON for GALXAI_INPUT_JSON.",
        });
        return;
      }
    }
    const parsedArgs = sandboxArgsText
      .trim()
      .split(/\s+/)
      .filter((s) => s.length > 0)
      .slice(0, 8);
    await handleTestSandbox(execApp, false, { args: parsedArgs, inputJson: parsedInput });
  }

  async function handleCheckSyncStatus(app: MicroAppBundleRecord) {
    setCheckingSyncAppId(app.appId);
    try {
      const status = await getMicroAppSyncStatus(liveSlug, app.appId);
      setSyncStatusByApp((prev) => ({ ...prev, [app.appId]: status }));
      toast({
        kind: "success",
        title: status.upToDate
          ? `${app.repoFullName} is up to date`
          : `New commit available on ${status.gitRef}`,
        description: status.upToDate
          ? status.syncedCommitSha
            ? `Synced at @${status.syncedCommitSha.slice(0, 7)}`
            : undefined
          : [
              status.remoteCommitSha ? `@${status.remoteCommitSha.slice(0, 7)}` : null,
              status.remoteCommitMessage || null,
            ]
              .filter(Boolean)
              .join(" — "),
      });
    } catch (err) {
      toast({
        kind: "error",
        title: "Could not check GitHub updates",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setCheckingSyncAppId(null);
    }
  }

  async function handleResyncFromGitHub(
    app: MicroAppBundleRecord,
    override?: { gitRef?: string; rootDir?: string },
  ) {
    setResyncingAppId(app.appId);
    setStreamStatusText("Connecting to GitHub sync stream...");
    try {
      const updated = await resyncMicroAppRepoStream(
        liveSlug,
        app.appId,
        {
          gitRef: override?.gitRef?.trim() || app.gitRef,
          rootDir:
            override?.rootDir !== undefined
              ? override.rootDir.trim()
              : app.rootDir ?? undefined,
          connectionId: app.sourceConnectionId ?? undefined,
        },
        (st) => setStreamStatusText(st.detail || st.stage),
      );
      setMicroapps((prev) => prev.map((m) => (m.appId === updated.appId ? updated : m)));
      setSyncStatusByApp((prev) => {
        const next = { ...prev };
        delete next[updated.appId];
        return next;
      });
      setResyncOverrideAppId(null);
      const shaSuffix = updated.commitSha ? ` @ ${updated.commitSha.slice(0, 7)}` : "";
      const isQuarantined = updated.reviewStatus === "quarantined";
      toast({
        kind: isQuarantined ? "error" : "success",
        title: isQuarantined
          ? `Re-synced ${updated.repoFullName}${shaSuffix} — quarantined`
          : `Synced latest ${updated.repoFullName}${shaSuffix}`,
        description: `${updated.runtimeEnv} · ${updated.filesCount} files (${formatBundleBytes(updated.totalBytes)})`,
      });
    } catch (err) {
      toast({
        kind: "error",
        title: "GitHub re-sync failed",
        description: err instanceof Error ? err.message : "Could not pull latest commit",
      });
    } finally {
      setResyncingAppId(null);
      setStreamStatusText(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await deleteMicroApp(liveSlug, deleteTarget.appId);
      setMicroapps((prev) => prev.filter((m) => m.appId !== deleteTarget.appId));
      toast({ kind: "success", title: `Deleted ${deleteTarget.repoFullName}` });
      setDeleteTarget(null);
    } catch (err) {
      toast({
        kind: "error",
        title: "Delete failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusy(false);
      setStreamStatusText(null);
    }
  }

  if (!activeStore) {
    return (
      <NoStoreState description="Select or create a store to publish and test interactive micro-apps." />
    );
  }

  if (loading && microapps.length === 0) {
    return (
      <div className="w-full space-y-6">
        <PageHeader
          title={t("console.ext.creator.microAppsTitle")}
          description="Manage published interactive micro-apps and launch compliance-verified releases."
        />
        <CardGridSkeleton count={3} label={t("common.loading")} />
      </div>
    );
  }

  if (error && microapps.length === 0) {
    return (
      <div className="w-full space-y-6">
        <PageHeader
          title={t("console.ext.creator.microAppsTitle")}
          description="Manage published interactive micro-apps and launch compliance-verified releases."
        />
        <ErrorState message={error} onRetry={() => void loadMicroApps()} />
      </div>
    );
  }

  return (
    <div className="w-full space-y-6">
      <PageHeader
        title={t("console.ext.creator.microAppsTitle")}
        description="Manage published interactive micro-apps and start a new compliance-verified release."
        badge={<Badge tone="neutral">{microapps.length} {t("common.published")}</Badge>}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={ROUTES.consoleOverview}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
              {t("common.back")}
            </Link>
            <Button type="button" size="sm" variant="outline" onClick={() => void loadMicroApps()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {t("console.ext.common.refresh")}
            </Button>
            {liveSlug && (
              <Link
                to={ROUTES.storeApps(liveSlug)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {t("console.ext.common.viewOnStorefront")}
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
            <Link
              to={ROUTES.consoleMicroappNewStep("source")}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              {t("console.ext.common.publish")}
            </Link>
          </div>
        }
      />

      <DraftStoreBanner store={activeStore} />

      {microapps.length === 0 ? (
        <EmptyState
          title="No published micro-apps yet"
          description="Use the 5-step Apple App Store & Google Play–style Release Wizard to upload icons, splashscreens, and compliance declarations."
          action={
            <Link
              to={ROUTES.consoleMicroappNewStep("source")}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground hover:opacity-90"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Start App Release
            </Link>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {microapps.map((app) => {
            const localMeta = findPublishedMicroAppMeta(liveSlug, app.appId, app.productId);
            const srv = app.listing ?? null;
            const appTitle = srv?.displayName || localMeta?.displayName || app.repoFullName;
            const iconUrl = srv?.iconUrl || localMeta?.iconUrl;
            const splashUrl = srv?.splashscreenUrl || localMeta?.splashscreenUrl;
            const tagline = srv?.tagline || localMeta?.tagline;
            const ageRating = (srv?.ageRating as "4+" | "9+" | "12+" | "17+" | undefined) ?? localMeta?.ageRating;
            const linkedProd = products.find((p) => p.product_id === app.productId);
            return (
              <Card key={app.appId} className="overflow-hidden">
                {splashUrl && (
                  <img
                    src={resolveCdnImageUrl(splashUrl)}
                    alt={`${appTitle} splashscreen`}
                    className="aspect-video max-h-36 w-full border-b border-border object-cover"
                  />
                )}
                <CardBody className="space-y-3 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-2.5">
                      {iconUrl ? (
                        <img
                          src={resolveCdnImageUrl(iconUrl)}
                          alt={appTitle}
                          className="h-10 w-10 shrink-0 rounded-xl border border-border object-cover"
                        />
                      ) : (
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
                          <Cpu className="h-5 w-5" aria-hidden="true" />
                        </div>
                      )}
                      <div className="min-w-0 space-y-1">
                        <div className="truncate font-bold text-foreground">{appTitle}</div>
                        <div className="flex flex-wrap items-center gap-1">
                          <Badge tone="primary">{app.runtimeEnv}</Badge>
                          <Badge tone={linkedProd && linkedProd.price_cents > 0 ? "primary" : "success"}>
                            {linkedProd && linkedProd.price_cents > 0
                              ? formatMoney(linkedProd.price_cents, linkedProd.currency)
                              : t("store.checkout.free")}
                          </Badge>
                          <Badge tone="neutral">{app.gitRef}</Badge>
                          {app.commitSha && (
                            <a
                              href={`https://github.com/${app.repoFullName}/commit/${app.commitSha}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 font-mono text-[10px] font-medium text-foreground hover:bg-muted/70"
                            >
                              <GitBranch className="h-2.5 w-2.5" aria-hidden="true" />
                              {app.commitSha.slice(0, 7)}
                            </a>
                          )}
                          {app.rootDir && (
                            <Badge tone="neutral">
                              <FolderGit2 className="mr-1 inline h-2.5 w-2.5" aria-hidden="true" />
                              /{app.rootDir}
                            </Badge>
                          )}
                          {ageRating && (
                            <Badge tone="success">{formatAgeRatingLabel(ageRating)}</Badge>
                          )}
                          {app.reviewStatus === "approved" ? (
                            <Badge tone="success">Approved &amp; Live</Badge>
                          ) : app.reviewStatus === "quarantined" ? (
                            <Badge tone="destructive">{t("admin.ext.common.quarantined")}</Badge>
                          ) : app.reviewStatus === "rejected" ? (
                            <Badge tone="warning">Changes Requested</Badge>
                          ) : (
                            <Badge tone="warning">Pending Admin Review</Badge>
                          )}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label={`Delete micro-app ${appTitle}`}
                      onClick={() => setDeleteTarget(app)}
                      className="cursor-pointer rounded p-1 text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  {tagline && (
                    <p className="line-clamp-1 text-xs text-muted-foreground">{tagline}</p>
                  )}
                  <div className="font-mono text-[11px] text-muted-foreground">
                    Entry: {app.entrypoint} · {app.filesCount} file(s) · {formatBundleBytes(app.totalBytes)}
                  </div>
                  {app.scanReport && (
                    <div className="rounded-lg border border-border/70 bg-muted/30 p-2 text-[11px]">
                      <div className="flex items-center justify-between gap-2 font-semibold">
                        <span>Automated Security Scan</span>
                        <Badge
                          tone={
                            app.scanReport.verdict === "block"
                              ? "destructive"
                              : app.scanReport.verdict === "review"
                                ? "warning"
                                : "success"
                          }
                        >
                          Risk {app.scanReport.riskScore}/100 · {app.scanReport.verdict}
                        </Badge>
                      </div>
                      {app.scanReport.findings.length > 0 && (
                        <ul className="mt-1.5 space-y-1 text-muted-foreground">
                          {app.scanReport.findings.slice(0, 3).map((f, idx) => (
                            <li key={`${f.code}-${idx}`} className="truncate">
                              <span className="font-mono font-semibold text-foreground">
                                [{f.severity.toUpperCase()}] {f.file}
                                {f.line ? `:${f.line}` : ""}
                              </span>{" "}
                              — {f.message}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                  {app.reviewNotes && (
                    <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-2 text-[11px] text-foreground">
                      <span className="font-semibold">Admin Review Note:</span> {app.reviewNotes}
                    </div>
                  )}
                  {syncStatusByApp[app.appId] && (
                    <div
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] ${
                        syncStatusByApp[app.appId].upToDate
                          ? "border-emerald-500/35 bg-emerald-500/5"
                          : "border-primary/40 bg-primary/5"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-foreground">
                          {syncStatusByApp[app.appId].upToDate
                            ? "Up to date with GitHub"
                            : `Update available · @${(syncStatusByApp[app.appId].remoteCommitSha || "").slice(0, 7)}`}
                        </div>
                        {syncStatusByApp[app.appId].remoteCommitMessage && (
                          <p className="truncate text-muted-foreground">
                            {syncStatusByApp[app.appId].remoteCommitMessage}
                            {syncStatusByApp[app.appId].remoteCommitAuthor
                              ? ` (${syncStatusByApp[app.appId].remoteCommitAuthor})`
                              : ""}
                          </p>
                        )}
                      </div>
                      {!syncStatusByApp[app.appId].upToDate && (
                        <Button
                          type="button"
                          size="sm"
                          loading={resyncingAppId === app.appId}
                          onClick={() => void handleResyncFromGitHub(app)}
                        >
                          Pull Update
                        </Button>
                      )}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-1.5 border-t border-border/60 pt-2.5">
                    {(app.runtimeEnv === "c_raylib_make" ||
                      app.runtimeEnv === "node_script" ||
                      app.runtimeEnv === "wasm_app") && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => void handleTestSandbox(app, true)}
                      >
                        Client Viewport
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => void handleTestSandbox(app, false)}
                    >
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      Test Sandbox
                    </Button>
                    {(app.commitSha || app.sourceConnectionId) && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          loading={resyncingAppId === app.appId}
                          disabled={busy || Boolean(resyncingAppId)}
                          onClick={() => void handleResyncFromGitHub(app)}
                        >
                          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                          Sync Latest
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          loading={checkingSyncAppId === app.appId}
                          disabled={busy || Boolean(resyncingAppId)}
                          onClick={() => void handleCheckSyncStatus(app)}
                        >
                          Check Updates
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={busy || Boolean(resyncingAppId)}
                          onClick={() => {
                            if (resyncOverrideAppId === app.appId) {
                              setResyncOverrideAppId(null);
                            } else {
                              setResyncOverrideAppId(app.appId);
                              setResyncOverrideRef(app.gitRef);
                              setResyncOverrideDir(app.rootDir ?? "");
                            }
                          }}
                        >
                          <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                          Switch Ref
                        </Button>
                      </>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        setEditTarget({
                          kind: "microapp",
                          id: app.appId,
                          title: appTitle,
                          skuPrefix: "APP",
                          category: "Micro-Apps",
                          currentProductId: app.productId,
                          isFree: !linkedProd || linkedProd.price_cents <= 0,
                          status:
                            linkedProd?.publish_state === "draft" ? "draft" : "published",
                          coverUrl: iconUrl,
                        })
                      }
                    >
                      <DollarSign className="h-3.5 w-3.5" aria-hidden="true" />
                      Edit Price
                    </Button>
                    <Link
                      to={`${ROUTES.consoleMessages}?attach=${encodeURIComponent(`app:${app.appId}`)}`}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-foreground hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                      Send in Chat
                    </Link>
                  </div>
                  {resyncOverrideAppId === app.appId && (
                    <div className="space-y-2 rounded-lg border border-border bg-muted/25 p-2.5">
                      <div className="grid gap-2 sm:grid-cols-2">
                        <Field label="Branch / Tag" htmlFor={`ref-${app.appId}`}>
                          <Input
                            id={`ref-${app.appId}`}
                            value={resyncOverrideRef}
                            onChange={(e) => setResyncOverrideRef(e.target.value)}
                            placeholder="main or v1.2.0"
                          />
                        </Field>
                        <Field label="Project Dir" htmlFor={`dir-${app.appId}`}>
                          <Input
                            id={`dir-${app.appId}`}
                            value={resyncOverrideDir}
                            onChange={(e) => setResyncOverrideDir(e.target.value)}
                            placeholder="Optional subfolder"
                          />
                        </Field>
                      </div>
                      <div className="flex justify-end gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setResyncOverrideAppId(null)}
                        >
                          Cancel
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          loading={resyncingAppId === app.appId}
                          onClick={() =>
                            void handleResyncFromGitHub(app, {
                              gitRef: resyncOverrideRef,
                              rootDir: resyncOverrideDir,
                            })
                          }
                        >
                          Pull &amp; Re-Sync
                        </Button>
                      </div>
                    </div>
                  )}
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}

      {streamStatusText && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 font-mono text-xs text-amber-200 flex items-center gap-2"
        >
          <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse" aria-hidden="true" />
          <span>{streamStatusText}</span>
        </div>
      )}

      {clientBundle && (
        <Suspense fallback={<CardGridSkeleton count={1} label="Starting sandbox..." />}>
          <ClientMicroAppSandbox
            bundle={clientBundle}
            title={clientBundle.appId}
            onClose={() => setClientBundle(null)}
          />
        </Suspense>
      )}

      {execResult && (
        <MicroAppBackendSandboxCard
          execResult={execResult}
          execApp={execApp}
          sandboxArgsText={sandboxArgsText}
          sandboxInputJsonText={sandboxInputJsonText}
          busy={busy}
          onArgsChange={setSandboxArgsText}
          onInputJsonChange={setSandboxInputJsonText}
          onRerun={() => void handleRerunBackendSandbox()}
          onDismiss={() => {
            setExecResult(null);
            setExecApp(null);
          }}
        />
      )}

      {capabilities && (
        <details className="rounded-xl border border-border bg-muted/20 px-4 py-2.5 text-xs text-muted-foreground">
          <summary className="cursor-pointer font-medium text-foreground">
            Sandbox Engine Capabilities ({capabilities.os} · {capabilities.kernelJail})
          </summary>
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {capabilities.posixRlimits && <Badge tone="neutral">POSIX Resource Limits</Badge>}
            {capabilities.clientHtmlJsSandbox && <Badge tone="neutral">HTML/JS Sandbox</Badge>}
            {capabilities.clientWebgpuWebglThree && <Badge tone="neutral">WebGL / Three.js</Badge>}
            {capabilities.embeddedWasmVm && <Badge tone="neutral">WASM / WASI VM</Badge>}
            {capabilities.portableRaylibShim && <Badge tone="neutral">Canvas Shim</Badge>}
            {capabilities.embeddedCRaylibVm && <Badge tone="neutral">C Fallback VM</Badge>}
            {capabilities.embeddedJavaVm && <Badge tone="neutral">Java Fallback VM</Badge>}
          </div>
        </details>
      )}

      <EditListingModal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        slug={liveSlug}
        target={editTarget}
        products={products}
        onProductCreated={(prod) => setProducts((prev) => [prod, ...prev])}
        onProductUpdated={(prod) =>
          setProducts((prev) => prev.map((p) => (p.product_id === prod.product_id ? prod : p)))
        }
        onSave={async ({ productId }) => {
          if (!editTarget || !productId) return;
          const updated = await updateMicroApp(liveSlug, editTarget.id, { productId });
          setMicroapps((prev) => prev.map((m) => (m.appId === updated.appId ? updated : m)));
          toast({ kind: "success", title: "Micro-App pricing updated" });
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.repoFullName ?? "micro-app"}?`}
        description="Removes this micro-app bundle from your storefront."
        confirmLabel="Delete"
        tone="destructive"
        loading={busy}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
}
