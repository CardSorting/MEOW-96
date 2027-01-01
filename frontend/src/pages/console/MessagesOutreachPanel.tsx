// [LAYER: UI]
import { useMemo, useRef, useState, type FormEvent } from "react";
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Pause,
  Play,
  Send,
  Sparkles,
  Trash2,
  Users,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field, Input, Textarea } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { useI18n } from "@/i18n/context";
import {
  AUDIENCE_SEGMENTS,
  canTransitionCampaignStatus,
  createOutreachDedupeKey,
  filterAudienceThreads,
  OUTREACH_PLAYBOOKS,
  OutreachSendGuard,
  renderTemplateText,
  sanitizePlainText,
  transitionCampaignStatus,
  validateCampaignDraft,
  type AudienceSegmentId,
  type CampaignStatus,
  type CustomAudienceFilter,
  type OutreachCampaign,
  type OutreachPlaybook,
} from "@/lib/messaging-outreach";
import type { DirectMessageThread } from "@/types/galx";

interface MessagesOutreachPanelProps {
  storeName: string;
  threads: DirectMessageThread[];
  campaigns: OutreachCampaign[];
  recoveredNotice: boolean;
  operatorDmLocked: boolean;
  busy: boolean;
  onCampaignsChange: (next: OutreachCampaign[]) => void;
  onPublishCampaignBroadcast: (payload: {
    body: string;
    title: string;
    recipientCount: number;
  }) => Promise<void>;
}

function statusBadgeTone(
  status: CampaignStatus,
): "success" | "primary" | "warning" | "destructive" | "neutral" {
  switch (status) {
    case "sent":
      return "success";
    case "scheduled":
    case "sending":
      return "primary";
    case "paused":
      return "warning";
    case "failed":
    case "cancelled":
      return "destructive";
    default:
      return "neutral";
  }
}

