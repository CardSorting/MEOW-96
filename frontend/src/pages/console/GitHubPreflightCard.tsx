// [LAYER: UI]
import { lazy, Suspense } from "react";
import { AlertTriangle, GitBranch, Play, ShieldAlert, ShieldCheck, Tag } from "lucide-react";
import type {
  ClientSandboxBundleResponse,
  GitHubProjectInspectResponse,
  SandboxExecutionResult,
} from "@/api/digital";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Input";
import { CardGridSkeleton } from "@/components/ui/Skeleton";
import { formatBundleBytes } from "@/lib/microapp-metadata";

const ClientMicroAppSandbox = lazy(() =>
  import("@/components/ClientMicroAppSandbox").then((m) => ({
    default: m.ClientMicroAppSandbox,
  })),
);

export function GitHubPreflightCard({
  inspectResult,
  currentRootDir,
  previewExecBusy,
  previewExecResult,
  previewExecBundle,
  previewExecArgsText,
  previewExecInputText,
  onPreviewExecArgsChange,
  onPreviewExecInputChange,
  onSelectSubdir,
  onDryRunBackend,
}: {
  inspectResult: GitHubProjectInspectResponse;
  currentRootDir: string;
  previewExecBusy: boolean;
  previewExecResult: SandboxExecutionResult | null;
  previewExecBundle?: ClientSandboxBundleResponse | null;
  previewExecArgsText?: string;
  previewExecInputText?: string;
  onPreviewExecArgsChange?: (val: string) => void;
  onPreviewExecInputChange?: (val: string) => void;
  onSelectSubdir: (subdir: string) => void;
  onDryRunBackend: () => void;
}) {
  const canDryRunBackend =
    inspectResult.readiness !== "blocked" &&
    inspectResult.readiness !== "needs_scoping" &&
    ["node_script", "python_script", "c_raylib_make", "java_app", "wasm_app"].includes(
      inspectResult.runtimeEnv,
    );
  const activePreviewBundle = previewExecBundle ?? inspectResult.previewBundle ?? null;

  return (
    <div
      className={`space-y-3 rounded-xl border p-4 text-xs ${
        inspectResult.readiness === "blocked"
          ? "border-destructive/40 bg-destructive/5"
          : inspectResult.readiness === "warnings" || inspectResult.readiness === "needs_scoping"
            ? "border-amber-500/40 bg-amber-500/5"
            : "border-emerald-500/40 bg-emerald-500/5"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-bold text-foreground">
          {inspectResult.readiness === "blocked" ? (
            <ShieldAlert className="h-4 w-4 text-destructive" aria-hidden="true" />
          ) : inspectResult.readiness === "warnings" ||
            inspectResult.readiness === "needs_scoping" ? (
            <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden="true" />
          ) : (
            <ShieldCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />
          )}
          <span>
            {inspectResult.readiness === "needs_scoping"
              ? "Monorepo Folder Scoping Required"
              : "Project Preflight Report"}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {inspectResult.readiness !== "needs_scoping" && (
            <Badge tone="primary">{inspectResult.runtimeEnv}</Badge>
          )}
          {inspectResult.commitSha && (
            <Badge tone="neutral">
              <GitBranch className="mr-1 inline h-3 w-3" aria-hidden="true" />
              {inspectResult.commitSha.slice(0, 7)}
            </Badge>
          )}
          {inspectResult.bundleSha256 && (
            <Badge tone="neutral">SHA-256 {inspectResult.bundleSha256.slice(0, 10)}</Badge>
          )}
          {inspectResult.readiness !== "needs_scoping" && (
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
          )}
          {canDryRunBackend && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              loading={previewExecBusy}
              onClick={onDryRunBackend}
            >
              <Play className="h-3 w-3" aria-hidden="true" />
              Dry-Run Backend Sandbox
            </Button>
          )}
        </div>
      </div>

      {inspectResult.readiness !== "needs_scoping" && (
        <div className="grid gap-2 sm:grid-cols-3">
          <div className="rounded-lg border border-border bg-card p-2.5">
            <div className="text-[10px] font-semibold uppercase text-muted-foreground">
              Entrypoint
            </div>
            <div className="mt-0.5 font-mono font-semibold text-foreground">
              {inspectResult.entrypoint}
            </div>
            <div className="text-[10px] text-muted-foreground">
              {inspectResult.entrypointFound ? "Verified in bundle" : "Missing at selected root"}
            </div>
          </div>
          <div className="rounded-lg border border-border bg-card p-2.5">
            <div className="text-[10px] font-semibold uppercase text-muted-foreground">
              Bundle Size
            </div>
            <div className="mt-0.5 font-mono font-semibold tabular-nums text-foreground">
              {formatBundleBytes(inspectResult.totalBytes)} /{" "}
              {formatBundleBytes(inspectResult.maxBytes)}
            </div>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary"
                style={{
                  width: `${Math.min(100, Math.round((inspectResult.totalBytes / Math.max(1, inspectResult.maxBytes)) * 100))}%`,
                }}
              />
            </div>
          </div>
          <div className="rounded-lg border border-border bg-card p-2.5">
            <div className="text-[10px] font-semibold uppercase text-muted-foreground">
              Files Scanned
            </div>
            <div className="mt-0.5 font-mono font-semibold tabular-nums text-foreground">
              {inspectResult.filesCount} / {inspectResult.maxFiles} files
            </div>
            <div className="text-[10px] text-muted-foreground">
              {inspectResult.rootDir ? `Scoped to /${inspectResult.rootDir}` : "Repository root"}
            </div>
          </div>
        </div>
      )}

      {inspectResult.suggestedSubdirs.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold text-foreground">
            Detected Sub-Projects (click to scope sync)
          </div>
          <div className="flex flex-wrap gap-1.5">
            {currentRootDir && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => onSelectSubdir("")}
              >
                / (repo root)
              </Button>
            )}
            {inspectResult.suggestedSubdirs.map((sub) => (
              <Button
                key={sub}
                type="button"
                size="sm"
                variant={currentRootDir === sub ? "primary" : "outline"}
                onClick={() => onSelectSubdir(sub)}
              >
                <Tag className="h-3 w-3" aria-hidden="true" />
                {sub}
              </Button>
            ))}
          </div>
        </div>
      )}

      {inspectResult.hints.length > 0 && (
        <ul className="space-y-1 text-[11px] text-foreground">
          {inspectResult.hints.map((hint, idx) => (
            <li key={idx} className="flex items-start gap-1.5">
              <AlertTriangle
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600"
                aria-hidden="true"
              />
              <span>{hint}</span>
            </li>
          ))}
        </ul>
      )}

      {inspectResult.scanReport.findings.length > 0 && (
        <div className="space-y-1 rounded-lg border border-border bg-card p-2.5 text-[11px]">
          <div className="font-semibold text-foreground">
            Security Findings ({inspectResult.scanReport.findings.length})
          </div>
          <ul className="max-h-32 space-y-1 overflow-auto font-mono text-muted-foreground">
            {inspectResult.scanReport.findings.slice(0, 8).map((f, idx) => (
              <li key={`${f.code}-${idx}`}>
                <span className="font-semibold text-foreground">
                  [{f.severity.toUpperCase()}] {f.file}
                  {f.line ? `:${f.line}` : ""}
                </span>{" "}
                — {f.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      {canDryRunBackend && onPreviewExecArgsChange && onPreviewExecInputChange && (
        <div className="grid gap-2 rounded-lg border border-border bg-card p-2.5 sm:grid-cols-2">
          <Field label="Dry-Run CLI Args (optional, max 8)" htmlFor="preflight-dryrun-args">
            <Input
              id="preflight-dryrun-args"
              value={previewExecArgsText ?? ""}
              onChange={(e) => onPreviewExecArgsChange(e.target.value)}
              placeholder="e.g. 19 23 --demo"
              className="font-mono text-xs"
            />
          </Field>
          <Field label="Dry-Run GALXAI_INPUT_JSON" htmlFor="preflight-dryrun-json">
            <Input
              id="preflight-dryrun-json"
              value={previewExecInputText ?? ""}
              onChange={(e) => onPreviewExecInputChange(e.target.value)}
              placeholder='{"preview": true}'
              className="font-mono text-xs"
            />
          </Field>
        </div>
      )}

      {activePreviewBundle && (
        <div className="space-y-2">
          <div className="text-[11px] font-semibold text-foreground">
            {previewExecBundle
              ? "Live Pre-Publish Canvas Sandbox Preview (captured from jailed build)"
              : "Live Pre-Publish Client Sandbox Preview (ephemeral · zero R2 writes)"}
          </div>
          <Suspense fallback={<CardGridSkeleton count={1} label="Loading sandbox preview..." />}>
            <ClientMicroAppSandbox
              bundle={activePreviewBundle}
              title={inspectResult.repoFullName}
            />
          </Suspense>
        </div>
      )}

      {previewExecResult && (
        <div className="space-y-2 rounded-lg border border-border bg-card p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-foreground">
              Pre-Publish Backend Sandbox Dry-Run · Exit {previewExecResult.exitCode} (
              {previewExecResult.durationMs}ms)
            </span>
            <div className="flex flex-wrap gap-1">
              {(previewExecResult.sandboxControls ?? []).slice(0, 5).map((c) => (
                <Badge key={c} tone="neutral">
                  {c}
                </Badge>
              ))}
            </div>
          </div>
          {previewExecResult.stdout && (
            <pre className="max-h-40 overflow-auto rounded border border-border bg-muted/40 p-2 font-mono text-[11px]">
              {previewExecResult.stdout}
            </pre>
          )}
          {previewExecResult.stderr && (
            <pre className="max-h-32 overflow-auto rounded border border-destructive/30 bg-destructive/5 p-2 font-mono text-[11px] text-destructive">
              {previewExecResult.stderr}
            </pre>
          )}
        </div>
      )}

      {inspectResult.readiness !== "needs_scoping" && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/80 bg-card/80 px-3 py-2 text-[11px]">
          <span className="font-mono text-muted-foreground">
            <strong className="text-foreground">Sync target:</strong> {inspectResult.repoFullName} @{" "}
            {inspectResult.gitRef}
            {inspectResult.rootDir ? `/${inspectResult.rootDir}` : ""}
            {inspectResult.commitSha ? ` (${inspectResult.commitSha.slice(0, 7)})` : ""}
          </span>
          <span className="font-medium text-muted-foreground">
            Sandbox:{" "}
            <strong className="text-foreground">
              {canDryRunBackend ? "Kernel-Jailed Backend" : "CSP Client Iframe"}
            </strong>
          </span>
        </div>
      )}

      {inspectResult.filesPreview.length > 0 && (
        <details className="rounded-lg border border-border bg-card px-3 py-2 text-[11px]">
          <summary className="cursor-pointer font-medium text-foreground">
            Bundle File Manifest ({inspectResult.filesPreview.length}
            {inspectResult.filesCount > inspectResult.filesPreview.length
              ? ` of ${inspectResult.filesCount}`
              : ""}{" "}
            files)
          </summary>
          <ul className="mt-2 grid max-h-36 gap-x-4 gap-y-1 overflow-auto font-mono text-muted-foreground sm:grid-cols-2">
            {inspectResult.filesPreview.map((f) => (
              <li key={f.path} className="flex items-center justify-between gap-2">
                <span className="truncate">{f.path}</span>
                <span className="shrink-0 tabular-nums">{formatBundleBytes(f.bytes)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
