// [LAYER: UI]
import type { FormEvent } from "react";
import { Badge, formatStatusLabel, statusTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useI18n } from "@/i18n/context";
import type { ComplianceReportRecord, ReportStatus } from "@/types/galx";

interface ComplianceTriageModalProps {
  selectedReport: ComplianceReportRecord | null;
  triageStatus: ReportStatus;
  triageAction: string;
  triageNote: string;
  busy: boolean;
  onClose: () => void;
  onStatusChange: (status: ReportStatus) => void;
  onActionChange: (action: string) => void;
  onNoteChange: (note: string) => void;
  onSubmit: (e: FormEvent) => void;
}

export function ComplianceTriageModal({
  selectedReport,
  triageStatus,
  triageAction,
  triageNote,
  busy,
  onClose,
  onStatusChange,
  onActionChange,
  onNoteChange,
  onSubmit,
}: ComplianceTriageModalProps) {
  const { t } = useI18n();
  return (
    <Modal
      open={Boolean(selectedReport)}
      onClose={onClose}
      size="lg"
      title={`Triage Report · ${selectedReport?.reportId ?? ""}`}
      description={selectedReport?.summary}
    >
      {selectedReport && (
        <form onSubmit={onSubmit} className="space-y-4 text-xs">
          <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-2">
            <div className="flex flex-wrap gap-1.5">
              <Badge tone={statusTone(selectedReport.status)}>
                {formatStatusLabel(selectedReport.status)}
              </Badge>
              <Badge tone="neutral">{formatStatusLabel(selectedReport.category)}</Badge>
              <Badge tone="neutral">{formatStatusLabel(selectedReport.targetKind)}</Badge>
            </div>
            <p className="whitespace-pre-line text-foreground">{selectedReport.details}</p>
          </div>

          {selectedReport.reviewedBy?.startsWith("operator:") ? (
            <div className="rounded-lg border border-border bg-muted/30 p-3 text-muted-foreground">
              This report was adjudicated by GALX Platform Operator ({selectedReport.reviewedBy}).
            </div>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={t("common.status")} htmlFor="tri-status">
                  <Select
                    id="tri-status"
                    value={triageStatus}
                    onChange={(e) => onStatusChange(e.target.value as ReportStatus)}
                  >
                    <option value="under_review">{t("admin.ext.common.underReview")}</option>
                    <option value="escalated">{t("admin.ext.common.escalated")}</option>
                    <option value="action_taken">{t("admin.ext.common.actionTaken")}</option>
                    <option value="dismissed">{t("console.ext.common.dismiss")}</option>
                  </Select>
                </Field>
                <Field label="Enforcement Action (optional)" htmlFor="tri-act">
                  <Input
                    id="tri-act"
                    placeholder="e.g. Listing unpublished / user blocked"
                    value={triageAction}
                    onChange={(e) => onActionChange(e.target.value)}
                  />
                </Field>
              </div>
              <Field label="Resolution Note" htmlFor="tri-note">
                <Textarea
                  id="tri-note"
                  rows={3}
                  placeholder="Document review findings and action taken..."
                  value={triageNote}
                  onChange={(e) => onNoteChange(e.target.value)}
                />
              </Field>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={onClose}>
                  {t("common.cancel")}
                </Button>
                <Button type="submit" size="sm" loading={busy}>
                  {t("console.ext.common.saveChanges")}
                </Button>
              </div>
            </>
          )}
        </form>
      )}
    </Modal>
  );
}
