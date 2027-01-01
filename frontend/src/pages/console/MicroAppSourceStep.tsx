// [LAYER: UI]
import { lazy, Suspense, useState } from "react";
import { Code2, Github, Play, ShieldCheck } from "lucide-react";
import {
  inspectGitHubProject,
  previewExecGitHubProject,
  type GitHubConnectionSummary,
  type GitHubProjectInspectResponse,
  type SandboxExecutionResult,
} from "@/api/digital";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Input";
import { CardGridSkeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import {
  formatBundleBytes,
  isValidGitHubRepoSlug,
  type MicroAppDraft,
} from "@/lib/microapp-metadata";
import { MICROAPP_STARTER_TEMPLATES, type MicroAppStarterKey } from "@/lib/microapp-templates";
import type { CmsProductRecord } from "@/types/galx";
import { GitHubProjectSyncPanel } from "./GitHubProjectSyncPanel";

const ClientMicroAppSandbox = lazy(() =>
  import("@/components/ClientMicroAppSandbox").then((m) => ({
    default: m.ClientMicroAppSandbox,
  })),
);

export function MicroAppSourceStep({
  liveSlug,
  draft,
  products,
  connections,
  onUpdateDraft,
  onConnectionsChange,
  onReloadConnections,
  onRequestUnlink,
}: {
  liveSlug: string;
  draft: MicroAppDraft;
  products: CmsProductRecord[];
  connections: GitHubConnectionSummary[];
  onUpdateDraft: (patch: Partial<MicroAppDraft>) => void;
  onConnectionsChange: (
    updater: (prev: GitHubConnectionSummary[]) => GitHubConnectionSummary[],
  ) => void;
  onReloadConnections: () => Promise<GitHubConnectionSummary[]>;
  onRequestUnlink: (conn: GitHubConnectionSummary) => void;
}) {
  const { toast } = useToast();
  const [customProductMode, setCustomProductMode] = useState(products.length === 0);
  const [inspectResult, setInspectResult] = useState<GitHubProjectInspectResponse | null>(null);
  const [inlineInspectBusy, setInlineInspectBusy] = useState(false);
  const [inlineExecBusy, setInlineExecBusy] = useState(false);
  const [inlineExecResult, setInlineExecResult] = useState<SandboxExecutionResult | null>(null);

  const sourceMode = draft.sourceMode === "inline" ? "inline" : "github";

  function applyStarterTemplate(kind: MicroAppStarterKey) {
    const tpl = MICROAPP_STARTER_TEMPLATES[kind];
    setInspectResult(null);
    onUpdateDraft({
      sourceMode: "inline",
      repoFullName: isValidGitHubRepoSlug(draft.repoFullName)
        ? draft.repoFullName
        : `starter/${kind.replace(/_/g, "-")}`,
      inlineEntryPath: tpl.entryPath,
      inlineEntryCode: tpl.entryCode,
      companionPath: tpl.companionPath,
      companionCode: tpl.companionCode,
    });
  }

  async function handleInspectInline() {
    if (!draft.inlineEntryCode.trim()) {
      toast({ kind: "error", title: "Add entry source code before running preflight" });
      return;
    }
    const slugForInspect = isValidGitHubRepoSlug(draft.repoFullName)
      ? draft.repoFullName.trim()
      : "inline/microapp";
    setInlineInspectBusy(true);
    try {
      const files = [
        { path: draft.inlineEntryPath.trim() || "index.html", content: draft.inlineEntryCode },
        ...(draft.companionCode.trim()
          ? [{ path: draft.companionPath.trim() || "main.c", content: draft.companionCode }]
          : []),
      ];
      const res = await inspectGitHubProject(liveSlug, {
        repoFullName: slugForInspect,
        gitRef: draft.gitRef.trim() || "main",
        files,
        includePreview: true,
      });
      setInspectResult(res);
      setInlineExecResult(null);
      toast({
        kind: res.readiness === "blocked" ? "error" : "success",
        title: `Inline preflight: ${res.runtimeEnv} (${res.scanReport.verdict})`,
        description: `${res.filesCount} files (${formatBundleBytes(res.totalBytes)})`,
      });
    } catch (err) {
      toast({
        kind: "error",
        title: "Inline preflight failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setInlineInspectBusy(false);
    }
  }

  async function handleDryRunInline() {
    if (!draft.inlineEntryCode.trim()) return;
    const slugForInspect = isValidGitHubRepoSlug(draft.repoFullName)
      ? draft.repoFullName.trim()
      : "inline/microapp";
    setInlineExecBusy(true);
    try {
      const files = [
        { path: draft.inlineEntryPath.trim() || "index.html", content: draft.inlineEntryCode },
        ...(draft.companionCode.trim()
          ? [{ path: draft.companionPath.trim() || "main.c", content: draft.companionCode }]
          : []),
      ];
      const res = await previewExecGitHubProject(liveSlug, {
        repoFullName: slugForInspect,
        gitRef: draft.gitRef.trim() || "main",
        files,
        inputJson: { preview: true },
      });
      if (res.execution) setInlineExecResult(res.execution);
      toast({ kind: "success", title: `Dry-run complete (${res.runtimeEnv})` });
    } catch (err) {
      toast({
        kind: "error",
        title: "Inline dry-run failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setInlineExecBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Explicit Source Mode Selector */}
      <div
        role="tablist"
        aria-label="Micro-app source mode"
        className="grid gap-2 sm:grid-cols-2"
      >
        <button
          type="button"
          role="tab"
          aria-selected={sourceMode === "github"}
          onClick={() => {
            setInspectResult(null);
            onUpdateDraft({ sourceMode: "github" });
          }}
          className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-left transition-colors ${
            sourceMode === "github"
              ? "border-primary bg-primary/10 text-foreground"
              : "border-border bg-card text-muted-foreground hover:bg-muted/40 hover:text-foreground"
          }`}
        >
          <Github className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <div className="min-w-0">
            <div className="text-xs font-bold text-foreground">Sync GitHub Repository</div>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Connect GitHub, pick a repository, branch/tag, and optional monorepo subfolder with commit provenance.
            </p>
          </div>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={sourceMode === "inline"}
          onClick={() => {
            setInspectResult(null);
            onUpdateDraft({
              sourceMode: "inline",
              repoFullName: isValidGitHubRepoSlug(draft.repoFullName)
                ? draft.repoFullName
                : "starter/microapp",
            });
          }}
          className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-left transition-colors ${
            sourceMode === "inline"
              ? "border-primary bg-primary/10 text-foreground"
              : "border-border bg-card text-muted-foreground hover:bg-muted/40 hover:text-foreground"
          }`}
        >
          <Code2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <div className="min-w-0">
            <div className="text-xs font-bold text-foreground">Inline / Starter Bundle</div>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Start from a verified HTML, WebGL, WebGPU, WASM, Node, Python, C/Raylib, or Java template directly in the browser.
            </p>
          </div>
        </button>
      </div>

      {sourceMode === "github" ? (
        <GitHubProjectSyncPanel
          liveSlug={liveSlug}
          draft={draft}
          connections={connections}
          onUpdateDraft={onUpdateDraft}
          onConnectionsChange={onConnectionsChange}
          onReloadConnections={onReloadConnections}
          onRequestUnlink={onRequestUnlink}
          inspectResult={inspectResult}
          onInspectResult={setInspectResult}
        />
      ) : (
        <div className="space-y-4 rounded-xl border border-border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-bold text-foreground">Starter Templates &amp; Inline Files</h2>
              <p className="text-[11px] text-muted-foreground">
                Pick a template to populate files, then run preflight to check runtime detection and security screening.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              loading={inlineInspectBusy}
              disabled={!draft.inlineEntryCode.trim()}
              onClick={() => void handleInspectInline()}
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Preflight Inline Code
            </Button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(MICROAPP_STARTER_TEMPLATES) as MicroAppStarterKey[]).map((k) => (
              <Button
                key={k}
                type="button"
                size="sm"
                variant="outline"
                onClick={() => applyStarterTemplate(k)}
              >
                {MICROAPP_STARTER_TEMPLATES[k].label}
              </Button>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Bundle Identifier (owner/slug)" htmlFor="app-repo" required>
              <Input
                id="app-repo"
                value={draft.repoFullName}
                onChange={(e) => onUpdateDraft({ repoFullName: e.target.value })}
                placeholder="studio/pixel-synth"
                required
              />
            </Field>
            <Field label="Entrypoint File" htmlFor="app-entry" required>
              <Input
                id="app-entry"
                value={draft.inlineEntryPath}
                onChange={(e) => onUpdateDraft({ inlineEntryPath: e.target.value })}
                placeholder="index.html, index.js, main.py, Makefile, main.c"
                required
              />
            </Field>
          </div>

          <Field label="Inline Entry Source" htmlFor="app-code" required>
            <Textarea
              id="app-code"
              rows={6}
              value={draft.inlineEntryCode}
              onChange={(e) => onUpdateDraft({ inlineEntryCode: e.target.value })}
              placeholder="Paste your entry source file here or pick a starter template above."
              className="font-mono text-xs"
              required
            />
          </Field>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Companion File Path" htmlFor="app-comp-path">
              <Input
                id="app-comp-path"
                value={draft.companionPath}
                onChange={(e) => onUpdateDraft({ companionPath: e.target.value })}
                placeholder="app.js, scene.js, main.c (optional)"
              />
            </Field>
            <Field label="Companion Source" htmlFor="app-comp-code">
              <Textarea
                id="app-comp-code"
                rows={3}
                value={draft.companionCode}
                onChange={(e) => onUpdateDraft({ companionCode: e.target.value })}
                placeholder="Optional companion module or shader source."
                className="font-mono text-xs"
              />
            </Field>
          </div>

          {inspectResult && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone="primary">{inspectResult.runtimeEnv}</Badge>
                  <span className="font-mono text-[11px] text-foreground">
                    {inspectResult.entrypoint} · {formatBundleBytes(inspectResult.totalBytes)}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge
                    tone={
                      inspectResult.readiness === "blocked"
                        ? "destructive"
                        : inspectResult.readiness === "warnings"
                          ? "warning"
                          : "success"
                    }
                  >
                    Risk {inspectResult.scanReport.riskScore}/100 · {inspectResult.scanReport.verdict}
                  </Badge>
                  {inspectResult.readiness !== "blocked" &&
                    ["node_script", "python_script", "c_raylib_make", "java_app", "wasm_app"].includes(
                      inspectResult.runtimeEnv,
                    ) && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        loading={inlineExecBusy}
                        onClick={() => void handleDryRunInline()}
                      >
                        <Play className="h-3 w-3" aria-hidden="true" />
                        Dry-Run
                      </Button>
                    )}
                </div>
              </div>
              {inspectResult.previewBundle && (
                <Suspense fallback={<CardGridSkeleton count={1} label="Loading sandbox..." />}>
                  <ClientMicroAppSandbox bundle={inspectResult.previewBundle} />
                </Suspense>
              )}
              {inlineExecResult && (
                <div className="space-y-1.5 rounded-lg border border-border bg-muted/20 p-2.5 text-[11px]">
                  <div className="font-semibold text-foreground">
                    Dry-Run Exit {inlineExecResult.exitCode} ({inlineExecResult.durationMs}ms)
                  </div>
                  {inlineExecResult.stdout && (
                    <pre className="max-h-36 overflow-auto rounded border border-border bg-card p-2 font-mono">
                      {inlineExecResult.stdout}
                    </pre>
                  )}
                  {inlineExecResult.stderr && (
                    <pre className="max-h-28 overflow-auto rounded border border-destructive/30 bg-destructive/5 p-2 font-mono text-destructive">
                      {inlineExecResult.stderr}
                    </pre>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Store Product Binding */}
      <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-4">
        <div className="text-xs font-bold text-foreground">
          {sourceMode === "github" ? "3. Linked Store Product" : "Linked Store Product"}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {products.length > 0 && (
            <Field label="Store Catalog Product" htmlFor="app-prod-select">
              <Select
                id="app-prod-select"
                value={
                  customProductMode
                    ? "__custom__"
                    : products.some((p) => p.product_id === draft.appProductId)
                      ? draft.appProductId
                      : "__custom__"
                }
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === "__custom__") {
                    setCustomProductMode(true);
                  } else {
                    setCustomProductMode(false);
                    onUpdateDraft({ appProductId: val });
                  }
                }}
              >
                {products.map((p) => (
                  <option key={p.product_id} value={p.product_id}>
                    {p.title} ({p.sku})
                  </option>
                ))}
                <option value="__custom__">Custom / Manual Product ID</option>
              </Select>
            </Field>
          )}
          {(products.length === 0 || customProductMode) && (
            <Field label="Catalog Product ID" htmlFor="app-prod-id" required>
              <Input
                id="app-prod-id"
                value={draft.appProductId}
                onChange={(e) => onUpdateDraft({ appProductId: e.target.value })}
                required
              />
            </Field>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-[11px] text-muted-foreground">
          <span className="font-semibold text-foreground">Sync target:</span>
          <span className="font-mono text-foreground">
            {draft.repoFullName.trim() || "owner/repo"}
            {sourceMode === "github"
              ? ` @ ${draft.gitRef.trim() || "main"}${draft.rootDir.trim() ? ` (/${draft.rootDir.trim()})` : ""}`
              : ` (inline: ${draft.inlineEntryPath.trim() || "index.html"})`}
          </span>
          <span>→</span>
          <span className="font-mono text-foreground">{draft.appProductId || "unassigned"}</span>
        </div>
      </div>
    </div>
  );
}
