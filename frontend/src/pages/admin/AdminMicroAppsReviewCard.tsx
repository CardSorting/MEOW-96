// [LAYER: UI]
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Code2, RefreshCw, ShieldAlert, ShieldCheck, XCircle } from "lucide-react";
import {
  inspectAdminMicroApp,
  listAdminMicroApps,
  reviewAdminMicroApp,
  type AdminMicroAppInspectResponse,
  type AdminMicroAppsQueueResponse,
} from "@/api/admin";
import type { MicroAppReviewStatus } from "@/api/digital";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input, Select } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import { formatDateTime } from "@/lib/format";

const REVIEW_BADGE_TONE: Partial<Record<MicroAppReviewStatus, BadgeTone>> = {
  approved: "success",
  quarantined: "destructive",
  rejected: "warning",
};

function reviewBadgeTone(status?: MicroAppReviewStatus): BadgeTone {
  return (status ? REVIEW_BADGE_TONE[status] : undefined) ?? "warning";
}

const REVIEW_LABEL_MAP: Partial<Record<MicroAppReviewStatus, string>> = {
  approved: "Approved & Live",
  quarantined: "Quarantined",
  rejected: "Changes Requested",
};

function reviewLabel(status?: MicroAppReviewStatus): string {
  return (status ? REVIEW_LABEL_MAP[status] : undefined) ?? "Pending Admin Review";
}