export function MessagesOutreachPanel({
  storeName,
  threads,
  campaigns,
  recoveredNotice,
  operatorDmLocked,
  busy,
  onCampaignsChange,
  onPublishCampaignBroadcast,
}: MessagesOutreachPanelProps) {
  const { toast } = useToast();
  const { t, formatDate } = useI18n();
  const sendGuardRef = useRef<OutreachSendGuard>(new OutreachSendGuard());

  const [selectedPlaybook, setSelectedPlaybook] = useState<OutreachPlaybook | null>(null);
  const [title, setTitle] = useState("");
  const [segment, setSegment] = useState<AudienceSegmentId>("all");
  const [customFilter, setCustomFilter] = useState<CustomAudienceFilter>({
    subscribersOnly: false,
    onlyUnread: false,
    searchQuery: "",
  });
  const [body, setBody] = useState("");
  const [scheduleMode, setScheduleMode] = useState<"now" | "later">("now");
  const [scheduledAt, setScheduledAt] = useState("");
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [sendingId, setSendingId] = useState<string | null>(null);

  const matchedAudience = useMemo(
    () => filterAudienceThreads(threads, segment, customFilter),
    [threads, segment, customFilter],
  );

  function applyPlaybook(pb: OutreachPlaybook) {
    setSelectedPlaybook(pb);
    setTitle(renderTemplateText(pb.defaultSubject, { storeName, customerName: "there" }));
    setSegment(pb.recommendedSegment);
    setBody(pb.defaultBody);
    setFormErrors([]);
    toast({ kind: "info", title: `Loaded "${pb.title}" playbook` });
  }

  async function handleCreateCampaign(e: FormEvent, saveAsDraftOnly = false) {
    e.preventDefault();
    const validation = validateCampaignDraft({
      title,
      body,
      scheduledAt: scheduleMode === "later" && !saveAsDraftOnly ? scheduledAt : undefined,
    });
    if (!validation.valid) {
      setFormErrors(validation.errors);
      return;
    }
    setFormErrors([]);

    const cleanTitle = sanitizePlainText(title, 120);
    const cleanBody = sanitizePlainText(body, 2000);
    const nowIso = new Date().toISOString();
    const dedupeKey = createOutreachDedupeKey([
      cleanTitle,
      segment,
      cleanBody,
      scheduleMode === "later" ? scheduledAt : "now",
    ]);

    if (!saveAsDraftOnly && scheduleMode === "now" && !sendGuardRef.current.tryAcquire(dedupeKey)) {
      setFormErrors(["This exact campaign was just sent. Wait a few seconds before sending again."]);
      return;
    }

    const baseCampaign: OutreachCampaign = {
      id: `camp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      title: cleanTitle,
      playbookId: selectedPlaybook?.id ?? null,
      segment,
      customFilter: segment === "custom" ? { ...customFilter } : undefined,
      body: cleanBody,
      status: "draft",
      scheduledAt: scheduleMode === "later" && scheduledAt ? new Date(scheduledAt).toISOString() : undefined,
      recipientCount: matchedAudience.length,
      idempotencyKey: dedupeKey,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    if (saveAsDraftOnly) {
      onCampaignsChange([baseCampaign, ...campaigns]);
      toast({ kind: "success", title: "Campaign saved as draft" });
      resetForm();
      return;
    }

    if (scheduleMode === "later" && scheduledAt) {
      const scheduled = transitionCampaignStatus(baseCampaign, "scheduled", { nowIso });
      onCampaignsChange([scheduled, ...campaigns]);
      toast({ kind: "success", title: "Outreach campaign scheduled" });
      resetForm();
      return;
    }

    // Immediate send
    const sendingCamp = transitionCampaignStatus(baseCampaign, "sending", { nowIso });
    const withSending = [sendingCamp, ...campaigns];
    onCampaignsChange(withSending);
    setSendingId(sendingCamp.id);

    try {
      const rendered = renderTemplateText(cleanBody, { storeName, customerName: "there" });
      await onPublishCampaignBroadcast({
        title: cleanTitle,
        body: rendered,
        recipientCount: matchedAudience.length,
      });
      const sentCamp = transitionCampaignStatus(sendingCamp, "sent", {
        recipientCount: matchedAudience.length,
      });
      onCampaignsChange(withSending.map((c) => (c.id === sendingCamp.id ? sentCamp : c)));
      toast({
        kind: "success",
        title: "Outreach campaign sent",
        description: `Published to ${matchedAudience.length || "all"} customer${matchedAudience.length === 1 ? "" : "s"}.`,
      });
      resetForm();
    } catch (err) {
      sendGuardRef.current.release(dedupeKey);
      const failedCamp = transitionCampaignStatus(sendingCamp, "failed", {
        errorMessage: err instanceof Error ? err.message : "Could not deliver campaign",
      });
      onCampaignsChange(withSending.map((c) => (c.id === sendingCamp.id ? failedCamp : c)));
      toast({
        kind: "error",
        title: "Campaign send failed",
        description: failedCamp.lastError,
      });
    } finally {
      setSendingId(null);
    }
  }

  function resetForm() {
    setSelectedPlaybook(null);
    setTitle("");
    setBody("");
    setScheduledAt("");
    setScheduleMode("now");
    setFormErrors([]);
  }

  async function handleSendExisting(campaign: OutreachCampaign) {
    if (!canTransitionCampaignStatus(campaign.status, "sending")) return;
    if (!sendGuardRef.current.tryAcquire(campaign.idempotencyKey)) {
      toast({ kind: "info", title: "Duplicate send blocked — please wait a moment" });
      return;
    }
    const reach = filterAudienceThreads(threads, campaign.segment, campaign.customFilter).length;
    const sendingCamp = transitionCampaignStatus(campaign, "sending");
    const updatedList = campaigns.map((c) => (c.id === campaign.id ? sendingCamp : c));
    onCampaignsChange(updatedList);
    setSendingId(campaign.id);
    try {
      const rendered = renderTemplateText(campaign.body, { storeName, customerName: "there" });
      await onPublishCampaignBroadcast({
        title: campaign.title,
        body: rendered,
        recipientCount: reach,
      });
      const sentCamp = transitionCampaignStatus(sendingCamp, "sent", { recipientCount: reach });
      onCampaignsChange(updatedList.map((c) => (c.id === campaign.id ? sentCamp : c)));
      toast({ kind: "success", title: `Sent "${campaign.title}"` });
    } catch (err) {
      sendGuardRef.current.release(campaign.idempotencyKey);
      const failedCamp = transitionCampaignStatus(sendingCamp, "failed", {
        errorMessage: err instanceof Error ? err.message : "Delivery failed",
      });
      onCampaignsChange(updatedList.map((c) => (c.id === campaign.id ? failedCamp : c)));
      toast({ kind: "error", title: "Campaign failed", description: failedCamp.lastError });
    } finally {
      setSendingId(null);
    }
  }

  function handleTransition(campaign: OutreachCampaign, nextStatus: CampaignStatus) {
    if (!canTransitionCampaignStatus(campaign.status, nextStatus)) return;
    const next = transitionCampaignStatus(campaign, nextStatus);
    onCampaignsChange(campaigns.map((c) => (c.id === campaign.id ? next : c)));
    toast({ kind: "info", title: `Campaign marked as ${nextStatus}` });
  }

  function handleDelete(campaignId: string) {
    onCampaignsChange(campaigns.filter((c) => c.id !== campaignId));
    toast({ kind: "info", title: "Campaign deleted" });
  }

  return (
    <div className="space-y-6">
      {recoveredNotice && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50/70 px-4 py-3 text-xs text-foreground dark:border-amber-800 dark:bg-amber-950/30"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
          <span>
            We automatically repaired corrupted local outreach data so your workspace stays healthy.
          </span>
        </div>
      )}

      {/* Playbook Templates */}
      <Card>
        <CardHeader
          title="Customer Outreach Playbooks"
          description="Pick a ready-made playbook to welcome shoppers, recover carts, or announce VIP drops—no coding needed."
        />
        <CardBody>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {OUTREACH_PLAYBOOKS.map((pb) => {
              const active = selectedPlaybook?.id === pb.id;
              return (
                <div
                  key={pb.id}
                  className={`flex flex-col justify-between rounded-xl border p-3.5 text-xs transition-colors ${
                    active ? "border-primary bg-primary/5" : "border-border bg-card"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">{pb.title}</span>
                      <Sparkles className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                    </div>
                    <p className="mt-1 text-[11px] font-medium text-primary">{pb.tagline}</p>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">
                      {pb.description}
                    </p>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5">
                    <span className="text-[10px] text-muted-foreground">
                      Best for: {AUDIENCE_SEGMENTS.find((s) => s.id === pb.recommendedSegment)?.label}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      className="min-h-11 sm:min-h-8"
                      variant={active ? "primary" : "outline"}
                      onClick={() => applyPlaybook(pb)}
                    >
                      Use Playbook
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </CardBody>
      </Card>

      {/* Campaign Composer */}
      <Card>
        <CardHeader
          title={t("console.ext.quickCreate.outreach")}
          description="Choose who should receive this message, preview how it looks, and send now or schedule for later."
        />
        <CardBody>
          <form onSubmit={(e) => void handleCreateCampaign(e, false)} className="space-y-4">
            {formErrors.length > 0 && (
              <div
                role="alert"
                className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-xs text-foreground"
              >
                <div className="font-semibold">Please fix the following before sending:</div>
                <ul className="mt-1 list-disc ps-4 text-[11px]">
                  {formErrors.map((err) => (
                    <li key={err}>{err}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Campaign Name" htmlFor="outreach-title">
                <Input
                  id="outreach-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Weekend VIP Early Access"
                  disabled={operatorDmLocked}
                  className="h-11 text-base sm:h-9 sm:text-sm"
                />
              </Field>

              <Field label="Target Audience" htmlFor="outreach-segment">
                <select
                  id="outreach-segment"
                  value={segment}
                  onChange={(e) => setSegment(e.target.value as AudienceSegmentId)}
                  disabled={operatorDmLocked}
                  className="h-11 w-full rounded-md border border-border bg-background px-3 text-base text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-9 sm:text-sm"
                >
                  {AUDIENCE_SEGMENTS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label} — {s.description}
                    </option>
                  ))}
                </select>
              </Field>
            </div>

            {segment === "custom" && (
              <div className="grid gap-3 rounded-xl border border-border bg-muted/20 p-3 sm:grid-cols-3">
                <label className="flex min-h-11 cursor-pointer items-center gap-2 text-xs text-foreground sm:min-h-0">
                  <input
                    type="checkbox"
                    className="h-4 w-4"
                    checked={Boolean(customFilter.subscribersOnly)}
                    onChange={(e) =>
                      setCustomFilter((prev) => ({ ...prev, subscribersOnly: e.target.checked }))
                    }
                  />
                  VIP / Subscribers only
                </label>
                <label className="flex min-h-11 cursor-pointer items-center gap-2 text-xs text-foreground sm:min-h-0">
                  <input
                    type="checkbox"
                    className="h-4 w-4"
                    checked={Boolean(customFilter.onlyUnread)}
                    onChange={(e) =>
                      setCustomFilter((prev) => ({ ...prev, onlyUnread: e.target.checked }))
                    }
                  />
                  Unread threads only
                </label>
                <Input
                  aria-label="Filter customers by name or handle"
                  value={customFilter.searchQuery ?? ""}
                  onChange={(e) =>
                    setCustomFilter((prev) => ({ ...prev, searchQuery: e.target.value }))
                  }
                  placeholder="Match name or @handle..."
                  className="h-11 text-base sm:h-9 sm:text-sm"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                <Users className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                Estimated audience reach: <strong>{matchedAudience.length}</strong>{" "}
                {matchedAudience.length === 1 ? "customer" : "customers"}
              </span>
              {selectedPlaybook && (
                <span className="text-[11px] text-muted-foreground">
                  Tip: {selectedPlaybook.bestPracticeTip}
                </span>
              )}
            </div>

            <Field
              label="Message Content (supports {{customer_name}} and {{store_name}})"
              htmlFor="outreach-body"
            >
              <Textarea
                id="outreach-body"
                rows={4}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder={`Hi {{customer_name}}, thanks for shopping with {{store_name}}!`}
                disabled={operatorDmLocked}
                className="text-base sm:text-sm"
              />
            </Field>

            {body.trim() && (
              <div className="rounded-lg border border-border bg-muted/20 p-3 text-xs">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {t("console.ext.common.preview")}
                </div>
                <p className="mt-1 whitespace-pre-line break-words text-foreground">
                  {renderTemplateText(body, { storeName, customerName: "Alex" })}
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-end justify-between gap-3 border-t border-border pt-3">
              <div className="flex w-full flex-wrap items-end gap-3 sm:w-auto">
                <div className="flex w-full items-center gap-2 text-xs sm:w-auto">
                  <button
                    type="button"
                    onClick={() => setScheduleMode("now")}
                    className={`min-h-11 flex-1 cursor-pointer rounded-md border px-3 py-1.5 font-medium sm:min-h-8 sm:flex-initial ${
                      scheduleMode === "now"
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border bg-card text-foreground"
                    }`}
                  >
                    Send Now
                  </button>
                  <button
                    type="button"
                    onClick={() => setScheduleMode("later")}
                    className={`min-h-11 flex-1 cursor-pointer rounded-md border px-3 py-1.5 font-medium sm:min-h-8 sm:flex-initial ${
                      scheduleMode === "later"
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border bg-card text-foreground"
                    }`}
                  >
                    Schedule Later
                  </button>
                </div>

                {scheduleMode === "later" && (
                  <div className="w-full sm:w-auto">
                    <Field label="Send Date & Time" htmlFor="outreach-schedule-at">
                      <Input
                        id="outreach-schedule-at"
                        type="datetime-local"
                        value={scheduledAt}
                        onChange={(e) => setScheduledAt(e.target.value)}
                        className="h-11 text-base sm:h-9 sm:text-sm"
                      />
                    </Field>
                  </div>
                )}
              </div>

              <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-11 flex-1 sm:min-h-8 sm:flex-initial"
                  disabled={busy || operatorDmLocked}
                  onClick={(e) => void handleCreateCampaign(e, true)}
                >
                  Save Draft
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  className="min-h-11 flex-1 sm:min-h-8 sm:flex-initial"
                  loading={busy || Boolean(sendingId)}
                  disabled={operatorDmLocked}
                >
                  {scheduleMode === "later" ? (
                    <>
                      <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                      Schedule Campaign
                    </>
                  ) : (
                    <>
                      <Send className="h-3.5 w-3.5" aria-hidden="true" />
                      Send Campaign
                    </>
                  )}
                </Button>
              </div>
            </div>
          </form>
        </CardBody>
      </Card>

      {/* Campaign History & Queue */}
      <Card>
        <CardHeader
          title={`Campaigns (${campaigns.length})`}
          description="Track scheduled, paused, and completed outreach campaigns."
        />
        <CardBody>
          {campaigns.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground">
              No outreach campaigns yet. Pick a playbook above to launch your first customer check-in.
            </div>
          ) : (
            <div className="space-y-2.5">
              {campaigns.map((camp) => (
                <div
                  key={camp.id}
                  className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border bg-card p-3.5 text-xs"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-foreground">{camp.title}</span>
                      <Badge tone={statusBadgeTone(camp.status)}>{camp.status}</Badge>
                      <span className="text-[11px] text-muted-foreground">
                        Segment: {AUDIENCE_SEGMENTS.find((s) => s.id === camp.segment)?.label}
                      </span>
                    </div>
                    <p className="line-clamp-2 text-[11px] text-muted-foreground">{camp.body}</p>
                    <div className="flex flex-wrap items-center gap-3 text-[10px] text-muted-foreground">
                      <span>Reach: {camp.recipientCount}</span>
                      {camp.scheduledAt && camp.status === "scheduled" && (
                        <span>Scheduled: {formatDate(camp.scheduledAt)}</span>
                      )}
                      {camp.sentAt && (
                        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          Sent {formatDate(camp.sentAt)}
                        </span>
                      )}
                      {camp.lastError && (
                        <span className="text-destructive">Error: {camp.lastError}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {canTransitionCampaignStatus(camp.status, "sending") && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="min-h-11 sm:min-h-8"
                        loading={sendingId === camp.id}
                        disabled={operatorDmLocked || busy}
                        onClick={() => void handleSendExisting(camp)}
                      >
                        <Send className="h-3 w-3" aria-hidden="true" />
                        {camp.status === "failed" ? t("common.retry") : t("common.send")}
                      </Button>
                    )}
                    {camp.status === "scheduled" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="min-h-11 sm:min-h-8"
                        onClick={() => handleTransition(camp, "paused")}
                      >
                        <Pause className="h-3 w-3" aria-hidden="true" />
                        Pause
                      </Button>
                    )}
                    {camp.status === "paused" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="min-h-11 sm:min-h-8"
                        onClick={() => handleTransition(camp, "scheduled")}
                      >
                        <Play className="h-3 w-3" aria-hidden="true" />
                        Resume
                      </Button>
                    )}
                    {canTransitionCampaignStatus(camp.status, "cancelled") && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="min-h-11 sm:min-h-8"
                        onClick={() => handleTransition(camp, "cancelled")}
                      >
                        <XCircle className="h-3 w-3" aria-hidden="true" />
                        {t("common.cancel")}
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="min-h-11 min-w-11 sm:min-h-8 sm:min-w-8"
                      aria-label={`Delete campaign ${camp.title}`}
                      onClick={() => handleDelete(camp.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-muted-foreground hover:text-destructive" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
