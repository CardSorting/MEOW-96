// [LAYER: UI]
import { useState } from "react";
import {
  AlertTriangle,
  Lock,
  Play,
  RefreshCw,
  Wrench,
} from "lucide-react";
import {
  formatExperimentVerdict,
  type ConversionExperiment,
  type CreateExperimentPayload,
  type CreateMarketingWorkflowPayload,
  type MarketingConsentRecord,
  type MarketingDeliveryReceipt,
  type MarketingWorkflow,
  type SeoAuditReport,
  type SeoRemediationPayload,
  type SeoRemediationResult,
  type UpdateMarketingConsentPayload,
} from "@/api/zenith-intel";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { useI18n } from "@/i18n/context";
import { ZenithReceiptCard } from "./ZenithReceiptCard";

// ---------------------------------------------------------------------------
// Conversion Optimization & Experimentation Panel
// ---------------------------------------------------------------------------

interface ZenithConversionPanelProps {
  experiments: ConversionExperiment[];
  canMutate: boolean;
  busyId: string | null;
  onCreate: (payload: CreateExperimentPayload) => Promise<void>;
  onEvaluate: (experimentId: string) => Promise<void>;
}

export function ZenithConversionPanel({
  experiments,
  canMutate,
  busyId,
  onCreate,
  onEvaluate,
}: ZenithConversionPanelProps) {
  const { t, formatNumber } = useI18n();
  const [name, setName] = useState("");
  const [hypothesis, setHypothesis] = useState("");
  const [targetResourceId, setTargetResourceId] = useState("");
  const [primaryMetric, setPrimaryMetric] = useState("checkout_conversion");
  const [minSample, setMinSample] = useState("100");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canMutate || !name.trim() || !hypothesis.trim() || !targetResourceId.trim()) return;
    await onCreate({
      name: name.trim(),
      hypothesis: hypothesis.trim(),
      target_resource_id: targetResourceId.trim(),
      primary_metric: primaryMetric.trim() || "checkout_conversion",
      guardrail_metrics: ["refund_rate", "cart_abandonment_rate"],
      min_sample_per_variant: Math.max(20, Number.parseInt(minSample, 10) || 100),
    });
    setName("");
    setHypothesis("");
    setTargetResourceId("");
  }

  return (
    <div className="space-y-4">
      {canMutate && (
        <Card>
          <CardHeader title="Create Defensible Conversion Experiment" />
          <CardBody>
            <form onSubmit={handleSubmit} className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs">
                <span className="font-medium text-foreground">{t("console.ext.common.name")}</span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Checkout CTA clarity test"
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-medium text-foreground">Target Product / Resource ID</span>
                <input
                  type="text"
                  required
                  value={targetResourceId}
                  onChange={(e) => setTargetResourceId(e.target.value)}
                  placeholder="prod_123"
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm font-mono"
                />
              </label>
              <label className="space-y-1 text-xs sm:col-span-2">
                <span className="font-medium text-foreground">Evidence-Backed Hypothesis</span>
                <input
                  type="text"
                  required
                  value={hypothesis}
                  onChange={(e) => setHypothesis(e.target.value)}
                  placeholder="Clarifying shipping SLA above the fold reduces cart abandonment."
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-medium text-foreground">Primary Metric</span>
                <input
                  type="text"
                  value={primaryMetric}
                  onChange={(e) => setPrimaryMetric(e.target.value)}
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-medium text-foreground">Min Sample / Variant</span>
                <input
                  type="number"
                  min={20}
                  value={minSample}
                  onChange={(e) => setMinSample(e.target.value)}
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                />
              </label>
              <div className="sm:col-span-2 flex justify-end">
                <Button type="submit" size="sm" loading={busyId === "create-experiment"}>
                  {t("common.create")}
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>
      )}

      {experiments.length === 0 ? (
        <Card>
          <CardBody className="py-8 text-center text-sm text-muted-foreground">
            No conversion experiments recorded for this store yet.
          </CardBody>
        </Card>
      ) : (
        <div className="space-y-3">
          {experiments.map((exp) => {
            const verdict = exp.latest_evaluation
              ? formatExperimentVerdict(exp.latest_evaluation)
              : null;
            return (
              <Card key={exp.experiment_id}>
                <CardBody className="space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold">{exp.name}</h3>
                        <Badge tone={exp.status === "running" ? "primary" : exp.status === "halted" ? "destructive" : "neutral"}>
                          {exp.status}
                        </Badge>
                        {exp.mutual_exclusion_locked && (
                          <Badge tone="warning">
                            <Lock className="mr-1 h-3 w-3" aria-hidden="true" />
                            Mutual-Exclusion Locked
                          </Badge>
                        )}
                        {verdict && <Badge tone={verdict.tone}>{verdict.label}</Badge>}
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">{exp.hypothesis}</p>
                      <p className="mt-0.5 text-[11px] font-mono text-muted-foreground">
                        id={exp.experiment_id} · target={exp.target_resource_id} · metric={exp.primary_metric} · min_n={exp.min_sample_per_variant}
                      </p>
                    </div>
                    {canMutate && (
                      <Button
                        size="sm"
                        variant="outline"
                        loading={busyId === exp.experiment_id}
                        onClick={() => onEvaluate(exp.experiment_id)}
                      >
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        Evaluate Stats
                      </Button>
                    )}
                  </div>

                  {exp.latest_evaluation && (
                    <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs space-y-2">
                      {verdict && <p className="font-medium text-foreground">{verdict.detail}</p>}
                      <div className="grid gap-2 sm:grid-cols-4 font-mono text-[11px]">
                        <div>SRM χ²: {exp.latest_evaluation.srm_chi_square.toFixed(3)} (p={exp.latest_evaluation.srm_p_value.toFixed(4)})</div>
                        <div>Two-Prop z: {exp.latest_evaluation.z_score.toFixed(3)}</div>
                        <div>p-value: {exp.latest_evaluation.p_value.toFixed(4)}</div>
                        <div>O&apos;Brien-Fleming α: {exp.latest_evaluation.obrien_fleming_alpha.toFixed(4)}</div>
                      </div>
                      {exp.latest_evaluation.confounders.length > 0 && (
                        <div className="flex items-center gap-1.5 text-amber-700 dark:text-amber-300">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>Marketing / Concurrent Confounders: {exp.latest_evaluation.confounders.join(", ")}</span>
                        </div>
                      )}
                      {exp.latest_evaluation.variants.length > 0 && (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-[11px] font-mono">
                            <thead className="border-b border-border text-muted-foreground">
                              <tr>
                                <th className="py-1 pr-3">Variant</th>
                                <th className="py-1 pr-3">Exposures</th>
                                <th className="py-1 pr-3">Conversions</th>
                                <th className="py-1 pr-3">Rate</th>
                                <th className="py-1">Wilson 95% CI</th>
                              </tr>
                            </thead>
                            <tbody>
                              {exp.latest_evaluation.variants.map((v) => {
                                const rate = v.exposures > 0 ? (v.conversions / v.exposures) * 100 : 0;
                                return (
                                  <tr key={v.variant_id} className="border-b border-border/50 last:border-0">
                                    <td className="py-1 pr-3 font-medium">{v.label || v.variant_id}</td>
                                    <td className="py-1 pr-3">{formatNumber(v.exposures)}</td>
                                    <td className="py-1 pr-3">{formatNumber(v.conversions)}</td>
                                    <td className="py-1 pr-3">{rate.toFixed(2)}%</td>
                                    <td className="py-1">
                                      {typeof v.wilson_ci_low === "number" && typeof v.wilson_ci_high === "number"
                                        ? `[${(v.wilson_ci_low * 100).toFixed(2)}%, ${(v.wilson_ci_high * 100).toFixed(2)}%]`
                                        : "—"}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </CardBody>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Native Marketing Automation & Consent Panel
// ---------------------------------------------------------------------------

interface ZenithMarketingPanelProps {
  workflows: MarketingWorkflow[];
  consentRecords: MarketingConsentRecord[];
  latestDeliveries: MarketingDeliveryReceipt[];
  canMutate: boolean;
  busyId: string | null;
  onCreateWorkflow: (payload: CreateMarketingWorkflowPayload) => Promise<void>;
  onTriggerWorkflow: (workflowId: string, recipientEmails: string[]) => Promise<void>;
  onUpdateConsent: (payload: UpdateMarketingConsentPayload) => Promise<void>;
}

export function ZenithMarketingPanel({
  workflows,
  consentRecords,
  latestDeliveries,
  canMutate,
  busyId,
  onCreateWorkflow,
  onTriggerWorkflow,
  onUpdateConsent,
}: ZenithMarketingPanelProps) {
  const { t } = useI18n();
  const [wfName, setWfName] = useState("");
  const [triggerEvent, setTriggerEvent] = useState("cart_abandoned");
  const [segment, setSegment] = useState("vip");
  const [subject, setSubject] = useState("");
  const [bodyTemplate, setBodyTemplate] = useState("");
  const [recipientInput, setRecipientInput] = useState("");
  const [consentEmail, setConsentEmail] = useState("");
  const [consentStatus, setConsentStatus] = useState<UpdateMarketingConsentPayload["status"]>("opted_out");
  const [consentReason, setConsentReason] = useState("customer_request");

  async function handleCreateWorkflow(e: React.FormEvent) {
    e.preventDefault();
    if (!canMutate || !wfName.trim() || !subject.trim() || !bodyTemplate.trim()) return;
    await onCreateWorkflow({
      name: wfName.trim(),
      trigger_event: triggerEvent.trim() || "cart_abandoned",
      segment: segment.trim() || "all",
      subject: subject.trim(),
      body_template: bodyTemplate.trim(),
    });
    setWfName("");
    setSubject("");
    setBodyTemplate("");
  }

  async function handleConsentSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canMutate || !consentEmail.trim()) return;
    await onUpdateConsent({
      customer_email: consentEmail.trim(),
      status: consentStatus,
      reason: consentReason.trim() || undefined,
    });
    setConsentEmail("");
  }

  function deliveryTone(status: MarketingDeliveryReceipt["status"]) {
    if (status === "delivered" || status === "sent") return "success";
    if (status === "suppressed" || status === "adapter_unavailable") return "warning";
    if (status === "failed") return "destructive";
    return "neutral";
  }

  return (
    <div className="space-y-4">
      {canMutate && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader title="Create Marketing Workflow" />
            <CardBody>
              <form onSubmit={handleCreateWorkflow} className="space-y-3">
                <label className="block space-y-1 text-xs">
                  <span className="font-medium">{t("console.ext.common.name")}</span>
                  <input
                    type="text"
                    required
                    value={wfName}
                    onChange={(e) => setWfName(e.target.value)}
                    placeholder="Cart recovery follow-up"
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                  />
                </label>
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="space-y-1 text-xs">
                    <span className="font-medium">Trigger Event</span>
                    <input
                      type="text"
                      value={triggerEvent}
                      onChange={(e) => setTriggerEvent(e.target.value)}
                      className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm font-mono"
                    />
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="font-medium">Audience Segment</span>
                    <input
                      type="text"
                      value={segment}
                      onChange={(e) => setSegment(e.target.value)}
                      className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                    />
                  </label>
                </div>
                <label className="block space-y-1 text-xs">
                  <span className="font-medium">Email Subject</span>
                  <input
                    type="text"
                    required
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Your cart is still reserved"
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                  />
                </label>
                <label className="block space-y-1 text-xs">
                  <span className="font-medium">Message Template</span>
                  <textarea
                    required
                    rows={2}
                    value={bodyTemplate}
                    onChange={(e) => setBodyTemplate(e.target.value)}
                    placeholder="Complete checkout when ready — no pressure."
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                  />
                </label>
                <Button type="submit" size="sm" loading={busyId === "create-workflow"}>
                  {t("common.save")}
                </Button>
              </form>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Consent & Suppression Registry" />
            <CardBody className="space-y-3">
              <form onSubmit={handleConsentSubmit} className="space-y-3">
                <label className="block space-y-1 text-xs">
                  <span className="font-medium">{t("store.checkout.email")}</span>
                  <input
                    type="email"
                    required
                    value={consentEmail}
                    onChange={(e) => setConsentEmail(e.target.value)}
                    placeholder="customer@example.com"
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                  />
                </label>
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="space-y-1 text-xs">
                    <span className="font-medium">{t("common.status")}</span>
                    <select
                      value={consentStatus}
                      onChange={(e) =>
                        setConsentStatus(e.target.value as UpdateMarketingConsentPayload["status"])
                      }
                      className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                    >
                      <option value="opted_out">opted_out (Hard Suppress)</option>
                      <option value="unsubscribed">unsubscribed (Hard Suppress)</option>
                      <option value="suppressed">suppressed</option>
                      <option value="opted_in">opted_in</option>
                    </select>
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="font-medium">{t("console.ext.common.reason")}</span>
                    <input
                      type="text"
                      value={consentReason}
                      onChange={(e) => setConsentReason(e.target.value)}
                      className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                    />
                  </label>
                </div>
                <Button type="submit" size="sm" variant="outline" loading={busyId === "update-consent"}>
                  Update Consent
                </Button>
              </form>
              {consentRecords.length > 0 && (
                <div className="border-t border-border pt-2 space-y-1 text-xs">
                  <div className="font-medium text-muted-foreground">Active Suppression / Consent Records</div>
                  {consentRecords.slice(0, 5).map((rec) => (
                    <div key={rec.customer_email} className="flex items-center justify-between gap-2 font-mono text-[11px]">
                      <span className="truncate">{rec.customer_email}</span>
                      <Badge tone={rec.status === "opted_in" ? "success" : "warning"}>{rec.status}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>
        </div>
      )}

      <Card>
        <CardHeader
          title={`Workflows (${workflows.length})`}
          actions={
            canMutate ? (
              <input
                type="text"
                value={recipientInput}
                onChange={(e) => setRecipientInput(e.target.value)}
                placeholder="Optional test recipients (comma-separated emails)"
                aria-label="Recipient emails for manual workflow trigger"
                className="w-full max-w-xs rounded-md border border-border bg-background px-2.5 py-1 text-xs"
              />
            ) : undefined
          }
        />
        <CardBody className="space-y-3">
          {workflows.length === 0 ? (
            <p className="text-sm text-muted-foreground">No marketing workflows configured.</p>
          ) : (
            workflows.map((wf) => (
              <div
                key={wf.workflow_id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold">{wf.name}</span>
                    <Badge tone={wf.status === "active" ? "success" : "neutral"}>{wf.status}</Badge>
                    <Badge tone="primary">{wf.trigger_event}</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Segment: <span className="font-mono">{wf.segment}</span> · Subject: {wf.subject}
                  </p>
                  <p className="text-[11px] font-mono text-muted-foreground">
                    sent={wf.sent_count ?? 0} · suppressed={wf.suppressed_count ?? 0} · hops={wf.hop_count ?? 0}
                  </p>
                </div>
                {canMutate && (
                  <Button
                    size="sm"
                    variant="outline"
                    loading={busyId === wf.workflow_id}
                    onClick={() => {
                      const emails = recipientInput
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean);
                      void onTriggerWorkflow(wf.workflow_id, emails);
                    }}
                  >
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    Trigger
                  </Button>
                )}
              </div>
            ))
          )}
        </CardBody>
      </Card>

      {latestDeliveries.length > 0 && (
        <Card>
          <CardHeader title="Recent Delivery Receipts (Zero-Mock Honesty)" />
          <CardBody className="space-y-2">
            {latestDeliveries.map((d) => (
              <div
                key={d.delivery_id}
                className="rounded-md border border-border bg-muted/30 p-2.5 text-xs space-y-1"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono">{d.recipient_email}</span>
                  <div className="flex items-center gap-1.5">
                    <Badge tone={deliveryTone(d.status)}>{d.status}</Badge>
                    <Badge tone={d.verified_status === "verified" ? "success" : "warning"}>
                      {d.verified_status}
                    </Badge>
                  </div>
                </div>
                {d.detail && <p className="text-muted-foreground">{d.detail}</p>}
                {d.not_recorded && d.not_recorded.length > 0 && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-300 font-mono">
                    not_recorded: {d.not_recorded.join(", ")}
                  </p>
                )}
              </div>
            ))}
          </CardBody>
        </Card>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Integrated SEO / GEO Discoverability Panel
// ---------------------------------------------------------------------------

interface ZenithSeoGeoPanelProps {
  audit: SeoAuditReport | null;
  remediationResult: SeoRemediationResult | null;
  canMutate: boolean;
  busyId: string | null;
  onRunAudit: () => Promise<void>;
  onRemediate: (payload: SeoRemediationPayload) => Promise<void>;
}

export function ZenithSeoGeoPanel({
  audit,
  remediationResult,
  canMutate,
  busyId,
  onRunAudit,
  onRemediate,
}: ZenithSeoGeoPanelProps) {
  const { t, formatNumber } = useI18n();
  const [productId, setProductId] = useState("");
  const [seoTitle, setSeoTitle] = useState("");
  const [seoDescription, setSeoDescription] = useState("");

  async function handleRemediate(e: React.FormEvent) {
    e.preventDefault();
    if (!canMutate || !productId.trim() || !seoTitle.trim() || !seoDescription.trim()) return;
    await onRemediate({
      product_id: productId.trim(),
      seo_title: seoTitle.trim(),
      seo_description: seoDescription.trim(),
      expected_ops_epoch: audit?.ops_epoch,
    });
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title="Deterministic SEO / GEO Technical Audit"
          actions={
            <Button size="sm" variant="outline" loading={busyId === "seo-audit"} onClick={() => onRunAudit()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Run Audit (0 LLM Calls)
            </Button>
          }
        />
        <CardBody className="space-y-3">
          {!audit ? (
            <p className="text-sm text-muted-foreground">
              Run a deterministic audit to inspect structured data (JSON-LD), canonicals, sitemap, robots, and `llms.txt` GEO readiness.
            </p>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-4 text-xs">
                <div className="rounded-md border border-border p-2.5">
                  <div className="text-muted-foreground">Technical Score</div>
                  <div className="mt-1 text-lg font-bold">{formatNumber(audit.score)}/100</div>
                </div>
                <div className="rounded-md border border-border p-2.5">
                  <div className="text-muted-foreground">Products Audited</div>
                  <div className="mt-1 text-lg font-bold">{formatNumber(audit.products_audited)}</div>
                </div>
                <div className="rounded-md border border-border p-2.5">
                  <div className="text-muted-foreground">JSON-LD Valid</div>
                  <div className="mt-1 text-lg font-bold">{formatNumber(audit.json_ld_valid_count)}</div>
                </div>
                <div className="rounded-md border border-border p-2.5">
                  <div className="text-muted-foreground">GEO / Crawl Surfaces</div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    <Badge tone={audit.llms_txt_valid ? "success" : "warning"}>
                      llms.txt {audit.llms_txt_valid ? "OK" : "Missing"}
                    </Badge>
                    <Badge tone={audit.sitemap_valid ? "success" : "warning"}>
                      sitemap {audit.sitemap_valid ? "OK" : "Missing"}
                    </Badge>
                  </div>
                </div>
              </div>

              {audit.not_recorded.length > 0 && (
                <div className="rounded-md border border-amber-300/60 bg-amber-50/60 dark:bg-amber-950/30 p-2.5 text-xs text-amber-800 dark:text-amber-300">
                  <strong>Claim Boundary (Not Recorded):</strong> {audit.not_recorded.join(", ")} — internal technical verification never claims external search ranking or indexing.
                </div>
              )}

              {audit.findings.length === 0 ? (
                <p className="text-xs text-emerald-700 dark:text-emerald-300">
                  No technical SEO/GEO defects detected at ops epoch {audit.ops_epoch}.
                </p>
              ) : (
                <div className="space-y-2">
                  {audit.findings.map((f) => (
                    <div key={f.finding_id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-2.5 text-xs">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <Badge tone={f.severity === "critical" || f.severity === "high" ? "destructive" : "warning"}>
                            {f.severity}
                          </Badge>
                          <Badge tone="neutral">{f.category}</Badge>
                          <span className="font-mono text-muted-foreground">{f.resource_id}</span>
                        </div>
                        <p className="text-foreground">{f.issue}</p>
                      </div>
                      {canMutate && f.auto_remediable && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setProductId(f.resource_id);
                            setSeoTitle(f.proposed_title || "");
                            setSeoDescription(f.proposed_description || "");
                          }}
                        >
                          <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                          Load Fix
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </CardBody>
      </Card>

      {canMutate && (
        <Card>
          <CardHeader title="Verified SEO Metadata Remediation (Draft → Publish → Readback)" />
          <CardBody>
            <form onSubmit={handleRemediate} className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs">
                <span className="font-medium">Product ID</span>
                <input
                  type="text"
                  required
                  value={productId}
                  onChange={(e) => setProductId(e.target.value)}
                  placeholder="prod_123"
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm font-mono"
                />
              </label>
              <label className="space-y-1 text-xs">
                <span className="font-medium">SEO Title (≤ 60 chars)</span>
                <input
                  type="text"
                  required
                  maxLength={70}
                  value={seoTitle}
                  onChange={(e) => setSeoTitle(e.target.value)}
                  placeholder="Handcrafted Ceramic Mug — Studio Edition"
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                />
              </label>
              <label className="space-y-1 text-xs sm:col-span-2">
                <span className="font-medium">SEO Description (≤ 155 chars)</span>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={seoDescription}
                  onChange={(e) => setSeoDescription(e.target.value)}
                  placeholder="Small-batch stoneware mug fired in Portland. Ships within 2 business days."
                  className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
                />
              </label>
              <div className="sm:col-span-2 flex justify-end">
                <Button type="submit" size="sm" loading={busyId === "seo-remediate"}>
                  {t("console.ext.common.apply")}
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>
      )}

      {remediationResult && <ZenithReceiptCard receipt={remediationResult.receipt} />}
    </div>
  );
}
