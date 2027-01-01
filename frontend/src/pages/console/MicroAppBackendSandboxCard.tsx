// [LAYER: UI]
import { Play, ShieldCheck, X } from "lucide-react";
import type { MicroAppBundleRecord, SandboxExecutionResult } from "@/api/digital";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field, Input, Textarea } from "@/components/ui/Input";

export function MicroAppBackendSandboxCard({
  execResult,
  execApp,
  sandboxArgsText,
  sandboxInputJsonText,
  busy,
  onArgsChange,
  onInputJsonChange,
  onRerun,
  onDismiss,
}: {
  execResult: SandboxExecutionResult;
  execApp: MicroAppBundleRecord | null;
  sandboxArgsText: string;
  sandboxInputJsonText: string;
  busy: boolean;
  onArgsChange: (val: string) => void;
  onInputJsonChange: (val: string) => void;
  onRerun: () => void;
  onDismiss: () => void;
}) {
  return (
    <Card>
      <CardHeader
        title={`Backend Sandbox · ${execResult.appId}`}
        description={`Runtime: ${execResult.runtimeEnv} · Exit ${execResult.exitCode} (${execResult.durationMs}ms)${execResult.timedOut ? " · TIMED OUT" : ""}`}
        actions={
          <Button type="button" size="sm" variant="ghost" onClick={onDismiss}>
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            Dismiss
          </Button>
        }
      />
      <CardBody className="space-y-3 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-600">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            Ephemeral kernel-jailed execution
          </span>
          {execResult.integrityVerified && execResult.bundleSha256 && (
            <Badge tone="success">
              SHA-256 {execResult.bundleSha256.slice(0, 10)} verified
            </Badge>
          )}
          {(execResult.sandboxControls ?? []).map((ctrl) => (
            <Badge key={ctrl} tone="neutral">
              {ctrl}
            </Badge>
          ))}
        </div>

        {execApp && (
          <div className="grid gap-3 rounded-lg border border-border bg-muted/20 p-3 sm:grid-cols-2">
            <Field label="CLI Arguments (space-separated, max 8)" htmlFor="sbx-args">
              <Input
                id="sbx-args"
                value={sandboxArgsText}
                onChange={(e) => onArgsChange(e.target.value)}
                placeholder="e.g. 19 23 --mode=demo"
                className="font-mono text-xs"
              />
            </Field>
            <Field label="GALXAI_INPUT_JSON Payload" htmlFor="sbx-input-json">
              <Textarea
                id="sbx-input-json"
                rows={2}
                value={sandboxInputJsonText}
                onChange={(e) => onInputJsonChange(e.target.value)}
                className="font-mono text-xs"
              />
            </Field>
            <div className="flex items-center justify-between gap-2 sm:col-span-2">
              <span className="font-mono text-[11px] text-muted-foreground">
                Env keys: {execResult.isolatedEnvKeys.join(", ")}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                loading={busy}
                onClick={onRerun}
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                Re-run in Sandbox
              </Button>
            </div>
          </div>
        )}

        {execResult.stdout && (
          <pre className="max-h-48 overflow-auto rounded-lg border border-border bg-muted/40 p-2.5 font-mono text-[11px]">
            {execResult.stdout}
          </pre>
        )}
        {execResult.stderr && (
          <pre className="max-h-36 overflow-auto rounded-lg border border-destructive/30 bg-destructive/5 p-2.5 font-mono text-[11px] text-destructive">
            {execResult.stderr}
          </pre>
        )}
      </CardBody>
    </Card>
  );
}
