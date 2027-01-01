// [LAYER: UI]
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  FolderGit2,
  FolderOpen,
  Globe,
  Lock,
  Search,
  ShieldCheck,
} from "lucide-react";
import {
  inspectGitHubProject,
  listGitHubRepoRefs,
  listGitHubRepos,
  previewExecGitHubProject,
  type ClientSandboxBundleResponse,
  type GitHubConnectionSummary,
  type GitHubProjectInspectResponse,
  type GitHubRepoBranch,
  type GitHubRepoSummary,
  type GitHubRepoTag,
  type SandboxExecutionResult,
} from "@/api/digital";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import {
  formatBundleBytes,
  isValidGitHubRepoSlug,
  parseGitHubRepoUrl,
  type MicroAppDraft,
} from "@/lib/microapp-metadata";
import { GitHubAccountConnectCard } from "./GitHubAccountConnectCard";
import { GitHubPreflightCard } from "./GitHubPreflightCard";
import { GitHubRepoTreeBrowser } from "./GitHubRepoTreeBrowser";

export function GitHubProjectSyncPanel({
  liveSlug,
  draft,
  connections,
  onUpdateDraft,
  onConnectionsChange,
  onReloadConnections,
  onRequestUnlink,
  inspectResult,
  onInspectResult,
}: {
  liveSlug: string;
  draft: MicroAppDraft;
  connections: GitHubConnectionSummary[];
  onUpdateDraft: (patch: Partial<MicroAppDraft>) => void;
  onConnectionsChange: (
    updater: (prev: GitHubConnectionSummary[]) => GitHubConnectionSummary[],
  ) => void;
  onReloadConnections: () => Promise<GitHubConnectionSummary[]>;
  onRequestUnlink: (conn: GitHubConnectionSummary) => void;
  inspectResult: GitHubProjectInspectResponse | null;
  onInspectResult: (res: GitHubProjectInspectResponse | null) => void;
}) {
  const { toast } = useToast();
  const [repos, setRepos] = useState<GitHubRepoSummary[]>([]);
  const [reposLoading, setReposLoading] = useState(false);
  const [repoFilter, setRepoFilter] = useState("");
  const [visibilityFilter, setVisibilityFilter] = useState<"all" | "public" | "private">("all");
  const [branches, setBranches] = useState<GitHubRepoBranch[]>([]);
  const [tags, setTags] = useState<GitHubRepoTag[]>([]);
  const [refsLoading, setRefsLoading] = useState(false);
  const [customRefMode, setCustomRefMode] = useState(false);
  const [treeOpen, setTreeOpen] = useState(false);
  const [inspectBusy, setInspectBusy] = useState(false);
  const [previewExecBusy, setPreviewExecBusy] = useState(false);
  const [previewExecResult, setPreviewExecResult] = useState<SandboxExecutionResult | null>(null);
  const [previewExecBundle, setPreviewExecBundle] = useState<ClientSandboxBundleResponse | null>(
    null,
  );
  const [previewExecArgsText, setPreviewExecArgsText] = useState("");
  const [previewExecInputText, setPreviewExecInputText] = useState('{"preview": true}');
  const autoLoadedConnRef = useRef<string | null>(null);

  const activeConnection = useMemo(() => {
    if (draft.connectionId) {
      const exact = connections.find((c) => c.connectionId === draft.connectionId);
      if (exact) return exact;
    }
    return connections[0] ?? null;
  }, [connections, draft.connectionId]);

  const loadReposForConnection = useCallback(
    async (connectionId?: string, silent = false) => {
      if (!liveSlug) return;
      setReposLoading(true);
      try {
        const res = await listGitHubRepos(liveSlug, { connectionId });
        setRepos(res.repos);
        if (!silent) {
          toast({
            kind: "success",
            title: `Loaded ${res.repos.length} repositories`,
            description: res.githubLogin ? `Synced from @${res.githubLogin}` : undefined,
          });
        }
      } catch (err) {
        if (!silent) {
          toast({
            kind: "error",
            title: "Could not fetch GitHub repositories",
            description: err instanceof Error ? err.message : "Error",
          });
        }
      } finally {
        setReposLoading(false);
      }
    },
    [liveSlug, toast],
  );

  const loadRefsForRepo = useCallback(
    async (fullName: string, connectionId?: string) => {
      if (!liveSlug || !isValidGitHubRepoSlug(fullName)) {
        setBranches([]);
        setTags([]);
        return;
      }
      const [owner, repo] = fullName.trim().split("/");
      setRefsLoading(true);
      try {
        const res = await listGitHubRepoRefs(liveSlug, owner, repo, connectionId);
        setBranches(res.branches);
        setTags(res.tags);
      } catch {
        setBranches([]);
        setTags([]);
      } finally {
        setRefsLoading(false);
      }
    },
    [liveSlug],
  );

  const handleSelectConnection = useCallback(
    (connectionId: string, silent = false) => {
      onUpdateDraft({ connectionId });
      autoLoadedConnRef.current = connectionId;
      void loadReposForConnection(connectionId, silent);
    },
    [loadReposForConnection, onUpdateDraft],
  );

  useEffect(() => {
    if (!activeConnection) {
      setRepos([]);
      autoLoadedConnRef.current = null;
      return;
    }
    if (autoLoadedConnRef.current === activeConnection.connectionId) return;
    autoLoadedConnRef.current = activeConnection.connectionId;
    if (draft.connectionId !== activeConnection.connectionId) {
      onUpdateDraft({ connectionId: activeConnection.connectionId });
    }
    void loadReposForConnection(activeConnection.connectionId, true);
  }, [activeConnection, draft.connectionId, loadReposForConnection, onUpdateDraft]);

  function handleSelectRepo(repo: GitHubRepoSummary) {
    onInspectResult(null);
    setPreviewExecResult(null);
    setPreviewExecBundle(null);
    setCustomRefMode(false);
    onUpdateDraft({
      repoFullName: repo.fullName,
      gitRef: repo.defaultBranch || "main",
      rootDir: "",
      connectionId: activeConnection?.connectionId || draft.connectionId,
      displayName: draft.displayName || repo.name || "",
      description: draft.description || repo.description || "",
    });
    void loadRefsForRepo(repo.fullName, activeConnection?.connectionId);
  }

  function handleRepoInputChange(raw: string) {
    onInspectResult(null);
    setPreviewExecResult(null);
    setPreviewExecBundle(null);
    if (raw.includes("github.com") || raw.startsWith("git@")) {
      const parsed = parseGitHubRepoUrl(raw);
      if (parsed) {
        onUpdateDraft({
          repoFullName: parsed.repoFullName,
          gitRef: parsed.gitRef || draft.gitRef || "main",
          rootDir: parsed.rootDir ?? draft.rootDir,
        });
        void loadRefsForRepo(parsed.repoFullName, activeConnection?.connectionId);
        toast({
          kind: "success",
          title: `Parsed GitHub link → ${parsed.repoFullName}`,
          description:
            [
              parsed.gitRef ? `branch: ${parsed.gitRef}` : null,
              parsed.rootDir ? `dir: /${parsed.rootDir}` : null,
            ]
              .filter(Boolean)
              .join(" · ") || undefined,
        });
        return;
      }
    }
    onUpdateDraft({ repoFullName: raw });
  }

  async function handleInspectProject(overrideRootDir?: string) {
    if (!isValidGitHubRepoSlug(draft.repoFullName)) {
      toast({
        kind: "error",
        title: "Enter a valid GitHub repository",
        description: "Paste a GitHub URL or use owner/repo format.",
      });
      return;
    }
    setInspectBusy(true);
    setPreviewExecResult(null);
    setPreviewExecBundle(null);
    const targetRootDir = overrideRootDir !== undefined ? overrideRootDir : draft.rootDir;
    try {
      const res = await inspectGitHubProject(liveSlug, {
        repoFullName: draft.repoFullName.trim(),
        gitRef: draft.gitRef.trim() || "main",
        rootDir: targetRootDir.trim() || undefined,
        connectionId: activeConnection?.connectionId || draft.connectionId || undefined,
        includePreview: true,
      });
      onInspectResult(res);
      toast({
        kind: res.readiness === "blocked" ? "error" : "success",
        title:
          res.readiness === "ready"
            ? `Preflight passed · ${res.runtimeEnv}`
            : res.readiness === "needs_scoping"
              ? "Monorepo detected — choose a project folder"
              : res.readiness === "warnings"
                ? `Preflight complete with warnings (${res.runtimeEnv})`
                : "Preflight flagged critical security findings",
        description:
          res.readiness === "needs_scoping"
            ? `${res.suggestedSubdirs.length} candidate sub-project folder(s) detected`
            : `${res.filesCount} files (${formatBundleBytes(res.totalBytes)}) · Entry: ${res.entrypoint}`,
      });
    } catch (err) {
      toast({
        kind: "error",
        title: "Project preflight failed",
        description: err instanceof Error ? err.message : "Could not inspect repository",
      });
    } finally {
      setInspectBusy(false);
    }
  }

  async function handleDryRunBackendSandbox() {
    if (!isValidGitHubRepoSlug(draft.repoFullName)) return;
    let parsedInput: unknown = { preview: true };
    const trimmedInput = previewExecInputText.trim();
    if (trimmedInput) {
      try {
        parsedInput = JSON.parse(trimmedInput);
      } catch {
        toast({
          kind: "error",
          title: "Invalid GALXAI_INPUT_JSON",
          description: "Enter valid JSON before running the backend dry-run sandbox.",
        });
        return;
      }
    }
    const parsedArgs = previewExecArgsText
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 8);
    setPreviewExecBusy(true);
    setPreviewExecBundle(null);
    try {
      const res = await previewExecGitHubProject(liveSlug, {
        repoFullName: draft.repoFullName.trim(),
        gitRef: draft.gitRef.trim() || "main",
        rootDir: draft.rootDir.trim() || undefined,
        connectionId: activeConnection?.connectionId || draft.connectionId || undefined,
        args: parsedArgs,
        inputJson: parsedInput,
      });
      if (res.execution) setPreviewExecResult(res.execution);
      if (res.previewBundle) setPreviewExecBundle(res.previewBundle);
      toast({
        kind: "success",
        title: `Dry-run sandbox complete (${res.runtimeEnv})`,
        description: res.execution
          ? `Exit ${res.execution.exitCode} in ${res.execution.durationMs}ms${res.previewBundle ? " · live canvas captured" : ""}`
          : undefined,
      });
    } catch (err) {
      toast({
        kind: "error",
        title: "Sandbox dry-run failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setPreviewExecBusy(false);
    }
  }

  const filteredRepos = useMemo(() => {
    const q = repoFilter.trim().toLowerCase();
    return repos.filter((r) => {
      if (visibilityFilter === "public" && r.private) return false;
      if (visibilityFilter === "private" && !r.private) return false;
      if (!q) return true;
      return `${r.fullName} ${r.description} ${r.language ?? ""}`.toLowerCase().includes(q);
    });
  }, [repoFilter, repos, visibilityFilter]);

  const refOptions = useMemo(() => {
    const seen = new Set<string>();
    const items: Array<{ value: string; label: string; kind: "branch" | "tag" }> = [];
    for (const b of branches) {
      seen.add(b.name);
      items.push({
        value: b.name,
        label: `${b.name}${b.protected ? " (protected)" : ""}`,
        kind: "branch",
      });
    }
    for (const tag of tags) {
      if (!seen.has(tag.name)) {
        seen.add(tag.name);
        items.push({ value: tag.name, label: `tag: ${tag.name}`, kind: "tag" });
      }
    }
    return items;
  }, [branches, tags]);

  const repoSelected = isValidGitHubRepoSlug(draft.repoFullName);

  return (
    <div className="space-y-4">
      {/* Live 3-stage Embedded Sync Readiness Rail */}
      <div className="grid gap-2 rounded-xl border border-border bg-muted/25 p-2.5 text-[11px] sm:grid-cols-3">
        <div className="flex items-center gap-2 rounded-lg bg-card px-2.5 py-2">
          <CheckCircle2
            className={`h-3.5 w-3.5 shrink-0 ${activeConnection ? "text-emerald-600" : "text-muted-foreground"}`}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <div className="font-semibold text-foreground">GitHub Account</div>
            <div className="truncate font-mono text-[10px] text-muted-foreground">
              {activeConnection ? `@${activeConnection.githubLogin}` : "Optional for public repos"}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 rounded-lg bg-card px-2.5 py-2">
          <CheckCircle2
            className={`h-3.5 w-3.5 shrink-0 ${repoSelected ? "text-emerald-600" : "text-muted-foreground"}`}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <div className="font-semibold text-foreground">Selected Project</div>
            <div className="truncate font-mono text-[10px] text-muted-foreground">
              {repoSelected
                ? `${draft.repoFullName} @ ${draft.gitRef || "main"}${draft.rootDir ? `/${draft.rootDir}` : ""}`
                : "Select or paste GitHub URL"}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 rounded-lg bg-card px-2.5 py-2">
          <CheckCircle2
            className={`h-3.5 w-3.5 shrink-0 ${
              inspectResult?.readiness === "ready"
                ? "text-emerald-600"
                : inspectResult?.readiness === "blocked"
                  ? "text-destructive"
                  : "text-muted-foreground"
            }`}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <div className="font-semibold text-foreground">Preflight &amp; Sandbox</div>
            <div className="truncate font-mono text-[10px] text-muted-foreground">
              {inspectResult
                ? `${inspectResult.readiness} · ${inspectResult.runtimeEnv}`
                : "Not inspected yet"}
            </div>
          </div>
        </div>
      </div>

      <GitHubAccountConnectCard
        liveSlug={liveSlug}
        connections={connections}
        activeConnection={activeConnection}
        reposLoading={reposLoading}
        onSelectConnection={handleSelectConnection}
        onRefreshRepos={() => {
          if (activeConnection) void loadReposForConnection(activeConnection.connectionId, false);
        }}
        onConnectionsChange={onConnectionsChange}
        onReloadConnections={onReloadConnections}
        onRequestUnlink={onRequestUnlink}
      />

      {/* Repository, Branch & Project Directory */}
      <div className="space-y-3 rounded-xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-bold text-foreground">
              Repository, Branch &amp; Project Directory
            </h2>
            <p className="text-[11px] text-muted-foreground">
              Select a repository below, or paste any GitHub URL (including{" "}
              <code className="font-mono">/tree/branch/subfolder</code>) to auto-fill all fields.
            </p>
          </div>
          {repos.length > 0 && (
            <div className="flex items-center gap-1">
              {(["all", "public", "private"] as const).map((vis) => (
                <button
                  key={vis}
                  type="button"
                  onClick={() => setVisibilityFilter(vis)}
                  className={`cursor-pointer rounded-md px-2 py-1 text-[11px] font-medium capitalize transition-colors ${
                    visibilityFilter === vis
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {vis}
                </button>
              ))}
            </div>
          )}
        </div>

        {repos.length > 0 && (
          <div className="space-y-2">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                aria-label="Filter GitHub repositories"
                value={repoFilter}
                onChange={(e) => setRepoFilter(e.target.value)}
                placeholder="Search repositories by name, language, or description..."
                className="pl-8"
              />
            </div>
            <div className="max-h-52 divide-y divide-border overflow-y-auto rounded-lg border border-border">
              {filteredRepos.length === 0 ? (
                <div className="p-3 text-center text-xs text-muted-foreground">
                  No repositories match &ldquo;{repoFilter}&rdquo;.
                </div>
              ) : (
                filteredRepos.map((r) => {
                  const selected = draft.repoFullName.trim() === r.fullName;
                  return (
                    <button
                      key={r.fullName}
                      type="button"
                      onClick={() => handleSelectRepo(r)}
                      className={`flex w-full cursor-pointer items-start justify-between gap-3 px-3 py-2 text-left text-xs transition-colors ${
                        selected ? "bg-primary/10" : "bg-card hover:bg-muted/60"
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {r.private ? (
                            <Lock className="h-3 w-3 shrink-0 text-amber-600" aria-hidden="true" />
                          ) : (
                            <Globe className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden="true" />
                          )}
                          <span className="truncate font-mono font-semibold text-foreground">
                            {r.fullName}
                          </span>
                          {selected && <Badge tone="primary">Selected</Badge>}
                          {r.archived && <Badge tone="warning">Archived</Badge>}
                        </div>
                        {r.description && (
                          <p className="line-clamp-1 text-[11px] text-muted-foreground">
                            {r.description}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {r.language && <Badge tone="neutral">{r.language}</Badge>}
                        <Badge tone="neutral">{r.defaultBranch}</Badge>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Repository (owner/repo or URL)" htmlFor="app-repo" required>
            <Input
              id="app-repo"
              value={draft.repoFullName}
              onChange={(e) => handleRepoInputChange(e.target.value)}
              onBlur={() => {
                if (isValidGitHubRepoSlug(draft.repoFullName)) {
                  void loadRefsForRepo(draft.repoFullName, activeConnection?.connectionId);
                }
              }}
              placeholder="owner/repo or https://github.com/..."
              required
            />
          </Field>

          <Field
            label="Branch, Tag, or 40-char Commit SHA"
            htmlFor="app-ref"
            hint={
              refsLoading
                ? "Loading branches & tags..."
                : refOptions.length > 0
                  ? customRefMode
                    ? "Enter any branch, tag, or exact 40-char commit SHA"
                    : "Switch to Pin SHA to lock an exact commit"
                  : "Supports branch names, release tags, or 40-char commit SHAs"
            }
          >
            {refOptions.length > 0 && !customRefMode ? (
              <div className="flex items-center gap-1.5">
                <Select
                  id="app-ref"
                  value={
                    refOptions.some((o) => o.value === draft.gitRef)
                      ? draft.gitRef
                      : "__custom__"
                  }
                  onChange={(e) => {
                    onInspectResult(null);
                    setPreviewExecResult(null);
                    setPreviewExecBundle(null);
                    if (e.target.value === "__pin_sha__") {
                      setCustomRefMode(true);
                    } else if (e.target.value !== "__custom__") {
                      onUpdateDraft({ gitRef: e.target.value });
                    }
                  }}
                >
                  {refOptions.map((o) => (
                    <option key={`${o.kind}-${o.value}`} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                  {!refOptions.some((o) => o.value === draft.gitRef) && draft.gitRef && (
                    <option value="__custom__">{draft.gitRef} (custom)</option>
                  )}
                  <option value="__pin_sha__">Pin custom ref or 40-char commit SHA...</option>
                </Select>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <Input
                  id="app-ref"
                  value={draft.gitRef}
                  onChange={(e) => {
                    onInspectResult(null);
                    setPreviewExecResult(null);
                    setPreviewExecBundle(null);
                    onUpdateDraft({ gitRef: e.target.value });
                  }}
                  placeholder="main or 40-char commit SHA"
                  className="font-mono text-xs"
                />
                {refOptions.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setCustomRefMode(false)}
                  >
                    List
                  </Button>
                )}
              </div>
            )}
          </Field>

          <Field
            label="Project Directory (optional)"
            htmlFor="app-root-dir"
            hint="Leave blank for root, or browse folders below"
          >
            <Input
              id="app-root-dir"
              value={draft.rootDir}
              onChange={(e) => {
                onInspectResult(null);
                setPreviewExecResult(null);
                onUpdateDraft({ rootDir: e.target.value });
              }}
              placeholder="e.g. apps/widget or dist"
            />
          </Field>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={!repoSelected}
              onClick={() => setTreeOpen((v) => !v)}
            >
              <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
              {treeOpen ? "Hide Folder Browser" : "Browse Repo Folders"}
            </Button>
            <span className="hidden items-center gap-1 text-[11px] text-muted-foreground md:inline-flex">
              <FolderGit2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Symlinks &amp; hooks disabled · live static scan + sandbox preview
            </span>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            loading={inspectBusy}
            disabled={!repoSelected}
            onClick={() => void handleInspectProject()}
          >
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Inspect &amp; Preview Project
          </Button>
        </div>

        {treeOpen && repoSelected && (
          <GitHubRepoTreeBrowser
            liveSlug={liveSlug}
            repoFullName={draft.repoFullName}
            gitRef={draft.gitRef || "main"}
            connectionId={activeConnection?.connectionId || draft.connectionId || undefined}
            selectedRootDir={draft.rootDir}
            onSelectRootDir={(nextDir) => {
              onUpdateDraft({ rootDir: nextDir });
              void handleInspectProject(nextDir);
            }}
          />
        )}
      </div>

      {inspectResult && (
        <GitHubPreflightCard
          inspectResult={inspectResult}
          currentRootDir={draft.rootDir}
          previewExecBusy={previewExecBusy}
          previewExecResult={previewExecResult}
          previewExecBundle={previewExecBundle}
          previewExecArgsText={previewExecArgsText}
          previewExecInputText={previewExecInputText}
          onPreviewExecArgsChange={setPreviewExecArgsText}
          onPreviewExecInputChange={setPreviewExecInputText}
          onSelectSubdir={(subdir) => {
            onUpdateDraft({ rootDir: subdir });
            void handleInspectProject(subdir);
          }}
          onDryRunBackend={() => void handleDryRunBackendSandbox()}
        />
      )}
    </div>
  );
}