export function AdminMicroAppsReviewCard({
  canWriteCompliance,
}: {
  canWriteCompliance: boolean;
}) {
  const { toast } = useToast();
  const { t } = useI18n();
  const [queue, setQueue] = useState<AdminMicroAppsQueueResponse | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notesByKey, setNotesByKey] = useState<Record<string, string>>({});
  const [inspecting, setInspecting] = useState<AdminMicroAppInspectResponse | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listAdminMicroApps(statusFilter);
      setQueue(res);
    } catch (err) {
      toast({
        kind: "error",
        title: "Failed to load Micro-App review queue",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setLoading(false);
    }
  }, [statusFilter, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleInspect(storeKey: string, appId: string) {
    const key = `${storeKey}/${appId}`;
    setBusyKey(key);
    try {
      const res = await inspectAdminMicroApp(storeKey, appId);
      setInspecting(res);
    } catch (err) {
      toast({
        kind: "error",
        title: "Source inspection failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDecision(
    storeKey: string,
    appId: string,
    decision: MicroAppReviewStatus,
  ) {
    const key = `${storeKey}/${appId}`;
    const notes = (notesByKey[key] ?? "").trim();
    if ((decision === "rejected" || decision === "quarantined") && !notes) {
      toast({
        kind: "error",
        title: "Reviewer notes required",
        description: "Provide a clear reason before rejecting or quarantining a micro-app.",
      });
      return;
    }
    setBusyKey(key);
    try {
      await reviewAdminMicroApp(storeKey, appId, decision, notes || undefined);
      toast({
        kind: "success",
        title: `Micro-App ${reviewLabel(decision)}`,
        description: `${storeKey} (${appId}) updated.`,
      });
      if (inspecting?.bundle.appId === appId) setInspecting(null);
      await load();
    } catch (err) {
      toast({
        kind: "error",
        title: "Review action failed",
        description: err instanceof Error ? err.message : "Error",
      });
    } finally {
      setBusyKey(null);
    }
  }

  const items = queue?.items ?? [];

  return (
    <Card>
      <CardHeader
        title={t("admin.ext.compliance.microAppsTitle")}
        description={t("admin.ext.compliance.desc")}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label={t("common.status")}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="h-8 w-auto text-xs"
            >
              <option value="all">{t("common.all")} ({items.length})</option>
              <option value="pending_review">
                {t("console.ext.common.pending")} ({queue?.counts.pendingReview ?? 0})
              </option>
              <option value="quarantined">
                {t("admin.ext.common.quarantined")} ({queue?.counts.quarantined ?? 0})
              </option>
              <option value="approved">{t("admin.ext.compliance.approve")} ({queue?.counts.approved ?? 0})</option>
              <option value="rejected">{t("admin.ext.common.denied")} ({queue?.counts.rejected ?? 0})</option>
            </Select>
            <Button type="button" size="sm" variant="outline" onClick={() => void load()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              {t("console.ext.common.refresh")}
            </Button>
          </div>
        }
      />
      <CardBody className="space-y-4">
        {loading ? (
          <div className="text-xs text-muted-foreground">{t("common.loading")}</div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-border/70 bg-muted/20 p-4 text-xs text-muted-foreground">
            {t("console.ext.common.noResults")}
          </div>
        ) : (
          <div className="space-y-3">
            {items.map(({ storeKey, bundle }) => {
              const rowKey = `${storeKey}/${bundle.appId}`;
              const title = bundle.listing?.displayName || bundle.repoFullName;
              const scan = bundle.scanReport;
              return (
                <div
                  key={rowKey}
                  className="space-y-3 rounded-xl border border-border bg-card p-3.5 text-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-bold text-foreground">{title}</span>
                        <Badge tone={reviewBadgeTone(bundle.reviewStatus)}>
                          {reviewLabel(bundle.reviewStatus)}
                        </Badge>
                        <Badge tone="neutral">{bundle.runtimeEnv}</Badge>
                        {scan && (
                          <Badge
                            tone={
                              scan.verdict === "block"
                                ? "destructive"
                                : scan.verdict === "review"
                                  ? "warning"
                                  : "success"
                            }
                          >
                            Scan Risk {scan.riskScore}/100 ({scan.verdict})
                          </Badge>
                        )}
                      </div>
                      <div className="font-mono text-[11px] text-muted-foreground">
                        Store: {storeKey} · Repo: {bundle.repoFullName} ({bundle.gitRef}) · Product:{" "}
                        {bundle.productId} · Synced {formatDateTime(bundle.syncedAt)}
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busyKey === rowKey}
                      onClick={() => void handleInspect(storeKey, bundle.appId)}
                    >
                      <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {t("admin.ext.compliance.inspectSource")}
                    </Button>
                  </div>

                  {scan && scan.findings.length > 0 && (
                    <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-2.5">
                      <div className="mb-1 flex items-center gap-1.5 font-semibold text-destructive">
                        <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                        Automated Scanner Findings ({scan.findings.length})
                      </div>
                      <ul className="space-y-1 text-[11px] text-foreground">
                        {scan.findings.slice(0, 6).map((f, idx) => (
                          <li key={`${f.code}-${idx}`}>
                            <span className="font-mono font-semibold">
                              [{f.severity.toUpperCase()}] {f.file}
                              {f.line ? `:${f.line}` : ""} ({f.code})
                            </span>
                            : {f.message}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {canWriteCompliance && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-2.5">
                      <Input
                        aria-label={`Reviewer notes for ${title}`}
                        placeholder="Reviewer notes (required for reject or quarantine)..."
                        value={notesByKey[rowKey] ?? ""}
                        onChange={(e) =>
                          setNotesByKey((prev) => ({ ...prev, [rowKey]: e.target.value }))
                        }
                        className="h-8 min-w-[220px] flex-1 text-xs"
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        disabled={busyKey === rowKey}
                        onClick={() => void handleDecision(storeKey, bundle.appId, "approved")}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        {t("admin.ext.compliance.approve")}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busyKey === rowKey}
                        onClick={() => void handleDecision(storeKey, bundle.appId, "rejected")}
                      >
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        {t("admin.ext.compliance.requestChanges")}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        disabled={busyKey === rowKey}
                        onClick={() => void handleDecision(storeKey, bundle.appId, "quarantined")}
                      >
                        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        {t("admin.ext.compliance.quarantine")}
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {inspecting && (
          <div className="space-y-3 rounded-xl border border-primary/30 bg-muted/20 p-4 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="font-bold text-foreground">
                Source Inspection: {inspecting.bundle.repoFullName} ({inspecting.files.length} file(s))
              </div>
              <Button type="button" size="sm" variant="outline" onClick={() => setInspecting(null)}>
                Close Preview
              </Button>
            </div>
            <div className="max-h-96 space-y-2.5 overflow-y-auto">
              {inspecting.files.map((file) => (
                <div key={file.path} className="overflow-hidden rounded-lg border border-border bg-card">
                  <div className="flex items-center justify-between border-b border-border bg-muted/40 px-3 py-1.5 font-mono text-[11px]">
                    <span className="font-semibold text-foreground">{file.path}</span>
                    <span className="text-muted-foreground">{file.bytes} B</span>
                  </div>
                  {file.isBinary ? (
                    <div className="p-2.5 text-[11px] text-muted-foreground">
                      Binary file ({file.bytes} bytes)
                    </div>
                  ) : (
                    <pre className="max-h-48 overflow-auto p-2.5 font-mono text-[11px] leading-relaxed text-foreground">
                      {file.preview}
                    </pre>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
