// [LAYER: UI]
import { useCallback, useEffect, useState } from "react";
import { ArrowUp, Check, FileCode2, Folder, FolderOpen, RefreshCw } from "lucide-react";
import { listGitHubRepoTree, type GitHubRepoTreeResponse } from "@/api/digital";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { formatBundleBytes, isValidGitHubRepoSlug } from "@/lib/microapp-metadata";

export function GitHubRepoTreeBrowser({
  liveSlug,
  repoFullName,
  gitRef,
  connectionId,
  selectedRootDir,
  onSelectRootDir,
}: {
  liveSlug: string;
  repoFullName: string;
  gitRef: string;
  connectionId?: string;
  selectedRootDir: string;
  onSelectRootDir: (rootDir: string) => void;
}) {
  const [tree, setTree] = useState<GitHubRepoTreeResponse | null>(null);
  const [curPath, setCurPath] = useState(selectedRootDir.trim());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadPath = useCallback(
    async (targetPath: string) => {
      if (!liveSlug || !isValidGitHubRepoSlug(repoFullName)) return;
      const [owner, repo] = repoFullName.trim().split("/");
      setLoading(true);
      setError(null);
      try {
        const res = await listGitHubRepoTree(liveSlug, owner, repo, {
          gitRef: gitRef.trim() || "main",
          path: targetPath || undefined,
          connectionId: connectionId || undefined,
        });
        setTree(res);
        setCurPath(res.path);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not browse repository contents");
      } finally {
        setLoading(false);
      }
    },
    [connectionId, gitRef, liveSlug, repoFullName],
  );

  useEffect(() => {
    void loadPath(selectedRootDir.trim());
  }, [loadPath, selectedRootDir]);

  const activeMarkers = tree
    ? [
        tree.markers.hasPackageJson ? "package.json" : null,
        tree.markers.hasIndexHtml ? "index.html" : null,
        tree.markers.hasMakefile ? "Makefile" : null,
        tree.markers.hasPython ? "Python" : null,
        tree.markers.hasJava ? "Java" : null,
        tree.markers.hasWasm ? "WASM" : null,
      ].filter((m): m is string => Boolean(m))
    : [];

  const isCurrentSelected = selectedRootDir.trim() === curPath.trim();

  return (
    <div className="space-y-2.5 rounded-lg border border-border bg-muted/20 p-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5 font-mono text-[11px] text-foreground">
          <FolderOpen className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
          <span className="truncate">
            /{curPath || "(repo root)"}
          </span>
          {activeMarkers.map((m) => (
            <Badge key={m} tone="primary">
              {m}
            </Badge>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          {tree?.parentPath !== undefined && tree.parentPath !== null && curPath !== "" && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={loading}
              onClick={() => void loadPath(tree.parentPath ?? "")}
            >
              <ArrowUp className="h-3 w-3" aria-hidden="true" />
              Up
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            loading={loading}
            onClick={() => void loadPath(curPath)}
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            size="sm"
            variant={isCurrentSelected ? "outline" : "primary"}
            onClick={() => onSelectRootDir(curPath)}
          >
            <Check className="h-3 w-3" aria-hidden="true" />
            {isCurrentSelected
              ? "Active Project Root"
              : curPath
                ? `Use /${curPath}`
                : "Use Repo Root"}
          </Button>
        </div>
      </div>

      {error ? (
        <div className="rounded-md border border-destructive/30 bg-destructive/5 px-2.5 py-2 text-[11px] text-destructive">
          {error}
        </div>
      ) : loading && !tree ? (
        <div className="py-3 text-center text-[11px] text-muted-foreground">
          Loading directory contents from GitHub…
        </div>
      ) : tree && tree.entries.length === 0 ? (
        <div className="py-3 text-center text-[11px] text-muted-foreground">
          Empty folder at /{curPath}.
        </div>
      ) : tree ? (
        <div className="max-h-48 divide-y divide-border/70 overflow-y-auto rounded-md border border-border bg-card">
          {tree.entries.map((entry) =>
            entry.type === "dir" ? (
              <div
                key={entry.path}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 hover:bg-muted/50"
              >
                <button
                  type="button"
                  onClick={() => void loadPath(entry.path)}
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left font-mono text-[11px] font-medium text-foreground"
                >
                  <Folder className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                  <span className="truncate">{entry.name}/</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSelectRootDir(entry.path)}
                  className="cursor-pointer rounded px-1.5 py-0.5 text-[10px] font-semibold text-primary hover:bg-primary/10"
                >
                  Select root
                </button>
              </div>
            ) : (
              <div
                key={entry.path}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 font-mono text-[11px] text-muted-foreground"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <FileCode2 className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden="true" />
                  <span className="truncate">{entry.name}</span>
                </span>
                <span className="shrink-0 tabular-nums">{formatBundleBytes(entry.size)}</span>
              </div>
            ),
          )}
        </div>
      ) : null}
    </div>
  );
}
